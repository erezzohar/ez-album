'use strict';
// Renders everything from the album data: highlight collages, day openers, day photo pages,
// introduction + contents (3 variants), front & back covers (3 suggestions each).
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { pageSize, getTheme, renderPage } = require('./core');
const { layoutCells } = require('./layouts');
const A = require('./album');
const { mapItems, shade } = require('./map');

// ---------- language ----------
const STR = {
  he: { day: 'יום', contents: 'תוכן העניינים', days: 'ימים', travellers: 'מטיילים', km: 'קילומטרים', photos: 'תמונות', locale: 'he-IL', rtl: true },
  en: { day: 'Day', contents: 'Contents', days: 'days', travellers: 'travellers', km: 'kilometres', photos: 'photos', locale: 'en-GB', rtl: false },
};
const lang = (album) => STR[album.trip.language] || STR.en;
const slug = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ðÐ]/g, 'd').replace(/[þÞ]/g, 'th').replace(/[æÆ]/g, 'ae').replace(/[øØ]/g, 'o').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'Day';
function fmtDate(iso, L, opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00');
  return new Intl.DateTimeFormat(L.locale, opts).format(d);
}
// Trip dates are optional: without them (no plan loaded, nothing typed) the first and last day folders are used.
const tripDates = (album) => ({
  s: album.trip.start || (album.days[0] && album.days[0].date) || '',
  e: album.trip.end || (album.days.length ? album.days[album.days.length - 1].date : '') || '',
});
function dateRange(album, L) {
  const { s, e } = tripDates(album); if (!s) return '';
  const ds = new Date(s + 'T12:00:00'), de = new Date((e || s) + 'T12:00:00');
  const mon = (d) => new Intl.DateTimeFormat(L.locale, { month: 'long' }).format(d);
  const LRE = '\u202A', PDF = '\u202C';
  const sameMonth = ds.getMonth() === de.getMonth() && ds.getFullYear() === de.getFullYear();
  const sameYear = ds.getFullYear() === de.getFullYear();
  if (L.rtl) {
    if (sameMonth) return `${LRE}${ds.getDate()}–${de.getDate()}${PDF} ב${mon(ds)} ${ds.getFullYear()}`;
    return `${ds.getDate()} ב${mon(ds)}${sameYear ? '' : ' ' + ds.getFullYear()} – ${de.getDate()} ב${mon(de)} ${de.getFullYear()}`;
  }
  if (sameMonth) return `${mon(ds)} ${ds.getDate()} – ${de.getDate()}, ${ds.getFullYear()}`;
  return `${mon(ds)} ${ds.getDate()}${sameYear ? '' : ', ' + ds.getFullYear()} – ${mon(de)} ${de.getDate()}, ${de.getFullYear()}`;
}
const dayTitleFor = (album, day) => album.openerTitle === 'local' ? (day.titleLocal || day.title) : (day.title || day.titleLocal);
const placesLine = (day) => (day.places || []).join(' · ');

function ctx(base) {
  const album = A.loadAlbum(base);
  // album.themeOverrides (e.g. { bg, accent, text }) tweak the chosen theme for this album only
  const theme = { ...getTheme(album.theme), ...(album.themeOverrides || {}) };
  const size = pageSize(album.page);
  const L = lang(album);
  const m = theme.margin;
  const content = { x: m, y: m, w: size.W - 2 * m, h: size.H - 2 * m - 70 };   // leave room for the page number
  return { base, album, theme, size, L, content, rtl: L.rtl };
}
const mirrorX = (c, x, w) => (c.rtl ? c.size.W - x - w : x);

