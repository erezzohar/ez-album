'use strict';
// Share export: a small stand-alone folder with the finished book that opens in any browser (double-click index.html).
//   <base>/<Title>_Album/index.html      the album viewer (no server, no internet needed)
//                        pages/pNNN.jpg   pages for screens (2000 px wide)
//                        thumbs/pNNN.jpg  small previews for the page grid
//                        print/           optional: the full 300 dpi pages for a print shop
//   <base>/<Title>_Album.zip             optional: the same folder as one file for sending
// Only rendered book pages go in — no original photos, no _ezalbum data, no file paths.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const sharp = require('sharp');
const A = require('./album');
const { viewerHtml, albumData, bookPages } = require('./viewer');

const slug = (s) => (s || 'Album').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'Album';
const name = (p) => `p${String(p.no).padStart(3, '0')}.jpg`;

async function exportAlbum(base, { print = false, zip = true, log = () => {} } = {}) {
  const pages = bookPages(base); if (!pages.length) throw new Error('The book has no pages yet.');
  const album = A.loadAlbum(base);
  const out = path.join(base, `${slug(album.trip.title || path.basename(base))}_Album`);
  // start clean, but only ever delete a folder this export made (it has our marker file)
  if (fs.existsSync(out)) {
    if (!fs.existsSync(path.join(out, '.ezalbum-export'))) throw new Error(`${out} already exists and was not made by EZ Album; rename or move it first.`);
    fs.rmSync(out, { recursive: true, force: true });
  }
  for (const d of ['pages', 'thumbs', ...(print ? ['print'] : [])]) fs.mkdirSync(path.join(out, d), { recursive: true });
  fs.writeFileSync(path.join(out, '.ezalbum-export'), 'Made by EZ Album. This whole folder is replaced on the next export.\n');
  let k = 0;
  for (const p of pages) {
    const src = path.join(A.P(base).book, p.file);
    await sharp(src).resize(2000, 2000, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(out, 'pages', name(p)));
    await sharp(src).resize(440, 440, { fit: 'inside' }).jpeg({ quality: 75, mozjpeg: true }).toFile(path.join(out, 'thumbs', name(p)));
    if (print) fs.copyFileSync(src, path.join(out, 'print', p.file));
    if (++k % 10 === 0) log(`${k} of ${pages.length} pages`);
  }
  const data = albumData(base, (p) => ({ src: `pages/${name(p)}`, thumb: `thumbs/${name(p)}` }));
  fs.writeFileSync(path.join(out, 'index.html'), viewerHtml(data), 'utf8');
  // for "Publish to TravelEZ" on the album website: the album record (titles, days, page list) — no paths, no personal data
  const { publishRecord } = require('./publish');
  const pub = publishRecord(base);
  fs.writeFileSync(path.join(out, 'album.json'), JSON.stringify({ ezAlbum: 1, albumId: pub.albumId, tripTitle: album.trip.title || '', record: pub.record }, null, 1), 'utf8');
  const size = dirSize(out);
  log(`Folder: ${out}  (${pages.length} pages, ${(size / 1048576).toFixed(1)} MB)`);
  let zipFile = null;
  if (zip) { zipFile = out + '.zip'; writeZip(out, zipFile, path.basename(out)); log(`Zip: ${zipFile}  (${(fs.statSync(zipFile).size / 1048576).toFixed(1)} MB)`); }
  return { folder: out, zip: zipFile, pages: pages.length, bytes: size };
}

function dirSize(d) { let s = 0; for (const e of fs.readdirSync(d, { withFileTypes: true })) s += e.isDirectory() ? dirSize(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size; return s; }
function walk(d, rel = '') { const r = []; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) r.push(...walk(path.join(d, e.name), p)); else if (e.name !== '.ezalbum-export') r.push(p); } return r; }

// Minimal zip writer (JPEGs stored, text deflated). UTF-8 names, no zip64 (fine below 4 GB).
function writeZip(dir, file, root) {
  const fd = fs.openSync(file, 'w'); let off = 0; const central = [];
  const now = new Date(); const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const rel of walk(dir)) {
    const raw = fs.readFileSync(path.join(dir, rel)); const store = /\.jpe?g$/i.test(rel);
    const data = store ? raw : zlib.deflateRawSync(raw, { level: 9 }); const crc = zlib.crc32(raw);
    const nm = Buffer.from(`${root}/${rel}`, 'utf8');
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(store ? 0 : 8, 8);
    h.writeUInt16LE(dosTime, 10); h.writeUInt16LE(dosDate, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26);
    fs.writeSync(fd, h); fs.writeSync(fd, nm); fs.writeSync(fd, data);
    central.push({ nm, crc, csize: data.length, size: raw.length, method: store ? 0 : 8, off }); off += 30 + nm.length + data.length;
  }
  const cdStart = off;
  for (const c of central) {
    const h = Buffer.alloc(46); h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6); h.writeUInt16LE(0x0800, 8); h.writeUInt16LE(c.method, 10);
    h.writeUInt16LE(dosTime, 12); h.writeUInt16LE(dosDate, 14); h.writeUInt32LE(c.crc, 16); h.writeUInt32LE(c.csize, 20); h.writeUInt32LE(c.size, 24); h.writeUInt16LE(c.nm.length, 28); h.writeUInt32LE(c.off, 42);
    fs.writeSync(fd, h); fs.writeSync(fd, c.nm); off += 46 + c.nm.length;
  }
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(central.length, 8); e.writeUInt16LE(central.length, 10); e.writeUInt32LE(off - cdStart, 12); e.writeUInt32LE(cdStart, 16);
  fs.writeSync(fd, e); fs.closeSync(fd);
}

module.exports = { exportAlbum };
