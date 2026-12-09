(function () {
  const {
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
  } = Bridge;

  const hardcodedById = Object.fromEntries(CASES.map((c) => [c.id, c]));
  const cases = [...CASES];
  const stateByCase = {};
  const selectedProgramByCase = {};
  for (const c of cases) {
    stateByCase[c.id] = createCaseState(c);
    selectedProgramByCase[c.id] = c.defaultProgramId || c.programs[0].id;
  }

  let activeCaseId = cases[0].id;
  let activeStep = "intake"; // intake | shortlist | detail | referral
  let intakeFormMode = null; // null | "new" | "edit"
  let editingName = false;
  let printLang = "en";
  let askQuery = "";
  let askAnswer = "";
  let copyTimer = null;

  const railEl = document.getElementById("patient-rail");
  const stageEl = document.getElementById("stage");
  const resetBtn = document.getElementById("reset-case");
  const printLangEl = document.getElementById("print-lang");
  const printBtn = document.getElementById("print-pdf");
  const stepTabs = Array.from(document.querySelectorAll("[data-step]"));

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function safeAttrSelector(attr, value) {
    const escaped = typeof CSS !== "undefined" && CSS.escape
      ? CSS.escape(String(value))
      : String(value).replace(/["\\]/g, "\\$&");
    return "[" + attr + '="' + escaped + '"]';
  }

  function currentCase() {
    return cases.find((c) => c.id === activeCaseId) || cases[0];
  }

  function currentState() {
    return stateByCase[activeCaseId];
  }

  function setState(next) {
    stateByCase[activeCaseId] = next;
  }

  function selectedProgram(patientCase) {
    const id = selectedProgramByCase[patientCase.id];
    return patientCase.programs.find((p) => p.id === id) || patientCase.programs[0];
  }

  function statusBadge(status) {
    return '<span class="status status-' + status + '">' + status + "</span>";
  }

  function optionsHtml(list, selected) {
    return list.map((item) =>
      '<option value="' + escapeHtml(item) + '"' + (String(item) === String(selected) ? " selected" : "") + ">" +
      escapeHtml(item) + "</option>"
    ).join("");
  }

  function initialsFor(name) {
    const parts = String(name || "PT").trim().split(/\s+/).filter(Boolean);
    return ((parts[0] ? parts[0][0] : "P") + (parts[1] ? parts[1][0] : "")).toUpperCase();
  }

  function caseIsModified(patientCase, caseState) {
    const orig = hardcodedById[patientCase.id];
    if (orig && orig !== patientCase) return true;
    if (caseState.privateRoomWhatIf || caseState.pathway.length > 0) return true;
    if (Object.keys(caseState.referralByProgram || {}).length > 0) return true;
    for (const fact of patientCase.facts) {
      if (Boolean(caseState.realFacts[fact.id]) !== Boolean(fact.defaultValue)) return true;
      if (caseState.whatIfFacts[fact.id]) return true;
    }
    return false;
  }

  // --- Left Persistent Patient Context Rail ---
  function renderRail(patientCase, caseState) {
    if (intakeFormMode === "new") {
      railEl.innerHTML =
        '<section class="surface patient-card">' +
        '<div class="micro" style="margin-bottom:6px">New intake in progress</div>' +
        '<p class="patient-sub" style="margin:0">Complete all four standard instrument sections (PRAPARE, CMS HRSN, PHQ-9/GAD-7/ASAM, Barriers) and click Save &amp; run match.</p>' +
        "</section>";
      return;
    }

    const d = patientCase.intake.demographics;
    const f = patientCase.intake.financial;
    const cl = patientCase.intake.clinical;
    const b = patientCase.intake.barriers;

    const barrierChips = b.tags.length
      ? b.tags.map((tag) => '<span class="pill pill-barrier">● ' + escapeHtml(tag) + "</span>").join("")
      : '<span class="patient-sub">None recorded</span>';

    const factToggles = patientCase.facts.map((fact) => {
      const on = Boolean(caseState.realFacts[fact.id]);
      return (
        '<label class="fact-toggle' + (on ? " is-on" : "") + '">' +
        '<span style="display:flex;align-items:center;gap:8px">' +
        '<input type="checkbox" data-real-fact="' + escapeHtml(fact.id) + '"' + (on ? " checked" : "") + ">" +
        "<span>" + escapeHtml(fact.label) + "</span>" +
        "</span>" +
        '<span class="fact-toggle-state">' + (on ? "Verified" : "Open") + "</span>" +
        "</label>"
      );
    }).join("");

    const orig = hardcodedById[patientCase.id];
    const nameChanged = Boolean(orig && orig.name !== patientCase.name);
    const nameBlock = editingName
      ? '<form id="rename-patient-form" class="rename-form">' +
        '<input id="rename-patient-input" class="input" type="text" maxlength="80" required value="' + escapeHtml(patientCase.name) + '" aria-label="Edit patient name (session only)">' +
        '<button type="submit" class="btn btn-primary">Save</button>' +
        '<button type="button" class="btn" id="cancel-rename-btn">✕</button>' +
        "</form>"
      : '<div class="patient-name-row">' +
        '<h2 class="patient-name">' + escapeHtml(patientCase.name) + "</h2>" +
        '<button type="button" class="rename-btn" id="rename-patient-btn" title="Edit name for this session only">✎ Edit</button>' +
        "</div>";

    railEl.innerHTML =
      '<section class="surface patient-card">' +
      '<div class="patient-head">' +
      '<div class="avatar" aria-hidden="true">' + escapeHtml(patientCase.initials || "PT") + "</div>" +
      '<div style="min-width:0;flex:1">' +
      nameBlock +
      '<p class="patient-sub mono">' + escapeHtml(patientCase.recordId + (nameChanged ? " · session edit" : " · synthetic")) + "</p>" +
      "</div>" +
      "</div>" +
      '<div class="kv-grid">' +
      '<div class="kv-box"><div class="kv-label">Age</div><div class="kv-val">' + escapeHtml(d.age) + "</div></div>" +
      '<div class="kv-box"><div class="kv-label">ZIP</div><div class="kv-val mono">' + escapeHtml(d.zip) + "</div></div>" +
      '<div class="kv-box"><div class="kv-label">Language</div><div class="kv-val">' + escapeHtml(d.language) + "</div></div>" +
      '<div class="kv-box"><div class="kv-label">ASAM</div><div class="kv-val mono">Level ' + escapeHtml(cl.asam) + "</div></div>" +
      '<div class="kv-box span-2"><div class="kv-label">Insurance</div><div class="kv-val">' + escapeHtml(f.insuranceType + (f.planName && f.planName !== "None" ? " · " + f.planName : "")) + "</div></div>" +
      '<div class="kv-box"><div class="kv-label">PHQ-9</div><div class="kv-val mono">' + escapeHtml(cl.phq9) + "</div></div>" +
      '<div class="kv-box"><div class="kv-label">GAD-7</div><div class="kv-val mono">' + escapeHtml(cl.gad7) + "</div></div>" +
      "</div>" +
      '<div class="barriers-box">' +
      '<div class="micro">Access barriers</div>' +
      '<div class="barrier-chips">' + barrierChips + "</div>" +
      "</div>" +
      '<div class="editable-facts">' +
      '<span class="micro">Real record facts (click to edit)</span>' +
      factToggles +
      "</div>" +
      "</section>";
  }

  // --- Step 1: Unified Intake (Review + Complete Inline New/Edit Form) ---
  function renderIntakeForm(patientCase, mode) {
    const isEdit = mode === "edit";
    const d = isEdit ? patientCase.intake.demographics : { age: 30, language: "English", zip: "21205", householdSize: 2 };
    const f = isEdit ? patientCase.intake.financial : { insuranceType: "Medicaid", planName: "Priority Partners", incomeBand: "<138% FPL" };
    const cl = isEdit ? patientCase.intake.clinical : { concern: "Anxiety + depression", asam: "1.0", phq9: 14, gad7: 16, medicalMonitoring: false };
    const b = isEdit
      ? patientCase.intake.barriers
      : { tags: ["transportation"], transportation: "No vehicle", telehealthOk: "Yes", maxTravelMi: 5, providerLanguagePref: "English" };

    const barrierChecks = INTAKE_OPTIONS.barriers.map((tag) => {
      const checked = b.tags.includes(tag);
      return (
        '<label class="barrier-check">' +
        '<input type="checkbox" name="barriers" value="' + escapeHtml(tag) + '"' + (checked ? " checked" : "") + ">" +
        "<span>" + escapeHtml(tag) + "</span>" +
        "</label>"
      );
    }).join("");

    return (
      '<form id="unified-intake-form" class="stage">' +
      '<div class="intake-grid">' +

      '<section class="surface inst-card">' +
      '<div class="inst-head"><h3 class="inst-title">' + (isEdit ? "Edit patient demographics" : "New patient intake") + '</h3><span class="pill pill-source">source: PRAPARE</span></div>' +
      '<div class="inst-fields">' +
      '<div class="form-field span-2"><label for="in-name">Full name</label><input id="in-name" class="input" type="text" maxlength="80" required value="' + escapeHtml(isEdit ? patientCase.name : "New Patient") + '"></div>' +
      '<div class="form-field"><label for="in-age">Age</label><input id="in-age" class="input" type="number" min="5" max="99" required value="' + escapeHtml(d.age) + '"></div>' +
      '<div class="form-field"><label for="in-zip">ZIP code</label><select id="in-zip" class="select">' + optionsHtml(INTAKE_OPTIONS.zips, d.zip) + "</select></div>" +
      '<div class="form-field"><label for="in-lang">Preferred language</label><select id="in-lang" class="select">' + optionsHtml(INTAKE_OPTIONS.languages, d.language) + "</select></div>" +
      '<div class="form-field"><label for="in-hh">Household size</label><input id="in-hh" class="input" type="number" min="1" max="12" value="' + escapeHtml(d.householdSize) + '"></div>' +
      "</div>" +
      "</section>" +

      '<section class="surface inst-card">' +
      '<div class="inst-head"><h3 class="inst-title">Financial</h3><span class="pill pill-source">source: CMS HRSN</span></div>' +
      '<div class="inst-fields">' +
      '<div class="form-field"><label for="in-ins-type">Insurance type</label><select id="in-ins-type" class="select">' + optionsHtml(INTAKE_OPTIONS.insuranceTypes, f.insuranceType) + "</select></div>" +
      '<div class="form-field"><label for="in-plan">Plan name</label><select id="in-plan" class="select">' + optionsHtml(INTAKE_OPTIONS.planNames, f.planName) + "</select></div>" +
      '<div class="form-field"><label for="in-income">Income band</label><select id="in-income" class="select">' + optionsHtml(INTAKE_OPTIONS.incomeBands, f.incomeBand) + "</select></div>" +
      '<div class="form-field"><label for="in-cov-status">Coverage status</label><select id="in-cov-status" class="select">' + optionsHtml(INTAKE_OPTIONS.coverageStatuses, f.coverageStatus || "Active on file") + "</select></div>" +
      "</div>" +
      "</section>" +

      '<section class="surface inst-card">' +
      '<div class="inst-head"><h3 class="inst-title">Clinical</h3><span class="pill pill-source">source: PHQ-9 · GAD-7 · ASAM</span></div>' +
      '<div class="inst-fields">' +
      '<div class="form-field"><label for="in-concern">Primary concern</label><select id="in-concern" class="select">' + optionsHtml(INTAKE_OPTIONS.concerns, cl.concern) + "</select></div>" +
      '<div class="form-field"><label for="in-asam">Recommended level (ASAM)</label><select id="in-asam" class="select">' + optionsHtml(INTAKE_OPTIONS.asamLevels, cl.asam) + "</select></div>" +
      '<div class="form-field"><label for="in-phq9">PHQ-9 (0–27)</label><input id="in-phq9" class="input" type="number" min="0" max="27" value="' + escapeHtml(cl.phq9) + '"></div>' +
      '<div class="form-field"><label for="in-gad7">GAD-7 (0–21)</label><input id="in-gad7" class="input" type="number" min="0" max="21" value="' + escapeHtml(cl.gad7) + '"></div>' +
      '<div class="form-field span-2"><label class="barrier-check"><input type="checkbox" id="in-monitoring"' + (cl.medicalMonitoring ? " checked" : "") + "> Requires separate medical / lab monitoring</label></div>" +
      "</div>" +
      "</section>" +

      '<section class="surface inst-card">' +
      '<div class="inst-head"><h3 class="inst-title">Barriers &amp; preferences</h3><span class="pill pill-source">source: PRAPARE · CMS HRSN</span></div>' +
      '<div class="inst-fields">' +
      '<div class="form-field span-2"><label>Access barriers</label><div class="barrier-check-grid">' + barrierChecks + "</div></div>" +
      '<div class="form-field"><label for="in-transport">Transportation</label><select id="in-transport" class="select">' + optionsHtml(INTAKE_OPTIONS.transportationModes, b.transportation) + "</select></div>" +
      '<div class="form-field"><label for="in-telehealth">Telehealth OK?</label><select id="in-telehealth" class="select">' + optionsHtml(INTAKE_OPTIONS.telehealthChoices, b.telehealthOk) + "</select></div>" +
      '<div class="form-field"><label for="in-travel">Max travel (mi)</label><input id="in-travel" class="input" type="number" min="1" max="50" value="' + escapeHtml(b.maxTravelMi) + '"></div>' +
      '<div class="form-field"><label for="in-prov-lang">Provider language pref</label><select id="in-prov-lang" class="select">' + optionsHtml(INTAKE_OPTIONS.languages, b.providerLanguagePref) + "</select></div>" +
      "</div>" +
      "</section>" +

      "</div>" +
      '<div class="stage-footer">' +
      '<button type="button" class="btn" id="cancel-intake-form">Cancel</button>' +
      '<button type="submit" class="btn btn-primary">Save &amp; run match →</button>' +
      "</div>" +
      "</form>"
    );
  }

  function renderIntakeStep(patientCase) {
    const patientOptions = cases.map((c) =>
      '<option value="' + escapeHtml(c.id) + '"' + (c.id === activeCaseId ? " selected" : "") + ">" +
      escapeHtml(c.name + " — " + c.intake.clinical.concern + " (" + c.intake.financial.insuranceType + ")") + "</option>"
    ).join("");

    const toolbar =
      '<section class="surface intake-toolbar">' +
      '<div class="intake-toolbar-left">' +
      '<label class="micro" for="patient-select">Load synthetic patient:</label>' +
      '<select id="patient-select" class="select" style="flex:1;max-width:420px">' + patientOptions + "</select>" +
      "</div>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      (intakeFormMode === null ? '<button type="button" class="btn" id="edit-intake-btn">Edit intake</button>' : "") +
      '<button type="button" class="btn btn-primary" id="new-intake-btn">＋ New intake</button>' +
      "</div>" +
      "</section>";

    if (intakeFormMode) {
      stageEl.innerHTML =
        '<div class="stage-head"><div><h1 class="stage-title">Unified intake</h1><p class="stage-sub">One form, mapped to standard instruments (PRAPARE · CMS HRSN · PHQ-9 · GAD-7 · ASAM).</p></div></div>' +
        toolbar +
        renderIntakeForm(patientCase, intakeFormMode);
      return;
    }

    const d = patientCase.intake.demographics;
    const f = patientCase.intake.financial;
    const cl = patientCase.intake.clinical;
    const b = patientCase.intake.barriers;

    stageEl.innerHTML =
      '<div class="stage-head"><div><h1 class="stage-title">Unified intake</h1><p class="stage-sub">One form, mapped to standard instruments. Pick a synthetic patient or create a new intake.</p></div></div>' +
      toolbar +
      '<div class="intake-grid">' +

      '<section class="surface inst-card">' +
      '<div class="inst-head"><h3 class="inst-title">Demographics</h3><span class="pill pill-source">source: PRAPARE</span></div>' +
      '<div class="inst-fields">' +
      '<div><div class="inst-field-label">Age</div><div class="inst-field-val">' + escapeHtml(d.age) + "</div></div>" +
      '<div><div class="inst-field-label">Preferred language</div><div class="inst-field-val">' + escapeHtml(d.language) + "</div></div>" +
      '<div><div class="inst-field-label">ZIP code</div><div class="inst-field-val mono">' + escapeHtml(d.zip) + "</div></div>" +
      '<div><div class="inst-field-label">Household size</div><div class="inst-field-val">' + escapeHtml(d.householdSize) + "</div></div>" +
      "</div>" +
      "</section>" +

      '<section class="surface inst-card">' +
      '<div class="inst-head"><h3 class="inst-title">Financial</h3><span class="pill pill-source">source: CMS HRSN</span></div>' +
      '<div class="inst-fields">' +
      '<div><div class="inst-field-label">Insurance</div><div class="inst-field-val">' + escapeHtml(f.insuranceType + (f.planName && f.planName !== "None" ? " · " + f.planName : "")) + "</div></div>" +
      '<div><div class="inst-field-label">Income band</div><div class="inst-field-val">' + escapeHtml(f.incomeBand) + "</div></div>" +
      '<div><div class="inst-field-label">Coverage status</div><div class="inst-field-val">' + escapeHtml(f.coverageStatus || (f.insuranceType === "Uninsured" ? "Uninsured / self-pay" : "Active on file")) + "</div></div>" +
      '<div><div class="inst-field-label">Financial aid screen</div><div class="inst-field-val">' + escapeHtml(f.incomeBand === "<138% FPL" || f.insuranceType === "Uninsured" ? "Likely eligible (<138% FPL)" : "Standard plan cost-sharing") + "</div></div>" +
      "</div>" +
      "</section>" +

      '<section class="surface inst-card">' +
      '<div class="inst-head"><h3 class="inst-title">Clinical</h3><span class="pill pill-source">source: PHQ-9 · GAD-7 · ASAM</span></div>' +
      '<div class="inst-fields">' +
      '<div><div class="inst-field-label">Primary concern</div><div class="inst-field-val">' + escapeHtml(cl.concern) + "</div></div>" +
      '<div><div class="inst-field-label">Recommended level (ASAM)</div><div class="inst-field-val mono">Level ' + escapeHtml(cl.asam) + "</div></div>" +
      '<div><div class="inst-field-label">PHQ-9 (depression)</div><div class="inst-field-val mono">' + escapeHtml(cl.phq9) + "</div></div>" +
      '<div><div class="inst-field-label">GAD-7 (anxiety)</div><div class="inst-field-val mono">' + escapeHtml(cl.gad7) + "</div></div>" +
      "</div>" +
      "</section>" +

      '<section class="surface inst-card">' +
      '<div class="inst-head"><h3 class="inst-title">Barriers &amp; preferences</h3><span class="pill pill-source">source: PRAPARE · CMS HRSN</span></div>' +
      '<div class="inst-fields">' +
      '<div><div class="inst-field-label">Transportation</div><div class="inst-field-val">' + escapeHtml(b.transportation) + "</div></div>" +
      '<div><div class="inst-field-label">Telehealth OK?</div><div class="inst-field-val">' + escapeHtml(b.telehealthOk) + "</div></div>" +
      '<div><div class="inst-field-label">Max travel</div><div class="inst-field-val mono">' + escapeHtml(b.maxTravelMi + " mi") + "</div></div>" +
      '<div><div class="inst-field-label">Provider language pref</div><div class="inst-field-val">' + escapeHtml(b.providerLanguagePref) + "</div></div>" +
      "</div>" +
      "</section>" +

      "</div>" +
      '<div class="stage-footer">' +
      '<button type="button" class="btn btn-primary" id="run-match-btn">Run match →</button>' +
      "</div>";
  }

  // --- Step 2: Candidate Shortlist + Ask Bridge ---
  function renderShortlistStep(patientCase, caseState) {
    const activeProg = selectedProgram(patientCase);
    const anyWhatIf = caseState.privateRoomWhatIf || Object.values(caseState.whatIfFacts).some(Boolean);
    const nonBlocked = patientCase.programs.filter((p) => p.capability).length;

    const cards = patientCase.programs.map((program) => {
      const real = evaluateProgram(patientCase, program, caseState, "real");
      const hypo = evaluateProgram(patientCase, program, caseState, "hypo");
      const fin = evaluateFinancial(patientCase, program, caseState);
      const changed = anyWhatIf && hypo.status !== real.status;
      const inPathway = caseState.pathway.some((e) => e.id === program.id);
      const openingDisplay =
        program.requiresVerificationFact && caseState.realFacts[program.requiresVerificationFact] && program.openingWhenVerified
          ? program.openingWhenVerified
          : program.opening;

      return (
        '<article class="surface prog-card' + (program.id === activeProg.id ? " is-selected" : "") + '">' +
        '<div class="prog-card-top">' +
        '<div>' +
        '<div class="micro">' + escapeHtml(program.modality + " · " + program.asamOffers + " · " + program.code) + "</div>" +
        '<h3 class="prog-card-title">' + escapeHtml(program.name) + "</h3>" +
        "</div>" +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
        (changed ? '<span class="delta-note">What-if → ' + hypo.status + "</span>" : "") +
        (inPathway ? '<span class="pathway-dot">● In pathway</span>' : "") +
        '<span class="fin-pill fin-' + fin.tone + '">' + escapeHtml(fin.acceptsStatus === "Accepted" ? "✓ " + fin.acceptsLabel : fin.acceptsLabel) + "</span>" +
        statusBadge(real.status) +
        "</div>" +
        "</div>" +
        '<p class="prog-summary">' +
        '<strong style="color:var(--fg)">' + escapeHtml(program.capability ? "Clinical fit" : "Clinical mismatch") + ":</strong> " +
        escapeHtml(program.capability ? program.capabilityDetail + " — " + real.reason : real.reason) +
        "</p>" +
        '<div class="prog-card-foot">' +
        '<div class="prog-metrics">' +
        '<span>Est. cost <strong>' + escapeHtml(fin.estimatedCost) + "</strong></span>" +
        '<span>Sliding scale <strong>' + escapeHtml(fin.slidingScale) + "</strong></span>" +
        '<span>Distance <strong>' + escapeHtml(program.distance) + "</strong></span>" +
        '<span>Next intake <strong>' + escapeHtml(openingDisplay) + "</strong></span>" +
        '<span>Owner <strong>' + escapeHtml(real.owner) + "</strong></span>" +
        "</div>" +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button type="button" class="btn" data-open-detail="' + escapeHtml(program.id) + '">View details</button>' +
        '<button type="button" class="btn ' + (program.capability ? "btn-primary" : "btn-danger-ghost") + '" data-open-referral="' + escapeHtml(program.id) + '">' +
        (program.capability ? "Build referral" : "Review block") + "</button>" +
        "</div>" +
        "</div>" +
        "</article>"
      );
    }).join("");

    const answerHtml = askAnswer
      ? '<p class="ask-answer" id="ask-answer">' + escapeHtml(askAnswer) + "</p>"
      : "";

    stageEl.innerHTML =
      '<div class="stage-head">' +
      '<div>' +
      '<h1 class="stage-title">Candidate programs</h1>' +
      '<p class="stage-sub">The rules decide. ' + nonBlocked + " of " + patientCase.programs.length +
      ' programs meet clinical capability; Blocked programs stay visible with no match percentages.</p>' +
      "</div>" +
      '<span class="pill mono">No match % · Real access status</span>' +
      "</div>" +
      '<div class="shortlist-grid">' + cards + "</div>" +
      '<section class="ask-box" aria-label="Ask Roo Routing">' +
      '<span class="micro">Ask Roo Routing (deterministic real-record lookup)</span>' +
      '<form id="ask-form" class="ask-row">' +
      '<input id="ask-input" class="input" type="text" maxlength="200" placeholder="e.g. Which can start within a week?" value="' + escapeHtml(askQuery) + '">' +
      '<button type="submit" class="btn btn-primary">Ask</button>' +
      "</form>" +
      '<div class="ask-chips">' +
      '<button type="button" class="ask-chip" data-ask-preset="Which accept my insurance and what is the cost?">Insurance &amp; cost?</button>' +
      '<button type="button" class="ask-chip" data-ask-preset="Which can start within a week?">Start within a week?</button>' +
      '<button type="button" class="ask-chip" data-ask-preset="Which offer ' + escapeHtml(patientCase.language) + '?">Offers ' + escapeHtml(patientCase.language) + "?</button>" +
      '<button type="button" class="ask-chip" data-ask-preset="Which have evening hours?">Evening hours?</button>' +
      '<button type="button" class="ask-chip" data-ask-preset="Why is a program blocked?">Why blocked?</button>' +
      "</div>" +
      answerHtml +
      "</section>";
  }

  // --- Step 3: Program Detail + What-If + Eligibility Checks + Transportation + Intake Requirements ---
  function renderChecks(checks) {
    return '<ul class="checks">' + checks.map((check) => {
      const label = check.state.replace("-", " ");
      return (
        '<li class="check-row">' +
        '<span class="check-state state-' + check.state + '">' + label + "</span>" +
        '<div><span class="check-name">' + escapeHtml(check.name) + "</span>" +
        '<span class="check-detail"> — ' + escapeHtml(check.detail) + "</span></div>" +
        "</li>"
      );
    }).join("") + "</ul>";
  }

  function renderVerdictCard(kind, result, isHypoActive) {
    const isHypo = kind === "hypo";
    const cls = isHypo
      ? "verdict verdict-hypo" + (isHypoActive ? " is-active" : "")
      : "verdict";
    const label = isHypo
      ? (isHypoActive ? "Hypothetical · not saved" : "Hypothetical · matches real")
      : "Real record · Eligibility explained";
    return (
      '<section class="' + cls + '">' +
      '<div class="verdict-head">' +
      '<span class="micro">' + label + "</span>" +
      statusBadge(result.status) +
      "</div>" +
      '<p class="verdict-reason">' + escapeHtml(result.reason) + "</p>" +
      (result.roomNote ? '<p class="room-note">' + escapeHtml(result.roomNote) + "</p>" : "") +
      '<div class="owner-row">' +
      '<span class="owner-pill">' + escapeHtml(result.owner) + "</span>" +
      "<span>" + escapeHtml(result.next) + "</span>" +
      "</div>" +
      renderChecks(result.checks) +
      "</section>"
    );
  }

  function renderDetailStep(patientCase, caseState) {
    const program = selectedProgram(patientCase);
    const real = evaluateProgram(patientCase, program, caseState, "real");
    const hypo = evaluateProgram(patientCase, program, caseState, "hypo");
    const anyWhatIf = caseState.privateRoomWhatIf || Object.values(caseState.whatIfFacts).some(Boolean);
    const hypoActive = anyWhatIf && (hypo.status !== real.status || caseState.privateRoomWhatIf);
    const inPathway = caseState.pathway.some((e) => e.id === program.id);

    const prev = caseState.previousByProgram[program.id];
    const historyBanner = prev
      ? '<div class="history-banner"><strong>Updated real record.</strong> Previous status: ' +
        escapeHtml(prev.status) + " — " + escapeHtml(prev.reason) + "</div>"
      : "";

    const primaryFactId = program.requiresConditionFact || program.requiresVerificationFact;
    const primaryFact = primaryFactId ? patientCase.facts.find((f) => f.id === primaryFactId) : null;
    const primaryVerified = primaryFact ? Boolean(caseState.realFacts[primaryFact.id]) : false;

    const verifyCta = primaryFact
      ? '<button type="button" class="btn ' + (primaryVerified ? "btn-verified" : "btn-primary") +
        '" data-verify-fact="' + escapeHtml(primaryFact.id) + '"' + (primaryVerified ? " disabled" : "") + ">" +
        escapeHtml(primaryVerified ? "✓ " + primaryFact.verifiedText : primaryFact.verifyLabel) + "</button>"
      : "";

    const whatIfSwitches = patientCase.facts.map((fact) => {
      const checked = Boolean(caseState.whatIfFacts[fact.id]);
      return (
        '<label class="switch-label">' +
        '<input type="checkbox" role="switch" switch data-whatif-fact="' + escapeHtml(fact.id) + '"' +
        (checked ? " checked" : "") + ">" +
        escapeHtml("What-if: " + fact.whatIfLabel) + "</label>"
      );
    }).join("") +
      '<label class="switch-label">' +
      '<input type="checkbox" role="switch" switch id="room-what-if"' +
      (caseState.privateRoomWhatIf ? " checked" : "") + ">What-if: private virtual room</label>";

    const openingDisplay =
      program.requiresVerificationFact && caseState.realFacts[program.requiresVerificationFact] && program.openingWhenVerified
        ? program.openingWhenVerified
        : program.opening;

    const pathwayBtn = !program.capability
      ? '<button type="button" class="btn btn-danger-ghost" disabled>Blocked · cannot add</button>'
      : inPathway
        ? '<button type="button" class="btn btn-verified" data-open-referral="' + escapeHtml(program.id) + '">✓ In pathway</button>'
        : '<button type="button" class="btn" data-add-program="' + escapeHtml(program.id) + '">+ Add to pathway</button>';

    const programSwitcher = patientCase.programs.map((p) =>
      '<option value="' + escapeHtml(p.id) + '"' + (p.id === program.id ? " selected" : "") + ">" +
      escapeHtml(p.name + " (" + evaluateProgram(patientCase, p, caseState, "real").status + ")") + "</option>"
    ).join("");

    const transportRows = defaultTransportPlan(program, patientCase).map((t) =>
      '<div class="transport-row">' +
      '<div><strong style="color:var(--fg)">' + escapeHtml(t.name) + '</strong> <span style="color:var(--muted)">— ' + escapeHtml(t.detail) + "</span></div>" +
      '<span class="mono" style="color:var(--fg-2);white-space:nowrap">' + escapeHtml(t.cost + " · " + t.notice) + "</span>" +
      "</div>"
    ).join("");

    const reqPills = (program.intakeRequirements || [program.paperwork]).map((req) =>
      '<span class="pill">' + escapeHtml(req) + "</span>"
    ).join("");

    const fin = evaluateFinancial(patientCase, program, caseState);
    const payerPills = fin.acceptedPayers.map((p) => '<span class="pill">' + escapeHtml(p) + "</span>").join("");

    stageEl.innerHTML =
      '<section class="surface detail-header">' +
      '<div class="detail-top">' +
      '<div>' +
      '<div class="micro">' + escapeHtml(program.modality + " · " + program.asamOffers + " · " + program.distance + " · " + program.code) + "</div>" +
      '<h1 class="stage-title" style="margin-top:3px">' + escapeHtml(program.name) + "</h1>" +
      '<p class="stage-sub">' + escapeHtml(program.kind) + "</p>" +
      "</div>" +
      '<div class="detail-actions">' +
      '<select id="detail-program-select" class="select" aria-label="Switch opened program">' + programSwitcher + "</select>" +
      statusBadge(real.status) +
      pathwayBtn +
      "</div>" +
      "</div>" +
      historyBanner +
      '<div class="meta-strip">' +
      '<span>Distance <strong>' + escapeHtml(program.distance) + "</strong></span>" +
      '<span>Cost <strong>' + escapeHtml(program.cost) + "</strong></span>" +
      '<span>Next opening <strong>' + escapeHtml(openingDisplay) + "</strong></span>" +
      '<span>Languages <strong>' + escapeHtml((program.languages || ["English"]).join(", ")) + "</strong></span>" +
      (real.fixture ? '<span><strong>Fixture only — not a promise</strong></span>' : "") +
      "</div>" +
      "</section>" +

      '<section class="sim-bar" aria-label="What-if simulation and verification">' +
      '<div class="sim-bar-top">' +
      '<span class="micro">Simulate without changing the real record</span>' +
      verifyCta +
      "</div>" +
      '<div class="sim-controls">' + whatIfSwitches + "</div>" +
      "</section>" +

      '<div class="compare">' +
      renderVerdictCard("real", real, false) +
      renderVerdictCard("hypo", hypo, hypoActive) +
      "</div>" +

      '<section class="surface aux-card" aria-label="Insurance and financial data">' +
      '<div class="verdict-head">' +
      '<span class="micro">Insurance &amp; financial data</span>' +
      '<span class="fin-pill fin-' + fin.tone + '">' + escapeHtml(fin.acceptsStatus === "Accepted" ? "✓ " + fin.acceptsLabel : fin.acceptsLabel) + "</span>" +
      "</div>" +
      '<div class="fin-grid">' +
      '<div><div class="inst-field-label">Patient payer on file</div><div class="inst-field-val">' + escapeHtml(fin.patientPayer) + "</div></div>" +
      '<div><div class="inst-field-label">Coverage status</div><div class="inst-field-val">' + escapeHtml(fin.coverageStatus) + "</div></div>" +
      '<div><div class="inst-field-label">Income band</div><div class="inst-field-val">' + escapeHtml(fin.incomeBand) + "</div></div>" +
      '<div><div class="inst-field-label">Estimated cost</div><div class="inst-field-val">' + escapeHtml(fin.estimatedCost) + "</div></div>" +
      '<div><div class="inst-field-label">Sliding scale / financial aid</div><div class="inst-field-val">' + escapeHtml(fin.slidingScale) + "</div></div>" +
      '<div><div class="inst-field-label">Prior auth / billing route</div><div class="inst-field-val">' + escapeHtml(fin.priorAuth) + "</div></div>" +
      "</div>" +
      '<div><div class="inst-field-label" style="margin-bottom:6px">Accepted payers &amp; funding paths listed</div><div class="req-pills">' + payerPills + "</div></div>" +
      '<p class="patient-sub" style="margin:0">' + escapeHtml(fin.note) + "</p>" +
      "</section>" +

      '<div class="aux-grid">' +
      '<section class="surface aux-card">' +
      '<span class="micro">Transportation plan</span>' +
      transportRows +
      "</section>" +
      '<section class="surface aux-card">' +
      '<span class="micro">Intake requirements</span>' +
      '<div class="req-pills">' + reqPills + "</div>" +
      '<p class="stage-sub" style="margin-top:auto">Paperwork note: ' + escapeHtml(program.paperwork) + "</p>" +
      "</section>" +
      "</div>" +

      '<div class="stage-footer">' +
      '<button type="button" class="btn" data-step="shortlist">← Back to shortlist</button>' +
      '<button type="button" class="btn btn-primary" data-open-referral="' + escapeHtml(program.id) + '">Build referral →</button>' +
      "</div>";
  }

  // --- Step 4: Referral & Status + Watertight Email + Care Pathway ---
  function renderReferralStep(patientCase, caseState) {
    const program = selectedProgram(patientCase);
    const pkg = buildReferralPackage(patientCase, program, caseState);
    const draft = draftCaseEmail(patientCase, program, caseState);

    const eventOptions = REFERRAL_EVENTS.map((ev) =>
      '<option value="' + ev + '"' + (pkg.currentEvent === ev ? " selected" : "") + ">" + ev + "</option>"
    ).join("");

    const timelineHtml = pkg.timeline.map((step) =>
      '<div class="tl-step ' + step.state + '">' +
      '<div class="tl-title">' + escapeHtml(step.title) + "</div>" +
      '<div class="tl-sub">' + escapeHtml(step.sub) + "</div>" +
      "</div>"
    ).join("");

    const pathwayItems = caseState.pathway.length
      ? '<div class="pathway-list">' + caseState.pathway.map((entry) => {
          const itemEvOpts = REFERRAL_EVENTS.map((ev) =>
            '<option value="' + ev + '"' + (entry.event === ev ? " selected" : "") + ">" + ev + "</option>"
          ).join("");
          return (
            '<div class="pathway-item">' +
            '<div style="display:flex;flex-direction:column;gap:3px;flex:1;min-width:220px">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
            '<strong style="color:var(--fg);font-weight:500">' + escapeHtml(entry.name) + "</strong>" +
            '<span class="pill">' + escapeHtml(entry.role) + "</span>" +
            '<span class="owner-pill">' + escapeHtml(entry.owner) + "</span>" +
            "</div>" +
            (entry.prerequisiteFor ? '<div class="patient-sub">Prerequisite for: ' + escapeHtml(entry.prerequisiteFor) + "</div>" : "") +
            (entry.note ? '<div class="patient-sub">' + escapeHtml(entry.note) + "</div>" : "") +
            "</div>" +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
            '<label class="micro" for="ev-' + escapeHtml(entry.id) + '">Event</label>' +
            '<select id="ev-' + escapeHtml(entry.id) + '" class="select" data-pathway-event="' + escapeHtml(entry.id) + '">' + itemEvOpts + "</select>" +
            '<button type="button" class="btn" data-remove-pathway="' + escapeHtml(entry.id) + '">Remove</button>' +
            "</div>" +
            "</div>"
          );
        }).join("") + "</div>"
      : '<div class="empty-state">No services added to the pathway yet. Add the opened program or an enabling resource below.</div>';

    const resourcesHtml = patientCase.enablingResources.map((res) => {
      const added = caseState.pathway.some((e) => e.id === res.id);
      return (
        '<div class="resource-card">' +
        '<div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">' +
        '<strong style="color:var(--fg);font-weight:500;font-size:13px">' + escapeHtml(res.name) + "</strong>" +
        '<span class="owner-pill">' + escapeHtml(res.owner) + "</span>" +
        "</div>" +
        '<div class="patient-sub">' + escapeHtml(res.role + " · Supports " + res.prerequisiteFor) + "</div>" +
        '<div class="patient-sub" style="margin-top:4px">' + escapeHtml(res.note) + "</div>" +
        "</div>" +
        '<div>' +
        (added
          ? '<button type="button" class="btn btn-verified" disabled>✓ Added to pathway</button>'
          : '<button type="button" class="btn" data-add-resource="' + escapeHtml(res.id) + '">+ Add enabling resource</button>') +
        "</div>" +
        "</div>"
      );
    }).join("");

    const logsHtml = caseState.history.slice(0, 10).map((item) =>
      '<li class="log-row"><span class="log-tag">' + escapeHtml(item.at) + '</span><span style="color:var(--fg-2)">' + escapeHtml(item.text) + "</span></li>"
    ).join("");

    const inPathway = caseState.pathway.some((e) => e.id === program.id);

    stageEl.innerHTML =
      '<div class="stage-head">' +
      '<div>' +
      '<h1 class="stage-title">Referral &amp; status</h1>' +
      '<p class="stage-sub">Auto-assembled from the real patient record + opened program. Submission does not imply acceptance or attendance.</p>' +
      "</div>" +
      '<button type="button" class="btn" data-step="detail">← Back to program detail</button>' +
      "</div>" +

      '<section class="surface ref-card">' +
      '<div class="ref-head">' +
      '<div>' +
      '<div class="micro mono">Referral ' + escapeHtml(pkg.refId) + " · " + escapeHtml(pkg.fhir) + "</div>" +
      '<h2 class="stage-title" style="font-size:18px;margin-top:3px">' + escapeHtml(pkg.patientName + " → " + pkg.programName) + "</h2>" +
      '<p class="stage-sub">Service: ' + escapeHtml(pkg.serviceLabel) + " · " + escapeHtml(pkg.navigatorNote) + "</p>" +
      "</div>" +
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
      statusBadge(pkg.status) +
      (pkg.sendable
        ? '<label class="micro" for="main-ref-event">Event</label><select id="main-ref-event" class="select" data-pathway-event="' + escapeHtml(program.id) + '">' + eventOptions + "</select>"
        : '<span class="pill pill-barrier">Blocked — do not send</span>') +
      (pkg.sendable && !inPathway
        ? '<button type="button" class="btn" data-add-program="' + escapeHtml(program.id) + '">+ Add to pathway</button>'
        : "") +
      "</div>" +
      "</div>" +
      '<div class="micro">Status timeline (distinct referral events — simulated locally)</div>' +
      '<div class="timeline">' + timelineHtml + "</div>" +
      "</section>" +

      '<section class="surface draft-card" aria-label="Referral email draft">' +
      '<div class="draft-head">' +
      '<h3 class="draft-title">' +
      (draft.sendable ? "Referral email draft — " + escapeHtml(program.name) : "No referral to send — " + escapeHtml(program.name)) +
      "</h3>" +
      '<div style="display:flex;align-items:center;gap:8px">' +
      '<span class="pill">Real record only</span>' +
      (draft.sendable ? '<button type="button" class="btn" id="copy-draft">Copy draft</button>' : "") +
      "</div>" +
      "</div>" +
      (draft.sendable ? '<div class="draft-subject mono">Subject: ' + escapeHtml(draft.subject) + "</div>" : "") +
      '<pre class="draft-body' + (draft.sendable ? "" : " blocked") + '">' + escapeHtml(draft.body) + "</pre>" +
      '<p class="patient-sub" style="margin:0">Drafts never include unverified what-ifs and are not sent automatically.</p>' +
      "</section>" +

      '<section class="surface ref-card">' +
      '<span class="micro">Proposed care pathway (' + caseState.pathway.length + ")</span>" +
      pathwayItems +
      '<span class="micro" style="margin-top:6px">Enabling resources &amp; prerequisites</span>' +
      '<div class="resource-grid">' + resourcesHtml + "</div>" +
      "</section>" +

      '<section class="surface ref-card">' +
      '<span class="micro">Decision &amp; change history</span>' +
      '<ul class="log-list">' + logsHtml + "</ul>" +
      "</section>";

    const copyBtn = document.getElementById("copy-draft");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        const text = "Subject: " + draft.subject + "\n\n" + draft.body;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(() => {});
        }
        copyBtn.textContent = "Copied ✓";
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copyBtn.textContent = "Copy draft"; }, 1800);
      });
    }
  }

  function renderPrint(patientCase, caseState) {
    const sheet = buildPrintSheet(patientCase, caseState, printLang);
    const root = document.getElementById("print-root");
    root.lang = sheet.lang;
    root.innerHTML =
      "<h2>" + escapeHtml(sheet.title) + "</h2>" +
      "<p>" + escapeHtml(sheet.patientLine) + "</p>" +
      "<p>" + escapeHtml(sheet.disclaimer) + "</p>" +
      "<h3>" + escapeHtml(sheet.needLabel) + "</h3><p>" + escapeHtml(sheet.need) + "</p>" +
      "<h3>" + escapeHtml(sheet.accessLabel) + "</h3><ul>" +
      sheet.lines.map((line) => "<li><strong>" + escapeHtml(line.name) + ".</strong> " + escapeHtml(line.text) + "</li>").join("") +
      "</ul><h3>" + escapeHtml(sheet.unknownLabel) + "</h3><ul>" +
      sheet.unknowns.map((line) => "<li>" + escapeHtml(line) + "</li>").join("") +
      "</ul>" +
      (sheet.pathway.length
        ? "<h3>" + escapeHtml(sheet.pathwayLabel) + "</h3><ul>" +
          sheet.pathway.map((line) => "<li>" + escapeHtml(line) + "</li>").join("") + "</ul>"
        : "") +
      "<h3>" + escapeHtml(sheet.nextLabel) + "</h3><ul>" +
      sheet.next.map((line) => "<li>" + escapeHtml(line) + "</li>").join("") +
      "</ul>";
  }

  function render(focusSelector) {
    const patientCase = currentCase();
    const caseState = currentState();

    for (const tab of stepTabs) {
      tab.setAttribute("aria-selected", tab.dataset.step === activeStep ? "true" : "false");
    }
    resetBtn.hidden = !caseIsModified(patientCase, caseState);

    renderRail(patientCase, caseState);

    if (activeStep === "intake") {
      renderIntakeStep(patientCase);
    } else if (activeStep === "shortlist") {
      renderShortlistStep(patientCase, caseState);
    } else if (activeStep === "detail") {
      renderDetailStep(patientCase, caseState);
    } else {
      renderReferralStep(patientCase, caseState);
    }

    renderPrint(patientCase, caseState);

    if (focusSelector) {
      const target = document.querySelector(focusSelector);
      if (target) target.focus();
    }
  }

  // --- Event delegation ---
  resetBtn.addEventListener("click", () => {
    const patientCase = currentCase();
    const original = hardcodedById[patientCase.id] || patientCase;
    const idx = cases.findIndex((c) => c.id === patientCase.id);
    if (idx >= 0) cases[idx] = original;
    stateByCase[original.id] = createCaseState(original);
    selectedProgramByCase[original.id] = original.defaultProgramId || original.programs[0].id;
    editingName = false;
    intakeFormMode = null;
    askQuery = "";
    askAnswer = "";
    render();
  });

  printLangEl.addEventListener("change", () => {
    printLang = printLangEl.value;
    renderPrint(currentCase(), currentState());
  });

  printBtn.addEventListener("click", () => {
    renderPrint(currentCase(), currentState());
    window.print();
  });

  document.addEventListener("click", (event) => {
    const patientCase = currentCase();
    const caseState = currentState();

    if (event.target.closest("#rename-patient-btn")) {
      editingName = true;
      render("#rename-patient-input");
      return;
    }

    if (event.target.closest("#cancel-rename-btn")) {
      editingName = false;
      render("#rename-patient-btn");
      return;
    }

    const stepBtn = event.target.closest("[data-step]");
    if (stepBtn) {
      activeStep = stepBtn.dataset.step;
      if (activeStep !== "intake") intakeFormMode = null;
      window.scrollTo(0, 0);
      render();
      return;
    }

    if (event.target.closest("#new-intake-btn")) {
      intakeFormMode = "new";
      activeStep = "intake";
      window.scrollTo(0, 0);
      render("#in-name");
      return;
    }

    if (event.target.closest("#edit-intake-btn")) {
      intakeFormMode = "edit";
      activeStep = "intake";
      window.scrollTo(0, 0);
      render("#in-name");
      return;
    }

    if (event.target.closest("#cancel-intake-form")) {
      intakeFormMode = null;
      render();
      return;
    }

    if (event.target.closest("#run-match-btn")) {
      activeStep = "shortlist";
      window.scrollTo(0, 0);
      render();
      return;
    }

    const detailBtn = event.target.closest("[data-open-detail]");
    if (detailBtn) {
      selectedProgramByCase[patientCase.id] = detailBtn.dataset.openDetail;
      activeStep = "detail";
      window.scrollTo(0, 0);
      render();
      return;
    }

    const refBtn = event.target.closest("[data-open-referral]");
    if (refBtn) {
      selectedProgramByCase[patientCase.id] = refBtn.dataset.openReferral;
      activeStep = "referral";
      window.scrollTo(0, 0);
      render();
      return;
    }

    const askPreset = event.target.closest("[data-ask-preset]");
    if (askPreset) {
      askQuery = askPreset.dataset.askPreset;
      askAnswer = askBridge(patientCase, caseState, askQuery);
      render("#ask-input");
      return;
    }

    const verifyBtn = event.target.closest("[data-verify-fact]");
    if (verifyBtn) {
      const factId = verifyBtn.dataset.verifyFact;
      setState(verifyFact(patientCase, caseState, factId, true));
      render(safeAttrSelector("data-verify-fact", factId));
      return;
    }

    const addProgBtn = event.target.closest("[data-add-program]");
    if (addProgBtn) {
      const prog = patientCase.programs.find((p) => p.id === addProgBtn.dataset.addProgram);
      if (prog) {
        const evalRes = evaluateProgram(patientCase, prog, caseState, "real");
        setState(addToPathway(patientCase, caseState, {
          id: prog.id,
          type: "program",
          name: prog.name,
          role: "Clinical service (" + evalRes.status + ")",
          owner: evalRes.owner,
          note: evalRes.next,
        }));
        render();
      }
      return;
    }

    const addResBtn = event.target.closest("[data-add-resource]");
    if (addResBtn) {
      const res = patientCase.enablingResources.find((r) => r.id === addResBtn.dataset.addResource);
      if (res) {
        setState(addToPathway(patientCase, caseState, {
          id: res.id,
          type: "resource",
          name: res.name,
          role: res.role,
          owner: res.owner,
          prerequisiteFor: res.prerequisiteFor,
          note: res.note,
        }));
        render();
      }
      return;
    }

    const removeBtn = event.target.closest("[data-remove-pathway]");
    if (removeBtn) {
      setState(removeFromPathway(caseState, removeBtn.dataset.removePathway));
      render();
    }
  });

  document.addEventListener("change", (event) => {
    const patientCase = currentCase();
    const caseState = currentState();
    const target = event.target;

    if (target.id === "patient-select") {
      activeCaseId = target.value;
      intakeFormMode = null;
      editingName = false;
      askQuery = "";
      askAnswer = "";
      render();
      return;
    }

    if (target.id === "detail-program-select") {
      selectedProgramByCase[patientCase.id] = target.value;
      render();
      return;
    }

    if (target.matches("[data-real-fact]")) {
      const factId = target.dataset.realFact;
      setState(verifyFact(patientCase, caseState, factId, target.checked));
      render(safeAttrSelector("data-real-fact", factId));
      return;
    }

    if (target.matches("[data-whatif-fact]")) {
      const factId = target.dataset.whatifFact;
      setState(toggleWhatIf(caseState, factId, target.checked));
      render(safeAttrSelector("data-whatif-fact", factId));
      return;
    }

    if (target.id === "room-what-if") {
      setState({ ...caseState, privateRoomWhatIf: target.checked });
      render("#room-what-if");
      return;
    }

    if (target.matches("[data-pathway-event]")) {
      const itemId = target.dataset.pathwayEvent;
      setState(setPathwayEvent(caseState, itemId, target.value));
      render(safeAttrSelector("data-pathway-event", itemId));
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && editingName) {
      editingName = false;
      render("#rename-patient-btn");
    }
  });

  document.addEventListener("submit", (event) => {
    if (event.target.id === "rename-patient-form") {
      event.preventDefault();
      const input = document.getElementById("rename-patient-input");
      const nextName = input ? input.value.trim() : "";
      if (!nextName) return;
      const prev = currentCase();
      const idx = cases.findIndex((c) => c.id === prev.id);
      if (idx >= 0) {
        cases[idx] = { ...prev, name: nextName, initials: initialsFor(nextName) };
      }
      const st = currentState();
      setState({
        ...st,
        history: [
          { at: "Session", text: "Renamed patient to " + nextName + " for this session only (not saved)." },
          ...st.history,
        ],
      });
      editingName = false;
      render("#rename-patient-btn");
      return;
    }

    if (event.target.id === "ask-form") {
      event.preventDefault();
      const input = document.getElementById("ask-input");
      askQuery = input ? input.value : "";
      askAnswer = askBridge(currentCase(), currentState(), askQuery);
      render("#ask-input");
      return;
    }

    if (event.target.id === "unified-intake-form") {
      event.preventDefault();
      const barriers = Array.from(event.target.querySelectorAll('input[name="barriers"]:checked')).map((el) => el.value);
      const isEdit = intakeFormMode === "edit";
      const prevCase = currentCase();

      const built = createCustomCase({
        id: isEdit ? prevCase.id : undefined,
        recordId: isEdit ? prevCase.recordId : undefined,
        name: document.getElementById("in-name").value,
        age: document.getElementById("in-age").value,
        zip: document.getElementById("in-zip").value,
        language: document.getElementById("in-lang").value,
        householdSize: document.getElementById("in-hh").value,
        insuranceType: document.getElementById("in-ins-type").value,
        planName: document.getElementById("in-plan").value,
        incomeBand: document.getElementById("in-income").value,
        coverageStatus: document.getElementById("in-cov-status").value,
        concern: document.getElementById("in-concern").value,
        asam: document.getElementById("in-asam").value,
        phq9: document.getElementById("in-phq9").value,
        gad7: document.getElementById("in-gad7").value,
        medicalMonitoring: document.getElementById("in-monitoring").checked,
        barriers,
        transportation: document.getElementById("in-transport").value,
        telehealthOk: document.getElementById("in-telehealth").value,
        maxTravelMi: document.getElementById("in-travel").value,
        providerLanguagePref: document.getElementById("in-prov-lang").value,
      });

      if (isEdit) {
        const idx = cases.findIndex((c) => c.id === prevCase.id);
        if (idx >= 0) cases[idx] = built;
      } else {
        cases.push(built);
      }

      stateByCase[built.id] = createCaseState(built);
      selectedProgramByCase[built.id] = built.defaultProgramId || built.programs[0].id;
      activeCaseId = built.id;
      intakeFormMode = null;
      askQuery = "";
      askAnswer = "";
      activeStep = "shortlist";
      window.scrollTo(0, 0);
      render();
    }
  });

  window.addEventListener("beforeprint", () => renderPrint(currentCase(), currentState()));
  render();
})();
