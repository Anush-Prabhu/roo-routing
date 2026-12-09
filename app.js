(function () {
const { initialState, decide, verifyRide, draftEmail, printSheet } = Bridge;
const programs = Bridge.PROGRAMS;

let state = initialState();
let selectedId = "evening";
let printLang = "en";

const tabs = [...document.querySelectorAll("#steps button")];
const panels = {
  "tab-intake": document.getElementById("panel-intake"),
  "tab-programs": document.getElementById("panel-programs"),
  "tab-detail": document.getElementById("panel-detail"),
  "tab-next": document.getElementById("panel-next"),
};

function selectTab(tab) {
  for (const item of tabs) {
    const on = item === tab;
    item.ariaSelected = on ? "true" : "false";
    item.toggleAttribute("focusgroupstart", on);
    const panel = panels[item.id];
    if (on) {
      panel.removeAttribute("hidden");
      if (panel.querySelector("button, input, a, textarea, select")) panel.removeAttribute("tabindex");
      else panel.tabIndex = 0;
    } else {
      panel.setAttribute("hidden", "until-found");
      panel.removeAttribute("tabindex");
    }
  }
}

document.getElementById("steps").addEventListener("focusin", (event) => {
  const tab = event.target.closest("button");
  if (tab) selectTab(tab);
});
document.getElementById("steps").addEventListener("click", (event) => {
  const tab = event.target.closest("button");
  if (tab) {
    selectTab(tab);
    tab.focus();
  }
});
for (const panel of Object.values(panels)) {
  panel.addEventListener("beforematch", () => {
    selectTab(document.getElementById(panel.getAttribute("aria-labelledby")));
  });
}

function selectedProgram() {
  return programs.find((program) => program.id === selectedId);
}

function statusClass(status) {
  return "status status-" + status;
}

function renderPrograms() {
  const panel = panels["tab-programs"];
  const cards = programs.map((program) => {
    const result = decide(program, state, "real");
    return (
      '<article class="card"><h3>' + program.name + "</h3>" +
      '<p class="kind">' + program.kind + "</p>" +
      "<p>Clinical fit: " + (program.capability ? "Matches outpatient therapy." : "Does not meet the required capability.") + "</p>" +
      '<p class="' + statusClass(result.status) + '">' + result.status + "</p>" +
      "<p>" + result.reason + "</p>" +
      "<p><strong>" + result.owner + ":</strong> " + result.next + "</p>" +
      '<p class="facts">' + program.distance + " · " + program.cost + " · next opening " + program.opening + " · " + program.paperwork + "</p>" +
      (result.fixture ? "<p>Fixture, not a promise.</p>" : "") +
      '<button type="button" data-open="' + program.id + '">Open ' + program.name + "</button></article>"
    );
  }).join("");
  panel.innerHTML =
    '<div class="panel-body"><h2 class="step">Programs</h2>' +
    '<p class="lede">Every option stays visible, including the one that fails. The status is calculated. There is no match score.</p>' +
    '<div class="grid">' + cards + "</div></div>";
}

function checkList(checks) {
  return checks.map((check) =>
    '<p class="check"><span class="mark">' + check.state + ".</span> " + check.name + " — " + check.detail + "</p>"
  ).join("");
}

function column(title, result) {
  return (
    '<section class="card"><h3>' + title + "</h3>" +
    '<p class="' + statusClass(result.status) + '">' + result.status + "</p>" +
    "<p>" + result.reason + "</p>" +
    (result.roomNote ? "<p>" + result.roomNote + "</p>" : "") +
    "<p><strong>" + result.owner + ":</strong> " + result.next + "</p>" +
    checkList(result.checks) +
    "</section>"
  );
}

function renderDetail() {
  const program = selectedProgram();
  const real = decide(program, state, "real");
  const hypo = decide(program, state, "hypo");
  const previous = state.previous && program.id === "evening"
    ? "<p>Previous real status: " + state.previous.status + ". " + state.previous.reason + "</p>"
    : "";
  panels["tab-detail"].innerHTML =
    '<div class="panel-body"><h2 class="step">' + program.name + "</h2>" +
    '<p class="kind">' + program.kind + " · " + program.distance + " · " + program.cost + " · next opening " + program.opening + "</p>" +
    previous +
    '<div class="controls">' +
    '<label><input type="checkbox" id="ride-what-if"' + (state.rideWhatIf ? " checked" : "") + "> What-if: ride confirmed for every evening visit</label>" +
    '<button type="button" id="verify-ride"' + (state.rideConfirmed ? " disabled" : "") + ">" +
    (state.rideConfirmed ? "Ride verified" : "Mark the ride verified") + "</button>" +
    '<label><input type="checkbox" id="room-what-if"' + (state.privateRoomWhatIf ? " checked" : "") + "> What-if: private room for virtual care</label>" +
    "</div>" +
    "<p>A what-if changes only the hypothetical column.</p>" +
    '<div class="columns">' + column("Real record", real) + column("Hypothetical", hypo) + "</div></div>";

  document.getElementById("ride-what-if").addEventListener("change", (event) => {
    state = { ...state, rideWhatIf: event.target.checked };
    render("ride-what-if");
  });
  document.getElementById("room-what-if").addEventListener("change", (event) => {
    state = { ...state, privateRoomWhatIf: event.target.checked };
    render("room-what-if");
  });
  document.getElementById("verify-ride").addEventListener("click", () => {
    state = verifyRide(state);
    render("verify-ride");
  });
}

function renderNext() {
  const program = selectedProgram();
  const draft = draftEmail(program, state);
  const mail = draft.sendable
    ? "<h3>Draft email</h3><p>Subject: " + escapeText(draft.subject) + "</p>"
    : "<h3>No referral to send</h3>";
  panels["tab-next"].innerHTML =
    '<div class="panel-body"><h2 class="step">Next step — ' + program.name + "</h2>" +
    '<p class="lede">This step stays on the program you opened.</p>' +
    mail +
    '<div class="email' + (draft.sendable ? "" : " warn") + '">' + escapeText(draft.body) + "</div>" +
    "<h3>Print the patient detail</h3>" +
    '<fieldset class="controls"><legend>Language</legend>' +
    '<label><input type="radio" name="print-lang" value="en"' + (printLang === "en" ? " checked" : "") + "> English</label>" +
    '<label><input type="radio" name="print-lang" value="es"' + (printLang === "es" ? " checked" : "") + "> Spanish</label>" +
    '<button type="button" id="print-sheet">Print or save as PDF</button></fieldset>' +
    "<p>The sheet uses the real record. A what-if is left off it. In the print dialog, choose Save as PDF.</p></div>";

  for (const input of panels["tab-next"].querySelectorAll('input[name="print-lang"]')) {
    input.addEventListener("change", () => {
      printLang = input.value;
      renderPrint();
    });
  }
  document.getElementById("print-sheet").addEventListener("click", () => {
    renderPrint();
    window.print();
  });
}

function escapeText(value) {
  return value.replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[char]));
}

