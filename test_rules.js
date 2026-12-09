const assert = require("assert");
const {
  CASES,
  INTAKE_OPTIONS,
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
} = require("./rules");

// --- Original Maria R. contract ---
const byId = (id) => PROGRAMS.find((program) => program.id === id);
const east = byId("eastside");
const day = byId("daybridge");
const evening = byId("evening");
const west = byId("westside");

const base = initialState();
assert.equal(decide(east, base, "real").status, "Blocked");
assert.equal(decide(day, base, "real").status, "Unverified");
assert.equal(decide(evening, base, "real").status, "Conditional");
assert.equal(decide(west, base, "real").status, "Feasible");
assert.equal(decide(west, base, "real").fixture, true);
assert.equal(PROGRAMS.length, 4);

const whatIf = { ...base, rideWhatIf: true, privateRoomWhatIf: false };
assert.equal(decide(evening, whatIf, "hypo").status, "Feasible");
assert.equal(decide(evening, whatIf, "real").status, "Conditional");
assert.ok(decide(evening, whatIf, "hypo").checks.some((c) => c.detail === "Assumed only in this what-if."));
assert.ok(decide(evening, whatIf, "real").checks.some((c) => c.detail === "Not confirmed."));
assert.equal(decide(east, whatIf, "hypo").status, "Blocked");

const room = { ...whatIf, privateRoomWhatIf: true };
for (const program of PROGRAMS) {
  assert.notEqual(decide(program, room, "hypo").status, "Feasible");
}
assert.equal(decide(west, room, "real").status, "Feasible");
assert.equal(decide(east, room, "hypo").status, "Blocked");
assert.ok(decide(west, room, "hypo").checks.some((c) => /Device/i.test(c.name)));

const draftWhileImagined = draftEmail(evening, room);
assert.equal(draftWhileImagined.sendable, true);
assert.ok(/not confirmed/i.test(draftWhileImagined.body));
assert.ok(!/ride is confirmed/i.test(draftWhileImagined.body));
assert.ok(!/what-if|hypothetical/i.test(draftWhileImagined.body));
assert.ok(/does not promise acceptance, coverage, cost, or an appointment/i.test(draftWhileImagined.body));

const blocked = draftEmail(east, base);
assert.equal(blocked.sendable, false);
assert.ok(/Do not send/i.test(blocked.body));
assert.equal(blocked.subject, "");

const beforePrint = printSheet(base);
const verified = verifyRide(base);
assert.equal(verified.previous.status, "Conditional");
assert.equal(verified.previous.reason, "Every visit needs a confirmed ride.");
assert.equal(decide(evening, verified, "real").status, "Feasible");

const afterPrint = printSheet(verified);
assert.ok(beforePrint.en.unknowns.some((line) => /ride/i.test(line)));
assert.ok(!afterPrint.en.unknowns.some((line) => /ride/i.test(line)));
assert.deepEqual(printSheet(room), beforePrint);
assert.equal(verifyRide(verified), verified);

// --- Full Unified Intake, Multi-Case, Ask Bridge, Transport Plan, Referral Package ---
assert.equal(CASES.length, 5);
assert.equal(INTAKE_OPTIONS.barriers.length, 7);
assert.equal(INTAKE_OPTIONS.asamLevels.length, 4);

// Jordan T.: concurrent schedule conflict + CareFirst unverified
const jordan = CASES.find((c) => c.id === "jordan");
let jState = createCaseState(jordan);
const jHarbor = jordan.programs.find((p) => p.id === "harbor-youth");
const jChesapeake = jordan.programs.find((p) => p.id === "chesapeake-youth");
const jBayview = jordan.programs.find((p) => p.id === "bayview-adult");
assert.equal(evaluateProgram(jordan, jBayview, jState, "real").status, "Blocked");
assert.equal(evaluateProgram(jordan, jChesapeake, jState, "real").status, "Unverified");
assert.equal(evaluateProgram(jordan, jHarbor, jState, "real").status, "Conditional");

jState = toggleWhatIf(jState, "scheduleResolved", true);
assert.equal(evaluateProgram(jordan, jHarbor, jState, "hypo").status, "Feasible");
assert.equal(evaluateProgram(jordan, jHarbor, jState, "real").status, "Conditional");

jState = verifyFact(jordan, jState, "scheduleResolved", true);
assert.equal(evaluateProgram(jordan, jHarbor, jState, "real").status, "Feasible");
assert.equal(jState.previousByProgram["harbor-youth"].status, "Conditional");

// Blocked program cannot be added to pathway & referral package is not sendable
const blockedAttempt = addToPathway(jordan, jState, { id: "bayview-adult", type: "program", name: jBayview.name });
assert.equal(blockedAttempt.pathway.length, 0);
assert.equal(buildReferralPackage(jordan, jBayview, jState).sendable, false);

