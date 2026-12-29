// Keeps the app working with no signal. Change VERSION whenever any file changes.
importScripts("calc.js");
const VERSION = "shift-log-6";
const FILES = ["./", "style.css", "calc.js", "app.js", "font.woff2", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("shift-log-") && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});

// A reminder has arrived. It is empty: what to say is worked out here, from what's saved on the phone.
self.addEventListener("push", (e) => e.waitUntil((async () => {
  const C = self.Calc, d = new Date(), p = (n) => String(n).padStart(2, "0");
  const now = { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, min: d.getHours() * 60 + d.getMinutes() };
  const raw = await C.recall("data"), data = raw ? C.readBackup(raw) : null;
  const when = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  let title = "Did you work your shift?", body = "Tap to confirm it.", date = now.date;
  if (data) {
    const list = C.waiting(data, now), last = list[list.length - 1];
    if (last) {
      date = last.date; body = `${when(last.date)}, ${C.clock(last.start)} – ${C.clock(last.end)}. Tap to confirm.`;
      if (list.length > 1) title = `${list.length} shifts to confirm`, body = `Latest: ${body}`;
    } else { title = "You're up to date"; body = "No shifts to confirm."; }
  }
  await C.store("nudge", `${when(now.date)}, ${C.clock(now.min)}`);
  await self.registration.showNotification(title, { body, icon: "icons/icon-192.png", tag: "confirm", renotify: true, data: date });
})()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: "window" })).find((c) => c.url.startsWith(self.registration.scope));
    if (open) { await open.focus(); open.postMessage({ confirm: e.notification.data }); }
    else await self.clients.openWindow("./?confirm=" + e.notification.data);
  })());
});
