const webpush = require("web-push");
const { redis } = require("./_redis");

const MINUT = 60000, ORA = 60 * MINUT;
const ORIZONT = 26 * ORA;
const TOPIC = "remindere";
const cheieRem = r => r.id + "|" + r.la;
const json = (v, gol) => { try { return v ? JSON.parse(v) : gol; } catch (e) { return gol; } };

function curata(lista) {
  if (!Array.isArray(lista)) return [];
  return lista.filter(r => r && typeof r.id === "string" && Number.isFinite(r.la)).slice(0, 300).map(r => ({
    id: r.id.slice(0, 120), la: Math.round(r.la), titlu: String(r.titlu || "Caiet").slice(0, 160),
    text: String(r.text || "").slice(0, 600), ref: String(r.ref || "").slice(0, 120), tip: String(r.tip || "").slice(0, 20)
  }));
}

async function pachet() {
  const p = json(await redis(["GET", "caiet:agenda"]), null);
  return p && Array.isArray(p.agenda) ? p : { ts: 0, agenda: [], locuri: [], azi: [] };
}

async function pune(mesaj, secunde) {
  const { QueueClient } = require("@vercel/queue");
  await new QueueClient().send(TOPIC, mesaj, {
    delaySeconds: secunde, retentionSeconds: Math.min(604800, secunde + 7200), idempotencyKey: mesaj.k
  });
}

async function programeaza(lista) {
  const acum = Date.now();
  const apropiate = lista.filter(r => r.la > acum - MINUT && r.la < acum + ORIZONT);
  if (!apropiate.length || !(await redis(["HLEN", "caiet:abonati"]))) return 0;
  const puse = json(await redis(["GET", "caiet:coada"]), {});
  const noi = apropiate.filter(r => !puse[cheieRem(r)]).slice(0, 60);
  if (!noi.length) return 0;
  const rez = await Promise.allSettled(noi.map(r => pune({ k: cheieRem(r) }, Math.max(0, Math.round((r.la - acum) / 1000)))));
  let n = 0;
  rez.forEach((x, i) => { if (x.status === "fulfilled") { puse[cheieRem(noi[i])] = noi[i].la; n++; } });
  Object.keys(puse).forEach(k => { if (puse[k] < acum - ORA) delete puse[k]; });
  await redis(["SET", "caiet:coada", JSON.stringify(puse)]);
  const esec = rez.find(x => x.status === "rejected");
  if (esec) console.error("coada:", esec.reason && esec.reason.message);
  return n;
}

async function salveazaPachet(c) {
  const p = await pachet();
  if (Array.isArray(c.agenda)) p.agenda = curata(c.agenda);
  if (Array.isArray(c.locuri)) p.locuri = c.locuri.slice(0, 80);
  if (Array.isArray(c.azi)) p.azi = c.azi.slice(0, 7);
  p.ts = Date.now();
  await redis(["SET", "caiet:agenda", JSON.stringify(p)]);
  try { await programeaza(p.agenda); } catch (e) { console.error("programare:", e.message); }
}

async function vapid() {
  let v = json(await redis(["GET", "caiet:vapid"]), null);
  if (!v) {
    await redis(["SET", "caiet:vapid", JSON.stringify(webpush.generateVAPIDKeys()), "NX"]);
    v = json(await redis(["GET", "caiet:vapid"]), null);
  }
  return v;
}

function subiect() {
  return "https://" + (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "vercel.app");
}

async function abonati() {
  const plat = (await redis(["HGETALL", "caiet:abonati"])) || [];
  const r = [];
  if (Array.isArray(plat)) for (let i = 0; i < plat.length; i += 2) r.push([plat[i], json(plat[i + 1], null)]);
  else Object.keys(plat).forEach(k => r.push([k, json(plat[k], null)]));
  return r.filter(x => x[1] && x[1].abonare);
}

async function trimiteTuturor(r) {
  const toti = await abonati(), rez = { trimise: 0, temporare: 0 };
  if (!toti.length) return rez;
  const v = await vapid(), corp = JSON.stringify({ titlu: r.titlu, text: r.text, id: r.id, ref: r.ref, tip: r.tip });
  const raspunsuri = await Promise.allSettled(toti.map(([, a]) => webpush.sendNotification(a.abonare, corp, {
    TTL: 3600, urgency: "high", timeout: 8000, vapidDetails: { subject: subiect(), publicKey: v.publicKey, privateKey: v.privateKey }
  })));
  for (let i = 0; i < raspunsuri.length; i++) {
    if (raspunsuri[i].status === "fulfilled") { rez.trimise++; continue; }
    const e = raspunsuri[i].reason || {}, cod = e.statusCode;
    if (cod === 404 || cod === 410) { await redis(["HDEL", "caiet:abonati", toti[i][0]]); continue; }
    if (!cod || cod === 429 || cod >= 500) rez.temporare++;
    console.error("push:", cod, e.body || e.message);
  }
  return rez;
}

async function trimiteDacaMaiE(k) {
  const r = (await pachet()).agenda.find(x => cheieRem(x) === k);
  if (!r) return { stare: "schimbat" };
  const ramase = Math.round((r.la - Date.now()) / 1000);
  if (ramase > 90) return { stare: "devreme", ramase };
  const semn = "caiet:trimis:" + k;
  if (!(await redis(["SET", semn, "1", "NX", "EX", 259200]))) return { stare: "deja" };
  const t = await trimiteTuturor(r);
  if (!t.trimise && t.temporare) { await redis(["DEL", semn]); throw new Error("Notificarea nu a plecat."); }
  return { stare: "trimis", trimise: t.trimise };
}

async function tic() {
  const l = (await pachet()).agenda, acum = Date.now();
  let intarziate = 0;
  if (await redis(["HLEN", "caiet:abonati"])) {
    for (const r of l) {
      if (r.la > acum - 90000 || r.la < acum - 2 * ORA) continue;
      try { if ((await trimiteDacaMaiE(cheieRem(r))).stare === "trimis") intarziate++; } catch (e) { console.error("tic:", e.message); }
    }
  }
  return { puse: await programeaza(l), intarziate };
}

module.exports = { salveazaPachet, pachet, vapid, trimiteTuturor, trimiteDacaMaiE, tic };
