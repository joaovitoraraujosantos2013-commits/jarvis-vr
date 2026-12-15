/* J.A.R.V.I.S. em realidade virtual — navegador do Meta Quest (WebXR); também funciona numa tela comum.
   DENTRO do VR o óculos assume o Jarvis: o PC fica em silêncio e tudo chega aqui (voz, pensamento, etapas, cartões).
   ESCRITÓRIO: conversa, sistema, clima & maré e o DOCK com todas as páginas (Projetos, Memória, Atividade, Habilidades,
   Arquivos, Janelas do PC, Config). Toda janela pode ser agarrada pela barra de cima e levada para onde quiser.
   OFICINA: a mesa holográfica no estilo da oficina do Homem de Ferro — o modelo 3D gigante (dá para explodir as peças),
   anéis de status do PC e hologramas dos seus arquivos/projetos/janelas flutuando: agarre, estique com as duas mãos para
   abrir, ou jogue longe para descartar.
   OFICINA 3 (a cena): a sala "liga" com animação, painéis e globo flutuando, a voz do Jarvis sai do reator (som 3D), sons de
   interface, abrir as duas mãos perto do modelo = explodir (juntar = montar), tapa de lado = girar, pegar uma peça e puxar,
   jogar longe (cartão, janela ou o modelo) = se desfaz em luz, TELA DO PC ao vivo na parede da esquerda: pince uma janela e
   puxe para o ar. Janelas do PC com teclado holográfico, clique direito, arrastar, copiar/colar. Música do PC (Spotify, YouTube).
   Falar: segure o gatilho (ou faça pinça) apontando para o nada e solte quando terminar. */
import * as THREE from "three";
import { STLLoader } from "./STLLoader.js";

const $ = s => document.querySelector(s);
const AC = new THREE.Color(0x5cd6ff), OURO = new THREE.Color(0xffc861), ROSA = new THREE.Color(0xff8fa6);
const FONTE = 'Inter, Roboto, "Segoe UI", system-ui, sans-serif';
const PX_M = 1100;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ============================================================ conexão com o PC */
let PIN = localStorage.getItem("jarvis_vr_pin") || "";
async function api(caminho, corpo, bruto) {
  if (SOLO) return soloApi(caminho, corpo, bruto);              // sem o PC: o próprio óculos responde
  const op = { headers: { "X-Pin": PIN, "X-Imerso": renderer.xr.isPresenting ? "1" : "0" } };
  if (corpo !== undefined) { op.method = "POST"; op.headers["Content-Type"] = "application/json"; op.body = JSON.stringify(corpo); }
  const r = await fetch(caminho, op);
  if (r.status === 401) throw new Error("PIN incorreto");
  if (r.status === 429) throw new Error("Muitas tentativas. Espere 5 minutos.");
  if (r.status === 403) { let m = "Sem permissão"; try { m = (await r.json()).erro || m; } catch (e) {} throw new Error(m); }
  if (!r.ok) throw new Error("O Jarvis do PC não respondeu (" + r.status + ")");
  return bruto ? r : r.json();
}
const q = encodeURIComponent;

/* ============================================================ MODO INDEPENDENTE (sem o PC)
   Aberto pelo site (GitHub Pages) e com o PC desligado: o próprio óculos conversa com o Gemini pela internet.
   Você fala (o áudio vai para o Gemini, que entende) e ele responde em TEXTO no holograma. Memória, conversa,
   clima (Open-Meteo, sem chave) e modelos 3D ficam guardados no próprio óculos. A sua chave do Gemini é digitada
   por você e fica só neste óculos (nunca no site). Com o PC ligado, use o endereço do PC: volta tudo, com voz. */
let SOLO = false;
const LS = {
  get: (k, p = "") => { try { return localStorage.getItem("jarvis_solo_" + k) ?? p; } catch (e) { return p; } },
  set: (k, v) => { try { localStorage.setItem("jarvis_solo_" + k, v); } catch (e) {} },
  json: (k, p) => { try { return JSON.parse(localStorage.getItem("jarvis_solo_" + k)) ?? p; } catch (e) { return p; } },
  setJson: (k, v) => { try { localStorage.setItem("jarvis_solo_" + k, JSON.stringify(v)); } catch (e) {} },
};
const SOLO_MODELOS_IA = ["gemini-flash-latest", "gemini-flash-lite-latest", "gemini-2.5-flash", "gemini-2.5-flash-lite"];
let soloHist = LS.json("hist", []);
function soloSalvarHist() { soloHist = soloHist.slice(-40); LS.setJson("hist", soloHist); }
async function gemini(partes, sistema, opcoes = {}) {
  const chave = LS.get("chave");
  if (!chave) throw new Error("Falta a sua chave do Gemini (Ajustes da tela inicial).");
  if (!navigator.onLine) throw new Error("Sem internet: sem o PC, o Jarvis precisa de internet para pensar.");
  const bloqueados = LS.json("bloq", {});
  let ultimoErro = "";
  for (const modelo of SOLO_MODELOS_IA) {
    if (bloqueados[modelo] && Date.now() - bloqueados[modelo] < 15 * 60 * 1000) continue;
    try {
      const corpo = { contents: partes, generationConfig: { temperature: 0.6, maxOutputTokens: opcoes.max || 600, ...(opcoes.json ? { responseMimeType: "application/json" } : {}) } };
      if (sistema) corpo.systemInstruction = { parts: [{ text: sistema }] };
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), opcoes.tempo || 25000);
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": chave }, body: JSON.stringify(corpo), signal: ctl.signal });
      clearTimeout(tm);
      if (r.status === 400 || r.status === 403) { const d = await r.json().catch(() => ({})); throw Object.assign(new Error(((d.error || {}).message || "").includes("API key") ? "A chave do Gemini não foi aceita. Confira em Ajustes." : "O Gemini recusou o pedido."), { fatal: true }); }
      if (r.status === 429 || r.status === 404 || r.status >= 500) { if (r.status !== 500) { bloqueados[modelo] = Date.now(); LS.setJson("bloq", bloqueados); } ultimoErro = r.status === 429 ? "a cota grátis do Gemini acabou por agora" : "o Gemini não respondeu"; continue; }
      const d = await r.json();
      return ((((d.candidates || [])[0] || {}).content || {}).parts || []).filter(p => !p.thought).map(p => p.text || "").join("").trim();
    } catch (e) { if (e.fatal) throw e; ultimoErro = e.name === "AbortError" ? "o Gemini demorou demais" : (e.message || "falha de rede"); }
  }
  throw new Error("Não consegui pensar agora: " + (ultimoErro || "erro desconhecido") + ".");
}
// ---------------------------------------------------------------- IA DENTRO DO ÓCULOS (sem chave; depois de baixar, sem internet)
// llama.cpp em WebAssembly (wllama), o mesmo do app do celular. O modelo é baixado UMA vez e fica guardado no óculos.
const IA_LOCAL_MODELOS = {
  rapido:  { nome: "Gemma 3 1B (rápido)", mb: 722, url: "https://huggingface.co/unsloth/gemma-3-1b-it-GGUF/resolve/main/gemma-3-1b-it-Q4_0.gguf" },
  esperto: { nome: "Qwen3 1.7B (mais esperto)", mb: 1057, url: "https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_0.gguf", semPensar: true },
};
const IAL = { w: null, chave: "", carregando: null };
function iaLocalPronta() { return LS.get("local_pronto") === "1"; }
function usarIaLocal() { const c = LS.get("cerebro", "auto"); return c === "local" || (c === "auto" && !LS.get("chave") && iaLocalPronta()); }
async function iaLocalCarregar(aoProgresso) {
  const chave = LS.get("local_modelo", "rapido");
  if (IAL.w && IAL.chave === chave) return IAL.w;
  if (IAL.carregando) return IAL.carregando;
  IAL.carregando = (async () => {
    // os arquivos da IA (wllama 4.0.0): da pasta esm/ se ela existir; se não (site no GitHub sem ela), do jsDelivr (o app guarda para usar offline)
    let base = "./esm/", baseC = "./esm/compat/";
    try { const r = await fetch("./esm/index.js", { method: "HEAD" }); if (!r.ok) throw 0; } catch (e) { base = "https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/"; baseC = "https://cdn.jsdelivr.net/npm/@wllama/wllama-compat@4.0.0/"; }
    const { Wllama } = await import(base + (base.startsWith("http") ? "index.min.js" : "index.js"));
    if (IAL.w) { try { await IAL.w.exit(); } catch (e) {} IAL.w = null; }
    const w = new Wllama({ default: base + "wasm/wllama.wasm" }, { suppressNativeLog: true, allowOffline: true, parallelDownloads: 1 });
    let relaxed = false; try { relaxed = WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,15,1,13,0,65,0,253,15,65,0,253,15,253,128,2,11])); } catch (e) {}
    if (!relaxed) w.setCompat({ wasm: baseC + "wasm/wllama.wasm" });
    const m = IA_LOCAL_MODELOS[chave] || IA_LOCAL_MODELOS.rapido;
    await w.loadModelFromUrl(m.url, { n_ctx: 2048, useCache: true, connections: 4,
      progressCallback: ({ loaded, total }) => { if (aoProgresso) aoProgresso(total ? loaded / total : 0, loaded, total); } });
    IAL.w = w; IAL.chave = chave; LS.set("local_pronto", "1");
    return w;
  })();
  try { return await IAL.carregando; } finally { IAL.carregando = null; }
}
// responde com a IA do óculos, mostrando o texto enquanto ela escreve
async function iaLocalResponder(sistema, hist, aoParcial) {
  const m = IA_LOCAL_MODELOS[LS.get("local_modelo", "rapido")] || {};
  const corpo = [];                                       // a Gemma exige alternar usuário/assistente
  for (const h of hist) {
    const role = h.papel === "user" ? "user" : "assistant";
    if (corpo.length && corpo[corpo.length - 1].role === role) corpo[corpo.length - 1].content += "\n" + h.texto;
    else corpo.push({ role, content: h.texto });
  }
  while (corpo.length && corpo[0].role !== "user") corpo.shift();
  const msgs = [{ role: "system", content: sistema + " Responda em 1 a 3 frases curtas." + (m.semPensar ? " /no_think" : "") }, ...corpo];
  const limpar = t => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
  let tudo = "";
  const gerar = w => w.createChatCompletion({ messages: msgs, max_tokens: 120, temperature: 0.6, stream: true,
    onData: c => { const t = (((c.choices || [])[0] || {}).delta || {}).content || ""; if (t) { tudo += t; if (aoParcial) aoParcial(limpar(tudo)); } } });
  const w = await iaLocalCarregar(p => { E.estado = "pensando"; avisar(`Ligando a IA do óculos ${Math.round(p * 100)}%`); });
  try { await gerar(w); }
  catch (e) {                                             // travou: reinicia e tenta só com a pergunta
    if (tudo) throw e;
    try { await IAL.w.exit(); } catch (x) {} IAL.w = null;
    const w2 = await iaLocalCarregar();
    msgs.splice(1, msgs.length - 2);
    await gerar(w2);
  }
  return limpar(tudo);
}
// a IA pequena do óculos se perde com instruções longas: prompt curto e direto (responde mais rápido também)
function soloSistemaCurto() {
  const nome = LS.get("nome", "senhor"), c = E.soloClima, fatos = LS.json("memoria", []).slice(-5);
  return `Você é o J.A.R.V.I.S., assistente de ${nome}. Responda em português do Brasil, em 1 ou 2 frases curtas, educado e com um leve humor. ` +
    `Não invente fatos nem diga que vai fazer coisas que não pode fazer (o PC está desligado). Hoje é ${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}, ${new Date().toTimeString().slice(0, 5)}.` +
    (c ? ` Clima em ${c.nome}: ${Math.round(c.temp)} graus, ${c.desc}.` : "") + (fatos.length ? ` Sobre ${nome}: ${fatos.map(f => f.texto).join("; ")}.` : "");
}
function soloSistema() {
  const nome = LS.get("nome", "senhor"), fatos = LS.json("memoria", []), c = E.soloClima;
  const agora = new Date();
  return `Você é o J.A.R.V.I.S., o assistente pessoal de ${nome} (um garoto de 13 anos), dentro do óculos de realidade virtual dele (Meta Quest),
na "oficina holográfica". Fale em português do Brasil, com o jeito elegante e bem-humorado do Jarvis, chamando-o de "${nome === "senhor" ? "senhor" : nome}" de vez em quando.
Responda CURTO (no máximo 3 frases): a resposta aparece em texto num holograma. Sem markdown, sem listas longas.
Agora: ${agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, ${agora.toTimeString().slice(0, 5)}.
${c ? `Clima em ${c.nome}: ${Math.round(c.temp)}°, ${c.desc}, mínima ${Math.round(c.min)}° e máxima ${Math.round(c.max)}°, chuva ${c.chuva}%.` : ""}
O PC dele está DESLIGADO: você não consegue mexer no computador, abrir programas, mandar WhatsApp, criar arquivos nem fazer modelos 3D novos agora.
Se pedirem isso, diga com simpatia que precisa do PC ligado (com o PC ligado, ele entra no Jarvis pelo endereço do PC).
Na oficina dá para: explodir/montar o modelo 3D, girar, trocar de modelo, abrir modelos salvos no óculos.
Conteúdo sempre adequado para a idade dele; nunca peça nem repita dados pessoais.
O que você sabe sobre ele: ${fatos.length ? fatos.map(f => f.texto).join("; ") : "(nada ainda)"}.`;
}
// comandos que o próprio óculos resolve na hora (sem IA)
function soloComandoLocal(t) {
  const n = t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/\b(explod|separa|desmonta)/.test(n)) { if (pecas.length > 1) { explodirModelo(true); return "Vista explodida, senhor."; } return "Esse modelo não dá para separar."; }
  if (/\b(monta|junta|remonta)/.test(n)) { explodirModelo(false); return "Montado de novo."; }
  if (/\b(proximo|outro) modelo\b/.test(n)) { carregarModelo(E.modeloI + 1); return "Próximo modelo."; }
  if (/\b(para de girar|parar de girar)\b/.test(n)) { E.girar = false; return "Parei de girar."; }
  if (/\b(gira|girar)\b/.test(n)) { E.girar = true; return "Girando."; }
  if (/\b(oficina|holodesk)\b/.test(n) && /\b(abre|abrir|vai|ir|liga)\b/.test(n)) { if (E.modo !== "oficina") mudarModo("oficina"); return "Bem-vindo à oficina."; }
  if (/\b(escritorio)\b/.test(n)) { if (E.modo !== "escritorio") mudarModo("escritorio"); return "Modo escritório."; }
  const lembra = n.match(/^(?:jarvis\W+)?(?:lembra|lembre|guarda|anota)(?:-se)?\s+(?:que\s+)?(.{4,})$/);
  if (lembra) { const fatos = LS.json("memoria", []); fatos.push({ id: Date.now(), texto: t.replace(/^.*?(?:lembra|lembre|guarda|anota)(?:-se)?\s+(?:que\s+)?/i, "").trim() }); LS.setJson("memoria", fatos.slice(-60)); return "Anotado, senhor. Vou lembrar disso."; }
  return null;
}
async function soloConversar(texto) {
  tratarEvento({ t: "usuario", texto });
  soloHist.push({ papel: "user", texto }); soloSalvarHist();
  E.estado = "pensando"; jConversa.sujo = true;
  let resp = soloComandoLocal(texto);
  if (!resp) {
    try {
      if (usarIaLocal()) {
        tratarEvento({ t: "resposta_inicio" }); let mostrado = "";
        resp = await iaLocalResponder(soloSistemaCurto(), soloHist.slice(-6), t => { const novo = t.slice(mostrado.length); if (novo) { mostrado = t; tratarEvento({ t: "resposta", texto: novo }); } });
        resp = resp || "Hum, não consegui pensar numa resposta.";
        soloHist.push({ papel: "model", texto: resp }); soloSalvarHist();
        if (!mostrado) tratarEvento({ t: "resposta", texto: resp });
        tratarEvento({ t: "resposta", texto: "", fim: true }); E.estado = "pronto"; jConversa.sujo = true;
        return;
      }
      const partes = soloHist.slice(-12).map(m => ({ role: m.papel === "user" ? "user" : "model", parts: [{ text: m.texto }] }));
      resp = await gemini(partes, soloSistema()) || "Hum, não consegui pensar numa resposta.";
    } catch (e) { resp = e.message; }
  }
  soloHist.push({ papel: "model", texto: resp }); soloSalvarHist();
  tratarEvento({ t: "resposta_inicio" }); tratarEvento({ t: "resposta", texto: resp }); tratarEvento({ t: "resposta", texto: "", fim: true });
  E.estado = "pronto"; jConversa.sujo = true;
}
async function soloOuvir(dataUrl) {
  if (!LS.get("chave")) return { texto: "", erro: "Sem a chave do Gemini o óculos não entende a voz: use o teclado holográfico (a IA do óculos responde)." };
  const b64 = String(dataUrl).split(",")[1] || "";
  const t = await gemini([{ role: "user", parts: [{ inline_data: { mime_type: "audio/wav", data: b64 } },
    { text: "Transcreva exatamente o que a pessoa disse, em português do Brasil. Responda só com a transcrição, sem aspas. Se não houver fala, responda vazio." }] }], null, { max: 300, tempo: 20000 });
  return { texto: t.replace(/^["“]|["”]$/g, "").trim() };
}
// clima sem chave (Open-Meteo)
const CODIGOS_TEMPO = { 0: "céu limpo", 1: "quase limpo", 2: "parcialmente nublado", 3: "nublado", 45: "neblina", 48: "neblina", 51: "garoa fraca", 53: "garoa", 55: "garoa forte",
  61: "chuva fraca", 63: "chuva", 65: "chuva forte", 80: "pancadas de chuva", 81: "pancadas de chuva", 82: "temporal", 95: "trovoada", 96: "trovoada com granizo", 99: "trovoada com granizo" };
async function soloClima() {
  try {
    let lugar = LS.json("lugar", null), cidade = LS.get("cidade");
    if (cidade && (!lugar || lugar.cidade !== cidade)) {
      const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=${q(cidade)}`)).json();
      const r = (g.results || [])[0]; if (r) { lugar = { cidade, lat: r.latitude, lon: r.longitude, nome: r.name }; LS.setJson("lugar", lugar); }
    }
    if (!lugar) return;
    const d = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lugar.lat}&longitude=${lugar.lon}&current=temperature_2m,apparent_temperature,weather_code&hourly=temperature_2m,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2`)).json();
    const agoraH = new Date().getHours(), iH = (d.hourly.time || []).findIndex(t => new Date(t).getTime() >= Date.now() - 3600e3);
    E.soloClima = { nome: lugar.nome, temp: d.current.temperature_2m, sensacao: d.current.apparent_temperature, desc: CODIGOS_TEMPO[d.current.weather_code] || "",
      min: d.daily.temperature_2m_min[0], max: d.daily.temperature_2m_max[0], chuva: d.daily.precipitation_probability_max[0],
      horas: (d.hourly.time || []).slice(Math.max(0, iH), Math.max(0, iH) + 6).map((t, k) => ({ h: new Date(t).getHours() + ":00", temp: d.hourly.temperature_2m[iH + k], chuva: d.hourly.precipitation_probability[iH + k] })) };
    LS.setJson("clima", E.soloClima);
  } catch (e) { E.soloClima = E.soloClima || LS.json("clima", null); }
  [jClima, jConversa].forEach(j => j.sujo = true);
}
// modelos 3D guardados no óculos (o de exemplo vem junto; os seus você abre na tela inicial)
async function soloListaModelos() { return ["foguete-exemplo"].concat(LS.json("modelos", [])); }
async function soloModelo(i, nome) {
  const lista = await soloListaModelos();
  const n = nome || lista[((i % lista.length) + lista.length) % lista.length];
  let buf;
  if (n === "foguete-exemplo") buf = await (await fetch("./modelos/foguete-exemplo.stl")).arrayBuffer();
  else { const c = await caches.open("jarvis-solo-modelos"); const r = await c.match("/solo-modelo/" + encodeURIComponent(n)); if (!r) throw new Error("modelo não encontrado"); buf = await r.arrayBuffer(); }
  return new Response(buf, { headers: { "X-Nome": encodeURIComponent(n + ".stl") } });
}
async function soloGuardarModelo(arq) {
  const nome = arq.name.replace(/\.stl$/i, "").slice(0, 60);
  const c = await caches.open("jarvis-solo-modelos"); await c.put("/solo-modelo/" + encodeURIComponent(nome), new Response(await arq.arrayBuffer()));
  const lista = LS.json("modelos", []).filter(x => x !== nome); lista.unshift(nome); LS.setJson("modelos", lista.slice(0, 20));
  return nome;
}
const PRECISA_PC = new Error("Isso precisa do PC ligado.");
async function soloApi(caminho, corpo, bruto) {
  const [rota, qs] = caminho.split("?"), p = new URLSearchParams(qs || "");
  switch (rota) {
    case "/api/estado": {
      const ms = await soloListaModelos();
      return { solo: true, sistema: null, clima: E.soloClima, mare: null, conversa: soloHist.slice(-8), modelos: ms, pro: false, seq: 0, assumido: false,
        tratamento: LS.get("nome", "senhor"), hora: new Date().toTimeString().slice(0, 5) };
    }
    case "/api/modelo": return soloModelo(+(p.get("i") || 0), p.get("caminho") ? decodeURIComponent(p.get("caminho")) : null);
    case "/api/falar": soloConversar(String(corpo.texto || "")); return { modo: "eventos" };
    case "/api/ouvir": return soloOuvir(corpo.audio);
    case "/api/voz": return { audio: "" };
    case "/api/memoria": return LS.json("memoria", []);
    case "/api/memoria_esquecer": LS.setJson("memoria", LS.json("memoria", []).filter(f => f.id !== corpo.id)); return { ok: true };
    case "/api/nova_conversa": soloHist = []; soloSalvarHist(); return { ok: true };
    case "/api/conversa_status": return { nao_salvas: false, projeto: null, titulo: "" };
    case "/api/projetos": case "/api/recentes": case "/api/habilidades": return [];
    case "/api/janelas": return { janelas: [], pro: false };
    case "/api/midia": return {};
    case "/api/parar": case "/api/confirmar": return { ok: true };
    default: throw PRECISA_PC;
  }
}

/* ============================================================ estado */
const E = { dados: null, estado: "pronto", ouvido: "", nivel: 0, historicoCpu: [], modeloI: 0, girar: true, conversaLocal: [], erro: "",
  aviso: "", avisoAte: 0, seq: 0, respTxt: "", pensamento: "", etapas: [], vozLigada: true, modo: "escritorio", explodir: 0, explodirAlvo: 0,
  modeloNome: "", modeloMed: "", assumido: false };

/* ============================================================ renderização */
const canvas = $("#cena");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setFoveation(0.6);
const scene = new THREE.Scene();
const FUNDO = new THREE.Color(0x03060b), FUNDO_OFICINA = new THREE.Color(0x010308);
scene.background = FUNDO;
const NEVOA = new THREE.FogExp2(0x03060b, 0.06);
scene.fog = NEVOA;
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.02, 200);
const rig = new THREE.Group(); rig.add(camera); scene.add(rig);
camera.position.set(0, 1.6, 0.45);
const palco = new THREE.Group(); scene.add(palco);
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const olhoCam = () => renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;