// ---------- highlights (3:2 collage per day) ----------
async function renderHighlight(base, n) {
  const c = ctx(base);
  const day = c.album.days.find((d) => d.n === n); const spec = A.loadDay(base, n).highlight;
  if (!spec || !spec.photos || !spec.photos.length) throw new Error(`Day ${n}: no highlight spec`);
  const W = 2400, H = 1600, g = Math.max(8, Math.round(c.theme.gutter / 5));
  const cells = layoutCells(spec.layout || 'single', { x: 0, y: 0, w: W, h: H }, g, false, W);
  const items = cells.map((cell, i) => ({ type: 'photo', ...cell, src: A.resolvePhoto(base, spec.photos[i]), noFrame: true }));
  fs.mkdirSync(A.P(base).highlights, { recursive: true });
  for (const f of fs.readdirSync(A.P(base).highlights)) if (new RegExp(`^Day${String(n).padStart(2, '0')}_.*\\.jpg$`).test(f)) fs.unlinkSync(path.join(A.P(base).highlights, f));
  const out = path.join(A.P(base).highlights, `Day${String(n).padStart(2, '0')}_${slug(day && day.title)}.jpg`);
  const rep = await renderPage({ items, bg: '#ffffff' }, c.theme, out, { size: { W, H, dpi: 300 } });
  return rep;
}
const highlightFile = (base, n) => {
  const dir = A.P(base).highlights; if (!fs.existsSync(dir)) return null;
  const f = fs.readdirSync(dir).find((x) => x.startsWith(`Day${String(n).padStart(2, '0')}_`));
  return f ? path.join(dir, f) : null;
};

// ---------- day text block ----------
function dayTextItems(c, day, description, x, y, w) {
  const t = c.theme, L = c.L, items = [];
  const title = dayTitleFor(c.album, day);
  items.push({ type: 'text', x, y, w, text: `${L.day} ${day.n}`, font: t.uiFont, px: 64, color: t.accent, bold: true, oneLine: true });
  items.push({ type: 'text', x, y: y + 105, w, text: `${fmtDate(day.date, L)} ${day.date ? day.date.slice(0, 4) : ''}`.trim(), font: t.uiFont, px: 50, color: t.muted, oneLine: true, rtl: L.rtl });
  items.push({ type: 'text', x, y: y + 200, w, text: title, font: /[\u0590-\u05FF]/.test(title) ? t.titleFont : t.latinTitleFont, px: 150, minPx: 60, color: t.text, bold: /[\u0590-\u05FF]/.test(title) && !/Semibold/.test(t.titleFont), oneLine: true, rtl: L.rtl });
  if (c.album.openerTitle === 'both' && day.titleLocal && day.titleLocal !== title) items.push({ type: 'text', x, y: y + 375, w, text: day.titleLocal, font: t.titleFont, px: 64, color: t.muted, oneLine: true, rtl: L.rtl });
  const ry = y + (c.album.openerTitle === 'both' && day.titleLocal ? 470 : 410);
  items.push({ type: 'rect', x: c.rtl ? x + w - 140 : x, y: ry, w: 140, h: 8, color: t.accent });
  items.push({ type: 'text', x, y: ry + 45, w, text: placesLine(day), font: t.uiFont, px: 46, color: t.muted, rtl: L.rtl });
  if (description) items.push({ type: 'text', x, y: ry + 230, w, text: description, font: t.bodyFont, px: 58, color: t.text, rtl: L.rtl, lineHeight: 1.25 });
  return items;
}

// ---------- day opener: highlight + title + description ----------
function openerItems(c, day, spec) {
  const b = c.content, g = c.theme.gutter;
  const textW = Math.round(b.w * 0.3);
  const imgW = b.w - textW - g - 40;
  const hl = highlightFile(c.base, day.n);
  const items = [];
  // highlight collage (3:2), centred vertically, on the side away from the text
  const ih = Math.min(b.h, imgW / 1.5), iw = ih * 1.5;
  // LTR: text first (left), highlight on the right; RTL books mirror this so the text is on the right
  const ix = mirrorX(c, b.x + b.w - iw, iw), iy = b.y + (b.h - ih) / 2;
  if (hl) items.push({ type: 'photo', x: ix, y: iy, w: iw, h: ih, src: hl });
  else if (spec.pages[0]) items.push({ type: 'photo', x: ix, y: iy, w: iw, h: ih, src: A.resolvePhoto(c.base, spec.pages[0].photos[0]) });
  const tx = mirrorX(c, b.x, textW);
  items.push(...dayTextItems(c, day, spec.description, tx, b.y + b.h * 0.18, textW));
  return items;
}

