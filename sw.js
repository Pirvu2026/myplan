const CACHE = "caiet-v3";
const DE_BAZA = ["./", "favicon.svg", "manifest.json", "icon-192.png", "icon-maskable.png", "insigna.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(DE_BAZA)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});

function cuTimeout(p, ms) {
  return new Promise((ok, nu) => {
    const t = setTimeout(() => nu(new Error("timeout")), ms);
    p.then(r => { clearTimeout(t); ok(r); }, e => { clearTimeout(t); nu(e); });
  });
}

self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url), pagina = r.mode === "navigate" && /\/(index\.html)?$/.test(u.pathname);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  e.respondWith((async () => {
    const retea = fetch(r).then(res => {
      if (res.ok && res.type === "basic") { const copie = res.clone(); caches.open(CACHE).then(c => c.put(pagina ? "./" : r, copie)); }
      return res;
    });
    try { return await cuTimeout(retea, pagina ? 1500 : 4000); }
    catch (err) {
      const m = await caches.match(pagina ? "./" : r, { ignoreSearch: true });
      return m || retea;
    }
  })());
});

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data.json(); } catch (err) {}
  e.waitUntil(self.registration.showNotification(d.titlu || "Caiet", {
    body: d.text || "", tag: d.id || "caiet", icon: "icon-192.png", badge: "insigna.png", data: { ref: d.ref || "", tip: d.tip || "" },
    actions: d.tip === "task" ? [{ action: "amana", title: "Nu pot acum" }, { action: "gata", title: "Am făcut-o" }] : []
  }));
});

function spune(client, mesaj) {
  return new Promise(ok => {
    const c = new MessageChannel(), t = setTimeout(() => ok(false), 1500);
    c.port1.onmessage = () => { clearTimeout(t); ok(true); };
    client.postMessage(mesaj, [c.port2]);
  });
}

self.addEventListener("notificationclick", e => {
  const d = e.notification.data || {}, act = e.action || "deschide";
  e.notification.close();
  e.waitUntil((async () => {
    const ferestre = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    ferestre.sort((a, b) => (b.visibilityState === "visible") - (a.visibilityState === "visible"));
    for (const f of ferestre) {
      if (act === "deschide") { try { await f.focus(); } catch (err) {} }
      if (await spune(f, { act, ref: d.ref })) return;
    }
    await self.clients.openWindow("./?act=" + act + "&ref=" + encodeURIComponent(d.ref || "azi"));
  })());
});
