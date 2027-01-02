const crypto = require("crypto");
const { redis } = require("./_redis");

const LOC = "caiet:catalog", COD = "caiet:catalog:cod", SITE = "caiet:catalog:site";
const json = v => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const text = (v, n) => String(v === undefined || v === null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
const eZi = d => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d + "T00:00:00Z"));
const numar = v => { const n = typeof v === "number" ? v : /^\s*\d{1,2}(?:[.,]\d{1,2})?\s*$/.test(String(v || "")) ? parseFloat(String(v).replace(",", ".")) : NaN; return Number.isFinite(n) && n >= 1 && n <= 10 ? Math.round(n * 100) / 100 : null; };
const intreg = v => Number.isFinite(+v) ? Math.max(0, Math.min(9999, Math.round(+v))) : 0;
const problema = (t, cod) => Object.assign(new Error(t), { deSpus: t, cod: cod || 400 });

function laFel(a, b) {
  const s = x => crypto.createHash("sha256").update(String(x)).digest();
  return !!a && !!b && crypto.timingSafeEqual(s(a), s(b));
}

function curata(d) {
  if (!d || typeof d !== "object" || !Array.isArray(d.subjects)) throw problema("Datele nu arată ca un catalog.");
  const materii = d.subjects.slice(0, 60).filter(s => s && text(s.name, 120)).map(s => {
    const note = (Array.isArray(s.grades) ? s.grades : []).slice(0, 200).map(g => ({ v: numar(g && g.value) || numar(g && g.raw), d: g && eZi(g.date) ? g.date : null })).filter(g => g.v !== null);
    const abs = (Array.isArray(s.absences) ? s.absences : []).slice(0, 600).filter(a => a && eZi(a.date)).map(a => ({ d: a.date, m: a.motivated === true }));
    return { n: text(s.name, 120), note: note, abs: abs, med: numar(s.siteAvg), clasa: numar(s.classAvg) };
  });
  if (!materii.length) throw problema("Catalogul a venit gol, așa că am păstrat ce era.");
  const t = d.totals || {}, ani = d.student && Array.isArray(d.student.years) ? d.student.years : [], citit = Date.parse(d.fetchedAt);
  const tot = materii.reduce((a, m) => a + m.abs.length, 0), nem = materii.reduce((a, m) => a + m.abs.filter(x => !x.m).length, 0), are = t.total !== undefined && t.total !== null;
  return { citit: Number.isFinite(citit) ? Math.min(citit, Date.now()) : Date.now(), an: intreg(ani[0]) || null, abs: { tot: are ? intreg(t.total) : tot, mot: are ? intreg(t.motivated) : tot - nem, nem: are ? intreg(t.unmotivated) : nem }, materii: materii };
}

async function pastreaza(d, sursa) {
  const o = { ts: Date.now(), sursa: sursa, d: curata(d) };
  await redis(["SET", LOC, JSON.stringify(o)]);
  return o;
}

function verifica(a) {
  let u = null;
  try { u = new URL(/^https?:/i.test(a) ? a : "https://" + a); } catch (e) { throw problema("Adresa nu e completă."); }
  const deProba = process.env.NODE_ENV === "development" && u.protocol === "http:" && u.hostname === "127.0.0.1";
  if ((u.protocol !== "https:" || !u.hostname.includes(".") || /^[\d.]+$/.test(u.hostname) || u.hostname.includes(":")) && !deProba) throw problema("Adresa trebuie să fie a site-ului tău, cu https.");
  return u.origin;
}

async function dinSite(s) {
  const o = { signal: AbortSignal.timeout(12000), redirect: "error" };
  let r = null;
  try { r = await fetch(s.url + "/api/access", Object.assign({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: s.acces }) }, o)); } catch (e) { throw problema("Site-ul acela nu răspunde.", 502); }
  if (r.status === 401 || r.status === 403) throw problema("Site-ul acela nu primește codul.", 502);
  const c = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map(x => x.split(";")[0]).join("; ");
  if (!r.ok || !c) throw problema("La adresa aceea nu e site-ul Catalog+.", 502);
  let j = null;
  try { r = await fetch(s.url + "/api/data", Object.assign({ headers: { Cookie: c } }, o)); j = await r.json(); } catch (e) { throw problema("Site-ul acela nu a trimis datele.", 502); }
  if (!r.ok || !j) throw problema("Site-ul acela nu are încă date.", 502);
  return pastreaza(j.subjects ? j : j.data, "site");
}

module.exports = { LOC, COD, SITE, json, laFel, curata, pastreaza, verifica, dinSite, problema };
