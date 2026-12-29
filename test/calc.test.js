const test = require("node:test"), a = require("node:assert/strict"), C = require("../calc.js");
const U = (id, weekday, start, end, x) => ({ id, weekday, start, end, brk: 0, from: "2026-11-29", to: null, ...x });
const base = () => ({ periodStart: "2026-11-29", rates: [{ from: "2026-11-29", pence: 1200 }],
  usual: [U("t", 2, 1080, 1320), U("w", 3, 840, 1080), U("s", 0, 390, 600)], shifts: [], payslips: [] });
const now = { date: "2026-12-27", min: 1080 }, P = C.periodFor("2026-11-29", "2026-12-26");
const work = (e) => ({ id: e.key.replace(/-/g, ""), date: e.date, start: e.start, end: e.end, brk: e.brk, status: "worked", note: "", usualId: e.usualId, usualDate: e.usualDate });

test("4-week periods, either side of the start date", () => {
  a.deepEqual(P, { start: "2026-11-29", end: "2026-12-26" });
  a.equal(C.periodFor("2026-11-29", "2026-12-27").start, "2026-12-27");
  a.equal(C.periodFor("2026-11-29", "2026-11-28").start, "2026-11-01");
  a.equal(C.periodFor("2027-03-07", "2027-04-04").start, "2027-04-04"); // over the clock change
});
test("a normal period is 12 shifts and 46 hours", () => {
  const d = base(), list = C.entries(d, P, now);
  a.equal(list.length, 12); a.ok(list.every((e) => e.state === "confirm"));
  d.shifts = list.map(work);
  const t = C.totals(C.entries(d, P, now), d.rates);
  a.deepEqual([t.minutes, t.pence, t.toConfirm], [46 * 60, 55200, 0]);
});
test("a shift waits until it has ended", () => {
  const p = C.periodFor("2026-11-29", "2026-12-27");
  const at = (min) => C.entries(base(), p, { date: "2026-12-27", min })[0].state;
  a.equal(at(599), "upcoming"); a.equal(at(600), "confirm");
});
test("moved, missed and extra shifts", () => {
  const d = base(), l = C.entries(d, P, now);
  d.shifts = [{ ...work(l[1]), date: "2026-12-03" }, { ...work(l[2]), status: "not_worked" },
    { id: "x", date: "2026-12-05", start: 600, end: 900, brk: 30, status: "worked", note: "", usualId: null, usualDate: null }];
  const r = C.entries(d, P, now);
  a.equal(r.length, 13);
  a.ok(r.find((e) => e.date === "2026-12-03").changed);
  a.equal(C.totals(r, d.rates).minutes, 240 + 270);
});
test("night shift and pay rise part-way", () => {
  a.equal(C.paid({ start: 1320, end: 360, brk: 60 }), 420);
  const rates = [{ from: "2027-04-01", pence: 1300 }, { from: "2026-11-29", pence: 1200 }];
  a.deepEqual([C.rateOn(rates, "2027-03-31"), C.rateOn(rates, "2027-04-01"), C.rateOn(rates, "2026-01-01")], [1200, 1300, 1200]);
});
test("payslip comparison", () => {
  const t = { minutes: 2760, pence: 55200 };
  a.deepEqual(C.compare(t, { minutes: 2760, pence: 55198 }), { minutes: 0, pence: 2, hours: "match", pay: "match" });
  a.equal(C.compare(t, { minutes: 2520, pence: null }).hours, "short");
  a.equal(C.compare(t, { minutes: 3000, pence: 60000 }).pay, "over");
});
test("changing the usual week leaves the past alone", () => {
  let n = 0; const d = base();
  d.usual = C.reviseUsual(d.usual, [{ weekday: 3, start: 840, end: 1080, brk: 0 }, { weekday: 0, start: 420, end: 600, brk: 0 }], "2026-12-27", () => "n" + ++n);
  a.equal(C.entries(d, P, now).length, 12);
  const next = C.entries(d, C.periodFor("2026-11-29", "2026-12-27"), now);
  a.equal(next.length, 8); a.equal(next[0].start, 420);
});
test("removing and re-adding a day doesn't duplicate recorded shifts", () => {
  const d = base(); d.shifts = C.entries(d, P, now).map(work);
  d.usual = [U("z", 3, 840, 1080)];
  a.equal(C.entries(d, P, now).length, 12);
});
test("typed numbers", () => {
  a.deepEqual(["45.5", "45:30", "45,5", "46", "x", "", "-1"].map(C.parseHours), [2730, 2730, 2730, 2760, null, null, null]);
  a.deepEqual(["£1,234.50", "12.6", "abc"].map(C.parsePounds), [123450, 1260, null]);
});
test("backups", () => {
  const d = { app: "shift-log", v: 1, ...base(), lastBackup: null };
  a.deepEqual(C.readBackup(JSON.stringify(d)), d);
  a.equal(C.readBackup("{}"), null); a.equal(C.readBackup("nope"), null);
  a.equal(C.readBackup(JSON.stringify({ ...d, usual: [{ ...d.usual[0], id: "<img>" }] })), null);
});
test("shifts waiting, including last period's", () => {
  a.equal(C.waiting(base(), now).length, 13); a.equal(C.clock(0) + C.clock(750), "12am12.30pm");
});

const X = (id, date, start, end, x) => ({ id, date, start, end, brk: 0, status: "worked", note: "", usualId: null, usualDate: null, ...x });
const N = C.periodFor("2026-11-29", "2026-12-27"), late = { date: "2027-02-01", min: 0 };
test("extra time within 2 weeks of payday goes on the next payslip", () => {
  const d = { ...base(), payday: 27 }; // paid 26 Dec: 12 Dec is 14 days before, 11 Dec is 15
  d.shifts = [X("a", "2026-12-11", 600, 720), X("b", "2026-12-12", 600, 780)];
  let r = C.due(d, P, late), n = C.due(d, N, late);
  a.deepEqual([r.minutes, r.pence, r.held.minutes], [120, 2400, 180]);
  a.deepEqual([n.minutes, n.pence, n.brought.minutes], [180, 3600, 180]);
  d.payday = 34; // paid a week after the period ends: the cutoff moves a week later
  a.equal(C.due(d, P, late).minutes, 300); a.equal(C.due(d, N, late).minutes, 0);
  d.payday = 7; // paid early in the period: 11 Dec misses 6 Dec, makes 3 Jan
  a.equal(C.due(d, P, late).minutes, 0); a.equal(C.due(d, N, late).minutes, 300);
});
test("only the time on top of a usual shift is held over", () => {
  const d = { ...base(), payday: 27 };
  d.shifts = [X("a", "2026-12-23", 840, 1140, { usualId: "w", usualDate: "2026-12-23" }), X("b", "2026-12-22", 1080, 1200, { usualId: "t", usualDate: "2026-12-22" }),
    X("c", "2026-12-20", 390, 700, { usualId: "s", usualDate: "2026-12-20", status: "not_worked" })];
  a.deepEqual([C.due(d, P, late).minutes, C.due(d, P, late).held.minutes, C.due(d, N, late).minutes], [240 + 120, 60, 60]);
});
test("payday survives a backup", () => {
  const d = { app: "shift-log", v: 1, ...base(), lastBackup: null, payday: 30 };
  a.deepEqual(C.readBackup(JSON.stringify(d)), d);
  a.equal(C.readBackup(JSON.stringify({ ...d, payday: "x" })).payday, undefined);
});
