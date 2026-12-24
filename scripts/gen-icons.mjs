/* Generates brutalist PWA icons as real PNGs using node's zlib — no image deps.
   Draws: navy canvas, thick white border, outlined coral FR-style curve, gold end dot. */
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(OUT, { recursive: true });

/* ---- minimal PNG encoder (RGBA8, filter 0) ---- */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return ~c >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}
function encodePng(width, height, pixels /* Buffer RGBA rows interleaved */) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    pixels.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---- drawing ---- */
const NAVY = [0x1d, 0x25, 0x3a];
const INK = [0x12, 0x18, 0x26];
const WHITE = [0xff, 0xff, 0xff];
const CORAL = [0xff, 0x57, 0x57];
const GOLD = [0xff, 0xbe, 0x58];

// FR-wave silhouette (fractions of inner box, y from top): bass bloom → dip → treble air
const PTS = [[0.06, 0.64], [0.16, 0.30], [0.36, 0.55], [0.55, 0.44], [0.74, 0.50], [0.92, 0.36]];

function drawIcon(size) {
  const px = Buffer.alloc(size * size * 4);
  const border = Math.max(2, Math.round(size * 0.033));
  const inner = size - 2 * border;
  const rStroke = size * 0.030;           // coral stroke radius
  const rOutline = rStroke + size * 0.012; // ink outline radius
  const rDot = size * 0.024;
  const maskPad = size * 0.06;            // keep curve inside safe zone (maskable)

  const setPx = (x, y, [r, g, b]) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const o = (y * size + x) * 4;
    px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255;
  };
  const disc = (cx, cy, rad, col) => {
    const ri = Math.ceil(rad);
    for (let dy = -ri; dy <= ri; dy++)
      for (let dx = -ri; dx <= ri; dx++)
        if (dx * dx + dy * dy <= rad * rad) setPx(cx + dx, cy + dy, col);
  };

  // navy canvas
  for (let i = 0; i < size * size; i++) {
    const o = i * 4;
    px[o] = NAVY[0]; px[o + 1] = NAVY[1]; px[o + 2] = NAVY[2]; px[o + 3] = 255;
  }
  // white border
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (x < border || x >= size - border || y < border || y >= size - border) setPx(x, y, WHITE);

  // curve points in pixels (inside border + mask pad)
  const x0 = border + maskPad, x1 = size - border - maskPad;
  const y0 = border + maskPad, y1 = size - border - maskPad;
  const pts = PTS.map(([fx, fy]) => [x0 + fx * (x1 - x0), y0 + fy * (y1 - y0)]);

  const strokeAlong = (pts, rad, col) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay)) * 2;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        disc(ax + (bx - ax) * t, ay + (by - ay) * t, rad, col);
      }
    }
  };

  // ink outline pass, then coral stroke
  strokeAlong(pts, rOutline, INK);
  strokeAlong(pts, rStroke, CORAL);
  // gold end dot with ink outline
  const [ex, ey] = pts[pts.length - 1];
  disc(ex, ey, rDot + size * 0.007, INK);
  disc(ex, ey, rDot, GOLD);

  return encodePng(size, size, px);
}

for (const [size, name] of [[512, 'icon-512.png'], [192, 'icon-192.png'], [180, 'apple-180.png'], [64, 'favicon-64.png']]) {
  fs.writeFileSync(path.join(OUT, name), drawIcon(size));
  console.log('wrote', name, size + 'px');
}

/* ---- social card (og:image, 1200x630) ----
   Same brutalist motif as the icons: navy canvas, white border, one hero FR
   curve flanked by two dashed comparison curves (cross-reviewer overlay),
   with the header brand lockup redrawn as pixel rectangles. No image deps. */
const OG_W = 1200, OG_H = 630;
const SKY = [0x3a, 0xa0, 0xe8];
const GREEN = [0x1f, 0xae, 0x7a];

/* 5x7 bitmap glyphs - exactly the letters the two text lines need */
const GLYPHS = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

