'use strict';
// exifr, given a file path, opens a FileHandle and on some paths never closes it. Node 26 turns a FileHandle closed by
// garbage collection into a fatal error (ERR_INVALID_STATE), which crashed `split` on a large folder. So exifr is always
// given bytes we read ourselves: the start of a JPEG (its EXIF block sits in the first segments), or the whole file for
// HEIC/PNG/TIFF/WebP where metadata can be anywhere.
const fs = require('fs');

const JPEG_HEAD = 256 * 1024;

function exifBytes(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const isJpeg = /\.jpe?g$/i.test(file);
    const len = isJpeg ? Math.min(size, JPEG_HEAD) : size;
    const buf = Buffer.alloc(len);
    let off = 0;
    while (off < len) { const n = fs.readSync(fd, buf, off, len - off, off); if (!n) break; off += n; }
    return off < len ? buf.subarray(0, off) : buf;
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { exifBytes };