/* ---------- estrelas e chão */
const ambiente = new THREE.Group(); scene.add(ambiente);
const estrelas = (() => {
  const n = 1800, pos = new Float32Array(n * 3), cor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = 45 + Math.random() * 30, s = Math.sqrt(1 - u * u);
    pos.set([r * s * Math.cos(t), Math.abs(r * u) * 0.9 + 2, r * s * Math.sin(t)], i * 3);
    const k = 0.55 + Math.random() * 0.45, azul = Math.random() < 0.3;
    cor.set(azul ? [0.55 * k, 0.8 * k, k] : [k, k, k], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(cor, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.12, vertexColors: true, transparent: true, opacity: 0.9, fog: false }));
  ambiente.add(p); return p;
})();
const chaoMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, cor: { value: AC }, forca: { value: 1 } },
  vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform float t; uniform vec3 cor; uniform float forca; varying vec2 vP;
    void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
      float aneis = smoothstep(.035,0.,abs(fract(r*2.)-.5)-.47);
      float raios = smoothstep(.02,0.,abs(fract(a/6.2831*36.)-.5)-.48) * step(.6,r);
      float onda = smoothstep(.25,0.,abs(r - mod(t*.6, 9.)));
      float fade = smoothstep(8.,1.,r);
      float alfa = (aneis*.35 + raios*.18 + onda*.25) * fade * forca;
      gl_FragColor = vec4(cor*(.6+onda), alfa); }`,
});
const chao = new THREE.Mesh(new THREE.CircleGeometry(9, 96), chaoMat);
chao.rotation.x = -Math.PI / 2; chao.position.y = 0.001; ambiente.add(chao);

/* ============================================================ reator arc */
function anelTex(segs, falha, larg) {
  const c = document.createElement("canvas"); c.width = c.height = 512; const x = c.getContext("2d");
  x.translate(256, 256); x.strokeStyle = "#fff"; x.lineWidth = larg;
  for (let i = 0; i < segs; i++) { const a0 = i / segs * Math.PI * 2, a1 = a0 + (1 - falha) * Math.PI * 2 / segs; x.beginPath(); x.arc(0, 0, 240 - larg / 2, a0, a1); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function brilhoTex() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d");
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.18, "rgba(200,240,255,.9)"); g.addColorStop(.45, "rgba(92,214,255,.35)"); g.addColorStop(1, "rgba(92,214,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
}
const BRILHO = brilhoTex();
const reator = new THREE.Group(); palco.add(reator);
const REATOR_POS = { escritorio: new THREE.Vector3(0, 2.04, -1.64), oficina: new THREE.Vector3(0, 2.58, -2.15) };
reator.position.copy(REATOR_POS.escritorio);
const aneis = [];
[[0.17, 10, 0.18, 22, 0.25], [0.14, 3, 0.08, 34, -0.4], [0.115, 24, 0.35, 16, 0.7], [0.085, 6, 0.15, 30, -1.1]].forEach(([r, segs, falha, larg, vel]) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: anelTex(segs, falha, larg), color: AC, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.userData.vel = vel; reator.add(m); aneis.push(m);
});
const nucleo = new THREE.Sprite(new THREE.SpriteMaterial({ map: BRILHO, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
nucleo.scale.setScalar(0.2); reator.add(nucleo);
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: BRILHO, color: AC, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
halo.scale.setScalar(0.75); reator.add(halo);

/* ============================================================ desenho (canvas) */
function caminho(x, a, b, w, h, r) { r = Math.min(r, w / 2, h / 2); x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
function espacado(x, t, px, py, esp) { for (const ch of t) { x.fillText(ch, px, py); px += x.measureText(ch).width + esp; } return px; }
function quebrar(x, texto, larg, maxLinhas, ultimas) {
  const linhas = [];
  for (const par of String(texto ?? "").split("\n")) {
    let l = "";
    for (const w of par.split(/\s+/)) {
      const t = l ? l + " " + w : w;
      if (x.measureText(t).width > larg && l) { linhas.push(l); l = w; } else l = t;
    }
    linhas.push(l);
  }
  if (maxLinhas && linhas.length > maxLinhas) {
    if (ultimas) return linhas.slice(-maxLinhas);
    const r = linhas.slice(0, maxLinhas); r[maxLinhas - 1] = r[maxLinhas - 1].replace(/.{0,2}$/, "…"); return r;
  }
  return linhas;
}
function cortar(x, t, larg) { t = String(t ?? ""); if (x.measureText(t).width <= larg) return t; while (t.length > 1 && x.measureText(t + "…").width > larg) t = t.slice(0, -1); return t + "…"; }
function medidor(x, cx, cy, r, v, rot, valorTxt) {
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, f = Math.max(0, Math.min(1, (v || 0) / 100));
  x.lineCap = "round"; x.lineWidth = r * 0.16;
  x.strokeStyle = "rgba(92,214,255,.12)"; x.beginPath(); x.arc(cx, cy, r, a0, a1); x.stroke();
  const quente = f > 0.85 ? "255,110,110" : f > 0.65 ? "255,200,97" : "92,214,255";
  x.strokeStyle = `rgb(${quente})`; x.shadowColor = `rgba(${quente},.8)`; x.shadowBlur = 18;
  x.beginPath(); x.arc(cx, cy, r, a0, a0 + (a1 - a0) * f); x.stroke(); x.shadowBlur = 0;
  x.fillStyle = "#fff"; x.font = `700 ${Math.round(r * 0.5)}px ${FONTE}`; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(valorTxt ?? Math.round(v || 0) + "%", cx, cy - 2);
  x.fillStyle = "rgba(169,189,208,.95)"; x.font = `600 ${Math.round(r * 0.24)}px ${FONTE}`; x.fillText(rot, cx, cy + r * 0.62);
  x.textAlign = "left"; x.textBaseline = "alphabetic";
}
const fmt = (v, d = 0) => v == null || isNaN(v) ? "–" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : "";
const horaLocal = (t, fuso) => { const d = new Date((t + (fuso || 0)) * 1000); return String(d.getUTCHours()).padStart(2, "0") + "h" + String(d.getUTCMinutes()).padStart(2, "0"); };
const vel = k => k == null ? "–" : k >= 1000 ? fmt(k / 1000, 1) + " Mb/s" : fmt(k) + " kb/s";
const tamanho = b => b == null ? "" : b < 1024 ? b + " B" : b < 1048576 ? fmt(b / 1024) + " KB" : fmt(b / 1048576, 1) + " MB";
const quando = s => { const d = new Date(s * 1000), h = new Date(); return d.toDateString() === h.toDateString() ? "hoje " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }); };

/* ============================================================ JANELAS 3D (mover pela barra, rolar, fechar) */
const JANELAS = [];
// (Janela.ordem: a última aberta é desenhada por cima)
const CAB = 80;
class Janela {
  static ordem = 0;
  constructor(o) {
    Object.assign(this, { id: o.id, titulo: o.titulo || "", larg: o.larg, alt: o.alt, fixa: !!o.fixa, semCab: !!o.semCab, rolavel: !!o.rolavel,
      desenhar: o.desenhar, aoBotao: o.aoBotao || (() => {}), aoConteudo: o.aoConteudo || null, rolagem: 0, conteudoAlt: 0, botoes: [], hover: null,
      sujo: true, dados: o.dados || {}, sub: o.sub || "" });
    this.c = document.createElement("canvas"); this.c.width = Math.round(this.larg * PX_M); this.c.height = Math.round(this.alt * PX_M);
    this.x = this.c.getContext("2d");
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(this.larg, this.alt), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    this.mesh.userData.janela = this; this.mesh.renderOrder = 2;
    this.cab = this.semCab ? 0 : CAB;
    (o.pai || palco).add(this.mesh);
    JANELAS.push(this);
  }
  get W() { return this.c.width; } get H() { return this.c.height; }
  get visivel() { return this.mesh.visible; }
  mostrar(v = true) { this.mesh.visible = v; if (v) { this.sujo = true; this.mesh.renderOrder = 2 + (++Janela.ordem) * 0.001; } }
  fechar() { this.mostrar(false); if (this.aoFechar) this.aoFechar(); vibrar(0.2, 20); }
  render() {
    const { x, W, H } = this;
    x.clearRect(0, 0, W, H); this.botoes = [];
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(12,26,42,.95)"); g.addColorStop(1, "rgba(6,12,22,.93)");
    x.fillStyle = g; caminho(x, 6, 6, W - 12, H - 12, 30); x.fill();
    x.strokeStyle = "rgba(92,214,255,.35)"; x.lineWidth = 2.5; caminho(x, 6, 6, W - 12, H - 12, 30); x.stroke();
    x.strokeStyle = "rgba(140,230,255,.95)"; x.lineWidth = 5; x.lineCap = "round";
    for (const [cx, cy, dx, dy] of [[14, 14, 1, 1], [W - 14, 14, -1, 1], [14, H - 14, 1, -1], [W - 14, H - 14, -1, -1]]) {
      x.beginPath(); x.moveTo(cx, cy + dy * 40); x.lineTo(cx, cy + dy * 10); x.quadraticCurveTo(cx, cy, cx + dx * 10, cy); x.lineTo(cx + dx * 40, cy); x.stroke();
    }
    if (!this.semCab) {
      x.fillStyle = this.hover === "@titulo" ? "rgba(92,214,255,.14)" : "rgba(92,214,255,.06)"; caminho(x, 8, 8, W - 16, CAB - 8, 26); x.fill();
      x.fillStyle = "rgb(92,214,255)"; x.font = `700 25px ${FONTE}`; espacado(x, cortar(x, this.titulo.toUpperCase(), W - 330), 34, 54, 4);
      if (this.sub) { x.fillStyle = "rgba(169,189,208,.9)"; x.font = `500 22px ${FONTE}`; x.textAlign = "right"; x.fillText(cortar(x, this.sub, W * 0.4), W - (this.fixa ? 40 : 110), 54); x.textAlign = "left"; }
      // pegador (pontinhos no meio da barra)
      x.fillStyle = "rgba(169,189,208,.45)"; for (let i = -2; i <= 2; i++) { x.beginPath(); x.arc(W / 2 + i * 14, 20, 3, 0, Math.PI * 2); x.fill(); }
      if (!this.fixa) {
        const hv = this.hover === "@fechar";
        x.fillStyle = hv ? "rgba(255,110,130,.9)" : "rgba(255,255,255,.08)"; x.beginPath(); x.arc(W - 52, 44, 24, 0, Math.PI * 2); x.fill();
        x.strokeStyle = "#fff"; x.lineWidth = 3.5; x.beginPath(); x.moveTo(W - 61, 35); x.lineTo(W - 43, 53); x.moveTo(W - 43, 35); x.lineTo(W - 61, 53); x.stroke();
        this.botoes.push({ id: "@fechar", x: W - 80, y: 16, w: 58, h: 58 });
      }
      x.fillStyle = "rgba(92,214,255,.2)"; x.fillRect(30, CAB, W - 60, 2);
    }
    const area = H - this.cab - 10;
    x.save(); x.beginPath(); x.rect(0, this.cab + 2, W, area); x.clip();
    this._off = this.cab - this.rolagem; this._area = area;
    x.translate(0, this._off);
    try { this.desenhar(this, x, W, area); } catch (e) { console.warn(this.id, e); }
    x.restore();
    if (this.rolavel && this.conteudoAlt > area) {
      const f = area / this.conteudoAlt, bh = Math.max(40, area * f), by = this.cab + (area - bh) * (this.rolagem / (this.conteudoAlt - area));
      x.fillStyle = "rgba(92,214,255,.35)"; caminho(x, W - 20, by, 8, bh, 4); x.fill();
    }
    this.tex.needsUpdate = true; this.sujo = false;
  }
  // botão em coordenadas do conteúdo
  botao(id, rot, bx, by, bw, bh, o = {}) {
    const { x } = this, hov = this.hover === id;
    const ativo = o.ativo, perigo = o.perigo;
    x.fillStyle = ativo ? "rgba(92,214,255,.95)" : perigo && hov ? "rgba(255,110,130,.55)" : hov ? "rgba(92,214,255,.32)" : o.fundo || "rgba(92,214,255,.12)";
    caminho(x, bx, by, bw, bh, o.raio ?? bh / 2); x.fill();
    x.strokeStyle = hov || ativo ? "rgba(180,240,255,.95)" : perigo ? "rgba(255,130,150,.55)" : "rgba(92,214,255,.4)"; x.lineWidth = 2.5; caminho(x, bx, by, bw, bh, o.raio ?? bh / 2); x.stroke();
    if (rot) {
      x.fillStyle = ativo ? "#03121c" : "#e8f3ff"; x.font = `600 ${o.fonte || Math.round(Math.min(bh * 0.42, 30))}px ${FONTE}`; x.textAlign = o.esq ? "left" : "center"; x.textBaseline = "middle";
      x.fillText(cortar(x, rot, bw - 24), o.esq ? bx + 22 : bx + bw / 2, by + bh / 2 + 1); x.textAlign = "left"; x.textBaseline = "alphabetic";
    }
    const ay = by + this._off;
    if (ay + bh > this.cab && ay < this.cab + this._area) this.botoes.push({ id, x: bx, y: Math.max(this.cab, ay), w: bw, h: Math.min(bh, this.cab + this._area - ay) });
  }
  pixel(uv) { return { px: uv.x * this.W, py: (1 - uv.y) * this.H }; }
  hit(uv) {
    const { px, py } = this.pixel(uv);
    const b = this.botoes.find(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
    if (b) return { zona: "botao", id: b.id, px, py };
    if (!this.semCab && py < this.cab) return { zona: "titulo", px, py };
    return { zona: "conteudo", px, py, cx: px, cy: py - this.cab + this.rolagem };
  }
  rolar(dy) { if (!this.rolavel) return; const max = Math.max(0, this.conteudoAlt - this._area); const n = Math.max(0, Math.min(max, this.rolagem + dy)); if (n !== this.rolagem) { this.rolagem = n; this.sujo = true; } }
  colocarNaFrente(dist = 1.05, dx = 0, dy = 0) {
    const cam = olhoCam(), p = new THREE.Vector3(), d = new THREE.Vector3();
    cam.getWorldPosition(p); cam.getWorldDirection(d); d.y = 0; d.normalize();
    const lado = new THREE.Vector3(-d.z, 0, d.x);
    const alvo = p.clone().addScaledVector(d, dist).addScaledVector(lado, dx); alvo.y = Math.max(0.9, p.y - 0.12 + dy);
    if (this.mesh.parent !== scene) { scene.attach(this.mesh); }
    this.mesh.position.copy(alvo); this.mesh.lookAt(p.x, alvo.y, p.z);
    this.mostrar(true);
  }
}
function botaoClicado(j, id) {
  if (id === "@fechar") { j.fechar(); return; }
  j.aoBotao(id, j); vibrar(0.3, 25); j.sujo = true;
}

/* ============================================================ CONVERSA */
const jConversa = new Janela({ id: "conversa", titulo: "Jarvis · conversa", larg: 1.16, alt: 0.7, fixa: true,
  desenhar: (j, x, W, H) => {
    const d = E.dados || {};
    j.sub = d.projeto ? "Projeto: " + d.projeto.nome : (d.hora || "");
    const msgs = [...(d.conversa || []), ...E.conversaLocal].slice(-8);
    if (E.respTxt) msgs.push({ papel: "model", texto: E.respTxt + " ▍", persona: E.persona });
    const rodape = 108;
    // pensamento e etapas ao vivo
    let base = H - rodape;
    const etapas = E.etapas.slice(-3);
    if (etapas.length) {
      base -= 54; let bx = 30;
      for (const e of etapas) {
        x.font = `500 22px ${FONTE}`; const t = `${e.estado === "ok" ? "✓" : e.estado === "erro" || e.estado === "negado" ? "✕" : "◌"} ${e.rotulo || e.nome || ""}${e.detalhe ? " · " + e.detalhe : ""}`;
        const w = Math.min(W - 60, x.measureText(t).width + 36); if (bx + w > W - 30) break;
        x.fillStyle = e.estado === "ok" ? "rgba(90,220,160,.14)" : e.estado === "rodando" ? "rgba(92,214,255,.14)" : "rgba(255,120,140,.14)"; caminho(x, bx, base + 8, w, 40, 20); x.fill();
        x.fillStyle = "#d8e8f6"; x.fillText(cortar(x, t, w - 30), bx + 16, base + 36); bx += w + 10;
      }
    }
    if (E.pensamento && E.estado !== "falando") {
      x.font = `italic 400 24px ${FONTE}`; const ls = quebrar(x, E.pensamento.replace(/\s+/g, " "), W - 100, 2, true);
      base -= ls.length * 30 + 14;
      x.fillStyle = "rgba(169,189,208,.75)"; ls.forEach((l, k) => x.fillText(l, 50, base + 34 + k * 30));
      x.fillStyle = "rgba(92,214,255,.5)"; x.fillRect(34, base + 12, 3, ls.length * 30);
    }
    let y = base - 10;
    for (let i = msgs.length - 1; i >= 0 && y > 20; i--) {
      const m = msgs[i], voce = m.papel === "user";
      let txt = String(m.texto).replace(/^\[[^\]]+\]\s*/, "").replace(/[*_#`>]/g, "");
      const ul = !voce && (m.persona === "ultron" || /^Ultron:\s*/.test(txt));
      if (!voce) txt = (ul ? "Ultron: " : "Jarvis: ") + txt.replace(/^(?:Ultron|Jarvis):\s*/, "");
      x.font = `${voce ? 500 : 400} 34px ${FONTE}`;
      const linhas = quebrar(x, txt, W * (voce ? 0.6 : 0.82), 4, !voce), lh = 45, h = linhas.length * lh + 26;
      const larg = Math.min(W * (voce ? 0.64 : 0.86), Math.max(...linhas.map(l => x.measureText(l).width)) + 44);
      const bx = voce ? W - 34 - larg : 34, by = y - h;
      if (by < 10) break;
      x.fillStyle = voce ? "rgba(92,214,255,.16)" : ul ? "rgba(255,59,48,.14)" : "rgba(255,255,255,.045)"; caminho(x, bx, by, larg, h, 20); x.fill();
      if (ul) { x.strokeStyle = "rgba(255,59,48,.45)"; x.lineWidth = 2; caminho(x, bx, by, larg, h, 20); x.stroke(); }
      if (voce) { x.strokeStyle = "rgba(92,214,255,.35)"; x.lineWidth = 2; caminho(x, bx, by, larg, h, 20); x.stroke(); }
      x.fillStyle = voce ? "#e8f3ff" : ul ? "#ffd6d0" : "#d8e8f6";
      linhas.forEach((l, k) => x.fillText(l, bx + 22, by + 41 + k * lh));
      y = by - 12;
    }
    if (!msgs.length && !E.pensamento) { x.fillStyle = "rgba(169,189,208,.8)"; x.font = `400 32px ${FONTE}`; x.textAlign = "center"; x.fillText(`Olá, ${d.tratamento || "senhor"}. Segure o gatilho para falar comigo.`, W / 2, H / 2 - 20); x.textAlign = "left"; }
    // rodapé
    const ry = H - rodape + 10;
    x.fillStyle = "rgba(92,214,255,.18)"; x.fillRect(30, ry, W - 60, 2);
    const st = E.estado;
    const aviso = Date.now() < E.avisoAte ? E.aviso : "";
    const txt = aviso || (st === "ouvindo" ? "Ouvindo… solte quando terminar" : st === "entendendo" ? "Entendendo…" : st === "pensando" ? (E.ouvido ? `“${E.ouvido}”` : "Pensando…")
      : st === "falando" ? "Falando…" : E.erro ? E.erro : E.assumido ? "Segure o gatilho (ou faça pinça) para falar" : "Segure o gatilho para falar");
    x.fillStyle = st === "ouvindo" ? "#fff" : "rgba(169,189,208,.95)"; x.font = `500 27px ${FONTE}`;
    x.fillText(cortar(x, txt, W - 620), 92, ry + 56);
    const r = 13 + (st === "ouvindo" ? E.nivel * 24 : 0);
    x.fillStyle = st === "ouvindo" ? "rgb(255,120,140)" : st === "pensando" || st === "entendendo" ? "rgb(255,200,97)" : "rgb(92,214,255)";
    x.shadowColor = x.fillStyle; x.shadowBlur = 20; x.beginPath(); x.arc(58, ry + 47, r, 0, Math.PI * 2); x.fill(); x.shadowBlur = 0;
    if (st === "pensando" || st === "falando") j.botao("parar", "■ Parar", W - 520, ry + 18, 150, 60);
    j.botao("falar", st === "ouvindo" ? "■ Enviar" : "🎤 Falar", W - 360, ry + 18, 170, 60, { ativo: st === "ouvindo" });
    j.botao("centro", "⟳", W - 176, ry + 18, 66, 60);
    j.botao("menu", "☰", W - 100, ry + 18, 66, 60);
  },
  aoBotao: id => {
    if (id === "falar") E.estado === "ouvindo" ? pararGravacao() : comecarGravacao();
    else if (id === "parar") { pararVoz(true); api("/api/parar", {}).catch(() => {}); E.estado = "pronto"; }
    else if (id === "centro") recentralizar();
    else if (id === "menu") jDock.mostrar(!jDock.visivel);
  } });
jConversa.mesh.position.set(0, 1.42, -1.66);

/* ============================================================ SISTEMA */
const ANG = 0.66;
const jSistema = new Janela({ id: "sistema", titulo: "Sistema", larg: 0.8, alt: 0.74,
  desenhar: (j, x, W, H) => {
    const s = (E.dados || {}).sistema || {}; j.sub = s.pc || "";
    const gpu = s.gpu, med = [["CPU", s.cpu], ["RAM", s.ram], gpu ? ["GPU", gpu.uso] : ["DISCO", s.disco]];
    med.forEach(([rot, v], i) => medidor(x, 150 + i * 290, 120, 88, v, rot));
    const hx = 46, hy = 230, hw = W - 92, hh = 78, hist = E.historicoCpu;
    x.fillStyle = "rgba(92,214,255,.05)"; caminho(x, hx, hy, hw, hh, 12); x.fill();
    if (hist.length > 1) {
      x.beginPath(); hist.forEach((v, i) => { const px = hx + i / 59 * hw, py = hy + hh - v / 100 * (hh - 10) - 5; i ? x.lineTo(px, py) : x.moveTo(px, py); });
      x.strokeStyle = "rgb(92,214,255)"; x.lineWidth = 3; x.stroke();
      x.lineTo(hx + (hist.length - 1) / 59 * hw, hy + hh); x.lineTo(hx, hy + hh); x.closePath(); x.fillStyle = "rgba(92,214,255,.12)"; x.fill();
    }
    x.fillStyle = "rgba(169,189,208,.85)"; x.font = `500 20px ${FONTE}`; x.fillText("CPU · último minuto", hx + 12, hy + 26);
    const lig = s.ligado_ha != null ? `${Math.floor(s.ligado_ha / 3600)} h ${Math.floor(s.ligado_ha % 3600 / 60)} min` : "–";
    const linhas = [
      ["Memória", s.ram_gb != null ? `${fmt(s.ram_gb, 1)} de ${fmt(s.ram_total, 0)} GB` : "–"],
      ["Disco", s.disco != null ? `${fmt(s.disco)}% · ${fmt(s.disco_livre)} GB livres` : "–"],
      gpu ? ["Placa de vídeo", `${gpu.nome} · ${fmt(gpu.temp)} °C`] : ["Processador", `${s.nucleos || "–"} núcleos${s.ghz ? " · " + fmt(s.ghz, 2) + " GHz" : ""}`],
      ["Rede", s.down_kbps != null ? `↓ ${vel(s.down_kbps)}   ↑ ${vel(s.up_kbps)}` : "–"],
      s.bateria != null ? ["Bateria", `${fmt(s.bateria)}%${s.tomada ? " · na tomada" : ""}`] : ["Processos", fmt(s.processos)],
      ["Ligado há", lig],
      ["Mais pesados", (s.top || []).slice(0, 3).map(p => `${p.nome} ${fmt(p.mb)} MB`).join(" · ") || "–"],
    ];
    let y = 360;
    for (const [k, v] of linhas) {
      x.fillStyle = "rgba(92,214,255,.05)"; caminho(x, 40, y - 32, W - 80, 42, 10); x.fill();
      x.font = `500 24px ${FONTE}`; x.fillStyle = "rgba(169,189,208,.95)"; x.fillText(k, 56, y - 3);
      x.font = `600 24px ${FONTE}`; x.fillStyle = "#e8f3ff"; x.textAlign = "right"; x.fillText(cortar(x, v, W - 300), W - 56, y - 3); x.textAlign = "left";
      y += 48;
    }
  } });
jSistema.mesh.position.set(-Math.sin(ANG) * 1.62 - 0.05, 1.42, -Math.cos(ANG) * 1.62 + 0.03); jSistema.mesh.rotation.y = ANG;

/* ============================================================ CLIMA & MARÉ */
const jClima = new Janela({ id: "clima", titulo: "Clima & maré", larg: 0.8, alt: 0.74,
  desenhar: (j, x, W, H) => {
    const d = E.dados || {}, k = d.clima, m = d.mare; j.sub = k ? (k.nome || k.cidade || "") : "";
    if (k) {
      x.fillStyle = "#fff"; x.font = `300 116px ${FONTE}`; x.fillText(Math.round(k.temp) + "°", 40, 130);
      x.font = `600 32px ${FONTE}`; x.fillStyle = "#e8f3ff"; x.fillText(cortar(x, cap(k.desc || ""), W - 340), 290, 70);
      x.font = `500 24px ${FONTE}`; x.fillStyle = "rgba(169,189,208,.95)";
      x.fillText(`Mín ${Math.round(k.min)}° · Máx ${Math.round(k.max)}° · chuva ${k.chuva ?? "–"}%`, 290, 110);
      if (k.sensacao != null) x.fillText(`Sensação de ${Math.round(k.sensacao)}°`, 290, 144);
      (k.horas || []).slice(0, 6).forEach((h, i) => {
        const cw = (W - 80) / 6, bx = 40 + i * cw, cx = bx + cw / 2;
        x.fillStyle = "rgba(92,214,255,.06)"; caminho(x, bx + 4, 172, cw - 8, 96, 14); x.fill();
        x.textAlign = "center";
        x.fillStyle = "rgba(169,189,208,.95)"; x.font = `500 20px ${FONTE}`; x.fillText(String(h.h).replace(":00", "h"), cx, 202);
        x.fillStyle = "#fff"; x.font = `600 28px ${FONTE}`; x.fillText(Math.round(h.temp) + "°", cx, 238);
        x.fillStyle = "rgb(120,190,255)"; x.font = `500 18px ${FONTE}`; x.fillText((h.chuva ?? 0) + "%", cx, 260); x.textAlign = "left";
      });
    } else { x.fillStyle = "rgba(169,189,208,.8)"; x.font = `400 28px ${FONTE}`; x.fillText("Clima indisponível agora.", 40, 90); }
    x.fillStyle = "rgba(92,214,255,.22)"; x.fillRect(36, 292, W - 72, 2);
    if (m) {
      x.fillStyle = "rgb(92,214,255)"; x.font = `700 22px ${FONTE}`; espacado(x, "MARÉ", 40, 334, 4);
      x.fillStyle = "#fff"; x.font = `600 30px ${FONTE}`; x.fillText(`${m.enchendo ? "▲ Enchendo" : "▼ Vazando"}  ${m.nivel != null ? (m.nivel > 0 ? "+" : "") + fmt(m.nivel, 1) + " m" : ""}`, 150, 336);
      const pts = m.curva || [], gx = 40, gy = 356, gw = W - 80, gh = 150;
      if (pts.length > 2) {
        const t0 = pts[0][0], t1 = pts[pts.length - 1][0], hs = pts.map(p => p[1]), lo = Math.min(...hs), hi = Math.max(...hs);
        const X = t => gx + (t - t0) / (t1 - t0) * gw, Y = v => gy + gh - (v - lo) / ((hi - lo) || 1) * (gh - 16) - 8;
        x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1])));
        x.strokeStyle = "rgb(110,210,255)"; x.lineWidth = 3.5; x.stroke();
        x.lineTo(gx + gw, gy + gh); x.lineTo(gx, gy + gh); x.closePath(); const gr = x.createLinearGradient(0, gy, 0, gy + gh); gr.addColorStop(0, "rgba(80,200,255,.3)"); gr.addColorStop(1, "rgba(80,200,255,0)"); x.fillStyle = gr; x.fill();
        const agora = Date.now() / 1000;
        if (agora > t0 && agora < t1) { x.strokeStyle = "rgba(255,255,255,.7)"; x.setLineDash([5, 6]); x.lineWidth = 2; x.beginPath(); x.moveTo(X(agora), gy); x.lineTo(X(agora), gy + gh); x.stroke(); x.setLineDash([]); }
      }
      (m.proximos || []).slice(0, 3).forEach((e, i) => {
        const bx = 40 + i * ((W - 80) / 3);
        x.fillStyle = e.tipo === "alta" ? "rgb(120,230,200)" : "rgb(140,160,255)"; x.font = `600 19px ${FONTE}`; x.fillText(e.tipo === "alta" ? "▲ ALTA" : "▼ BAIXA", bx, 548);
        x.fillStyle = "#fff"; x.font = `600 26px ${FONTE}`; x.fillText(horaLocal(e.t, m.fuso), bx + 106, 549);
        x.fillStyle = "rgba(169,189,208,.9)"; x.font = `500 19px ${FONTE}`; x.fillText(`${e.h > 0 ? "+" : ""}${fmt(e.h, 1)} m`, bx + 106, 576);
      });
    } else { x.fillStyle = "rgba(169,189,208,.7)"; x.font = `400 24px ${FONTE}`; x.fillText("Sem dados de maré para a sua cidade.", 40, 340); }
  } });
