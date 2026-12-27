// Guarda a aplicação no aparelho para funcionar sem internet. Os dados ficam no IndexedDB, não aqui.
const C = "simples-my5u7sbq";
const F = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon.svg", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./icons/apple-touch-icon.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(F.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("simples-") && x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const q = e.request;
  if (q.method !== "GET" || !q.url.startsWith(self.location.origin)) return;
  if (q.mode === "navigate") {
    e.respondWith(fetch(q, { cache: "no-store" }).then((res) => { const cp = res.clone(); caches.open(C).then((c) => c.put("./index.html", cp)); return res; }).catch(() => caches.match("./index.html", { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(q, { ignoreSearch: true }).then((r) => r || fetch(q).then((res) => { const cp = res.clone(); caches.open(C).then((c) => c.put(q, cp)); return res; })));
});

self.addEventListener("activate", (e) => { e.waitUntil(self.clients.claim().then(() => self.clients.matchAll({ type: "window" })).then((j) => { j.forEach((c) => c.navigate(c.url).catch(() => {})); })); });
