'use strict';
// HEIC/HEIF (iPhone) support. sharp's prebuilt libvips cannot decode HEVC-coded HEIC, so photos are decoded with
// heic-decode (libheif compiled to WebAssembly) and saved as high-quality JPEG next to/instead of the original,
// keeping the capture date (EXIF DateTimeOriginal + offset, camera make/model) and setting the file time to it.
// Originals are never modified or deleted.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const exifr = require('exifr');
const { exifBytes } = require('./exifbytes');

const HEIC_EXT = /\.(heic|heif)$/i;
const isHeic = (f) => HEIC_EXT.test(f);
let decodeFn = null;
const decoder = () => (decodeFn = decodeFn || require('heic-decode'));


// The JPEG name a HEIC converts to (IMG_1234.HEIC -> IMG_1234.jpg; IMG_1234_heic.jpg if that name is taken by another file).
function jpegNameFor(heicFile, dir) {
  const stem = path.basename(heicFile).replace(HEIC_EXT, '');
  const plain = path.join(dir, `${stem}.jpg`);
  const marker = path.join(dir, `${stem}_heic.jpg`);
  if (fs.existsSync(marker)) return marker;
  if (fs.existsSync(plain) && !isConverted(plain)) return marker;
  return plain;
}
// Converted files carry this text in their EXIF ImageDescription so they can be recognised later.
const TAG = 'EZAlbum: converted from HEIC';
function isConverted(jpg) {
  try { const b = fs.readFileSync(jpg).subarray(0, 64 * 1024); return b.includes(Buffer.from(TAG)); } catch (_) { return false; }
}

/** Convert one HEIC to JPEG. Returns { out, time, width, height, ms }. */
async function convertHeic(src, out, { quality = 92 } = {}) {
  const t0 = Date.now();
  // raw EXIF text (reviveValues: false) so the camera's local clock time is copied exactly, with no time-zone shifting
  const meta = await exifr.parse(exifBytes(src), { pick: ['DateTimeOriginal', 'CreateDate', 'OffsetTimeOriginal', 'Make', 'Model'], reviveValues: false }).catch(() => null) || {};
  const { width, height, data } = await decoder()({ buffer: fs.readFileSync(src) });   // pixels come out upright (libheif applies rotation)
  const raw = [meta.DateTimeOriginal, meta.CreateDate].find((v) => typeof v === 'string' && /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}/.test(v));
  const stamp = raw ? raw.slice(0, 19) : null;
  const m = stamp && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(stamp);
  const when = m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;     // local clock time, for the file date
  const ifd0 = { ImageDescription: TAG };
  if (meta.Make) ifd0.Make = String(meta.Make);
  if (meta.Model) ifd0.Model = String(meta.Model);
  const ifd2 = {};
  if (stamp) { ifd0.DateTime = stamp; ifd2.DateTimeOriginal = stamp; ifd2.DateTimeDigitized = stamp; }
  if (meta.OffsetTimeOriginal) ifd2.OffsetTimeOriginal = String(meta.OffsetTimeOriginal);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } })
    .removeAlpha().withMetadata({ orientation: 1, exif: { IFD0: ifd0, IFD2: ifd2 } })
    .jpeg({ quality, chromaSubsampling: '4:4:4', mozjpeg: false }).toFile(out);
  fs.utimesSync(out, new Date(), when || fs.statSync(src).mtime);   // file time = capture time (fallback for tools without EXIF)
  return { out, time: stamp, width, height, ms: Date.now() - t0 };
}

/**
 * Make sure every HEIC in a folder has a converted JPEG next to it (new files only; the HEIC stays).
 * Returns [{ heic, jpeg, converted: true|false }].
 */
async function ensureConverted(dir, { log = () => {} } = {}) {
  if (!fs.existsSync(dir)) return [];
  const heics = fs.readdirSync(dir).filter(isHeic).map((f) => path.join(dir, f));
  const res = [];
  for (const h of heics) {
    const sib = convertedSibling(h);
    if (sib) { res.push({ heic: h, jpeg: sib, converted: false }); continue; }
    const out = jpegNameFor(h, dir);
    const r = await convertHeic(h, out);
    log(`converted ${path.basename(h)} -> ${path.basename(out)} (${r.width}x${r.height}, ${r.ms} ms)`);
    res.push({ heic: h, jpeg: out, converted: true });
  }
  return res;
}
// The JPEG that was made from this HEIC, if any.
function convertedSibling(heic) {
  const dir = path.dirname(heic), stem = path.basename(heic).replace(HEIC_EXT, '');
  for (const n of [`${stem}_heic.jpg`, `${stem}.jpg`]) { const f = path.join(dir, n); if (fs.existsSync(f) && isConverted(f)) return f; }
  return null;
}

module.exports = { HEIC_EXT, isHeic, convertHeic, ensureConverted, convertedSibling, jpegNameFor, isConverted };