jClima.mesh.position.set(Math.sin(ANG) * 1.62 + 0.05, 1.42, -Math.cos(ANG) * 1.62 + 0.03); jClima.mesh.rotation.y = -ANG;

/* ============================================================ DOCK (todas as páginas) */
const APPS = [["oficina", "🛠", "Oficina"], ["projetos", "📁", "Projetos"], ["memoria", "🧠", "Memória"], ["atividade", "⚡", "Atividade"], ["habilidades", "✦", "Habilidades"],
  ["arquivos", "🗂", "Arquivos"], ["janelas", "🖥", "Janelas do PC"], ["musica", "♫", "Música"], ["sistema", "📊", "Sistema"], ["clima", "⛅", "Clima & maré"], ["config", "⚙", "Ajustes"]];
const jDock = new Janela({ id: "dock", larg: 1.22, alt: 0.15, fixa: true, semCab: true,
  desenhar: (j, x, W, H) => {
    const n = APPS.length, cw = (W - 40) / n;
    APPS.forEach(([id, ic, rot], i) => {
      const bx = 20 + i * cw, aberto = id === "oficina" ? E.modo === "oficina" : (APPS_J[id] && APPS_J[id].visivel);
      j.botao(id, "", bx + 6, 10, cw - 12, H - 30, { raio: 22, ativo: false, fundo: aberto ? "rgba(92,214,255,.22)" : "rgba(92,214,255,.07)" });
      x.textAlign = "center"; x.font = `400 44px ${FONTE}`; x.fillStyle = "#fff"; x.fillText(ic, bx + cw / 2, 70);
      x.font = `600 17px ${FONTE}`; x.fillStyle = aberto ? "#fff" : "rgba(169,189,208,.95)"; x.fillText(cortar(x, rot, cw - 16), bx + cw / 2, 120); x.textAlign = "left";
      if (aberto) { x.fillStyle = "rgb(92,214,255)"; x.beginPath(); x.arc(bx + cw / 2, H - 12, 4, 0, Math.PI * 2); x.fill(); }
    });
  },
  aoBotao: id => abrirApp(id) });
const DOCK_POS = { escritorio: [new THREE.Vector3(0, 1.0, -0.82), -0.62], oficina: [new THREE.Vector3(0, 0.92, -0.13), -1.0] };
function posDock() { const [p, r] = DOCK_POS[E.modo]; jDock.mesh.position.copy(p); jDock.mesh.rotation.set(r, 0, 0); }
posDock();

/* ============================================================ APPS */
const APPS_J = { sistema: jSistema, clima: jClima };
function abrirApp(id) {
  if (id === "oficina") { mudarModo(E.modo === "oficina" ? "escritorio" : "oficina"); return; }
  let j = APPS_J[id];
  if (!j) { j = APPS_J[id] = CRIAR[id](); j.colocarNaFrente(1.05, (Object.keys(APPS_J).length % 3 - 1) * 0.08, 0.02); }
  else if (j.visivel && j.mesh.parent === scene) { j.fechar(); jDock.sujo = true; return; }
  else if (j.visivel) { j.fechar(); jDock.sujo = true; return; }
  else { if (j.mesh.parent === scene) j.colocarNaFrente(1.05); j.mostrar(true); }
  if (j.abrir) j.abrir();
  j.aoFechar = () => { jDock.sujo = true; };
  jDock.sujo = true;
}
const CRIAR = {};

/* ---------- Projetos */
CRIAR.projetos = () => {
  const j = new Janela({ id: "projetos", titulo: "Projetos", larg: 0.98, alt: 0.72, rolavel: true, pai: scene,
    desenhar: (j, x, W, H) => {
      const lista = j.dados.lista || [], sel = j.dados.sel;
      j.botao("salvar", "Salvar conversa atual", 30, 14, 300, 56); j.botao("nova", "Nova conversa", 340, 14, 230, 56);
      let y = 90;
      if (!lista.length) { x.fillStyle = "rgba(169,189,208,.85)"; x.font = `400 28px ${FONTE}`; x.fillText("Nenhum projeto salvo ainda.", 40, y + 40); }
      for (const p of lista) {
        const aberto = d0().projeto && d0().projeto.id === p.id, s = sel === p.id;
        j.botao("p:" + p.id, "", 30, y, W - 60, s ? 250 : 96, { raio: 18, fundo: s ? "rgba(92,214,255,.14)" : "rgba(255,255,255,.035)" });
        x.fillStyle = "#fff"; x.font = `600 29px ${FONTE}`; x.fillText(cortar(x, p.nome, W - 300), 54, y + 40);
        x.fillStyle = "rgba(169,189,208,.9)"; x.font = `400 22px ${FONTE}`; x.fillText(cortar(x, `${quando(p.atualizado)} · ${p.mensagens} mensagens · ${p.primeira || ""}`, W - 140), 54, y + 76);
        if (aberto) { x.fillStyle = "rgb(92,214,255)"; x.font = `700 18px ${FONTE}`; x.textAlign = "right"; x.fillText("ABERTO", W - 56, y + 38); x.textAlign = "left"; }
        if (s) {
          const msgs = (j.dados.msgs || []).slice(-3);
          let yy = y + 116; x.font = `400 22px ${FONTE}`;
          for (const m of msgs) { x.fillStyle = m.papel === "user" ? "#9fe8ff" : "rgba(216,232,246,.9)"; x.fillText(cortar(x, (m.papel === "user" ? "Você: " : "Jarvis: ") + m.texto.replace(/^\[[^\]]+\]\s*/, ""), W - 130), 54, yy); yy += 32; }
          j.botao("abrir:" + p.id, aberto ? "Já está aberto" : "Continuar este projeto", W - 380, y + 180, 330, 56, { ativo: !aberto });
        }
        y += (s ? 250 : 96) + 12;
      }
      j.conteudoAlt = y + 20;
    },
    aoBotao: async (id, j) => {
      if (id === "salvar") { const st = await api("/api/conversa_status", {}); if (!st.nao_salvas) { avisar(st.projeto ? "Esta conversa já está num projeto." : "Ainda não há conversa para salvar."); return; } const p = await api("/api/projeto_salvar", { nome: st.titulo }); avisar(`Salvo no projeto “${p.nome}”`); j.abrir(); }
      else if (id === "nova") { await api("/api/nova_conversa", {}); E.conversaLocal = []; avisar("Conversa nova"); atualizarEstado(); }
      else if (id.startsWith("p:")) { const pid = id.slice(2); j.dados.sel = j.dados.sel === pid ? null : pid; j.dados.msgs = []; j.sujo = true; if (j.dados.sel) { const p = await api("/api/projeto?id=" + q(pid)); j.dados.msgs = p ? p.mensagens : []; j.sujo = true; } }
      else if (id.startsWith("abrir:")) {
        const pid = id.slice(6), st = await api("/api/conversa_status", {});
        const abrir = async salvar => { const r = await api("/api/projeto_abrir", { id: pid, salvar_antes: salvar }); if (r.ok) { avisar(`Projeto “${r.projeto.nome}” aberto`); E.conversaLocal = []; await atualizarEstado(); j.abrir(); } };
        if (st.nao_salvas) perguntar("Salvar a conversa atual antes?", "Se não salvar, ela é apagada.", [["sim", "Salvar"], ["nao", "Não salvar"], ["cancelar", "Cancelar"]], r => { if (r !== "cancelar") abrir(r === "sim"); });
        else abrir(false);
      }
    } });
  j.abrir = async () => { j.dados.lista = await api("/api/projetos").catch(() => []); j.sujo = true; };
  return j;
};

/* ---------- Memória */
CRIAR.memoria = () => {
  const j = new Janela({ id: "memoria", titulo: "Memória", larg: 0.9, alt: 0.72, rolavel: true, pai: scene,
    desenhar: (j, x, W, H) => {
      const fatos = j.dados.fatos || [];
      x.fillStyle = "rgba(169,189,208,.9)"; x.font = `400 23px ${FONTE}`; x.fillText(`O que eu sei sobre você · ${fatos.length} lembranças`, 36, 40);
      let y = 70;
      for (const f of fatos) {
        x.font = `400 27px ${FONTE}`; const ls = quebrar(x, f.texto, W - 220, 3), h = ls.length * 36 + 30;
        x.fillStyle = "rgba(255,255,255,.035)"; caminho(x, 30, y, W - 60, h, 16); x.fill();
        x.fillStyle = "#e8f3ff"; ls.forEach((l, k) => x.fillText(l, 52, y + 42 + k * 36));
        const certeza = j.dados.apagar === f.id;
        j.botao("x:" + f.id, certeza ? "Apagar?" : "✕", W - (certeza ? 190 : 100), y + h / 2 - 26, certeza ? 150 : 56, 52, { perigo: true });
        y += h + 10;
      }
      j.conteudoAlt = y + 20;
    },
    aoBotao: async (id, j) => {
      const fid = id.slice(2);
      if (j.dados.apagar !== fid) { j.dados.apagar = fid; setTimeout(() => { if (j.dados.apagar === fid) { j.dados.apagar = null; j.sujo = true; } }, 3500); return; }
      await api("/api/memoria_esquecer", { id: isNaN(+fid) ? fid : +fid }); j.dados.apagar = null; avisar("Esqueci isso."); j.abrir();
    } });
  j.abrir = async () => { j.dados.fatos = await api("/api/memoria").catch(() => []); j.sujo = true; };
  return j;
};

/* ---------- Atividade (pensamento ao vivo, etapas, cartões) */
CRIAR.atividade = () => new Janela({ id: "atividade", titulo: "Atividade · o que o Jarvis está fazendo", larg: 0.86, alt: 0.72, rolavel: true, pai: scene,
  desenhar: (j, x, W, H) => {
    let y = 20;
    x.fillStyle = "rgb(92,214,255)"; x.font = `700 21px ${FONTE}`; espacado(x, "RACIOCÍNIO", 36, y + 24, 3); y += 44;
    x.font = `italic 400 25px ${FONTE}`; x.fillStyle = "rgba(216,232,246,.9)";
    const ls = quebrar(x, E.pensamento || "(nada agora)", W - 90, 14, true); ls.forEach(l => { x.fillText(l, 40, y + 24); y += 34; }); y += 20;
    x.fillStyle = "rgb(92,214,255)"; x.font = `700 21px ${FONTE}`; espacado(x, "ETAPAS", 36, y + 24, 3); y += 44;
    if (!E.etapas.length) { x.fillStyle = "rgba(169,189,208,.8)"; x.font = `400 24px ${FONTE}`; x.fillText("Nada rodando.", 40, y + 22); y += 40; }
    for (const e of E.etapas.slice(-12).reverse()) {
      x.fillStyle = "rgba(255,255,255,.035)"; caminho(x, 30, y, W - 60, 58, 14); x.fill();
      x.font = `600 25px ${FONTE}`; x.fillStyle = e.estado === "ok" ? "rgb(110,230,170)" : e.estado === "rodando" ? "rgb(92,214,255)" : "rgb(255,130,150)";
      x.fillText(e.estado === "ok" ? "✓" : e.estado === "rodando" ? "◌" : "✕", 48, y + 38);
      x.fillStyle = "#e8f3ff"; x.fillText(cortar(x, (e.rotulo || e.nome || "") + (e.detalhe ? " · " + e.detalhe : ""), W - 140), 86, y + 38); y += 66;
    }
    j.conteudoAlt = y + 20;
  } });

/* ---------- Habilidades */
CRIAR.habilidades = () => {
  const j = new Janela({ id: "habilidades", titulo: "Habilidades", larg: 1.0, alt: 0.76, rolavel: true, pai: scene,
    desenhar: (j, x, W, H) => {
      const hs = j.dados.lista || []; let y = 10, cat = null;
      x.fillStyle = "rgba(169,189,208,.9)"; x.font = `400 22px ${FONTE}`; x.fillText(`${hs.length} habilidades · toque numa para eu fazer o exemplo`, 36, 36); y = 56;
      for (const h of hs) {
        if (h.categoria !== cat) { cat = h.categoria; y += 14; x.fillStyle = "rgb(92,214,255)"; x.font = `700 21px ${FONTE}`; espacado(x, String(cat || "").toUpperCase(), 36, y + 24, 3); y += 38; }
        j.botao("h:" + h.nome, "", 30, y, W - 60, 74, { raio: 16, fundo: "rgba(255,255,255,.035)" });
        x.font = `400 32px ${FONTE}`; x.fillStyle = "#fff"; x.fillText(h.icone || "•", 50, y + 48);
        x.font = `600 25px ${FONTE}`; x.fillText(cortar(x, (h.descricao || h.nome).split(":")[0].split(".")[0], W * 0.45), 100, y + 34);
        x.font = `400 21px ${FONTE}`; x.fillStyle = "rgba(169,189,208,.9)"; x.fillText(cortar(x, h.exemplos && h.exemplos[0] ? `“${h.exemplos[0]}”` : "", W * 0.8), 100, y + 62);
        if (h.pro) { x.fillStyle = "rgb(255,200,97)"; x.font = `700 17px ${FONTE}`; x.textAlign = "right"; x.fillText("PRÓ", W - 50, y + 34); x.textAlign = "left"; }
        y += 82;
      }
      j.conteudoAlt = y + 20;
    },
    aoBotao: (id, j) => { const h = (j.dados.lista || []).find(h => "h:" + h.nome === id); if (h) enviarTexto(h.exemplos && h.exemplos[0] ? h.exemplos[0] : h.descricao); } });
  j.abrir = async () => { if (!j.dados.lista) { j.dados.lista = await api("/api/habilidades").catch(() => []); j.sujo = true; } };
  return j;
};

/* ---------- Arquivos */
const ICONE = { pasta: "📁", imagem: "🖼", stl: "🧊", texto: "📄", programa: "⚙", arquivo: "📎" };
CRIAR.arquivos = () => {
  const j = new Janela({ id: "arquivos", titulo: "Arquivos", larg: 0.96, alt: 0.78, rolavel: true, pai: scene,
    desenhar: (j, x, W, H) => {
      const d = j.dados.pasta || { itens: [] };
      j.sub = d.nome || "";
      if (d.pasta) j.botao("voltar", "◀ Voltar", 30, 14, 170, 56);
      x.fillStyle = "rgba(169,189,208,.9)"; x.font = `400 22px ${FONTE}`; x.fillText(cortar(x, d.pasta || "Escolha uma pasta", W - 260), d.pasta ? 220 : 36, 50);
      let y = 90;
      if (j.dados.carregando) { x.fillStyle = "#fff"; x.font = `400 26px ${FONTE}`; x.fillText("Carregando…", 40, y + 30); }
      for (const [i, it] of d.itens.entries()) {
        j.botao("i:" + i, "", 30, y, W - 60, 64, { raio: 14, fundo: "rgba(255,255,255,.03)" });
        x.font = `400 30px ${FONTE}`; x.fillStyle = "#fff"; x.fillText(ICONE[it.tipo] || "📎", 48, y + 44);
        x.font = `500 25px ${FONTE}`; x.fillStyle = it.tipo === "programa" ? "rgba(169,189,208,.6)" : "#e8f3ff"; x.fillText(cortar(x, it.nome, W - 380), 98, y + 41);
        x.font = `400 20px ${FONTE}`; x.fillStyle = "rgba(169,189,208,.85)"; x.textAlign = "right";
        x.fillText(it.tipo === "pasta" ? (it.data ? quando(it.data) : "") : `${tamanho(it.tam)} · ${quando(it.data)}`, W - 52, y + 41); x.textAlign = "left";
        y += 70;
      }
      j.conteudoAlt = y + 20;
    },
    aoBotao: async (id, j) => {
      const d = j.dados.pasta;
      if (id === "voltar") return j.ir(d.pai || "");
      const it = d.itens[+id.slice(2)]; if (!it) return;
      if (it.tipo === "pasta") return j.ir(it.caminho);
      abrirArquivo(it);
    } });
  j.ir = async pasta => { j.dados.carregando = true; j.sujo = true; try { j.dados.pasta = await api("/api/arquivos?pasta=" + q(pasta)); j.rolagem = 0; } catch (e) { avisar(e.message); } j.dados.carregando = false; j.sujo = true; };
  j.abrir = () => { if (!j.dados.pasta) j.ir(""); };
  return j;
};
async function abrirArquivo(it) {
  if (it.tipo === "stl") { carregarModelo(null, it.caminho); avisar("Modelo na holodesk"); if (E.modo !== "oficina") mudarModo("oficina"); return; }
  try {
    const info = await api("/api/arquivo?caminho=" + q(it.caminho));
    const v = criarVisualizador(info);
    v.colocarNaFrente(0.95, 0.12, 0.04);
  } catch (e) { avisar(e.message); }
}
let nVis = 0;
function criarVisualizador(info) {
  const img = info.tipo === "imagem";
  const j = new Janela({ id: "vis" + (++nVis), titulo: info.nome, larg: img ? 0.9 : 0.84, alt: img ? 0.7 : 0.78, rolavel: !img, pai: scene, dados: { info },
    desenhar: (j, x, W, H) => {
      const inf = j.dados.info;
      j.botao("abrirpc", "Abrir no PC", W - 270, 12, 230, 54, { fonte: 22 });
      x.fillStyle = "rgba(169,189,208,.85)"; x.font = `400 21px ${FONTE}`; x.fillText(`${tamanho(inf.tam)} · ${quando(inf.data)}`, 36, 46);
      if (inf.tipo === "imagem") {
        const im = j.dados.bmp;
        if (im) { const s = Math.min((W - 60) / im.width, (H - 100) / im.height), w = im.width * s, h = im.height * s; x.drawImage(im, (W - w) / 2, 80 + (H - 100 - h) / 2, w, h); }
        else { x.fillStyle = "#fff"; x.font = `400 26px ${FONTE}`; x.fillText("Carregando imagem…", 40, 140); }
        j.conteudoAlt = H;
      } else if (inf.texto != null) {
        x.font = `400 24px ui-monospace, Consolas, monospace`; x.fillStyle = "#dbeaf7";
        let y = 100; for (const l of inf.texto.split("\n").slice(0, 900)) { for (const ll of quebrar(x, l.replace(/\t/g, "    "), W - 80)) { x.fillText(ll, 40, y); y += 32; } }
        j.conteudoAlt = y + 30;
      } else { x.fillStyle = "#e8f3ff"; x.font = `400 27px ${FONTE}`; x.fillText(info.tipo === "programa" ? "Programas não são abertos pelo VR." : "Sem prévia para este tipo de arquivo.", 40, 140); j.conteudoAlt = H; }
    },
    aoBotao: async (id, j) => { if (id === "abrirpc") { try { await api("/api/arquivo_abrir", { caminho: j.dados.info.caminho }); avisar("Aberto no PC"); } catch (e) { avisar(e.message); } } } });
  if (img) carregarImagem("/api/arquivo_bruto?larg=1400&caminho=" + q(info.caminho)).then(b => { j.dados.bmp = b; j.sujo = true; }).catch(() => {});
  j.aoFechar = () => { setTimeout(() => descartarJanela(j), 50); };
  return j;
}
function descartarJanela(j) { const i = JANELAS.indexOf(j); if (i >= 0) JANELAS.splice(i, 1); j.mesh.parent && j.mesh.parent.remove(j.mesh); j.tex.dispose(); j.mesh.geometry.dispose(); }
async function carregarImagem(url) { const r = await api(url, undefined, true); const b = await r.blob(); if (!b.size) return null; return createImageBitmap(b); }

/* ---------- Janelas do PC (lista com miniaturas) + espelho ao vivo */
CRIAR.janelas = () => {
  const j = new Janela({ id: "janelas", titulo: "Janelas do PC", larg: 1.04, alt: 0.78, rolavel: true, pai: scene, dados: { mini: {} },
    desenhar: (j, x, W, H) => {
      const lista = j.dados.lista || [];
      x.fillStyle = j.dados.pro ? "rgb(255,200,97)" : "rgba(169,189,208,.9)"; x.font = `500 22px ${FONTE}`;
      x.fillText(j.dados.pro ? "Modo pró ativo: dá para clicar, rolar e digitar nas janelas." : "Só visualização. Para mexer, ative o modo pró no PC antes de entrar no VR.", 36, 40);
      if (!lista.length) { x.fillStyle = "#fff"; x.font = `400 26px ${FONTE}`; x.fillText(j.dados.erro || "Procurando janelas…", 40, 110); }
      const cols = 3, cw = (W - 60) / cols, ch = cw * 0.72;
      lista.forEach((w, i) => {
        const bx = 30 + (i % cols) * cw, by = 64 + Math.floor(i / cols) * (ch + 10);
        j.botao("w:" + w.h, "", bx + 6, by, cw - 12, ch, { raio: 16, fundo: "rgba(255,255,255,.035)" });
        const im = j.dados.mini[w.h];
        if (im) { const s = Math.min((cw - 36) / im.width, (ch - 70) / im.height), iw = im.width * s, ih = im.height * s; x.drawImage(im, bx + (cw - iw) / 2, by + 12 + (ch - 70 - ih) / 2, iw, ih); }
        else { x.fillStyle = "rgba(92,214,255,.08)"; caminho(x, bx + 18, by + 12, cw - 36, ch - 70, 10); x.fill(); x.fillStyle = "rgba(169,189,208,.7)"; x.font = `400 22px ${FONTE}`; x.textAlign = "center"; x.fillText(w.min ? "minimizada" : "…", bx + cw / 2, by + ch / 2 - 10); x.textAlign = "left"; }
        x.fillStyle = "#e8f3ff"; x.font = `500 21px ${FONTE}`; x.fillText(cortar(x, w.titulo, cw - 40), bx + 20, by + ch - 22);
      });
      j.conteudoAlt = 64 + Math.ceil(lista.length / cols) * (ch + 10) + 20;
    },
    aoBotao: (id, j) => { const w = (j.dados.lista || []).find(w => "w:" + w.h === id); if (w) abrirEspelho(w); } });
  let t = 0;
  j.abrir = async () => {
    try { const r = await api("/api/janelas"); j.dados.lista = r.janelas; j.dados.pro = r.pro; if (!r.janelas.length) j.dados.erro = "Nenhuma janela aberta (ou o PC não é Windows)."; } catch (e) { j.dados.erro = e.message; }
    j.sujo = true;
    for (const w of j.dados.lista || []) { if (w.min || !j.visivel) continue; carregarImagem(`/api/janela_img?larg=360&h=${w.h}`).then(b => { if (b) { j.dados.mini[w.h] = b; j.sujo = true; } }).catch(() => {}); await sleep(120); }
  };
  j.atualizar = () => { if (j.visivel && performance.now() - t > 6000) { t = performance.now(); j.abrir(); } };
  return j;
};
const ESPELHOS = new Map();
function abrirEspelho(w) {
  if (ESPELHOS.has(w.h)) { const e = ESPELHOS.get(w.h); e.colocarNaFrente(0.9); return e; }
  const prop = w.min ? 0.62 : Math.max(0.4, Math.min(1, w.alt / w.larg));
  const j = new Janela({ id: "esp" + w.h, titulo: w.titulo, larg: 1.28, alt: 1.28 * prop * 0.86 + 0.16, pai: scene, dados: { w, direito: false, selecao: false },
    desenhar: (j, x, W, H) => {
      const bar = 74, d = j.dados;
      const botoes = [["focar", "⤒ Frente"], ["teclado", "⌨ Teclado"], ["direito", "🖱 Direito"], ["selecao", "⇲ Selecionar"], ["copiar", "Copiar"], ["colar", "Colar"],
        ["desfazer", "↶"], ["ditar", E.ditando === j ? "■ Ditado" : "🎤 Ditar"], ["menos", "－"], ["mais", "＋"], ["min", "▁"], ["max", "▢"], ["fechar", "Fechar no PC"]];
      let bx = 18; for (const [id, rot] of botoes) { x.font = `600 20px ${FONTE}`; const bw = Math.max(56, x.measureText(rot).width + 32);
        j.botao(id, rot, bx, 10, bw, 54, { fonte: 20, perigo: id === "fechar", ativo: (id === "direito" && d.direito) || (id === "selecao" && d.selecao) || (id === "ditar" && E.ditando === j) || (id === "teclado" && jTeclado && jTeclado.visivel && jTeclado.dados.alvo === j) }); bx += bw + 7; }
      const im = d.img, ah = H - bar - 10;
      if (im) { const s = Math.min((W - 40) / im.width, ah / im.height), iw = im.width * s, ih = im.height * s; d.r = { x: (W - iw) / 2, y: bar + (ah - ih) / 2, w: iw, h: ih }; x.drawImage(im, d.r.x, d.r.y, iw, ih); }
      else { d.r = null; x.fillStyle = "rgba(169,189,208,.85)"; x.font = `400 26px ${FONTE}`; x.fillText(d.minimizada ? "A janela está minimizada. Toque em “Frente”." : "Carregando…", 40, bar + 60); }
      if (d.arrasto && d.r) { x.strokeStyle = "rgba(255,200,97,.95)"; x.lineWidth = 5; x.setLineDash([12, 8]); x.beginPath(); x.moveTo(d.arrasto[0], d.arrasto[1]); x.lineTo(d.arrasto[2], d.arrasto[3]); x.stroke(); x.setLineDash([]); }
      x.font = `500 19px ${FONTE}`; x.textAlign = "right";
      if (!((E.dados || {}).pro)) { x.fillStyle = "rgba(255,200,97,.9)"; x.fillText("só visualização (modo pró desligado)", W - 30, H - 14); }
      else { x.fillStyle = "rgba(169,189,208,.75)"; x.fillText(d.direito ? "próximo toque = clique DIREITO" : d.selecao ? "segure e arraste para selecionar" : "toque = clicar · segure e arraste = rolar", W - 30, H - 14); }
      x.textAlign = "left";
    },
    aoBotao: async (id, j) => {
      const h = j.dados.w.h, acao = (a, extra = {}) => api("/api/janela_acao", { h, acao: a, ...extra }).then(() => { j.prox = 0; }).catch(e => avisar(e.message));
      if (id === "focar") acao("restaurar"); else if (id === "min") acao("minimizar"); else if (id === "max") acao("maximizar");
      else if (id === "teclado") { if (jTeclado && jTeclado.visivel && jTeclado.dados.alvo === j) jTeclado.fechar(); else abrirTeclado(j); }
      else if (id === "direito") j.dados.direito = !j.dados.direito;
      else if (id === "selecao") j.dados.selecao = !j.dados.selecao;
      else if (id === "copiar" || id === "colar" || id === "desfazer") acao("atalho", { texto: id }).then(() => avisar(id === "copiar" ? "Copiado" : id === "colar" ? "Colado" : "Desfeito"));
      else if (id === "mais" || id === "menos") j.mesh.scale.setScalar(THREE.MathUtils.clamp(j.mesh.scale.x * (id === "mais" ? 1.18 : 0.85), 0.6, 2.4));
      else if (id === "ditar") { if (E.ditando === j) { pararGravacao(); } else { E.ditando = j; comecarGravacao(); } }
      else if (id === "fechar") perguntar(`Fechar “${j.dados.w.titulo}” no PC?`, "Se tiver algo sem salvar, o programa pode perguntar no PC. (Para só tirar daqui, jogue a janela longe.)", [["sim", "Fechar"], ["nao", "Cancelar"]],
        r => { if (r === "sim") api("/api/janela_acao", { h, acao: "fechar", confirmado: true }).then(() => { j.fechar(); }).catch(e => avisar(e.message)); });
    },
    aoConteudo: (j, ev) => {                               // tocar/rolar/arrastar na imagem = no programa de verdade
      const r = j.dados.r; if (!r) return;
      const fr = (px, py) => [THREE.MathUtils.clamp((px - r.x) / r.w, 0, 1), THREE.MathUtils.clamp((py - r.y) / r.h, 0, 1)];
      const fx = (ev.px - r.x) / r.w, fy = (ev.py - r.y) / r.h; if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return;
      const env = (a, extra = {}) => api("/api/janela_acao", { h: j.dados.w.h, acao: a, x: fx, y: fy, ...extra }).then(() => { j.prox = 0; }).catch(e => avisar(e.message));
      if (ev.tipo === "clique") { env("clicar", j.dados.direito ? { botao: "dir" } : {}); if (j.dados.direito) { j.dados.direito = false; j.sujo = true; } som("tick"); }
      else if (ev.tipo === "rolar") env("rolar", { d: ev.d });
      else if (ev.tipo === "arrastar") env("arrastar", { d: fr(ev.px2, ev.py2) });
    } });
  j.prox = 0;
  j.atualizar = async () => {
    if (!j.visivel || j.ocupado || performance.now() < j.prox) return;
    j.ocupado = true;
    olhoCam().getWorldPosition(CAM); const perto = j.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(CAM) < 1.3;
    try { const r = await api(`/api/janela_img?larg=${perto ? 1600 : 1100}&h=${w.h}`, undefined, true); j.dados.minimizada = r.headers.get("X-Min") === "1"; const b = await r.blob(); if (b.size) { const novo = await createImageBitmap(b), velho = j.dados.img; j.dados.img = novo; velho && velho.close && velho.close(); } j.sujo = true; }
    catch (e) { j.dados.erro = e.message; }
    j.ocupado = false; j.prox = performance.now() + 420;
  };
  j.aoFechar = () => { ESPELHOS.delete(w.h); if (jTeclado && jTeclado.dados.alvo === j) jTeclado.fechar(); setTimeout(() => descartarJanela(j), 50); };
  ESPELHOS.set(w.h, j);
  j.colocarNaFrente(0.95, 0, 0.05);
  return j;
}

