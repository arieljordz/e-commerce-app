// Generates the app icons in client/public from one shape definition, with no
// dependencies: a Volt shopping bag on a Pine tile, with the brand diamond (the header
// logo mark) cut out of the bag.
//
//   npm run icons -w client
//
// Output (all committed, served from the site root):
//   favicon.svg            browsers that support SVG favicons
//   favicon.ico            16 + 32 px fallback (PNG-in-ICO)
//   apple-touch-icon.png   180 px, square (iOS rounds the corners itself)
//   icon-192.png, icon-512.png   web manifest "any" icons (rounded tile)
//   icon-maskable-512.png  web manifest "maskable" icon (full bleed, safe-zone padded)
//   site.webmanifest       name, colours, icons and shortcuts for the installed app (PWA)
//
// Change the colours or proportions below and run the script again.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const PINE = [0x0b, 0x2b, 0x1a];
const VOLT = [0x39, 0xff, 0x88];
const APP_NAME = 'My Online Store';
const SHORT_NAME = 'Store';

// Proportions in a 0..1 square, centred on 0 (so -0.5..0.5).
const TILE_RADIUS = 0.22; // rounded tile corners ("any" icons and the SVG)
// Bag body: a paper bag, narrower at the top than at the bottom.
const BAG = { cy: 0.08, topHalfW: 0.2, bottomHalfW: 0.27, halfH: 0.22, radius: 0.045 };
const HANDLE = { cy: -0.14, r: 0.11, half: 0.024 }; // thin arc above the bag
const HOLE = { cy: 0.1, tip: 0.095, radius: 0.015 }; // diamond cut out of the bag
const MASKABLE_SCALE = 0.78; // smaller, inside the maskable safe zone (radius 0.4)

// ---- Shapes as signed distance functions (negative inside) -------------------
function roundedBox(px, py, half, radius, halfY = half) {
  const qx = Math.abs(px) - half + radius;
  const qy = Math.abs(py) - halfY + radius;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - radius;
}

function handle(x, y) {
  // The top half of a ring; the flat ends tuck into the bag body.
  const ring = Math.abs(Math.hypot(x, y - HANDLE.cy) - HANDLE.r) - HANDLE.half;
  return Math.max(ring, y - (HANDLE.cy + 0.04));
}

function bagMark(x, y) {
  // Taper: the half width grows from top to bottom (near enough a true distance).
  const t = Math.min(Math.max((y - (BAG.cy - BAG.halfH)) / (2 * BAG.halfH), 0), 1);
  const halfW = BAG.topHalfW + (BAG.bottomHalfW - BAG.topHalfW) * t;
  const body = roundedBox(x, y - BAG.cy, halfW, BAG.radius, BAG.halfH);
  const bag = Math.min(body, handle(x, y));
  const hole = diamond(x, y - HOLE.cy, HOLE.tip, HOLE.radius);
  return Math.max(bag, -hole);
}

function diamond(x, y, tip, radius) {
  // A square rotated 45°: its half side is tip / √2 (before rounding).
  const u = (x + y) / Math.SQRT2;
  const v = (y - x) / Math.SQRT2;
  return roundedBox(u, v, tip / Math.SQRT2, radius);
}

// ---- Rasteriser ----------------------------------------------------------------
function render(size, { rounded, scale = 1 }) {
  const pixels = Buffer.alloc(size * size * 4);
  const aa = 1 / size; // one pixel, for edge smoothing
  const cover = (d) => Math.min(Math.max(0.5 - d / aa, 0), 1);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size - 0.5;
      const y = (j + 0.5) / size - 0.5;
      const tile = rounded ? cover(roundedBox(x, y, 0.5, TILE_RADIUS)) : 1;
      const mark = cover(bagMark(x / scale, y / scale) * scale);
      const o = (j * size + i) * 4;
      for (let c = 0; c < 3; c++) {
        pixels[o + c] = Math.round(PINE[c] + (VOLT[c] - PINE[c]) * mark);
      }
      pixels[o + 3] = Math.round(255 * tile);
    }
  }
  return pixels;
}

