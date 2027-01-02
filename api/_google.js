const crypto = require("crypto");
const { redis } = require("./_redis");
const { utc, perete, desfasoara, regula, ZONA } = require("./_ics");

const LOC = "caiet:google", HARTA = "caiet:google:harta", LACAT = "caiet:google:lacat", ZI = 86400000;
const INAPOI = 7, INAINTE = 120, REPETATE = 60, PACHET = 12, MAX = 600;
const FARA = { ev: false, teste: false, termene: false, lucru: false };
const json = v => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const problema = (t, cod) => Object.assign(new Error(t), { deSpus: t, cod: cod || 502 });

const w0 = d => Date.parse(d + "T00:00:00Z");
const eZi = d => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(w0(d));
const plus = (d, n) => new Date(w0(d) + n * ZI).toISOString().slice(0, 10);
const minute = o => { const p = String(o || "").split(":"); return Math.min(1439, (+p[0] || 0) * 60 + (+p[1] || 0)); };
const azi = () => new Date(perete(ZONA, Date.now())).toISOString().slice(0, 10);
const moment = (d, ora) => utc(ZONA, w0(d) + minute(ora) * 60000);
const vrea = (x, ce) => x.gc === true || (x.gc !== false && !!ce);
const suma = x => crypto.createHash("sha1").update(JSON.stringify([x.t, x.zi, x.de, x.la, x.loc || ""])).digest("base64url").slice(0, 12);

function dorite(c, ce, regulaRep) {
  const s = c.data || {}, L = new Map((s.liste || []).map(l => [l.id, l])), M = new Map((s.materii || []).map(m => [m.id, m])), h = azi(), A = plus(h, -INAPOI), B = plus(h, INAINTE), r = new Map();
  const pune = (id, titlu, data, pana, ora, durata, loc) => {
    if (data > B || (pana || data) < A || r.size >= MAX) return;
    const x = { id: String(id).slice(0, 80), t: String(titlu || "Fără titlu").slice(0, 250), zi: !ora, u: pana || data };
    if (ora) { const a = moment(data, ora); x.de = new Date(a).toISOString(); x.la = new Date(a + Math.max(5, durata || 60) * 60000).toISOString(); } else { x.de = data; x.la = plus(pana && pana > data ? pana : data, 1); }
    if (loc) x.loc = String(loc).slice(0, 250);
    r.set(x.id, x);
  };
  (s.evenimente || []).forEach(v => {
    if (!v || !v.id || !eZi(v.data) || !vrea(v, ce.ev)) return;
    const n = eZi(v.pana) && v.pana > v.data ? Math.round((w0(v.pana) - w0(v.data)) / ZI) : 0, q = regulaRep(v);
    if (!q) { pune(v.id, v.titlu, v.data, n ? v.pana : null, v.ora, v.durata, v.loc); return; }
    const g = regula(q.text.replace(/;?UNTIL=[^;]*/, "")); if (eZi(v.rep.pana)) g.pana = w0(v.rep.pana) + ZI - 1000;
    desfasoara(g, w0(q.data), w0(A) - n * ZI, w0(plus(h, REPETATE))).forEach(w => { const d = new Date(w).toISOString().slice(0, 10); if (!q.fara.includes(d)) pune(v.id + "@" + d, v.titlu, d, n ? plus(d, n) : null, v.ora, v.durata, v.loc); });
  });
  (s.elemente || []).forEach(e => {
    if (!e || !e.id) return;
    const l = L.get(e.lista) || {}, m = M.get(e.materie), test = l.rolOrar === "test", cu = (m ? m.nume + ": " : "") + (e.titlu || "Fără titlu");
    if (eZi(e.data) && vrea(e, test ? ce.teste : ce.termene) && (test || !e.gata)) pune(e.id, test && !/test|tez[aă]|exam|simular/i.test(e.titlu || "") ? "Test, " + cu : cu, e.data, null, e.dataOra || null, test ? e.durata || 50 : 30);
    if (!vrea(e, ce.lucru)) return;
    const zile = [e.lucru].concat(Array.isArray(e.lucruMai) ? e.lucruMai : []), merge = (z, gata) => eZi(z) && (!gata || z <= h);
    Object.keys(e.ore || {}).forEach(z => { const o = e.ore[z]; if (merge(z, e.gata) && zile.includes(z) && o && o.o) pune(e.id + "-" + z, "Lucrez: " + cu, z, null, o.o, o.d || e.durata || l.durata || 30); });
    (e.subpasi || []).forEach(p => { if (p && p.ora && merge(p.lucru, p.gata || e.gata)) pune(e.id + "-" + p.id, "Lucrez: " + p.text + " (" + cu + ")", p.lucru, null, p.ora, p.durata || 30); });
  });
  return r;
}