/* ---------- Ajustes */
CRIAR.config = () => new Janela({ id: "config", titulo: "Ajustes do VR", larg: 0.78, alt: 0.72, pai: scene,
  desenhar: (j, x, W, H) => {
    const d = E.dados || {};
    let y = 20;
    const linha = (rot, sub, id, botaoRot, o) => {
      x.fillStyle = "#e8f3ff"; x.font = `600 26px ${FONTE}`; x.fillText(rot, 40, y + 34);
      x.fillStyle = "rgba(169,189,208,.9)"; x.font = `400 20px ${FONTE}`; x.fillText(cortar(x, sub, W - 340), 40, y + 64);
      j.botao(id, botaoRot, W - 270, y + 12, 230, 58, o); y += 96;
    };
    linha("Voz do Jarvis", "Ouvir as respostas aqui no óculos", "voz", E.vozLigada ? "Ligada" : "Desligada", { ativo: E.vozLigada });
    linha("Modo Oficina", "A mesa holográfica (Homem de Ferro)", "oficina", E.modo === "oficina" ? "Ligado" : "Desligado", { ativo: E.modo === "oficina" });
    linha("Modo pró", d.pro ? "Ativo: dá para mexer no PC" : "Ative no PC (precisa do seu rosto na câmera)", "pro", d.pro ? "Ativo" : "Desligado", { ativo: !!d.pro });
    linha("Jarvis no óculos", E.assumido ? "O PC está em silêncio; tudo vem para cá" : "Entre no VR para ele assumir", "devolver", E.assumido ? "Devolver ao PC" : "—");
    const naOficina = localStorage.getItem("jarvis_vr_oficina") !== "0";
    linha("Começar na oficina", "Ao entrar no VR, ir direto para a mesa holográfica", "comecar", naOficina ? "Sim" : "Não", { ativo: naOficina });
    linha("Centralizar", "Trazer tudo para a frente", "centro", "⟳ Centralizar");
  },
  aoBotao: id => {
    if (id === "voz") { E.vozLigada = !E.vozLigada; if (!E.vozLigada) pararVoz(true); }
    else if (id === "oficina") mudarModo(E.modo === "oficina" ? "escritorio" : "oficina");
    else if (id === "devolver" && E.assumido) api("/api/devolver", {}).then(() => avisar("O Jarvis voltou para o PC.")).catch(() => {});
    else if (id === "centro") recentralizar();
    else if (id === "comecar") localStorage.setItem("jarvis_vr_oficina", localStorage.getItem("jarvis_vr_oficina") === "0" ? "1" : "0");
  } });

/* ---------- pergunta (confirmações do Jarvis e daqui) */
let jPergunta = null;
function perguntar(titulo, sub, opcoes, cb, idConf) {
  if (jPergunta) descartarJanela(jPergunta);
  const j = jPergunta = new Janela({ id: "pergunta", titulo: "Confirmação", larg: 0.82, alt: 0.4, fixa: true, pai: scene, dados: { titulo, sub, opcoes, idConf },
    desenhar: (j, x, W, H) => {
      x.fillStyle = "#fff"; x.font = `600 32px ${FONTE}`; quebrar(x, j.dados.titulo, W - 80, 2).forEach((l, k) => x.fillText(l, 40, 56 + k * 42));
      x.fillStyle = "rgba(169,189,208,.9)"; x.font = `400 23px ${FONTE}`; quebrar(x, j.dados.sub || "", W - 80, 2).forEach((l, k) => x.fillText(l, 40, 150 + k * 30));
      const n = j.dados.opcoes.length, bw = (W - 80 - (n - 1) * 14) / n;
      j.dados.opcoes.forEach(([id, rot], i) => j.botao(id, rot, 40 + i * (bw + 14), H - 92, bw, 68, { ativo: i === 0, perigo: id === "nao" && n === 2 ? false : false }));
    },
    aoBotao: id => { descartarJanela(j); if (jPergunta === j) jPergunta = null; cb && cb(id); } });
  j.colocarNaFrente(0.8, 0, -0.02);
  vibrar(0.5, 60);
  return j;
}

/* ---------- menu na palma (mão esquerda) */
const jPalma = new Janela({ id: "palma", larg: 0.2, alt: 0.075, fixa: true, semCab: true, pai: rig,
  desenhar: (j, x, W, H) => { j.botao("falar", E.estado === "ouvindo" ? "■" : "🎤", 10, 8, 62, 62, { ativo: E.estado === "ouvindo" }); j.botao("menu", "☰", 80, 8, 62, 62); j.botao("centro", "⟳", 150, 8, 62, 62); },
  aoBotao: id => { if (id === "falar") E.estado === "ouvindo" ? pararGravacao() : comecarGravacao(); else if (id === "menu") jDock.mostrar(!jDock.visivel); else recentralizar(); } });
jPalma.mostrar(false);

