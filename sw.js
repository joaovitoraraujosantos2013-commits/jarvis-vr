/* J.A.R.V.I.S. VR — guarda o app no óculos: depois da 1ª visita ele abre mesmo sem internet (o pensamento do Gemini é que precisa dela).
   Arquivos do app: tenta a versão nova primeiro (3 s) e, sem rede, usa a guardada. Nada de /api nem do Gemini fica guardado. */
const CACHE = "jarvis-vr-v5";
const ARQS = ["./", "./index.html", "./vr.js", "./three.module.min.js", "./STLLoader.js", "./manifest.webmanifest", "./icone-192.png", "./icone-512.png", "./modelos/foguete-exemplo.stl"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("jarvis-vr-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/api/") || u.pathname.includes("/solo-modelo/")) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await Promise.race([fetch(e.request), new Promise((_, rej) => setTimeout(() => rej(new Error("lento")), 3000))]);
      if (r && r.ok) c.put(e.request, r.clone());
      return r;
    } catch (err) {
      return (await c.match(e.request, { ignoreSearch: true })) || (await c.match("./index.html")) || Response.error();
    }
  })());
});
