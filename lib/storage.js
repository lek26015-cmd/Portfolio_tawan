// Picks where uploaded media goes: Cloudinary if its keys are in .env.local, else R2, else nothing
// (files stay in videos/ and deploy with the site).
const cloudinary = require("./cloudinary");
const r2 = require("./r2");

const none = {
  name: "", configured: () => false, label: () => "",
  isRemote: (src) => /^https?:\/\//.test(src || ""), keyFromUrl: () => null,
};

module.exports = cloudinary.configured() ? cloudinary : r2.configured() ? r2 : none;