/* ============================================================ OFICINA (Homem de Ferro) */
const oficina = new THREE.Group(); oficina.visible = false; palco.add(oficina);
const MESA = new THREE.Vector3(0, 0.86, -0.95), RAIO_MESA = 0.85;
const tampoMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, cor: { value: AC } },
  vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform float t; uniform vec3 cor; varying vec2 vP;
    float hexd(vec2 p){ p = abs(p); return max(dot(p, normalize(vec2(1.,1.732))), p.x); }
    void main(){ vec2 p = vP * 16.; vec2 r = vec2(1.,1.732); vec2 h = r*.5;
      vec2 a = mod(p, r) - h; vec2 b = mod(p - h, r) - h; vec2 g = dot(a,a) < dot(b,b) ? a : b;
      float lin = smoothstep(.05,.0, .5 - hexd(g));
      float rr = length(vP); float borda = smoothstep(.85,.8,rr);
      float varre = smoothstep(.05,0.,abs(rr - mod(t*.3,.85)));
      float centro = smoothstep(.22,.0,rr);
      float aneis = smoothstep(.006,0.,abs(rr-.62)) + smoothstep(.004,0.,abs(rr-.7));
      float alfa = (.08 + lin*.3 + varre*.5 + centro*.35 + aneis*.6) * borda;
      gl_FragColor = vec4(cor*(.7+varre+centro), alfa); }`,
});
{
  const mesa = new THREE.Group(); mesa.position.copy(MESA); oficina.add(mesa);
  const corpo = new THREE.Mesh(new THREE.CylinderGeometry(RAIO_MESA - 0.02, 0.55, 0.84, 72, 1, true), new THREE.MeshBasicMaterial({ color: 0x08111c, transparent: true, opacity: 0.94, side: THREE.DoubleSide }));
  corpo.position.y = -0.42; mesa.add(corpo);
  for (const [r, y, o] of [[RAIO_MESA, 0.004, 1], [RAIO_MESA - 0.04, -0.03, 0.5], [0.55, -0.83, 0.6]]) {
    const a = new THREE.Mesh(new THREE.TorusGeometry(r, 0.007, 8, 160), new THREE.MeshBasicMaterial({ color: AC, transparent: true, opacity: o, blending: THREE.AdditiveBlending }));
    a.rotation.x = Math.PI / 2; a.position.y = y; mesa.add(a);
  }
  const tampo = new THREE.Mesh(new THREE.CircleGeometry(RAIO_MESA, 120), tampoMat); tampo.rotation.x = -Math.PI / 2; tampo.position.y = 0.003; mesa.add(tampo);
}
// luz do projetor (cone vindo do teto) + poeira flutuando
const luzMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, cor: { value: AC } },
  vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform float t; uniform vec3 cor; varying vec2 vU; void main(){ float a = pow(1.-vU.y, 1.3)*.10 + pow(vU.y, 6.)*.05;
    float faixas = .75 + .25*sin(vU.x*80. + t*.7); gl_FragColor = vec4(cor, a*faixas); }`,
});
const luz = new THREE.Mesh(new THREE.CylinderGeometry(0.25, RAIO_MESA, 2.2, 64, 1, true), luzMat);
luz.position.set(MESA.x, MESA.y + 1.1, MESA.z); oficina.add(luz);
const poeira = (() => {
  const n = 500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const r = Math.sqrt(Math.random()) * RAIO_MESA * 0.95, a = Math.random() * Math.PI * 2; pos.set([MESA.x + r * Math.cos(a), MESA.y + Math.random() * 2.1, MESA.z + r * Math.sin(a)], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ map: BRILHO, color: 0x9fe8ff, size: 0.012, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  oficina.add(p); return p;
})();
// parede holográfica em volta (a "garagem")
const paredeMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.BackSide, uniforms: { t: { value: 0 }, cor: { value: AC } },
  vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform float t; uniform vec3 cor; varying vec2 vU; void main(){
    float gx = smoothstep(.012,0.,abs(fract(vU.x*64.)-.5)-.488), gy = smoothstep(.02,0.,abs(fract(vU.y*14.)-.5)-.48);
    float varre = smoothstep(.03,0.,abs(vU.y - fract(t*.08)));
    float fade = smoothstep(0.,.15,vU.y)*smoothstep(1.,.6,vU.y);
    gl_FragColor = vec4(cor, (gx*.10 + gy*.07 + varre*.12)*fade); }`,
});
const parede = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 3.4, 96, 1, true), paredeMat); parede.position.y = 1.7; oficina.add(parede);
// anéis de status do PC em volta do holograma
function rotuloSprite(txt, cor = "#9fe8ff") {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64; const x = c.getContext("2d");
  x.font = `700 30px ${FONTE}`; x.fillStyle = cor; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(txt, 128, 32);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.scale.set(0.16, 0.04, 1); s.userData.c = c; return s;
}
function atualizarRotulo(s, txt, cor = "#9fe8ff") { const x = s.userData.c.getContext("2d"); x.clearRect(0, 0, 256, 64); x.font = `700 30px ${FONTE}`; x.fillStyle = cor; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(txt, 128, 32); s.material.map.needsUpdate = true; }
const anelStatus = [];
[["CPU", 0.52], ["RAM", 0.58], ["GPU", 0.64], ["DISCO", 0.7]].forEach(([rot, r], i) => {
  const fundo = new THREE.Mesh(new THREE.RingGeometry(r - 0.008, r + 0.008, 128), new THREE.MeshBasicMaterial({ color: AC, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
  fundo.rotation.x = -Math.PI / 2; fundo.position.set(MESA.x, MESA.y + 0.02 + i * 0.004, MESA.z); oficina.add(fundo);
  const barra = new THREE.Mesh(new THREE.RingGeometry(r - 0.012, r + 0.012, 128, 1, 0, 0.01), new THREE.MeshBasicMaterial({ color: AC, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  barra.rotation.x = -Math.PI / 2; barra.position.copy(fundo.position); barra.position.y += 0.001; oficina.add(barra);
  const th = (150 + i * 9) * Math.PI / 180;                          // cada rótulo num ponto diferente do seu anel (frente-esquerda)
  const lab = rotuloSprite(rot); lab.position.set(MESA.x + Math.cos(th) * r, MESA.y + 0.05, MESA.z + Math.sin(th) * r); oficina.add(lab);
  anelStatus.push({ rot, r, barra, lab, v: 0, alvo: 0 });
});
// holograma principal
const holo = new THREE.Group(); holo.position.set(MESA.x, MESA.y + 0.42, MESA.z); oficina.add(holo);
const holoMatSolido = new THREE.MeshBasicMaterial({ color: AC, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const holoMatLinha = new THREE.LineBasicMaterial({ color: 0xa8ecff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending });
let holoAlvo = null, pecas = [];
const mini = new THREE.Group(); holo.add(mini);
{
  const t1 = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.01, 12, 96), holoMatLinha.clone());
  const t2 = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 6, 6), holoMatSolido.clone());
  const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1), new THREE.MeshBasicMaterial({ color: AC, wireframe: true, transparent: true, opacity: .8 }));
  mini.add(t1, t2, s);
}
// separa o STL em peças (partes que não se tocam) para o efeito "explodir"
function separarPecas(geo) {
  const pos = geo.attributes.position, n = pos.count, chave = new Map(), idx = new Int32Array(n);
  let uniq = 0;
  for (let i = 0; i < n; i++) { const k = `${Math.round(pos.getX(i) * 1e3)},${Math.round(pos.getY(i) * 1e3)},${Math.round(pos.getZ(i) * 1e3)}`; let v = chave.get(k); if (v === undefined) { v = uniq++; chave.set(k, v); } idx[i] = v; }
  const pai = new Int32Array(uniq).map((_, i) => i), achar = a => { while (pai[a] !== a) { pai[a] = pai[pai[a]]; a = pai[a]; } return a; };
  for (let t = 0; t < n; t += 3) { const a = achar(idx[t]), b = achar(idx[t + 1]), c = achar(idx[t + 2]); pai[b] = a; pai[achar(c)] = a; }
  const grupos = new Map();
  for (let t = 0; t < n; t += 3) { const g = achar(idx[t]); if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(t); }
  if (grupos.size < 2 || grupos.size > 60) return null;
  return [...grupos.values()].map(tris => {
    const arr = new Float32Array(tris.length * 9);
    tris.forEach((t, k) => { for (let v = 0; v < 3; v++) arr.set([pos.getX(t + v), pos.getY(t + v), pos.getZ(t + v)], k * 9 + v * 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(arr, 3)); g.computeBoundingBox(); return g;
  });
}
async function carregarModelo(i, caminhoArq) {
  const n = (E.dados?.modelos || []).length;
  if (!caminhoArq && !n) { mini.visible = true; return; }
  let url;
  if (caminhoArq) url = "/api/modelo?caminho=" + q(caminhoArq);
  else { E.modeloI = ((i % n) + n) % n; url = "/api/modelo?i=" + E.modeloI; }
  try {
    const r = await api(url, undefined, true);
    const geo = new STLLoader().parse(await r.arrayBuffer());
    geo.computeBoundingBox(); const bb = geo.boundingBox, tam = new THREE.Vector3(), centro = new THREE.Vector3(); bb.getSize(tam); bb.getCenter(centro);
    geo.translate(-centro.x, -centro.y, -centro.z); geo.rotateX(-Math.PI / 2);
    const esc = 0.5 / Math.max(tam.x, tam.y, tam.z);
    holo.children.filter(o => o !== mini).forEach(o => { holo.remove(o); o.traverse(qq => qq.geometry?.dispose()); });
    const g = new THREE.Group(); g.scale.setScalar(esc); holo.add(g);
    let partes = separarPecas(geo); E.camadas = false;
    if (!partes) { partes = fatiar(geo, 6); E.camadas = !!partes; }      // peça única: vista explodida em camadas
    if (!partes) partes = [geo];
    const nP = partes.length;
    pecas = partes.map((pg, k) => {
      const grp = new THREE.Group();
      const solido = new THREE.Mesh(pg, holoMatSolido); grp.add(solido);
      grp.add(new THREE.LineSegments(new THREE.EdgesGeometry(pg, 28), holoMatLinha));
      const c = new THREE.Vector3(); pg.boundingBox.getCenter(c);
      grp.userData.dir = E.camadas ? new THREE.Vector3(0, (k - (nP - 1) / 2) / Math.max(1, (nP - 1) / 2) * 0.9, 0) : c.lengthSq() > 1e-6 ? c.clone().normalize() : new THREE.Vector3(0, 1, 0);
      grp.userData.solido = solido; g.add(grp); return grp;
    });
    holoAlvo = g; mini.visible = false; holo.rotation.set(0, 0, 0); holo.scale.setScalar(1);
    const nome = decodeURIComponent(r.headers.get("X-Nome") || "modelo").replace(/\.stl$/i, "");
    E.modeloNome = nome.replace(/-\d{8}-\d{4}$/, "").replace(/-/g, " ");
    E.modeloMed = `${fmt(tam.x)} × ${fmt(tam.y)} × ${fmt(tam.z)} mm · ` + (E.camadas ? `${pecas.length} camadas` : `${pecas.length} peça${pecas.length > 1 ? "s" : ""}`);
    E.explodir = E.explodirAlvo = 0; jModelo.sujo = true; G.giro = 0;
    prepararEtiquetas();
    holo.getWorldPosition(_tA); if (oficina.visible) { explosaoLuz(_tA, 120, AC, 0.5); som("abrir", _tA); }
  } catch (e) { console.warn(e); mini.visible = true; }
}
const jModelo = new Janela({ id: "modelo", larg: 0.5, alt: 0.24, fixa: true, semCab: true, pai: oficina,
  desenhar: (j, x, W, H) => {
    const n = (E.dados?.modelos || []).length;
    x.fillStyle = "rgb(92,214,255)"; x.font = `700 20px ${FONTE}`; espacado(x, "HOLODESK", 30, 40, 4);
    x.fillStyle = "#fff"; x.font = `600 28px ${FONTE}`; x.fillText(cortar(x, cap(E.modeloNome || (n ? "carregando…" : "Nenhum modelo 3D")), W - 60), 30, 82);
    x.fillStyle = "rgba(169,189,208,.95)"; x.font = `500 20px ${FONTE}`; x.fillText(cortar(x, n ? E.modeloMed : "Peça: “faz um modelo 3D de…”", W - 60), 30, 114);
    j.botao("ant", "◀", 26, 140, 70, 62); j.botao("prox", "▶", 104, 140, 70, 62);
    j.botao("explodir", E.explodirAlvo ? "Montar" : "Explodir", 182, 140, 150, 62, { ativo: !!E.explodirAlvo });
    j.botao("girar", E.girar ? "Girando" : "Parado", 340, 140, 160, 62, { ativo: E.girar });
  },
  aoBotao: id => {
    if (id === "ant") carregarModelo(E.modeloI - 1); else if (id === "prox") carregarModelo(E.modeloI + 1);
    else if (id === "explodir") { if (pecas.length < 2) avisar("Esse modelo não dá para separar."); else explodirModelo(!E.explodirAlvo); }
    else if (id === "girar") E.girar = !E.girar;
  } });
jModelo.mesh.position.set(0, MESA.y + 0.15, -0.46); jModelo.mesh.rotation.set(-0.8, 0, 0, "YXZ");

/* ---------- hologramas soltos (arquivos, projetos, janelas): agarre, estique para abrir, jogue para descartar */
const CARTOES = [];
class Cartao {
  constructor(o) {
    this.o = o; this.c = document.createElement("canvas"); this.c.width = 440; this.c.height = 280; this.x = this.c.getContext("2d");
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.127), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.mesh.userData.cartao = this; this.vel = new THREE.Vector3(); this.saindo = 0; this.base = new THREE.Vector3(); this.fase = Math.random() * 6;
    oficina.add(this.mesh); CARTOES.push(this); this.desenhar();
  }
  desenhar() {
    const { x, c } = this, o = this.o, W = c.width, H = c.height;
    x.clearRect(0, 0, W, H);
    x.fillStyle = "rgba(20,60,90,.55)"; caminho(x, 4, 4, W - 8, H - 8, 22); x.fill();
    x.strokeStyle = "rgba(140,230,255,.9)"; x.lineWidth = 3; caminho(x, 4, 4, W - 8, H - 8, 22); x.stroke();
    if (o.img) { const s = Math.min((W - 40) / o.img.width, (H - 100) / o.img.height); x.globalAlpha = .9; x.drawImage(o.img, (W - o.img.width * s) / 2, 18, o.img.width * s, o.img.height * s); x.globalAlpha = 1; }
    else { x.font = `400 84px ${FONTE}`; x.textAlign = "center"; x.fillStyle = "#fff"; x.fillText(o.icone, W / 2, 128); x.textAlign = "left"; }
    x.fillStyle = "rgba(4,12,20,.7)"; x.fillRect(8, H - 84, W - 16, 76);
    x.fillStyle = "rgb(140,230,255)"; x.font = `700 20px ${FONTE}`; x.fillText(o.tipoTxt.toUpperCase(), 24, H - 54);
    x.fillStyle = "#fff"; x.font = `600 26px ${FONTE}`; x.fillText(cortar(x, o.nome, W - 48), 24, H - 22);
    this.tex.needsUpdate = true;
  }
  abrir() {
    const o = this.o;
    if (o.tipo === "projeto") { abrirApp("projetos"); const j = APPS_J.projetos; setTimeout(() => j.aoBotao("p:" + o.id, j), 400); }
    else if (o.tipo === "janela") abrirEspelho(o.w);
    else abrirArquivo(o.it);
    this.flash = 1; som("abrir", this.mesh.getWorldPosition(new THREE.Vector3()));
  }
}
async function montarCartoes() {
  CARTOES.splice(0).forEach(c => { oficina.remove(c.mesh); c.tex.dispose(); });
  const itens = [];
  try { (await api("/api/recentes")).slice(0, 6).forEach(it => itens.push({ tipo: "arquivo", it, nome: it.nome, icone: ICONE[it.tipo] || "📎", tipoTxt: it.tipo === "stl" ? "modelo 3D" : it.tipo })); } catch (e) {}
  try { (await api("/api/projetos")).slice(0, 4).forEach(p => itens.push({ tipo: "projeto", id: p.id, nome: p.nome, icone: "📁", tipoTxt: "projeto" })); } catch (e) {}
  try { (await api("/api/janelas")).janelas.filter(w => !w.min && !w.jarvis).slice(0, 4).forEach(w => itens.push({ tipo: "janela", w, nome: w.titulo, icone: "🖥", tipoTxt: "janela do PC" })); } catch (e) {}
  // em arco à volta de quem está na mesa, nos dois lados
  itens.forEach((o, i) => {
    const c = new Cartao(o), lado = i % 2 ? 1 : -1, k = Math.floor(i / 2);
    const ang = lado * (0.95 + (k % 4) * 0.28), alt = 1.12 + (Math.floor(k / 4)) * 0.2 + (k % 2) * 0.08, r = 0.62;
    c.base.set(Math.sin(ang) * r, alt, -Math.cos(ang) * r * 0.9 - 0.12);
    c.mesh.position.copy(c.base); c.mesh.lookAt(0, alt, 0.1);
    if (o.tipo === "arquivo" && o.it.tipo === "imagem") carregarImagem(`/api/arquivo_bruto?larg=420&caminho=${q(o.it.caminho)}`).then(b => { o.img = b; c.desenhar(); }).catch(() => {});
    if (o.tipo === "janela") carregarImagem(`/api/janela_img?larg=420&h=${o.w.h}`).then(b => { o.img = b; c.desenhar(); }).catch(() => {});
  });
}

/* ---------- trocar de modo */
function mudarModo(m) {
  E.modo = m;
  const of = m === "oficina";
  oficina.visible = of;
  jSistema.mostrar(!of); jClima.mostrar(!of);
  if (of) { montarCartoes(); if (!holoAlvo) carregarModelo(0); iniciarBoot(); P.prox = 0; midiaT = 0; } else E.bootAlvo = 0;
  jConversa.mesh.position.set(0, of ? 1.9 : 1.42, of ? -2.1 : -1.66); jConversa.mesh.scale.setScalar(of ? 1.15 : 1);
  reator.position.copy(REATOR_POS[m]);
  scene.background = renderer.xr.isPresenting && sessaoAR ? null : of ? FUNDO_OFICINA : FUNDO;
  estrelas.visible = !of; chaoMat.uniforms.forca.value = of ? 0.45 : 1;
  posDock(); jDock.sujo = true; APPS_J.config && (APPS_J.config.sujo = true);
  avisar(of ? "Modo Oficina" : "Modo Escritório");
}

/* ============================================================ controles, mãos e mira */
const ray = new THREE.Raycaster();
const mira = [];
const tmpM = new THREE.Matrix4(), UM = new THREE.Vector3(1, 1, 1);
const NOMES_JUNTAS = ["wrist", "thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip", "index-finger-metacarpal", "index-finger-phalanx-proximal",
  "index-finger-phalanx-intermediate", "index-finger-phalanx-distal", "index-finger-tip", "middle-finger-metacarpal", "middle-finger-phalanx-proximal", "middle-finger-phalanx-intermediate",
  "middle-finger-phalanx-distal", "middle-finger-tip", "ring-finger-metacarpal", "ring-finger-phalanx-proximal", "ring-finger-phalanx-intermediate", "ring-finger-phalanx-distal",
  "ring-finger-tip", "pinky-finger-metacarpal", "pinky-finger-phalanx-proximal", "pinky-finger-phalanx-intermediate", "pinky-finger-phalanx-distal", "pinky-finger-tip"];
const CADEIAS = [["wrist", "thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"]].concat(
  ["index-finger", "middle-finger", "ring-finger", "pinky-finger"].map(f => ["wrist", f + "-metacarpal", f + "-phalanx-proximal", f + "-phalanx-intermediate", f + "-phalanx-distal", f + "-tip"]));
const OSSOS = CADEIAS.flatMap(c => c.slice(1).map((n, k) => [c[k], n]));
function criarMira(i) {
  const ctl = renderer.xr.getController(i);
  const linha = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
    new THREE.LineBasicMaterial({ color: AC, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending }));
  linha.scale.z = 3; ctl.add(linha);
  const ponto = new THREE.Sprite(new THREE.SpriteMaterial({ map: BRILHO, color: AC, transparent: true, blending: THREE.AdditiveBlending, depthTest: false }));
  ponto.scale.setScalar(0.035); ponto.visible = false; scene.add(ponto);
  const m = { i, ctl, linha, ponto, alvo: null, fonte: null, acao: null, falando: false, q0: new THREE.Quaternion(), h0: new THREE.Quaternion(), hist: [], pokeT: 0 };
  ctl.addEventListener("connected", e => { m.fonte = e.data; });
  ctl.addEventListener("disconnected", () => { m.fonte = null; });
  ctl.addEventListener("selectstart", () => apertar(m));
  ctl.addEventListener("selectend", () => soltar(m));
  ctl.addEventListener("squeezestart", () => apertar(m, true));
  ctl.addEventListener("squeezeend", () => soltar(m));
  rig.add(ctl); mira.push(m);
  const mao = renderer.xr.getHand(i); rig.add(mao);
  const juntas = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0065, 10, 8), new THREE.MeshBasicMaterial({ color: 0xbff0ff, transparent: true, opacity: 0.9 }), 25);
  juntas.frustumCulled = false; mao.add(juntas);
  const ossos = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: AC, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending }));
  ossos.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(OSSOS.length * 6), 3)); ossos.frustumCulled = false; mao.add(ossos);
  const dedo = new THREE.Sprite(new THREE.SpriteMaterial({ map: BRILHO, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthTest: false }));
  dedo.scale.setScalar(0.03); mao.add(dedo);
  Object.assign(m, { mao, juntas, ossos, dedo, toque: null, pokeZ: new Map() });
}
criarMira(0); criarMira(1);
const temMao = m => !!(m.fonte && m.fonte.hand && m.mao.joints && m.mao.joints["index-finger-tip"] && m.mao.joints.wrist && m.mao.joints.wrist.visible !== false);
const jt = (m, n) => m.mao.joints[n];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function pontoPinca(m, alvo = new THREE.Vector3()) {
  if (temMao(m)) { jt(m, "thumb-tip").getWorldPosition(_a); jt(m, "index-finger-tip").getWorldPosition(_b); return alvo.copy(_a).add(_b).multiplyScalar(0.5); }
  return m.ctl.getWorldPosition(alvo);
}
function atualizarMaos() {
  for (const m of mira) {
    const vis = temMao(m);
    m.juntas.visible = m.ossos.visible = m.dedo.visible = vis;
    if (!vis) { m.toque = null; continue; }
    const j = m.mao.joints;
    NOMES_JUNTAS.forEach((n, k) => { const o = j[n]; if (o) { tmpM.compose(o.position, o.quaternion, UM); m.juntas.setMatrixAt(k, tmpM); } });
    m.juntas.instanceMatrix.needsUpdate = true;
    const a = m.ossos.geometry.attributes.position;
    OSSOS.forEach(([x0, x1], k) => { const p0 = j[x0]?.position, p1 = j[x1]?.position; if (p0 && p1) { a.setXYZ(k * 2, p0.x, p0.y, p0.z); a.setXYZ(k * 2 + 1, p1.x, p1.y, p1.z); } });
    a.needsUpdate = true;
    m.dedo.position.copy(j["index-finger-tip"].position);
    const cor = m.falando ? 0xff8fa6 : m.acao && m.acao.tipo !== "falar" ? 0xffc861 : 0x9fe8ff;
    m.ossos.material.color.setHex(cor); m.juntas.material.color.setHex(cor);
    tocarComDedo(m);
  }
  menuPalma();
}
// tocar nos botões com a ponta do dedo
function tocarComDedo(m) {
  const agora = performance.now();
  jt(m, "index-finger-tip").getWorldPosition(_c);
  m.toque = null;
  for (const j of JANELAS) {
    if (!j.mesh.visible || !visivelNoMundo(j.mesh)) continue;
    const loc = j.mesh.worldToLocal(_c.clone());
    if (Math.abs(loc.x) > j.larg / 2 || Math.abs(loc.y) > j.alt / 2 || loc.z < -0.03 || loc.z > 0.07) { m.pokeZ.delete(j); continue; }
    const uv = { x: loc.x / j.larg + 0.5, y: loc.y / j.alt + 0.5 }, h = j.hit(uv);
    m.toque = { tipo: "janela", janela: j, hit: h, ponto: _c.clone() };
    const antes = m.pokeZ.get(j);
    if (antes != null && antes > 0.006 && loc.z <= 0.006 && agora - m.pokeT > 450) {
      m.pokeT = agora;
      if (h.zona === "botao") botaoClicado(j, h.id);
      else if (h.zona === "conteudo" && j.aoConteudo) j.aoConteudo(j, { tipo: "clique", px: h.px, py: h.py });
    }
    m.pokeZ.set(j, loc.z);
    break;
  }
}
function visivelNoMundo(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
const _v = new THREE.Vector3(), CAM = new THREE.Vector3();
function menuPalma() {
  const m = mira.find(q => q.fonte && q.fonte.handedness === "left" && temMao(q));
  if (!m) { jPalma.mesh.visible = false; return; }
  const w = jt(m, "wrist"), mid = jt(m, "middle-finger-metacarpal");
  _v.set(0, -1, 0).applyQuaternion(w.quaternion);
  const aberta = _v.y > 0.65 && !m.acao;
  if (aberta !== jPalma.mesh.visible) { jPalma.mesh.visible = aberta; jPalma.sujo = true; }
  if (!aberta) return;
  renderer.xr.getCamera().getWorldPosition(CAM);
  jPalma.mesh.position.copy(mid.position).addScaledVector(_v, 0.07);
  jPalma.mesh.lookAt(CAM);
}
// o que o raio está mirando
function mirar(origem, direcao) {
  ray.set(origem, direcao); ray.far = 8;
  const objs = [];
  for (const j of JANELAS) if (visivelNoMundo(j.mesh)) objs.push(j.mesh);
  if (oficina.visible) { for (const c of CARTOES) if (!c.saindo) objs.push(c.mesh); if (holoAlvo) holoAlvo.traverse(o => { if (o.isMesh) objs.push(o); }); if (portal.visible) objs.push(portal); }
  const hits = ray.intersectObjects(objs, false);
  for (const h of hits) {
    const j = h.object.userData.janela;
    if (j) return { tipo: "janela", janela: j, hit: j.hit(h.uv), ponto: h.point, dist: h.distance };
    const c = h.object.userData.cartao;
    if (c) return { tipo: "cartao", cartao: c, ponto: h.point, dist: h.distance };
    if (h.object.userData.portal) return { tipo: "portal", uv: h.uv, ponto: h.point, dist: h.distance };
    const peca = pecas.includes(h.object.parent) ? h.object.parent : null;
    return { tipo: "holo", peca, ponto: h.point, dist: h.distance };
  }
  return null;
}
function atualizarHover(alvos) {
  for (const j of JANELAS) {
    const a = alvos.find(a => a && a.tipo === "janela" && a.janela === j);
    const novo = a ? (a.hit.zona === "botao" ? a.hit.id : a.hit.zona === "titulo" ? "@titulo" : null) : null;
    if (j.hover !== novo) { j.hover = novo; j.sujo = true; if (novo && novo[0] !== "@" || novo === "@fechar") som("tick"); }
  }
}
function vibrar(f, ms) { for (const m of mira) { const g = m.fonte && m.fonte.gamepad; const a = g && g.hapticActuators && g.hapticActuators[0]; try { a && a.pulse(f, ms); } catch (e) {} } }

/* ---------- apertar / soltar (gatilho, aperto lateral ou pinça) */
function apertar(m, lateral) {
  if (m.toque && m.toque.hit.zona === "botao") return;              // o dedo está num botão: o toque resolve
  const pp = pontoPinca(m, new THREE.Vector3());
  // 1) mão/controle perto de um holograma solto: agarra direto
  if (oficina.visible) {
    let perto = null, dmin = temMao(m) ? 0.09 : 0.12;
    for (const c of CARTOES) { if (c.saindo) continue; const d = c.mesh.getWorldPosition(_a).distanceTo(pp); if (d < dmin) { dmin = d; perto = c; } }
    if (perto) return pegarCartao(m, perto, 0);
    if (holoAlvo && E.explodir > 0.5) {                                     // vista explodida: pinça perto de uma peça = pega a peça
      let pc = null, dm = 0.08;
      for (const p of pecas) { p.userData.solido.geometry.boundingBox.getCenter(_b); p.localToWorld(_b); const d = _b.distanceTo(pp); if (d < dm) { dm = d; pc = p; } }
      if (pc) return pegarPeca(m, pc, pp);
    }
    if (holoAlvo && holo.getWorldPosition(_a).distanceTo(pp) < 0.3 * Math.max(1, holo.scale.x)) return pegarHolo(m);
  }
  const a = m.alvo;
  if (a && a.tipo === "janela") {
    const j = a.janela, h = a.hit;
    if (h.zona === "botao") { botaoClicado(j, h.id); return; }
    if (h.zona === "titulo" || lateral) { if (j.fixa && j.id === "pergunta") return; return moverJanela(m, j, a); }
    if (h.zona === "conteudo") {
      if (j.aoConteudo) { m.acao = { tipo: "conteudo", janela: j, px0: h.px, py0: h.py, px: h.px, py: h.py, pyRol: h.py, rolado: 0 }; return; }
      if (j.rolavel) { m.acao = { tipo: "rolar", janela: j, py: h.py }; return; }
      m.acao = { tipo: "nada" }; return;
    }
  }
  if (a && a.tipo === "cartao") return pegarCartao(m, a.cartao, a.dist);
  if (a && a.tipo === "portal") { puxarDoPortal(m, a); return; }
  if (a && a.tipo === "holo" && a.peca && E.explodir > 0.5) return pegarPeca(m, a.peca, a.ponto, a.dist);
  if (a && a.tipo === "holo") return pegarHolo(m);
  if (lateral) return;
  m.falando = true; m.acao = { tipo: "falar" }; comecarGravacao();       // apontando para o nada: segurar = falar
}
function soltar(m) {
  const ac = m.acao; m.acao = null;
  if (m.falando) { m.falando = false; pararGravacao(); }
  if (!ac) return;
  if (ac.tipo === "cartao") soltarCartao(m, ac);
  if (ac.tipo === "holo") {
    const v = velocidade(m.hist);
    if (v.length() > 2.2 && !mira.some(q => q.acao && q.acao.tipo === "holo")) { jogarModelo(v); return; }        // jogou o modelo longe
    if (!mira.some(q => q.acao && q.acao.tipo === "holo")) E.girar = E.girarAntes ?? E.girar;
  }
  if (ac.tipo === "peca") { som("soltar", ac.peca.getWorldPosition(_a)); }
  if (ac.tipo === "mover") {
    const v = velocidade(m.hist), j = ac.janela;
    if (v.length() > 2.0 && !j.fixa) { dissolver(j.mesh, AC, 380, v); som("descartar", j.mesh.getWorldPosition(_a)); j.fechar(); }
    else som("soltar", j.mesh.getWorldPosition(_a));
  }
  if (ac.tipo === "conteudo") {
    const j = ac.janela, d = j.dados; d.arrasto = null; j.sujo = true;
    const moveu = Math.hypot(ac.px - ac.px0, ac.py - ac.py0);
    if (ac.rolado) return;
    if (moveu < 16) j.aoConteudo(j, { tipo: "clique", px: ac.px0, py: ac.py0 });
    else j.aoConteudo(j, { tipo: "arrastar", px: ac.px0, py: ac.py0, px2: ac.px, py2: ac.py });
  }
}
function velocidade(h) {
  const v = new THREE.Vector3(); if (!h || h.length < 3) return v;
  const a = h[0], b = h[h.length - 1], dt = (b.t - a.t) / 1000; if (dt > 0.01) v.copy(b.p).sub(a.p).divideScalar(dt); return v;
}
function pegarPeca(m, p, ponto, dist) {
  p.getWorldPosition(_a);
  m.acao = { tipo: "peca", peca: p, dist: dist || 0, perto: !dist, off: _a.clone().sub(ponto) };
  vibrar(0.45, 35); som("pegar", ponto); p.userData.solto = true;
}
function jogarModelo(v) {
  if (!holoAlvo) return;
  holo.getWorldPosition(_a); dissolver(holoAlvo, AC, 900, v); som("descartar", _a);
  holo.remove(holoAlvo); holoAlvo.traverse(o => o.geometry?.dispose()); holoAlvo = null; pecas = []; prepararEtiquetas();
  mini.visible = true; E.modeloNome = ""; E.modeloMed = ""; E.explodir = E.explodirAlvo = 0; E.girar = true; jModelo.sujo = true;
  avisar("Modelo guardado. Toque em ▶ para trazer de volta.");
}
function moverJanela(m, j, a) {
  if (j.mesh.parent !== scene) scene.attach(j.mesh);
  const o = new THREE.Vector3(), d = new THREE.Vector3(); raioDe(m, o, d);
  m.acao = { tipo: "mover", janela: j, dist: a.dist, off: j.mesh.position.clone().sub(a.ponto) }; m.hist = [];
  vibrar(0.3, 20); som("pegar", a.ponto);
}
function pegarCartao(m, c, dist) {
  const pp = pontoPinca(m, new THREE.Vector3());
  m.acao = { tipo: "cartao", cartao: c, dist: dist || 0, perto: !dist, off: c.mesh.getWorldPosition(new THREE.Vector3()).sub(pp), t0: performance.now(), p0: pp.clone(), escala0: c.mesh.scale.x };
  m.hist = []; c.preso = true; c.vel.set(0, 0, 0); vibrar(0.4, 30); if (!c.doPortal) som("pegar", pp);
}
function soltarCartao(m, ac) {
  const c = ac.cartao; c.preso = mira.some(q => q.acao && q.acao.cartao === c);
  if (c.preso) return;
  if (c.doPortal) { soltarDoPortal(c); return; }                                                     // veio da tela do PC
  // velocidade nos últimos ~100 ms
  const h = m.hist; let v = new THREE.Vector3();
  if (h.length > 2) { const a = h[0], b = h[h.length - 1]; const dt = (b.t - a.t) / 1000; if (dt > 0.01) v = b.p.clone().sub(a.p).divideScalar(dt); }
  const parado = performance.now() - ac.t0 < 350 && pontoPinca(m, _a).distanceTo(ac.p0) < 0.03;
  if (c.mesh.scale.x > 1.9) { c.abrir(); descartarCartao(c, new THREE.Vector3(0, 0.5, 0)); return; }   // esticou: abre
  if (v.length() > 1.5) { descartarCartao(c, v); vibrar(0.6, 50); return; }                              // jogou: descarta
  if (parado) { c.abrir(); return; }                                                                    // tocou: abre
  c.base.copy(c.mesh.position); c.vel.copy(v).multiplyScalar(0.3);
}
function descartarCartao(c, v, quieto) {
  c.saindo = 0.35; c.vel.copy(v.lengthSq() ? v : new THREE.Vector3(0, 1, 0));
  dissolver(c.mesh, AC, 260, c.vel); if (!quieto) som("descartar", c.mesh.getWorldPosition(new THREE.Vector3()));
}
function pegarHolo(m) { m.acao = { tipo: "holo" }; m.hist = []; m.q0.copy(quatMao(m)); m.h0.copy(holo.quaternion); E.girarAntes = E.girar; E.girar = false; G.giro = 0; vibrar(0.4, 40); som("pegar", holo.getWorldPosition(new THREE.Vector3())); }
function quatMao(m) { return temMao(m) ? jt(m, "wrist").quaternion : m.ctl.quaternion; }
function raioDe(m, o, d) { m.ctl.getWorldPosition(o); d.set(0, 0, -1).applyQuaternion(m.ctl.getWorldQuaternion(new THREE.Quaternion())); }
const qTmp = new THREE.Quaternion();
function atualizarAcoes(dt) {
  const agora = performance.now();
  const holoMaos = mira.filter(q => q.acao && q.acao.tipo === "holo");
  const porCartao = new Map(); mira.forEach(q => { if (q.acao && q.acao.tipo === "cartao") { const l = porCartao.get(q.acao.cartao) || []; l.push(q); porCartao.set(q.acao.cartao, l); } });
  for (const m of mira) {
    const ac = m.acao; if (!ac) continue;
    const o = new THREE.Vector3(), d = new THREE.Vector3(); raioDe(m, o, d);
    if (ac.tipo === "mover") {
      const alvo = o.clone().addScaledVector(d, ac.dist).add(ac.off);
      ac.janela.mesh.position.lerp(alvo, 0.5);
      olhoCam().getWorldPosition(CAM); ac.janela.mesh.lookAt(CAM.x, ac.janela.mesh.position.y, CAM.z);
      const g = m.fonte && m.fonte.gamepad;                  // alavanca: aproxima/afasta
      if (g && g.axes && g.axes.length >= 4 && Math.abs(g.axes[3]) > 0.25) ac.dist = THREE.MathUtils.clamp(ac.dist - g.axes[3] * dt * 0.8, 0.35, 4);
      m.hist.push({ t: agora, p: pontoPinca(m, new THREE.Vector3()) }); while (m.hist.length && agora - m.hist[0].t > 110) m.hist.shift();
    } else if (ac.tipo === "conteudo") {                      // arrastando o dedo/raio na janela do PC: rolar (ou selecionar)
      const j = ac.janela, plano = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(j.mesh.getWorldQuaternion(new THREE.Quaternion())), j.mesh.getWorldPosition(new THREE.Vector3()));
      const p = new THREE.Ray(o, d).intersectPlane(plano, new THREE.Vector3());
      if (p) {
        const loc = j.mesh.worldToLocal(p); ac.px = (loc.x / j.larg + 0.5) * j.W; ac.py = (0.5 - loc.y / j.alt) * j.H;
        if (j.dados.selecao || Math.abs(ac.px - ac.px0) > Math.abs(ac.py - ac.py0) * 1.5) { j.dados.arrasto = [ac.px0, ac.py0, ac.px, ac.py]; j.sujo = true; }
        else { const dy = ac.py - ac.pyRol; if (Math.abs(dy) > 60) { j.aoConteudo(j, { tipo: "rolar", px: ac.px0, py: ac.py0, d: dy < 0 ? 1 : -1 }); ac.pyRol = ac.py; ac.rolado++; } }
      }
    } else if (ac.tipo === "peca") {
      const p = ac.peca, alvo = ac.perto ? pontoPinca(m, new THREE.Vector3()).add(ac.off) : o.clone().addScaledVector(d, ac.dist);
      const loc = p.parent.worldToLocal(alvo.clone()); p.userData.solta = (p.userData.solta || p.position.clone()).lerp(loc, 0.6);
    } else if (ac.tipo === "rolar") {
      const j = ac.janela, plano = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(j.mesh.getWorldQuaternion(new THREE.Quaternion())), j.mesh.getWorldPosition(new THREE.Vector3()));
      const p = new THREE.Ray(o, d).intersectPlane(plano, new THREE.Vector3());
      if (p) { const loc = j.mesh.worldToLocal(p); const py = (0.5 - loc.y / j.alt) * j.H; j.rolar(ac.py - py); ac.py = py; }
    } else if (ac.tipo === "cartao") {
      const c = ac.cartao, maos = porCartao.get(c);
      if (maos.length === 2 && maos[0] === m) {                // duas mãos: esticar
        const pa = pontoPinca(maos[0], new THREE.Vector3()), pb = pontoPinca(maos[1], new THREE.Vector3()), dd = pa.distanceTo(pb);
        if (!c.d0) { c.d0 = dd; c.s0 = c.mesh.scale.x; }
        c.mesh.scale.setScalar(THREE.MathUtils.clamp(c.s0 * dd / Math.max(0.03, c.d0), 0.6, 2.6));
        c.mesh.position.lerp(pa.add(pb).multiplyScalar(0.5), 0.5);
      } else if (maos.length === 1) {
        c.d0 = null;
        const alvo = ac.perto ? pontoPinca(m, new THREE.Vector3()).add(ac.off) : o.clone().addScaledVector(d, ac.dist);
        c.mesh.position.lerp(alvo, 0.6);
        olhoCam().getWorldPosition(CAM); c.mesh.lookAt(CAM);
      }
      m.hist.push({ t: agora, p: c.mesh.position.clone() }); while (m.hist.length && agora - m.hist[0].t > 110) m.hist.shift();
    } else if (ac.tipo === "holo") {
      m.hist.push({ t: agora, p: pontoPinca(m, new THREE.Vector3()) }); while (m.hist.length && agora - m.hist[0].t > 110) m.hist.shift();
      if (holoMaos.length === 2) {                              // duas mãos: tamanho
        if (holoMaos[0] === m) { const pa = pontoPinca(holoMaos[0], new THREE.Vector3()), pb = pontoPinca(holoMaos[1], new THREE.Vector3()), dd = pa.distanceTo(pb);
          if (!holo.userData.d0) { holo.userData.d0 = dd; holo.userData.s0 = holo.scale.x; }
          holo.scale.setScalar(THREE.MathUtils.clamp(holo.userData.s0 * dd / Math.max(0.03, holo.userData.d0), 0.4, 3)); }
      } else {
        holo.userData.d0 = null;
        qTmp.copy(m.q0).invert().premultiply(quatMao(m));
        const eixo = new THREE.Vector3(qTmp.x, qTmp.y, qTmp.z), s = eixo.length();
        if (s > 1e-5) { const ang = 2 * Math.atan2(s, qTmp.w) * 2.2; eixo.normalize(); holo.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(eixo, ang)).multiply(m.h0); }
        const g = m.fonte && m.fonte.gamepad;
        if (g && g.axes && g.axes.length >= 4 && Math.abs(g.axes[3]) > 0.2) holo.scale.setScalar(THREE.MathUtils.clamp(holo.scale.x * (1 - g.axes[3] * 0.02), 0.4, 3));
      }
    }
  }
  if (!holoMaos.length) holo.userData.d0 = null;
  // alavanca com o raio sobre uma janela: rolar (ou rolar a janela do PC no espelho)
  for (const m of mira) {
    if (m.acao) continue;
    const g = m.fonte && m.fonte.gamepad, a = m.alvo;
    if (!g || !g.axes || g.axes.length < 4 || Math.abs(g.axes[3]) < 0.3 || !a || a.tipo !== "janela") continue;
    const j = a.janela;
    if (j.aoConteudo && a.hit.zona === "conteudo") { if (!j._rolT || agora - j._rolT > 250) { j._rolT = agora; j.aoConteudo(j, { tipo: "rolar", px: a.hit.px, py: a.hit.py, d: Math.sign(g.axes[3]) }); } }
    else j.rolar(g.axes[3] * dt * 900);
  }
}
function recentralizar() {
  const cam = olhoCam(), pos = new THREE.Vector3(), dir = new THREE.Vector3(); cam.getWorldPosition(pos); cam.getWorldDirection(dir);
  palco.position.set(pos.x, 0, pos.z); palco.rotation.y = Math.atan2(-dir.x, -dir.z); palco.updateMatrixWorld(true);
}


/* ============================================================ OFICINA 3 — a cena: sons, partículas, sala, portal do PC, gestos */

/* ---------- sons de interface (sintetizados na hora, sem arquivos) */
let ultimoTick = 0;
function som(tipo, pos) {
  if (!ac || ac.state !== "running") return;
  const t0 = ac.currentTime + 0.005, saida = ac.createGain(); saida.gain.value = 0.2;
  if (pos) {
    const pn = ac.createPanner(); pn.panningModel = "HRTF"; pn.distanceModel = "inverse"; pn.refDistance = 0.7; pn.rolloffFactor = 0.8;
    if (pn.positionX) { pn.positionX.value = pos.x; pn.positionY.value = pos.y; pn.positionZ.value = pos.z; } else pn.setPosition(pos.x, pos.y, pos.z);
    saida.connect(pn); pn.connect(ac.destination);
  } else saida.connect(ac.destination);
  const osc = (forma, f0, f1, dur, vol, atraso = 0) => {
    const o = ac.createOscillator(), g = ac.createGain(), a = t0 + atraso;
    o.type = forma; o.frequency.setValueAtTime(f0, a); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), a + dur);
    g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(vol, a + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, a + dur);
    o.connect(g); g.connect(saida); o.start(a); o.stop(a + dur + 0.05);
  };
  const ruido = (dur, f0, f1, vol, atraso = 0) => {
    const n = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), a = t0 + atraso;
    s.buffer = b; f.type = "bandpass"; f.Q.value = 1.4; f.frequency.setValueAtTime(f0, a); f.frequency.exponentialRampToValueAtTime(f1, a + dur);
    g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(vol, a + dur * 0.15); g.gain.exponentialRampToValueAtTime(0.0001, a + dur);
    s.connect(f); f.connect(g); g.connect(saida); s.start(a); s.stop(a + dur + 0.05);
  };
  switch (tipo) {
    case "tick": { const agora = performance.now(); if (agora - ultimoTick < 70) return; ultimoTick = agora; osc("sine", 2600, 1900, 0.035, 0.18); break; }
    case "tecla": osc("square", 1900, 1500, 0.028, 0.1); break;
    case "pegar": osc("sine", 520, 1040, 0.13, 0.45); ruido(0.16, 900, 3200, 0.2); break;
    case "soltar": osc("sine", 880, 520, 0.11, 0.3); break;
    case "abrir": osc("triangle", 660, 660, 0.12, 0.35); osc("triangle", 990, 990, 0.22, 0.3, 0.08); ruido(0.3, 2000, 6000, 0.08); break;
    case "descartar": ruido(0.5, 3200, 260, 0.55); osc("sawtooth", 420, 55, 0.38, 0.12); break;
    case "explodir": ruido(0.7, 260, 4200, 0.4); osc("sine", 170, 700, 0.55, 0.3); osc("triangle", 1400, 2100, 0.4, 0.08, 0.15); break;
    case "montar": ruido(0.55, 4200, 260, 0.3); osc("sine", 700, 170, 0.5, 0.3); osc("triangle", 1200, 1200, 0.12, 0.15, 0.45); break;
    case "boot": osc("sine", 90, 880, 1.8, 0.32); osc("triangle", 180, 1760, 1.8, 0.1, 0.12); ruido(1.6, 160, 7000, 0.12); osc("sine", 1320, 1320, 0.5, 0.18, 1.7); break;
    case "puxar": ruido(0.4, 500, 2600, 0.32); osc("sine", 280, 620, 0.32, 0.28); break;
    case "erro": osc("square", 320, 240, 0.18, 0.15); osc("square", 240, 180, 0.2, 0.12, 0.12); break;
  }
}
// a voz do Jarvis sai do reator (som espacial); o "ouvido" acompanha a sua cabeça
let vozPanner = null;
const _ou1 = new THREE.Vector3(), _ou2 = new THREE.Vector3();
function atualizarOuvido() {
  if (!ac) return;
  const cam = olhoCam(); cam.getWorldPosition(_ou1); cam.getWorldDirection(_ou2);
  const L = ac.listener;
  if (L.positionX) { L.positionX.value = _ou1.x; L.positionY.value = _ou1.y; L.positionZ.value = _ou1.z; L.forwardX.value = _ou2.x; L.forwardY.value = _ou2.y; L.forwardZ.value = _ou2.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
  else if (L.setPosition) { L.setPosition(_ou1.x, _ou1.y, _ou1.z); L.setOrientation(_ou2.x, _ou2.y, _ou2.z, 0, 1, 0); }
  if (vozPanner) { reator.getWorldPosition(_ou1); if (vozPanner.positionX) { vozPanner.positionX.value = _ou1.x; vozPanner.positionY.value = _ou1.y; vozPanner.positionZ.value = _ou1.z; } else vozPanner.setPosition(_ou1.x, _ou1.y, _ou1.z); }
}
function saidaVoz() {
  if (!vozPanner && ac && analisador) {
    vozPanner = ac.createPanner(); vozPanner.panningModel = "HRTF"; vozPanner.distanceModel = "inverse"; vozPanner.refDistance = 1.6; vozPanner.rolloffFactor = 0.5;
    vozPanner.connect(analisador);
  }
  return renderer.xr.isPresenting && vozPanner ? vozPanner : analisador;
}

/* ---------- partículas (o holograma se desfaz em luz) */
const PART_N = 3000;
const partPos = new Float32Array(PART_N * 3).fill(-999), partCor = new Float32Array(PART_N * 3), partBase = new Float32Array(PART_N * 3);
const partVel = new Float32Array(PART_N * 3), partVida = new Float32Array(PART_N);
let partI = 0, partVivas = 0;
const partGeo = new THREE.BufferGeometry();
partGeo.setAttribute("position", new THREE.BufferAttribute(partPos, 3)); partGeo.setAttribute("color", new THREE.BufferAttribute(partCor, 3));
const particulas = new THREE.Points(partGeo, new THREE.PointsMaterial({ map: BRILHO, size: 0.016, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
particulas.frustumCulled = false; scene.add(particulas);
function faisca(p, v, cor, vida = 1) {
  const i = partI; partI = (partI + 1) % PART_N;
  partPos.set([p.x, p.y, p.z], i * 3); partVel.set([v.x, v.y, v.z], i * 3);
  partBase.set([cor.r, cor.g, cor.b], i * 3); partVida[i] = vida; partVivas = PART_N;
}
const _fv = new THREE.Vector3(), _fp = new THREE.Vector3(), _tA = new THREE.Vector3(), _tB = new THREE.Vector3(), _tC = new THREE.Vector3();
function explosaoLuz(centro, n = 160, cor = AC, forca = 0.6, dir = null) {
  for (let k = 0; k < n; k++) {
    _fv.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(forca * (0.25 + Math.random() * 0.75));
    if (dir) _fv.addScaledVector(dir, 0.35);
    _fp.copy(centro).add(_tA.set((Math.random() - .5) * 0.05, (Math.random() - .5) * 0.05, (Math.random() - .5) * 0.05));
    faisca(_fp, _fv, cor, 0.6 + Math.random() * 0.7);
  }
}
// desfaz um objeto: pega pontos da superfície dele (no mundo) e solta como faíscas
function dissolver(obj, cor = AC, n = 420, vel = null) {
  const malhas = []; obj.updateMatrixWorld(true); obj.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position) malhas.push(o); });
  if (!malhas.length) return;
  const porMalha = Math.max(20, Math.floor(n / malhas.length));
  for (const m of malhas) {
    const pos = m.geometry.attributes.position, idx = m.geometry.index, tris = (idx ? idx.count : pos.count) / 3;
    for (let k = 0; k < porMalha; k++) {
      const t = Math.floor(Math.random() * tris), ia = idx ? idx.getX(t * 3) : t * 3, ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      _tA.fromBufferAttribute(pos, ia); _tB.fromBufferAttribute(pos, ib); _tC.fromBufferAttribute(pos, ic);
      let u = Math.random(), w = Math.random(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
      _fp.copy(_tA).addScaledVector(_tB.sub(_tA), u).addScaledVector(_tC.sub(_tA), w).applyMatrix4(m.matrixWorld);
      _fv.set(Math.random() - .5, Math.random() - .2, Math.random() - .5).multiplyScalar(0.35);
      if (vel) _fv.addScaledVector(vel, 0.25);
      faisca(_fp, _fv, cor, 0.5 + Math.random() * 0.8);
    }
  }
}
function atualizarParticulas(dt) {
  if (!partVivas) return;
  let vivas = 0;
  const amort = Math.max(0, 1 - dt * 1.6);
  for (let i = 0; i < PART_N; i++) {
    if (partVida[i] <= 0) continue;
    partVida[i] -= dt * 0.85; const j = i * 3;
    if (partVida[i] <= 0) { partPos[j + 1] = -999; partCor[j] = partCor[j + 1] = partCor[j + 2] = 0; continue; }
    vivas++;
    partPos[j] += partVel[j] * dt; partPos[j + 1] += partVel[j + 1] * dt; partPos[j + 2] += partVel[j + 2] * dt;
    partVel[j] *= amort; partVel[j + 1] = partVel[j + 1] * amort + dt * 0.06; partVel[j + 2] *= amort;
    const f = Math.min(1, partVida[i] * 1.4);
    partCor[j] = partBase[j] * f; partCor[j + 1] = partBase[j + 1] * f; partCor[j + 2] = partBase[j + 2] * f;
  }
  partGeo.attributes.position.needsUpdate = true; partGeo.attributes.color.needsUpdate = true;
  partVivas = vivas;
}

/* ---------- a sala: painéis flutuando, globo de rede, feixes de luz, scanner do modelo */
const sala = new THREE.Group(); oficina.add(sala);
const PAINEIS = [];
class PainelAmb {
  constructor(id, titulo, ang, alt, larg = 0.62, desenhar) {
    this.id = id; this.titulo = titulo; this.desenhar = desenhar;
    this.c = document.createElement("canvas"); this.c.width = 640; this.c.height = Math.round(640 * 0.62); this.x = this.c.getContext("2d");
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(larg, larg * 0.62), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const r = 2.15; this.mesh.position.set(Math.sin(ang) * r, alt, MESA.z - Math.cos(ang) * r * 0.85 + 0.4);
    this.mesh.lookAt(0, alt - 0.1, 0.2); this.base = this.mesh.position.clone(); this.fase = Math.random() * 6;
    sala.add(this.mesh); PAINEIS.push(this);
  }
  render(t) {
    const { x, c } = this, W = c.width, H = c.height;
    x.clearRect(0, 0, W, H);
    x.strokeStyle = "rgba(92,214,255,.55)"; x.lineWidth = 2; caminho(x, 6, 6, W - 12, H - 12, 18); x.stroke();
    x.fillStyle = "rgba(20,70,110,.22)"; caminho(x, 6, 6, W - 12, H - 12, 18); x.fill();
    x.fillStyle = "rgb(140,230,255)"; x.font = `700 22px ${FONTE}`; espacado(x, this.titulo, 26, 40, 5);
    x.fillStyle = "rgba(92,214,255,.5)"; x.fillRect(26, 52, W - 52, 2);
    const ss = Math.floor(t * 2) % 2; x.fillStyle = ss ? "rgba(140,230,255,.9)" : "rgba(140,230,255,.3)"; x.beginPath(); x.arc(W - 34, 33, 6, 0, Math.PI * 2); x.fill();
    try { this.desenhar(x, W, H, t); } catch (e) {}
    this.tex.needsUpdate = true;
  }
}
const grafico = (x, vals, x0, y0, w, h, cor) => {
  if (vals.length < 2) return;
  x.strokeStyle = cor; x.lineWidth = 3; x.beginPath();
  vals.forEach((v, i) => { const px = x0 + i / (vals.length - 1) * w, py = y0 + h - Math.min(100, v) / 100 * h; i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke();
  x.lineTo(x0 + w, y0 + h); x.lineTo(x0, y0 + h); x.closePath(); x.fillStyle = cor.replace("rgb", "rgba").replace(")", ",.12)"); x.fill();
};
new PainelAmb("diag", "DIAGNÓSTICO DO PC", -0.62, 1.95, 0.6, (x, W, H) => {
  if (SOLO) { x.fillStyle = "#e8f3ff"; x.font = `600 30px ${FONTE}`; x.fillText("PC desligado", 30, 120); x.fillStyle = "rgba(169,189,208,.95)"; x.font = `500 21px ${FONTE}`;
    quebrar(x, "Modo independente: o Jarvis está rodando no próprio óculos e pensa pelo Gemini.", W - 60, 4).forEach((l, k) => x.fillText(l, 30, 166 + k * 30)); return; }
  const s = (E.dados || {}).sistema || {};
  grafico(x, E.historicoCpu, 30, 80, W - 60, 150, "rgb(92,214,255)");
  x.font = `600 26px ${FONTE}`; x.fillStyle = "#e8f3ff";
  [["CPU", s.cpu], ["RAM", s.ram], ["GPU", s.gpu ? s.gpu.uso : null], ["DISCO", s.disco]].forEach(([r, v], i) => {
    const bx = 30 + i * (W - 60) / 4; x.fillStyle = "rgba(169,189,208,.9)"; x.font = `600 18px ${FONTE}`; x.fillText(r, bx, H - 64);
    x.fillStyle = v > 85 ? "#ff8a9a" : "#e8f3ff"; x.font = `700 34px ${FONTE}`; x.fillText(v == null ? "—" : Math.round(v) + "%", bx, H - 28);
  });
});
new PainelAmb("codigo", "PROCESSAMENTO", 0.62, 1.95, 0.6, (x, W, H, t) => {
  const txt = (E.respTxt || E.pensamento || ((E.dados || {}).conversa || []).slice(-1).map(m => m.texto).join(" ") || "aguardando comando…").replace(/\s+/g, " ");
  x.font = `400 19px ui-monospace, Consolas, monospace`; x.fillStyle = "rgba(190,240,255,.9)";
  const ls = quebrar(x, txt, W - 70, 40); const ini = Math.max(0, ls.length - 11);
  ls.slice(ini).forEach((l, k) => { x.fillStyle = `rgba(190,240,255,${0.35 + 0.65 * (k + 1) / 11})`; x.fillText(l, 34, 90 + k * 26); });
  if (Math.floor(t * 3) % 2) { x.fillStyle = "rgb(92,214,255)"; x.fillRect(34, 90 + Math.min(10, ls.length - ini) * 26 - 18, 12, 22); }
});
new PainelAmb("audio", "VOZ · ÁUDIO", 1.15, 1.42, 0.5, (x, W, H, t) => {
  const n = 40, bw = (W - 60) / n;
  for (let i = 0; i < n; i++) {
    let v = E.estado === "falando" && analisador ? espectro[2 + i * 2] / 255 : E.estado === "ouvindo" ? E.nivel * (0.4 + 0.6 * Math.abs(Math.sin(i * 1.7 + t * 9))) : 0.04 + 0.03 * Math.sin(i * 0.5 + t * 2);
    if (E.midia && E.midia.titulo && E.estado !== "falando") v = Math.max(v, 0.15 + 0.35 * Math.abs(Math.sin(i * 0.9 + t * 5.3) * Math.cos(i * 0.31 + t * 2.1)));
    const h = Math.max(4, v * (H - 120));
    x.fillStyle = `rgba(92,214,255,${0.4 + v * 0.6})`; x.fillRect(30 + i * bw, H - 40 - h, bw - 4, h);
  }
  x.fillStyle = "rgba(169,189,208,.9)"; x.font = `500 20px ${FONTE}`;
  x.fillText(E.estado === "falando" ? "Jarvis falando" : E.estado === "ouvindo" ? "Ouvindo você" : E.midia && E.midia.titulo ? cortar(x, "♫ " + E.midia.titulo, W - 60) : "Em espera", 30, 86);
});
new PainelAmb("modelo", "PROJETO NA MESA", 1.72, 1.5, 0.5, (x, W, H, t) => {
  x.fillStyle = "#fff"; x.font = `600 30px ${FONTE}`; x.fillText(cortar(x, cap(E.modeloNome || "Nenhum modelo"), W - 60), 30, 100);
  x.fillStyle = "rgba(169,189,208,.95)"; x.font = `500 20px ${FONTE}`; x.fillText(cortar(x, E.modeloMed || "Peça: “faz um modelo 3D de…”", W - 60), 30, 136);
  x.strokeStyle = "rgba(92,214,255,.7)"; x.lineWidth = 2; const cx = W / 2, cy = H - 90, r = 52;
  for (let k = 0; k < 6; k++) { const a = t * 0.8 + k * Math.PI / 3; x.beginPath(); x.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.5); x.lineTo(cx + Math.cos(a + Math.PI / 3) * r, cy + Math.sin(a + Math.PI / 3) * r * 0.5); x.stroke(); x.beginPath(); x.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.5); x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.5 - 50); x.stroke(); }
  x.fillStyle = "rgba(140,230,255,.95)"; x.font = `700 18px ${FONTE}`; x.fillText(E.explodirAlvo ? "VISTA EXPLODIDA" : "MONTADO", 30, H - 26);
});
new PainelAmb("clima", "AMBIENTE", 2.45, 1.7, 0.55, (x, W, H) => {
  const c = (E.dados || {}).clima || {};
  x.fillStyle = "#fff"; x.font = `700 64px ${FONTE}`; x.fillText(c.temp != null ? Math.round(c.temp) + "°" : "—", 30, 150);
  x.font = `500 24px ${FONTE}`; x.fillStyle = "rgba(216,232,246,.95)"; x.fillText(cortar(x, c.cidade || "", W - 60), 30, 196); x.fillText(cortar(x, c.desc || "", W - 60), 30, 230);
  const hora = new Date(); x.fillStyle = "rgb(140,230,255)"; x.font = `700 42px ${FONTE}`; x.textAlign = "right"; x.fillText(hora.toTimeString().slice(0, 5), W - 30, 150); x.textAlign = "left";
});
new PainelAmb("rede", "LINK COM O PC", -2.45, 1.7, 0.55, (x, W, H, t) => {
  x.strokeStyle = "rgba(92,214,255,.85)"; x.lineWidth = 2.5;
  for (let k = 0; k < 3; k++) { x.beginPath(); for (let i = 0; i <= 120; i++) { const px = 30 + i / 120 * (W - 60), py = 150 + k * 46 + Math.sin(i * 0.18 + t * (3 + k) + k) * (14 - k * 3) * (E.estado === "pronto" ? 0.5 : 1.4); i ? x.lineTo(px, py) : x.moveTo(px, py); } x.globalAlpha = 1 - k * 0.28; x.stroke(); }
  x.globalAlpha = 1; x.fillStyle = "rgba(216,232,246,.95)"; x.font = `500 22px ${FONTE}`;
  x.fillText(cortar(x, SOLO ? (usarIaLocal() ? "Óculos · IA dentro do óculos" : navigator.onLine ? "Óculos · Gemini pela internet" : "Óculos · sem internet") : `${((E.dados || {}).sistema || {}).pc || "PC"} · ${E.erro ? "sem resposta" : "conectado"}`, W - 60), 30, H - 30);
});
let painelI = 0;
// globo de rede (girando ao lado da mesa)
const globo = new THREE.Group(); globo.position.set(-0.95, 1.12, MESA.z - 0.75); sala.add(globo);
globo.add(new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(0.17, 24, 14)), new THREE.LineBasicMaterial({ color: AC, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false })));
{
  const n = 70, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, s = Math.sqrt(1 - u * u); p.set([0.172 * s * Math.cos(a), 0.172 * u, 0.172 * s * Math.sin(a)], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  globo.add(new THREE.Points(g, new THREE.PointsMaterial({ map: BRILHO, color: 0xffffff, size: 0.02, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  const anel = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.002, 6, 96), new THREE.MeshBasicMaterial({ color: AC, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending }));
  anel.rotation.x = Math.PI / 2.3; globo.add(anel);
}
// feixes de luz em volta e o anel do teto
const feixeMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, cor: { value: AC } },
  vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform float t; uniform vec3 cor; varying vec2 vU; void main(){ float a = (1. - abs(vU.x - .5) * 2.); a = pow(a, 3.) * (.10 + .05 * sin(t * 1.3 + vU.y * 9.)) * smoothstep(0., .25, vU.y) * smoothstep(1., .7, vU.y); gl_FragColor = vec4(cor, a); }` });
