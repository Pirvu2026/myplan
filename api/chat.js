const { redis, pregateste, corpul } = require("./_redis");
const { perete, ZONA } = require("./_ics");
const { MODELE, SISTEM, UNELTE, cost } = require("./_asistent");
const istoric = require("./_istoric");

const PE_ZI = 80, TIPURI = ["text", "tool_use", "tool_result", "thinking", "redacted_thinking"];
const json = v => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const ziua = () => new Date(perete(ZONA, Date.now())).toISOString().slice(0, 10);
const cheie = () => String(process.env.ANTHROPIC_API_KEY || "").trim();
const adresa = () => (process.env.NODE_ENV === "development" && process.env.ANTHROPIC_PROBA) || "https://api.anthropic.com";
const limita = v => Number.isFinite(+v) && +v > 0 ? Math.min(50, Math.max(0.5, +v)) : 2;

async function folosit(z) {
  const l = json(await redis(["GET", "caiet:chat:" + z.slice(0, 7)])) || {};
  return { mesaje: l.mesaje || 0, cost: l.cost || 0, azi: l.zi === z ? l.azi || 0 : 0 };
}
async function noteaza(z, mesaj, c) {
  const f = await folosit(z);
  await redis(["SET", "caiet:chat:" + z.slice(0, 7), JSON.stringify({ mesaje: f.mesaje + mesaj, cost: Math.round((f.cost + c) * 1e6) / 1e6, zi: z, azi: f.azi + mesaj }), "EX", 34560000]);
}

function bune(m) {
  if (!Array.isArray(m) || !m.length || m.length > 120 || JSON.stringify(m).length > 7e5 || m[m.length - 1].role !== "user") return false;
  return m.every(x => x && (x.role === "user" || x.role === "assistant") && Array.isArray(x.content) && x.content.length && x.content.every(b => b && TIPURI.includes(b.type)));
}

function motiv(st, tip, mesaj) {
  if (/credit balance|billing/i.test(mesaj) || tip === "billing_error") return "Nu mai e credit în contul de API Claude. Se adaugă din platform.claude.com, la Billing.";
  if (/spend|usage limit/i.test(mesaj)) return "S-a atins limita de cheltuieli pusă în contul de API Claude.";
  if (st === 401) return "Claude nu recunoaște cheia. Verifică variabila ANTHROPIC_API_KEY din Vercel, apoi fă Redeploy.";
  if (st === 403) return "Cheia nu are voie să folosească modelul ales.";
  if (st === 404) return "Modelul ales nu mai există.";
  if (st === 429) return "Prea multe mesaje deodată. Mai încearcă într-un minut.";
  if (st === 413) return "Conversația e prea lungă. Începe una nouă.";
  if (st === 529 || st >= 500 || tip === "overloaded_error" || tip === "api_error") return "Claude e foarte ocupat acum. Mai încearcă puțin mai târziu.";
  return "Claude nu a primit mesajul. Începe o conversație nouă.";
}

async function* evenimente(corp) {
  const d = new TextDecoder(); let t = "";
  for await (const x of corp) {
    t += d.decode(x, { stream: true }); let k;
    while ((k = t.search(/\r?\n\r?\n/)) >= 0) {
      const b = t.slice(0, k); t = t.slice(k).replace(/^\r?\n\r?\n/, "");
      const l = b.split(/\r?\n/).filter(y => y.startsWith("data:")).map(y => y.slice(5).trim()).join("");
      if (l) { const o = json(l); if (o) yield o; }
    }
  }
}

