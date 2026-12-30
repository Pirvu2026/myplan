const { redis, pregateste, corpul } = require("./_redis");
const { salveazaPachet } = require("./_anunturi");

module.exports = async (req, res) => {
  if (!pregateste(req, res, "GET,PUT")) return;
  try {
    if (req.method === "GET") {
      const v = await redis(["GET", "caiet"]);
      return res.status(200).json(v ? JSON.parse(v) : { ts: 0, data: null });
    }
    if (req.method === "PUT") {
      const { data, baza, agenda, locuri, azi } = corpul(req);
      if (!data || typeof data !== "object" || !Array.isArray(data.liste) || !Array.isArray(data.elemente)) {
        return res.status(400).json({ eroare: "Date invalide." });
      }
      const v = await redis(["GET", "caiet"]);
      const curent = v ? JSON.parse(v) : null;
      const goleste = curent && curent.data && !data.elemente.length && (curent.data.elemente || []).length > 3;
      if (curent && baza != null && (curent.ts > baza || goleste)) return res.status(409).json(curent);
      const ts = Date.now();
      const valoare = JSON.stringify({ ts, data });
      await redis(["SET", "caiet", valoare]);
      await redis(["SET", "caiet:copie:" + new Date(ts).toISOString().slice(0, 10), valoare, "EX", 60 * 60 * 24 * 30]);
      if (Array.isArray(agenda)) { try { await salveazaPachet({ agenda, locuri, azi }); } catch (e) { console.error("agenda:", e.message); } }
      return res.status(200).json({ ts });
    }
    return res.status(405).json({ eroare: "Metodă nepermisă." });
  } catch (e) {
    return res.status(500).json({ eroare: "Eroare la baza de date: " + e.message });
  }
};