for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + 0.2; const f = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 3.2), feixeMat); f.position.set(Math.sin(a) * 3.05, 1.6, MESA.z + Math.cos(a) * 3.05); f.lookAt(0, 1.6, MESA.z); sala.add(f); }
const anelTeto = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.006, 8, 160), new THREE.MeshBasicMaterial({ color: AC, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending }));
anelTeto.rotation.x = Math.PI / 2; anelTeto.position.set(MESA.x, 3.05, MESA.z); sala.add(anelTeto);
// scanner que passa pelo modelo
const scanner = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.0035, 6, 128), new THREE.MeshBasicMaterial({ color: 0xbff0ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
scanner.rotation.x = Math.PI / 2; oficina.add(scanner);
// visualizador de áudio em volta da mesa (voz do Jarvis e música)
const VIS_N = 72;
const visMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 1, 0.012), new THREE.MeshBasicMaterial({ color: AC, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }), VIS_N);
visMesh.frustumCulled = false; oficina.add(visMesh);
const visAlt = new Float32Array(VIS_N);
function atualizarVisualizador(t, dt) {
  const tocando = E.midia && E.midia.titulo, falando = E.estado === "falando" && analisador;
  for (let i = 0; i < VIS_N; i++) {
    let alvo = 0.004;
    if (falando) alvo = (espectro[2 + (i % 36)] / 255) * 0.16;
    else if (tocando) alvo = 0.02 + 0.1 * Math.abs(Math.sin(i * 0.37 + t * 4.7) * Math.cos(i * 0.13 - t * 2.3));
    visAlt[i] += (alvo - visAlt[i]) * Math.min(1, dt * 12);
    const a = i / VIS_N * Math.PI * 2, r = RAIO_MESA + 0.035, h = Math.max(0.004, visAlt[i] * E.boot);
    tmpM.compose(_tA.set(MESA.x + Math.cos(a) * r, MESA.y + h / 2 + 0.005, MESA.z + Math.sin(a) * r), qTmp.setFromAxisAngle(_tB.set(0, 1, 0), -a), _tC.set(1, h, 1));
    visMesh.setMatrixAt(i, tmpM);
  }
  visMesh.instanceMatrix.needsUpdate = true;
}
// letreiro de inicialização
const letreiro = rotuloSprite("OFICINA ONLINE"); letreiro.scale.set(0.8, 0.2, 1); letreiro.position.set(MESA.x, MESA.y + 0.78, MESA.z + 0.35); letreiro.material.opacity = 0; letreiro.material.depthTest = false; letreiro.renderOrder = 20; oficina.add(letreiro);
E.boot = 0; E.bootAlvo = 0;
function iniciarBoot() { E.boot = 0; E.bootAlvo = 1; E.bootT0 = performance.now(); som("boot"); setTimeout(() => explosaoLuz(_tA.set(MESA.x, MESA.y + 0.05, MESA.z), 260, AC, 1.1), 250); }
function animarSala(t, dt) {
  E.boot += (E.bootAlvo - E.boot) * Math.min(1, dt * 1.4);
  const b = E.boot, ease = 1 - Math.pow(1 - b, 3);
  sala.scale.set(1, Math.max(0.001, ease), 1);
  PAINEIS.forEach((p, k) => { const s = THREE.MathUtils.clamp(b * 1.6 - k * 0.09, 0.001, 1); p.mesh.scale.set(s, s, 1); p.mesh.position.y = p.base.y + Math.sin(t * 0.7 + p.fase) * 0.012; });
  const tb = (performance.now() - (E.bootT0 || -1e9)) / 1000;                 // letreiro: aparece e some em ~3 s
  letreiro.material.opacity = tb < 0.3 ? tb / 0.3 : tb < 2.2 ? 1 : Math.max(0, 1 - (tb - 2.2) / 0.8);
  globo.rotation.y += dt * 0.35; anelTeto.rotation.z += dt * 0.05; feixeMat.uniforms.t.value = t;
  // um painel por quadro (leve para o Quest)
  if (PAINEIS.length) { PAINEIS[painelI % PAINEIS.length].render(t); painelI++; }
  // scanner sobe e desce pelo modelo
  if (holoAlvo) { const f = (t * 0.35) % 1, y = Math.sin(f * Math.PI * 2) * 0.24 * holo.scale.x; scanner.position.set(holo.position.x, holo.position.y + y, holo.position.z); scanner.scale.setScalar(holo.scale.x * (1 + E.explodir * 0.6)); scanner.material.opacity = 0.35 + 0.25 * Math.cos(f * Math.PI * 4); }
  else scanner.material.opacity = 0;
  atualizarVisualizador(t, dt);
}

