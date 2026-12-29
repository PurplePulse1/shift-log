(function () {
  "use strict";
  const KEY = "shift-log-data", C = window.Calc;
  const $ = (s, el = document) => el.querySelector(s);
  const app = $("#app"), tabs = $("#tabs"), sheet = $("#sheet"), toastEl = $("#toast"), file = $("#file");
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // ---------- words and numbers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const now = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, min: d.getHours() * 60 + d.getMinutes() }; };
  const today = () => now().date;
  const clock = C.clock;
  const field = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  const mins = (t) => (/^\d\d:\d\d/.test(t) ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null);
  const hrs = (m) => { const h = Math.floor(m / 60), n = m % 60; return h && n ? `${h}h ${n}m` : h ? `${h}h` : `${n}m`; };
  const money = (p) => "£" + (p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = (iso, y) => { const [yy, m, d] = iso.split("-"); return `${+d} ${MONTHS[m - 1]}${y ? " " + yy : ""}`; };
  const full = (iso) => `${LONG[C.weekday(iso)]} ${day(iso)}`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const times = (s) => `${clock(s.start)} – ${clock(s.end)}`;

  // ---------- saving, on this phone only ----------
  let data = null, damaged = false;
  function load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch { /* storage blocked */ }
    data = raw ? C.readBackup(raw) : null;
    damaged = !!raw && !data;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); C.store("data", JSON.stringify(data)); return true; }
    catch { toast("Couldn't save. Your phone's storage may be full or blocked."); return false; }
  }
  load();
  C.store("data", data ? JSON.stringify(data) : ""); // a copy the reminder notification can read
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  let tab = "shifts", at = today(), skipInstall = false, installPrompt = null, draft = null;
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const phone = iOS || /Android/.test(navigator.userAgent);

  let toastTimer;
  function toast(text, undo) {
    clearTimeout(toastTimer);
    toastEl.innerHTML = `<span>${esc(text)}</span>${undo ? "<button>Undo</button>" : ""}`;
    if (undo) $("button", toastEl).onclick = () => { toastEl.innerHTML = ""; undo(); };
    toastTimer = setTimeout(() => { toastEl.innerHTML = ""; }, undo ? 6000 : 3500);
  }
  // Make a change, save it, and offer Undo.
  function change(text, fn) {
    const before = JSON.stringify(data);
    fn();
    if (!save()) { data = JSON.parse(before); render(); return; }
    render();
    toast(text, () => { data = JSON.parse(before); save(); render(); });
  }

  // A hello each time the app is opened, or come back to after 5 minutes. Taps go straight through it.
  function greet() {
    const old = $("#hello"); if (old) old.remove();
    const el = document.createElement("div");
    el.id = "hello"; el.setAttribute("role", "status"); el.textContent = "Hello - Taylor Jarrett";
    document.body.append(el);
    setTimeout(() => el.remove(), 2500);
  }

  // ---------- pieces ----------
  function bar(s) { // the day from 6am to midnight
    const from = Math.max(0, (s.start - 360) / 1080), to = Math.min(1, (s.start + C.span(s) - 360) / 1080);
    return `<div class="bar"><i style="left:${from * 100}%;width:${Math.max(3, (to - from) * 100)}%"></i></div>`;
  }
  function card(e) {
    const bits = [e.state === "not_worked" ? "Didn't work" : "", e.extra ? "Extra shift" : e.changed ? "Changed from usual" : "",
      e.brk ? `${e.brk}m unpaid break` : "", e.later ? `${e.extra ? "" : hrs(e.over) + " extra "}${e.extra ? "On" : "on"} ${e.later === 1 ? "the next payslip" : "a later payslip"}` : "", e.note ? esc(e.note) : ""].filter(Boolean).join(" · ");
    const cls = { confirm: "todo", upcoming: "next", not_worked: "off" }[e.state] || "";
    const inner = `<div class="date"><span>${DAYS[C.weekday(e.date)]}</span><b>${+e.date.slice(8)}</b><span>${MONTHS[+e.date.slice(5, 7) - 1]}</span></div>
      <div><div class="when">${times(e)}</div>${bar(e)}${bits ? `<div class="meta">${bits}</div>` : ""}</div><div class="len">${hrs(C.paid(e))}</div>`;
    return e.state === "confirm"
      ? `<div class="card todo"><div class="shift">${inner}</div><div class="acts"><button class="btn main" data-do="worked" data-key="${e.key}" aria-label="Worked it, ${full(e.date)}">Worked it</button><button class="btn" data-do="edit" data-key="${e.key}" aria-label="Change, ${full(e.date)}">Change</button></div></div>`
      : `<button class="card ${cls}" data-do="edit" data-key="${e.key}"><div class="shift">${inner}</div></button>`;
  }
  const view = () => { const period = C.periodFor(data.periodStart, at), list = C.entries(data, period, now()); return { period, list, t: C.totals(list, data.rates), d: C.due(data, period, now()), slip: C.payslipFor(data.payslips, period) }; };
  function periodNav(p) {
    const cur = C.periodFor(data.periodStart, today());
    const later = p.start <= cur.start, earlier = p.start > data.periodStart;
    const name = p.start === cur.start ? "This pay period" : p.start > cur.start ? "Next pay period" : "Past pay period";
    return `<div class="period"><button data-do="prev" aria-label="Earlier pay period" ${earlier ? "" : "disabled"}>‹</button>
      <div><strong>${day(p.start)} – ${day(p.end, p.end.slice(0, 4) !== today().slice(0, 4) || p.start.slice(0, 4) !== p.end.slice(0, 4))}</strong><span class="soft small">${name}</span></div>
      <button data-do="next" aria-label="Later pay period" ${later ? "" : "disabled"}>›</button></div>`;
  }

  // Expected pay for the shifts confirmed so far, and how it was worked out.
  function payLine(d, list) {
    const moved = `${d.brought.minutes ? `<span>Includes ${hrs(d.brought.minutes)} extra from before this pay period</span>` : ""}${d.held.minutes ? `<span>${hrs(d.held.minutes)} extra${d.held.pence === null ? "" : ` (${money(d.held.pence)})`} will be on a later payslip</span>` : ""}`;
    if (d.pence === null) return `${moved ? `<div class="topay">${moved}</div>` : ""}<button class="btn wide addrate" data-do="rate">Add your hourly rate to see your pay</button>`;
    const used = [...new Set([...list.filter((e) => e.state === "worked"), ...d.brought.list].map((e) => C.rateOn(data.rates, e.date)))];
    const how = used.length === 1 ? `${hrs(d.minutes)} at ${money(used[0])} an hour, before tax` : used.length ? "Before tax, including your pay rise" : "Before tax";
    return `<div class="topay"><span>Expected pay to date</span><div class="pay">${money(d.pence)}</div><span>${how}</span>${moved}</div>`;
  }
  const askPayday = () => (data.payday === undefined ? `<p class="warn">Extra hours worked in the 2 weeks before payday go on the next payslip. <button class="btn wide" data-do="payday" style="margin-top:.625rem">Add your payday</button></p>` : "");

  // ---------- screens ----------
  function shiftsScreen() {
    const { period, list, t, d } = view(), g = (s) => list.filter((e) => e.state === s);
    const todo = g("confirm"), next = g("upcoming"), done = list.filter((e) => e.state === "worked" || e.state === "not_worked").reverse();
    const h = Math.floor(t.minutes / 60), m = t.minutes % 60;
    return `${periodNav(period)}
      <section class="hero"><div class="row"><div><span>Hours worked</span><div class="big">${h}<small>h</small>${m ? ` ${m}<small>m</small>` : ""}</div></div>
      </div>
      ${payLine(d, list)}
      <p>${todo.length ? `${plural(todo.length, "shift")} to confirm, not counted yet` : t.worked ? `${plural(t.worked, "shift")} recorded, nothing to confirm` : "Nothing to confirm yet"}</p></section>
      ${askPayday()}
      ${todo.length ? `<h2>Did you work these?</h2>${todo.map(card).join("")}` : ""}
      ${next.length ? `<h2>Coming up</h2>${next.map(card).join("")}` : ""}
      ${done.length ? `<h2>Recorded</h2>${done.map(card).join("")}` : ""}
      ${list.length ? "" : `<h2>Shifts</h2><p class="empty soft">No shifts in this pay period. Add one below.</p>`}
      <button class="btn main wide add" data-do="add">Add a shift</button>`;
  }

  function verdict(t, slip) {
    const c = C.compare(t, slip), bad = c.hours !== "match" ? c.hours : c.pay && c.pay !== "match" ? c.pay : "match";
    const head = c.hours === "short" ? `Payslip is ${hrs(c.minutes)} short` : c.hours === "over" ? `Payslip shows ${hrs(-c.minutes)} more than expected`
      : c.pay === "short" ? `Hours match, but pay is ${money(c.pence)} short` : c.pay === "over" ? `Hours match, but pay is ${money(-c.pence)} more than expected` : "Your payslip matches";
    const sign = (n, f) => (n === 0 ? f(0) : (n > 0 ? "−" : "+") + f(Math.abs(n)));
    const pay = slip.pence !== null && t.pence !== null;
    return `<section class="verdict ${bad}"><h2>${head}</h2><table><thead><tr><th></th><th>Hours</th>${pay ? "<th>Pay</th>" : ""}</tr></thead><tbody>
      <tr><th>Expected</th><td>${hrs(t.minutes)}</td>${pay ? `<td>${money(t.pence)}</td>` : ""}</tr>
      <tr><th>Payslip</th><td>${hrs(slip.minutes)}</td>${pay ? `<td>${money(slip.pence)}</td>` : ""}</tr>
      <tr><th>Difference</th><td>${sign(c.minutes, hrs)}</td>${pay ? `<td>${sign(c.pence, money)}</td>` : ""}</tr></tbody></table>${t.brought.minutes ? `<p class="small">Expected includes ${hrs(t.brought.minutes)} extra from before this pay period.</p>` : ""}${t.held.minutes ? `<p class="small">${hrs(t.held.minutes)} extra isn't counted here. It should be on a later payslip.</p>` : ""}</section>`;
  }
  function payslipScreen() {
    const { period, list, t, d, slip } = view(), open = period.end >= today();
    const cur = C.periodFor(data.periodStart, today()).start, past = [];
    for (let s = C.addDays(cur, -28); s >= data.periodStart && past.length < 60; s = C.addDays(s, -28)) {
      const p = { start: s, end: C.addDays(s, 27) }, tt = C.due(data, p, now()), ps = C.payslipFor(data.payslips, p);
      let cls = "", word = "No payslip yet";
      if (ps) { const c = C.compare(tt, ps); cls = c.hours !== "match" ? c.hours : c.pay || "match"; word = { match: "Matches", short: "Short", over: "Over" }[cls]; }
      if (tt.toConfirm) { cls = "todo"; word = `${tt.toConfirm} to confirm`; }
      past.push(`<button class="card line" data-do="goto" data-start="${s}"><span><strong>${day(s)} – ${day(p.end, true)}</strong><br><span class="soft small">${hrs(tt.minutes)} expected</span></span><span class="tag ${cls}">${word}</span></button>`);
    }
    return `${periodNav(period)}
      ${slip ? verdict(d, slip) : `<section class="hero"><span>You logged</span><div class="big">${hrs(t.minutes)}</div>${payLine(d, list)}</section>`}
      ${askPayday()}
      ${t.toConfirm ? `<p class="warn">${plural(t.toConfirm, "shift")} still to confirm, so your logged hours may be too low. <button class="btn wide" data-do="toshifts" style="margin-top:.625rem">Confirm shifts</button></p>` : ""}
      ${open ? `<p class="warn">This pay period runs until ${full(period.end)}. Check the payslip once it's finished.</p>` : ""}
      <form data-form="payslip" novalidate><h2>From your payslip</h2>
        <label for="ph">Hours paid<span class="hint" style="display:block">All hours worked, as printed, including extra ones, such as 45.5. Leave out holiday hours.</span></label>
        <input id="ph" name="hours" inputmode="decimal" autocomplete="off" value="${slip ? +(slip.minutes / 60).toFixed(2) : ""}">
        <label for="pp">Pay for those hours<span class="hint" style="display:block">Before tax, in pounds. You can leave this blank.</span></label>
        <input id="pp" name="pay" inputmode="decimal" autocomplete="off" value="${slip && slip.pence !== null ? (slip.pence / 100).toFixed(2) : ""}">
        <p class="err" role="alert"></p>
        <div class="stack"><button class="btn main wide">Check payslip</button>
        ${slip ? `<button type="button" class="btn wide" data-do="share">Share this check</button><button type="button" class="btn danger wide" data-do="clearslip">Remove payslip figures</button>` : ""}</div></form>
      ${past.length ? `<h2>Past pay periods</h2>${past.join("")}` : ""}`;
  }

  const live = () => data.usual.filter((u) => !u.to || u.to >= today()).sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.start - b.start);
  const usualList = (list) => list.map((u, i) => `<button type="button" class="card line" data-do="usual" data-i="${i}"><span><strong>${LONG[u.weekday]}</strong><br><span class="soft">${times(u)}${u.brk ? ` · ${u.brk}m unpaid break` : ""}</span></span><span class="len">${hrs(C.paid(u))}</span></button>`).join("");
  function settingsScreen() {
    const rates = [...data.rates].sort((a, b) => (a.from < b.from ? 1 : -1));
    return `<h1>Settings</h1>
      <h2>Usual shifts</h2><p class="soft small" style="margin-bottom:.625rem">These fill in by themselves each week. Changes apply from today.</p>
      ${usualList(live())}<button class="btn wide" data-do="usual">Add a usual shift</button>
      <h2>Hourly rate</h2>${rates.map((r) => `<button class="card line" data-do="rate" data-from="${r.from}"><span><strong>${money(r.pence)}</strong> an hour</span><span class="soft small">from ${day(r.from, true)}</span></button>`).join("")}
      <button class="btn wide" data-do="rate">${rates.length ? "Add a pay rise" : "Add your hourly rate"}</button>
      <h2>Pay periods</h2><button class="card line" data-do="start"><span><strong>First pay period started</strong><br><span class="soft">Every 4 weeks from this date</span></span><span>${day(data.periodStart, true)}</span></button>
      <button class="card line" data-do="payday"><span><strong>Payday</strong><br><span class="soft">Extra hours in the 2 weeks before it go on the next payslip</span></span><span>${data.payday === undefined ? "Add" : day(C.paydayOf(data, C.periodFor(data.periodStart, today()).start), true)}</span></button>
      ${reminderSection()}
      <h2>Backup</h2><p class="soft small">Your shifts are saved only on this phone. If you lose it or delete the app, a backup is the only way to get them back.</p>
      <p style="margin:.5rem 0 .75rem">Last backup: <strong>${data.lastBackup ? day(data.lastBackup, true) : "never"}</strong></p>
      <div class="acts" style="margin:0"><button class="btn main" data-do="backup">Save a backup</button><button class="btn" data-do="restore">Restore</button></div>`;
  }

  function installScreen() {
    return `<img class="logo" src="icons/icon-192.png" alt=""><h1>Add Shift Log to your phone</h1>
      <p class="soft" style="margin-top:.5rem">Do this first, then open it from its icon. Your shifts are saved inside the app.</p>
      ${iOS ? `<ol><li>Open this page in Safari, if it isn't already.</li><li>Tap <strong>Share</strong> (the square with an arrow). It may be under the <strong>⋯</strong> menu.</li><li>Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li><li>Open Shift Log from your Home Screen.</li></ol>`
        : installPrompt ? `<div class="stack"><button class="btn main wide" data-do="install">Install Shift Log</button></div>`
        : `<ol><li>Open this page in Chrome, if it isn't already.</li><li>Tap the <strong>⋮</strong> menu.</li><li>Tap <strong>Add to Home screen</strong>, then <strong>Install</strong>.</li><li>Open Shift Log from its icon.</li></ol>`}
      <div class="stack"><button class="btn wide" data-do="skip">Carry on in the browser</button></div>`;
  }
  function setupScreen() {
    draft = draft || { rate: "", start: "", usual: [{ weekday: 2, start: 1080, end: 1320, brk: 0 }, { weekday: 3, start: 840, end: 1080, brk: 0 }, { weekday: 0, start: 390, end: 600, brk: 0 }] };
    return `<h1>Set up your shifts</h1><p class="soft" style="margin-top:.5rem">Have your latest payslip handy.</p>
      ${damaged ? `<p class="warn">The saved shifts on this phone couldn't be read. Restore a backup below if you have one. Setting up again replaces them.</p>` : ""}
      <form data-form="setup" novalidate>
        <label for="ss">First day of a pay period<span class="hint" style="display:block">Not payday. If your payslip only shows the date the period ended, use the day after. Shifts are tracked from this date.</span></label>
        <input id="ss" name="start" type="date" value="${esc(draft.start)}">
        <label for="sr">Hourly rate<span class="hint" style="display:block">In pounds, before tax. You can leave this blank for now.</span></label>
        <input id="sr" name="rate" inputmode="decimal" autocomplete="off" value="${esc(draft.rate)}">
        <h2>Usual shifts</h2><p class="soft small" style="margin-bottom:.625rem">Tap one to change it. Extra or swapped shifts can be added any time.</p>
        ${usualList(draft.usual)}<button type="button" class="btn wide" data-do="usual">Add a usual shift</button>
        <p class="err" role="alert"></p>
        <div class="stack"><button class="btn main wide">Start logging</button><button type="button" class="btn wide" data-do="restore">Restore a backup</button></div></form>`;
  }
  const ICON = { shifts: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', payslip: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>', settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>' };
  function render() {
    if (!data) {
      tabs.hidden = true;
      app.innerHTML = phone && !standalone() && !skipInstall && !damaged ? installScreen() : setupScreen();
      return;
    }
    if (at < data.periodStart) at = data.periodStart;
    tabs.hidden = false;
    tabs.innerHTML = [["shifts", "Shifts"], ["payslip", "Payslip"], ["settings", "Settings"]].map(([k, n]) => `<button data-tab="${k}" ${tab === k ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${n}</button>`).join("");
    app.innerHTML = { shifts: shiftsScreen, payslip: payslipScreen, settings: settingsScreen }[tab]();
  }

  // ---------- pop-up forms ----------
  function openSheet(html, onSave, more = {}) {
    sheet.innerHTML = `<form novalidate>${html}<p class="err" role="alert"></p><div class="stack"><button class="btn main wide">${more.save || "Save"}</button>${more.buttons || ""}<button type="button" class="btn wide" data-x>Cancel</button></div></form>`;
    const f = $("form", sheet), fail = (t) => { $(".err", f).textContent = t; };
    f.onsubmit = (ev) => { ev.preventDefault(); const why = onSave(f); if (why) fail(why); else sheet.close(); };
    $("[data-x]", f).onclick = () => sheet.close();
    for (const [sel, fn] of Object.entries(more.on || {})) { const b = $(sel, f); if (b) b.onclick = () => { const why = fn(f); if (why) fail(why); else sheet.close(); }; }
    sheet.showModal(); sheet.scrollTop = 0;
  }
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  const timeFields = (s) => `<div class="two"><div><label for="fs">Start</label><input id="fs" name="start" type="time" value="${field(s.start)}"></div><div><label for="fe">Finish</label><input id="fe" name="end" type="time" value="${field(s.end)}"></div></div>
    <label for="fb">Unpaid break, in minutes</label><input id="fb" name="brk" inputmode="numeric" autocomplete="off" value="${s.brk || 0}">`;
  function readTimes(f) {
    const s = { start: mins(f.elements.start.value), end: mins(f.elements.end.value), brk: /^\d{0,3}$/.test(f.elements.brk.value.trim()) ? +f.elements.brk.value : null };
    if (s.start === null || s.end === null) return { why: "Enter a start and finish time." };
    if (s.start === s.end) return { why: "Start and finish are the same time." };
    if (s.brk === null) return { why: "Enter the break as a number of minutes." };
    if (s.brk >= C.span(s)) return { why: "The break is as long as the shift." };
    if (C.span(s) > 960) return { why: "That's over 16 hours. Check the start and finish times." };
    return s;
  }

  function putShift(e, vals) {
    const row = { id: e.id || id(), usualId: e.usualId || null, usualDate: e.usualId ? e.usualDate : null, date: e.date, start: e.start, end: e.end, brk: e.brk || 0, note: e.note || "", ...vals };
    const i = data.shifts.findIndex((s) => s.id === row.id);
    if (i < 0) data.shifts.push(row); else data.shifts[i] = row;
  }
  function editShift(e) {
    const isNew = !e, p = C.periodFor(data.periodStart, at), t = today();
    const s = e || { date: t >= p.start && t <= p.end ? t : p.start, start: 840, end: 1080, brk: 0, note: "" };
    openSheet(`<h1>${isNew ? "Add a shift" : full(s.date)}</h1><label for="fd">Date</label><input id="fd" name="date" type="date" value="${s.date}">${timeFields(s)}
      <label for="fn">Note</label><input id="fn" name="note" maxlength="200" autocomplete="off" placeholder="Such as who you swapped with" value="${esc(s.note)}">`,
    (f) => {
      const v = readTimes(f); if (v.why) return v.why;
      const date = f.elements.date.value;
      if (!C.isDate(date)) return "Enter the date.";
      if (date < data.periodStart) return `Shifts are tracked from ${day(data.periodStart, true)}. You can change that in Settings.`;
      if (date > C.addDays(t, 366)) return "That date is too far ahead.";
      if (data.shifts.some((x) => x.id !== s.id && x.status !== "not_worked" && x.date === date && C.overlaps(x, v))) return "This overlaps another shift that day.";
      const status = C.ended({ ...v, date }, now()) ? "worked" : "planned";
      at = date;
      change(isNew ? "Shift added" : "Shift saved", () => putShift(s, { ...v, date, note: f.elements.note.value.trim(), status }));
    }, {
      save: isNew ? "Add shift" : s.state === "confirm" || s.state === "not_worked" ? "Save as worked" : "Save",
      buttons: isNew ? "" : `${s.extra ? "" : s.state === "not_worked" ? "" : '<button type="button" class="btn wide" id="miss">Didn\'t work this shift</button>'}${s.saved ? `<button type="button" class="btn danger wide" id="del">${s.extra ? "Delete shift" : "Reset to usual shift"}</button>` : ""}`,
      on: {
        "#miss": () => change("Marked as not worked", () => putShift(s, { status: "not_worked" })),
        "#del": () => change(s.extra ? "Shift deleted" : "Reset to usual", () => { data.shifts = data.shifts.filter((x) => x.id !== s.id); }),
      },
    });
  }
  function editUsual(i) {
    const list = data ? live() : draft.usual, u = i === undefined ? null : list[i];
    const plain = (x) => ({ weekday: x.weekday, start: x.start, end: x.end, brk: x.brk });
    let wd = u ? u.weekday : 1;
    const put = (next, text) => {
      if (!data) { draft.usual = next.sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7)); render(); return; }
      change(text, () => { data.usual = C.reviseUsual(data.usual, next.map(plain), today(), id); });
    };
    openSheet(`<h1>${u ? "Usual shift" : "Add a usual shift"}</h1><div class="label" id="dl">Day</div><div class="days" role="group" aria-labelledby="dl">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" data-d="${d}" aria-pressed="${d === wd}" aria-label="${LONG[d]}">${DAYS[d]}</button>`).join("")}</div>${timeFields(u || { start: 840, end: 1080, brk: 0 })}`,
      (f) => {
        const v = readTimes(f); if (v.why) return v.why;
        const rest = list.filter((x) => x !== u);
        if (rest.some((x) => x.weekday === wd && C.overlaps(x, v))) return "This overlaps another usual shift.";
        put([...rest, { weekday: wd, ...v }], "Usual shifts updated");
      }, { buttons: u ? '<button type="button" class="btn danger wide" id="del">Remove usual shift</button>' : "", on: { "#del": () => put(list.filter((x) => x !== u), "Usual shift removed") } });
    sheet.querySelectorAll("[data-d]").forEach((b) => { b.onclick = () => { wd = +b.dataset.d; sheet.querySelectorAll("[data-d]").forEach((x) => x.setAttribute("aria-pressed", x === b)); }; });
  }
  function editRate(from) {
    const r = data.rates.find((x) => x.from === from), first = !data.rates.length;
    openSheet(`<h1>${r ? "Hourly rate" : first ? "Your hourly rate" : "Add a pay rise"}</h1><label for="rp">Pounds an hour, before tax</label><input id="rp" name="pay" inputmode="decimal" autocomplete="off" value="${r ? (r.pence / 100).toFixed(2) : ""}">
      <label for="rf">Paid from</label><input id="rf" name="from" type="date" value="${r ? r.from : first ? data.periodStart : today()}">`, (f) => {
      const pence = C.parsePounds(f.elements.pay.value), d = f.elements.from.value;
      if (!pence) return "Enter the hourly rate, such as 12.60.";
      if (!C.isDate(d)) return "Enter the date this rate started.";
      if (data.rates.some((x) => x !== r && x.from === d)) return "You already have a rate from that date.";
      change("Hourly rate saved", () => { data.rates = [...data.rates.filter((x) => x.from !== from), { from: d, pence }]; });
    }, { buttons: r ? '<button type="button" class="btn danger wide" id="del">Remove this rate</button>' : "", on: { "#del": () => change("Rate removed", () => { data.rates = data.rates.filter((x) => x.from !== from); }) } });
  }
  const startProblem = (d) => (!C.isDate(d) ? "Enter the first day of a pay period." : d > C.addDays(today(), 28) ? "That date is more than 4 weeks away." : d < C.addDays(today(), -731) ? "That's more than 2 years ago. Pick a later pay period." : "");
  function editStart() {
    openSheet(`<h1>First pay period</h1><p class="soft" style="margin-top:.375rem">The first day of the earliest pay period you want to track. Not payday.</p><label for="ps">Started on</label><input id="ps" name="start" type="date" value="${data.periodStart}">`, (f) => {
      const d = f.elements.start.value, why = startProblem(d); if (why) return why;
      if (data.shifts.some((s) => s.date < d) || data.payslips.some((p) => p.start < d && C.addDays(p.start, 27) < d)) return "You have shifts or payslips before that date. Pick an earlier one.";
      change("Pay periods updated", () => {
        const old = data.periodStart;
        data.usual.forEach((u) => { if (u.from === old) u.from = d; });
        if (data.payday !== undefined) { // keep payday on the same date
          const move = ((C.toDays(old) - C.toDays(d) + 14) % 28 + 28) % 28 - 14;
          data.payday = Math.min(55, Math.max(0, data.payday + move));
        }
        data.periodStart = d; at = today();
      });
    });
  }
  function editPayday() {
    const p = C.periodFor(data.periodStart, today());
    openSheet(`<h1>Payday</h1><p class="soft" style="margin-top:.375rem">The day you're paid for ${day(p.start)} – ${day(p.end, true)}. It then repeats every 4 weeks.</p><label for="pd">Payday</label><input id="pd" name="payday" type="date" value="${data.payday === undefined ? "" : C.paydayOf(data, p.start)}">`, (f) => {
      const d = f.elements.payday.value; if (!C.isDate(d)) return "Enter the date you're paid.";
      const n = C.toDays(d) - C.toDays(p.start);
      if (n < 0 || n > 55) return `Enter a date from ${day(p.start)} to ${day(C.addDays(p.start, 55))}.`;
      change("Payday saved", () => { data.payday = n; });
    });
  }

  // ---------- reminders ----------
  // The code tells the reminder sender where this phone is and when usual shifts finish. Nothing else.
  const PUSH_KEY = "BKDKJqqxBipMGSlYvvE3hl8T14th-cIkX8p7kOuxJxVWfLGmCNpOFuwtvwrXi-WVmaxB7riidio50-F3AYQyyZw", RKEY = "shift-log-reminders";
  const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  let reminder = null, lastNudge = "";
  try { reminder = JSON.parse(localStorage.getItem(RKEY)); } catch { /* none */ }
  const finishes = () => [...new Set(live().map((u) => { const e = u.start + C.span(u); return JSON.stringify([(u.weekday + (e >= 1440 ? 1 : 0)) % 7, e % 1440]); }))].sort().map((x) => JSON.parse(x));
  const setReminder = (v) => { reminder = v; try { if (v) localStorage.setItem(RKEY, JSON.stringify(v)); else localStorage.removeItem(RKEY); } catch { /* storage blocked */ } };
  const stale = () => !!reminder && JSON.stringify(reminder.t) !== JSON.stringify(finishes());
  const codeText = () => "Shift Log reminder code: SL1." + btoa(JSON.stringify(reminder)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  async function checkReminder() {
    lastNudge = (await C.recall("nudge")) || "";
    if (reminder && canPush()) {
      const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
      if (!sub || sub.endpoint !== reminder.e || Notification.permission !== "granted") setReminder(null);
    }
    if (tab === "settings" && data && !sheet.open) render();
  }
  async function remindOn() {
    if (!live().length) { toast("Add a usual shift first."); return; }
    try {
      if ((await Notification.requestPermission()) !== "granted") { toast("Notifications are blocked. Allow them for Shift Log in your phone's settings."); return; }
      const reg = await navigator.serviceWorker.ready, old = await reg.pushManager.getSubscription();
      if (old) await old.unsubscribe();
      const raw = Uint8Array.from(atob(PUSH_KEY.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
      setReminder({ e: sub.endpoint, t: finishes() }); render(); toast("Now send the code");
    } catch { toast("Couldn't turn on reminders. Check your signal and try again."); }
  }
  async function remindOff() {
    try { const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch { /* already gone */ }
    setReminder(null); render(); toast("Reminders turned off");
  }
  async function remindSend() {
    if (stale()) { setReminder({ e: reminder.e, t: finishes() }); render(); }
    send(null, codeText(), "Shift Log reminders");
  }
  function reminderSection() {
    const intro = '<h2>Reminders</h2><p class="soft small" style="margin-bottom:.75rem">Get a notification after each usual shift, asking you to confirm it.</p>';
    if (iOS && !standalone()) return intro + '<p class="empty soft">Open Shift Log from its Home Screen icon to turn these on.</p>';
    if (!canPush()) return intro + '<p class="empty soft">This phone or browser can\'t get reminders. On an iPhone you need iOS 16.4 or later.</p>';
    if (!reminder) return intro + '<button class="btn main wide" data-do="remindon">Turn on reminders</button>';
    return intro + `${stale() ? '<p class="warn" style="margin:0 0 .75rem">Your usual shifts have changed. Send a new code so reminders come at the right time.</p>' : ""}
      <p style="margin-bottom:.75rem">${lastNudge ? `Last reminder: <strong>${esc(lastNudge)}</strong>` : "Send this code to whoever set up the app for you. Reminders start once they've added it."}</p>
      <div class="acts" style="margin:0"><button class="btn ${lastNudge && !stale() ? "" : "main"}" data-do="remindsend">${stale() ? "Send new code" : "Send code"}</button><button class="btn" data-do="remindoff">Turn off</button></div>`;
  }

  // ---------- sharing and backup ----------
  async function send(name, text, title) {
    const f = name && new File([text], name, { type: "application/json" });
    const payload = f ? { files: [f] } : { title, text };
    if (navigator.share && (!f || (navigator.canShare && navigator.canShare(payload)))) {
      try { await navigator.share(payload); return true; } catch (e) { if (e.name === "AbortError") return false; }
    }
    if (f) {
      const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
    }
    try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into a message."); } catch { toast("Couldn't share from this browser."); }
    return false;
  }
  async function backup() {
    const day0 = today();
    if (await send(`shift-log-backup-${day0}.json`, JSON.stringify({ ...data, lastBackup: day0 }, null, 1))) { data.lastBackup = day0; save(); render(); toast("Backup saved"); }
  }
  function shareCheck() {
    const { period, list, d: t, slip } = view(), c = C.compare(t, slip);
    const rows = list.filter((e) => e.state === "worked").map((e) => `${DAYS[C.weekday(e.date)]} ${day(e.date)}: ${times(e)}${e.brk ? ` (${e.brk}m break)` : ""} = ${hrs(C.paid(e))}${e.later ? ` (${hrs(e.over)} on a later payslip)` : ""}`);
    for (const e of t.brought.list) rows.push(`From before: ${DAYS[C.weekday(e.date)]} ${day(e.date)}, ${hrs(e.over)} extra`);
    const diff = c.hours === "match" ? "Hours match" : `Payslip is ${hrs(Math.abs(c.minutes))} ${c.hours === "short" ? "short" : "over"}`;
    const pay = c.pence === null ? "" : `\nPay expected ${money(t.pence)}, payslip ${money(slip.pence)}`;
    send(null, `Pay period ${day(period.start)} to ${day(period.end, true)}\n\n${rows.join("\n")}\n\nExpected ${hrs(t.minutes)}, payslip ${hrs(slip.minutes)}\n${diff}${pay}`, "Payslip check");
  }
  file.onchange = async () => {
    const f = file.files[0]; file.value = ""; if (!f) return;
    const next = f.size < 5e6 ? C.readBackup(await f.text()) : null;
    if (!next) { toast("That isn't a Shift Log backup."); return; }
    const use = () => { damaged = false; at = today(); if (data) change("Backup restored", () => { data = next; }); else { data = next; if (save()) toast("Backup restored"); else data = null; render(); } };
    if (!data) { use(); return; }
    openSheet(`<h1>Replace what's on this phone?</h1><p class="soft" style="margin-top:.5rem">This phone has ${plural(data.shifts.length, "recorded shift")}. The backup has ${next.shifts.length}.</p>`, use, { save: "Replace with backup" });
  };

  // ---------- taps ----------
  const DO = {
    prev() { at = C.addDays(C.periodFor(data.periodStart, at).start, -28); render(); },
    next() { at = C.addDays(C.periodFor(data.periodStart, at).start, 28); render(); },
    goto(b) { at = b.dataset.start; render(); scrollTo(0, 0); },
    toshifts() { tab = "shifts"; render(); scrollTo(0, 0); },
    add() { editShift(null); },
    edit(b) { const e = view().list.find((x) => x.key === b.dataset.key); if (e) editShift(e); },
    worked(b) { const e = view().list.find((x) => x.key === b.dataset.key); if (e) change("Recorded", () => putShift(e, { status: "worked" })); },
    usual(b) { if (!data) keepDraft(); editUsual(b.dataset.i === undefined ? undefined : +b.dataset.i); },
    rate(b) { editRate(b.dataset.from); }, start: editStart, payday: editPayday, backup, share: shareCheck,
    remindon: remindOn, remindoff: remindOff, remindsend: remindSend,
    restore() { file.click(); },
    clearslip() { const p = view().period; change("Payslip figures removed", () => { data.payslips = data.payslips.filter((x) => !(x.start >= p.start && x.start <= p.end)); }); },
    skip() { skipInstall = true; render(); scrollTo(0, 0); },
    async install() { const p = installPrompt; installPrompt = null; await p.prompt(); render(); },
  };
  const keepDraft = () => { const f = $("[data-form=setup]"); if (f) { draft.start = f.elements.start.value; draft.rate = f.elements.rate.value; } };
  app.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (b && !b.disabled) DO[b.dataset.do](b); });
  tabs.addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; render(); scrollTo(0, 0); } });
  app.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, fail = (t) => { $(".err", f).textContent = t; };
    if (f.dataset.form === "setup") {
      keepDraft();
      const why = startProblem(draft.start); if (why) return fail(why);
      const pence = draft.rate.trim() ? C.parsePounds(draft.rate) : 0;
      if (pence === null || (draft.rate.trim() && !pence)) return fail("Enter the hourly rate, such as 12.60, or leave it blank.");
      data = { app: "shift-log", v: 1, periodStart: draft.start, rates: pence ? [{ from: draft.start, pence }] : [], shifts: [], payslips: [], lastBackup: null,
        usual: draft.usual.map((u) => ({ id: id(), ...u, from: draft.start, to: null })) };
      if (!save()) { data = null; return; }
      damaged = false; at = today(); tab = "shifts"; render(); scrollTo(0, 0);
    } else {
      const minutes = C.parseHours(f.elements.hours.value), raw = f.elements.pay.value.trim(), pence = raw ? C.parsePounds(raw) : null;
      if (minutes === null) return fail("Enter the hours from your payslip, such as 45.5.");
      if (raw && pence === null) return fail("Enter the pay in pounds, such as 573.30, or leave it blank.");
      const p = view().period;
      change("Payslip checked", () => { data.payslips = [...data.payslips.filter((x) => !(x.start >= p.start && x.start <= p.end)), { start: p.start, minutes, pence }]; });
      scrollTo(0, 0);
    }
  });

  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; if (!data && !skipInstall) render(); });
  // Coming back to the app later: refresh, so shifts that have finished are ready to confirm. Never while something is being typed.
  let seen = today(), left = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) left = Date.now(); else if (left && Date.now() - left > 300000 && !sheet.open) greet();
    if (document.hidden || !data || sheet.open || /INPUT/.test((document.activeElement || {}).tagName || "")) return;
    if (seen !== today()) { if (at === seen) at = today(); seen = today(); }
    render();
  });
  addEventListener("storage", (e) => { if (e.key === KEY) { load(); render(); } });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
    navigator.serviceWorker.addEventListener("message", (e) => { // a reminder was tapped
      if (!data || sheet.open || !e.data || !C.isDate(e.data.confirm)) return;
      tab = "shifts"; at = e.data.confirm; render(); scrollTo(0, 0);
    });
  }
  const from = new URLSearchParams(location.search).get("confirm");
  if (C.isDate(from)) { at = from; history.replaceState(null, "", "./"); }
  render();
  greet();
  checkReminder().catch(() => {});
})();
