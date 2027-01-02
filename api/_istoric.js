const { redis } = require("./_redis");

const LISTA = "caiet:conv", UNA = "caiet:conv:", MAX = 100, LIMITA = 1.5e6;
const json = v => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const eId = x => typeof x === "string" && /^[a-z0-9]{6,40}$/.test(x);

async function lista() {
  const r = await redis(["HGETALL", LISTA]) || [], l = [], a = Array.isArray(r) ? r : [].concat(...Object.entries(r));
  for (let i = 0; i < a.length; i += 2) { const o = json(a[i + 1]); if (o && eId(a[i])) l.push(Object.assign(o, { id: a[i] })); }
  return l.sort((x, y) => y.la - x.la);
}

async function una(id) { return eId(id) ? json(await redis(["GET", UNA + id])) : null; }

async function pune(v, baza) {
  if (!v || !eId(v.id) || !v.c || !Array.isArray(v.c.m) || !Array.isArray(v.c.v) || !v.c.v.length) return { cod: 400, eroare: "Conversația nu se poate salva." };
  const c = JSON.stringify(v.c); if (c.length > LIMITA) return { cod: 413, eroare: "Conversația e prea lungă ca să fie salvată." };
  const are = json(await redis(["HGET", LISTA, v.id])); if (are && are.la !== baza) return { cod: 409, eroare: "Conversația s-a schimbat pe alt dispozitiv." };
  const la = Math.max(Date.now(), are ? are.la + 1 : 0), o = { titlu: String(v.titlu || "").replace(/\s+/g, " ").trim().slice(0, 90) || "Conversație", la: la, model: String(v.model || "").slice(0, 20), n: Math.max(0, Math.min(999, Math.round(+v.n) || 0)) };
  await redis(["SET", UNA + v.id, c]); await redis(["HSET", LISTA, v.id, JSON.stringify(o)]);
  if (!are) { const l = await lista(); for (const x of l.slice(MAX)) await sterge(x.id); }
  return { cod: 200, la: la };
}

async function sterge(id) { if (!eId(id)) return; await redis(["HDEL", LISTA, id]); await redis(["DEL", UNA + id]); }

module.exports = { lista, una, pune, sterge };
