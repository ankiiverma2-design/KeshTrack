/* Zero-dependency PNG icon generator for KeshTrack.
   Draws a teal rounded-square with flowing "hair strand" waves.
   Uses only Node's built-in zlib. Run: node tools/gen-icons.js */
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'icons');
fs.mkdirSync(OUT, { recursive: true });

// ---- tiny PNG encoder (RGBA, 8-bit) ----
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // no filter
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ---- drawing helpers ----
function mix(a, b, t) { return Math.round(a + (b - a) * t); }
function draw(size, { rounded = true, bleed = false } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const r = size * 0.22;               // corner radius
  const teal = [15, 118, 110];         // #0f766e
  const tealDark = [11, 92, 86];
  const mint = [94, 234, 212];         // #5eead4
  const white = [240, 253, 250];

  // strand params (wavy vertical lines)
  const strands = [
    { cx: 0.34, amp: 0.055, freq: 6.0, phase: 0.0, w: 0.052, col: white },
    { cx: 0.46, amp: 0.070, freq: 5.2, phase: 1.1, w: 0.060, col: mint },
    { cx: 0.58, amp: 0.055, freq: 6.4, phase: 2.3, w: 0.052, col: white },
    { cx: 0.69, amp: 0.075, freq: 5.6, phase: 0.6, w: 0.058, col: mint },
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const nx = x / size, ny = y / size;

      // rounded-corner alpha (skip for bleed/maskable)
      let a = 255;
      if (rounded && !bleed) {
        const dx = Math.min(x, size - 1 - x);
        const dy = Math.min(y, size - 1 - y);
        if (dx < r && dy < r) {
          const dist = Math.hypot(r - dx, r - dy);
          a = dist <= r ? 255 : (dist <= r + 1 ? Math.round((r + 1 - dist) * 255) : 0);
        }
      }

      // vertical teal gradient background
      const bg = [mix(teal[0], tealDark[0], ny), mix(teal[1], tealDark[1], ny), mix(teal[2], tealDark[2], ny)];
      let col = bg;

      // draw strands (only in central band vertically for a clean look)
      const topPad = bleed ? 0.20 : 0.16, botPad = bleed ? 0.80 : 0.86;
      if (ny > topPad && ny < botPad) {
        for (const s of strands) {
          const center = s.cx + s.amp * Math.sin(ny * s.freq + s.phase);
          const d = Math.abs(nx - center);
          if (d < s.w) {
            const edge = 1 - d / s.w;             // soft edge
            const aa = Math.min(1, edge * 3);
            col = [mix(col[0], s.col[0], aa), mix(col[1], s.col[1], aa), mix(col[2], s.col[2], aa)];
          }
        }
      }

      buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2]; buf[i + 3] = a;
    }
  }
  return encodePNG(size, size, buf);
}

const targets = [
  { name: 'icon-192.png', size: 192, opts: { rounded: true } },
  { name: 'icon-512.png', size: 512, opts: { rounded: true } },
  { name: 'icon-maskable-512.png', size: 512, opts: { rounded: false, bleed: true } },
  { name: 'apple-touch-icon.png', size: 180, opts: { rounded: false, bleed: true } },
  { name: 'favicon-32.png', size: 32, opts: { rounded: true } },
];
for (const t of targets) {
  fs.writeFileSync(path.join(OUT, t.name), draw(t.size, t.opts));
  console.log('wrote icons/' + t.name);
}