function pageNumberItem(c, no) {
  return { type: 'text', x: 0, y: c.size.H - c.theme.margin / 2 - 45, w: c.size.W, text: String(no), font: c.theme.latinTitleFont, px: 38, color: c.theme.muted, align: 'center', rtl: false, oneLine: true };
}

async function renderDay(base, n, { only } = {}) {
  const c = ctx(base);
  const day = c.album.days.find((d) => d.n === n); if (!day) throw new Error(`no day ${n}`);
  const spec = A.loadDay(base, n);
  const plan = A.planPages(base, c.album).find((p) => p.n === n);
  fs.mkdirSync(A.P(base).book, { recursive: true });
  for (const f of fs.readdirSync(A.P(base).book)) if (new RegExp(`^p\\d{3}_Day${String(n).padStart(2, '0')}_`).test(f)) fs.unlinkSync(path.join(A.P(base).book, f));
  const reports = [];
  let pageNo = plan.start;
  const dd = `Day${String(n).padStart(2, '0')}`;
  const name = (no, what) => path.join(A.P(base).book, `p${String(no).padStart(3, '0')}_${dd}_${what}.jpg`);
  if (!only || only.includes(pageNo)) reports.push(await renderPage({ items: [...openerItems(c, day, spec), pageNumberItem(c, pageNo)], bg: spec.openerBg || spec.bg }, c.theme, name(pageNo, 'Opener'), { size: c.size }));
  for (const [i, pg] of (spec.pages || []).entries()) {
    pageNo++;
    if (only && !only.includes(pageNo)) continue;
    const cells = layoutCells(pg.layout, c.content, c.theme.gutter, c.rtl, c.size.W);
    if (pg.photos.length < cells.length) throw new Error(`${dd} page ${i + 1}: layout ${pg.layout} needs ${cells.length} photos, got ${pg.photos.length}`);
    const items = cells.map((cell, k) => ({ type: 'photo', ...cell, src: A.resolvePhoto(base, pg.photos[k]) }));
    items.push(pageNumberItem(c, pageNo));
    reports.push(await renderPage({ items, bg: pg.bg || spec.bg }, c.theme, name(pageNo, slug(pg.title || `Page${i + 1}`)), { size: c.size }));
  }
  return { start: plan.start, end: pageNo, planned: plan.pages, rendered: (spec.pages || []).length + 1, reports };
}

