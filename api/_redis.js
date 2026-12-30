const crypto = require("crypto");

function variabila(sufixe) {
  const chei = Object.keys(process.env).filter(k => !k.includes("READ_ONLY"));
  for (const suf of sufixe) {
    if (process.env[suf]) return process.env[suf];
    const k = chei.find(x => x.endsWith(suf));
    if (k) return process.env[k];
  }
  return undefined;
}
const URL_REDIS = variabila(["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL"]);
const TOKEN = variabila(["KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN"]);
const CHEIE = process.env.CAIET_CHEIE;

async function redis(cmd) {
  const r = await fetch(URL_REDIS, {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(cmd)
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

function cheieOk(primita) {
  if (typeof primita !== "string" || !CHEIE) return false;
  const a = Buffer.from(primita), b = Buffer.from(CHEIE);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function pregateste(req, res, metode, faraCheie) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", metode + ",OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,x-cheie");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") { res.status(204).end(); return false; }
  if (!URL_REDIS || !TOKEN || !CHEIE) {
    res.status(500).json({ eroare: "Lipsesc variabilele din Vercel: baza de date Upstash nu e conectată sau CAIET_CHEIE nu e setată." });
    return false;
  }
  if (faraCheie && req.headers["x-cheie"] === undefined) return true;
  if (!cheieOk(req.headers["x-cheie"])) { res.status(401).json({ eroare: "Cheie greșită." }); return false; }
  return true;
}

function corpul(req) {
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
}

module.exports = { redis, pregateste, corpul };