/* ---------- explodir de verdade: etiquetas, linhas até o centro, peças soltas, camadas */
const etiquetas = new THREE.Group(); oficina.add(etiquetas);
const linhasMat = new THREE.LineBasicMaterial({ color: AC, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
let linhasExp = null;
function prepararEtiquetas() {
  etiquetas.children.slice().forEach(s => { etiquetas.remove(s); s.material.map.dispose(); s.material.dispose(); });
  if (linhasExp) { oficina.remove(linhasExp); linhasExp.geometry.dispose(); linhasExp = null; }
  if (pecas.length < 2) return;
  pecas.slice(0, 16).forEach((p, i) => {
    const bb = p.userData.solido.geometry.boundingBox, tam = new THREE.Vector3(); bb.getSize(tam);
    const esc = holoAlvo ? 1 / holoAlvo.scale.x : 1;
    const s = rotuloSprite(`${E.camadas ? "CAMADA" : "PEÇA"} ${i + 1} · ${fmt(Math.max(tam.x, tam.y, tam.z))} mm`); s.scale.set(0.16, 0.04, 1); s.material.opacity = 0; s.renderOrder = 1; etiquetas.add(s); p.userData.etiqueta = s;
  });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(Math.min(16, pecas.length) * 6), 3));
  linhasExp = new THREE.LineSegments(g, linhasMat); linhasExp.frustumCulled = false; oficina.add(linhasExp);
}
const _ce = new THREE.Vector3(), _cc = new THREE.Vector3();
function atualizarEtiquetas() {
  const vis = E.explodir > 0.05 && pecas.length > 1 && holoAlvo;
  linhasMat.opacity = vis ? E.explodir * 0.55 : 0;
  if (!vis) { etiquetas.children.forEach(s => s.material.opacity = 0); return; }
  holo.getWorldPosition(_cc);
  const a = linhasExp && linhasExp.geometry.attributes.position;
  pecas.slice(0, 16).forEach((p, i) => {
    p.userData.solido.geometry.boundingBox.getCenter(_ce); p.localToWorld(_ce);
    const s = p.userData.etiqueta; if (s) { s.position.copy(_ce).y += 0.045; s.material.opacity = Math.min(1, E.explodir * 1.3); }
    if (a) { a.setXYZ(i * 2, _cc.x, _cc.y, _cc.z); a.setXYZ(i * 2 + 1, _ce.x, _ce.y, _ce.z); }
  });
  if (a) a.needsUpdate = true;
}
// modelo de uma peça só: corta em camadas (para a vista explodida funcionar com qualquer modelo)
function fatiar(geo, n = 6) {
  const pos = geo.attributes.position, tris = pos.count / 3;
  if (tris > 300000 || tris < 12) return null;
  let ymin = Infinity, ymax = -Infinity; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < ymin) ymin = y; if (y > ymax) ymax = y; }
  const faixas = Array.from({ length: n }, () => []);
  for (let t = 0; t < tris; t++) { const y = (pos.getY(t * 3) + pos.getY(t * 3 + 1) + pos.getY(t * 3 + 2)) / 3; faixas[Math.min(n - 1, Math.floor((y - ymin) / (ymax - ymin + 1e-9) * n))].push(t); }
  const out = faixas.filter(f => f.length).map(f => { const arr = new Float32Array(f.length * 9); f.forEach((t, k) => { for (let v = 0; v < 3; v++) arr.set([pos.getX(t * 3 + v), pos.getY(t * 3 + v), pos.getZ(t * 3 + v)], k * 9 + v * 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(arr, 3)); g.computeBoundingBox(); return g; });
  return out.length > 1 ? out : null;
}
function explodirModelo(on) {
  if (!holoAlvo) return;
  if (!!E.explodirAlvo === on) return;
  E.explodirAlvo = on ? 1 : 0; if (!on) pecas.forEach(p => { p.userData.solta = null; }); jModelo.sujo = true;
  holo.getWorldPosition(_tA); som(on ? "explodir" : "montar", _tA); explosaoLuz(_tA, on ? 140 : 70, AC, on ? 0.7 : 0.35);
}

/* ---------- gestos de mão perto do holograma: abrir as mãos = explodir, juntar = montar, tapa = girar */
const G = { d: null, dv: 0, t: 0, giro: 0 };
const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _hc = new THREE.Vector3();
function palma(m, alvo) { return jt(m, "middle-finger-metacarpal").getWorldPosition(alvo); }
function pincando(m) { jt(m, "thumb-tip").getWorldPosition(_tB); jt(m, "index-finger-tip").getWorldPosition(_tC); return _tB.distanceTo(_tC) < 0.035; }
function gestosMaos(dt, agora) {
  if (!holoAlvo || !oficina.visible) return;
  holo.getWorldPosition(_hc);
  const maos = mira.filter(m => temMao(m) && !m.acao && !pincando(m));
  // tapa: mão aberta passando de lado perto do modelo -> gira com inércia
  for (const m of maos) {
    palma(m, _pa); const ant = m.palmaAnt; m.palmaAnt = (m.palmaAnt || new THREE.Vector3()).copy(_pa);
    if (!ant || dt <= 0) continue;
    const dist = _pa.distanceTo(_hc); if (dist > 0.38 * Math.max(1, holo.scale.x)) continue;
    const v = _pa.clone().sub(ant).divideScalar(dt); _tA.copy(_pa).sub(_hc); _tA.y = 0; if (_tA.lengthSq() < 1e-4) continue;
    const tang = _tB.set(-_tA.z, 0, _tA.x).normalize(), vt = v.dot(tang);
    if (Math.abs(vt) > 0.55) { G.giro = THREE.MathUtils.clamp(G.giro - vt * 2.2 * dt * 8, -6, 6); }
  }
  // duas mãos abertas perto do modelo: afastar rápido = explodir; aproximar = montar
  if (maos.length === 2) {
    palma(maos[0], _pa); palma(maos[1], _pb);
    const perto = _pa.distanceTo(_hc) < 0.55 && _pb.distanceTo(_hc) < 0.55, d = _pa.distanceTo(_pb);
    if (perto && G.d != null && dt > 0) {
      G.dv = G.dv * 0.6 + ((d - G.d) / dt) * 0.4;
      if (agora - G.t > 900) {
        if (G.dv > 0.75 && d > 0.3 && !E.explodirAlvo) { explodirModelo(true); G.t = agora; vibrar(0.6, 60); }
        else if (G.dv < -0.75 && d < 0.26 && E.explodirAlvo) { explodirModelo(false); G.t = agora; vibrar(0.5, 50); }
      }
    }
    G.d = perto ? d : null;
  } else G.d = null;
}

/* ---------- PORTAL DO PC: a tela do computador ao vivo numa parede curva; pince uma janela e puxe para o ar */
const PORTAL_R = 1.55, PORTAL_H = 0.95, PORTAL_T0 = Math.PI * 1.25, PORTAL_TL = Math.PI * 0.34;     // à sua esquerda
const portalC = document.createElement("canvas"); portalC.width = 1600; portalC.height = 880;
const portalX = portalC.getContext("2d"), portalTex = new THREE.CanvasTexture(portalC); portalTex.colorSpace = THREE.SRGBColorSpace;
portalTex.wrapS = THREE.RepeatWrapping; portalTex.repeat.x = -1; portalTex.offset.x = 1;      // visto por dentro: desespelha
const portal = new THREE.Mesh(new THREE.CylinderGeometry(PORTAL_R, PORTAL_R, PORTAL_H, 64, 1, true, PORTAL_T0, PORTAL_TL),
  new THREE.MeshBasicMaterial({ map: portalTex, transparent: true, side: THREE.BackSide, depthWrite: false }));
portal.position.set(0, 1.5, 0.05); portal.userData.portal = true; oficina.add(portal);
const portalMoldura = new THREE.Mesh(new THREE.CylinderGeometry(PORTAL_R + 0.01, PORTAL_R + 0.01, PORTAL_H + 0.05, 64, 1, true, PORTAL_T0 - 0.02, PORTAL_TL + 0.04),
  new THREE.MeshBasicMaterial({ color: AC, transparent: true, opacity: 0.07, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending }));
portalMoldura.position.copy(portal.position); oficina.add(portalMoldura);
const P = { img: null, area: null, janelas: [], hover: null, prox: 0, proxJ: 0, ocupado: false, erro: "" };
function portalUV(uv) { return { u: 1 - uv.x, v: 1 - uv.y }; }      // (o repeat -1 espelhou a textura; o uv da batida não)
function janelaNoPortal(uv) {
  if (!P.area) return null;
  const { u, v } = portalUV(uv), [ax, ay, aw, ah] = P.area, sx = ax + u * aw, sy = ay + v * ah;
  return P.janelas.find(w => !w.min && !w.jarvis && sx >= w.x && sx <= w.x + w.larg && sy >= w.y && sy <= w.y + w.alt) || null;   // (a lista vem de cima para baixo)
}
function desenharPortal() {
  const x = portalX, W = portalC.width, H = portalC.height;
  x.clearRect(0, 0, W, H);
  x.fillStyle = "rgba(4,14,24,.85)"; x.fillRect(0, 0, W, H);
  if (P.img) { x.globalAlpha = 0.92; x.drawImage(P.img, 0, 0, W, H); x.globalAlpha = 1; x.fillStyle = "rgba(20,80,120,.18)"; x.fillRect(0, 0, W, H); }
  else { x.fillStyle = "rgba(169,189,208,.9)"; x.font = `500 34px ${FONTE}`; x.textAlign = "center"; x.fillText(P.erro || "Conectando à tela do PC…", W / 2, H / 2); x.textAlign = "left"; }
  // linhas de varredura
  x.fillStyle = "rgba(140,230,255,.05)"; for (let y = 0; y < H; y += 6) x.fillRect(0, y, W, 2);
  if (P.area) {
    const [ax, ay, aw, ah] = P.area, kx = W / aw, ky = H / ah;
    for (const w of P.janelas) {
      if (w.min || w.jarvis) continue;
      const rx = (w.x - ax) * kx, ry = (w.y - ay) * ky, rw = w.larg * kx, rh = w.alt * ky, hv = P.hover && P.hover.h === w.h;
      x.strokeStyle = hv ? "rgba(255,255,255,.95)" : "rgba(92,214,255,.5)"; x.lineWidth = hv ? 6 : 2; x.strokeRect(rx, ry, rw, rh);
      if (hv) { x.fillStyle = "rgba(92,214,255,.16)"; x.fillRect(rx, ry, rw, rh); x.fillStyle = "rgba(4,14,24,.85)"; x.fillRect(rx, ry, Math.min(rw, 620), 54);
        x.fillStyle = "#fff"; x.font = `600 28px ${FONTE}`; x.fillText(cortar(x, "✋ Pince e puxe · " + w.titulo, Math.min(rw, 620) - 24), rx + 14, ry + 37); }
    }
  }
  x.strokeStyle = "rgba(140,230,255,.9)"; x.lineWidth = 6; x.strokeRect(3, 3, W - 6, H - 6);
  x.fillStyle = "rgba(4,14,24,.8)"; x.fillRect(0, 0, 360, 48); x.fillStyle = "rgb(140,230,255)"; x.font = `700 24px ${FONTE}`; espacado(x, "TELA DO PC · AO VIVO", 18, 33, 3);
  portalTex.needsUpdate = true;
}
async function atualizarPortal() {
  if (SOLO || !oficina.visible || !portal.visible || P.ocupado) return;
  const agora = performance.now(); if (agora < P.prox) return;
  P.ocupado = true;
  try {
    if (agora > P.proxJ) { const r = await api("/api/janelas"); P.janelas = r.janelas || []; P.proxJ = agora + 2500; }
    const r = await api("/api/tela?larg=1600", undefined, true), area = r.headers.get("X-Area"), b = await r.blob();
    if (b.size) { const novo = await createImageBitmap(b), velho = P.img; P.img = novo; P.area = area ? area.split(",").map(Number) : null; P.erro = ""; velho && velho.close && velho.close(); }
    else P.erro = "A tela do PC não está disponível";
  } catch (e) { P.erro = e.message; }
  desenharPortal(); P.ocupado = false; P.prox = performance.now() + 1100;
}
// recorte de uma janela da foto da tela (vira a miniatura do holograma que você puxa)
function recortePortal(w) {
  if (!P.img || !P.area) return null;
  const [ax, ay, aw, ah] = P.area, kx = P.img.width / aw, ky = P.img.height / ah;
  const c = document.createElement("canvas"); c.width = 420; c.height = Math.max(60, Math.round(420 * w.alt / w.larg));
  c.getContext("2d").drawImage(P.img, (w.x - ax) * kx, (w.y - ay) * ky, w.larg * kx, w.alt * ky, 0, 0, c.width, c.height);
  return c;
}
function puxarDoPortal(m, a) {
  const w = janelaNoPortal(a.uv);
  if (!w) { avisar("Pince uma janela na tela do PC para puxar"); som("erro"); return false; }
  const c = new Cartao({ tipo: "janela", w, nome: w.titulo, icone: "🖥", tipoTxt: "janela do PC", img: recortePortal(w) });
  c.doPortal = true; c.mesh.position.copy(a.ponto); oficina.worldToLocal(c.mesh.position); c.base.copy(c.mesh.position);
  olhoCam().getWorldPosition(CAM); c.mesh.lookAt(CAM);
  if (m) pegarCartao(m, c, a.dist);
  som("puxar", a.ponto); explosaoLuz(a.ponto, 60, AC, 0.4);
  return c;
}
// soltou um holograma que veio do portal: longe da parede = vira a janela ao vivo ali mesmo
function soltarDoPortal(c) {
  const p = c.mesh.getWorldPosition(new THREE.Vector3()), dParede = PORTAL_R - Math.hypot(p.x - portal.position.x, p.z - portal.position.z);
  if (dParede < 0.22) { descartarCartao(c, new THREE.Vector3(0, 0, 0), true); return; }
  const j = abrirEspelho(c.o.w); scene.attach(j.mesh); j.mesh.position.copy(p); olhoCam().getWorldPosition(CAM); j.mesh.lookAt(CAM.x, p.y, CAM.z);
  j.mesh.scale.setScalar(0.2); j.crescer = 1;
  som("abrir", p); explosaoLuz(p, 90, AC, 0.5);
  c.saindo = 0.01; c.mesh.visible = false;
}

/* ---------- TECLADO holográfico (para digitar nas janelas do PC) */
const LINHAS_TEC = [["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "⌫"], ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "´"], ["a", "s", "d", "f", "g", "h", "j", "k", "l", "ç", "⏎"],
  ["⇧", "z", "x", "c", "v", "b", "n", "m", ",", ".", "?"], ["áé", "@", "espaço", "-", "←", "→", "✕"]];
const ACENTOS = { a: "á", e: "é", i: "í", o: "ó", u: "ú", c: "ç", "1": "ã", "2": "õ", "3": "â", "4": "ê", "5": "ô", "6": "à", "7": "!", "8": ":", "9": "(", "0": ")" };
let jTeclado = null;
function abrirTeclado(esp) {
  if (!jTeclado) {
    jTeclado = new Janela({ id: "teclado", titulo: "Teclado", larg: 1.02, alt: 0.44, pai: scene, dados: { buf: "", shift: false, acento: false },
      desenhar: (j, x, W, H) => {
        const d = j.dados, kh = (H - 40) / 5 - 8;
        LINHAS_TEC.forEach((linha, r) => {
          const pesos = linha.map(k => k === "espaço" ? 5 : k.length > 1 ? 1.5 : 1), soma = pesos.reduce((a, b) => a + b, 0), un = (W - 50 - (linha.length - 1) * 8) / soma;
          let bx = 25;
          linha.forEach((k, i) => {
            const bw = pesos[i] * un; let rot = k;
            if (k.length === 1 && /[a-zç]/.test(k)) rot = d.acento && ACENTOS[k] ? ACENTOS[k] : d.shift ? k.toUpperCase() : k;
            else if (/^[0-9]$/.test(k) && d.acento) rot = ACENTOS[k];
            j.botao("k:" + k, rot, bx, 14 + r * (kh + 8), bw, kh, { raio: 12, fonte: k.length > 2 ? 20 : 28, ativo: (k === "⇧" && d.shift) || (k === "áé" && d.acento), perigo: k === "✕" });
            bx += bw + 8;
          });
        });
      },
      aoBotao: (id, j) => {
        const k = id.slice(2), d = j.dados; som("tecla");
        const enviar = () => { if (!d.buf || !d.alvo) return; const t = d.buf; d.buf = ""; api("/api/janela_acao", { h: d.alvo.dados.w.h, acao: "digitar", texto: t }).then(() => { d.alvo.prox = 0; }).catch(e => avisar(e.message)); };
        const tecla = nome => { enviar(); d.alvo && api("/api/janela_acao", { h: d.alvo.dados.w.h, acao: "tecla", texto: nome }).then(() => { d.alvo.prox = 0; }).catch(e => avisar(e.message)); };
        if (k === "✕") { enviar(); j.fechar(); return; }
        if (k === "⇧") { d.shift = !d.shift; return; }
        if (k === "áé") { d.acento = !d.acento; return; }
        if (k === "⌫") return tecla("apagar");
        if (k === "⏎") return tecla("enter");
        if (k === "←") return tecla("esquerda");
        if (k === "→") return tecla("direita");
        let ch = k === "espaço" ? " " : k;
        if (/^[a-zç]$/.test(k)) ch = d.acento && ACENTOS[k] ? ACENTOS[k] : k;
        else if (/^[0-9]$/.test(k) && d.acento) ch = ACENTOS[k];
        if (d.shift) { ch = ch.toUpperCase(); d.shift = false; }
        d.buf += ch; clearTimeout(d.tm); d.tm = setTimeout(enviar, 220);
      } });
  }
  jTeclado.dados.alvo = esp; jTeclado.titulo = "Teclado · " + esp.dados.w.titulo; jTeclado.sujo = true;
  // logo abaixo da janela, inclinado como um teclado de mesa
  const p = esp.mesh.getWorldPosition(new THREE.Vector3()); olhoCam().getWorldPosition(CAM);
  const paraMim = CAM.clone().sub(p); paraMim.y = 0; paraMim.normalize();
  jTeclado.mostrar(true); scene.attach(jTeclado.mesh);
  jTeclado.mesh.position.copy(p).addScaledVector(paraMim, 0.3); jTeclado.mesh.position.y = Math.max(0.85, Math.min(CAM.y - 0.42, p.y - esp.alt * esp.mesh.scale.y / 2 - 0.12));
  jTeclado.mesh.lookAt(CAM.x, jTeclado.mesh.position.y, CAM.z); jTeclado.mesh.rotateX(-0.55);      // de frente para você, inclinado como na mesa
  vibrar(0.4, 40);
}

/* ---------- MÚSICA (controla o que toca no PC: Spotify, YouTube…) */
E.midia = null;
CRIAR.musica = () => {
  const j = new Janela({ id: "musica", titulo: "Música", larg: 0.86, alt: 0.56, pai: scene,
    desenhar: (j, x, W, H) => {
      const m = E.midia || {};
      x.fillStyle = "rgb(140,230,255)"; x.font = `700 19px ${FONTE}`; espacado(x, m.titulo ? "TOCANDO AGORA" + (m.app ? " · " + m.app.toUpperCase() : "") : "NADA TOCANDO", 36, 40, 3);
      x.fillStyle = "#fff"; x.font = `600 32px ${FONTE}`; quebrar(x, m.titulo || "Peça uma música ou toque ▶", W - 80, 2).forEach((l, k) => x.fillText(l, 36, 88 + k * 40));
      const by = 170, bw = 120;
      j.botao("anterior", "⏮", W / 2 - bw * 1.5 - 20, by, bw, 84, { fonte: 38 }); j.botao("tocar_pausar", "⏯", W / 2 - bw / 2, by, bw, 84, { fonte: 38, ativo: !!m.titulo }); j.botao("proxima", "⏭", W / 2 + bw / 2 + 20, by, bw, 84, { fonte: 38 });
      const vy = by + 108;
      j.botao("vol_menos", "🔉", 36, vy, 90, 60, { fonte: 26 });
      x.fillStyle = "rgba(92,214,255,.15)"; caminho(x, 140, vy + 24, W - 340, 12, 6); x.fill();
      if (m.volume != null) { x.fillStyle = m.mudo ? "rgba(255,130,150,.8)" : "rgb(92,214,255)"; caminho(x, 140, vy + 24, (W - 340) * m.volume / 100, 12, 6); x.fill(); x.fillStyle = "rgba(169,189,208,.95)"; x.font = `500 18px ${FONTE}`; x.fillText(m.mudo ? "mudo" : m.volume + "%", 140, vy + 62); }
      j.botao("vol_mais", "🔊", W - 190, vy, 90, 60, { fonte: 26 }); j.botao("mudo", "🔇", W - 92, vy, 60, 60, { fonte: 22, ativo: !!m.mudo });
      const py = vy + 84;
      j.botao("pedir", E.prefixoFala ? "■ Diga a música…" : "🎤 Pedir música", 36, py, 280, 64, { fonte: 24, ativo: !!E.prefixoFala });
      [["Lo-fi", "lo-fi para estudar"], ["Rock", "rock clássico"], ["Trilhas", "trilhas sonoras épicas de filmes"]].forEach(([rot, busca], i) => j.botao("b:" + busca, rot, 330 + i * 150, py, 140, 64, { fonte: 22 }));
    },
    aoBotao: (id, j) => {
      if (id === "pedir") { if (E.prefixoFala) { pararGravacao(); } else { E.prefixoFala = "toca "; comecarGravacao(); } return; }
      if (id.startsWith("b:")) { enviarTexto("toca " + id.slice(2)); avisar("Pedindo: " + id.slice(2)); setTimeout(() => j.abrir(), 4000); return; }
      api("/api/midia", { acao: id }).then(() => setTimeout(() => j.abrir(), 500)).catch(e => avisar(e.message));
    } });
  j.abrir = async () => { try { E.midia = await api("/api/midia"); } catch (e) {} j.sujo = true; };
  let tm = 0; j.atualizar = () => { if (j.visivel && performance.now() - tm > 3000) { tm = performance.now(); j.abrir(); } };
  return j;
};
// mesmo sem a janela aberta, o visualizador sabe se está tocando
let midiaT = 0;
function vigiarMidia() { if (SOLO) return; if (performance.now() - midiaT > 6000 && oficina.visible) { midiaT = performance.now(); api("/api/midia").then(m => { E.midia = m; }).catch(() => {}); } }

/* ============================================================ voz: gravar (WAV 16 kHz) e tocar */
let ac = null, micro = null, proc = null, gravando = [], taxa = 48000, analisador = null;
async function prepararAudio() {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === "suspended") await ac.resume();
  if (!micro) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      micro = ac.createMediaStreamSource(stream); taxa = ac.sampleRate;
      proc = ac.createScriptProcessor(4096, 1, 1);
      proc.onaudioprocess = ev => {
        if (E.estado !== "ouvindo") return;
        const d = ev.inputBuffer.getChannelData(0); gravando.push(new Float32Array(d));
        let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * d[i]; E.nivel = Math.min(1, Math.sqrt(s / (d.length / 4)) * 6); jConversa.sujo = true;
      };
      micro.connect(proc); const mudo = ac.createGain(); mudo.gain.value = 0; proc.connect(mudo); mudo.connect(ac.destination);
    } catch (e) { E.erro = "Sem microfone: permita o microfone para este site."; jConversa.sujo = true; }
  }
  if (!analisador) { analisador = ac.createAnalyser(); analisador.fftSize = 256; analisador.connect(ac.destination); }
}
async function comecarGravacao() {
  if (E.estado === "ouvindo" || E.estado === "entendendo") return;
  await prepararAudio(); if (!micro) return;
  pararVoz(true);
  gravando = []; E.erro = ""; E.ouvido = ""; E.estado = "ouvindo"; jConversa.sujo = true; vibrar(0.5, 40);
  $("#micBtn")?.classList.add("ativo");
}
async function pararGravacao() {
  if (E.estado !== "ouvindo") return;
  $("#micBtn")?.classList.remove("ativo");
  const ditado = E.ditando; E.ditando = null;
  const prefixo = E.prefixoFala || ""; E.prefixoFala = ""; APPS_J.musica && (APPS_J.musica.sujo = true);
  E.estado = "entendendo"; E.nivel = 0; jConversa.sujo = true; vibrar(0.3, 30);
  const total = gravando.reduce((s, b) => s + b.length, 0);
  if (total < taxa * 0.35) { E.estado = "pronto"; jConversa.sujo = true; ditado && (ditado.sujo = true); return; }
  const junto = new Float32Array(total); let o = 0; for (const b of gravando) { junto.set(b, o); o += b.length; }
  try {
    const r = await api("/api/ouvir", { audio: "data:audio/wav;base64," + b64(paraWav(junto, taxa, 16000)) });
    const texto = (r.texto || "").trim();
    if (!texto) { E.estado = "pronto"; E.erro = "Não entendi. Tente de novo."; jConversa.sujo = true; return; }
    if (ditado) { E.estado = "pronto"; await api("/api/janela_acao", { h: ditado.dados.w.h, acao: "digitar", texto }).then(() => avisar("Digitado no PC")).catch(e => avisar(e.message)); ditado.prox = 0; ditado.sujo = true; return; }
    enviarTexto(prefixo + texto);
    if (prefixo) setTimeout(() => APPS_J.musica && APPS_J.musica.abrir(), 5000);
  } catch (e) { E.estado = "pronto"; E.erro = e.message; jConversa.sujo = true; }
}
async function enviarTexto(texto) {
  E.ouvido = texto; E.estado = "pensando"; E.erro = ""; E.pensamento = ""; E.etapas = []; E.conversaLocal = [{ papel: "user", texto }]; jConversa.sujo = true;
  try {
    const r = await api("/api/falar", { texto, voz: true });
    if (r.modo === "eventos") return;                       // dentro do VR: a resposta e a voz chegam pelos eventos
    E.conversaLocal = []; await atualizarEstado();
    if (r.audio && E.vozLigada) filaVoz.push({ audio: r.audio }), tocarFila(); else E.estado = "pronto";
    (r.cartoes || []).forEach(tratarCartao);
  } catch (e) { E.estado = "pronto"; E.erro = e.message; }
  jConversa.sujo = true;
}
// fila de falas: pede o áudio das próximas frases enquanto toca a atual
const filaVoz = []; let tocando = null, gerFala = 0;
function falarFrase(texto, persona) {
  if (!E.vozLigada) return;
  const item = { texto, audio: null }; filaVoz.push(item);
  item.prom = api("/api/voz", { texto, persona: persona || "jarvis" }).then(r => { item.audio = r.audio; }).catch(() => { item.audio = ""; });
  tocarFila();
}
async function tocarFila() {
  if (tocando) return;
  const g = gerFala;
  while (filaVoz.length && g === gerFala) {
    const it = filaVoz[0];
    if (it.prom) await it.prom;
    if (g !== gerFala) break;
    filaVoz.shift();
    if (!it.audio) continue;
    try {
      await prepararAudio();
      const buf = await ac.decodeAudioData(await (await fetch(it.audio)).arrayBuffer());
      if (g !== gerFala) break;
      await new Promise(res => {
        const s = tocando = ac.createBufferSource(); s.buffer = buf; s.connect(saidaVoz());
        s.onended = () => { tocando = null; res(); };
        E.estado = "falando"; jConversa.sujo = true; s.start();
      });
    } catch (e) { tocando = null; }
  }
  tocando = null;
  if (E.estado === "falando") { E.estado = "pronto"; jConversa.sujo = true; }
}
function pararVoz(limpar) { gerFala++; if (limpar) filaVoz.length = 0; try { tocando && tocando.stop(); } catch (e) {} tocando = null; }
function paraWav(f32, de, para) {
  const k = de / para, n = Math.floor(f32.length / k), pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) { const a = Math.floor(i * k), b = Math.min(f32.length, Math.floor((i + 1) * k)); let s = 0; for (let j = a; j < b; j++) s += f32[j]; const v = s / Math.max(1, b - a); pcm[i] = Math.max(-1, Math.min(1, v)) * 32767; }
  const buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, para, true); dv.setUint32(28, para * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, n * 2, true);
  new Int16Array(buf, 44).set(pcm); return new Uint8Array(buf);
}
function b64(u8) { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
const espectro = new Uint8Array(128);
function avisar(t) { E.aviso = t; E.avisoAte = Date.now() + 4000; jConversa.sujo = true; }

/* ============================================================ eventos do PC (ao vivo) */
const d0 = () => E.dados || {};
function tratarCartao(c) {
  if (!c) return;
  if (c.tipo === "modelo3d" && c.stl) { carregarModelo(null, c.stl); if (E.modo !== "oficina") mudarModo("oficina"); }
  else if (c.tipo === "imagem" && c.caminho) api("/api/arquivo?caminho=" + q(c.caminho)).then(info => criarVisualizador(info).colocarNaFrente(0.95, 0.2, 0.05)).catch(() => {});
  else if (c.tipo === "projeto" && c.pasta) { abrirApp("arquivos"); APPS_J.arquivos.ir(c.pasta); }
  else if (c.tipo === "clima" || c.tipo === "mare") { jClima.mostrar(true); }
}
function tratarEvento(ev) {
  switch (ev.t) {
    case "usuario": E.conversaLocal = []; E.respTxt = ""; E.pensamento = ""; E.etapas = []; atualizarEstado(); break;
    case "resposta_inicio": E.respTxt = ""; break;
    case "resposta": if (ev.texto) { E.respTxt += ev.texto; E.pensamento = ""; } if (ev.fim) { setTimeout(() => { E.respTxt = ""; atualizarEstado(); }, 300); if (!filaVoz.length && !tocando && E.estado === "pensando") E.estado = "pronto"; } break;
    case "pensamento": E.pensamento = (E.pensamento + (ev.texto || "")).slice(-1500); break;
    case "etapa": { const i = E.etapas.findIndex(e => e.id === ev.id); if (i >= 0) E.etapas[i] = { ...E.etapas[i], ...ev }; else E.etapas.push(ev); E.etapas = E.etapas.slice(-20); break; }
    case "cartao": tratarCartao(ev.cartao); break;
    case "toast": avisar(ev.texto || ""); break;
    case "confirmar": perguntar(ev.pergunta || "Posso?", ev.detalhe || "", [["sim", "Sim"], ["nao", "Não"]], r => api("/api/confirmar", { id: ev.id, sim: r === "sim" }).catch(() => {}), ev.id); break;
    case "confirmar_fim": if (jPergunta && jPergunta.dados.idConf === ev.id) { descartarJanela(jPergunta); jPergunta = null; } break;
    case "estado": if ((ev.estado === "pensando" || ev.estado === "trabalhando") && E.estado === "pronto") E.estado = "pensando"; break;
    case "fala": falarFrase(ev.texto, ev.persona); break;
    case "persona": E.persona = ev.persona; break;
    case "ultron": E.ultron = !!ev.ativo; E.persona = E.ultron ? "ultron" : "jarvis"; avisar(E.ultron ? "ULTRON ASSUMIU O CONTROLE" : "Jarvis de volta ao controle"); break;
    case "projeto_atual": case "nova_conversa": atualizarEstado(); break;
    case "vr_liberado": E.assumido = false; avisar("O Jarvis voltou para o PC."); break;
  }
  jConversa.sujo = true; APPS_J.atividade && (APPS_J.atividade.sujo = true);
}
async function lacoEventos() {
  while (true) {
    try { const r = await api(`/api/eventos?desde=${E.seq}&espera=20`); if (r.seq < E.seq) E.seq = 0; for (const ev of r.eventos) tratarEvento(ev); E.seq = r.seq; }
    catch (e) { await sleep(2500); }
  }
}

/* ============================================================ dados do PC (a cada 2 s) */
let modelosAntes = "";
async function atualizarEstado() {
  try {
    const d = await api("/api/estado");
    if (E.seq === 0) E.seq = d.seq || 0;
    E.dados = d; E.assumido = !!d.assumido;
    if (d.sistema && d.sistema.cpu != null) { E.historicoCpu.push(d.sistema.cpu); if (E.historicoCpu.length > 60) E.historicoCpu.shift(); }
    const ms = (d.modelos || []).join("|");
    if (ms !== modelosAntes) { modelosAntes = ms; if (E.modo === "oficina" || holoAlvo) carregarModelo(0); }
    const s = d.sistema || {};
    anelStatus.forEach(a => { a.alvo = (a.rot === "CPU" ? s.cpu : a.rot === "RAM" ? s.ram : a.rot === "GPU" ? (s.gpu ? s.gpu.uso : 0) : s.disco) || 0; atualizarRotulo(a.lab, `${a.rot} ${Math.round(a.alvo)}%`, a.alvo > 85 ? "#ff8a9a" : "#9fe8ff"); });
    [jConversa, jSistema, jClima, jDock, jModelo].forEach(j => j.sujo = true);
    APPS_J.config && (APPS_J.config.sujo = true);
    for (const j of ESPELHOS.values()) j.sujo = true;
  } catch (e) { E.erro = e.message; jConversa.sujo = true; }
}

/* ============================================================ laço de animação */
const relogio = new THREE.Clock();
let reatorPulso = 0;
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), mouse = new THREE.Vector2(9, 9);
let sessaoAR = false;
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, relogio.getDelta()), t = relogio.elapsedTime;
  chaoMat.uniforms.t.value = t; tampoMat.uniforms.t.value = t; luzMat.uniforms.t.value = t; paredeMat.uniforms.t.value = t;
  let nivelVoz = 0;
  if (analisador && E.estado === "falando") { analisador.getByteFrequencyData(espectro); let s = 0; for (let i = 2; i < 40; i++) s += espectro[i]; nivelVoz = s / (38 * 255); }
  const alvoPulso = E.estado === "ouvindo" ? 0.35 + E.nivel * 0.6 : E.estado === "falando" ? 0.3 + nivelVoz * 1.4 : E.estado === "pensando" || E.estado === "entendendo" ? 0.25 + 0.15 * Math.sin(t * 6) : 0;
  reatorPulso += (alvoPulso - reatorPulso) * Math.min(1, dt * 10);
  const cor = d0().pro ? OURO : E.estado === "ouvindo" ? ROSA : AC;
  aneis.forEach((a, i) => { a.rotation.z += a.userData.vel * dt * (1 + reatorPulso * 2); a.material.color.lerp(cor, 0.08); a.scale.setScalar(1 + reatorPulso * 0.08 * (i % 2 ? 1 : -1)); });
  nucleo.scale.setScalar(0.16 + reatorPulso * 0.12 + Math.sin(t * 2) * 0.01); halo.scale.setScalar(0.7 + reatorPulso * 0.5); halo.material.color.lerp(cor, 0.08);
  reator.position.y = REATOR_POS[E.modo].y + Math.sin(t * 0.8) * 0.015;
  // oficina
  if (oficina.visible) {
    const segurando = mira.some(m => m.acao && m.acao.tipo === "holo") || agarreMouse;
    if (Math.abs(G.giro) > 0.05 && !segurando) { holo.rotation.y += G.giro * dt; G.giro *= Math.max(0, 1 - dt * 0.7); }
    else if (E.girar && !segurando) holo.rotation.y += dt * 0.3;
    mini.rotation.x += dt * 0.6; mini.rotation.y += dt * 0.9;
    holoMatSolido.opacity = 0.13 + Math.sin(t * 3) * 0.03;
    E.explodir += (E.explodirAlvo - E.explodir) * Math.min(1, dt * 4);
    if (pecas.length > 1) pecas.forEach((p, k) => {
      if (p.userData.solta && E.explodirAlvo) { p.position.copy(p.userData.solta); return; }
      p.position.copy(p.userData.dir).multiplyScalar(E.explodir * (E.camadas ? 0.3 : 0.2) / (holoAlvo ? holoAlvo.scale.x : 1));
      p.rotation.y = E.camadas ? E.explodir * 0.25 * (k % 2 ? 1 : -1) : 0;
    });
    animarSala(t, dt); atualizarEtiquetas(); atualizarPortal(); vigiarMidia();
    if (renderer.xr.isPresenting) gestosMaos(dt, performance.now());
    anelStatus.forEach(a => {
      a.v += (a.alvo - a.v) * Math.min(1, dt * 3);
      if (Math.abs(a.v - (a.vd ?? -9)) > 0.4) { a.vd = a.v; const th = Math.max(0.01, a.v / 100 * Math.PI * 2); a.barra.geometry.dispose(); a.barra.geometry = new THREE.RingGeometry(a.r - 0.012, a.r + 0.012, 96, 1, Math.PI / 2, th);
        a.barra.material.color.setHex(a.v > 85 ? 0xff8a9a : a.v > 65 ? 0xffc861 : 0x5cd6ff); }
    });
    const pp = poeira.geometry.attributes.position; for (let i = 0; i < pp.count; i++) { let y = pp.getY(i) + dt * 0.03; if (y > MESA.y + 2.1) y = MESA.y; pp.setY(i, y); } pp.needsUpdate = true;
    for (let i = CARTOES.length - 1; i >= 0; i--) {
      const c = CARTOES[i];
      if (c.saindo) { c.mesh.position.addScaledVector(c.vel, dt); c.saindo -= dt * 1.2; c.mesh.material.opacity = Math.max(0, c.saindo); c.mesh.scale.multiplyScalar(1 + dt * 0.6);
        if (c.saindo <= 0) { oficina.remove(c.mesh); c.tex.dispose(); CARTOES.splice(i, 1); } continue; }
      if (!c.preso) { c.base.addScaledVector(c.vel, dt); c.vel.multiplyScalar(Math.max(0, 1 - dt * 3)); c.mesh.position.set(c.base.x, c.base.y + Math.sin(t * 1.2 + c.fase) * 0.008, c.base.z); }
      if (c.flash) { c.flash = Math.max(0, c.flash - dt * 2); c.mesh.material.color.setScalar(1 + c.flash); }
    }
  }
  // espelhos e listas ao vivo
  for (const j of ESPELHOS.values()) j.atualizar();
  APPS_J.janelas && APPS_J.janelas.atualizar();
  APPS_J.musica && APPS_J.musica.atualizar();
  for (const j of JANELAS) if (j.crescer) { const s = j.mesh.scale.x + (1 - j.mesh.scale.x) * Math.min(1, dt * 7); j.mesh.scale.setScalar(s); if (Math.abs(1 - s) < 0.01) { j.mesh.scale.setScalar(1); j.crescer = 0; } }
  atualizarParticulas(dt); atualizarOuvido();
  // mira
  const alvos = [];
  if (renderer.xr.isPresenting) {
    atualizarMaos();
    for (const m of mira) {
      if (!m.fonte) { m.ponto.visible = false; m.linha.visible = false; continue; }
      _o.setFromMatrixPosition(m.ctl.matrixWorld); _d.set(0, 0, -1).applyQuaternion(m.ctl.getWorldQuaternion(new THREE.Quaternion()));
      if (!m.acao || m.acao.tipo === "falar") m.alvo = mirar(_o, _d);
      const alvo = m.toque || m.alvo; alvos.push(alvo);
      const escondeRaio = temMao(m) && (m.toque || (m.acao && m.acao.perto));
      m.linha.visible = !escondeRaio; m.ponto.visible = !escondeRaio && !!m.alvo;
      if (m.alvo) m.ponto.position.copy(m.alvo.ponto);
      m.linha.scale.z = m.alvo ? _o.distanceTo(m.alvo.ponto) : 3;
      m.linha.material.color.copy(m.falando ? ROSA : m.alvo && m.alvo.tipo === "janela" && m.alvo.hit.zona === "botao" ? new THREE.Color(0xffffff) : AC);
    }
    atualizarAcoes(dt);
  } else if (mouse.x < 5) {
    ray.setFromCamera(mouse, camera); const a = mirar(ray.ray.origin, ray.ray.direction); alvos.push(a); mouseAlvo = a;
    canvas.style.cursor = a && ((a.tipo === "janela" && a.hit.zona !== "conteudo") || a.tipo !== "janela") ? "pointer" : arrastando ? "grabbing" : "grab";
  }
  atualizarHover(alvos);
  { const ap = alvos.find(a => a && a.tipo === "portal"), hv = ap ? janelaNoPortal(ap.uv) : null;
    if ((hv && hv.h) !== (P.hover && P.hover.h)) { P.hover = hv; desenharPortal(); if (hv) som("tick"); } }
  if (jConversa.sujo) jPalma.sujo = true;
  for (const j of JANELAS) if (j.sujo && j.mesh.visible) j.render();
  renderer.render(scene, camera);
});

