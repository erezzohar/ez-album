#!/usr/bin/env node
'use strict';
// EZ Album command-line tool. Run `node cli/ez.js help` for the command list.
const fs = require('fs');
const path = require('path');
const A = require('../lib/album');
const { analyzeFolder, listFiles, listPhotos, PHOTO_EXT, VIDEO_EXT, captureTime } = require('../lib/analyze');
const { isHeic, convertHeic, jpegNameFor, ensureConverted, convertedSibling } = require('../lib/heic');
const { contactSheets, compare } = require('../lib/sheets');
const B = require('../lib/book');
const { fetchPlan, normalize, applyPlan } = require('../lib/tripplan');
const { THEMES } = require('../lib/core');

const HELP = `EZ Album CLI  (node cli/ez.js <command> ...)

  split <base> [--mode copy|move] [--dry-run]     Sort the photos/videos directly in <base> into DayNN_YYYY-MM-DD folders
                                                  (by capture date) and Video/. Default copy. Writes an undo manifest.
  split-undo <base>                               Reverse the last split (moves back / deletes unchanged copies).
  convert-heic <folder>...                        Make a JPEG next to every iPhone HEIC/HEIF (in the folder and its DayNN_
                                                  folders). Originals stay. split, analyze and select do this automatically.
  analyze <base> <day> [--selected] [--no-sheets] Capture time, size, sharpness, exposure, duplicates for a day folder
                                                  (or its selected/), plus labelled contact sheets for viewing.
  sheet <out-prefix> <file|dir>...                Contact sheets of any files/folders.
  compare <out.jpg> <file>... [--crop x,y,w,h] [--height N]   Side-by-side view (optional same relative crop of each).
  select <base> <day> <name>...                   COPY originals into <day>/selected (never moves/deletes originals).
  unselect <base> <day> <name>...                 Remove copies from <day>/selected (only if the original still exists).
  verify <base>                                   Check every selected copy has its original; print counts per day.
  load-plan <base> <file.json>                    Read a TravelEZ JSON export file into album.json (trip + day info).
  fetch-plan <base> <url>                         The same, downloading the export from a TravelEZ link.
  set <base> key=value...                         e.g. theme=journal language=he totalPages=100 contentsVariant=B
                                                  trip.title=Iceland trip.km=2700 openerTitle=title
  status <base>                                   JSON summary: days, counts, specs, page plan, outputs.
  plan <base>                                     Page plan (pages per day).
  highlight <base> <day>|all                      Render Highlights/DayNN_*.jpg from the day spec.
  day <base> <day>|all [--pages 7,8]              Render a day's book pages from its spec.
  contents <base> [--variant A|B|C|all]           Render introduction + contents (all = 3 previews + chosen into Book).
  covers <base>                                   Render cover suggestions (Covers/) and copy the chosen ones into Book.
  render-all <base>                               Re-render everything (after a theme or language change).
  preview <out.jpg> <file>... [--height N] [--rtl]   Strip of rendered pages (rtl = later page first).
  themes                                          List the album themes.
  share-lan <base> [--port 8080] [--minutes N]    Let other computers on your home network open the share folder
                                                  (http://<this-pc>:8080/) until Ctrl+C or N minutes.
  check <base>                                    Check the album for missing or out-of-date parts (exit 1 if errors).
  export <base> [--print] [--no-zip]              Share folder <base>/<Title>_Album (viewer + pages) and a .zip of it;
                                                  --print adds the full 300 dpi pages for a print shop.
`;

const args = process.argv.slice(2);
const cmd = args.shift();
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const bool = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const out = (o) => console.log(typeof o === 'string' ? o : JSON.stringify(o, null, 2));
const dayArg = (base, d) => {
  const days = A.dayFolders(base);
  const n = /^\d+$/.test(d) ? +d : (A.DAY_DIR_RE.exec(d) || [])[1];
  const f = days.find((x) => x.n === +n);
  if (!f) throw new Error(`no day folder for "${d}" in ${base}`);
  return f;
};