function verifica(a) {
  let u = null;
  try { u = new URL(String(a || "").trim()); } catch (e) { throw problema("Adresa nu e completă.", 400); }
  const deProba = process.env.NODE_ENV === "development" && u.protocol === "http:" && u.hostname === "127.0.0.1";
  if (!deProba && (u.protocol !== "https:" || u.hostname !== "script.google.com" || !/\/macros\/(?:[\w.-]+\/)?s\/[\w-]+\/exec$/.test(u.pathname))) throw problema(/\/dev$|\/edit/.test(u.pathname) ? "Asta e adresa de editare. Îți trebuie cea de la Implementare, care se termină în /exec." : "Adresa trebuie să înceapă cu https://script.google.com și să se termine în /exec.", 400);
  return u.origin + u.pathname;
}

async function cheama(g, corp) {
  let r = null, t = "", j = null;
  try { r = await fetch(g.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ secret: g.secret }, corp)), signal: AbortSignal.timeout(35000) }); t = await r.text(); } catch (e) { throw problema("Scriptul din Google nu a răspuns la timp."); }
  try { j = JSON.parse(t); } catch (e) {}
  if (!j) throw problema(r.status === 401 || r.status === 403 || /accounts\.google\.com|ServiceLogin/.test(r.url + t.slice(0, 20000)) ? "Scriptul cere autentificare. La Implementare, pune „Cine are acces” pe „Oricine”." : r.status === 404 ? "La adresa aceea nu mai e niciun script." : "Scriptul din Google a dat o eroare. Verifică dacă ai copiat tot codul și ai dat permisiunea.");
  if (!j.ok) throw problema(j.eroare === "cod" ? "Scriptul are alt cod decât Caietul. Copiază-l din nou de aici." : j.eroare === "ocupat" ? "Scriptul lucrează deja. Mai încearcă într-un minut." : "Google a refuzat: " + String(j.eroare || "fără motiv").slice(0, 160));
  return j;
}

async function trimite(g, harta, vrut, sfarsit) {
  const veche = plus(azi(), -INAPOI), h = harta.h;
  harta.u = harta.u || [];
  Object.keys(h).forEach(id => { if (!vrut.has(id) && h[id][1] < veche) { delete h[id]; harta.u.push(id); } });
  const treaba = () => Object.keys(h).filter(id => !vrut.has(id)).map(id => ({ scoate: id })).concat(Array.from(vrut.values()).filter(x => !h[x.id] || h[x.id][0] !== suma(x)).map(x => ({ pune: x })));
  let l = treaba(), reluat = false;
  while (l.length && Date.now() < sfarsit) {
    const p = l.slice(0, PACHET), u = harta.u.slice(0, 200), r = await cheama(g, { uita: u, scoate: p.filter(x => x.scoate).map(x => x.scoate), pune: p.filter(x => x.pune).map(x => ({ id: x.pune.id, t: x.pune.t, zi: x.pune.zi, de: x.pune.de, la: x.pune.la, loc: x.pune.loc || "" })) });
    if (harta.cal && r.calendar && r.calendar !== harta.cal && !reluat) { Object.keys(h).forEach(id => delete h[id]); reluat = true; }
    harta.cal = r.calendar || harta.cal; harta.u = harta.u.slice(u.length);
    const f = new Set(r.facute || []);
    p.forEach(x => { const id = x.scoate || x.pune.id; if (!f.has(id)) return; if (x.scoate) delete h[id]; else h[id] = [suma(x.pune), x.pune.u]; });
    await redis(["SET", HARTA, JSON.stringify(harta)]);
    if (!f.size) throw problema(r.motiv ? "Google a refuzat: " + String(r.motiv).slice(0, 160) : "Google nu a primit evenimentele.");
    l = treaba();
  }
  return l.length;
}