// ---------- introduction + contents (3 variants) ----------
async function introItems(c, { withMap = true } = {}) {
  const t = c.theme, L = c.L, a = c.album, W = c.size.W, H = c.size.H;
  const colW = 1150, m = t.margin + 50;
  const tx = c.rtl ? W - m - colW : m;
  const items = [];
  items.push({ type: 'text', x: tx, y: 280, w: colW, text: a.trip.titleLocal && L.rtl ? a.trip.titleLocal : (a.trip.title || ''), font: L.rtl ? t.titleFont : t.latinTitleFont, px: 170, minPx: 70, color: t.text, bold: L.rtl, oneLine: true });
  items.push({ type: 'text', x: tx, y: 520, w: colW, text: dateRange(a, L), font: t.uiFont, px: 62, color: t.muted, oneLine: true, rtl: L.rtl });
  items.push({ type: 'rect', x: c.rtl ? tx + colW - 140 : tx, y: 650, w: 140, h: 8, color: t.accent });
  if (a.trip.intro) items.push({ type: 'text', x: tx, y: 730, w: colW, text: a.trip.intro, font: t.bodyFont, px: 60, color: t.text, rtl: L.rtl, lineHeight: 1.25 });
  const stats = [[a.days.length, L.days], [a.trip.travellers, L.travellers], [a.trip.km, L.km], [a.trip.photoCount, L.photos]].filter((s) => s[0]);
  stats.forEach(([v, lbl], i) => {
    const sw = 540, sx = c.rtl ? tx + colW - (i % 2 + 1) * sw : tx + (i % 2) * sw, sy = 1480 + Math.floor(i / 2) * 340;
    items.push({ type: 'text', x: sx, y: sy, w: sw - 20, text: Number(v).toLocaleString('en-US'), font: t.latinTitleFont, px: 130, color: t.accent, rtl: c.rtl, oneLine: true });
    items.push({ type: 'text', x: sx, y: sy + 175, w: sw - 20, text: lbl, font: t.uiFont, px: 46, color: t.muted, rtl: c.rtl, oneLine: true });
  });
  if (withMap) {
    const box = { x: c.rtl ? t.margin + 80 : W - t.margin - 80 - 1850, y: 200, w: 1850, h: H - 480 };
    const points = a.days.map((d) => ({ n: d.n, lat: d.lat, lon: d.lon, label: d.mapLabel || (d.places && d.places[0]) || '' }));
    const route = a.route && a.route.length ? a.route : null;
    const mi = await mapItems({ box, points, route, theme: t, pageW: W, pageH: H });
    items.unshift(...mi.items);            // map underneath, text on top
  }
  return items;
}

function contentsHeader(c, half) {
  const t = c.theme, L = c.L, W = c.size.W, x0 = 200, items = [];
  // page 2 (read first) carries the heading in the album language; page 3 the English word
  if (half === 0) {
    items.push({ type: 'text', x: x0, y: 130, w: W - 2 * x0, text: L.contents, font: L.rtl ? t.titleFont : t.latinTitleFont, px: 120, color: t.text, bold: L.rtl, oneLine: true, rtl: L.rtl });
    items.push({ type: 'rect', x: c.rtl ? W - x0 - 140 : x0, y: 300, w: 140, h: 8, color: t.accent });
  } else if (L.rtl) {
    items.push({ type: 'text', x: x0, y: 150, w: W - 2 * x0, text: 'CONTENTS', font: t.latinTitleFont, px: 96, color: t.text, letterSpacing: 24, oneLine: true, rtl: false });
    items.push({ type: 'rect', x: x0, y: 300, w: 140, h: 8, color: t.accent });
  }
  return items;
}

// A: list of day cards (thumbnail, date, title in album language, places, English title opposite)
function contentsListItems(c, days, half) {
  const t = c.theme, L = c.L, W = c.size.W, x0 = 200, x1 = W - 200;
  const items = contentsHeader(c, half);
  const top = 400, bottom = 2330, rows = Math.max(days.length, 1), rowH = (bottom - top) / Math.max(rows, 5);
  const th = Math.min(236, rowH - 40), tw = th * 1.5, enW = 1050;
  days.forEach((d, r) => {
    const y = top + r * rowH + (rowH - th) / 2;
    const hl = highlightFile(c.base, d.n);
    const thumbX = c.rtl ? x1 - tw : x0;
    if (hl) items.push({ type: 'photo', x: thumbX, y, w: tw, h: th, src: hl, noFrame: true });
    const textL = c.rtl ? x0 + enW + 60 : x0 + tw + 60, textR = c.rtl ? x1 - tw - 60 : x1 - enW - 60, textW = textR - textL;
    items.push({ type: 'text', x: textL, y: y + 2, w: textW, text: `${L.day} ${d.n}  ·  ${fmtDate(d.date, L)}`, font: t.uiFont, px: 38, color: t.accent, oneLine: true, rtl: L.rtl, bold: true });
    items.push({ type: 'text', x: textL, y: y + 52, w: textW, text: (L.rtl ? d.titleLocal : d.title) || d.title || '', font: L.rtl ? t.titleFont : t.latinTitleFont, px: 68, minPx: 40, color: t.text, bold: L.rtl, oneLine: true, rtl: L.rtl });
    items.push({ type: 'text', x: textL, y: y + 150, w: textW, text: placesLine(d), font: t.uiFont, px: 38, color: t.muted, rtl: L.rtl });
    if (L.rtl && d.title) items.push({ type: 'text', x: x0, y, w: enW, h: th, valign: 'middle', text: d.title, font: t.latinTitleFont, px: 56, minPx: 34, color: t.muted, italic: true, oneLine: true, rtl: false });
    if (r < days.length - 1) items.push({ type: 'rect', x: x0, y: top + (r + 1) * rowH - 1, w: x1 - x0, h: 3, color: t.rule });
  });
  return items;
}

