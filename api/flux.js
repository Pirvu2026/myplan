const crypto = require("crypto");
const { redis, pregateste, corpul } = require("./_redis");
const { utc, perete, ZONA } = require("./_ics");

const LOC = "caiet:flux", ZI = 86400000, TOT = { ev: true, teste: true, termene: true, lucru: true };
const json = v => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const suma = t => crypto.createHash("sha256").update(String(t)).digest();
const nou = ce => ({ k: crypto.randomBytes(32).toString("base64url"), ce: Object.assign({}, TOT, ce || {}), de: Date.now() });

const w0 = d => Date.parse(d + "T00:00:00Z");
const eZi = d => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(w0(d));
const plus = (d, n) => new Date(w0(d) + n * ZI).toISOString().slice(0, 10);
const minute = o => { const p = String(o || "").split(":"); return Math.min(1439, (+p[0] || 0) * 60 + (+p[1] || 0)); };
const lipit = d => d.replace(/-/g, "");
const local = w => new Date(w).toISOString().slice(0, 19).replace(/[-:]/g, "");
const zulu = ms => local(ms) + "Z";
const vrea = (x, ce) => x.gc === true || (x.gc !== false && !!ce);
const ziSapt = d => (new Date(w0(d)).getUTCDay() + 6) % 7;
const BY = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

const scapa = t => String(t).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ").replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
function pliaza(l) {
  let r = "", n = 0;
  for (const c of l) { const b = Buffer.byteLength(c); if (n + b > 75) { r += "\r\n "; n = 1; } r += c; n += b; }
  return r;
}

const FUS = ["BEGIN:VTIMEZONE", "TZID:" + ZONA, "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0300", "TZNAME:EEST", "DTSTART:19970330T030000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT", "BEGIN:STANDARD", "TZOFFSETFROM:+0300", "TZOFFSETTO:+0200", "TZNAME:EET", "DTSTART:19971026T040000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD", "END:VTIMEZONE"];

function regulaRep(v) {
  const r = v.rep; if (!r || !/^(zi|sapt|luna|an)$/.test(r.fel)) return null;
  const la = Math.max(1, Math.round(+r.la) || 1), p = [];
  let d = v.data, zile = (Array.isArray(r.zile) ? r.zile : []).filter(z => z >= 0 && z <= 6).sort();
  if (r.fel === "sapt") { if (!zile.length) zile = [ziSapt(d)]; for (let k = 0; k < 7 && !zile.includes(ziSapt(d)); k++) d = plus(d, 1); }
  p.push("FREQ=" + { zi: "DAILY", sapt: "WEEKLY", luna: "MONTHLY", an: "YEARLY" }[r.fel]);
  if (la > 1) p.push("INTERVAL=" + la);
  if (r.fel === "sapt") p.push("WKST=MO", "BYDAY=" + zile.map(z => BY[z]).join(","));
  if (eZi(r.pana)) p.push("UNTIL=" + (v.ora ? zulu(utc(ZONA, w0(r.pana) + ZI - 1000)) : lipit(r.pana)));
  return { data: d, text: p.join(";"), fara: (Array.isArray(r.fara) ? r.fara : Object.keys(r.fara || {})).filter(eZi).sort() };
}

