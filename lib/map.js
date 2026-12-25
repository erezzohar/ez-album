'use strict';
// Route map for the introduction page: land (Natural Earth 1:10m via world-atlas, public domain) inside the trip's
// bounding box, a dashed route through the day points, numbered day markers and labels.
const fs = require('fs');
const path = require('path');
const { textImage } = require('./core');

let WORLD = null;
function world() {
  if (WORLD) return WORLD;
  const topo = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'countries-10m.json'), 'utf8'));
  const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;
  const arcs = topo.arcs.map((arc) => { let x = 0, y = 0; return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; }); });
  const ring = (idx) => { const out = []; for (const i of idx) { const pts = i >= 0 ? arcs[i] : arcs[~i].slice().reverse(); out.push(...(out.length ? pts.slice(1) : pts)); } return out; };
  const polys = [];
  for (const g of topo.objects.countries.geometries) {
    const list = g.type === 'MultiPolygon' ? g.arcs : g.type === 'Polygon' ? [g.arcs] : [];
    for (const p of list) {
      const r = ring(p[0]);
      let minX = 180, maxX = -180, minY = 90, maxY = -90;
      for (const [x, y] of r) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      polys.push({ ring: r, bbox: [minX, minY, maxX, maxY] });
    }
  }
  WORLD = polys;
  return WORLD;
}

/**
 * Build map layers for a box on the page.
 * points: [{ n, lat, lon, label }] day markers (in order); route: [[lat,lon],...] optional detailed route.
 * Returns { items } for renderPage (svg + label images).
 */
