// Draws the app icon (indigo tile, white journal page with lines) as PNGs, no dependencies.
const fs = require('fs'); const zlib = require('zlib'); const path = require('path');
function png(size) {
  const px = Buffer.alloc(size * size * 4);
  const s = size / 512;
  const inRound = (x, y, x0, y0, x1, y1, r) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const X = x / s, Y = y / s; let c = [0, 0, 0, 0];
    if (inRound(X, Y, 0, 0, 511, 511, 110)) c = [79, 70, 229, 255];
    if (inRound(X, Y, 136, 96, 376, 416, 28)) c = [255, 255, 255, 255];
    for (const ly of [170, 230, 290]) if (inRound(X, Y, 176, ly, 336, ly + 22, 11)) c = [79, 70, 229, 255];
    if (inRound(X, Y, 176, 350, 270, 372, 11)) c = [129, 140, 248, 255];
    px.set(c, (y * size + x) * 4);
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const root = path.join(__dirname, '..');
for (const n of [180, 192, 512]) fs.writeFileSync(path.join(root, 'web', 'public', `icon-${n}.png`), png(n));
fs.writeFileSync(path.join(root, 'build', 'icon.png'), png(512));
console.log('icons written');
