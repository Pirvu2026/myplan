const crypto = require("crypto");

const ZONA = "Europe/Bucharest", ZI = 86400000;
const WINDOWS = { "GTB Standard Time": ZONA, "E. Europe Standard Time": ZONA, "W. Europe Standard Time": "Europe/Berlin", "Romance Standard Time": "Europe/Paris", "Central Europe Standard Time": "Europe/Budapest", "Central European Standard Time": "Europe/Warsaw", "GMT Standard Time": "Europe/London", "FLE Standard Time": "Europe/Kiev", "Eastern Standard Time": "America/New_York", "Pacific Standard Time": "America/Los_Angeles" };
const ZILE = { MO: 0, TU: 1, WE: 2, TH: 3, FR: 4, SA: 5, SU: 6 };

const formate = new Map();
function format(z) {
  if (!formate.has(z)) {
    let f = null;
    try { f = new Intl.DateTimeFormat("en-US", { timeZone: z, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); } catch (e) {}
    formate.set(z, f);
  }
  return formate.get(z);
}
function perete(z, ms) {
  const p = {};
  format(z).formatToParts(ms).forEach(x => { p[x.type] = +x.value; });
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
function utc(z, w) {
  if (z.parti) return w - decalajVtz(z, w);
  const d = perete(z, w) - w, t = w - d, d2 = perete(z, t) - t;
  return d2 === d ? t : w - d2;
}
function decalajVtz(z, w) {
  let ales = null, cand = -Infinity;
  z.parti.forEach(p => {
    let t = p.start <= w ? p.start : -Infinity;
    if (p.rr) desfasoara(p.rr, p.start, w - 800 * ZI, w).forEach(x => { t = Math.max(t, x); });
    if (t > cand) { cand = t; ales = p; }
  });
  return ales ? ales.la : z.parti[0].dela;
}

const iso = w => new Date(w).toISOString().slice(0, 10);
const ziDin = w => Math.floor(w / ZI) * ZI;
const ziSapt = w => (new Date(w).getUTCDay() + 6) % 7;
const nrSapt = w => { const j = w + (3 - ziSapt(w)) * ZI, a = Date.UTC(new Date(j).getUTCFullYear(), 0, 1); return 1 + Math.floor((j - a) / ZI / 7); };

function desfasoara(r, s, de, pana) {
  const f = r.FREQ, pas = Math.max(1, parseInt(r.INTERVAL, 10) || 1), cate = parseInt(r.COUNT, 10) || 0, d0 = ziDin(s), ora = s - d0, S = new Date(s), rez = [];
  if (!/^(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(f)) return s >= de && s <= pana ? [s] : [];
  const num = k => r[k] ? r[k].split(",").map(Number).filter(Number.isInteger) : null;
  const BM = num("BYMONTH"), BMD = num("BYMONTHDAY"), BYD = num("BYYEARDAY"), BWN = num("BYWEEKNO"), SP = num("BYSETPOS"), W = ZILE[r.WKST] || 0;
  const BD = r.BYDAY ? r.BYDAY.split(",").map(x => /^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(x)).filter(Boolean).map(m => ({ n: parseInt(m[1], 10) || 0, z: ZILE[m[2]] })) : null;
  const inLuna = d => !BM || BM.includes(new Date(d).getUTCMonth() + 1), peZi = d => !BD || BD.some(b => b.z === ziSapt(d));
  const intre = (a, b) => { const l = []; for (let d = a; d < b; d += ZI) l.push(d); return l; };
  const cuNr = (a, b) => [].concat(...BD.map(x => { const l = intre(a, b).filter(d => ziSapt(d) === x.z); return x.n ? [l[x.n > 0 ? x.n - 1 : l.length + x.n]] : l; })).filter(d => d !== undefined);
  const inZile = d => { const x = new Date(d), n = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); return !BMD || BMD.includes(x.getUTCDate()) || BMD.includes(x.getUTCDate() - 1 - n); };
  const luna = (y, m) => {
    const a = Date.UTC(y, m, 1), b = Date.UTC(y, m + 1, 1), n = (b - a) / ZI;
    if (BMD) return BMD.map(k => k > 0 ? k : n + 1 + k).filter(k => k >= 1 && k <= n).map(k => a + (k - 1) * ZI).filter(peZi);
    if (BD) return cuNr(a, b);
    return S.getUTCDate() <= n ? [a + (S.getUTCDate() - 1) * ZI] : [];
  };
  const an = y => {
    const a = Date.UTC(y, 0, 1), b = Date.UTC(y + 1, 0, 1), n = (b - a) / ZI;
    if (BYD) return BYD.map(k => k > 0 ? k : n + 1 + k).filter(k => k >= 1 && k <= n).map(k => a + (k - 1) * ZI).filter(d => inLuna(d) && peZi(d));
    if (BWN) return intre(a, b).filter(d => BWN.includes(nrSapt(d)) && inLuna(d) && (BD ? peZi(d) : ziSapt(d) === ziSapt(s)));
    if (BD && !BM && !BMD) return cuNr(a, b);
    return [].concat(...(BM ? BM.map(m => m - 1).filter(m => m >= 0 && m < 12) : BMD ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [S.getUTCMonth()]).map(m => luna(y, m)));
  };
  const s0 = d0 - ((ziSapt(d0) - W + 7) % 7) * ZI, y0 = S.getUTCFullYear(), m0 = S.getUTCMonth(), D = new Date(de);
  const perioada = f === "DAILY" ? k => [d0 + k * ZI, d => [d].filter(x => inLuna(x) && peZi(x) && inZile(x))]
    : f === "WEEKLY" ? k => [s0 + 7 * k * ZI, d => intre(d, d + 7 * ZI).filter(x => inLuna(x) && (BD ? peZi(x) : ziSapt(x) === ziSapt(s)))]
      : f === "MONTHLY" ? k => [Date.UTC(y0, m0 + k, 1), d => inLuna(d) ? luna(new Date(d).getUTCFullYear(), new Date(d).getUTCMonth()) : []]
        : k => [Date.UTC(y0 + k, 0, 1), d => an(new Date(d).getUTCFullYear())];
  const unde = f === "DAILY" ? (de - d0) / ZI : f === "WEEKLY" ? (de - s0) / ZI / 7 : f === "MONTHLY" ? (D.getUTCFullYear() - y0) * 12 + D.getUTCMonth() - m0 : D.getUTCFullYear() - y0;
  let k = cate ? 0 : Math.max(0, Math.floor(unde / pas) - 1) * pas, n = 0;
  for (let i = 0; i < 60000; i++, k += pas) {
    const p = perioada(k); if (p[0] > pana) break;
    let l = Array.from(new Set(p[1](p[0]))).sort((a, b) => a - b);
    if (SP) l = Array.from(new Set(SP.map(x => l[x > 0 ? x - 1 : l.length + x]).filter(x => x !== undefined))).sort((a, b) => a - b);
    for (const d of l) {
      const t = d + ora; if (t < s) continue;
      if ((r.pana !== undefined && t > r.pana) || t > pana) return rez;
      if (t >= de) rez.push(t);
      if (cate && ++n >= cate) return rez;
    }
  }
  return rez;
}

function linie(l) {
  let i = 0, q = false; for (; i < l.length; i++) { if (l[i] === '"') q = !q; else if (l[i] === ":" && !q) break; }
  if (i >= l.length) return null;
  const c = l.slice(0, i).match(/(?:[^;"]|"[^"]*")+/g) || [], p = {};
  c.slice(1).forEach(x => { const e = x.indexOf("="); if (e > 0) p[x.slice(0, e).toUpperCase()] = x.slice(e + 1).replace(/^"|"$/g, ""); });
  return { n: (c[0] || "").toUpperCase(), p: p, v: l.slice(i + 1) };
}
const text = v => String(v || "").replace(/\\([nN,;\\])/g, (m, c) => c === "n" || c === "N" ? "\n" : c);
function simplu(t) {
  return t.slice(0, 4000).replace(/<\s*(br|\/p|\/div|\/li)[^>]*>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}
function moment(l, v) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(String(v === undefined ? l.v : v).trim()); if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31 || +m[1] < 1900 || +m[1] > 2200) return null;
  return { w: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] || 0, +m[5] || 0, +m[6] || 0), zi: !m[4], z: m[7] ? "UTC" : l.p.TZID || "" };
}
function durata(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v).trim()); if (!m || m[1] === "-") return null;
  return ((+m[2] || 0) * 7 + (+m[3] || 0)) * ZI + ((+m[4] || 0) * 3600 + (+m[5] || 0) * 60 + (+m[6] || 0)) * 1000;
}
function decalaj(v) { const m = /^([+-])(\d\d)(\d\d)(\d\d)?$/.exec(String(v).trim()); return m ? (m[1] === "-" ? -1 : 1) * ((+m[2]) * 3600 + (+m[3]) * 60 + (+m[4] || 0)) * 1000 : 0; }
function regula(v) { const r = {}; String(v).trim().toUpperCase().split(";").forEach(x => { const e = x.indexOf("="); if (e > 0) r[x.slice(0, e)] = x.slice(e + 1); }); return r; }

