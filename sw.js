/* J.A.R.V.I.S. VR — guarda o app no óculos: depois da 1ª visita ele abre mesmo sem internet (o pensamento do Gemini é que precisa dela).
   Arquivos do app: tenta a versão nova primeiro (3 s) e, sem rede, usa a guardada. Nada de /api nem do Gemini fica guardado. */
const CACHE = "jarvis-vr-v7";
// IA do óculos mais rápida: o GitHub Pages não deixa mandar os cabeçalhos de "isolamento", então o próprio app os coloca
// (assim a IA usa todos os núcleos do processador do óculos). No Jarvis do PC (endereço com IP) não precisa.
const ISOLAR = !/^(\d+\.){3}\d+$|^localhost$/.test(self.location.hostname);
function isolar(r) {
  if (!ISOLAR || !r || r.status === 0 || r.type === "opaque") return r;
  const h = new Headers(r.headers);
  h.set("Cross-Origin-Opener-Policy", "same-origin"); h.set("Cross-Origin-Embedder-Policy", "credentialless");
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}
const ARQS = ["./", "./index.html", "./vr.js", "./three.module.min.js", "./STLLoader.js", "./manifest.webmanifest", "./icone-192.png", "./icone-512.png", "./modelos/foguete-exemplo.stl"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("jarvis-vr-") && k !== CACHE && !k.endsWith("-ia")).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method === "GET" && u.hostname === "cdn.jsdelivr.net" && u.pathname.includes("/@wllama/")) {   // arquivos da IA do óculos: guarda para usar offline
    e.respondWith(caches.open(CACHE + "-ia").then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/api/") || u.pathname.includes("/solo-modelo/")) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      // "no-cache": sempre pergunta ao site se tem versão nova (o GitHub Pages deixa o navegador guardar por 10 min)
      const pedido = e.request.mode === "navigate" ? fetch(e.request.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(e.request, { cache: "no-cache" });
      const r = await Promise.race([pedido, new Promise((_, rej) => setTimeout(() => rej(new Error("lento")), 4000))]);
      if (r && r.ok && !u.pathname.endsWith(".wasm")) c.put(e.request, r.clone());
      return isolar(r);
    } catch (err) {
      return isolar((await c.match(e.request, { ignoreSearch: true })) || (await c.match("./index.html"))) || Response.error();
    }
  })());
});