module.exports = async (req, res) => {
  if (!pregateste(req, res, "GET,POST,PUT,DELETE")) return;
  if (!/^(GET|POST|PUT|DELETE)$/.test(req.method)) return res.status(405).json({ eroare: "Metodă nepermisă." });
  const K = cheie(), z = ziua();
  let scris = false; const spune = o => { if (!res.writableEnded) res.write(JSON.stringify(o) + "\n"); };
  try {
    const q = new URL(req.url || "/", "http://x").searchParams.get("conv");
    if (req.method === "PUT") { const c = corpul(req), r = await istoric.pune(c.conv, c.baza); return res.status(r.cod).json(r.eroare ? { eroare: r.eroare } : { la: r.la }); }
    if (req.method === "DELETE") { await istoric.sterge(q); return res.status(200).json({ ok: true }); }
    if (q !== null) { if (q === "lista") return res.status(200).json({ l: await istoric.lista() }); const c = await istoric.una(q); return c ? res.status(200).json({ c: c }) : res.status(404).json({ eroare: "Conversația nu mai există." }); }
    const f = await folosit(z);
    if (req.method === "GET") return res.status(200).json({ conectat: !!K, mesaje: f.mesaje, cost: f.cost, azi: f.azi, peZi: PE_ZI });
    if (!K) return res.status(503).json({ eroare: "Lipsește cheia Claude din Vercel.", faraCheie: true });
    const c = corpul(req), m = MODELE[c.model] || MODELE.rapid, L = limita(c.limita);
    if (!bune(c.mesaje)) return res.status(400).json({ eroare: "Conversația nu se mai poate continua. Începe una nouă." });
    if (f.azi >= PE_ZI) return res.status(429).json({ eroare: "Ai ajuns la " + PE_ZI + " de mesaje azi. Mâine merge din nou." });
    if (f.cost >= L) return res.status(429).json({ eroare: "Ai ajuns la limita de " + String(L).replace(".", ",") + " $ pe luna asta. O schimbi din Setări, la Asistent." });
    const oprit = new AbortController(); res.on("close", () => { if (!res.writableEnded) oprit.abort(); });
    await noteaza(z, 1, 0);
    let r = null, text = "";
    const cere = vechi => fetch(adresa() + "/v1/messages", {
      method: "POST", signal: oprit.signal,
      headers: Object.assign({ "Content-Type": "application/json", "x-api-key": K, "anthropic-version": "2023-06-01" }, vechi ? { "anthropic-beta": "thinking-binding-controls-2026-08-01" } : {}),
      body: JSON.stringify(Object.assign({ model: m.id, max_tokens: m.max, stream: true, system: SISTEM, tools: UNELTE, output_config: { effort: "medium" }, cache_control: { type: "ephemeral" }, messages: c.mesaje }, vechi ? { thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } } } : {}))
    });
    try {
      r = await cere(false);
      if (r.status === 400) { text = await r.text() || "{}"; if (/different conversation/i.test(text)) { r = await cere(true); text = ""; } }
    } catch (e) { if (oprit.signal.aborted) return; return res.status(502).json({ eroare: "Nu am putut ajunge la Claude. Mai încearcă." }); }
    if (!r.ok) {
      const j = json(text || await r.text()) || {}, e = j.error || {};
      console.error("chat: Claude a răspuns cu", r.status, e.type || "");
      return res.status(502).json({ eroare: motiv(r.status, e.type, String(e.message || "")) });
    }
    res.statusCode = 200; res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8"); res.setHeader("X-Accel-Buffering", "no"); scris = true;
    const B = [], J = {}, u = {}; let stop = null, litere = 0, gata = false, rau = "";
    try {
      for await (const e of evenimente(r.body)) {
        if (e.type === "message_start") { Object.assign(u, e.message && e.message.usage); spune({ t: "incepe" }); }
        else if (e.type === "content_block_start") { B[e.index] = Object.assign({}, e.content_block); J[e.index] = ""; if (e.content_block.type === "tool_use") spune({ t: "unealta", nume: e.content_block.name }); }
        else if (e.type === "content_block_delta") {
          const b = B[e.index], d = e.delta || {}; if (!b) continue;
          if (d.type === "text_delta") { b.text = (b.text || "") + d.text; litere += d.text.length; spune({ t: "text", d: d.text }); }
          else if (d.type === "input_json_delta") { J[e.index] += d.partial_json; litere += d.partial_json.length; }
          else if (d.type === "thinking_delta") { b.thinking = (b.thinking || "") + d.thinking; litere += d.thinking.length; }
          else if (d.type === "signature_delta") b.signature = (b.signature || "") + d.signature;
        }
        else if (e.type === "content_block_stop") { const b = B[e.index]; if (b && b.type === "tool_use") { const o = J[e.index] ? json(J[e.index]) : {}; if (o) b.input = o; else b.rupt = true; } }
        else if (e.type === "message_delta") { if (e.delta && e.delta.stop_reason) stop = e.delta.stop_reason; if (e.usage) Object.keys(e.usage).forEach(k => { if (typeof e.usage[k] === "number") u[k] = e.usage[k]; }); }
        else if (e.type === "message_stop") gata = true;
        else if (e.type === "error") { const x = e.error || {}; console.error("chat: eroare în flux", x.type || ""); rau = motiv(0, x.type, String(x.message || "")); break; }
      }
    } catch (e) { if (!oprit.signal.aborted) { console.error("chat: flux întrerupt"); rau = "Legătura cu Claude s-a întrerupt. Mai încearcă."; } }
    if (!gata) u.output_tokens = Math.max(u.output_tokens || 0, Math.ceil(litere / 3));
    const pret = cost(m, u); try { await noteaza(z, 0, pret); } catch (e) { console.error("chat: nu am putut nota costul"); }
    if (rau || !gata) { spune({ t: "eroare", eroare: rau || "Răspunsul s-a întrerupt. Mai încearcă." }); return res.end(); }
    const rupt = B.some(b => b && b.rupt);
    spune({ t: "gata", stop: rupt ? "max_tokens" : stop, content: B.filter(b => b && !(b.type === "text" && !b.text)), cost: pret });
    return res.end();
  } catch (e) {
    console.error("chat: cerere picată");
    if (scris) { spune({ t: "eroare", eroare: "Ceva n-a mers. Mai încearcă." }); return res.end(); }
    return res.status(500).json({ eroare: "Eroare la baza de date." });
  }
};
