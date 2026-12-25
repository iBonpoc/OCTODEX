/** A plan-like photo for the e2e of «Обвести по фото» (#3557): a paper-white sheet with a dark house outline, a dimension line and a scale bar — so a screenshot shows a plan, not a flat grey. */
const zlib = require("zlib");
const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
function planPng(w = 240, h = 320) {
  const px = Buffer.alloc(w * h, 245);
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = v; };
  const rect = (x0, y0, x1, y1, v, t = 3) => { for (let i = 0; i < t; i++) { for (let x = x0; x <= x1; x++) { set(x, y0 + i, v); set(x, y1 - i, v); } for (let y = y0; y <= y1; y++) { set(x0 + i, y, v); set(x1 - i, y, v); } } };
  rect(8, 8, w - 9, h - 9, 120, 2); // the sheet's border
  rect(50, 90, 190, 200, 20, 4); // the house
  rect(50, 140, 120, 200, 20, 3); // a room
  for (let x = 50; x <= 190; x++) { set(x, 225, 60); set(x, 226, 60); } // the dimension line
  for (let y = 218; y <= 233; y++) { set(50, y, 60); set(190, y, 60); }
  for (let x = 40; x <= 120; x++) { set(x, 280, 20); set(x, 281, 20); set(x, 282, 20); } // the scale bar
  for (const x of [40, 80, 120]) for (let y = 272; y <= 290; y++) set(x, y, 20);
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w + 1)] = 0; px.copy(raw, y * (w + 1) + 1, y * w, (y + 1) * w); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
/** a colour picture (8-bit RGB) */
function rgbPng(w, h, px) {
  const row = w * 3, raw = Buffer.alloc((row + 1) * h);
  for (let y = 0; y < h; y++) px.copy(raw, y * (row + 1) + 1, y * row, (y + 1) * row);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
module.exports = { planPng, rgbPng, planDataUri: (w, h) => "data:image/png;base64," + planPng(w, h).toString("base64") };
