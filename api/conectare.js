const crypto = require("crypto");
const { redis, pregateste, corpul } = require("./_redis");

const COD = "caiet:cod", GRESITE = "caiet:cod:gresite", ORA = "caiet:cod:ora:";
const VALABIL = 300, MAX_GRESITE = 5, MAX_PE_ORA = 20;

function laFel(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function numara(cheie, secunde) {
  const n = await redis(["INCR", cheie]);
  if (n === 1) await redis(["EXPIRE", cheie, secunde]);
  return n;
}

module.exports = async (req, res) => {
  if (!pregateste(req, res, "POST", true)) return;
  if (req.method !== "POST") return res.status(405).json({ eroare: "Metodă nepermisă." });
  try {
    if (req.headers["x-cheie"] !== undefined) {
      const cod = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
      await redis(["DEL", GRESITE]);
      await redis(["SET", COD, cod, "EX", VALABIL]);
      return res.status(200).json({ cod, secunde: VALABIL });
    }
    let primit = "";
    try { primit = String(corpul(req).cod || "").replace(/[\s-]/g, ""); } catch (e) {}
    if (!/^\d{6}$/.test(primit)) return res.status(400).json({ eroare: "Codul are 6 cifre." });
    if (await numara(ORA + Math.floor(Date.now() / 36e5), 7200) > MAX_PE_ORA) {
      return res.status(429).json({ eroare: "Prea multe încercări. Mai încearcă peste o oră sau pune cheia." });
    }
    const expirat = () => res.status(410).json({ eroare: "Codul nu mai e valabil. Fă altul din Setări." });
    const bun = await redis(["GET", COD]);
    if (bun === null) return expirat();
    const n = await numara(GRESITE, VALABIL);
    if (n > MAX_GRESITE) { await redis(["DEL", COD]); return expirat(); }
    if (!laFel(primit, String(bun).padStart(6, "0"))) {
      if (n === MAX_GRESITE) { await redis(["DEL", COD]); return expirat(); }
      return res.status(401).json({ eroare: "Cod greșit.", ramase: MAX_GRESITE - n });
    }
    if (await redis(["DEL", COD]) !== 1) return expirat();
    return res.status(200).json({ cheie: process.env.CAIET_CHEIE });
  } catch (e) {
    console.error("conectare: baza de date nu a răspuns");
    return res.status(500).json({ eroare: "Eroare la baza de date." });
  }
};
