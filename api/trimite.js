const { QueueClient } = require("@vercel/queue");
const { trimiteDacaMaiE } = require("./_anunturi");

module.exports = new QueueClient().handleNodeCallback(async mesaj => {
  const r = await trimiteDacaMaiE(String((mesaj && mesaj.k) || ""));
  if (r.stare === "devreme") throw Object.assign(new Error("devreme"), { ramase: r.ramase });
}, {
  retry: (e, meta) => e && e.ramase ? { afterSeconds: Math.min(e.ramase, 43200) } : meta.deliveryCount > 6 ? { acknowledge: true } : { afterSeconds: 30 }
});
