// Deterministic Bridge 2.0 access rules, full PRAPARE/HRSN/PHQ-9/GAD-7/ASAM unified intake,
// multi-patient directory, Ask Bridge Q&A, simulation, pathway builder, referral package, email draft, and print sheet.
// A what-if never writes the real record. Clinical capability misses stay Blocked regardless of distance.

const ROOM_CHECKS = [
  "Clinical suitability of virtual care",
  "Coverage for virtual care",
  "Privacy of the room",
  "Device & broadband access",
];

const REFERRAL_EVENTS = [
  "Draft",
  "Prepared",
  "Submitted",
  "Accepted",
  "Scheduled",
  "Attended",
  "Declined",
  "Unknown",
];

const INTAKE_OPTIONS = {
  zips: ["21201", "21205", "21206", "21215", "21217", "21218", "21223", "21224", "21225", "21230"],
  languages: ["English", "Spanish", "French", "Mandarin", "Amharic"],
  insuranceTypes: ["Medicaid", "Commercial", "Medicare", "Uninsured"],
  planNames: [
    "Priority Partners",
    "Maryland Physicians Care",
    "UnitedHealthcare Community Plan",
    "Jai Medical Systems",
    "Aetna Better Health",
    "Wellpoint Maryland",
    "CareFirst",
    "Kaiser",
    "Original Medicare",
    "None",
  ],
  incomeBands: ["<138% FPL", "138–200% FPL", "200–400% FPL", ">400% FPL", "Unknown"],
  concerns: [
    "Depression",
    "Anxiety",
    "Anxiety + depression",
    "Substance use",
    "Dual (SUD + mood)",
    "Bipolar",
  ],
  asamLevels: ["0.5", "1.0", "2.0", "3.0"],
  barriers: [
    "transportation",
    "childcare",
    "evening shift",
    "language",
    "cost",
    "housing",
    "food insecurity",
  ],
  transportationModes: ["No vehicle", "Public transit", "Caregiver drives", "Own vehicle"],
  telehealthChoices: ["Yes", "No", "Privacy unknown"],
  coverageStatuses: ["Active on file", "Plan type unverified", "Pending Medicaid", "Uninsured / self-pay"],
};

function evaluateFinancial(patientCase, program, caseState) {
  const fin = patientCase.intake.financial;
  const insType = fin.insuranceType || "Medicaid";
  const planName = fin.planName && fin.planName !== "None" ? fin.planName : "";
  const patientPayer = planName ? insType + " · " + planName : insType;
  const coverageStatus =
    fin.coverageStatus ||
    (insType === "Uninsured"
      ? "Uninsured / self-pay"
      : program.requiresVerificationFact && !caseState.realFacts[program.requiresVerificationFact]
        ? "Plan / route unverified"
        : "Active on file");

  const defaultAcceptedTypes =
    program.acceptedTypes ||
    (insType === "Uninsured" ? ["Medicaid", "State grant / sliding scale"] : [insType, "Medicaid", "Commercial"]);
  const acceptedPayers =
    program.acceptedPayers ||
    (insType === "Medicaid"
      ? ["Maryland Medicaid", planName || "Priority Partners", "Maryland Physicians Care"]
      : insType === "Commercial"
        ? [planName || "CareFirst", "UnitedHealthcare", "Aetna"]
        : insType === "Medicare"
          ? ["Original Medicare", "Medicare Advantage (verify network)"]
          : ["Maryland Medicaid (presumptive)", "State grant / sliding scale"]);

  const slidingScale =
    program.slidingScale === true
      ? "Available (<200% FPL)"
      : program.slidingScale === false
        ? "Not offered"
        : insType === "Uninsured" || fin.incomeBand === "<138% FPL"
          ? "Available / state grant screen"
          : "Ask intake (income-based)";

  const priorAuth =
    program.priorAuth ||
    (patientCase.intake.clinical.asam === "3.0"
      ? "Residential clinical review / grant screen"
      : patientCase.intake.clinical.asam === "2.0"
        ? "IOP prior auth & deductible check"
        : insType === "Commercial"
          ? "Verify network & plan regulation type"
          : "No prior auth for routine OP (verify route)");

  const verFactId = program.requiresVerificationFact;
  const verOk = verFactId ? Boolean(caseState.realFacts[verFactId]) : true;

  if (!program.capability) {
    return {
      patientPayer,
      incomeBand: fin.incomeBand || "Unknown",
      coverageStatus,
      acceptedPayers,
      acceptsStatus: "Not reached",
      acceptsLabel: "Not reached (Blocked on capability)",
      acceptsBool: null,
      tone: "muted",
      estimatedCost: "Not reached",
      slidingScale,
      priorAuth: "Not reached while clinical capability is unmet.",
      note: "Clinical capability is checked before insurance acceptance.",
    };
  }

  const typeAccepted =
    program.acceptsPatientInsurance === false
      ? false
      : defaultAcceptedTypes.some(
          (t) =>
            t.toLowerCase() === insType.toLowerCase() ||
            (insType === "Uninsured" && /grant|sliding|uninsured/i.test(t))
        );

  if (!typeAccepted) {
    return {
      patientPayer,
      incomeBand: fin.incomeBand || "Unknown",
      coverageStatus,
      acceptedPayers,
      acceptsStatus: "Not accepted",
      acceptsLabel: "Does not accept " + patientPayer,
      acceptsBool: false,
      tone: "danger",
      estimatedCost: "Self-pay only (not in network)",
      slidingScale,
      priorAuth: "Out-of-network — requires alternative payer or program.",
      note: "Program does not list this payer on file. Confirm whether sliding scale or an alternate clinic is needed.",
    };
  }

  if (verFactId && !verOk) {
    return {
      patientPayer,
      incomeBand: fin.incomeBand || "Unknown",
      coverageStatus: "Unverified route / plan",
      acceptedPayers,
      acceptsStatus: "Unverified",
      acceptsLabel: "Unverified — confirm " + patientPayer + " route",
      acceptsBool: null,
      tone: "warn",
      estimatedCost: program.cost === "Unknown" ? "Unknown until verified" : program.cost + " (unverified)",
      slidingScale,
      priorAuth,
      note: "Payer name on file is not a coverage decision. Intake must verify exact plan acceptance and cost.",
    };
  }

  return {
    patientPayer,
    incomeBand: fin.incomeBand || "Unknown",
    coverageStatus: verFactId ? "Verified on real record" : coverageStatus,
    acceptedPayers,
    acceptsStatus: "Accepted",
    acceptsLabel:
      insType === "Uninsured"
        ? "Accepts state grant / presumptive Medicaid"
        : "Accepts " + patientPayer + (program.fixture ? " (fixture)" : ""),
    acceptsBool: true,
    tone: "success",
    estimatedCost: program.cost,
    slidingScale,
    priorAuth,
    note: "Payer acceptance on file is not a guarantee of coverage, authorization, or final out-of-pocket cost.",
  };
}

function defaultTransportPlan(program, patientCase) {
  const isMedicaid = patientCase.intake.financial.insuranceType === "Medicaid";
  const plan = [
    {
      name: "MTA Mobility",
      detail: "Paratransit pickup, ~25 min",
      cost: "$0",
      notice: "book 1 day ahead",
    },
  ];
  if (isMedicaid) {
    plan.push({
      name: "Medicaid NEMT",
      detail: "Non-emergency medical ride",
      cost: "$0",
      notice: "2-day notice",
    });
  } else {
    plan.push({
      name: "Community / clinic ride voucher",
      detail: "Navigator checks local transit support",
      cost: "Varies",
      notice: "verify eligibility",
    });
  }
  plan.push({
    name: "Telehealth / virtual visit",
    detail: program.telehealth
      ? "Available if clinical suitability, coverage, privacy, and device checks pass"
      : "Program requires in-person visits",
    cost: program.telehealth ? "Check coverage" : "N/A",
    notice: program.telehealth ? "requires 4 checks" : "in-person only",
  });
  return plan;
}

