const assert = require("assert");
const { PROGRAMS, initialState, decide, verifyRide, draftEmail, printSheet } = require("./rules");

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
assert.ok(decide(evening, whatIf, "hypo").checks.some((check) => check.detail === "Assumed only in this what-if."));
assert.ok(decide(evening, whatIf, "real").checks.some((check) => check.detail === "Not confirmed."));
assert.equal(decide(east, whatIf, "hypo").status, "Blocked");

const room = { ...whatIf, privateRoomWhatIf: true };
for (const program of PROGRAMS) {
  assert.notEqual(decide(program, room, "hypo").status, "Feasible");
}
assert.equal(decide(west, room, "real").status, "Feasible");
assert.equal(decide(east, room, "hypo").status, "Blocked");
assert.ok(decide(west, room, "hypo").checks.some((check) => check.name === "Device access"));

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
assert.ok(beforePrint.es.unknowns.some((line) => /transporte/i.test(line)));
assert.ok(!afterPrint.es.unknowns.some((line) => /no hay transporte/i.test(line)));
assert.ok(/transporte para cada visita ya está confirmado/i.test(afterPrint.es.lines.find((line) => line.id === "evening").text));
assert.ok(/now confirmed/i.test(afterPrint.en.lines.find((line) => line.id === "evening").text));

const imaginedPrint = printSheet(room);
assert.deepEqual(imaginedPrint, beforePrint);

const verifiedMail = draftEmail(evening, verified);
assert.ok(/A ride is confirmed for every required visit/i.test(verifiedMail.body));
assert.ok(/does not create an appointment/i.test(verifiedMail.body));

assert.equal(verifyRide(verified), verified);

console.log("ok");
