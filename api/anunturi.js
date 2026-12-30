const crypto = require("crypto");
const { redis, pregateste, corpul } = require("./_redis");
const { salveazaPachet, pachet, vapid, trimiteTuturor } = require("./_anunturi");

const amprenta = t => crypto.createHash("sha256").update(t).digest("hex").slice(0, 24);

module.exports = async (req, res) => {
  if (!pregateste(req, res, "GET,POST")) return;
  try {
    if (req.method === "GET") {
      const [v, p] = await Promise.all([vapid(), pachet()]);
      return res.status(200).json(Object.assign({ cheie: v.publicKey }, p));
    }
    if (req.method !== "POST") return res.status(405).json({ eroare: "Metodă nepermisă." });
    const c = corpul(req);
    if (c.abonare) {
      const a = c.abonare;
      if (typeof a.endpoint !== "string" || !/^https:\/\//.test(a.endpoint) || !a.keys || !a.keys.p256dh || !a.keys.auth) return res.status(400).json({ eroare: "Abonare invalidă." });
      await redis(["HSET", "caiet:abonati", amprenta(a.endpoint), JSON.stringify({ abonare: { endpoint: a.endpoint, keys: { p256dh: a.keys.p256dh, auth: a.keys.auth } }, nume: String(c.nume || "").slice(0, 60), de: Date.now() })]);
    }
    if (typeof c.dezabonare === "string") await redis(["HDEL", "caiet:abonati", amprenta(c.dezabonare)]);
    if (Array.isArray(c.agenda)) await salveazaPachet(c);
    if (c.proba) {
      const t = await trimiteTuturor({ id: "proba", titlu: "Merge", text: "Așa arată un reminder din Caiet.", ref: "azi", tip: "proba" });
      if (!t.trimise) return res.status(502).json({ eroare: "Serverul nu a putut trimite notificarea. Oprește notificările, apoi pornește-le din nou." });
      return res.status(200).json({ trimise: t.trimise });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ eroare: "Eroare la remindere: " + e.message });
  }
};
