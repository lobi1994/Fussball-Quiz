/* Offline-Cache: App-Dateien und Ranglisten. Version erhöhen, wenn sich Dateien ändern. */
const VERSION = "rangquiz-v27";
const SHELL = ["./", "index.html", "style.css", "game.js", "app.js", "tenable.js", "tenable-ui.js", "manifest.webmanifest", "icon.svg",
               "data/index.json", "data/names.json", "data/tenable.json"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Netz zuerst (immer die aktuelle Fassung), Treffer werden mitgecacht; ohne Netz kommt die Datei aus dem Cache.
self.addEventListener("fetch", e => {
  // fremde Adressen (Firebase) gar nicht anfassen: sonst kann der Offline-Cache die Datenbankverbindung stören
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // cache: "no-cache" = beim Server nachfragen (günstig per ETag), nicht den 10-Minuten-Zwischenspeicher von GitHub Pages nutzen
  e.respondWith(fetch(e.request.url, { cache: "no-cache" }).then(res => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
    }
    return res;
  }).catch(() => caches.match(e.request)));
});
