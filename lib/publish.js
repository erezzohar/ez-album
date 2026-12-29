'use strict';
// Publishing to TravelEZ: what goes up, and under which names.
//   Storage   trips/{tripId}/albums/{albumId}/pages/pNNN.jpg   (from the share folder, 2000 px)
//                                            /thumbs/pNNN.jpg  (440 px)
//   Firestore trips/{tripId}/albums/{albumId}                  (the record below: titles, days, page list)
// Only rendered book pages and the book's own titles/dates/places go up: no original photos, no file paths.
// Access is enforced by TravelEZ's rules: members of the trip read, owner/participants write.
const fs = require('fs');
const path = require('path');
const A = require('./album');
const { albumData, bookPages } = require('./viewer');

const fileOf = (p) => `p${String(p.no).padStart(3, '0')}.jpg`;
const albumIdOf = (title, start) =>
  [String(title || 'album').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'album',
    String(start || '').slice(0, 4)].filter(Boolean).join('-');

/** The share folder made by the export (<base>/*_Album with our marker), or null. */
function shareFolder(base) {
  for (const d of fs.readdirSync(base, { withFileTypes: true })) {
    if (d.isDirectory() && /_Album$/.test(d.name) && fs.existsSync(path.join(base, d.name, '.ezalbum-export'))) return path.join(base, d.name);
  }
  return null;
}

/** The album record that goes to Firestore, and its id. */
function publishRecord(base) {
  const d = albumData(base, (p) => ({ file: fileOf(p) }));
  if (!d.pages.length) throw new Error('The book has no pages yet.');
  const front = d.pages.find((p) => p.kind === 'front') || d.pages[0];
  return {
    albumId: albumIdOf(d.title, d.start),
    record: {
      title: d.title, titleLocal: d.titleLocal, start: d.start, end: d.end, lang: d.lang,
      pages: d.pages.map(({ no, kind, day, file }) => ({ no, kind, day: day ?? null, file })),
      days: d.days, cover: `thumbs/${front.file}`,
      pageCount: d.pages.filter((p) => p.kind !== 'front' && p.kind !== 'back').length,
    },
  };
}

/** Everything a publish needs. Throws when the share folder is missing or older than the book. */
function publishManifest(base) {
  const pages = bookPages(base); if (!pages.length) throw new Error('The book has no pages yet.');
  const folder = shareFolder(base);
  if (!folder) throw new Error('Make the share folder first (Share → Create share folder).');
  const newest = Math.max(...pages.map((p) => fs.statSync(path.join(A.P(base).book, p.file)).mtimeMs));
  if (fs.statSync(path.join(folder, 'index.html')).mtimeMs < newest) throw new Error('The share folder is older than the book. Update it first (Share → Create share folder).');
  const { albumId, record } = publishRecord(base);
  const files = [];
  for (const p of record.pages) for (const kind of ['pages', 'thumbs']) {
    const abs = path.join(folder, kind, p.file);
    if (!fs.existsSync(abs)) throw new Error(`Missing ${kind}/${p.file} in the share folder. Update it (Share → Create share folder).`);
    files.push({ path: `${kind}/${p.file}`, abs, bytes: fs.statSync(abs).size });
  }
  return { albumId, record, files };
}

module.exports = { publishManifest, publishRecord, shareFolder, albumIdOf, fileOf };
