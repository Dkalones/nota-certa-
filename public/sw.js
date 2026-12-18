// Service worker: o app abre e lê notas sem internet depois da primeira visita.
const VERSAO = "nota-certa-v1";

// Na instalação guarda a página e os arquivos que ela usa (JS/CSS com hash), para abrir offline logo na 2ª vez.
self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(VERSAO);
      const html = await (await fetch("/", { cache: "reload" })).text();
      const arquivos = [...html.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)].map((m) => m[1]);
      await cache.addAll([...new Set(["/", "/manifest.webmanifest", "/icon-192.png", ...arquivos])]);
      await self.skipWaiting();
    })().catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((chaves) => Promise.all(chaves.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return; // fontes, BrasilAPI etc. passam direto

  // páginas: rede primeiro, cai no cache quando offline
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((r) => {
          if (r.ok) e.waitUntil(caches.open(VERSAO).then((c) => c.put("/", r.clone())));
          return r;
        })
        .catch(() => caches.match("/", { ignoreVary: true })),
    );
    return;
  }

  // arquivos do app e do OCR: cache primeiro (nomes com hash nunca mudam)
  e.respondWith(
    caches.match(req, { ignoreVary: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((r) => {
        if (r.ok) e.waitUntil(caches.open(VERSAO).then((c) => c.put(req, r.clone())));
        return r;
      });
    }),
  );
});