const CASES = [
  {
    id: "maria",
    name: "Maria R.",
    initials: "MR",
    recordId: "PT-002184",
    age: 34,
    zip: "21205",
    language: "Spanish",
    insurance: "Medicaid · Priority Partners",
    level: "ASAM 1.0",
    scores: "PHQ-9 14 · GAD-7 16",
    need: "Outpatient therapy",
    summary: "Works days · No reliable car · Virtual privacy unknown",
    tags: ["transportation", "childcare", "evening shift"],
    intake: {
      demographics: { age: 34, language: "Spanish", zip: "21205", householdSize: 3 },
      financial: { insuranceType: "Medicaid", planName: "Priority Partners", incomeBand: "<138% FPL" },
      clinical: { concern: "Anxiety + depression", asam: "1.0", phq9: 14, gad7: 16, medicalMonitoring: false },
      barriers: {
        tags: ["transportation", "childcare", "evening shift"],
        transportation: "No vehicle",
        telehealthOk: "Privacy unknown",
        maxTravelMi: 5,
        providerLanguagePref: "Spanish",
      },
    },
    intakeNotes: [
      "Primary concern: anxiety and depression. Clinician requested individual outpatient therapy (ASAM 1.0).",
      "Household size 3 · Income band <138% FPL · Preferred language: Spanish.",
      "Recorded barriers: transportation (no vehicle), childcare, evening shift. Virtual privacy unknown.",
    ],
    defaultProgramId: "evening",
    facts: [
      {
        id: "rideConfirmed",
        label: "Evening ride confirmed",
        whatIfLabel: "Confirm evening ride",
        verifyLabel: "Mark ride verified",
        verifiedText: "Ride verified on record",
        defaultValue: false,
        kind: "condition",
        affectsIds: ["evening"],
        knownText: "A ride is confirmed for every required visit.",
        unknownText: "A ride for every evening visit is not confirmed.",
      },
      {
        id: "daybridgeVerified",
        label: "Daybridge payment & opening confirmed",
        whatIfLabel: "Confirm Daybridge payment & opening",
        verifyLabel: "Mark Daybridge verified",
        verifiedText: "Daybridge verified",
        defaultValue: false,
        kind: "verification",
        affectsIds: ["daybridge"],
        knownText: "Maryland Medicaid route and a new-patient opening are confirmed for Daybridge Therapy.",
        unknownText: "Payment route and new-patient opening for Daybridge Therapy are not confirmed.",
      },
    ],
    enablingResources: [
      {
        id: "res-nemt",
        name: "Medicaid NEMT Ride Arrangement",
        role: "Enabling transport",
        owner: "Navigator",
        prerequisiteFor: "Evening Harbor",
        note: "Confirm recurring evening rides before scheduling visits (2-day notice).",
      },
      {
        id: "res-room",
        name: "Community Health Center Private Room",
        role: "Enabling virtual space",
        owner: "Clinician",
        prerequisiteFor: "Virtual modality review",
        note: "Requires clinician suitability approval, coverage, privacy, and device checks.",
      },
    ],
    programs: [
      {
        id: "eastside",
        code: "PR-009",
        modality: "Peer",
        asamOffers: "Group only",
        name: "Eastside Group Care",
        kind: "Nearby group care",
        capability: false,
        capabilityDetail: "Group care is not individual outpatient therapy.",
        distance: "0.8 mi",
        distanceMi: 0.8,
        cost: "$0",
        opening: "4 days",
        waitDays: 4,
        languages: ["English", "Spanish"],
        eveningHours: false,
        telehealth: false,
        serviceLabel: "Peer Group Care",
        paperwork: "Not reached. Required capability is unmet.",
        intakeRequirements: ["not reached — capability mismatch"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "daybridge",
        code: "PR-014",
        modality: "OP",
        asamOffers: "ASAM 1.0",
        name: "Daybridge Therapy",
        kind: "Daytime outpatient therapy",
        capability: true,
        capabilityDetail: "Outpatient therapy.",
        distance: "3.1 mi",
        distanceMi: 3.1,
        cost: "$0",
        opening: "Unknown",
        waitDays: null,
        openingWhenVerified: "10 days",
        waitDaysWhenVerified: 10,
        languages: ["English", "Spanish"],
        eveningHours: false,
        telehealth: true,
        serviceLabel: "Outpatient BH",
        paperwork: "Proof of insurance",
        intakeRequirements: ["referral", "proof of insurance", "intake assessment"],
        requiresVerificationFact: "daybridgeVerified",
        verificationCheckName: "Payment route & opening",
        verificationMissingReason: "The payment route and a new-patient opening are not confirmed.",
        verificationOwner: "Intake",
        verificationNext: "Confirm the payment route and whether a new-patient opening exists.",
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "evening",
        code: "PR-019",
        modality: "OP",
        asamOffers: "ASAM 1.0",
        name: "Evening Harbor",
        kind: "Evening in-person care",
        capability: true,
        capabilityDetail: "Outpatient therapy.",
        distance: "5.4 mi",
        distanceMi: 5.4,
        cost: "$0",
        opening: "6 days",
        waitDays: 6,
        languages: ["English", "Spanish"],
        eveningHours: true,
        telehealth: true,
        serviceLabel: "Outpatient BH",
        paperwork: "Proof of insurance",
        intakeRequirements: ["referral", "proof of insurance", "confirmed recurring ride"],
        requiresVerificationFact: null,
        requiresConditionFact: "rideConfirmed",
        conditionCheckName: "Ride for every visit",
        conditionMissingReason: "Every visit needs a confirmed ride.",
        conditionOwner: "Navigator",
        conditionNext: "Confirm a ride for every evening visit.",
        fixture: false,
      },
      {
        id: "westside",
        code: "PR-022",
        modality: "OP",
        asamOffers: "ASAM 1.0",
        name: "Westside Therapy",
        kind: "Fixture with every check complete",
        capability: true,
        capabilityDetail: "Outpatient therapy.",
        distance: "2.2 mi",
        distanceMi: 2.2,
        cost: "$0",
        opening: "9 days",
        waitDays: 9,
        languages: ["English", "Spanish"],
        eveningHours: true,
        telehealth: true,
        serviceLabel: "Outpatient BH",
        paperwork: "Insurance card on file in this fixture",
        intakeRequirements: ["insurance card on file", "intake assessment"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: true,
      },
    ],
  },
  {
    id: "jordan",
    name: "Jordan T.",
    initials: "JT",
    recordId: "PT-004910",
    age: 16,
    zip: "21218",
    language: "English",
    insurance: "Commercial · CareFirst",
    level: "ASAM 1.0",
    scores: "PHQ-9 13 · GAD-7 15",
    need: "Youth outpatient therapy + medical follow-up",
    summary: "Caregiver drives Tue/Thu PM only · Concurrent appointments overlap",
    tags: ["transportation", "evening shift", "cost"],
    intake: {
      demographics: { age: 16, language: "English", zip: "21218", householdSize: 4 },
      financial: { insuranceType: "Commercial", planName: "CareFirst", incomeBand: "200–400% FPL" },
      clinical: { concern: "Anxiety + depression", asam: "1.0", phq9: 13, gad7: 15, medicalMonitoring: false },
      barriers: {
        tags: ["transportation", "evening shift", "cost"],
        transportation: "Caregiver drives",
        telehealthOk: "Yes",
        maxTravelMi: 8,
        providerLanguagePref: "English",
      },
    },
    intakeNotes: [
      "Clinician requires adolescent individual therapy alongside separate pediatric medical follow-up.",
      "Each service looks reachable on its own, but recurring Tue/Thu afternoon slots collide.",
      "Exact CareFirst plan regulation type (self-funded vs. Maryland-regulated) is not yet verified.",
    ],
    defaultProgramId: "harbor-youth",
    facts: [
      {
        id: "scheduleResolved",
        label: "Non-overlapping schedule confirmed",
        whatIfLabel: "Resolve caregiver schedule conflict",
        verifyLabel: "Mark schedule conflict resolved",
        verifiedText: "Schedule confirmed on record",
        defaultValue: false,
        kind: "condition",
        affectsIds: ["harbor-youth"],
        knownText: "Non-overlapping recurring slots are confirmed with the caregiver.",
        unknownText: "Recurring afternoon schedule conflict with pediatric medical follow-up is unresolved.",
      },
      {
        id: "carefirstVerified",
        label: "CareFirst plan & network verified",
        whatIfLabel: "Confirm CareFirst plan & network",
        verifyLabel: "Mark CareFirst verified",
        verifiedText: "CareFirst verified on record",
        defaultValue: false,
        kind: "verification",
        affectsIds: ["chesapeake-youth"],
        knownText: "Exact CareFirst plan type, network status, and cost-sharing are verified.",
        unknownText: "Exact CareFirst plan type and network status are not confirmed.",
      },
    ],
    enablingResources: [
      {
        id: "res-med-resched",
        name: "Move Medical Follow-Up to Wed Morning",
        role: "Schedule coordination",
        owner: "Navigator",
        prerequisiteFor: "Harbor Adolescent Outpatient",
        note: "Keep both clinical services intact; do not drop medical follow-up.",
      },
      {
        id: "res-cf-check",
        name: "CareFirst Plan & Network Verification",
        role: "Coverage check",
        owner: "Intake",
        prerequisiteFor: "Chesapeake Youth Therapy",
        note: "Record exact plan ID, network status, and out-of-pocket estimate without guaranteeing coverage.",
      },
    ],
    programs: [
      {
        id: "bayview-adult",
        code: "PR-031",
        modality: "Peer",
        asamOffers: "Adult 18+",
        name: "Bayview Adult Peer Group",
        kind: "Nearby adult peer group (18+)",
        capability: false,
        capabilityDetail: "Adult 18+ group cannot serve a 16-year-old needing individual therapy.",
        distance: "1.4 mi",
        distanceMi: 1.4,
        cost: "$0",
        opening: "2 days",
        waitDays: 2,
        languages: ["English"],
        eveningHours: true,
        telehealth: false,
        serviceLabel: "Adult Peer Group",
        paperwork: "Not reached. Age & capability mismatch.",
        intakeRequirements: ["not reached — age/capability mismatch"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "chesapeake-youth",
        code: "PR-034",
        modality: "OP",
        asamOffers: "ASAM 1.0",
        name: "Chesapeake Youth Therapy",
        kind: "Adolescent outpatient therapy",
        capability: true,
        capabilityDetail: "Adolescent individual outpatient therapy.",
        distance: "4.6 mi",
        distanceMi: 4.6,
        cost: "Unknown",
        opening: "7 days",
        waitDays: 7,
        languages: ["English"],
        eveningHours: true,
        telehealth: true,
        serviceLabel: "Adolescent Outpatient BH",
        paperwork: "Guardian consent · Insurance card",
        intakeRequirements: ["guardian consent", "insurance card", "plan verification"],
        requiresVerificationFact: "carefirstVerified",
        verificationCheckName: "CareFirst plan & network",
        verificationMissingReason: "Exact CareFirst plan type and network coverage are not verified.",
        verificationOwner: "Intake",
        verificationNext: "Verify exact CareFirst plan ID, network status, and copay.",
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "harbor-youth",
        code: "PR-037",
        modality: "OP",
        asamOffers: "ASAM 1.0",
        name: "Harbor Adolescent Outpatient",
        kind: "Thu afternoon adolescent therapy",
        capability: true,
        capabilityDetail: "Adolescent individual outpatient therapy.",
        distance: "6.2 mi",
        distanceMi: 6.2,
        cost: "$25 est.",
        opening: "5 days",
        waitDays: 5,
        languages: ["English"],
        eveningHours: false,
        telehealth: true,
        serviceLabel: "Adolescent Outpatient BH",
        paperwork: "Guardian consent",
        intakeRequirements: ["guardian consent", "non-overlapping schedule", "intake assessment"],
        requiresVerificationFact: null,
        requiresConditionFact: "scheduleResolved",
        conditionCheckName: "Recurring caregiver schedule",
        conditionMissingReason: "Overlaps caregiver's Tue/Thu afternoon medical follow-up window.",
        conditionOwner: "Navigator",
        conditionNext: "Confirm a non-overlapping appointment slot without dropping medical care.",
        fixture: false,
      },
      {
        id: "peds-medical",
        code: "PR-040",
        modality: "Medical",
        asamOffers: "Concurrent medical",
        name: "Howard Pediatric Medical Follow-Up",
        kind: "Concurrent medical service (fixture)",
        capability: true,
        capabilityDetail: "Required concurrent medical follow-up.",
        distance: "3.0 mi",
        distanceMi: 3.0,
        cost: "$20 est.",
        opening: "Confirmed Tue",
        waitDays: 3,
        languages: ["English"],
        eveningHours: false,
        telehealth: false,
        serviceLabel: "Pediatric Medical Follow-Up",
        paperwork: "On file in this fixture",
        intakeRequirements: ["on file in fixture"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: true,
      },
    ],
  },
  {
    id: "devon",
    name: "Devon K.",
    initials: "DK",
    recordId: "PT-007312",
    age: 42,
    zip: "21217",
    language: "English",
    insurance: "Medicaid · Maryland Physicians Care",
    level: "ASAM 1.0",
    scores: "PHQ-9 16 · GAD-7 11",
    need: "Outpatient psychiatry + medical monitoring",
    summary: "Requires lab/vitals monitoring · Prior decline due to missing lab partner",
    tags: ["transportation", "cost"],
    intake: {
      demographics: { age: 42, language: "English", zip: "21217", householdSize: 1 },
      financial: { insuranceType: "Medicaid", planName: "Maryland Physicians Care", incomeBand: "<138% FPL" },
      clinical: { concern: "Bipolar", asam: "1.0", phq9: 16, gad7: 11, medicalMonitoring: true },
      barriers: {
        tags: ["transportation", "cost"],
        transportation: "Public transit",
        telehealthOk: "Privacy unknown",
        maxTravelMi: 6,
        providerLanguagePref: "English",
      },
    },
    intakeNotes: [
      "Clinician requires psychiatric medication management plus separate clinician-specified lab monitoring.",
      "Patapsco Community Psychiatry previously declined until an active medical monitoring partner is confirmed.",
      "Do not assume splitting psychiatry and medical monitoring is safe without clinician approval.",
    ],
    defaultProgramId: "patapsco-psych",
    facts: [
      {
        id: "monitoringPartner",
        label: "Lab monitoring partner + clinician approval",
        whatIfLabel: "Pair FQHC lab monitoring + clinical sign-off",
        verifyLabel: "Mark monitoring partner approved",
        verifiedText: "Monitoring partner approved",
        defaultValue: false,
        kind: "condition",
        affectsIds: ["patapsco-psych"],
        knownText: "Separate FQHC medical monitoring partner is confirmed and approved by the clinician.",
        unknownText: "Separate medical monitoring partner and clinician approval are not confirmed.",
      },
      {
        id: "baysideVerified",
        label: "Bayside opening & Medicaid route verified",
        whatIfLabel: "Confirm Bayside opening & payment route",
        verifyLabel: "Mark Bayside verified",
        verifiedText: "Bayside verified on record",
        defaultValue: false,
        kind: "verification",
        affectsIds: ["bayside-integrated"],
        knownText: "Bayside specialty Medicaid route and new-patient psychiatry opening are confirmed.",
        unknownText: "Bayside specialty Medicaid route and psychiatry opening are not confirmed.",
      },
    ],
    enablingResources: [
      {
        id: "res-fqhc-lab",
        name: "Monument FQHC Lab & Vitals Monitoring",
        role: "Mandatory medical dependency",
        owner: "Clinician",
        prerequisiteFor: "Patapsco Community Psychiatry",
        note: "Clinician must confirm monitoring cadence before psychiatry starts.",
      },
      {
        id: "res-medicaid-route",
        name: "Maryland Medicaid Specialty BH Route Check",
        role: "Payment verification",
        owner: "Intake",
        prerequisiteFor: "Bayside Integrated BH + Primary Care",
        note: "Confirm specialty BH carve-out vs. primary-care billing route.",
      },
    ],
    programs: [
      {
        id: "midtown-counseling",
        code: "PR-044",
        modality: "OP",
        asamOffers: "Therapy only",
        name: "Midtown Counseling Only",
        kind: "Outpatient therapy (no prescriber)",
        capability: false,
        capabilityDetail: "Therapy-only clinic cannot provide psychiatric medication management.",
        distance: "1.1 mi",
        distanceMi: 1.1,
        cost: "$0",
        opening: "3 days",
        waitDays: 3,
        languages: ["English"],
        eveningHours: true,
        telehealth: true,
        serviceLabel: "Outpatient Therapy",
        paperwork: "Not reached. No prescribing clinician.",
        intakeRequirements: ["not reached — no prescriber"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "patapsco-psych",
        code: "PR-048",
        modality: "Psychiatry",
        asamOffers: "ASAM 1.0",
        name: "Patapsco Community Psychiatry",
        kind: "Outpatient psychiatry (no on-site labs)",
        capability: true,
        capabilityDetail: "Outpatient psychiatry; requires external lab monitoring.",
        distance: "2.9 mi",
        distanceMi: 2.9,
        cost: "$0",
        opening: "8 days",
        waitDays: 8,
        languages: ["English"],
        eveningHours: false,
        telehealth: true,
        serviceLabel: "Outpatient Psychiatry",
        paperwork: "Prior decline note · Lab monitoring confirmation",
        intakeRequirements: ["prior decline note", "lab monitoring confirmation", "clinician sign-off"],
        requiresVerificationFact: null,
        requiresConditionFact: "monitoringPartner",
        conditionCheckName: "Medical monitoring partner",
        conditionMissingReason: "Cannot run required lab monitoring on site. Needs an approved medical partner.",
        conditionOwner: "Clinician",
        conditionNext: "Confirm Monument FQHC monitoring cadence and record clinical approval.",
        fixture: false,
      },
      {
        id: "bayside-integrated",
        code: "PR-051",
        modality: "Integrated",
        asamOffers: "ASAM 1.0",
        name: "Bayside Integrated BH + Primary Care",
        kind: "Co-located psychiatry & primary care",
        capability: true,
        capabilityDetail: "Psychiatry and lab monitoring under one roof.",
        distance: "4.8 mi",
        distanceMi: 4.8,
        cost: "$0",
        opening: "Unknown",
        waitDays: null,
        openingWhenVerified: "14 days",
        waitDaysWhenVerified: 14,
        languages: ["English"],
        eveningHours: false,
        telehealth: true,
        serviceLabel: "Integrated Psychiatry + Primary Care",
        paperwork: "Medicaid ID · Recent labs",
        intakeRequirements: ["Medicaid ID", "recent labs", "specialty BH route check"],
        requiresVerificationFact: "baysideVerified",
        verificationCheckName: "Specialty payment route & opening",
        verificationMissingReason: "Specialty Medicaid payment route and psychiatry opening are not confirmed.",
        verificationOwner: "Intake",
        verificationNext: "Verify specialty BH billing route and next new-patient psychiatry slot.",
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "monument-fqhc",
        code: "PR-055",
        modality: "FQHC",
        asamOffers: "Medical monitoring",
        name: "Monument FQHC Medical Monitoring",
        kind: "Enabling medical monitoring (fixture)",
        capability: true,
        capabilityDetail: "Standing lab and vitals monitoring partner.",
        distance: "1.9 mi",
        distanceMi: 1.9,
        cost: "$0",
        opening: "4 days",
        waitDays: 4,
        languages: ["English", "Spanish"],
        eveningHours: false,
        telehealth: false,
        serviceLabel: "FQHC Medical Monitoring",
        paperwork: "On file in this fixture",
        intakeRequirements: ["lab order from prescriber"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: true,
      },
    ],
  },
  {
    id: "omar",
    name: "Omar M.",
    initials: "OM",
    recordId: "PT-002185",
    age: 38,
    zip: "21201",
    language: "English",
    insurance: "Commercial · CareFirst",
    level: "ASAM 2.0",
    scores: "PHQ-9 17 · GAD-7 14",
    need: "Dual (SUD + mood) IOP",
    summary: "Evening shift · Prior auth & copay unverified · Needs ASAM 2.0 IOP",
    tags: ["evening shift", "cost"],
    intake: {
      demographics: { age: 38, language: "English", zip: "21201", householdSize: 2 },
      financial: { insuranceType: "Commercial", planName: "CareFirst", incomeBand: "200–400% FPL" },
      clinical: { concern: "Dual (SUD + mood)", asam: "2.0", phq9: 17, gad7: 14, medicalMonitoring: false },
      barriers: {
        tags: ["evening shift", "cost"],
        transportation: "Public transit",
        telehealthOk: "Yes",
        maxTravelMi: 7,
        providerLanguagePref: "English",
      },
    },
    intakeNotes: [
      "Clinician recommended ASAM 2.0 Intensive Outpatient (IOP) for co-occurring SUD + mood.",
      "Works 2pm–10pm shift; requires morning IOP track to keep employment.",
      "Commercial CareFirst prior authorization and per-session copay are not yet verified.",
    ],
    defaultProgramId: "charles-iop",
    facts: [
      {
        id: "shiftAccommodation",
        label: "Morning IOP track & shift schedule confirmed",
        whatIfLabel: "Confirm morning IOP schedule fit",
        verifyLabel: "Mark morning schedule confirmed",
        verifiedText: "Morning schedule confirmed",
        defaultValue: false,
        kind: "condition",
        affectsIds: ["charles-iop"],
        knownText: "Morning IOP sessions (9am–12pm) confirmed clear of the patient's evening shift.",
        unknownText: "IOP attendance window vs. evening shift schedule is not yet confirmed.",
      },
      {
        id: "iopAuthVerified",
        label: "CareFirst IOP authorization & copay verified",
        whatIfLabel: "Confirm CareFirst IOP coverage & opening",
        verifyLabel: "Mark IOP coverage verified",
        verifiedText: "CareFirst IOP verified",
        defaultValue: false,
        kind: "verification",
        affectsIds: ["jh-iop"],
        knownText: "CareFirst IOP network status, prior auth path, and next cohort date are verified.",
        unknownText: "CareFirst IOP prior authorization and cohort opening are not confirmed.",
      },
    ],
    enablingResources: [
      {
        id: "res-employer-letter",
        name: "FMLA / Shift-Schedule Documentation",
        role: "Schedule protection",
        owner: "Navigator",
        prerequisiteFor: "Charles Street Dual IOP",
        note: "Confirm morning attendance avoids evening shift overlap before enrollment.",
      },
      {
        id: "res-iop-auth",
        name: "Commercial IOP Benefit & Auth Check",
        role: "Coverage check",
        owner: "Intake",
        prerequisiteFor: "Johns Hopkins Dual IOP",
        note: "Document deductible, per-day copay, and whether prior auth is needed.",
      },
    ],
    programs: [
      {
        id: "op-only-omar",
        code: "PR-060",
        modality: "OP",
        asamOffers: "ASAM 1.0",
        name: "Downtown Standard Counseling",
        kind: "Outpatient therapy (ASAM 1.0 only)",
        capability: false,
        capabilityDetail: "Standard ASAM 1.0 outpatient cannot meet clinician-recommended ASAM 2.0 Dual IOP.",
        distance: "0.6 mi",
        distanceMi: 0.6,
        cost: "$30 copay",
        opening: "2 days",
        waitDays: 2,
        languages: ["English"],
        eveningHours: true,
        telehealth: true,
        serviceLabel: "Standard Outpatient",
        paperwork: "Not reached. ASAM level mismatch.",
        intakeRequirements: ["not reached — ASAM 2.0 required"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "jh-iop",
        code: "PR-063",
        modality: "IOP",
        asamOffers: "ASAM 2.0",
        name: "Johns Hopkins Dual IOP",
        kind: "Co-occurring SUD + mood IOP",
        capability: true,
        capabilityDetail: "ASAM 2.0 dual-diagnosis IOP.",
        distance: "2.4 mi",
        distanceMi: 2.4,
        cost: "Unknown",
        opening: "Unknown",
        waitDays: null,
        openingWhenVerified: "5 days",
        waitDaysWhenVerified: 5,
        languages: ["English"],
        eveningHours: false,
        telehealth: true,
        serviceLabel: "Intensive Outpatient (IOP)",
        paperwork: "Insurance card · Clinical ASAM summary",
        intakeRequirements: ["referral", "ASAM assessment", "CareFirst auth check"],
        requiresVerificationFact: "iopAuthVerified",
        verificationCheckName: "IOP authorization & opening",
        verificationMissingReason: "CareFirst IOP prior authorization, copay, and cohort date are not confirmed.",
        verificationOwner: "Intake",
        verificationNext: "Confirm CareFirst network status, prior auth requirement, and cohort start date.",
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "charles-iop",
        code: "PR-067",
        modality: "IOP",
        asamOffers: "ASAM 2.0",
        name: "Charles Street Dual IOP",
        kind: "Morning 3x/wk dual-diagnosis IOP",
        capability: true,
        capabilityDetail: "ASAM 2.0 dual-diagnosis IOP.",
        distance: "1.8 mi",
        distanceMi: 1.8,
        cost: "$35/session est.",
        opening: "4 days",
        waitDays: 4,
        languages: ["English"],
        eveningHours: false,
        telehealth: true,
        serviceLabel: "Intensive Outpatient (IOP)",
        paperwork: "Intake assessment · Proof of insurance",
        intakeRequirements: ["intake assessment", "proof of insurance", "morning schedule confirmation"],
        requiresVerificationFact: null,
        requiresConditionFact: "shiftAccommodation",
        conditionCheckName: "Work-shift compatibility",
        conditionMissingReason: "Must confirm morning IOP attendance clears the patient's evening work shift.",
        conditionOwner: "Navigator",
        conditionNext: "Confirm Tue/Thu/Fri morning attendance window with patient.",
        fixture: false,
      },
      {
        id: "towson-iop-fixture",
        code: "PR-070",
        modality: "IOP",
        asamOffers: "ASAM 2.0",
        name: "Towson Dual Recovery IOP (Fixture)",
        kind: "Fixture with every check complete",
        capability: true,
        capabilityDetail: "ASAM 2.0 dual-diagnosis IOP.",
        distance: "5.2 mi",
        distanceMi: 5.2,
        cost: "$35/session est.",
        opening: "6 days",
        waitDays: 6,
        languages: ["English"],
        eveningHours: true,
        telehealth: true,
        serviceLabel: "Intensive Outpatient (IOP)",
        paperwork: "On file in this fixture",
        intakeRequirements: ["intake assessment", "insurance card on file"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: true,
      },
    ],
  },
  {
    id: "darnell",
    name: "Darnell J.",
    initials: "DJ",
    recordId: "PT-002186",
    age: 46,
    zip: "21223",
    language: "English",
    insurance: "Uninsured · None",
    level: "ASAM 3.0",
    scores: "PHQ-9 19 · GAD-7 15",
    need: "Dual (SUD + mood) residential care",
    summary: "Uninsured · Housing instability · Needs ASAM 3.0 + charity/Medicaid enrollment",
    tags: ["transportation", "cost", "housing"],
    intake: {
      demographics: { age: 46, language: "English", zip: "21223", householdSize: 1 },
      financial: { insuranceType: "Uninsured", planName: "None", incomeBand: "<138% FPL" },
      clinical: { concern: "Dual (SUD + mood)", asam: "3.0", phq9: 19, gad7: 15, medicalMonitoring: false },
      barriers: {
        tags: ["transportation", "cost", "housing"],
        transportation: "No vehicle",
        telehealthOk: "No",
        maxTravelMi: 10,
        providerLanguagePref: "English",
      },
    },
    intakeNotes: [
      "Clinician recommended ASAM 3.0 residential treatment for co-occurring SUD + severe mood symptoms.",
      "Uninsured with income <138% FPL — likely eligible for Maryland Medicaid presumptive enrollment or state grant bed.",
      "Housing instability and no reliable transportation; telehealth is not suitable.",
    ],
    defaultProgramId: "tuerk-res",
    facts: [
      {
        id: "grantBedConfirmed",
        label: "State grant / Medicaid presumptive coverage confirmed",
        whatIfLabel: "Confirm grant bed / presumptive Medicaid",
        verifyLabel: "Mark funding path verified",
        verifiedText: "Funding path verified",
        defaultValue: false,
        kind: "verification",
        affectsIds: ["gaudenzia-res"],
        knownText: "Maryland state-funded residential bed availability and intake slot are confirmed.",
        unknownText: "Uninsured funding route (presumptive Medicaid or grant bed) and bed opening are not confirmed.",
      },
      {
        id: "intakeTransport",
        label: "Intake transport & discharge housing plan arranged",
        whatIfLabel: "Confirm intake ride & ID docs",
        verifyLabel: "Mark intake ride confirmed",
        verifiedText: "Intake ride confirmed",
        defaultValue: false,
        kind: "condition",
        affectsIds: ["tuerk-res"],
        knownText: "Direct transportation to residential intake is arranged.",
        unknownText: "Transportation to residential admission is not yet arranged.",
      },
    ],
    enablingResources: [
      {
        id: "res-medicaid-enroll",
        name: "Maryland Medicaid Presumptive Enrollment",
        role: "Coverage enrollment",
        owner: "Navigator",
        prerequisiteFor: "Gaudenzia Dual Residential",
        note: "Submit uninsured <138% FPL eligibility screen; do not assume coverage before approval.",
      },
      {
        id: "res-admission-ride",
        name: "Community Outreach Intake Transport",
        role: "Enabling transport",
        owner: "Navigator",
        prerequisiteFor: "Tuerk House Residential",
        note: "Arrange direct ride to admission once bed date is confirmed.",
      },
    ],
    programs: [
      {
        id: "west-op-darnell",
        code: "PR-081",
        modality: "OP",
        asamOffers: "ASAM 1.0",
        name: "West Baltimore Outpatient Clinic",
        kind: "Weekly outpatient (ASAM 1.0)",
        capability: false,
        capabilityDetail: "Weekly ASAM 1.0 outpatient cannot safely substitute for clinician-recommended ASAM 3.0 residential.",
        distance: "0.9 mi",
        distanceMi: 0.9,
        cost: "Sliding scale",
        opening: "3 days",
        waitDays: 3,
        languages: ["English"],
        eveningHours: false,
        telehealth: false,
        serviceLabel: "Outpatient BH",
        paperwork: "Not reached. ASAM 3.0 required.",
        intakeRequirements: ["not reached — ASAM 3.0 required"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "gaudenzia-res",
        code: "PR-084",
        modality: "Residential",
        asamOffers: "ASAM 3.0",
        name: "Gaudenzia Dual Residential",
        kind: "ASAM 3.0 residential dual program",
        capability: true,
        capabilityDetail: "ASAM 3.0 residential co-occurring SUD + mood treatment.",
        distance: "4.1 mi",
        distanceMi: 4.1,
        cost: "$0 (if grant/Medicaid)",
        opening: "Unknown",
        waitDays: null,
        openingWhenVerified: "3 days",
        waitDaysWhenVerified: 3,
        languages: ["English"],
        eveningHours: true,
        telehealth: false,
        serviceLabel: "Residential SUD + Mood (ASAM 3.0)",
        paperwork: "ASAM 3.0 evaluation · Uninsured grant/Medicaid form",
        intakeRequirements: ["ASAM 3.0 referral", "funding/grant check", "medical clearance"],
        requiresVerificationFact: "grantBedConfirmed",
        verificationCheckName: "Grant bed & funding route",
        verificationMissingReason: "State grant bed availability and uninsured funding route are not confirmed.",
        verificationOwner: "Intake",
        verificationNext: "Verify grant-funded bed availability and presumptive Medicaid intake.",
        requiresConditionFact: null,
        fixture: false,
      },
      {
        id: "tuerk-res",
        code: "PR-088",
        modality: "Residential",
        asamOffers: "ASAM 3.0",
        name: "Tuerk House Residential",
        kind: "ASAM 3.0 residential (state-funded slot)",
        capability: true,
        capabilityDetail: "ASAM 3.0 residential co-occurring SUD + mood treatment.",
        distance: "3.7 mi",
        distanceMi: 3.7,
        cost: "$0 (grant slot)",
        opening: "5 days",
        waitDays: 5,
        languages: ["English"],
        eveningHours: true,
        telehealth: false,
        serviceLabel: "Residential SUD + Mood (ASAM 3.0)",
        paperwork: "ASAM referral · TB/medical clearance",
        intakeRequirements: ["ASAM referral", "medical clearance", "admission transport"],
        requiresVerificationFact: null,
        requiresConditionFact: "intakeTransport",
        conditionCheckName: "Admission transportation",
        conditionMissingReason: "Patient has no vehicle; direct transport to residential intake is not confirmed.",
        conditionOwner: "Navigator",
        conditionNext: "Confirm outreach transport for intake day.",
        fixture: false,
      },
      {
        id: "helping-up-fixture",
        code: "PR-091",
        modality: "Residential",
        asamOffers: "ASAM 3.0",
        name: "Eastside Recovery Residential (Fixture)",
        kind: "Fixture with every check complete",
        capability: true,
        capabilityDetail: "ASAM 3.0 residential dual program.",
        distance: "4.9 mi",
        distanceMi: 4.9,
        cost: "$0 (grant fixture)",
        opening: "7 days",
        waitDays: 7,
        languages: ["English"],
        eveningHours: true,
        telehealth: false,
        serviceLabel: "Residential SUD + Mood (ASAM 3.0)",
        paperwork: "On file in this fixture",
        intakeRequirements: ["ASAM referral", "on file in fixture"],
        requiresVerificationFact: null,
        requiresConditionFact: null,
        fixture: true,
      },
    ],
  },
];

function initialsFor(name) {
  const parts = String(name || "NP").trim().split(/\s+/).filter(Boolean);
  return ((parts[0] ? parts[0][0] : "N") + (parts[1] ? parts[1][0] : "")).toUpperCase();
}

function needFromIntake(concern, asam, medicalMonitoring) {
  const base =
    asam === "3.0"
      ? concern + " residential (ASAM 3.0)"
      : asam === "2.0"
        ? concern + " IOP (ASAM 2.0)"
        : asam === "0.5"
          ? concern + " early intervention (ASAM 0.5)"
          : concern + " outpatient (ASAM 1.0)";
  return medicalMonitoring ? base + " + medical monitoring" : base;
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function createCustomCase(input) {
  const id = input.id || "custom-" + Date.now();
  const name = String(input.name || "").trim().slice(0, 80) || "New Patient";
  const age = clampInt(input.age, 5, 120, 30);
  const zip = INTAKE_OPTIONS.zips.includes(input.zip) ? input.zip : "21205";
  const language = INTAKE_OPTIONS.languages.includes(input.language) ? input.language : "English";
  const householdSize = clampInt(input.householdSize, 1, 20, 1);

  // Support both full unified intake fields AND legacy simplified test inputs
  const insuranceType =
    input.insuranceType ||
    (input.insurance && /medicaid/i.test(input.insurance)
      ? "Medicaid"
      : input.insurance && /medicare/i.test(input.insurance)
        ? "Medicare"
        : input.insurance && /uninsured/i.test(input.insurance)
          ? "Uninsured"
          : "Commercial");
  const planName =
    input.planName ||
    (input.insurance && !/^(Medicaid|Commercial|Medicare|Uninsured)$/i.test(input.insurance)
      ? input.insurance
      : insuranceType === "Medicaid"
        ? "Priority Partners"
        : insuranceType === "Uninsured"
          ? "None"
          : "CareFirst");
  const incomeBand = input.incomeBand || (insuranceType === "Medicaid" || insuranceType === "Uninsured" ? "<138% FPL" : "200–400% FPL");
  const insurance = planName && planName !== "None" && !planName.toLowerCase().includes(insuranceType.toLowerCase())
    ? insuranceType + " · " + planName
    : (input.insurance || insuranceType);

  const concern = input.concern || "Anxiety + depression";
  const asam = INTAKE_OPTIONS.asamLevels.includes(input.asam) ? input.asam : "1.0";
  const phq9 = input.phq9 !== undefined && input.phq9 !== "" ? clampInt(input.phq9, 0, 27, 14) : 14;
  const gad7 = input.gad7 !== undefined && input.gad7 !== "" ? clampInt(input.gad7, 0, 21, 16) : 16;
  const medicalMonitoring = Boolean(input.medicalMonitoring);
  const need = input.need || needFromIntake(concern, asam, medicalMonitoring);

  let barrierTags = Array.isArray(input.barriers)
    ? input.barriers.filter((t) => INTAKE_OPTIONS.barriers.includes(t))
    : [];
  if (input.noTransport && !barrierTags.includes("transportation")) barrierTags.push("transportation");
  const transportation = input.transportation || (barrierTags.includes("transportation") ? "No vehicle" : "Own vehicle");
  const telehealthOk = input.telehealthOk || "Privacy unknown";
  const maxTravelMi = clampInt(input.maxTravelMi, 1, 100, 5);
  const providerLanguagePref = input.providerLanguagePref || language;

  const hasTransportBarrier =
    Boolean(input.noTransport) ||
    barrierTags.includes("transportation") ||
    transportation === "No vehicle";
  const hasUnverifiedPayment = input.paymentUnknown !== undefined ? Boolean(input.paymentUnknown) : true;
  const hasEveningBarrier = barrierTags.includes("evening shift");

  const facts = [
    {
      id: "rideConfirmed",
      label: hasEveningBarrier ? "Evening ride / shift schedule confirmed" : "Recurring ride confirmed",
      whatIfLabel: hasEveningBarrier ? "Confirm evening ride & schedule" : "Confirm recurring ride",
      verifyLabel: "Mark ride verified",
      verifiedText: "Ride verified on record",
      defaultValue: !hasTransportBarrier,
      kind: "condition",
      affectsIds: ["custom-evening"],
      knownText: "A recurring ride is confirmed for appointments.",
      unknownText: "Reliable transportation for recurring visits is not confirmed.",
    },
    {
      id: "paymentConfirmed",
      label: "Payment route & opening verified",
      whatIfLabel: "Confirm payment route & opening",
      verifyLabel: "Mark payment & opening verified",
      verifiedText: "Payment & opening verified",
      defaultValue: !hasUnverifiedPayment,
      kind: "verification",
      affectsIds: ["custom-clinic"],
      knownText: insurance + " payment route and new-patient opening are confirmed.",
      unknownText: insurance + " payment route and new-patient opening are not confirmed.",
    },
  ];

  if (medicalMonitoring) {
    facts.push({
      id: "monitoringPartner",
      label: "Medical monitoring partner approved",
      whatIfLabel: "Confirm medical monitoring partner",
      verifyLabel: "Mark monitoring approved",
      verifiedText: "Monitoring approved",
      defaultValue: false,
      kind: "condition",
      affectsIds: ["custom-monitoring"],
      knownText: "Separate medical monitoring partner is approved by the clinician.",
      unknownText: "Required medical monitoring partner is not yet confirmed.",
    });
  }

  const modality = asam === "3.0" ? "Residential" : asam === "2.0" ? "IOP" : "OP";
  const costEst = insuranceType === "Medicaid" ? "$0" : insuranceType === "Uninsured" ? "Sliding scale" : "$25 est.";
  const summaryParts = [insurance, "ASAM " + asam];
  if (barrierTags.length) summaryParts.push(barrierTags.slice(0, 3).join(", "));
  summaryParts.push("Max travel " + maxTravelMi + " mi");

  const programs = [
    {
      id: "custom-blocked",
      code: "PR-101",
      modality: "Peer",
      asamOffers: "Peer drop-in",
      name: "Nearest Peer Drop-In",
      kind: "Peer support group (capability mismatch)",
      capability: false,
      capabilityDetail: "Peer drop-in does not meet the clinical requirement for " + need.toLowerCase() + ".",
      distance: "0.7 mi",
      distanceMi: 0.7,
      cost: "$0",
      opening: "2 days",
      waitDays: 2,
      languages: ["English", language].filter((v, i, a) => a.indexOf(v) === i),
      eveningHours: false,
      telehealth: false,
      serviceLabel: "Peer Support",
      paperwork: "Not reached. Required capability is unmet.",
      intakeRequirements: ["not reached — capability mismatch"],
      requiresVerificationFact: null,
      requiresConditionFact: null,
      fixture: false,
    },
    {
      id: "custom-clinic",
      code: "PR-104",
      modality,
      asamOffers: "ASAM " + asam,
      name: "Central Community Behavioral Health",
      kind: modality + " — " + concern,
      capability: true,
      capabilityDetail: "Matches " + need.toLowerCase() + " (ASAM " + asam + ").",
      distance: Math.min(maxTravelMi, 2.8).toFixed(1) + " mi",
      distanceMi: Math.min(maxTravelMi, 2.8),
      cost: hasUnverifiedPayment ? "Unknown" : costEst,
      opening: hasUnverifiedPayment ? "Unknown" : "7 days",
      waitDays: hasUnverifiedPayment ? null : 7,
      openingWhenVerified: "7 days",
      waitDaysWhenVerified: 7,
      languages: ["English", providerLanguagePref].filter((v, i, a) => a.indexOf(v) === i),
      eveningHours: false,
      telehealth: telehealthOk !== "No",
      serviceLabel: modality + " Behavioral Health",
      paperwork: "Insurance card · Intake assessment",
      intakeRequirements: ["referral", "proof of insurance", "intake assessment"],
      requiresVerificationFact: "paymentConfirmed",
      verificationCheckName: "Payment route & opening",
      verificationMissingReason: insurance + " payment route and new-patient opening are not confirmed.",
      verificationOwner: "Intake",
      verificationNext: "Confirm " + insurance + " payment route and next available intake.",
      requiresConditionFact: null,
      fixture: false,
    },
    {
      id: "custom-evening",
      code: "PR-108",
      modality,
      asamOffers: "ASAM " + asam,
      name: "Extended-Hours Care Program",
      kind: "Evening in-person — " + concern,
      capability: true,
      capabilityDetail: "Matches " + need.toLowerCase() + " (ASAM " + asam + ").",
      distance: (maxTravelMi + 0.4).toFixed(1) + " mi",
      distanceMi: maxTravelMi + 0.4,
      cost: costEst,
      opening: "5 days",
      waitDays: 5,
      languages: ["English", providerLanguagePref].filter((v, i, a) => a.indexOf(v) === i),
      eveningHours: true,
      telehealth: telehealthOk !== "No",
      serviceLabel: modality + " Behavioral Health",
      paperwork: "Proof of coverage · Ride plan",
      intakeRequirements: ["referral", "proof of coverage", "recurring ride confirmation"],
      requiresVerificationFact: null,
      requiresConditionFact: "rideConfirmed",
      conditionCheckName: "Ride for every visit",
      conditionMissingReason: "Every recurring visit needs a confirmed ride.",
      conditionOwner: "Navigator",
      conditionNext: "Confirm recurring transportation before scheduling.",
      fixture: false,
    },
  ];

  if (medicalMonitoring) {
    programs.push({
      id: "custom-monitoring",
      code: "PR-112",
      modality: "Psychiatry",
      asamOffers: "ASAM " + asam,
      name: "Regional Specialty Clinic (No On-Site Labs)",
      kind: "Requires external medical monitoring",
      capability: true,
      capabilityDetail: "Matches " + need.toLowerCase() + " when paired with medical monitoring.",
      distance: "3.4 mi",
      distanceMi: 3.4,
      cost: costEst,
      opening: "9 days",
      waitDays: 9,
      languages: ["English", providerLanguagePref].filter((v, i, a) => a.indexOf(v) === i),
      eveningHours: false,
      telehealth: true,
      serviceLabel: "Outpatient Psychiatry",
      paperwork: "Clinician monitoring sign-off",
      intakeRequirements: ["referral", "lab monitoring partner", "clinician sign-off"],
      requiresVerificationFact: null,
      requiresConditionFact: "monitoringPartner",
      conditionCheckName: "Medical monitoring partner",
      conditionMissingReason: "Separate medical monitoring partner and clinical sign-off are required.",
      conditionOwner: "Clinician",
      conditionNext: "Approve medical monitoring arrangement before starting care.",
      fixture: false,
    });
  } else {
    programs.push({
      id: "custom-fixture",
      code: "PR-115",
      modality,
      asamOffers: "ASAM " + asam,
      name: "Verified Community Program (Fixture)",
      kind: "Fixture with every check complete",
      capability: true,
      capabilityDetail: "Matches " + need.toLowerCase() + " (ASAM " + asam + ").",
      distance: Math.min(maxTravelMi, 3.2).toFixed(1) + " mi",
      distanceMi: Math.min(maxTravelMi, 3.2),
      cost: costEst,
      opening: "8 days",
      waitDays: 8,
      languages: ["English", providerLanguagePref].filter((v, i, a) => a.indexOf(v) === i),
      eveningHours: true,
      telehealth: telehealthOk !== "No",
      serviceLabel: modality + " Behavioral Health",
      paperwork: "On file in this fixture",
      intakeRequirements: ["intake assessment", "on file in fixture"],
      requiresVerificationFact: null,
      requiresConditionFact: null,
      fixture: true,
    });
  }

  return {
    id,
    name,
    initials: initialsFor(name),
    recordId: input.recordId || "PT-" + String(Math.floor(100000 + (Date.now() % 899999))),
    age,
    zip,
    language,
    insurance,
    level: "ASAM " + asam,
    scores: "PHQ-9 " + phq9 + " · GAD-7 " + gad7,
    need,
    summary: summaryParts.join(" · "),
    tags: barrierTags,
    intake: {
      demographics: { age, language, zip, householdSize },
      financial: {
        insuranceType,
        planName,
        incomeBand,
        coverageStatus:
          input.coverageStatus ||
          (insuranceType === "Uninsured"
            ? "Uninsured / self-pay"
            : hasUnverifiedPayment
              ? "Plan type unverified"
              : "Active on file"),
      },
      clinical: { concern, asam, phq9, gad7, medicalMonitoring },
      barriers: {
        tags: barrierTags,
        transportation,
        telehealthOk,
        maxTravelMi,
        providerLanguagePref,
      },
    },
    intakeNotes: [
      "Navigator-entered unified intake (PRAPARE · CMS HRSN · PHQ-9 · GAD-7 · ASAM).",
      "Concern: " + concern + " (ASAM " + asam + ", PHQ-9 " + phq9 + ", GAD-7 " + gad7 + ").",
      "Insurance: " + insurance + " · Income: " + incomeBand + " · Max travel: " + maxTravelMi + " mi.",
    ],
    defaultProgramId: hasTransportBarrier ? "custom-evening" : (hasUnverifiedPayment ? "custom-clinic" : programs[1].id),
    facts,
    enablingResources: [
      {
        id: "res-custom-ride",
        name: insuranceType === "Medicaid" ? "Medicaid NEMT Ride Arrangement" : "Transportation Support Arrangement",
        role: "Enabling transport",
        owner: "Navigator",
        prerequisiteFor: "Extended-Hours Care Program",
        note: "Confirm recurring ride eligibility and pickup window.",
      },
      {
        id: "res-custom-room",
        name: "Local Private Virtual Room",
        role: "Enabling virtual space",
        owner: "Clinician",
        prerequisiteFor: "Virtual modality review",
        note: "Requires clinical suitability, coverage, privacy, and device confirmation.",
      },
    ],
    programs,
  };
}

function createCaseState(patientCase) {
  const realFacts = {};
  const whatIfFacts = {};
  for (const fact of patientCase.facts) {
    realFacts[fact.id] = Boolean(fact.defaultValue);
    whatIfFacts[fact.id] = false;
  }
  return {
    realFacts,
    whatIfFacts,
    privateRoomWhatIf: false,
    previousByProgram: {},
    pathway: [],
    referralByProgram: {},
    history: [
      {
        at: "Initial",
        text: "Loaded synthetic case " + patientCase.name + " (" + patientCase.recordId + ").",
      },
    ],
  };
}

function factActive(caseState, factId, mode) {
  if (!factId) return true;
  if (caseState.realFacts[factId]) return true;
  return mode === "hypo" && Boolean(caseState.whatIfFacts[factId]);
}

function roomChecks() {
  return ROOM_CHECKS.map((name) => ({
    name,
    state: "unknown",
    detail: "Opened by the private-room what-if. Not a fact on the record.",
  }));
}

function evaluateProgram(patientCase, program, caseState, mode) {
  const room = mode === "hypo" && Boolean(caseState.privateRoomWhatIf);
  const verFactId = program.requiresVerificationFact;
  const condFactId = program.requiresConditionFact;
  const verOk = factActive(caseState, verFactId, mode);
  const condOk = factActive(caseState, condFactId, mode);
  const verRecorded = verFactId ? Boolean(caseState.realFacts[verFactId]) : true;
  const condRecorded = condFactId ? Boolean(caseState.realFacts[condFactId]) : true;

  const roomNote = room
    ? "Private-room checks are hypothetical. They are not facts, and they do not make this program feasible."
    : "";

  if (!program.capability) {
    const checks = [
      {
        name: "Required capability",
        state: "unmet",
        detail: program.capabilityDetail,
      },
      {
        name: "Payment & opening",
        state: "not-reached",
        detail: "Not reached while the capability is unmet.",
      },
      {
        name: "Access conditions",
        state: "not-reached",
        detail: program.distance + " away. Distance does not override a capability miss.",
      },
    ];
    if (room) checks.push(...roomChecks());
    return {
      status: "Blocked",
      reason: program.capabilityDetail + " Being nearby does not override that.",
      owner: "Clinician",
      next: "Review alternatives. Distance does not override the missing capability.",
      fixture: false,
      checks,
      roomNote,
    };
  }

  const checks = [
    {
      name: "Required capability",
      state: "met",
      detail: program.capabilityDetail,
    },
    {
      name: program.verificationCheckName || "Payment route & opening",
      state: !verFactId ? "met" : (verOk ? "met" : "unknown"),
      detail: !verFactId
        ? "Recorded on this fixture (" + program.opening + ")."
        : verOk
          ? (verRecorded ? "Confirmed on the real record." : "Assumed only in this what-if.")
          : program.verificationMissingReason,
    },
    {
      name: program.conditionCheckName || "Recurring access condition",
      state: !condFactId ? "not-required" : (condOk ? "met" : "unmet"),
      detail: !condFactId
        ? "No additional recurring barrier flagged for this program."
        : condOk
          ? (condRecorded ? "Confirmed on the real record." : "Assumed only in this what-if.")
          : "Not confirmed.",
    },
  ];
  if (room) checks.push(...roomChecks());

  if (verFactId && !verOk) {
    return {
      status: "Unverified",
      reason: program.verificationMissingReason,
      owner: program.verificationOwner || "Intake",
      next: program.verificationNext || "Verify payment route and opening.",
      fixture: false,
      checks,
      roomNote,
    };
  }

  if (room) {
    return {
      status: "Unverified",
      reason:
        "A private room still needs clinical suitability, coverage, privacy, and a device. Those checks are open, so this is not feasible.",
      owner: "Clinician",
      next: "Review clinical suitability, coverage, privacy, and device access. Do not treat virtual care as ready.",
      fixture: false,
      checks,
      roomNote,
    };
  }

  if (condFactId && !condOk) {
    return {
      status: "Conditional",
      reason: program.conditionMissingReason,
      owner: program.conditionOwner || "Navigator",
      next: program.conditionNext || "Resolve the access condition before scheduling.",
      fixture: false,
      checks,
      roomNote,
    };
  }

  return {
    status: "Feasible",
    reason: program.fixture
      ? "Fixture only: clinical fit and every required access check are already complete. This is not a promise of a slot."
      : "Required checks for this example are complete. This is not a promise of acceptance or a slot.",
    owner: "Intake",
    next: "Ask whether an intake slot can be offered. This is not an acceptance.",
    fixture: program.fixture,
    checks,
    roomNote,
  };
}

function askBridge(patientCase, caseState, rawQuery) {
  const q = String(rawQuery || "").trim().toLowerCase();
  const evaluated = patientCase.programs.map((program) => {
    const res = evaluateProgram(patientCase, program, caseState, "real");
    const verOk = program.requiresVerificationFact ? Boolean(caseState.realFacts[program.requiresVerificationFact]) : true;
    const waitDays =
      program.requiresVerificationFact && verOk && program.waitDaysWhenVerified !== undefined
        ? program.waitDaysWhenVerified
        : program.waitDays;
    return { program, res, waitDays };
  });

  if (!q) {
    const counts = { Feasible: 0, Conditional: 0, Unverified: 0, Blocked: 0 };
    evaluated.forEach((e) => { counts[e.res.status] = (counts[e.res.status] || 0) + 1; });
    return (
      "Real-record summary for " + patientCase.name + ": " +
      counts.Feasible + " Feasible, " + counts.Conditional + " Conditional, " +
      counts.Unverified + " Unverified, " + counts.Blocked + " Blocked. Ask about wait times, language, evening hours, distance, or why a program is blocked."
    );
  }

  if (/insur|payer|medicaid|medicare|carefirst|commercial|uninsured|cost|copay|sliding|pay|accept|financ/.test(q)) {
    const items = evaluated.map((e) => {
      const fin = evaluateFinancial(patientCase, e.program, caseState);
      return e.program.name + " (" + fin.acceptsStatus + " · " + fin.estimatedCost + " · Sliding scale: " + fin.slidingScale + ")";
    });
    return (
      "Insurance & financial check for " + patientCase.insurance + ": " +
      items.join("; ") +
      ". Payer acceptance on file is not a coverage or cost guarantee."
    );
  }

  if (/week|soon|fast|quick|wait|opening|days/.test(q)) {
    const withinWeek = evaluated
      .filter((e) => e.res.status !== "Blocked" && typeof e.waitDays === "number" && e.waitDays <= 7)
      .sort((a, b) => a.waitDays - b.waitDays);
    if (!withinWeek.length) {
      return "No non-blocked programs have a confirmed opening within 7 days on the real record. Unverified programs still require an intake check.";
    }
    return (
      "Non-blocked programs with a recorded opening within 7 days: " +
      withinWeek.map((e) => e.program.name + " (" + e.waitDays + " days · " + e.res.status + ")").join("; ") +
      ". Openings are estimates, not guaranteed slots."
    );
  }

  if (/spanish|french|mandarin|amharic|language/.test(q)) {
    const targetLang = INTAKE_OPTIONS.languages.find((l) => q.includes(l.toLowerCase())) || patientCase.language;
    const matches = evaluated.filter(
      (e) => e.res.status !== "Blocked" && (e.program.languages || []).some((l) => l.toLowerCase() === targetLang.toLowerCase())
    );
    if (!matches.length) {
      return "No non-blocked programs list " + targetLang + " on this synthetic record.";
    }
    return (
      "Non-blocked programs listing " + targetLang + ": " +
      matches.map((e) => e.program.name + " (" + e.res.status + ")").join("; ") + "."
    );
  }

  if (/evening|night|after work|shift/.test(q)) {
    const matches = evaluated.filter((e) => e.res.status !== "Blocked" && e.program.eveningHours);
    if (!matches.length) {
      return "No non-blocked programs list evening hours on this record.";
    }
    return (
      "Non-blocked programs with evening hours: " +
      matches.map((e) => e.program.name + " (" + e.res.status + " — " + e.res.reason + ")").join("; ")
    );
  }

  if (/telehealth|virtual|remote|video/.test(q)) {
    const matches = evaluated.filter((e) => e.res.status !== "Blocked" && e.program.telehealth);
    if (!matches.length) {
      return "No non-blocked programs support telehealth for this case.";
    }
    return (
      "Programs offering telehealth: " +
      matches.map((e) => e.program.name + " (" + e.res.status + ")").join("; ") +
      ". Virtual care still requires clinical suitability, coverage, privacy, and device checks."
    );
  }

  if (/block|why|fail|mismatch|cannot/.test(q)) {
    const blocked = evaluated.filter((e) => e.res.status === "Blocked");
    if (!blocked.length) return "No programs are Blocked for " + patientCase.name + ".";
    return blocked.map((e) => e.program.name + " is Blocked (" + e.program.distance + "): " + e.res.reason).join(" ");
  }

  if (/feasible|ready|green/.test(q)) {
    const feasible = evaluated.filter((e) => e.res.status === "Feasible");
    if (!feasible.length) return "No programs are Feasible on the real record yet.";
    return (
      "Feasible on the real record: " +
      feasible.map((e) => e.program.name + (e.res.fixture ? " (fixture)" : "")).join("; ") +
      ". Feasible still does not guarantee acceptance or an appointment."
    );
  }

  if (/close|near|distance|mile/.test(q)) {
    const sorted = evaluated
      .filter((e) => e.res.status !== "Blocked")
      .sort((a, b) => (a.program.distanceMi || 99) - (b.program.distanceMi || 99));
    return (
      "Closest clinically eligible programs (Blocked programs excluded from distance ranking): " +
      sorted.map((e) => e.program.name + " (" + e.program.distance + " · " + e.res.status + ")").join("; ") + "."
    );
  }

  return (
    "Evaluated programs for " + patientCase.name + " (real record): " +
    evaluated.map((e) => e.program.name + " — " + e.res.status + " (" + e.program.distance + ", " + e.program.opening + ")").join(" | ")
  );
}

function verifyFact(patientCase, caseState, factId, nextValue) {
  const value = typeof nextValue === "boolean" ? nextValue : true;
  if (Boolean(caseState.realFacts[factId]) === value) return caseState;

  const previousByProgram = { ...caseState.previousByProgram };
  for (const program of patientCase.programs) {
    if (program.requiresConditionFact === factId || program.requiresVerificationFact === factId) {
      const before = evaluateProgram(patientCase, program, caseState, "real");
      previousByProgram[program.id] = { status: before.status, reason: before.reason };
    }
  }

  const fact = patientCase.facts.find((f) => f.id === factId);
  const label = fact ? fact.label : factId;
  const action = value ? "Verified on real record: " : "Reopened on real record: ";

  return {
    ...caseState,
    realFacts: { ...caseState.realFacts, [factId]: value },
    previousByProgram,
    history: [
      { at: "Updated", text: action + label + ". Affected programs recalculated." },
      ...caseState.history,
    ],
  };
}

function toggleWhatIf(caseState, factId, enabled) {
  return {
    ...caseState,
    whatIfFacts: { ...caseState.whatIfFacts, [factId]: Boolean(enabled) },
  };
}

function addToPathway(patientCase, caseState, item) {
  if (caseState.pathway.some((entry) => entry.id === item.id)) return caseState;
  if (item.type === "program") {
    const program = patientCase.programs.find((p) => p.id === item.id);
    if (!program || !program.capability) return caseState;
  }
  const initialEvent = (caseState.referralByProgram && caseState.referralByProgram[item.id]) || "Draft";
  const entry = {
    id: item.id,
    type: item.type,
    name: item.name,
    role: item.role || (item.type === "program" ? "Clinical service" : "Enabling resource"),
    owner: item.owner || "Navigator",
    prerequisiteFor: item.prerequisiteFor || "",
    note: item.note || "",
    event: initialEvent,
  };
  return {
    ...caseState,
    pathway: [...caseState.pathway, entry],
    history: [
      { at: "Pathway", text: "Added " + entry.name + " (" + entry.role + ") to proposed pathway." },
      ...caseState.history,
    ],
  };
}

function removeFromPathway(caseState, itemId) {
  const existing = caseState.pathway.find((entry) => entry.id === itemId);
  if (!existing) return caseState;
  return {
    ...caseState,
    pathway: caseState.pathway.filter((entry) => entry.id !== itemId),
    history: [
      { at: "Pathway", text: "Removed " + existing.name + " from proposed pathway." },
      ...caseState.history,
    ],
  };
}

function setPathwayEvent(caseState, itemId, eventStatus) {
  if (!REFERRAL_EVENTS.includes(eventStatus)) return caseState;
  const target = caseState.pathway.find((entry) => entry.id === itemId);
  const prevRefEvent = (caseState.referralByProgram && caseState.referralByProgram[itemId]) || "Draft";
  if ((!target && prevRefEvent === eventStatus) || (target && target.event === eventStatus && prevRefEvent === eventStatus)) {
    return caseState;
  }
  const nextReferralByProgram = { ...(caseState.referralByProgram || {}), [itemId]: eventStatus };
  const labelName = target ? target.name : itemId;
  return {
    ...caseState,
    referralByProgram: nextReferralByProgram,
    pathway: caseState.pathway.map((entry) =>
      entry.id === itemId ? { ...entry, event: eventStatus } : entry
    ),
    history: [
      { at: "Event", text: labelName + " referral event recorded as " + eventStatus + "." },
      ...caseState.history,
    ],
  };
}

function buildReferralPackage(patientCase, program, caseState) {
  const real = evaluateProgram(patientCase, program, caseState, "real");
  const pathwayEntry = caseState.pathway.find((e) => e.id === program.id);
  const currentEvent =
    (pathwayEntry && pathwayEntry.event) ||
    (caseState.referralByProgram && caseState.referralByProgram[program.id]) ||
    "Draft";

  let hash = 0;
  const seed = patientCase.recordId + ":" + program.id;
  for (let i = 0; i < seed.length; i++) hash = ((hash * 31) + seed.charCodeAt(i)) % 9000;
  const refId = "REF-" + String(1000 + hash);

  const barriersText = patientCase.tags && patientCase.tags.length
    ? "Barriers flagged: " + patientCase.tags.join(", ") + "."
    : "No access barriers flagged.";
  const navigatorNote =
    patientCase.intake.clinical.concern +
    ", ASAM " + patientCase.intake.clinical.asam +
    " (PHQ-9 " + patientCase.intake.clinical.phq9 + ", GAD-7 " + patientCase.intake.clinical.gad7 + "). " +
    barriersText + " Real status: " + real.status + ".";

  const order = ["Draft", "Prepared", "Submitted", "Accepted", "Scheduled", "Attended"];
  const idx = order.indexOf(currentEvent);
  const timeline = [
    { key: "Draft", title: "Draft created", sub: "Assembled from real intake + selected program" },
    { key: "Prepared", title: "Prepared for review", sub: "Routed for clinician / intake review" },
    { key: "Submitted", title: "Submitted to program", sub: "Sent — submission does not imply acceptance" },
    { key: "Accepted", title: "Accepted by program", sub: "Explicit program acceptance recorded" },
    { key: "Scheduled", title: "Intake scheduled", sub: "Confirmed date & time (not yet attended)" },
    { key: "Attended", title: "Intake attended", sub: "Day-30 goal: treatment begins" },
  ].map((step, i) => ({
    ...step,
    state:
      currentEvent === "Declined" || currentEvent === "Unknown"
        ? (i === 0 ? "done" : "pending")
        : i < idx
          ? "done"
          : i === idx
            ? "current"
            : "pending",
  }));

  return {
    refId,
    sendable: real.status !== "Blocked",
    status: real.status,
    currentEvent,
    patientName: patientCase.name,
    programName: program.name,
    serviceLabel: program.serviceLabel || "Outpatient BH",
    fhir: "FHIR: ServiceRequest + Task",
    navigatorNote,
    timeline,
  };
}

function draftCaseEmail(patientCase, program, caseState) {
  const real = evaluateProgram(patientCase, program, caseState, "real");
  const disclaimer =
    "This email does not promise acceptance, coverage, cost, or an appointment.";

  if (real.status === "Blocked") {
    return {
      sendable: false,
      subject: "",
      body: [
        "Do not send a referral.",
        program.name + " does not meet the clinical requirement for " + patientCase.need.toLowerCase() + ".",
        program.capabilityDetail,
        "Distance: " + program.distance + ". Being closer does not override that miss.",
        "Clinician reviews alternatives.",
        disclaimer,
      ].join("\n"),
    };
  }

  const known = [
    "Patient: " + patientCase.name + ", synthetic record " + patientCase.recordId + ".",
    "Request: " + patientCase.need + ".",
    "Coverage on file: " + patientCase.insurance + ". This is a payer name on the record, not a coverage decision.",
    "Preferred language: " + patientCase.language + ".",
  ];

  const unknown = ["Private space for virtual care is unknown."];

  for (const fact of patientCase.facts) {
    if (caseState.realFacts[fact.id]) {
      known.push(fact.knownText);
    } else if (
      program.requiresConditionFact === fact.id ||
      program.requiresVerificationFact === fact.id
    ) {
      unknown.push(fact.unknownText);
    }
  }

  let ask;
  if (real.status === "Unverified") {
    ask =
      "Please confirm payment route and whether a new-patient opening exists for " +
      patientCase.need.toLowerCase() +
      " at your program. This note does not authorize payment or reserve a slot.";
  } else if (real.status === "Conditional") {
    ask =
      real.reason +
      " Please wait for our team (" +
      real.owner +
      ") to confirm that condition before offering a slot. This note does not reserve an appointment.";
  } else {
    ask =
      "Please tell us if an intake slot can be offered. A reply is not an acceptance and does not create an appointment.";
  }

  return {
    sendable: true,
    subject: patientCase.need + " inquiry — " + patientCase.name + " (synthetic) — " + program.name,
    body: [
      "To: " + program.name,
      "This draft is shown here and is not sent.",
      "",
      "Known",
      ...known.map((line) => "- " + line),
      "",
      "Unknown",
      ...unknown.map((line) => "- " + line),
      "",
      "Ask",
      ask,
      "",
      disclaimer,
    ].join("\n"),
  };
}

const PRINT_I18N = {
  en: {
    lang: "en",
    title: "Patient care summary",
    age: "Age",
    zip: "ZIP",
    disclaimer: "Synthetic example. Not a real patient. Not a guarantee of acceptance, coverage, or an appointment.",
    needLabel: "Requested care & clinical intake",
    barriers: "Barriers",
    accessLabel: "Program access & insurance summary (real record)",
    unknownLabel: "Still unknown",
    privateUnknown: "Private space for virtual care is unknown.",
    pathwayLabel: "Proposed care pathway",
    nextLabel: "Next steps & owners",
    owner: "Owner",
    statusWord: "Status",
    insuranceWord: "Insurance",
    statuses: { Blocked: "Blocked", Unverified: "Unverified", Conditional: "Conditional", Feasible: "Feasible" },
    finStatuses: { Accepted: "Accepted", Unverified: "Unverified", "Not accepted": "Not accepted", "Not reached": "Not reached" },
    owners: { Clinician: "Clinician", Navigator: "Navigator", Intake: "Intake" },
    reasonByStatus: {
      Blocked: "Does not meet the required clinical capability. Being nearby does not override that.",
      Unverified: "Payment route and/or new-patient opening are not confirmed.",
      Conditional: "Access condition must be confirmed before scheduling.",
      Feasible: "Required checks for this example are complete. This is not a promise of acceptance or a slot.",
    },
    nextByStatus: {
      Blocked: "Review alternatives. Distance does not override the missing capability.",
      Unverified: "Confirm payment route and whether a new-patient opening exists.",
      Conditional: "Confirm the open access condition before scheduling.",
      Feasible: "Ask whether an intake slot can be offered. This is not an acceptance.",
    },
  },
  es: {
    lang: "es",
    title: "Resumen de atención del paciente",
    age: "Edad",
    zip: "Código postal",
    disclaimer: "Ejemplo sintético. No es un paciente real. No garantiza aceptación, cobertura ni una cita.",
    needLabel: "Atención solicitada e ingreso clínico",
    barriers: "Barreras",
    accessLabel: "Resumen de acceso y seguro por programa (registro real)",
    unknownLabel: "Aún se desconoce",
    privateUnknown: "No se sabe si hay un espacio privado para la atención virtual.",
    pathwayLabel: "Plan de atención propuesto",
    nextLabel: "Próximos pasos y responsables",
    owner: "Responsable",
    statusWord: "Estado",
    insuranceWord: "Seguro",
    statuses: { Blocked: "No corresponde", Unverified: "Sin confirmar", Conditional: "Condicional", Feasible: "Alcanzable" },
    finStatuses: { Accepted: "Aceptado", Unverified: "Sin confirmar", "Not accepted": "No aceptado", "Not reached": "No evaluado" },
    owners: { Clinician: "Clínico", Navigator: "Navegador", Intake: "Admisión" },
    reasonByStatus: {
      Blocked: "No cumple con la capacidad clínica requerida. Estar cerca no cambia esto.",
      Unverified: "Falta confirmar la vía de pago y/o un cupo para pacientes nuevos.",
      Conditional: "Se debe confirmar la condición de acceso pendiente antes de programar.",
      Feasible: "Las verificaciones requeridas para este ejemplo están completas. No garantiza aceptación ni cita.",
    },
    nextByStatus: {
      Blocked: "Revisar alternativas. La distancia no reemplaza la capacidad clínica.",
      Unverified: "Confirmar la vía de pago y si existe un cupo disponible.",
      Conditional: "Confirmar la condición de acceso pendiente antes de programar.",
      Feasible: "Consultar si hay un cupo de admisión disponible. Esto no implica aceptación.",
    },
  },
  fr: {
    lang: "fr",
    title: "Résumé du parcours de soins du patient",
    age: "Âge",
    zip: "Code postal",
    disclaimer: "Exemple synthétique. Ce n'est pas un vrai patient. Aucune garantie d'acceptation, de couverture ou de rendez-vous.",
    needLabel: "Soins demandés et évaluation initiale",
    barriers: "Obstacles",
    accessLabel: "Résumé d'accès et d'assurance par programme (dossier réel)",
    unknownLabel: "Encore inconnu",
    privateUnknown: "La disponibilité d'un espace privé pour la téléconsultation est inconnue.",
    pathwayLabel: "Parcours de soins proposé",
    nextLabel: "Prochaines étapes et responsables",
    owner: "Responsable",
    statusWord: "Statut",
    insuranceWord: "Assurance",
    statuses: { Blocked: "Bloqué", Unverified: "Non vérifié", Conditional: "Conditionnel", Feasible: "Faisable" },
    finStatuses: { Accepted: "Acceptée", Unverified: "Non vérifiée", "Not accepted": "Non acceptée", "Not reached": "Non évaluée" },
    owners: { Clinician: "Clinicien", Navigator: "Navigateur", Intake: "Admission" },
    reasonByStatus: {
      Blocked: "Ne répond pas à la capacité clinique requise. La proximité ne compense pas cet écart.",
      Unverified: "Le mode de paiement et/ou la disponibilité pour un nouveau patient ne sont pas confirmés.",
      Conditional: "La condition d'accès ouverte doit être confirmée avant la planification.",
      Feasible: "Les vérifications requises pour cet exemple sont complètes. Ceci ne garantit ni acceptation ni créneau.",
    },
    nextByStatus: {
      Blocked: "Examiner d'autres options. La distance ne remplace pas la capacité clinique.",
      Unverified: "Confirmer le mode de paiement et la disponibilité d'un créneau d'admission.",
      Conditional: "Confirmer la condition d'accès ouverte avant de fixer un rendez-vous.",
      Feasible: "Demander si un créneau d'admission peut être proposé. Ceci ne vaut pas acceptation.",
    },
  },
};

function buildPrintSheet(patientCase, caseState, lang) {
  const code = PRINT_I18N[lang] ? lang : "en";
  const t = PRINT_I18N[code];

  const lines = patientCase.programs.map((program) => {
    const result = evaluateProgram(patientCase, program, caseState, "real");
    const fin = evaluateFinancial(patientCase, program, caseState);
    const statusText = t.statuses[result.status] || result.status;
    const ownerText = t.owners[result.owner] || result.owner;
    const finText = t.finStatuses[fin.acceptsStatus] || fin.acceptsStatus;
    const reasonText = code === "en" ? result.reason : t.reasonByStatus[result.status];
    const nextText = code === "en" ? result.next : t.nextByStatus[result.status];
    return {
      id: program.id,
      name: program.name,
      status: result.status,
      text: statusText + ". " + reasonText + " (" + t.insuranceWord + ": " + finText + " · " + fin.estimatedCost + ")",
      next: program.name + ": " + ownerText + " — " + nextText,
    };
  });

  const unknowns = [t.privateUnknown];
  for (const fact of patientCase.facts) {
    if (!caseState.realFacts[fact.id]) {
      unknowns.push(
        code === "en"
          ? fact.unknownText
          : code === "es"
            ? "Sin confirmar en el registro real: " + fact.label + "."
            : "Non confirmé dans le dossier réel : " + fact.label + "."
      );
    }
  }

  const pathway = caseState.pathway.map((item) => {
    const ownerText = t.owners[item.owner] || item.owner;
    return item.name + " (" + item.role + ") — " + t.owner + ": " + ownerText + " · " + t.statusWord + ": " + item.event;
  });

  return {
    lang: t.lang,
    title: t.title,
    patientLine:
      patientCase.name + " · " + patientCase.recordId + " · " + t.age + " " + patientCase.age +
      " · " + t.zip + " " + patientCase.zip + " · " + patientCase.level,
    disclaimer: t.disclaimer,
    needLabel: t.needLabel,
    need:
      patientCase.need + " (" + patientCase.insurance + ") · " + patientCase.scores +
      (patientCase.tags.length ? " · " + t.barriers + ": " + patientCase.tags.join(", ") : ""),
    accessLabel: t.accessLabel,
    lines,
    unknownLabel: t.unknownLabel,
    unknowns,
    pathwayLabel: t.pathwayLabel,
    pathway,
    nextLabel: t.nextLabel,
    next: lines.map((line) => line.next),
  };
}

// --- Backwards-compatible Maria R. exports used by test_rules.js ---
const MARIA = CASES[0];
const PROGRAMS = MARIA.programs.map((p) => ({
  id: p.id,
  name: p.name,
  kind: p.kind,
  capability: p.capability,
  distance: p.distance,
  cost: p.cost,
  opening: p.opening,
  paperwork: p.paperwork,
  needsRide: p.requiresConditionFact === "rideConfirmed",
  paymentUnknown: p.requiresVerificationFact === "daybridgeVerified",
  openingUnknown: p.requiresVerificationFact === "daybridgeVerified",
  fixture: p.fixture,
}));

function initialState() {
  return {
    rideConfirmed: false,
    rideWhatIf: false,
    privateRoomWhatIf: false,
    previous: null,
  };
}

function toMariaCaseState(state) {
  return {
    realFacts: { rideConfirmed: Boolean(state.rideConfirmed), daybridgeVerified: false },
    whatIfFacts: { rideConfirmed: Boolean(state.rideWhatIf), daybridgeVerified: false },
    privateRoomWhatIf: Boolean(state.privateRoomWhatIf),
    previousByProgram: state.previous ? { evening: state.previous } : {},
    pathway: [],
    referralByProgram: {},
    history: [],
  };
}

function decide(program, state, mode) {
  const realProgram = MARIA.programs.find((p) => p.id === program.id) || MARIA.programs[0];
  return evaluateProgram(MARIA, realProgram, toMariaCaseState(state), mode);
}

function verifyRide(state) {
  if (state.rideConfirmed) return state;
  const evening = PROGRAMS.find((p) => p.id === "evening");
  const before = decide(evening, state, "real");
  return {
    rideConfirmed: true,
    rideWhatIf: state.rideWhatIf,
    privateRoomWhatIf: state.privateRoomWhatIf,
    previous: { status: before.status, reason: before.reason },
  };
}

function draftEmail(program, state) {
  const realProgram = MARIA.programs.find((p) => p.id === program.id) || MARIA.programs[0];
  return draftCaseEmail(MARIA, realProgram, toMariaCaseState(state));
}

function printSheet(state) {
  const enSheet = buildPrintSheet(MARIA, toMariaCaseState(state));
  const esLines = MARIA.programs.map((program) => {
    if (program.id === "eastside") {
      return { id: program.id, name: program.name, text: "No corresponde. El cuidado en grupo no es la terapia ambulatoria individual pedida." };
    }
    if (program.id === "daybridge") {
      return { id: program.id, name: program.name, text: "Sin confirmar. Falta la vía de pago y un cupo para pacientes nuevos." };
    }
    if (program.id === "evening") {
      return {
        id: program.id,
        name: program.name,
        text: state.rideConfirmed
          ? "El transporte para cada visita ya está confirmado, así que en este ejemplo el programa figura como alcanzable."
          : "Es posible solo si hay transporte confirmado para cada visita.",
      };
    }
    return { id: program.id, name: program.name, text: "En este ejemplo figura como alcanzable porque las verificaciones ya están hechas." };
  });
  const esUnknowns = ["No se sabe si hay un espacio privado para la atención virtual."];
  if (!state.rideConfirmed) esUnknowns.push("No hay transporte confirmado para cada visita de la tarde.");

  return {
    en: {
      title: "Patient detail",
      disclaimer: enSheet.disclaimer,
      needLabel: "Need",
      need: "Outpatient therapy, requested by the clinician.",
      accessLabel: "Access summary",
      lines: enSheet.lines.map((l) => ({
        id: l.id,
        name: l.name,
        text: l.id === "evening" && state.rideConfirmed
          ? "The ride for every visit is now confirmed, so this example treats the program as reachable."
          : l.text,
      })),
      unknownLabel: "Still unknown",
      unknowns: state.rideConfirmed
        ? ["Private space for virtual care is unknown."]
        : ["Private space for virtual care is unknown.", "A ride for every evening visit is not confirmed."],
      nextLabel: "Next step",
      next: enSheet.next,
    },
    es: {
      title: "Detalle de la paciente",
      disclaimer: "Ejemplo sintético. No es una paciente real. No garantiza aceptación, cobertura ni una cita.",
      needLabel: "Necesidad",
      need: "Terapia ambulatoria, pedida por el clínico.",
      accessLabel: "Resumen de acceso",
      lines: esLines,
      unknownLabel: "Aún se desconoce",
      unknowns: esUnknowns,
      nextLabel: "Siguiente paso",
      next: enSheet.next,
    },
  };
}

const Bridge = {
  CASES,
  INTAKE_OPTIONS,
  REFERRAL_EVENTS,
  defaultTransportPlan,
  evaluateFinancial,
  createCustomCase,
  createCaseState,
  evaluateProgram,
  askBridge,
  verifyFact,
  toggleWhatIf,
  addToPathway,
  removeFromPathway,
  setPathwayEvent,
  buildReferralPackage,
  draftCaseEmail,
  buildPrintSheet,
  PROGRAMS,
  initialState,
  decide,
  verifyRide,
  draftEmail,
  printSheet,
};

if (typeof module !== "undefined" && module.exports) module.exports = Bridge;
globalThis.Bridge = Bridge;
globalThis.RooRouting = Bridge;