function calendar(c, ce) {
  const s = c.data || {}, L = new Map((s.liste || []).map(l => [l.id, l])), M = new Map((s.materii || []).map(m => [m.id, m])), azi = new Date(perete(ZONA, Date.now())).toISOString().slice(0, 10), stamp = zulu(c.ts || Date.now());
  const r = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Caiet//RO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:" + scapa(s.nume || "Caiet"), "NAME:" + scapa(s.nume || "Caiet"), "X-WR-TIMEZONE:" + ZONA, "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"].concat(FUS);
  const pune = (id, titlu, data, pana, ora, durata, o) => {
    o = o || {}; const q = o.rep, w = ora ? w0(data) + minute(ora) * 60000 : 0;
    r.push("BEGIN:VEVENT", "UID:" + scapa(id) + "@caiet", "DTSTAMP:" + stamp, "SUMMARY:" + scapa(titlu || "Fără titlu"));
    if (ora) r.push("DTSTART;TZID=" + ZONA + ":" + local(w), "DTEND;TZID=" + ZONA + ":" + local(perete(ZONA, utc(ZONA, w) + Math.max(5, durata || 60) * 60000)));
    else r.push("DTSTART;VALUE=DATE:" + lipit(data), "DTEND;VALUE=DATE:" + lipit(plus(pana && pana > data ? pana : data, 1)));
    if (q) { r.push("RRULE:" + q.text); if (q.fara.length) r.push(ora ? "EXDATE;TZID=" + ZONA + ":" + q.fara.map(d => local(w0(d) + minute(ora) * 60000)).join(",") : "EXDATE;VALUE=DATE:" + q.fara.map(lipit).join(",")); }
    if (o.loc) r.push("LOCATION:" + scapa(o.loc));
    r.push("TRANSP:" + (o.liber ? "TRANSPARENT" : "OPAQUE"), "END:VEVENT");
  };
  (s.evenimente || []).forEach(v => {
    if (!v || !v.id || !eZi(v.data) || !vrea(v, ce.ev)) return;
    const q = regulaRep(v), sf = q ? (eZi(v.rep.pana) ? v.rep.pana : "9999") : v.pana || v.data; if (sf < plus(azi, -180)) return;
    const n = eZi(v.pana) && v.pana > v.data ? Math.round((w0(v.pana) - w0(v.data)) / ZI) : 0, d = q ? q.data : v.data;
    pune(v.id, v.titlu, d, n ? plus(d, n) : null, v.ora, v.durata, { rep: q, loc: v.loc, liber: !v.ora });
  });
  (s.elemente || []).forEach(e => {
    if (!e || !e.id) return;
    const l = L.get(e.lista) || {}, m = M.get(e.materie), test = l.rolOrar === "test", cu = (m ? m.nume + ": " : "") + (e.titlu || "Fără titlu");
    if (eZi(e.data) && e.data >= plus(azi, -60) && vrea(e, test ? ce.teste : ce.termene) && (test || !e.gata)) pune(e.id, test && !/test|tez[aă]|exam|simular/i.test(e.titlu || "") ? "Test, " + cu : cu, e.data, null, e.dataOra || null, test ? e.durata || 50 : 30, { liber: true });
    if (!vrea(e, ce.lucru) || e.gata) return;
    const zile = [e.lucru].concat(Array.isArray(e.lucruMai) ? e.lucruMai : []);
    Object.keys(e.ore || {}).forEach(z => { const o = e.ore[z]; if (eZi(z) && zile.includes(z) && o && o.o && z >= plus(azi, -30)) pune(e.id + "-" + lipit(z), "Lucrez: " + cu, z, null, o.o, o.d || e.durata || l.durata || 30); });
    (e.subpasi || []).forEach(p => { if (p && p.ora && eZi(p.lucru) && !p.gata && p.lucru >= plus(azi, -30)) pune(e.id + "-" + p.id, "Lucrez: " + p.text + " (" + cu + ")", p.lucru, null, p.ora, p.durata || 30); });
  });
  return r.concat("END:VCALENDAR").map(pliaza).join("\r\n") + "\r\n";
}

module.exports = async (req, res) => {
  const k = new URL(req.url || "/", "http://x").searchParams.get("k");
  if (k !== null) {
    res.setHeader("Cache-Control", "no-store");
    const gol = cod => { res.statusCode = cod; res.setHeader("Content-Type", "text/plain; charset=utf-8"); res.end(cod === 404 ? "Nu există." : "Mai încearcă."); };
    if (req.method !== "GET" && req.method !== "HEAD") return gol(404);
    try {
      const f = json(await redis(["GET", LOC])), bun = !!(f && f.k), ok = crypto.timingSafeEqual(suma(k), suma(bun ? f.k : crypto.randomBytes(32).toString("hex")));
      if (!bun || !ok) return gol(404);
      const t = calendar(json(await redis(["GET", "caiet"])) || {}, Object.assign({}, TOT, f.ce));
      res.statusCode = 200; res.setHeader("Content-Type", "text/calendar; charset=utf-8"); res.setHeader("Content-Disposition", 'inline; filename="caiet.ics"');
      return res.end(req.method === "HEAD" ? "" : t);
    } catch (e) { console.error("flux: citire picată"); return gol(503); }
  }
  if (!pregateste(req, res, "GET,POST")) return;
  try {
    let f = json(await redis(["GET", LOC]));
    if (req.method === "POST") {
      const c = corpul(req);
      if (c.sterge) { await redis(["DEL", LOC]); f = null; }
      else {
        if (!f || !f.k || c.nou) f = nou(f && f.ce);
        if (c.ce && typeof c.ce === "object") Object.keys(TOT).forEach(x => { if (typeof c.ce[x] === "boolean") f.ce[x] = c.ce[x]; });
        await redis(["SET", LOC, JSON.stringify(f)]);
      }
    } else if (req.method !== "GET") return res.status(405).json({ eroare: "Metodă nepermisă." });
    return res.status(200).json(f && f.k ? { k: f.k, ce: Object.assign({}, TOT, f.ce) } : { k: null, ce: TOT });
  } catch (e) { console.error("flux:", e.message); return res.status(500).json({ eroare: "Nu am putut face linkul." }); }
};

module.exports.regulaRep = regulaRep;
