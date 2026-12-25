'use strict';
// Photo facts used by the skills: capture time (EXIF, fallback file time), size/orientation,
// sharpness (variance of the Laplacian, whole image and best 1/16 tile), brightness, clipping, content hash.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const exifr = require('exifr');
const { isHeic, ensureConverted } = require('./heic');
const { exifBytes } = require('./exifbytes');

const PHOTO_EXT = /\.(jpe?g|png|heic|heif|tiff?|webp)$/i;
const VIDEO_EXT = /\.(mp4|mov|m4v|avi|mts|3gp)$/i;

// Photos of a folder as the album sees them: HEIC/HEIF files are represented by their converted JPEG (see lib/heic.js),
// so they are left out here. Call ensureConverted(dir) first to create missing JPEGs.
function listPhotos(dir) { return listFiles(dir, PHOTO_EXT).filter((f) => !isHeic(f)); }

function listFiles(dir, re) {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile() && re.test(d.name)).map((d) => path.join(dir, d.name));
}

// Local capture time as "YYYY-MM-DD HH:MM:SS" (camera clock), or file mtime if there is no EXIF date.
async function captureTime(file) {
  const raw = await rawExifTime(file);
  if (raw) return { time: raw.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'), source: 'exif' };
  return { time: fmt(fs.statSync(file).mtime), source: 'file' };
}
// The camera's own "YYYY:MM:DD HH:MM:SS" text. Read raw (reviveValues: false) — turning it into a Date applies a
// time-zone guess that differs between files (it shifted iPhone HEIC times by hours), and we want the local clock time.
async function rawExifTime(file) {
  try {
    const e = await exifr.parse(exifBytes(file), { pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'DateTime'], reviveValues: false });
    const v = e && (e.DateTimeOriginal || e.CreateDate || e.ModifyDate || e.DateTime);
    return typeof v === 'string' && /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}/.test(v) ? v.slice(0, 19) : null;
  } catch (_) { return null; }
}
// File times (fallback when there is no EXIF date) in this machine's local time.
function fmt(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function fileHash(file) {
  return crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
}

// Sharpness & exposure on an 800px-wide grey copy.
async function metrics(file) {
  const img = sharp(file).rotate().greyscale().resize(800, null, { withoutEnlargement: false });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  let sum = 0, hi = 0, lo = 0;
  for (let i = 0; i < data.length; i++) { const v = data[i]; sum += v; if (v >= 250) hi++; if (v <= 5) lo++; }
  const lapVar = (x0, y0, x1, y1) => {
    let s = 0, sq = 0, n = 0;
    for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++) {
      for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
        const i = y * w + x;
        const l = 4 * data[i] - data[i - 1] - data[i + 1] - data[i - w] - data[i + w];
        s += l; sq += l * l; n++;
      }
    }
    return n ? sq / n - (s / n) ** 2 : 0;
  };
  let best = 0;
  for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
    best = Math.max(best, lapVar(tx * w / 4 | 0, ty * h / 4 | 0, (tx + 1) * w / 4 | 0, (ty + 1) * h / 4 | 0));
  }
  return { sharp: Math.round(lapVar(0, 0, w, h)), sharpBest: Math.round(best), mean: Math.round(sum / data.length), clipHi: +(100 * hi / data.length).toFixed(2), clipLo: +(100 * lo / data.length).toFixed(2) };
}

async function describe(file, { withMetrics = true } = {}) {
  const meta = await sharp(file).metadata();
  const swap = meta.orientation >= 5;
  const width = swap ? meta.height : meta.width, height = swap ? meta.width : meta.height;
  const t = await captureTime(file);
  const r = { name: path.basename(file), time: t.time, timeSource: t.source, width, height, orientation: height > width ? 'portrait' : 'landscape', hash: fileHash(file) };
  if (withMetrics) Object.assign(r, await metrics(file));
  return r;
}

// Analyse a folder; mark exact duplicates (same content hash). Sorted by capture time.
async function analyzeFolder(dir, { withMetrics = true, concurrency = 4, log = () => {} } = {}) {
  await ensureConverted(dir, { log });                 // iPhone HEIC -> JPEG next to it (originals untouched)
  const files = listPhotos(dir);
  const out = [];
  for (let i = 0; i < files.length; i += concurrency) {
    const part = await Promise.all(files.slice(i, i + concurrency).map((f) => describe(f, { withMetrics }).catch((e) => ({ name: path.basename(f), error: e.message }))));
    out.push(...part);
  }
  const seen = new Map();
  for (const r of out.sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.name.localeCompare(b.name))) {
    if (!r.hash) continue;
    if (seen.has(r.hash)) r.duplicateOf = seen.get(r.hash); else seen.set(r.hash, r.name);
  }
  return out;
}

module.exports = { PHOTO_EXT, VIDEO_EXT, listFiles, listPhotos, captureTime, rawExifTime, metrics, describe, analyzeFolder };