function png(size, pixels) {
  const chunk = (type, body) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    const typed = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(typed));
    return Buffer.concat([length, typed, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let j = 0; j < size; j++) {
    raw[j * (size * 4 + 1)] = 0; // filter: none
    pixels.copy(raw, j * (size * 4 + 1) + 1, j * size * 4, (j + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function ico(images) {
  // ICO container holding PNG images (supported by all current browsers).
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2); // type: icon
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, n) => {
    const e = 6 + n * 16;
    head[e] = size % 256;
    head[e + 1] = size % 256;
    head.writeUInt16LE(1, e + 4); // colour planes
    head.writeUInt16LE(32, e + 6); // bits per pixel
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

// The tapered body inset by its corner radius; a round-joined stroke of twice the radius
// brings it back out with rounded corners.
function bodyPath() {
  const r = (n) => Number((n * 100 + 50).toFixed(2));
  const { cy, topHalfW, bottomHalfW, halfH, radius } = BAG;
  const top = cy - halfH + radius;
  const bottom = cy + halfH - radius;
  const tw = topHalfW - radius;
  const bw = bottomHalfW - radius;
  return `M${r(-tw)} ${r(top)}H${r(tw)}L${r(bw)} ${r(bottom)}H${r(-bw)}Z`;
}

function svg() {
  const hex = (rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  const r = (n) => Number((n * 100 + 50).toFixed(2)); // -0.5..0.5 to 0..100
  const d = (n) => Number((n * 100).toFixed(2)); // lengths
  const side = (HOLE.tip / Math.SQRT2) * 2;
  const hy = HANDLE.cy;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="${d(TILE_RADIUS)}" fill="${hex(PINE)}"/>
  <path d="M${r(-HANDLE.r)} ${r(hy + 0.04)}V${r(hy)}A${d(HANDLE.r)} ${d(HANDLE.r)} 0 0 1 ${r(HANDLE.r)} ${r(hy)}V${r(hy + 0.04)}" fill="none" stroke="${hex(VOLT)}" stroke-width="${d(HANDLE.half * 2)}"/>
  <path d="${bodyPath()}" fill="${hex(VOLT)}" stroke="${hex(VOLT)}" stroke-width="${d(BAG.radius * 2)}" stroke-linejoin="round"/>
  <rect x="${r(-side / 2)}" y="${r(HOLE.cy - side / 2)}" width="${d(side)}" height="${d(side)}" rx="${d(HOLE.radius)}" fill="${hex(PINE)}" transform="rotate(45 50 ${r(HOLE.cy)})"/>
</svg>
`;
}

const make = (size, opts) => png(size, render(size, opts));
const files = {
  'favicon.svg': svg(),
  'favicon.ico': ico([16, 32].map((size) => ({ size, data: make(size, { rounded: true }) }))),
  'apple-touch-icon.png': make(180, { rounded: false }),
  'icon-192.png': make(192, { rounded: true }),
  'icon-512.png': make(512, { rounded: true }),
  'icon-maskable-512.png': make(512, { rounded: false, scale: MASKABLE_SCALE }),
  'site.webmanifest': `${JSON.stringify(
    {
      id: '/',
      name: APP_NAME,
      short_name: SHORT_NAME,
      description: 'Shop online and pay with Cash on Delivery, GCash or Maya.',
      lang: 'en-PH',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      categories: ['shopping'],
      // Long-press / right-click menu on the installed icon.
      shortcuts: [
        { name: 'Shop', url: '/products', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        { name: 'Cart', url: '/cart', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        {
          name: 'My orders',
          url: '/account/orders',
          icons: [{ src: '/icon-192.png', sizes: '192x192' }],
        },
      ],
      background_color: '#ffffff',
      theme_color: '#0b2b1a',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        {
          src: '/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    },
    null,
    2,
  )}\n`,
};

for (const [name, data] of Object.entries(files)) {
  fs.writeFileSync(path.join(OUT, name), data);
  console.log(`wrote public/${name} (${Buffer.byteLength(data)} bytes)`);
}
