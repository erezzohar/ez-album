'use strict';
// Photo layouts. Every layout returns cells [{x,y,w,h}] in reading order for a left-to-right book;
// for right-to-left books (Hebrew) the caller mirrors them, so the first photo lands on the right.

// box = { x, y, w, h } content area; g = gutter
const PAGE_LAYOUTS = {
  // one photo filling the content box
  hero: { n: 1, cells: (b) => [b] },
  // one wide photo kept at 16:9 and centred (no cropping of wide shots)
  'hero-wide': { n: 1, cells: (b) => { const h = Math.min(b.h, b.w * 9 / 16); const w = h * 16 / 9; return [{ x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h }]; } },
  // two side by side
  two: { n: 2, cells: (b, g) => { const w = (b.w - g) / 2; return [{ x: b.x, y: b.y, w, h: b.h }, { x: b.x + w + g, y: b.y, w, h: b.h }]; } },
  // two wide photos stacked
  'two-stack': { n: 2, cells: (b, g) => { const h = (b.h - g) / 2; return [{ x: b.x, y: b.y, w: b.w, h }, { x: b.x, y: b.y + h + g, w: b.w, h }]; } },
  // tall 9:16 portrait + wide photo centred next to it
  'portrait-wide': { n: 2, cells: (b, g) => { const pw = b.h * 9 / 16; const lw = b.w - pw - g; const lh = Math.min(b.h, lw * 9 / 16); return [{ x: b.x, y: b.y, w: pw, h: b.h }, { x: b.x + pw + g, y: b.y + (b.h - lh) / 2, w: lw, h: lh }]; } },
  // three tall photos
  'three-tall': { n: 3, cells: (b, g) => { const w = (b.w - 2 * g) / 3; return [0, 1, 2].map((i) => ({ x: b.x + i * (w + g), y: b.y, w, h: b.h })); } },
  // tall portrait + two wide stacked
  'portrait-two': { n: 3, cells: (b, g) => { const pw = b.h * 9 / 16; const lw = b.w - pw - g; const lh = (b.h - g) / 2; return [{ x: b.x, y: b.y, w: pw, h: b.h }, { x: b.x + pw + g, y: b.y, w: lw, h: lh }, { x: b.x + pw + g, y: b.y + lh + g, w: lw, h: lh }]; } },
  // two wide stacked + tall portrait (portrait last)
  'two-portrait': { n: 3, cells: (b, g) => { const pw = b.h * 9 / 16; const lw = b.w - pw - g; const lh = (b.h - g) / 2; return [{ x: b.x, y: b.y, w: lw, h: lh }, { x: b.x, y: b.y + lh + g, w: lw, h: lh }, { x: b.x + lw + g, y: b.y, w: pw, h: b.h }]; } },
  // big photo (2/3) + two small stacked
  'big-two': { n: 3, cells: (b, g) => { const bw = (b.w - g) * 0.64; const sw = b.w - bw - g; const sh = (b.h - g) / 2; return [{ x: b.x, y: b.y, w: bw, h: b.h }, { x: b.x + bw + g, y: b.y, w: sw, h: sh }, { x: b.x + bw + g, y: b.y + sh + g, w: sw, h: sh }]; } },
  // wide panorama on top + two below
  'pano-two': { n: 3, cells: (b, g) => { const th = (b.h - g) * 0.55; const bh = b.h - th - g; const w = (b.w - g) / 2; return [{ x: b.x, y: b.y, w: b.w, h: th }, { x: b.x, y: b.y + th + g, w, h: bh }, { x: b.x + w + g, y: b.y + th + g, w, h: bh }]; } },
  // two on top + wide panorama below
  'two-pano': { n: 3, cells: (b, g) => { const bh = (b.h - g) * 0.55; const th = b.h - bh - g; const w = (b.w - g) / 2; return [{ x: b.x, y: b.y, w, h: th }, { x: b.x + w + g, y: b.y, w, h: th }, { x: b.x, y: b.y + th + g, w: b.w, h: bh }]; } },
  // 2x2 grid
  grid4: { n: 4, cells: (b, g) => { const w = (b.w - g) / 2, h = (b.h - g) / 2; return [{ x: b.x, y: b.y, w, h }, { x: b.x + w + g, y: b.y, w, h }, { x: b.x, y: b.y + h + g, w, h }, { x: b.x + w + g, y: b.y + h + g, w, h }]; } },
  // tall portrait + 3 (one wide on top, two below)
  'portrait-three': { n: 4, cells: (b, g) => { const pw = b.h * 9 / 16; const rx = b.x + pw + g; const rw = b.w - pw - g; const th = (b.h - g) / 2; const sw = (rw - g) / 2; return [{ x: b.x, y: b.y, w: pw, h: b.h }, { x: rx, y: b.y, w: rw, h: th }, { x: rx, y: b.y + th + g, w: sw, h: th }, { x: rx + sw + g, y: b.y + th + g, w: sw, h: th }]; } },
  // four tall photos in a row
  'four-tall': { n: 4, cells: (b, g) => { const w = (b.w - 3 * g) / 4; return [0, 1, 2, 3].map((i) => ({ x: b.x + i * (w + g), y: b.y, w, h: b.h })); } },
  // panorama on top + three below
  'pano-three': { n: 4, cells: (b, g) => { const th = (b.h - g) * 0.56; const bh = b.h - th - g; const w = (b.w - 2 * g) / 3; return [{ x: b.x, y: b.y, w: b.w, h: th }, ...[0, 1, 2].map((i) => ({ x: b.x + i * (w + g), y: b.y + th + g, w, h: bh }))]; } },
  // 3x2 grid (6 photos)
  grid6: { n: 6, cells: (b, g) => { const w = (b.w - 2 * g) / 3, h = (b.h - g) / 2; const out = []; for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) out.push({ x: b.x + c * (w + g), y: b.y + r * (h + g), w, h }); return out; } },
};

// Highlight collages (3:2 canvas) use a subset with their own names.
const HIGHLIGHT_LAYOUTS = {
  single: 'hero', '2h': 'two', '2v': 'two-stack', pl: 'portrait-wide-fill', lp: 'wide-portrait-fill', 3: 'big-two', '3h': 'three-tall', '3p': 'portrait-two',
};
PAGE_LAYOUTS['portrait-wide-fill'] = { n: 2, cells: (b, g) => { const pw = b.h * 9 / 16; return [{ x: b.x, y: b.y, w: pw, h: b.h }, { x: b.x + pw + g, y: b.y, w: b.w - pw - g, h: b.h }]; } };
PAGE_LAYOUTS['wide-portrait-fill'] = { n: 2, cells: (b, g) => { const pw = b.h * 9 / 16; return [{ x: b.x, y: b.y, w: b.w - pw - g, h: b.h }, { x: b.x + b.w - pw, y: b.y, w: pw, h: b.h }]; } };

function layoutCells(name, box, gutter, rtl, pageWidth) {
  const L = PAGE_LAYOUTS[name] || PAGE_LAYOUTS[HIGHLIGHT_LAYOUTS[name]];
  if (!L) throw new Error(`unknown layout "${name}". Known: ${Object.keys(PAGE_LAYOUTS).join(', ')}`);
  const cells = L.cells(box, gutter);
  return rtl ? cells.map((c) => ({ ...c, x: pageWidth - c.x - c.w })) : cells;
}
const layoutSize = (name) => (PAGE_LAYOUTS[name] || PAGE_LAYOUTS[HIGHLIGHT_LAYOUTS[name]] || {}).n;

module.exports = { PAGE_LAYOUTS, HIGHLIGHT_LAYOUTS, layoutCells, layoutSize };