function renderPrint() {
  const sheet = printSheet(state)[printLang];
  const root = document.getElementById("print-root");
  root.lang = printLang;
  root.innerHTML =
    "<h2>" + sheet.title + "</h2>" +
    "<p>Maria R. · PT-002184</p>" +
    "<p>" + sheet.disclaimer + "</p>" +
    "<h3>" + sheet.needLabel + "</h3><p>" + sheet.need + "</p>" +
    "<h3>" + sheet.accessLabel + "</h3><ul>" +
    sheet.lines.map((line) => "<li><strong>" + line.name + ".</strong> " + line.text + "</li>").join("") +
    "</ul><h3>" + sheet.unknownLabel + "</h3><ul>" +
    sheet.unknowns.map((line) => "<li>" + line + "</li>").join("") +
    "</ul><h3>" + sheet.nextLabel + "</h3><ul>" +
    sheet.next.map((line) => "<li>" + line + "</li>").join("") +
    "</ul>";
}

function render(focusId) {
  renderPrograms();
  renderDetail();
  renderNext();
  renderPrint();
  if (focusId) {
    const keep = document.getElementById(focusId);
    if (keep) keep.focus();
  }
}

document.querySelector("main").addEventListener("click", (event) => {
  const opener = event.target.closest("[data-open]");
  if (!opener) return;
  selectedId = opener.dataset.open;
  render();
  selectTab(document.getElementById("tab-detail"));
});

window.addEventListener("beforeprint", renderPrint);
render();
})();