async function main() {
  switch (cmd) {
    case 'split': {
      const base = path.resolve(args.shift()); const mode = flag('--mode') || 'copy'; const dry = bool('--dry-run');
      if (!['copy', 'move'].includes(mode)) throw new Error('--mode must be copy or move');
      const photos = listFiles(base, PHOTO_EXT), videos = listFiles(base, VIDEO_EXT);
      const dated = [];
      for (const f of photos) { const t = await captureTime(f); dated.push({ f, date: t.time.slice(0, 10), source: t.source }); }
      // Only photos with a camera (EXIF) date make day folders. Without one, the file date is just when the file was
      // copied/saved (e.g. images received in WhatsApp), so those go to Undated/ instead of creating a fake day.
      const withDate = dated.filter((x) => x.source === 'exif'), undated = dated.filter((x) => x.source !== 'exif');
      const dates = [...new Set(withDate.map((x) => x.date))].sort();
      const existing = A.dayFolders(base);
      const dayName = (date) => { const ex = existing.find((e) => e.date === date); if (ex) return ex.folder; return `Day${String(dates.indexOf(date) + 1 + (existing.length ? Math.max(...existing.map((e) => e.n)) : 0)).padStart(2, '0')}_${date}`; };
      const plan = withDate.map((x) => ({ from: x.f, to: path.join(base, dayName(x.date), path.basename(x.f)), dateSource: x.source }))
        .concat(undated.map((x) => ({ from: x.f, to: path.join(base, 'Undated', path.basename(x.f)), dateSource: x.source })))
        // videos are not used by the album: copy mode leaves them where they are; move mode tidies them into Video/
        .concat(mode === 'move' ? videos.map((v) => ({ from: v, to: path.join(base, 'Video', path.basename(v)) })) : []);
      const summary = {};
      for (const p of plan) { const k = path.basename(path.dirname(p.to)); summary[k] = (summary[k] || 0) + 1; }
      const extras = () => ({
        undatedPhotos: undated.length ? `${undated.length} photos have no camera date (e.g. ${undated.slice(0, 3).map((x) => path.basename(x.f)).join(', ')}) -> Undated/` : 'none',
        videos: videos.length ? (mode === 'move' ? `${videos.length} moved to Video/` : `${videos.length} left in place (not used by the album)`) : 'none',
      });
      if (dry) return out({ mode, dryRun: true, folders: summary, ...extras() });
      const done = [];
      let heicCount = 0;
      for (const p of plan) {
        fs.mkdirSync(path.dirname(p.to), { recursive: true });
        if (isHeic(p.from)) {
          // iPhone HEIC: the day folder gets a converted JPEG; the HEIC original stays in <base> (copy) or goes to DayNN/_heic/ (move)
          const dir = path.dirname(p.to);
          const already = convertedSibling(path.join(dir, path.basename(p.from)));      // converted on an earlier run
          if (already) { done.push({ ...p, to: already, skipped: 'exists' }); continue; }
          const jpg = jpegNameFor(p.from, dir);
          await convertHeic(p.from, jpg); heicCount++;
          const entry = { from: p.from, to: jpg, converted: true, size: fs.statSync(jpg).size };
          if (mode === 'move') { const keep = path.join(dir, '_heic', path.basename(p.from)); fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.renameSync(p.from, keep); entry.heicMovedTo = keep; }
          done.push(entry);
          continue;
        }
        if (fs.existsSync(p.to)) { done.push({ ...p, skipped: 'exists' }); continue; }
        if (mode === 'move') fs.renameSync(p.from, p.to); else fs.copyFileSync(p.from, p.to);
        done.push({ ...p, size: fs.statSync(p.to).size });
      }
      A.writeJson(path.join(A.P(base).root, 'split_manifest.json'), { mode, at: new Date().toISOString(), files: done });
      const album = A.loadAlbum(base); A.saveAlbum(base, album);
      // a trip plan loaded before the split: attach it to the new day folders now
      const savedPlan = A.readJson(path.join(A.P(base).work, 'tripplan.json'), null);
      if (savedPlan && savedPlan.days && savedPlan.days.length) applyPlan(base, savedPlan, {});
      return out({ mode, folders: summary, heicConvertedToJpeg: heicCount, skippedExisting: done.filter((d) => d.skipped).length, ...extras() });
    }
    case 'split-undo': {
      const base = path.resolve(args.shift()); const m = A.readJson(path.join(A.P(base).root, 'split_manifest.json'), null);
      if (!m) throw new Error('no split manifest');
      let n = 0;
      for (const f of m.files) {
        if (f.skipped || !fs.existsSync(f.to)) continue;
        if (f.converted) {               // JPEG made from a HEIC: put a moved HEIC back first, then remove the JPEG we created
          if (f.heicMovedTo && fs.existsSync(f.heicMovedTo) && !fs.existsSync(f.from)) fs.renameSync(f.heicMovedTo, f.from);
          if (fs.existsSync(f.from) && fs.statSync(f.to).size === f.size) { fs.unlinkSync(f.to); n++; }
          continue;
        }
        if (m.mode === 'move') { if (!fs.existsSync(f.from)) { fs.renameSync(f.to, f.from); n++; } }
        else if (fs.existsSync(f.from) && fs.statSync(f.to).size === f.size) { fs.unlinkSync(f.to); n++; }
      }
      return out({ undone: n, mode: m.mode });
    }
    case 'analyze': {
      const base = path.resolve(args.shift()); const d = dayArg(base, args.shift());
      const sel = bool('--selected'), noSheets = bool('--no-sheets');
      const dir = path.join(base, d.folder, sel ? 'selected' : '');
      const rows = await analyzeFolder(dir, { log: (l) => console.log(l) });
      const tag = `Day${String(d.n).padStart(2, '0')}${sel ? '_selected' : ''}`;
      A.writeJson(path.join(A.P(base).work, `${tag}.analysis.json`), rows);
      let sheets = [];
      if (!noSheets) sheets = await contactSheets(rows.filter((r) => !r.error).map((r) => ({ file: path.join(dir, r.name), label: `${r.name.replace(/\.\w+$/, '')}  ${(r.time || '').slice(11, 16)}${r.duplicateOf ? ' =' + r.duplicateOf : ''}` })), path.join(A.P(base).work, `${tag}_sheet`));
      console.log(`${rows.length} photos in ${dir}`);
      console.log('name\ttime\tWxH\torient\tsharp\tsharpBest\tmean\tclipHi\tclipLo\tdup');
      for (const r of rows) console.log(r.error ? `${r.name}\tERROR ${r.error}` : `${r.name}\t${r.time.slice(11)}\t${r.width}x${r.height}\t${r.orientation[0]}\t${r.sharp}\t${r.sharpBest}\t${r.mean}\t${r.clipHi}\t${r.clipLo}\t${r.duplicateOf || ''}`);
      if (sheets.length) console.log('contact sheets:\n' + sheets.join('\n'));
      return;
    }
    case 'sheet': {
      const prefix = path.resolve(args.shift()); const items = [];
      for (const a of args) {
        const p = path.resolve(a);
        if (fs.statSync(p).isDirectory()) { await ensureConverted(p); listPhotos(p).forEach((f) => items.push({ file: f, label: path.basename(f) })); } else items.push({ file: p, label: path.basename(p) });
      }
      return out((await contactSheets(items, prefix)).join('\n'));
    }
    case 'compare': {
      const o = path.resolve(args.shift()); const crop = flag('--crop'); const h = flag('--height');
      const c = crop ? crop.split(',').map(Number) : null;
      return out(await compare(args.map((a) => path.resolve(a)), o, { height: h ? +h : 560, crop: c && { x: c[0], y: c[1], w: c[2], h: c[3] } }));
    }
    case 'select':
    case 'unselect': {
      const base = path.resolve(args.shift()); const d = dayArg(base, args.shift());
      const src = path.join(base, d.folder), dst = path.join(src, 'selected'); fs.mkdirSync(dst, { recursive: true });
      const res = { copied: [], removed: [], skipped: [] };
      if (cmd === 'select') await ensureConverted(src);
      for (let name of args) {
        if (cmd === 'select' && isHeic(name)) { const sib = convertedSibling(path.join(src, name)); if (sib) name = path.basename(sib); }   // a HEIC name means its JPEG
        const o = path.join(src, name), s = path.join(dst, name);
        if (cmd === 'select') {
          if (!fs.existsSync(o)) { res.skipped.push(`${name}: no such original`); continue; }
          if (fs.existsSync(s)) { res.skipped.push(`${name}: already selected`); continue; }
          fs.copyFileSync(o, s); res.copied.push(name);
        } else {
          if (!fs.existsSync(s)) { res.skipped.push(`${name}: not in selected`); continue; }
          if (!fs.existsSync(o)) { res.skipped.push(`${name}: original missing - not removing the only copy`); continue; }
          fs.unlinkSync(s); res.removed.push(name);
        }
      }
      res.originals = listPhotos(src).length; res.selected = listFiles(dst, /./).length;
      return out(res);
    }
    case 'verify': {
      const base = path.resolve(args.shift()); const rows = [];
      for (const d of A.dayFolders(base)) {
        const src = path.join(base, d.folder), dst = path.join(src, 'selected');
        const sel = fs.existsSync(dst) ? listFiles(dst, /./) : [];
        rows.push({ day: d.folder, originals: listPhotos(src).length, heicWithoutJpeg: listFiles(src, /\.(heic|heif)$/i).filter((x) => !convertedSibling(x)).map((x) => path.basename(x)), selected: sel.length, orphanCopies: sel.filter((f) => !fs.existsSync(path.join(src, path.basename(f)))).map((f) => path.basename(f)) });
      }
      return out(rows);
    }
    case 'convert-heic': {
      const res = [];
      for (const a of args) {
        const p = path.resolve(a);
        const dirs = [p, ...fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory() && A.DAY_DIR_RE.test(d.name)).map((d) => path.join(p, d.name))];
        for (const d of dirs) {
          const r = await ensureConverted(d, { log: (l) => console.log(`${path.basename(d)}: ${l}`) });
          if (r.length) res.push({ folder: d, heic: r.length, converted: r.filter((x) => x.converted).length });
        }
      }
      return out(res.length ? res : 'no HEIC files found');
    }
    case 'fetch-plan': {
      const base = path.resolve(args.shift()); const url = args.shift();
      const { url: used, plan } = await fetchPlan(url);
      return out(applyPlan(base, plan, { travelezUrl: url, planUrl: used }));
    }
    case 'load-plan': {
      const base = path.resolve(args.shift()); const file = path.resolve(args.shift());
      const plan = normalize(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')));
      return out(applyPlan(base, plan, { planFile: path.basename(file) }));
    }
    case 'set': {
      const base = path.resolve(args.shift()); const album = A.loadAlbum(base);
      for (const kv of args) {
        const i = kv.indexOf('='); const key = kv.slice(0, i); let v = kv.slice(i + 1);
        if (/^-?\d+(\.\d+)?$/.test(v)) v = +v;
        const parts = key.split('.'); let o = album; while (parts.length > 1) { const p = parts.shift(); o[p] = o[p] || {}; o = o[p]; } o[parts[0]] = v;
      }
      A.saveAlbum(base, album); return out({ ok: true, theme: album.theme, language: album.trip.language });
    }
    case 'status': {
      const base = path.resolve(args.shift()); const album = A.loadAlbum(base);
      const plan = A.planPages(base, album);
      return out({
        base, trip: album.trip, theme: album.theme, totalPages: album.totalPages, contentsVariant: album.contentsVariant,
        days: album.days.map((d) => { const s = A.loadDay(base, d.n); const p = plan.find((x) => x.n === d.n); return { n: d.n, folder: d.folder, title: d.title, titleLocal: d.titleLocal, places: d.places, map: d.lat != null, selected: A.selectedCount(base, d.folder), highlight: !!B.highlightFile(base, d.n), pagesSpec: (s.pages || []).length, plannedPages: p && p.pages, pageRange: p && `${p.start}-${p.end}` }; }),
        covers: fs.existsSync(A.P(base).covers),
      });
    }
    case 'plan': { const base = path.resolve(args.shift()); return out(A.planPages(base, A.loadAlbum(base))); }
    case 'highlight': {
      const base = path.resolve(args.shift()); const which = args.shift();
      const days = which === 'all' ? A.loadAlbum(base).days.map((d) => d.n) : [dayArg(base, which).n];
      for (const n of days) { if (which === 'all' && !(A.loadDay(base, n).highlight || {}).photos) continue; const r = await B.renderHighlight(base, n); console.log(`${r.file}  upscale ${r.upscale.join(', ')}`); }
      return;
    }
    case 'day': {
      const base = path.resolve(args.shift()); const which = args.shift(); const pages = flag('--pages');
      const days = which === 'all' ? A.loadAlbum(base).days.map((d) => d.n) : [dayArg(base, which).n];
      for (const n of days) {
        if (which === 'all' && !(A.loadDay(base, n).pages || []).length) continue;
        const r = await B.renderDay(base, n, { only: pages ? pages.split(',').map(Number) : null });
        console.log(`Day ${n}: pages ${r.start}-${r.end} (planned ${r.planned}, spec ${r.rendered})`);
        for (const x of r.reports) console.log(`  ${path.basename(x.file)}  upscale ${x.upscale.join(', ')}`);
      }
      return;
    }
    case 'contents': {
      const base = path.resolve(args.shift()); const v = flag('--variant') || A.loadAlbum(base).contentsVariant || 'A';
      const vs = v === 'all' ? Object.keys(B.CONTENTS_VARIANTS) : [v];
      for (const x of vs) for (const r of await B.renderContents(base, x, { preview: v === 'all' })) console.log(r.file);
      if (v === 'all') for (const r of await B.renderContents(base, A.loadAlbum(base).contentsVariant || 'A')) console.log(r.file);
      return;
    }
    case 'covers': { const base = path.resolve(args.shift()); for (const r of await B.renderCovers(base)) console.log(`${r.file}  upscale ${r.upscale.join(', ')}`); return; }
    case 'render-all': { const base = path.resolve(args.shift()); await B.renderAll(base, { log: console.log }); return; }
    case 'preview': {
      const o = path.resolve(args.shift()); const h = flag('--height'); const rtl = bool('--rtl');
      const files = args.map((a) => path.resolve(a)); if (rtl) files.reverse();
      return out(await compare(files, o, { height: h ? +h : 420 }));
    }
    case 'check': {
      const base = path.resolve(args.shift()); const r = require('../lib/validate').validate(base);
      for (const i of r.issues) console.log(`${i.level.toUpperCase().padEnd(5)} ${i.message}${i.fix ? '  → ' + i.fix.label : ''}`);
      console.log(`\n${r.errors} errors, ${r.warnings} warnings${r.infos ? ', ' + r.infos + ' notes' : ''}`); if (!r.ok) process.exitCode = 1; return;
    }
    case 'export': {
      const base = path.resolve(args.shift()); const print = bool('--print'); const zip = !bool('--no-zip');
      const r = await require('../lib/export').exportAlbum(base, { print, zip, log: console.log }); return out(r);
    }
    case 'share-lan': {
      const base = path.resolve(args.shift()); const port = +(flag('--port') || 8080); const minutes = +(flag('--minutes') || 0);
      const dir = fs.readdirSync(base).map((f) => path.join(base, f)).find((f) => f.endsWith('_Album') && fs.existsSync(path.join(f, '.ezalbum-export')));
      if (!dir) throw new Error('No share folder yet. Create it first: node cli/ez.js export "' + base + '"');
      require('../lib/lanshare').serveFolder(dir, { port, minutes }); return new Promise(() => {});
    }
    case 'themes': return out(Object.entries(THEMES).map(([k, t]) => ({ id: k, name: t.name, description: t.description })));
    case undefined: case 'help': case '--help': return out(HELP);
    default: throw new Error(`unknown command "${cmd}"\n\n${HELP}`);
  }
}

main().catch((e) => { console.error('ERROR: ' + (e.stack || e.message)); process.exit(1); });
