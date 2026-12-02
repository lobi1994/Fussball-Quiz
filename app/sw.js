/* Offline-Cache: App-Dateien und Ranglisten. Version erhöhen, wenn sich Dateien ändern. */
const VERSION = "rangquiz-v10";
const SHELL = ["./", "index.html", "style.css", "game.js", "app.js", "manifest.webmanifest", "icon.svg",
               "data/index.json", "data/names.json"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Netz zuerst (immer die aktuelle Fassung), Treffer werden mitgecacht; ohne Netz kommt die Datei aus dem Cache.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok && new URL(e.request.url).origin === location.origin) {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
    }
    return res;
  }).catch(() => caches.match(e.request)));
});
