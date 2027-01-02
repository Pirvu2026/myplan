const { redis, corpul } = require("./_redis");
const { COD, laFel, pastreaza } = require("./_catalog");

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Metodă nepermisă." });
  try {
    const m = /^Bearer\s+(\S{1,200})$/i.exec(String(req.headers.authorization || ""));
    if (!m || !laFel(m[1], await redis(["GET", COD]))) return res.status(401).json({ error: "Cod de acces greșit." });
    let d = null;
    try { d = corpul(req); } catch (e) { return res.status(400).json({ error: "Datele nu se pot citi." }); }
    if (JSON.stringify(d).length > 5e5) return res.status(413).json({ error: "Prea multe date." });
    const o = await pastreaza(d, "extensie");
    return res.status(200).json({ ok: true, syncedAt: new Date(o.ts).toISOString() });
  } catch (e) {
    if (!e.deSpus) console.error("sync: salvare picată");
    return res.status(e.cod || 500).json({ error: e.deSpus || "Eroare la baza de date." });
  }
};