// Valid clinical service + enabling resource compose cleanly and sync referral package timeline
jState = addToPathway(jordan, jState, { id: "harbor-youth", type: "program", name: jHarbor.name, owner: "Intake" });
jState = addToPathway(jordan, jState, { id: "res-med-resched", type: "resource", name: "Move Medical Follow-Up", owner: "Navigator" });
assert.equal(jState.pathway.length, 2);
jState = setPathwayEvent(jState, "harbor-youth", "Submitted");
assert.equal(jState.pathway.find((p) => p.id === "harbor-youth").event, "Submitted");
const pkg = buildReferralPackage(jordan, jHarbor, jState);
assert.equal(pkg.sendable, true);
assert.equal(pkg.currentEvent, "Submitted");
assert.equal(pkg.timeline.find((t) => t.key === "Submitted").state, "current");
assert.equal(pkg.timeline.find((t) => t.key === "Accepted").state, "pending");
jState = removeFromPathway(jState, "res-med-resched");
assert.equal(jState.pathway.length, 1);

// Ask Bridge deterministic answers & Insurance/Financial acceptance checks
const mariaCase = CASES[0];
const mState = createCaseState(mariaCase);
assert.ok(/Evening Harbor/i.test(askBridge(mariaCase, mState, "Which can start within a week?")));
assert.ok(/Eastside Group Care is Blocked/i.test(askBridge(mariaCase, mState, "Why is a program blocked?")));
assert.ok(/Insurance & financial check/i.test(askBridge(mariaCase, mState, "Which accept Medicaid and what is the cost?")));
assert.equal(defaultTransportPlan(mariaCase.programs[2], mariaCase).length, 3);
assert.equal(evaluateFinancial(mariaCase, mariaCase.programs[0], mState).acceptsStatus, "Not reached");
assert.equal(evaluateFinancial(mariaCase, mariaCase.programs[1], mState).acceptsStatus, "Unverified");
assert.equal(evaluateFinancial(mariaCase, mariaCase.programs[2], mState).acceptsStatus, "Accepted");
assert.equal(
  evaluateFinancial(mariaCase, { ...mariaCase.programs[2], acceptedTypes: ["Commercial"] }, mState).acceptsStatus,
  "Not accepted"
);

// Devon K.: psychiatric + medical monitoring dependency
const devon = CASES.find((c) => c.id === "devon");
let dState = createCaseState(devon);
const patapsco = devon.programs.find((p) => p.id === "patapsco-psych");
assert.equal(evaluateProgram(devon, patapsco, dState, "real").status, "Conditional");
dState = verifyFact(devon, dState, "monitoringPartner", true);
assert.equal(evaluateProgram(devon, patapsco, dState, "real").status, "Feasible");
const dMail = draftCaseEmail(devon, patapsco, dState);
assert.equal(dMail.sendable, true);
assert.ok(/approved by the clinician/i.test(dMail.body));

// Complete Unified Intake custom synthetic patient (all PRAPARE/HRSN/PHQ-9/GAD-7/ASAM fields)
const custom = createCustomCase({
  name: "Samira P.",
  age: 29,
  zip: "21215",
  language: "French",
  householdSize: 3,
  insuranceType: "Commercial",
  planName: "CareFirst",
  incomeBand: "200–400% FPL",
  concern: "Dual (SUD + mood)",
  asam: "2.0",
  phq9: 18,
  gad7: 15,
  medicalMonitoring: true,
  barriers: ["transportation", "childcare", "evening shift"],
  transportation: "No vehicle",
  telehealthOk: "Yes",
  maxTravelMi: 6,
  providerLanguagePref: "French",
});
let cState = createCaseState(custom);
assert.equal(custom.intake.demographics.zip, "21215");
assert.equal(custom.intake.clinical.asam, "2.0");
assert.equal(custom.intake.barriers.tags.length, 3);
assert.equal(evaluateProgram(custom, custom.programs[0], cState, "real").status, "Blocked");
assert.equal(evaluateProgram(custom, custom.programs[1], cState, "real").status, "Unverified");
assert.equal(evaluateProgram(custom, custom.programs[2], cState, "real").status, "Conditional");
assert.equal(evaluateProgram(custom, custom.programs[3], cState, "real").status, "Conditional");
const cSheet = buildPrintSheet(custom, cState);
assert.ok(/Samira P\./.test(cSheet.patientLine));
const esSheet = buildPrintSheet(custom, cState, "es");
assert.equal(esSheet.lang, "es");
assert.ok(/Resumen de atención/i.test(esSheet.title));
assert.ok(/No garantiza aceptación/i.test(esSheet.disclaimer));
assert.equal(esSheet.lines.length, cSheet.lines.length);
const frSheet = buildPrintSheet(custom, cState, "fr");
assert.equal(frSheet.lang, "fr");
assert.ok(/Résumé du parcours/i.test(frSheet.title));
assert.ok(/Aucune garantie d'acceptation/i.test(frSheet.disclaimer));
assert.equal(frSheet.lines.length, cSheet.lines.length);

// Input clamping & boundary hardening
const edge = createCustomCase({
  name: "   ",
  age: -50,
  zip: "INVALID",
  phq9: 999,
  gad7: -3,
  maxTravelMi: 0,
  barriers: ["transportation", "<script>alert(1)</script>"],
});
assert.equal(edge.name, "New Patient");
assert.equal(edge.age, 5);
assert.equal(edge.zip, "21205");
assert.equal(edge.intake.clinical.phq9, 27);
assert.equal(edge.intake.clinical.gad7, 0);
assert.equal(edge.intake.barriers.maxTravelMi, 1);
assert.deepEqual(edge.tags, ["transportation"]);

console.log("ok");