function structura(t) {
  const cal = { nume: "", zona: "", vtz: new Map(), ev: [] }, stiva = [];
  t.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n").forEach(x => {
    const l = x ? linie(x) : null; if (!l) return;
    const sus = stiva[stiva.length - 1];
    if (l.n === "BEGIN") { stiva.push({ tip: l.v.trim().toUpperCase(), l: {}, sub: [] }); return; }
    if (l.n === "END") {
      const c = stiva.pop(); if (!c) return;
      if (c.tip === "VEVENT") cal.ev.push(c.l);
      else if (c.tip === "VTIMEZONE" && c.l.TZID) cal.vtz.set(c.l.TZID[0].v.trim(), c);
      else if (/^(STANDARD|DAYLIGHT)$/.test(c.tip) && stiva.length) stiva[stiva.length - 1].sub.push(c.l);
      return;
    }
    if (!sus) return;
    if (sus.tip === "VCALENDAR") { if (l.n === "X-WR-CALNAME" && !cal.nume) cal.nume = text(l.v).trim(); else if (l.n === "X-WR-TIMEZONE") cal.zona = l.v.trim(); return; }
    (sus.l[l.n] = sus.l[l.n] || []).push(l);
  });
  if (!format(cal.zona || "?")) cal.zona = ZONA;
  return cal;
}
function zonaDe(cal, id) {
  if (!id) return cal.zona; if (id === "UTC" || format(id)) return id;
  const c = cal.vtz.get(id), x = c && c.l["X-LIC-LOCATION"] && c.l["X-LIC-LOCATION"][0].v.trim(), s = /([A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?)$/.exec(id);
  if (x && format(x)) return x; if (s && format(s[1])) return s[1]; if (WINDOWS[id]) return WINDOWS[id];
  if (c && !c.parti) c.parti = c.sub.map(p => { const s0 = p.DTSTART && moment(p.DTSTART[0]); if (!s0) return null; const rr = p.RRULE ? regula(p.RRULE[0].v) : null, u = rr && rr.UNTIL ? moment({ p: {} }, rr.UNTIL) : null, dela = decalaj((p.TZOFFSETFROM || [{}])[0].v); if (u) rr.pana = u.w + (u.z ? dela : 0); return { start: s0.w, rr: rr, dela: dela, la: decalaj((p.TZOFFSETTO || [{}])[0].v) }; }).filter(Boolean);
  return c && c.parti.length ? c : cal.zona;
}

const amprenta = (t, n) => crypto.createHash("sha256").update(t).digest("hex").slice(0, n);

function citeste(continut, de, pana, eu) {
  const cal = structura(continut), grupe = new Map(), rez = [], A = Date.parse(de) - 2 * ZI, B = Date.parse(pana) + 2 * ZI;
  const unul = (e, k) => e[k] ? e[k][0] : null, val = (e, k) => e[k] ? text(e[k][0].v).trim() : "";
  cal.ev.forEach((e, i) => {
    const s = unul(e, "DTSTART") && moment(unul(e, "DTSTART")); if (!s) return;
    const uid = val(e, "UID") || "fara-" + i; if (/@caiet$/i.test(uid)) return;
    e.s = s; e.z = s.zi ? null : zonaDe(cal, s.z);
    const g = grupe.get(uid) || { uid: uid, m: null, ex: [] }; grupe.set(uid, g);
    if (e["RECURRENCE-ID"]) g.ex.push(e); else if (!g.m || (+val(e, "SEQUENCE") || 0) >= (+val(g.m, "SEQUENCE") || 0)) g.m = e;
  });
  const chei = (cal2, l, v) => { const m = moment(l, v); if (!m) return []; return m.zi ? ["d" + iso(m.w)] : ["t" + utc(zonaDe(cal2, m.z), m.w)]; };
  const cat = e => {
    const f = unul(e, "DTEND") && moment(unul(e, "DTEND")), d = e.DURATION ? durata(e.DURATION[0].v) : null;
    if (e.s.zi) return Math.max(1, Math.round((f ? f.w - e.s.w : d || ZI) / ZI)) * ZI;
    return Math.max(0, f ? (f.zi ? utc(e.z, f.w) : utc(zonaDe(cal, f.z), f.w)) - utc(e.z, e.s.w) : d || 0);
  };
  const refuzat = e => !!eu && (e.ATTENDEE || []).some(a => a.p.PARTSTAT === "DECLINED" && a.v.trim().toLowerCase().replace(/^mailto:/, "") === eu);
  const pune = (g, e, w, cheie, serie) => {
    if (w > B) return;
    if (val(e, "STATUS").toUpperCase() === "CANCELLED" || refuzat(e)) return;
    const n = e.cat === undefined ? e.cat = cat(e) : e.cat; if (w + n < A) return;
    const r = { id: amprenta(g.uid + (cheie ? "|" + cheie : ""), 16), titlu: simplu(val(e, "SUMMARY")).replace(/\n/g, " ").slice(0, 200) || "Fără titlu", data: "", pana: null, ora: null, durata: 0 };
    if (e.s.zi) { r.data = iso(w); if (n > ZI) r.pana = iso(w + n - ZI); }
    else {
      const t = utc(e.z, w), a = perete(ZONA, t), b = perete(ZONA, t + n), ora = x => { const d = new Date(x); return d.getUTCHours() + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
      r.data = iso(a);
      if (n < ZI) { r.ora = ora(a); r.durata = Math.round(n / 60000); }
      else { const u = iso(b - 60000); if (u > r.data) r.pana = u; if (a % ZI || b % ZI) { r.o1 = ora(a); r.o2 = ora(b); } }
    }
    if ((r.pana || r.data) < de || r.data > pana) return;
    const loc = simplu(val(e, "LOCATION")).slice(0, 160), ds = simplu(val(e, "DESCRIPTION")); if (loc) r.loc = loc; if (ds) r.descriere = ds.length > 300 ? ds.slice(0, 299).trim() + "…" : ds;
    if (serie) r.s = amprenta(g.uid, 10);
    rez.push(r);
  };
  const cheie = (e, w) => e.s.zi ? "d" + iso(w) : "t" + utc(e.z, w);
  grupe.forEach(g => {
    const m = g.m, rep = m && (m.RRULE || m.RDATE);
    const fara = new Set(); g.ex.forEach(e => { e.k = chei(cal, unul(e, "RECURRENCE-ID"))[0] || ""; fara.add(e.k); });
    if (m && !rep) { if (!g.ex.length) pune(g, m, m.s.w, "", false); else if (!fara.has(cheie(m, m.s.w))) pune(g, m, m.s.w, cheie(m, m.s.w), true); }
    if (m && rep) {
      (m.EXDATE || []).forEach(l => l.v.split(",").forEach(v => chei(cal, l, v).forEach(k => fara.add(k))));
      const lung = cat(m), date = new Set();
      if (!m.RRULE) date.add(m.s.w);
      (m.RRULE || []).forEach(l => {
        const r = regula(l.v);
        if (r.UNTIL) { const u = moment({ p: {} }, r.UNTIL); if (u) r.pana = u.zi && !m.s.zi ? u.w + ZI - 1000 : u.z && !m.s.zi ? (m.z.parti ? u.w + decalajVtz(m.z, u.w) : perete(m.z, u.w)) : m.s.zi ? ziDin(u.w) : u.w; }
        desfasoara(r, m.s.w, A - lung, B).forEach(w => date.add(w));
      });
      (m.RDATE || []).forEach(l => l.v.split(",").forEach(v => { const x = moment(l, v.split("/")[0]); if (!x) return; date.add(m.s.zi ? ziDin(x.w) : x.zi ? x.w + m.s.w % ZI : m.z.parti ? x.w : perete(m.z, utc(zonaDe(cal, x.z), x.w))); }));
      date.forEach(w => { if (w < A - lung || w > B) return; const k = cheie(m, w); if (!fara.has(k) && !fara.has("d" + iso(w))) pune(g, m, w, k, true); });
    }
    if (!(m && val(m, "STATUS").toUpperCase() === "CANCELLED")) g.ex.forEach(e => pune(g, e, e.s.w, e.k, true));
  });
  return { nume: cal.nume, ev: rez };
}

module.exports = { citeste, desfasoara, regula, moment, perete, utc, ZONA };
