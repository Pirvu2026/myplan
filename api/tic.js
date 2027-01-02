const { tic } = require("./_anunturi");
const { sincronizeaza } = require("./_google");
const { regulaRep } = require("./flux");

module.exports = async (req, res) => {
  let r = null, cod = 200;
  try { r = await tic(); } catch (e) { console.error("tic:", e.message); cod = 500; r = { eroare: e.message }; }
  try { await sincronizeaza(regulaRep, { timp: 15000 }); } catch (e) { console.error("tic: google picat"); }
  res.status(cod).json(r);
};
