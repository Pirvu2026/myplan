const crypto = require("crypto");
const { redis, pregateste, corpul } = require("./_redis");
const { LOC, COD, SITE, json, verifica, dinSite } = require("./_catalog");

const VECHI = 30 * 60000;

module.exports = async (req, res) => {
  if (!pregateste(req, res, "GET,POST")) return;
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ eroare: "Metodă nepermisă." });
  try {
    let cod = await redis(["GET", COD]), s = json(await redis(["GET", SITE])), o = json(await redis(["GET", LOC])), eroare = "", setari = false, acum = false;
    if (req.method === "POST") {
      const c = corpul(req); setari = true;
      if (c.sterge) { await redis(["DEL", COD]); await redis(["DEL", SITE]); await redis(["DEL", LOC]); return res.status(200).json({ conectat: false }); }
      if (c.faraSite) { await redis(["DEL", SITE]); s = null; }
      else if (c.site) {
        const n = { url: verifica(String(c.site).trim()), acces: String(c.acces || "").trim().slice(0, 200) };
        o = await dinSite(n); s = n; await redis(["SET", SITE, JSON.stringify(s)]);
      } else if (!cod || c.nou) { cod = crypto.randomBytes(18).toString("base64url"); await redis(["SET", COD, cod]); }
    } else acum = new URL(req.url || "/", "http://x").searchParams.get("acum") === "1";
    if (s && req.method === "GET" && (acum || !o || Date.now() - o.ts > VECHI)) { try { o = await dinSite(s); } catch (e) { eroare = e.deSpus || "Nu am putut citi catalogul."; } }
    const r = { conectat: !!(cod || s), ts: o ? o.ts : 0, sursa: o ? o.sursa : null, d: o ? o.d : null, site: s ? s.url : null, eroare: eroare };
    if (setari) r.cod = cod || null;
    return res.status(200).json(r);
  } catch (e) {
    if (!e.deSpus) console.error("catalog: citire picată");
    return res.status(e.cod || 500).json({ eroare: e.deSpus || "Eroare la baza de date." });
  }
};
