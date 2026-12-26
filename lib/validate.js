'use strict';
// Album check: compares what each step should have produced with what is on disk, and says how to fix each gap.
// Every issue: { id, level: 'error'|'warn'|'info', area, day?, message, fix? }
//   fix = { label, step, day?, cli? }  step = the skill to run (accepts a free-text note);
//   cli = a plain re-render that needs no Claude (used when there is no note).
const fs = require('fs');
const path = require('path');
const A = require('./album');
const B = require('./book');
const { PAGE_LAYOUTS, HIGHLIGHT_LAYOUTS } = require('./layouts');

const PHOTO_RE = /\.(jpe?g|png|webp|tiff?)$/i;
const ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
const mtime = (f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0);
const refFile = (base, ref) => A.resolvePhoto(base, ref).replace(/@[\d.]+,[\d.]+$/, '');
const dd = (n) => `Day${String(n).padStart(2, '0')}`;

function validate(base) {
  const issues = []; const add = (o) => issues.push({ id: `${o.area}${o.day ? '-' + o.day : ''}-${issues.length}`, ...o });
  const album = A.loadAlbum(base); const P = A.P(base); const L = album.trip.language;
  const days = album.days;

  // ---- step 1: split ----
  const loose = ls(base).filter((f) => PHOTO_RE.test(f) || /\.hei[cf]$/i.test(f)).length;
  if (!days.length) {
    add({ level: 'error', area: 'split', message: loose ? `${loose} photos are not split into day folders yet.` : 'No photos and no day folders found in this folder.', fix: loose ? { label: 'Split into days', step: 'split' } : null });
    return summarize(issues, album, base);
  }
  const undated = ls(path.join(base, 'Undated')).filter((f) => PHOTO_RE.test(f)).length;
  if (undated) add({ level: 'info', area: 'split', message: `${undated} photos without a camera date are in Undated\\ and not used. Move any you want into the right day folder, then run Select for that day.` });

  const book = ls(P.book); const plan = A.planPages(base, album);
  const bookDay = (n) => book.filter((f) => new RegExp(`^p\\d{3}_${dd(n)}_`).test(f));

  for (const d of days) {
    const dir = path.join(base, d.folder); const selDir = path.join(dir, 'selected');
    const originals = ls(dir).filter((f) => PHOTO_RE.test(f));
    const selected = ls(selDir).filter((f) => PHOTO_RE.test(f));
    const spec = A.loadDay(base, d.n); const pl = plan.find((x) => x.n === d.n);
    const day = d.n;

    // ---- step 2: select ----
    if (!originals.length) add({ level: 'warn', area: 'select', day, message: `Day ${day} folder has no photos.` });
    else if (!selected.length) add({ level: 'error', area: 'select', day, message: `Day ${day}: no photos selected (0 of ${originals.length}).`, fix: { label: 'Select photos', step: 'select', day } });
    const orphans = selected.filter((f) => !fs.existsSync(path.join(dir, f)));
    if (orphans.length) add({ level: 'warn', area: 'select', day, message: `Day ${day}: ${orphans.length} selected copies have no original in the day folder (${orphans.slice(0, 3).join(', ')}${orphans.length > 3 ? '…' : ''}).` });

    // ---- step 3: highlight ----
    const hl = B.highlightFile(base, day); const hs = spec.highlight;
    if (selected.length && !(hs && hs.photos && hs.photos.length)) add({ level: 'error', area: 'highlights', day, message: `Day ${day}: no highlight chosen.`, fix: { label: 'Choose highlight', step: 'highlights', day } });
    else if (hs && hs.photos) {
      const missing = hs.photos.filter((r) => !fs.existsSync(refFile(base, r)));
      if (missing.length) add({ level: 'error', area: 'highlights', day, message: `Day ${day}: the highlight uses ${missing.length} photo(s) that no longer exist (${path.basename(refFile(base, missing[0]))}).`, fix: { label: 'Choose highlight again', step: 'highlights', day } });
      else if (hs.layout && !HIGHLIGHT_LAYOUTS[hs.layout]) add({ level: 'error', area: 'highlights', day, message: `Day ${day}: unknown highlight layout "${hs.layout}".`, fix: { label: 'Choose highlight again', step: 'highlights', day } });
      else if (!hl) add({ level: 'error', area: 'highlights', day, message: `Day ${day}: highlight chosen but the image was not rendered.`, fix: { label: 'Render highlight', step: 'highlights', day, cli: ['highlight', day] } });
      else if (mtime(hl) < mtime(A.dayFile(base, day)) - 1000 && /_Day\.jpg$/.test(hl)) add({ level: 'warn', area: 'highlights', day, message: `Day ${day}: the highlight was made before the day had a title (file "${path.basename(hl)}").`, fix: { label: 'Render highlight', step: 'highlights', day, cli: ['highlight', day] } });
    }

    // ---- step 5: day text + pages ----
    if (selected.length) {
      if (!d.title) add({ level: 'error', area: 'pages', day, message: `Day ${day}: no day title.`, fix: { label: 'Make day pages', step: 'pages', day } });
      if (L !== 'en' && !d.titleLocal) add({ level: 'warn', area: 'pages', day, message: `Day ${day}: no title in the album language (used on the contents pages).`, fix: { label: 'Make day pages', step: 'pages', day } });
      if (!spec.description) add({ level: 'error', area: 'pages', day, message: `Day ${day}: no day description for the opening page.`, fix: { label: 'Make day pages', step: 'pages', day } });
      if (!(spec.pages || []).length) add({ level: 'error', area: 'pages', day, message: `Day ${day}: no photo pages laid out.`, fix: { label: 'Make day pages', step: 'pages', day } });
    }
    const badRefs = []; const badLayouts = [];
    for (const [i, pg] of (spec.pages || []).entries()) {
      const L2 = PAGE_LAYOUTS[pg.layout];
      if (!L2) badLayouts.push(`page ${i + 1}: unknown layout "${pg.layout}"`);
      else if ((pg.photos || []).length < L2.n) badLayouts.push(`page ${i + 1}: layout ${pg.layout} needs ${L2.n} photos, has ${(pg.photos || []).length}`);
      for (const r of pg.photos || []) if (!fs.existsSync(refFile(base, r))) badRefs.push(path.basename(refFile(base, r)));
    }
    if (badLayouts.length) add({ level: 'error', area: 'pages', day, message: `Day ${day}: ${badLayouts.join('; ')}.`, fix: { label: 'Fix day pages', step: 'pages', day } });
    if (badRefs.length) add({ level: 'error', area: 'pages', day, message: `Day ${day}: pages use ${badRefs.length} photo(s) that no longer exist (${badRefs.slice(0, 3).join(', ')}).`, fix: { label: 'Fix day pages', step: 'pages', day } });
    if ((spec.pages || []).length && !badLayouts.length && !badRefs.length && pl) {
      const files = bookDay(day); const nums = files.map((f) => +f.slice(1, 4)).sort((a, b) => a - b);
      const want = []; for (let p = pl.start; p <= pl.end; p++) want.push(p);
      if (!files.length) add({ level: 'error', area: 'pages', day, message: `Day ${day}: pages are laid out but not rendered.`, fix: { label: 'Render pages', step: 'pages', day, cli: ['day', day] } });
      else if (nums.join() !== want.join()) add({ level: 'error', area: 'pages', day, message: `Day ${day}: rendered page numbers ${nums[0]}–${nums[nums.length - 1]} (${nums.length}) don't match the plan ${pl.start}–${pl.end} (${want.length}).`, fix: { label: 'Re-render book', step: 'pages', day, cli: ['render-all'] } });
      else if (Math.min(...files.map((f) => mtime(path.join(P.book, f)))) < mtime(A.dayFile(base, day)) - 1000) add({ level: 'warn', area: 'pages', day, message: `Day ${day}: the layout changed after the pages were rendered.`, fix: { label: 'Render pages', step: 'pages', day, cli: ['day', day] } });
      if (!hl) add({ level: 'warn', area: 'pages', day, message: `Day ${day}: the opening page has no highlight image (it uses the first photo instead).`, fix: { label: 'Choose highlight', step: 'highlights', day } });
    }
    if (selected.length && (spec.pages || []).length) {
      const used = new Set((spec.pages || []).flatMap((pg) => pg.photos || []).map((r) => path.basename(refFile(base, r)).toLowerCase()));
      const unused = selected.filter((f) => !used.has(f.toLowerCase()));
      if (unused.length > Math.max(3, selected.length * 0.4)) add({ level: 'info', area: 'pages', day, message: `Day ${day}: ${unused.length} of ${selected.length} selected photos are not on any page.` });
    }
  }

  // stray pages: days that no longer exist, duplicated page numbers
  const known = new Set(days.map((d) => dd(d.n)));
  const stray = book.filter((f) => /^p\d{3}_Day\d+_/.test(f) && !known.has(f.slice(5).split('_')[0]));
  if (stray.length) add({ level: 'warn', area: 'pages', message: `${stray.length} page file(s) in Book\\ belong to days that no longer exist (${stray.slice(0, 2).join(', ')}).` });
  const byNum = {}; for (const f of book.filter((x) => /^p\d{3}_/.test(x))) (byNum[f.slice(1, 4)] = byNum[f.slice(1, 4)] || []).push(f);
  const dup = Object.entries(byNum).filter(([, v]) => v.length > 1);
  if (dup.length) add({ level: 'error', area: 'pages', message: `${dup.length} page number(s) are used twice in Book\\ (e.g. ${dup[0][1].join(' + ')}).`, fix: { label: 'Re-render book', step: 'pages', cli: ['render-all'] } });

  // ---- step 4: introduction + contents ----
  const t = album.trip;
  if (!t.title) add({ level: 'error', area: 'contents', message: 'The trip has no title.', fix: { label: 'Make introduction & contents', step: 'contents' } });
  if (!t.intro) add({ level: 'error', area: 'contents', message: 'No introduction text.', fix: { label: 'Make introduction & contents', step: 'contents' } });
  if (!book.some((f) => /^p001_/.test(f)) || !book.some((f) => /_Contents\.jpg$/.test(f))) add({ level: 'error', area: 'contents', message: 'Introduction / contents pages are not rendered.', fix: { label: 'Make introduction & contents', step: 'contents', cli: t.title ? ['contents'] : null } });
  else {
    const newest = Math.max(0, ...days.map((d) => mtime(B.highlightFile(base, d.n) || '')), mtime(P.album));
    const cTime = Math.min(...book.filter((f) => /^p00[123]_/.test(f)).map((f) => mtime(path.join(P.book, f))));
    if (newest > cTime + 1000) add({ level: 'warn', area: 'contents', message: 'Day titles, places or highlights changed after the contents pages were rendered.', fix: { label: 'Re-render contents', step: 'contents', cli: ['contents'] } });
  }
  const noPlaces = days.filter((d) => !(d.places || []).length).map((d) => d.n);
  if (noPlaces.length) add({ level: 'warn', area: 'contents', message: `No places listed for day ${noPlaces.join(', ')}.`, fix: { label: 'Make introduction & contents', step: 'contents' } });
  if (!days.some((d) => d.lat != null)) add({ level: 'warn', area: 'contents', message: 'No map points: the route map is empty. Load the TravelEZ plan or run the contents step.' });

  // ---- step 6: covers ----
  const cov = A.loadCovers(base);
  if (!(cov.front || []).length || !(cov.back || []).length) add({ level: 'error', area: 'covers', message: 'No cover suggestions yet.', fix: { label: 'Make covers', step: 'covers' } });
  else {
    if (!cov.chosenFront) add({ level: 'warn', area: 'covers', message: 'No front cover chosen (Covers tab).' });
    if (!cov.chosenBack) add({ level: 'warn', area: 'covers', message: 'No back cover chosen (Covers tab).' });
    if ((cov.chosenFront && !book.includes('p000_Cover_Front.jpg')) || (cov.chosenBack && !book.includes('p999_Cover_Back.jpg'))) add({ level: 'error', area: 'covers', message: 'The chosen cover is not in Book\\.', fix: { label: 'Render covers', step: 'covers', cli: ['covers'] } });
  }

  // ---- share folder ----
  const share = ls(base).map((f) => path.join(base, f)).find((f) => /_Album$/.test(f) && fs.existsSync(path.join(f, '.ezalbum-export')));
  if (share && book.length) {
    const newest = Math.max(...book.filter((f) => /^p\d{3}_/.test(f)).map((f) => mtime(path.join(P.book, f))));
    if (newest > mtime(path.join(share, 'index.html')) + 1000) add({ level: 'warn', area: 'share', message: `The share folder ${path.basename(share)} is older than the book (pages changed since it was made).`, fix: { label: 'Update share folder', step: 'share', cli: ['export'] } });
  }

  // ---- size ----
  const total = A.bookPageCount(plan);
  if (album.totalPages && total > album.totalPages) add({ level: 'warn', area: 'pages', message: `The book has ${total} pages, more than the maximum of ${album.totalPages}.` });
  if (total % 2) add({ level: 'info', area: 'pages', message: `The book has an odd number of pages (${total}); printers usually add a blank last page.` });

  return summarize(issues, album, base);
}

function summarize(issues, album, base) {
  const order = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => order[a.level] - order[b.level] || (a.day || 0) - (b.day || 0));
  const count = (l) => issues.filter((i) => i.level === l).length;
  return { checked: new Date().toISOString(), errors: count('error'), warnings: count('warn'), infos: count('info'), ok: !count('error'), issues };
}

module.exports = { validate };