async function mapItems({ box, points, route, theme, fontPx = 46, pageW, pageH }) {
  const pts = points.filter((p) => p.lat != null && p.lon != null);
  if (!pts.length) return { items: [] };
  const routePts = (route && route.length ? route : pts.map((p) => [p.lat, p.lon]));
  const lats = [...pts.map((p) => p.lat), ...routePts.map((r) => r[0])], lons = [...pts.map((p) => p.lon), ...routePts.map((r) => r[1])];
  let minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  // pad 15% and keep at least ~1.5 degrees so a single city trip still shows its surroundings
  const padLat = Math.max(0.75, (maxLat - minLat) * 0.15), padLon = Math.max(0.75 / k, (maxLon - minLon) * 0.15);
  minLat -= padLat; maxLat += padLat; minLon -= padLon; maxLon += padLon;
  const scale = Math.min(box.w / ((maxLon - minLon) * k), box.h / (maxLat - minLat));
  const ox = box.x + (box.w - (maxLon - minLon) * k * scale) / 2, oy = box.y + (box.h - (maxLat - minLat) * scale) / 2;
  const P = (lat, lon) => [ox + (lon - minLon) * k * scale, oy + (maxLat - lat) * scale];

  // (shapes spanning > 180 degrees of longitude wrap around the antimeridian, e.g. eastern Russia; they would fill a whole latitude band)
  const land = world().filter((p) => p.bbox[2] - p.bbox[0] < 180 && p.bbox[2] >= minLon && p.bbox[0] <= maxLon && p.bbox[3] >= minLat && p.bbox[1] <= maxLat);
  // only land that contains a trip point is drawn (every visited country/island); neighbours like Greenland are left out
  const inside = (ring, lon, lat) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) c = !c; } return c; };
  const toPath = (p) => 'M' + p.ring.map(([lon, lat]) => P(lat, lon).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z';
  const home = land.filter((p) => pts.some((q) => q.lon >= p.bbox[0] && q.lon <= p.bbox[2] && q.lat >= p.bbox[1] && q.lat <= p.bbox[3] && inside(p.ring, q.lon, q.lat)));
  const paths = (home.length ? home : land).map(toPath);
  const faint = [];   // neighbouring land is left out: clipped at the box edge it looks like a hard grey block

  // smooth route (Catmull-Rom -> cubic Bezier)
  const rp = routePts.map(([la, lo]) => P(la, lo));
  let d = `M${rp[0][0].toFixed(1)},${rp[0][1].toFixed(1)}`;
  for (let i = 0; i < rp.length - 1; i++) {
    const p0 = rp[i - 1] || rp[i], p1 = rp[i], p2 = rp[i + 1], p3 = rp[i + 2] || p2, t = 0.4 / 2;
    d += `C${(p1[0] + (p2[0] - p0[0]) * t).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) * t).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) * t).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) * t).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }

  // markers: push apart markers that would overlap (leader line to the true point)
  const r0 = 44;
  const marks = pts.map((p) => { const [x, y] = P(p.lat, p.lon); return { ...p, px: x, py: y, cx: x, cy: y }; });
  for (let iter = 0; iter < 60; iter++) {
    let moved = false;
    for (let i = 0; i < marks.length; i++) for (let j = 0; j < i; j++) {
      const a = marks[i], b = marks[j]; const dx = a.cx - b.cx, dy = a.cy - b.cy; const dist = Math.hypot(dx, dy);
      if (dist < 2 * r0 + 14) {
        const push = (2 * r0 + 14 - dist) / 2 + 1; const ux = dist ? dx / dist : 0.7, uy = dist ? dy / dist : 0.7;
        a.cx += ux * push; a.cy += uy * push; b.cx -= ux * push; b.cy -= uy * push; moved = true;
      }
    }
    if (!moved) break;
  }
  const W = box.x + box.w, H = box.y + box.h;
  // overlays must not be larger than the page, so the SVG is exactly page-sized (or box-sized if no page size given)
  const SW = Math.round(pageW || W), SH = Math.round(pageH || H);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}">`;
  svg += `<defs><clipPath id="mapclip"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"/></clipPath></defs><g clip-path="url(#mapclip)">`;
  if (faint.length) svg += `<g fill="${shade(theme.bg, -0.025)}" stroke="${shade(theme.bg, -0.12)}" stroke-width="3">${faint.map((p) => `<path d="${p}"/>`).join('')}</g>`;
  svg += `<g fill="${theme.mapLand || shade(theme.bg, -0.06)}" stroke="${theme.mapCoast || shade(theme.bg, -0.3)}" stroke-width="4" stroke-linejoin="round">${paths.map((p) => `<path d="${p}"/>`).join('')}</g>`;
  svg += `<path d="${d}" fill="none" stroke="${theme.accent}" stroke-width="9" stroke-dasharray="30,18" stroke-linecap="round"/>`;
  svg += `</g>`;
  for (const m of marks) {
    if (Math.hypot(m.cx - m.px, m.cy - m.py) > 4) svg += `<line x1="${m.px}" y1="${m.py}" x2="${m.cx}" y2="${m.cy}" stroke="${theme.muted}" stroke-width="3"/><circle cx="${m.px}" cy="${m.py}" r="11" fill="${theme.accent}"/>`;
    svg += `<circle cx="${m.cx}" cy="${m.cy}" r="${r0 + 6}" fill="${theme.bg}"/><circle cx="${m.cx}" cy="${m.cy}" r="${r0}" fill="${theme.accent}"/>`;
  }
  svg += '</svg>';
  const items = [{ type: 'svg', x: 0, y: 0, svg }];

  // numbers and labels (labels avoid other markers and labels: try right, left, above, below)
  const taken = marks.map((m) => ({ x: m.cx - r0, y: m.cy - r0, w: 2 * r0, h: 2 * r0 }));
  for (const m of marks) {
    const num = await textImage({ text: String(m.n), font: theme.uiFont, px: 44, color: '#ffffff', bold: true, wrap: false, rtl: false });
    items.push({ type: 'image', buf: num.buf, x: m.cx - num.width / 2, y: m.cy - num.height / 2 });
    if (!m.label) continue;
    const t = await textImage({ text: m.label, font: theme.uiFont, px: fontPx, color: theme.text, wrap: false });
    // candidate positions: right, left, above, below, the four diagonals, then the same further out
    const opts = [];
    for (const far of [0, 70]) {
      const R = r0 + 16 + far;
      opts.push({ x: m.cx + R, y: m.cy - t.height / 2 }, { x: m.cx - R - t.width, y: m.cy - t.height / 2 },
        { x: m.cx - t.width / 2, y: m.cy - R - t.height + 6 }, { x: m.cx - t.width / 2, y: m.cy + R - 8 },
        { x: m.cx + R * 0.75, y: m.cy - R * 0.75 - t.height }, { x: m.cx - R * 0.75 - t.width, y: m.cy - R * 0.75 - t.height },
        { x: m.cx + R * 0.75, y: m.cy + R * 0.75 }, { x: m.cx - R * 0.75 - t.width, y: m.cy + R * 0.75 });
    }
    const overlap = (r) => taken.reduce((a, q) => a + Math.max(0, Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.h, q.y + q.h) - Math.max(r.y, q.y)), 0)
      + (r.x < 20 || r.x + r.w > SW - 20 || r.y < 20 || r.y + r.h > SH - 20 ? 1e7 : 0);
    let best = null;
    opts.forEach((o, k) => { const r = { x: o.x - 6, y: o.y, w: t.width + 12, h: t.height }; const s = overlap(r) + k * 40; if (!best || s < best.s) best = { o, r, s }; });   // small preference for nearer positions
    taken.push(best.r);
    items.push({ type: 'svg', x: 0, y: 0, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><rect x="${best.r.x}" y="${best.r.y + 4}" width="${best.r.w}" height="${best.r.h - 6}" fill="${theme.bg}" fill-opacity="0.85"/></svg>` });
    items.push({ type: 'image', buf: t.buf, x: best.o.x, y: best.o.y });
  }
  return { items };
}

// lighten (+) / darken (-) a hex colour
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

module.exports = { mapItems, shade };
