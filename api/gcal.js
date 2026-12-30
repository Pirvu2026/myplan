const crypto = require("crypto");
const { redis, pregateste } = require("./_redis");
const { citeste, perete, ZONA } = require("./_ics");

const LOC = "caiet:gcal", TINE = 600, LIMITA = 5 * 1024 * 1024, CATE = 1500;
const adrese = () => String(process.env.GCAL_ICS || "").split(/\s+/).filter(Boolean).slice(0, 10);
const zi = n => new Date(perete(ZONA, Date.now()) + n * 86400000).toISOString().slice(0, 10);
const problema = t => Object.assign(new Error(t), { deSpus: t });

function verifica(a) {
  let u = null;
  try { u = new URL(a.replace(/^webcals?:/i, "https:")); } catch (e) { throw problema("adresa nu e completă"); }
  const deProba = process.env.NODE_ENV === "development" && u.protocol === "http:" && u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !deProba) throw problema("adresa trebuie să înceapă cu https");
  return u;
}

async function descarca(a) {
  const semnal = AbortSignal.timeout(8000);
  try {
    let u = verifica(a), r = null;
    for (let k = 0; ; k++) {
      r = await fetch(u, { redirect: "manual", signal: semnal, headers: { Accept: "text/calendar" } });
      const l = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
      if (!l) break;
      if (r.body) await r.body.cancel();
      if (k >= 3) throw problema("adresa trimite în altă parte");
      u = verifica(new URL(l, u).href);
    }
    if (r.status === 404 || r.status === 403 || r.status === 401) throw problema("Google nu mai recunoaște adresa. Ia-o din nou din Google Calendar");
    if (!r.ok || !r.body) throw problema("Google a răspuns cu eroarea " + r.status);
    const b = []; let n = 0;
    for await (const x of r.body) { n += x.length; if (n > LIMITA) throw problema("calendarul e prea mare"); b.push(Buffer.from(x)); }
    const t = Buffer.concat(b).toString("utf8");
    if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(t)) throw problema("la adresa aceea nu e un calendar iCal");
    return t;
  } catch (e) {
    if (e.deSpus) throw e;
    throw problema(semnal.aborted ? "Google nu a răspuns la timp" : "nu am putut ajunge la Google");
  }
}

function alCui(a) {
  try { const m = /\/ical\/([^/]+)\//.exec(new URL(a).pathname); return m ? decodeURIComponent(m[1]).toLowerCase() : ""; } catch (e) { return ""; }
}

async function citesteTot(l) {
  const de = zi(-35), pana = zi(120);
  const r = await Promise.allSettled(l.map(async a => citeste(await descarca(a), de, pana, alCui(a))));
  const o = { ts: Date.now(), nume: [], ev: [], erori: [], lipsa: [] }, vazut = new Set();
  r.forEach((x, i) => {
    const n = x.status === "fulfilled" ? x.value.nume : "", al = l.length > 1 ? "Calendarul " + (i + 1) : "Google Calendar";
    o.nume.push(n && !n.includes("@") ? n.slice(0, 60) : al);
    if (x.status !== "fulfilled") { o.lipsa.push(i); o.erori.push(al + ": " + ((x.reason && x.reason.deSpus) || "nu am putut citi calendarul") + "."); return; }
    x.value.ev.forEach(e => { if (vazut.has(e.id)) return; vazut.add(e.id); e.c = i; e.cal = o.nume[i]; o.ev.push(e); });
  });
  o.ev.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  if (o.ev.length > CATE) { const h = zi(-7), v = o.ev.filter(e => (e.pana || e.data) >= h); o.ev = v.slice(0, CATE); }
  return o;
}

module.exports = async (req, res) => {
  if (!pregateste(req, res, "GET")) return;
  if (req.method !== "GET") return res.status(405).json({ eroare: "Metodă nepermisă." });
  try {
    const l = adrese(); if (!l.length) return res.status(200).json({ conectat: false });
    const semn = crypto.createHash("sha256").update(l.join("\n")).digest("hex").slice(0, 16), acum = new URL(req.url || "/", "http://x").searchParams.get("acum") === "1";
    let o = null;
    if (!acum) { try { const v = await redis(["GET", LOC]), p = v ? JSON.parse(v) : null; if (p && p.semn === semn) o = p.o; } catch (e) {} }
    if (!o) {
      o = await citesteTot(l);
      if (o.lipsa.length) console.error("gcal: " + o.lipsa.length + " din " + l.length + " necitite");
      try { await redis(["SET", LOC, JSON.stringify({ semn: semn, o: o }), "EX", o.lipsa.length ? 60 : TINE]); } catch (e) { console.error("gcal: nu am putut păstra"); }
    }
    return res.status(200).json(Object.assign({ conectat: true }, o));
  } catch (e) {
    console.error("gcal: citire picată");
    return res.status(500).json({ eroare: "Nu am putut citi Google Calendar." });
  }
};