function drawOg() {
  const px = Buffer.alloc(OG_W * OG_H * 4);
  const setPx = (x, y, [r, g, b]) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= OG_W || y >= OG_H) return;
    const o = (y * OG_W + x) * 4;
    px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255;
  };
  const rect = (x, y, w, h, col) => {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) setPx(x + dx, y + dy, col);
  };
  const disc = (cx, cy, rad, col) => {
    const ri = Math.ceil(rad);
    for (let dy = -ri; dy <= ri; dy++)
      for (let dx = -ri; dx <= ri; dx++)
        if (dx * dx + dy * dy <= rad * rad) setPx(cx + dx, cy + dy, col);
  };

  /* navy canvas + white border */
  rect(0, 0, OG_W, OG_H, NAVY);
  const B = 10;
  rect(0, 0, OG_W, B, WHITE); rect(0, OG_H - B, OG_W, B, WHITE);
  rect(0, 0, B, OG_H, WHITE); rect(OG_W - B, 0, B, OG_H, WHITE);

  /* three overlaid curves: hero (solid, outlined) + two dashed comparisons,
     y offsets read as the same driver measured by different rigs */
  const x0 = B + 50, x1 = OG_W - B - 50, y0 = 70, y1 = 370;
  const toPix = pts => pts.map(([fx, fy]) => [x0 + fx * (x1 - x0), y0 + Math.min(1, Math.max(0, fy)) * (y1 - y0)]);
  const strokeAlong = (pixPts, rad, col, dashed = false) => {
    for (let i = 0; i < pixPts.length - 1; i++) {
      const [ax, ay] = pixPts[i], [bx, by] = pixPts[i + 1];
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay)) * 2;
      for (let s = 0; s <= steps; s++) {
        if (dashed && Math.floor(s / 10) % 2) continue;
        const t = s / steps;
        disc(ax + (bx - ax) * t, ay + (by - ay) * t, rad, col);
      }
    }
  };
  const shift = (fyOff) => PTS.map(([fx, fy]) => [fx, Math.min(0.96, Math.max(0.04, fy + fyOff))]);
  const hero = toPix(PTS);
  strokeAlong(hero, 15, INK);
  strokeAlong(hero, 11, CORAL);
  strokeAlong(toPix(shift(0.16)), 7, SKY, true);
  strokeAlong(toPix(shift(-0.14)), 7, GREEN, true);
  const [ex, ey] = hero[hero.length - 1];
  disc(ex, ey, 17, INK); disc(ex, ey, 13, GOLD);

  /* brand lockup: coral chip "GRF" + dot, white chip "COMPARE" (header style) */
  const TS = 10, CELL = 5 * TS, ADV = 6 * TS, PAD = 16, CHIP_Y = 430, CHIP_H = 7 * TS + 2 * PAD;
  const textW = (str, s = TS) => str.length * 6 * s - s;
  const drawText = (str, ox, oy, col, s = TS) => {
    let cx = ox;
    for (const ch of str) {
      const g = GLYPHS[ch] || GLYPHS[' '];
      for (let r = 0; r < 7; r++)
        for (let c = 0; c < 5; c++)
          if (g[r][c] === '#') rect(cx + c * s, oy + r * s, s, s, col);
      cx += 6 * s;
    }
  };
  const LX = 70;
  const wa = textW('GRF') + 22 + 2 * PAD;              // room for the gold dot
  const wb = textW('COMPARE') + 2 * PAD;
  rect(LX, CHIP_Y, wa, CHIP_H, CORAL);
  rect(LX, CHIP_Y, wa, 6, INK); rect(LX, CHIP_Y + CHIP_H - 6, wa, 6, INK);
  rect(LX, CHIP_Y, 6, CHIP_H, INK); rect(LX + wa - 6, CHIP_Y, 6, CHIP_H, INK);
  drawText('GRF', LX + PAD, CHIP_Y + PAD, INK);
  const [gx, gy] = [LX + PAD + textW('GRF') + 11, CHIP_Y + CHIP_H / 2];
  disc(gx, gy, 10, INK); disc(gx, gy, 7, GOLD);
  const bx = LX + wa + 14;
  rect(bx, CHIP_Y, wb, CHIP_H, WHITE);
  rect(bx, CHIP_Y, wb, 6, INK); rect(bx, CHIP_Y + CHIP_H - 6, wb, 6, INK);
  rect(bx, CHIP_Y, 6, CHIP_H, INK); rect(bx + wb - 6, CHIP_Y, 6, CHIP_H, INK);
  drawText('COMPARE', bx + PAD, CHIP_Y + PAD, INK);

  /* tagline */
  drawText('ONE CHART - EVERY REVIEWER', LX, CHIP_Y + CHIP_H + 26, GOLD, 4);

  return encodePng(OG_W, OG_H, px);
}

fs.writeFileSync(path.join(OUT, 'og-image.png'), drawOg());
console.log('wrote og-image.png 1200x630');
