const crypto = require("crypto");
const { redis, pregateste, corpul } = require("./_redis");
const G = require("./_google");
const { regulaRep } = require("./flux");

module.exports = async (req, res) => {
  if (!pregateste(req, res, "GET,POST")) return;
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ eroare: "Metodă nepermisă." });
  const stare = async (g, x) => {
    const f = G.json(await redis(["GET", "caiet:flux"]));
    return res.status(200).json(Object.assign({ conectat: !!(g && g.url), ce: Object.assign({}, G.FARA, g && g.ce), link: !!(f && f.k), linkCe: f && f.k ? Object.assign({ ev: true, teste: true, termene: true, lucru: true }, f.ce) : {}, ts: (g && g.ts) || 0, eroare: (g && g.eroare) || "" }, x || {}));
  };
  try {
    let g = G.json(await redis(["GET", G.LOC]));
    if (req.method === "GET") return await stare(g);
    const c = corpul(req);
    if (c.incepe) {
      if (!g || !g.secret || c.nou) { g = { secret: crypto.randomBytes(24).toString("base64url"), ce: (g && g.ce) || {} }; await redis(["SET", G.LOC, JSON.stringify(g)]); await redis(["DEL", G.HARTA]); }
      return await stare(g, { script: G.scriptul(g.secret) });
    }
    if (c.url) {
      if (!g || !g.secret) throw G.problema("Întâi copiază scriptul.", 400);
      const n = Object.assign({}, g, { url: G.verifica(c.url), eroare: "" });
      await G.cheama(n, {});
      await redis(["DEL", G.HARTA]); await redis(["SET", G.LOC, JSON.stringify(n)]);
      const r = await G.sincronizeaza(regulaRep, { tot: true }); return await stare(G.json(await redis(["GET", G.LOC])), r);
    }
    if (c.sterge) {
      let r = {};
      if (g && g.url && !c.lasa) { r = await G.sincronizeaza(regulaRep, { goleste: true }); if (r.ocupat || r.raman || r.eroare) return await stare(g, r); }
      await redis(["DEL", G.LOC]); await redis(["DEL", G.HARTA]); return await stare(null);
    }
    if (c.ce && typeof c.ce === "object" && g) { g.ce = g.ce || {}; Object.keys(G.FARA).forEach(x => { if (typeof c.ce[x] === "boolean") g.ce[x] = c.ce[x]; }); await redis(["SET", G.LOC, JSON.stringify(g)]); }
    const r = await G.sincronizeaza(regulaRep, {});
    return await stare(G.json(await redis(["GET", G.LOC])), r);
  } catch (e) {
    if (!e.deSpus) console.error("google: trimitere picată");
    return res.status(e.cod || 500).json({ eroare: e.deSpus || "Nu am putut trimite în Google Calendar." });
  }
};
