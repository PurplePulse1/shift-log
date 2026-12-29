// All the date, hours and pay sums. No screen code here, so it can be tested on its own.
// Dates are "YYYY-MM-DD" text and times are minutes after midnight.
(function (root) {
  "use strict";
  const DAY = 86400000, PERIOD = 28;
  const toDays = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const fromDays = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const addDays = (iso, n) => fromDays(toDays(iso) + n);
  const weekday = (iso) => new Date(toDays(iso) * DAY).getUTCDay();
  const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(toDays(s)) && fromDays(toDays(s)) === s;

  // A shift that ends "before" it starts runs past midnight.
  const span = (s) => (s.end > s.start ? s.end - s.start : s.end + 1440 - s.start);
  const paid = (s) => Math.max(0, span(s) - (s.brk || 0));
  const overlaps = (a, b) => a.start < b.start + span(b) && b.start < a.start + span(a);

  // now = { date, min } on the phone's own clock
  const ended = (s, now) => (toDays(now.date) - toDays(s.date)) * 1440 + now.min >= s.start + span(s);

  function periodFor(anchor, date) {
    const start = toDays(anchor) + Math.floor((toDays(date) - toDays(anchor)) / PERIOD) * PERIOD;
    return { start: fromDays(start), end: fromDays(start + PERIOD - 1) };
  }

  function rateOn(rates, date) {
    if (!rates.length) return null;
    const sorted = [...rates].sort((a, b) => (a.from < b.from ? -1 : 1));
    let hit = sorted[0];
    for (const r of sorted) if (r.from <= date) hit = r;
    return hit.pence;
  }

  // Extra time worked in the last 2 weeks before a payday misses that payslip and goes on a later one.
  // data.payday is how many days after a pay period starts its payday falls. Until it's known, the period's last day is used.
  const CUTOFF = 14;
  const paydayOf = (data, start) => addDays(start, data.payday === undefined ? PERIOD - 1 : data.payday);
  function payslipsLater(data, start, date) {
    let n = 0;
    while (toDays(paydayOf(data, start)) + n * PERIOD - toDays(date) <= CUTOFF) n++;
    return n;
  }

  // Saved shifts in the period, plus the usual shifts that nobody has dealt with yet.
  function entries(data, period, now) {
    const out = [];
    const inside = (d) => d >= period.start && d <= period.end;
    for (const s of data.shifts) {
      if (!inside(s.date)) continue;
      const state = s.status === "planned" ? (ended(s, now) ? "confirm" : "upcoming") : s.status;
      const u = s.usualId && data.usual.find((x) => x.id === s.usualId);
      const changed = !!u && s.status !== "not_worked" &&
        (s.date !== s.usualDate || s.start !== u.start || s.end !== u.end || s.brk !== u.brk);
      const over = !s.usualId ? paid(s) : u ? Math.max(0, paid(s) - paid(u)) : 0; // minutes on top of his usual ones
      const later = over && s.status !== "not_worked" ? payslipsLater(data, period.start, s.date) : 0;
      out.push({ ...s, key: "s" + s.id, saved: true, state, extra: !s.usualId, changed, over, later });
    }
    for (let n = toDays(period.start); n <= toDays(period.end); n++) {
      const date = fromDays(n);
      if (date < data.periodStart) continue;
      for (const u of data.usual) {
        if (u.weekday !== weekday(date) || date < u.from || (u.to && date > u.to)) continue;
        if (data.shifts.some((s) => (s.usualId === u.id && s.usualDate === date) || (s.date === date && overlaps(s, u)))) continue;
        const e = { date, start: u.start, end: u.end, brk: u.brk, note: "", usualId: u.id, usualDate: date };
        out.push({ ...e, key: "u" + u.id + date, saved: false, state: ended(e, now) ? "confirm" : "upcoming", extra: false, changed: false, over: 0, later: 0 });
      }
    }
    return out.sort((a, b) => (a.date + String(a.start).padStart(4, "0") < b.date + String(b.start).padStart(4, "0") ? -1 : 1));
  }

  function totals(list, rates) {
    let minutes = 0, pence = rates.length ? 0 : null, worked = 0;
    for (const e of list) {
      if (e.state !== "worked") continue;
      worked++; minutes += paid(e);
      if (pence !== null) pence += (paid(e) * rateOn(rates, e.date)) / 60;
    }
    return { minutes, pence: pence === null ? null : Math.round(pence), worked,
      toConfirm: list.filter((e) => e.state === "confirm").length,
      upcoming: list.filter((e) => e.state === "upcoming").length };
  }

  // What should be on this period's payslip: hours worked in it, less extra time held over, plus extra time from before.
  function due(data, period, now) {
    const list = entries(data, period, now), t = totals(list, data.rates), has = data.rates.length > 0;
    const sum = (l) => l.reduce((a, e) => ({ minutes: a.minutes + e.over, pence: a.pence + (has ? (e.over * rateOn(data.rates, e.date)) / 60 : 0) }), { minutes: 0, pence: 0 });
    const held = list.filter((e) => e.state === "worked" && e.later > 0), brought = [];
    for (let n = 1; n <= 3; n++) {
      const start = addDays(period.start, -PERIOD * n);
      if (addDays(start, PERIOD - 1) < data.periodStart) break;
      brought.push(...entries(data, { start, end: addDays(start, PERIOD - 1) }, now).filter((e) => e.state === "worked" && e.later === n));
    }
    const out = sum(held), into = sum(brought), base = list.filter((e) => e.state === "worked").reduce((a, e) => a + (has ? (paid(e) * rateOn(data.rates, e.date)) / 60 : 0), 0);
    return { ...t, minutes: t.minutes - out.minutes + into.minutes, pence: has ? Math.round(base - out.pence + into.pence) : null,
      worked: t.worked, held: { ...out, pence: has ? Math.round(out.pence) : null }, brought: { ...into, list: brought } };
  }

  const payslipFor = (payslips, period) => payslips.find((p) => p.start >= period.start && p.start <= period.end) || null;

  // Positive difference = the payslip is short. Allows 1 minute and 5p for rounding.
  function compare(t, slip) {
    const minutes = t.minutes - slip.minutes;
    const pence = t.pence === null || slip.pence === null ? null : t.pence - slip.pence;
    const side = (d, slack) => (Math.abs(d) <= slack ? "match" : d > 0 ? "short" : "over");
    return { minutes, pence, hours: side(minutes, 1), pay: pence === null ? null : side(pence, 5) };
  }

  // Changing the usual week never rewrites the past: the old line stops yesterday, the new one starts today.
  function reviseUsual(usual, wanted, today, newId) {
    const live = (u) => !u.to || u.to >= today;
    const same = (a, b) => a.weekday === b.weekday && a.start === b.start && a.end === b.end && a.brk === b.brk;
    const out = [], kept = new Set();
    for (const u of usual) {
      if (!live(u)) { out.push(u); continue; }
      const i = wanted.findIndex((w, n) => !kept.has(n) && same(u, w));
      if (i >= 0) { kept.add(i); out.push(u); }
      else if (u.from < today) out.push({ ...u, to: addDays(today, -1) });
    }
    wanted.forEach((w, n) => { if (!kept.has(n)) out.push({ id: newId(), weekday: w.weekday, start: w.start, end: w.end, brk: w.brk, from: today, to: null }); });
    return out;
  }

  // "45.5", "45,5" or "45:30" -> minutes
  function parseHours(text) {
    const t = String(text).trim().replace(",", ".");
    let m = /^(\d{1,3}):([0-5]\d)$/.exec(t);
    if (m) return +m[1] * 60 + +m[2];
    return /^(\d{1,3}(\.\d{0,4})?|\.\d{1,4})$/.test(t) ? Math.round(parseFloat(t) * 60) : null;
  }
  function parsePounds(text) {
    const t = String(text).trim().replace(/[£,\s]/g, "");
    return /^(\d{1,6}(\.\d{0,2})?|\.\d{1,2})$/.test(t) ? Math.round(parseFloat(t) * 100) : null;
  }

  // Refuses a backup that isn't ours, so a wrong file can't wreck the records.
  function readBackup(text) {
    let d; try { d = JSON.parse(text); } catch { return null; }
    const min = (n) => Number.isInteger(n) && n >= 0 && n < 1440;
    const int = (n) => Number.isInteger(n) && n >= 0;
    const id = (x) => typeof x === "string" && /^[a-z0-9]{1,40}$/i.test(x);
    const times = (s) => min(s.start) && min(s.end) && s.start !== s.end && int(s.brk);
    const all = (a, f) => Array.isArray(a) && a.length < 20000 && a.every((x) => x && typeof x === "object" && f(x));
    if (!d || d.app !== "shift-log" || d.v !== 1 || !isDate(d.periodStart)) return null;
    if (!all(d.rates, (r) => isDate(r.from) && int(r.pence) && r.pence > 0)) return null;
    if (!all(d.usual, (u) => id(u.id) && int(u.weekday) && u.weekday < 7 && times(u) && isDate(u.from) && (u.to === null || isDate(u.to)))) return null;
    if (!all(d.shifts, (s) => id(s.id) && isDate(s.date) && times(s) && ["planned", "worked", "not_worked"].includes(s.status) &&
      typeof s.note === "string" && (s.usualId === null || (id(s.usualId) && isDate(s.usualDate))))) return null;
    if (!all(d.payslips, (p) => isDate(p.start) && int(p.minutes) && (p.pence === null || int(p.pence)))) return null;
    return { app: "shift-log", v: 1, periodStart: d.periodStart, rates: d.rates, usual: d.usual, shifts: d.shifts, payslips: d.payslips,
      lastBackup: isDate(d.lastBackup) ? d.lastBackup : null, ...(int(d.payday) && d.payday < 56 ? { payday: d.payday } : {}) };
  }

  const clock = (m) => { const h = Math.floor(m / 60), n = m % 60; return (h % 12 || 12) + (n ? "." + String(n).padStart(2, "0") : "") + (h < 12 ? "am" : "pm"); };

  // Shifts still to confirm, in this pay period and the one before.
  function waiting(data, now) {
    const p = periodFor(data.periodStart, now.date), before = periodFor(data.periodStart, addDays(p.start, -1));
    return [...entries(data, before, now), ...entries(data, p, now)].filter((e) => e.state === "confirm");
  }

  // A small shared store: notifications can't read the app's own saved data.
  const open = () => new Promise((ok, no) => { const r = indexedDB.open("shift-log", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const kv = async (mode, fn) => { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction("kv", mode), r = fn(t.objectStore("kv")); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } };
  let queue = Promise.resolve(); // one write at a time, so an older save can't land on top of a newer one
  const store = (k, v) => (queue = queue.then(() => kv("readwrite", (s) => s.put(v, k))).catch(() => {}));
  const recall = (k) => kv("readonly", (s) => s.get(k)).catch(() => null);

  const api = { clock, waiting, store, recall, toDays, fromDays, addDays, weekday, isDate, span, paid, overlaps, ended, periodFor, rateOn, entries, totals, due, paydayOf, payslipFor, compare, reviseUsual, parseHours, parsePounds, readBackup };
  if (typeof module !== "undefined") module.exports = api; else root.Calc = api;
})(typeof self !== "undefined" ? self : this);
