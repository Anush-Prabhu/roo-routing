# Roo Routing — Navigator Console (POC)

**Live Demo:** [https://roo-routing.onrender.com/](https://roo-routing.onrender.com/)  
**Repository:** [https://github.com/Anush-Prabhu/roo-routing](https://github.com/Anush-Prabhu/roo-routing)

> **Synthetic Data Notice:** All patients, programs, scores, insurance records, and referral events in this application are synthetic examples. Nothing here represents real patient data, a coverage decision, or a guaranteed appointment.

---

## What It Is

**Roo Routing** is a zero-dependency, deterministic behavioral-health care navigation proof of concept. It models the Day 0–30 workflow of turning a clinical recommendation into a **reachable care pathway**—separating **clinical capability** from real-world **access barriers** (insurance/plan verification, transportation, schedules, and mandatory medical dependencies).

### Core Design Rules

1. **Clinical fit is separated from access status.** Every candidate program is evaluated into one of four explicit states—never collapsed into a match percentage:
   - `Blocked` — Fails a required clinical capability (e.g., peer group vs. individual therapy, wrong ASAM level, no prescriber, age mismatch). **Blocked programs stay visible**; proximity never overrides a clinical miss.
   - `Unverified` — Clinical capability matches, but payment route, exact plan/network, or new-patient opening is not confirmed.
   - `Conditional` — Clinical capability and payment route are met, but an operational prerequisite (e.g., recurring ride, non-overlapping caregiver schedule, clinician-approved medical monitoring partner) is still open.
   - `Feasible` — Required checks for the example are complete (explicitly labeled as *not* a promise of acceptance or an appointment).
2. **What-If simulation never mutates the real record.** Navigators can test hypotheticals side-by-side against the real record. Only an explicit verification action updates the real record, and prior status/reason is preserved.
3. **Virtual care requires four open checks.** Turning on the *private virtual room* what-if opens four required checks (*clinical suitability*, *coverage*, *room privacy*, *device & broadband*) and never turns a program `Feasible`.
4. **Watertight referral drafts.** Referral emails are assembled strictly from the **real record** (`Known`, `Unknown`, `Ask`), never leak hypotheticals, never promise acceptance/coverage/cost/appointments, and produce **no sendable draft** for `Blocked` programs.
5. **Distinct referral lifecycle events.** Submission is never conflated with acceptance or attendance (`Draft`, `Prepared`, `Submitted`, `Accepted`, `Scheduled`, `Attended`, `Declined`, `Unknown`).
6. **Session-only edits.** All edits (renaming a patient, editing intake, verifying facts, building pathways) stay purely in memory. Clicking **Reset case** or refreshing the page restores only the hardcoded synthetic cases.

---

## How It Works (4-Step Workflow)

A persistent **left patient sidebar** stays visible across all four steps, showing patient demographics, insurance, PHQ-9/GAD-7/ASAM scores, access barrier chips, live **editable real-record facts**, and an inline **✎ Edit** button for session-only patient renaming.

### Step 1 — `1 Intake` (Unified Intake)
- Maps patient data to standard screening instruments:
  - **Demographics** (`PRAPARE`): Name, Age, ZIP (`21201`–`21230`), Preferred language, Household size
  - **Financial** (`CMS HRSN`): Insurance type (`Medicaid`, `Commercial`, `Medicare`, `Uninsured`), Plan name, Income band, Coverage status, Financial aid screen
  - **Clinical** (`PHQ-9 · GAD-7 · ASAM`): Primary concern, ASAM level (`0.5`–`3.0`), PHQ-9 (`0–27`), GAD-7 (`0–21`), Separate medical/lab monitoring requirement
  - **Barriers & preferences** (`PRAPARE · CMS HRSN`): 7 barrier checkboxes (`transportation`, `childcare`, `evening shift`, `language`, `cost`, `housing`, `food insecurity`), Transportation mode, Telehealth preference, Max travel distance, Provider language preference
- Includes **5 built-in synthetic cases** (`Maria R.`, `Jordan T.`, `Devon K.`, `Omar M.`, `Darnell J.`) plus full inline **`Edit intake`** and **`＋ New intake`** forms.

### Step 2 — `2 Shortlist` & `Ask Roo Routing`
- Lists all candidate programs with **clinical fit vs. access status**, **insurance acceptance pills** (`Accepted`, `Unverified`, `Not accepted`, `Not reached`), estimated cost, sliding scale, distance, next intake estimate, and responsible role (`Clinician`, `Navigator`, `Intake`).
- **`Ask Roo Routing`**: Deterministic Q&A over the active patient's real-record evaluations (wait times, insurance & cost, language, evening hours, telehealth, distance, and why programs are blocked).

### Step 3 — `3 Program detail`
- **What-If simulation bar**: Toggle per-case barriers and *private virtual room* without changing real data, or click the primary **Verify** CTA to record confirmation on the real record.
- **Side-by-side verdict cards**: Compares **Real record · Eligibility explained** against **Hypothetical**, with item-by-item check states (`met`, `unmet`, `unknown`, `not reached`, `not required`) and owner next actions.
- **Insurance & financial data**: Shows payer acceptance status, coverage status, income band, estimated cost, sliding scale/financial aid, prior auth/billing route, listed accepted payers, and a non-guarantee caveat.
- **Transportation plan & Intake requirements**: Displays MTA Mobility, Medicaid NEMT / ride voucher, telehealth 4-check note, and required paperwork pills.

### Step 4 — `4 Referral & status`
- **Auto-assembled Referral Package**: Generates a deterministic reference (`REF-XXXX`), service label, `FHIR: ServiceRequest + Task` indicator, navigator note, and an interactive **6-stage Status Timeline**.
- **Referral email draft**: Real-record-only draft with **Copy draft** (or explicit non-sendable block notice for `Blocked` programs).
- **Proposed Care Pathway**: Combines eligible clinical programs with **enabling resources** (e.g., Medicaid NEMT rides, FQHC lab monitoring, schedule coordination), tracks per-item referral events, and logs every change in **Decision & Change History**.

### Print PDF (English / Español / Français)
- Select **`PDF: English`**, **`PDF: Español`**, or **`PDF: Français`** in the top bar and click **`Print PDF`** to print or save a clean summary sheet (`@media print` via `#print-root`) containing the exact same real-record facts, access/insurance statuses, unknowns, pathway items, and next steps.

---

## Project Structure

| File | Purpose |
| --- | --- |
| `index.html` | UI shell, Linear-inspired dark theme CSS, inline SVG kangaroo logo/favicon, CSP `<meta>` tag, print styles |
| `rules.js` | Pure deterministic domain engine: `CASES`, `INTAKE_OPTIONS`, `evaluateProgram`, `evaluateFinancial`, `askBridge`, `verifyFact`, `toggleWhatIf`, `addToPathway`, `setPathwayEvent`, `buildReferralPackage`, `draftCaseEmail`, `buildPrintSheet`, `createCustomCase` |
| `app.js` | Client-side state management, event delegation, HTML escaping, 4-step view rendering, session-only rename, clipboard & print triggers |
| `test_rules.js` | Node `assert` test suite covering access rules, what-if isolation, financial acceptance, Ask Q&A, multilingual PDF, pathway guards, and input clamping |
| `render.yaml` | Render Static Site Blueprint publishing only `index.html`, `app.js`, and `rules.js` into `./public` with security headers |

---

## Running Locally & Testing

No build step or package installation is required.

```bash
# Run deterministic rule & security boundary tests
node test_rules.js

# Syntax check
node --check rules.js && node --check app.js

# Serve locally
python -m http.server 8765
# Open http://127.0.0.1:8765/
```

---

## Security & Deployment

- **No backend / no database / no browser storage**: Zero PHI/PII is collected, transmitted, or stored.
- **XSS & input hardening**: All interpolated values pass through `escapeHtml()` (`& < > " '`); dynamic attribute selectors use `CSS.escape`; intake numeric fields (`age`, `householdSize`, `phq9`, `gad7`, `maxTravelMi`) and allowlisted options (`zip`, `language`, `asam`, `barriers`) are clamped/validated in `rules.js`.
- **Browser & HTTP headers**: Enforces a strict Content Security Policy (`script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`) plus `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`.
- **Render Static Site**: Auto-deploys from `master`. The build command (`mkdir -p public && cp index.html app.js rules.js public/`) ensures internal files (`test_rules.js`, `render.yaml`, `README.md`) are not exposed on the public CDN.