async function cuLacat(f) {
  const eu = crypto.randomBytes(8).toString("hex");
  if (await redis(["SET", LACAT, eu, "NX", "EX", 120]) === null) return { ocupat: true };
  try { return await f(); } finally { try { if (await redis(["GET", LACAT]) === eu) await redis(["DEL", LACAT]); } catch (e) {} }
}

async function sincronizeaza(regulaRep, o) {
  o = o || {};
  let g = json(await redis(["GET", LOC])); if (!g || !g.url) return { conectat: false };
  return cuLacat(async () => {
    const c = json(await redis(["GET", "caiet"])) || {}, harta = json(await redis(["GET", HARTA])) || { h: {} }, vrut = o.goleste ? new Map() : dorite(c, Object.assign({}, FARA, g.ce), regulaRep);
    let raman = 0, eroare = "";
    try { if (o.tot) { const a = await cheama(g, { are: true }), t = plus(azi(), 1); harta.h = {}; harta.cal = a.calendar; (a.are || []).forEach(id => harta.h[id] = ["", t]); } raman = await trimite(g, harta, vrut, Date.now() + (o.timp || 20000)); } catch (e) { if (!e.deSpus) throw e; eroare = e.deSpus; }
    const n = json(await redis(["GET", LOC])); if (n && n.url === g.url) { g = n; g.ts = eroare ? g.ts || 0 : Date.now(); g.eroare = eroare; await redis(["SET", LOC, JSON.stringify(g)]); }
    return { conectat: true, raman: raman, eroare: eroare, cate: Object.keys(harta.h).length };
  });
}

function scriptul(secret) {
  return `const SECRET = "${secret}";

function doPost(e) {
  let c = {};
  try { c = JSON.parse(e.postData.contents); } catch (x) {}
  if (c.secret !== SECRET) return raspuns({ ok: false, eroare: "cod" });
  const lacat = LockService.getScriptLock();
  if (!lacat.tryLock(20000)) return raspuns({ ok: false, eroare: "ocupat" });
  const P = PropertiesService.getScriptProperties();
  try {
    const cal = calendarul(P), ids = P.getProperties(), facute = [];
    let motiv = "";
    const scoate = id => {
      const g = ids["e:" + id];
      if (!g) return;
      let ev = null;
      try { ev = cal.getEventById(g); } catch (x) {}
      if (ev) { try { ev.deleteEvent(); } catch (x) { if (!/not exist|not found|nu exist/i.test(String(x))) throw x; } }
      P.deleteProperty("e:" + id);
      delete ids["e:" + id];
    };
    (c.uita || []).forEach(id => { P.deleteProperty("e:" + id); delete ids["e:" + id]; });
    try {
      (c.scoate || []).forEach(id => { scoate(id); facute.push(id); });
      (c.pune || []).forEach(x => {
        scoate(x.id);
        const o = { description: "Din Caiet. Se schimbă doar de acolo.", location: x.loc || "" };
        const zi = d => { const p = d.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2], 12); };
        const ev = x.zi ? cal.createAllDayEvent(x.t, zi(x.de), zi(x.la), o) : cal.createEvent(x.t, new Date(x.de), new Date(x.la), o);
        P.setProperty("e:" + x.id, ev.getId());
        facute.push(x.id);
      });
    } catch (x) { motiv = String(x && x.message || x); }
    return raspuns({ ok: true, calendar: Utilities.base64EncodeWebSafe(cal.getId()).slice(0, 24), nume: cal.getName(), facute: facute, motiv: motiv, are: c.are ? Object.keys(ids).filter(k => k.indexOf("e:") === 0).map(k => k.slice(2)) : undefined });
  } catch (x) {
    return raspuns({ ok: false, eroare: String(x && x.message || x) });
  } finally {
    lacat.releaseLock();
  }
}

function calendarul(P) {
  const id = P.getProperty("calendar"), vechi = id ? CalendarApp.getCalendarById(id) : null;
  if (vechi) return vechi;
  P.deleteAllProperties();
  const nou = CalendarApp.createCalendar("Caiet", { timeZone: "${ZONA}", selected: true });
  P.setProperty("calendar", nou.getId());
  return nou;
}

function raspuns(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function daPermisiunea() {
  calendarul(PropertiesService.getScriptProperties());
}
`;
}

module.exports = { LOC, HARTA, FARA, json, dorite, verifica, cheama, sincronizeaza, scriptul, problema };