// B: photo tiles (highlight thumbnails with day number + title under each)
function contentsTilesItems(c, days, half) {
  const t = c.theme, L = c.L, W = c.size.W, x0 = 200;
  const items = contentsHeader(c, half);
  const cols = days.length > 6 ? 4 : 3, rows = Math.ceil(days.length / cols) || 1;
  const gap = 60, top = 420, availH = 2330 - top, cw = (W - 2 * x0 - (cols - 1) * gap) / cols;
  const ch = Math.min(cw / 1.5, availH / rows - 190);
  days.forEach((d, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const cx = c.rtl ? W - x0 - (col + 1) * cw - col * gap : x0 + col * (cw + gap);
    const cy = top + row * (ch + 190);
    const hl = highlightFile(c.base, d.n);
    if (hl) items.push({ type: 'photo', x: cx, y: cy, w: cw, h: ch, src: hl });
    items.push({ type: 'text', x: cx, y: cy + ch + 18, w: cw, text: `${L.day} ${d.n} · ${fmtDate(d.date, L, { day: 'numeric', month: 'long' })}`, font: t.uiFont, px: 34, color: t.accent, bold: true, oneLine: true, rtl: L.rtl });
    items.push({ type: 'text', x: cx, y: cy + ch + 70, w: cw, text: (L.rtl ? d.titleLocal : d.title) || d.title || '', font: L.rtl ? t.titleFont : t.latinTitleFont, px: 54, minPx: 32, color: t.text, bold: L.rtl, oneLine: true, rtl: L.rtl });
  });
  return items;
}