/* ============================================================ modo tela (sem óculos) */
let arrastando = false, yaw = 0, pitch = -0.12, ultimo = null, mouseAlvo = null, moveu = 0, agarreMouse = null, arrastoJanela = null;
function aplicarOlhar() { camera.rotation.set(pitch, yaw, 0, "YXZ"); }
aplicarOlhar();
canvas.addEventListener("pointermove", e => {
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (!ultimo) return;
  const dx = e.clientX - ultimo.x, dy = e.clientY - ultimo.y; ultimo = { x: e.clientX, y: e.clientY }; moveu += Math.abs(dx) + Math.abs(dy);
  if (agarreMouse) { holo.rotation.y += dx * 0.01; holo.rotation.x += dy * 0.01; return; }
  if (arrastoJanela) {
    const j = arrastoJanela.janela;
    if (arrastoJanela.rolar) { j.rolar(-dy * 2.2); return; }
    ray.setFromCamera(mouse, camera); const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, arrastoJanela.dist).add(arrastoJanela.off);
    if (j.mesh.parent !== scene) scene.attach(j.mesh);
    j.mesh.position.copy(p); j.mesh.lookAt(camera.position.x, p.y, camera.position.z); return;
  }
  yaw += dx * 0.0035; pitch = THREE.MathUtils.clamp(pitch + dy * 0.0035, -1.2, 1.2); aplicarOlhar();
});
canvas.addEventListener("pointerdown", e => {
  ultimo = { x: e.clientX, y: e.clientY }; moveu = 0; arrastando = true; canvas.setPointerCapture(e.pointerId);
  const a = mouseAlvo;
  if (a && a.tipo === "holo") { agarreMouse = true; E.girarAntes = E.girar; E.girar = false; }
  else if (a && a.tipo === "janela" && a.hit.zona === "titulo") arrastoJanela = { janela: a.janela, dist: a.dist, off: a.janela.mesh.getWorldPosition(new THREE.Vector3()).sub(a.ponto) };
  else if (a && a.tipo === "janela" && a.hit.zona === "conteudo" && a.janela.rolavel) arrastoJanela = { janela: a.janela, rolar: true };
});
canvas.addEventListener("pointerup", () => {
  if (moveu < 6 && mouseAlvo) {
    const a = mouseAlvo;
    if (a.tipo === "janela" && a.hit.zona === "botao") botaoClicado(a.janela, a.hit.id);
    else if (a.tipo === "janela" && a.hit.zona === "conteudo" && a.janela.aoConteudo) a.janela.aoConteudo(a.janela, { tipo: "clique", px: a.hit.px, py: a.hit.py });
    else if (a.tipo === "cartao") a.cartao.abrir();
    else if (a.tipo === "portal") { const w = janelaNoPortal(a.uv); if (w) { const j = abrirEspelho(w); j.mesh.scale.setScalar(0.2); j.crescer = 1; som("puxar"); } }
  }
  if (agarreMouse) E.girar = E.girarAntes ?? E.girar;
  ultimo = null; arrastando = false; agarreMouse = null; arrastoJanela = null;
});
canvas.addEventListener("wheel", e => {
  const a = mouseAlvo;
  if (a && a.tipo === "janela") { if (a.janela.aoConteudo && a.hit.zona === "conteudo") a.janela.aoConteudo(a.janela, { tipo: "rolar", px: a.hit.px, py: a.hit.py, d: Math.sign(e.deltaY) }); else a.janela.rolar(e.deltaY); return; }
  camera.fov = THREE.MathUtils.clamp(camera.fov + e.deltaY * 0.03, 35, 85); camera.updateProjectionMatrix();
}, { passive: true });
addEventListener("keydown", e => { if (e.code === "Space" && document.activeElement !== $("#texto") && !e.repeat) { e.preventDefault(); comecarGravacao(); } });
addEventListener("keyup", e => { if (e.code === "Space" && document.activeElement !== $("#texto")) { e.preventDefault(); pararGravacao(); } });
$("#micBtn").addEventListener("pointerdown", () => comecarGravacao());
$("#micBtn").addEventListener("pointerup", () => pararGravacao());
$("#micBtn").addEventListener("pointerleave", () => pararGravacao());
const enviarDaBarra = () => { const t = $("#texto").value.trim(); if (t) { $("#texto").value = ""; prepararAudio(); enviarTexto(t); } };
$("#enviarBtn").onclick = enviarDaBarra;
$("#texto").addEventListener("keydown", e => { if (e.key === "Enter") enviarDaBarra(); });

/* ============================================================ entrar */
async function entrarXR(modo) {
  await prepararAudio();
  try {
    const s = await navigator.xr.requestSession(modo, { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] });
    renderer.xr.setReferenceSpaceType("local-floor"); await renderer.xr.setSession(s);
    sessaoAR = modo === "immersive-ar";
    scene.background = sessaoAR ? null : E.modo === "oficina" ? FUNDO_OFICINA : FUNDO; ambiente.visible = !sessaoAR; scene.fog = sessaoAR ? null : NEVOA;
    camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0);
    $("#entrada").classList.add("fora"); $("#barra").classList.remove("on");
    setTimeout(recentralizar, 600);
    setTimeout(() => { if (localStorage.getItem("jarvis_vr_oficina") !== "0") { if (E.modo !== "oficina") mudarModo("oficina"); else iniciarBoot(); } }, 900);
    setTimeout(atualizarEstado, 300);                   // avisa o PC na hora: o óculos assume
    s.addEventListener("end", () => {
      sessaoAR = false; scene.background = E.modo === "oficina" ? FUNDO_OFICINA : FUNDO; ambiente.visible = true; scene.fog = NEVOA;
      palco.position.set(0, 0, 0); palco.rotation.set(0, 0, 0); camera.position.set(0, 1.6, 0.45); aplicarOlhar(); $("#barra").classList.add("on");
      pararVoz(true);
    });
  } catch (e) { $("#erro").textContent = "Não consegui entrar no VR: " + e.message; avisar("Não consegui entrar no VR: " + e.message); }
}
async function prepararVr() {
  const vrOk = navigator.xr && await navigator.xr.isSessionSupported("immersive-vr").catch(() => false);
  const arOk = navigator.xr && await navigator.xr.isSessionSupported("immersive-ar").catch(() => false);
  const b = $("#vrBtn");
  if (vrOk) { b.disabled = false; b.textContent = "Entrar em VR"; b.onclick = () => entrarXR("immersive-vr"); $("#vrBtn2").style.display = ""; $("#vrBtn2").onclick = () => entrarXR("immersive-vr"); }
  else b.textContent = navigator.xr ? "VR indisponível neste aparelho" : "Abra no navegador do Quest para usar o VR";
  if (arOk) { $("#arBtn").style.display = ""; $("#arBtn").onclick = () => entrarXR("immersive-ar"); }
  $("#planoBtn").onclick = () => { $("#entrada").classList.add("fora"); $("#barra").classList.add("on"); prepararAudio(); };
}
async function conectar() {
  PIN = $("#pin").value.trim() || PIN;
  $("#erro").textContent = ""; $("#entrar").disabled = true; $("#entrar").textContent = "Conectando…";
  try {
    await api("/api/estado"); localStorage.setItem("jarvis_vr_pin", PIN);
    $("#passoPin").style.display = "none"; $("#passoVr").style.display = "";
    await atualizarEstado(); setInterval(atualizarEstado, 2000); lacoEventos();
    await prepararVr();
  } catch (e) {
    $("#erro").textContent = e.message === "Failed to fetch" ? "Não achei o Jarvis. O PC está ligado e com o Jarvis aberto?" : e.message;
  } finally { $("#entrar").disabled = false; $("#entrar").textContent = "Conectar"; }
}
$("#entrar").onclick = conectar;
$("#pin").addEventListener("keydown", e => { if (e.key === "Enter") conectar(); });
/* ---------- modo independente: tela inicial */
function mostrarSolo() {
  SOLO = true; E.vozLigada = false; portal.visible = portalMoldura.visible = false;
  anelStatus.forEach(a => { a.barra.visible = a.lab.visible = false; });
  for (const id of ["janelas", "musica", "arquivos", "projetos", "habilidades"]) { const k = APPS.findIndex(a => a[0] === id); if (k >= 0) APPS.splice(k, 1); }
  jDock.sujo = true;
  $("#passoCarrega").style.display = "none"; $("#passoSolo").style.display = "";
  $("#sub").textContent = "Modo independente · sem o PC";
  const temChave = !!LS.get("chave");
  $("#soloNome").value = LS.get("nome"); $("#soloCidade").value = LS.get("cidade"); $("#soloPc").value = LS.get("pc");
  $("#soloChave").placeholder = temChave ? "Chave guardada ✓ (digite para trocar)" : "Sua chave do Gemini (opcional)";
  $("#soloCerebro").value = LS.get("cerebro", "auto"); $("#soloModelo").value = LS.get("local_modelo", "rapido");
  const infoIa = () => { $("#soloIaInfo").textContent = iaLocalPronta() ? `✓ IA do óculos baixada (${(IA_LOCAL_MODELOS[LS.get("local_modelo", "rapido")] || {}).nome}). Funciona sem chave e sem internet.` : "Baixa uma vez (use o Wi-Fi) e fica guardada no óculos. Depois funciona sem chave e sem internet."; };
  infoIa();
  $("#soloModelo").onchange = () => { if ($("#soloModelo").value !== LS.get("local_modelo", "rapido")) { LS.set("local_modelo", $("#soloModelo").value); LS.set("local_pronto", ""); IAL.w = null; infoIa(); } };
  $("#soloBaixar").onclick = async () => {
    const b = $("#soloBaixar"); b.disabled = true; LS.set("local_modelo", $("#soloModelo").value);
    const m = IA_LOCAL_MODELOS[LS.get("local_modelo", "rapido")];
    try {
      await iaLocalCarregar((p, l, t) => { $("#soloIaInfo").textContent = p < 1 ? `Baixando ${m.nome}: ${Math.round(p * 100)}% (${Math.round(l / 1e6)} de ${Math.round((t || m.mb * 1e6) / 1e6)} MB)` : "Abrindo o modelo…"; });
      $("#soloIaInfo").textContent = "Testando…"; const t0 = performance.now();
      const r = await iaLocalResponder("Responda só com: Sistemas prontos.", [{ papel: "user", texto: "teste" }]);
      $("#soloIaInfo").textContent = `✓ Pronto! ${m.nome} no óculos (${((performance.now() - t0) / 1000).toFixed(1)} s): “${r.slice(0, 40)}”`;
    } catch (e) { $("#soloIaInfo").textContent = "✗ Não deu: " + (e.message || e) + ". Confira o espaço livre e a internet."; }
    b.disabled = false;
  };
  const pronto = () => { $("#passoVr").style.display = ""; atualizarEstado(); soloClima(); setInterval(soloClima, 15 * 60 * 1000); setInterval(atualizarEstado, 3000); prepararVr(); };
  $("#soloSalvar").onclick = () => {
    const ch = $("#soloChave").value.trim();
    if (ch) LS.set("chave", ch);
    LS.set("nome", $("#soloNome").value.trim()); LS.set("cidade", $("#soloCidade").value.trim()); LS.set("pc", $("#soloPc").value.trim());
    LS.set("cerebro", $("#soloCerebro").value);
    $("#soloChave").value = "";
    if (!LS.get("chave") && !iaLocalPronta()) { $("#soloErro").textContent = "Para ele pensar: baixe a IA do óculos (botão acima) ou coloque a sua chave do Gemini."; return; }
    if (LS.get("cerebro") === "local" && !iaLocalPronta()) { $("#soloErro").textContent = "Baixe a IA do óculos primeiro (botão Baixar)."; return; }
    $("#soloErro").textContent = ""; $("#soloForm").style.display = "none"; $("#soloResumo").style.display = ""; pronto();
  };
  $("#soloAjustes").onclick = () => { $("#soloForm").style.display = ""; $("#soloResumo").style.display = "none"; $("#passoVr").style.display = "none"; };
  $("#soloComPc").onclick = () => { const ip = (LS.get("pc") || $("#soloPc").value).trim(); if (!ip) { $("#soloErro").textContent = "Digite o endereço do PC (aparece no Jarvis do PC, no modo VR)."; return; }
    location.href = /^https?:/.test(ip) ? ip : `https://${ip.replace(/:\d+$/, "")}:8767/`; };
  $("#soloArquivo").onchange = async e => { for (const f of e.target.files) { try { const n = await soloGuardarModelo(f); avisar(`Modelo “${n}” guardado no óculos`); $("#soloMsg").textContent = `“${n}” guardado ✓`; } catch (er) { $("#soloMsg").textContent = "Não consegui guardar: " + er.message; } } modelosAntes = ""; atualizarEstado(); };
  if (LS.get("chave") || iaLocalPronta()) { $("#soloForm").style.display = "none"; $("#soloResumo").style.display = ""; pronto(); }
}
document.documentElement.classList.add("rolar");
new MutationObserver(() => document.documentElement.classList.toggle("rolar", !$("#entrada").classList.contains("fora"))).observe($("#entrada"), { attributes: true, attributeFilter: ["class"] });
async function iniciar() {
  let pc = false;
  try { const r = await fetch("/api/ola", { cache: "no-store" }); pc = r.ok && !!(await r.json()).pc; } catch (e) {}
  if (!pc) return mostrarSolo();
  $("#passoCarrega").style.display = "none"; $("#passoPin").style.display = "";
  if (PIN) { $("#pin").value = PIN; conectar(); }
}
iniciar();
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
  // 1ª vez: quando o app passa a ser servido pelo service worker (com o isolamento), recarrega uma vez para a IA usar todos os núcleos
  if (!window.crossOriginIsolated && !/^(\d+\.){3}\d+$/.test(location.hostname)) navigator.serviceWorker.addEventListener("controllerchange", () => {
    try { if (!sessionStorage.getItem("jarvis_coi")) { sessionStorage.setItem("jarvis_coi", "1"); location.reload(); } } catch (e) {}
  });
}   // funciona sem internet depois da 1ª vez
window.__jarvis = { iaLocalCarregar, iaLocalResponder, usarIaLocal, get SOLO() { return SOLO; }, soloConversar, soloOuvir, soloComandoLocal, gemini, E, abrirApp, mudarModo, JANELAS, CARTOES, tratarEvento, P, puxarDoPortal, soltarDoPortal, janelaNoPortal, explodirModelo, abrirTeclado,
  dissolver, explosaoLuz, jogarModelo, G, ESPELHOS, pecas: () => pecas, holo, portal, camera, scene, THREE, get partVivas() { return partVivas; } };     // (para testes)
