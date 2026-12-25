'use strict';
// Album project data, stored inside the trip's base folder:
//   <base>/_ezalbum/album.json      trip info, theme, language, page plan, day list (titles, places, map points)
//   <base>/_ezalbum/days/DayNN.json  per day: highlight spec, opener description, page specs (written by skills, one file per day so
//                                   several days can be worked on in parallel without overwriting each other)
//   <base>/_ezalbum/covers.json      cover suggestions + the user's choice
//   <base>/_ezalbum/work/            contact sheets, previews, metrics (scratch)
// Outputs: <base>/Highlights, <base>/Book, <base>/Covers
const fs = require('fs');
const path = require('path');

const DAY_DIR_RE = /^Day(\d{2,3})_(\d{4}-\d{2}-\d{2})$/;

const P = (base) => ({
  root: path.join(base, '_ezalbum'),
  album: path.join(base, '_ezalbum', 'album.json'),
  days: path.join(base, '_ezalbum', 'days'),
  covers: path.join(base, '_ezalbum', 'covers.json'),
  work: path.join(base, '_ezalbum', 'work'),
  highlights: path.join(base, 'Highlights'),
  book: path.join(base, 'Book'),
  coversOut: path.join(base, 'Covers'),
});

const readJson = (f, dflt) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')) : dflt);
function writeJson(f, obj) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(obj, null, 2) + '\n', 'utf8'); }

// Day folders that exist in the base folder (created by the split step).
function dayFolders(base) {
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory() && DAY_DIR_RE.test(d.name))
    .map((d) => { const m = DAY_DIR_RE.exec(d.name); return { n: +m[1], date: m[2], folder: d.name }; })
    .sort((a, b) => a.n - b.n);
}

const DEFAULT_ALBUM = {
  version: 1,
  trip: { title: '', titleLocal: '', start: '', end: '', travellers: null, km: null, language: 'he', intro: '', travelezUrl: '', planUrl: '' },
  theme: 'classic',
  page: { widthCm: 29.1, heightCm: 21, dpi: 300 },
  totalPages: null,              // optional MAXIMUM page count; null/empty = as many pages as the photos need
  openerTitle: 'title',          // 'title' (English), 'local' (trip language) or 'both'
  contentsVariant: 'A',
  days: [],
};

function loadAlbum(base) {
  const a = readJson(P(base).album, null) || JSON.parse(JSON.stringify(DEFAULT_ALBUM));
  a.trip = { ...DEFAULT_ALBUM.trip, ...a.trip };
  for (const k of Object.keys(DEFAULT_ALBUM)) if (a[k] === undefined) a[k] = JSON.parse(JSON.stringify(DEFAULT_ALBUM[k]));
  // make sure every day folder has an entry
  for (const d of dayFolders(base)) {
    if (!a.days.find((x) => x.n === d.n)) a.days.push({ n: d.n, date: d.date, folder: d.folder, title: '', titleLocal: '', places: [], lat: null, lon: null });
    else Object.assign(a.days.find((x) => x.n === d.n), { date: d.date, folder: d.folder });
  }
  a.days.sort((x, y) => x.n - y.n);
  return a;
}
const saveAlbum = (base, a) => writeJson(P(base).album, a);

const dayFile = (base, n) => path.join(P(base).days, `Day${String(n).padStart(2, '0')}.json`);
const loadDay = (base, n) => readJson(dayFile(base, n), { highlight: null, description: '', pages: [] });
const saveDay = (base, n, d) => writeJson(dayFile(base, n), d);
const loadCovers = (base) => readJson(P(base).covers, { front: [], back: [], chosenFront: null, chosenBack: null });
const saveCovers = (base, c) => writeJson(P(base).covers, c);

// Photo reference "Day03_2026-09-17/selected/IMG_1.JPEG@0.5,0.4" -> absolute path with the focus suffix kept.
function resolvePhoto(base, ref) {
  const m = /^(.*?)(@[\d.]+,[\d.]+)?$/.exec(ref);
  const file = path.isAbsolute(m[1]) ? m[1] : path.join(base, m[1]);
  return file + (m[2] || '');
}

function selectedCount(base, folder) {
  const d = path.join(base, folder, 'selected');
  return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.(jpe?g|png|heic|webp|tiff?)$/i.test(f)).length : 0;
}

const PHOTOS_PER_PAGE = 3;   // average photos per photo page (pages hold 2-4)

/**
 * Page plan: p1 = introduction, p2-3 = contents spread, then each day gets an opener + photo pages.
 * Automatic (no maximum): each day gets 1 opener + ceil(selected / 3) photo pages (at least 2 pages per day).
 * With a maximum (album.totalPages): days not yet laid out share what is left, proportionally to their photos —
 * but never more than they would get automatically (a maximum only ever shrinks the book).
 * A day whose pages[] are already written keeps its own count. Returns [{ n, pages, start, end, selected }].
 */
function planPages(base, album) {
  const front = 3;
  const days = album.days;
  const counts = days.map((d) => selectedCount(base, d.folder));
  const natural = counts.map((c) => Math.max(2, 1 + Math.ceil(c / PHOTOS_PER_PAGE)));
  const fixed = days.map((d) => { const s = loadDay(base, d.n); return s.pages && s.pages.length ? s.pages.length + 1 : null; });
  const alloc = days.map((_, i) => fixed[i] || natural[i]);
  const max = +album.totalPages || 0;
  const freeIdx = days.map((_, i) => i).filter((i) => !fixed[i]);
  if (max && front + alloc.reduce((a, b) => a + b, 0) > max && freeIdx.length) {
    const budget = Math.max(freeIdx.length * 2, max - front - fixed.reduce((a, f) => a + (f || 0), 0));
    const total = freeIdx.reduce((a, i) => a + Math.max(1, counts[i]), 0) || 1;
    for (const i of freeIdx) alloc[i] = Math.min(natural[i], Math.max(2, Math.floor(budget * Math.max(1, counts[i]) / total)));
    // hand out pages lost to rounding, biggest days first, without going over the budget or a day's natural size
    let left = budget - freeIdx.reduce((a, i) => a + alloc[i], 0);
    const order = [...freeIdx].sort((a, b) => counts[b] - counts[a]);
    for (let k = 0; left > 0 && k < order.length * 50; k++) { const i = order[k % order.length]; if (alloc[i] < natural[i]) { alloc[i]++; left--; } }
  }
  let p = front + 1;
  return days.map((d, i) => { const r = { n: d.n, pages: alloc[i], start: p, end: p + alloc[i] - 1, selected: counts[i] }; p += alloc[i]; return r; });
}
const bookPageCount = (plan) => (plan.length ? plan[plan.length - 1].end : 3);

module.exports = { P, readJson, writeJson, dayFolders, loadAlbum, saveAlbum, dayFile, loadDay, saveDay, loadCovers, saveCovers, resolvePhoto, selectedCount, planPages, bookPageCount, DAY_DIR_RE };