// C: timeline (vertical line with dots; date, title, places alternate around it; small thumbnails)
function contentsTimelineItems(c, days, half) {
  const t = c.theme, L = c.L, W = c.size.W, mid = W / 2;
  const items = contentsHeader(c, half);
  const top = 430, bottom = 2330, step = (bottom - top) / Math.max(days.length, 5);
  items.push({ type: 'rect', x: mid - 3, y: top - 20, w: 6, h: step * days.length, color: t.rule });
  days.forEach((d, i) => {
    const y = top + i * step, side = (i % 2 === 0) !== c.rtl ? 1 : -1;        // alternate sides, first entry on the reading-start side
    items.push({ type: 'svg', x: 0, y: 0, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${c.size.H}"><circle cx="${mid}" cy="${y + 40}" r="26" fill="${t.accent}"/></svg>` });
    const th = Math.min(200, step - 50), tw = th * 1.5, hl = highlightFile(c.base, d.n);
    const textW = 1100;
    const tx = side > 0 ? mid + 80 + tw + 40 : mid - 80 - tw - 40 - textW;
    const thx = side > 0 ? mid + 80 : mid - 80 - tw;
    if (hl) items.push({ type: 'photo', x: thx, y, w: tw, h: th, src: hl, noFrame: true });
    const align = side > 0 ? (L.rtl ? 'end' : 'start') : (L.rtl ? 'start' : 'end');
    items.push({ type: 'text', x: tx, y, w: textW, text: `${L.day} ${d.n} · ${fmtDate(d.date, L)}`, font: t.uiFont, px: 36, color: t.accent, bold: true, oneLine: true, rtl: L.rtl, align });
    items.push({ type: 'text', x: tx, y: y + 50, w: textW, text: (L.rtl ? d.titleLocal : d.title) || d.title || '', font: L.rtl ? t.titleFont : t.latinTitleFont, px: 62, minPx: 36, color: t.text, bold: L.rtl, oneLine: true, rtl: L.rtl, align });
    items.push({ type: 'text', x: tx, y: y + 140, w: textW, text: placesLine(d), font: t.uiFont, px: 34, color: t.muted, oneLine: true, minPx: 24, rtl: L.rtl, align });
  });
  return items;
}

const CONTENTS_VARIANTS = {
  A: { name: 'Map + day list', intro: { withMap: true }, spread: contentsListItems },
  B: { name: 'Photo tiles', intro: { withMap: true }, spread: contentsTilesItems },
  C: { name: 'Timeline', intro: { withMap: true }, spread: contentsTimelineItems },
};

// Renders pages 1-3 of one contents variant. preview=true writes into Book/_contents_<V>/ instead of the book.
async function renderContents(base, variant, { preview = false } = {}) {
  const c = ctx(base);
  const V = CONTENTS_VARIANTS[variant] || CONTENTS_VARIANTS.A;
  const dir = preview ? path.join(A.P(base).book, `_contents_${variant}`) : A.P(base).book;
  fs.mkdirSync(dir, { recursive: true });
  const half = Math.ceil(c.album.days.length / 2);
  const outs = [];
  outs.push(await renderPage({ items: await introItems(c, V.intro) }, c.theme, path.join(dir, 'p001_Introduction.jpg'), { size: c.size }));
  outs.push(await renderPage({ items: V.spread(c, c.album.days.slice(0, half), 0) }, c.theme, path.join(dir, 'p002_Contents.jpg'), { size: c.size }));
  outs.push(await renderPage({ items: V.spread(c, c.album.days.slice(half), 1) }, c.theme, path.join(dir, 'p003_Contents.jpg'), { size: c.size }));
  return outs;
}

// ---------- covers ----------
// front variants: hero (large photo + 3), grid (2x2), full (one full-bleed photo with a title band)
// back variants: row3 (three tall photos, calm), single (one photo centred), duo (two photos)
async function renderCover(base, which, sug, outFile) {
  const c = ctx(base); const t = c.theme, W = c.size.W, H = c.size.H, L = c.L;
  const photos = (sug.photos || []).map((p) => A.resolvePhoto(base, p));
  const items = [];
  const title = sug.title || (L.rtl && c.album.trip.titleLocal) || c.album.trip.title || '';
  const sub = sug.subtitle !== undefined ? sug.subtitle : dateRange(c.album, L);
  if (which === 'front') {
    if (sug.layout === 'full') {
      items.push({ type: 'photo', x: 0, y: 0, w: W, h: H, src: photos[0], noFrame: true });
      items.push({ type: 'svg', x: 0, y: 0, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></linearGradient></defs><rect x="0" y="${H * 0.55}" width="${W}" height="${H * 0.45}" fill="url(#g)"/></svg>` });
      items.push({ type: 'text', x: 200, y: H - 620, w: W - 400, text: title, font: /[\u0590-\u05FF]/.test(title) ? t.titleFont : t.latinTitleFont, px: 230, minPx: 90, color: '#ffffff', bold: /[\u0590-\u05FF]/.test(title), oneLine: true, align: 'center', letterSpacing: /[\u0590-\u05FF]/.test(title) ? 0 : 40 });
      if (sub) items.push({ type: 'text', x: 200, y: H - 300, w: W - 400, text: sub, font: t.uiFont, px: 66, color: '#ffffff', oneLine: true, align: 'center', rtl: L.rtl });
    } else {
      const band = 330, box = { x: 0, y: 0, w: W, h: H - band };
      const cells = sug.layout === 'grid' ? layoutCells('grid4', box, 14, c.rtl, W) : layoutCells('big-two', box, 14, c.rtl, W).concat([]);
      let cs = cells;
      if (sug.layout !== 'grid') { // hero: big photo + 3 stacked
        const bw = Math.round(W * 2 / 3), sw = W - bw - 14, sh = (H - band - 28) / 3;
        cs = [{ x: 0, y: 0, w: bw, h: H - band }, ...[0, 1, 2].map((i) => ({ x: bw + 14, y: i * (sh + 14), w: sw, h: sh }))];
        if (c.rtl) cs = cs.map((q) => ({ ...q, x: W - q.x - q.w }));
      }
      cs.forEach((q, i) => photos[i] && items.push({ type: 'photo', ...q, src: photos[i], noFrame: true }));
      items.push({ type: 'text', x: 0, y: H - band + 55, w: W, text: title, font: /[\u0590-\u05FF]/.test(title) ? t.titleFont : t.latinTitleFont, px: 110, minPx: 60, color: t.text, bold: /[\u0590-\u05FF]/.test(title), oneLine: true, align: 'center', letterSpacing: /[\u0590-\u05FF]/.test(title) ? 0 : 28 });
      if (sub) items.push({ type: 'text', x: 0, y: H - band + 205, w: W, text: sub, font: t.uiFont, px: 52, color: t.muted, oneLine: true, align: 'center', rtl: L.rtl });
    }
  } else {
    const m = sug.layout === 'single' ? 220 : 150, g = 70, box = { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
    const name = sug.layout === 'single' ? 'hero-wide' : sug.layout === 'duo' ? 'two' : 'three-tall';
    layoutCells(name, box, g, c.rtl, W).forEach((q, i) => photos[i] && items.push({ type: 'photo', ...q, src: photos[i] }));
    if (sug.caption) items.push({ type: 'text', x: 0, y: H - m + 30, w: W, text: sug.caption, font: t.bodyFont, px: 48, color: t.muted, align: 'center', oneLine: true, rtl: L.rtl });
  }
  return renderPage({ items, bg: t.bg }, t, outFile, { size: c.size });
}

async function renderCovers(base) {
  const cov = A.loadCovers(base); const out = A.P(base).coversOut; fs.mkdirSync(out, { recursive: true });
  const res = [];
  for (const which of ['front', 'back']) {
    for (const [i, s] of (cov[which] || []).entries()) {
      const id = s.id || String.fromCharCode(65 + i);
      res.push(await renderCover(base, which, s, path.join(out, `${which === 'front' ? 'Front' : 'Back'}_${id}.jpg`)));
    }
    const chosen = cov[which === 'front' ? 'chosenFront' : 'chosenBack'];
    const pick = chosen && path.join(out, `${which === 'front' ? 'Front' : 'Back'}_${chosen}.jpg`);
    if (pick && fs.existsSync(pick)) fs.copyFileSync(pick, path.join(A.P(base).book, which === 'front' ? 'p000_Cover_Front.jpg' : 'p999_Cover_Back.jpg'));
  }
  return res;
}

// Render the whole book (used after a theme change). Days without page specs are skipped.
async function renderAll(base, { log = () => {} } = {}) {
  const album = A.loadAlbum(base);
  for (const d of album.days) {
    const s = A.loadDay(base, d.n);
    if (s.highlight && s.highlight.photos && s.highlight.photos.length) { await renderHighlight(base, d.n); log(`highlight Day ${d.n}`); }
  }
  for (const v of Object.keys(CONTENTS_VARIANTS)) { await renderContents(base, v, { preview: true }); log(`contents variant ${v}`); }
  await renderContents(base, album.contentsVariant || 'A'); log('contents (chosen variant) -> Book');
  for (const d of album.days) {
    const s = A.loadDay(base, d.n);
    if (s.pages && s.pages.length) { await renderDay(base, d.n); log(`Day ${d.n} pages`); }
  }
  if (fs.existsSync(A.P(base).covers)) { await renderCovers(base); log('covers'); }
}

module.exports = { renderHighlight, highlightFile, renderDay, renderContents, renderCovers, renderCover, renderAll, CONTENTS_VARIANTS, ctx, slug, shade };
