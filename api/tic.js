const { tic } = require("./_anunturi");

module.exports = async (req, res) => {
  try { res.status(200).json(await tic()); }
  catch (e) { console.error("tic:", e.message); res.status(500).json({ eroare: e.message }); }
};
