'use strict';
// Visual aids for the skills (Claude "looks" at these images): contact sheets and side-by-side comparisons.
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const { textImage } = require('./core');

async function label(text, width) {
  const t = await textImage({ text, font: 'Segoe UI Semibold, Arial, sans-serif', px: 15, color: '#ffe066', width, wrap: false, rtl: false });
  return t;
}

/**
 * Contact sheets: grid of thumbnails labelled "name  HH:MM" (and optional extra text).
 * items: [{ file, label }]. Writes outPrefix_1.jpg, _2.jpg ... and returns the file list.
 */
async function contactSheets(items, outPrefix, { perSheet = 20, cols = 5, cell = 300 } = {}) {
  const outs = [];
  const labelH = 24;
  for (let s = 0; s * perSheet < items.length; s++) {
    const chunk = items.slice(s * perSheet, (s + 1) * perSheet);
    const rows = Math.ceil(chunk.length / cols);
    const layers = [];
    for (let i = 0; i < chunk.length; i++) {
      const cx = (i % cols) * cell, cy = Math.floor(i / cols) * (cell + labelH);
      const thumb = await sharp(chunk[i].file).rotate().resize(cell, cell, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
      layers.push({ input: thumb.data, left: cx + Math.round((cell - thumb.info.width) / 2), top: cy + labelH + Math.round((cell - thumb.info.height) / 2) });
      const l = await label(chunk[i].label, cell - 6);
      layers.push({ input: l.buf, left: cx + 3, top: cy + 3 });
    }
    const out = `${outPrefix}_${s + 1}.jpg`;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await sharp({ create: { width: cols * cell, height: rows * (cell + labelH), channels: 3, background: '#000000' } }).composite(layers).jpeg({ quality: 85 }).toFile(out);
    outs.push(out);
  }
  return outs;
}

/**
 * Side-by-side comparison at a common height, optionally the same relative crop of each (to check faces/eyes).
 * crop = { x, y, w, h } fractions (0..1).
 */
async function compare(files, out, { height = 560, crop } = {}) {
  const parts = [];
  for (const f of files) {
    let img = sharp(f).rotate();
    if (crop) {
      const m = await sharp(await img.toBuffer()).metadata();
      img = sharp(await img.toBuffer()).extract({ left: Math.round(m.width * crop.x), top: Math.round(m.height * crop.y), width: Math.round(m.width * crop.w), height: Math.round(m.height * crop.h) });
    }
    const r = await img.resize(null, height).toBuffer({ resolveWithObject: true });
    parts.push({ buf: r.data, w: r.info.width, name: path.basename(f) });
  }
  const total = parts.reduce((a, p) => a + p.w, 0) + 10 * (parts.length - 1);
  const layers = []; let x = 0;
  for (const p of parts) {
    layers.push({ input: p.buf, left: x, top: 26 });
    const l = await label(p.name, Math.max(60, p.w - 6));
    layers.push({ input: l.buf, left: x + 4, top: 3 });
    x += p.w + 10;
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sharp({ create: { width: total, height: height + 26, channels: 3, background: '#000000' } }).composite(layers).jpeg({ quality: 85 }).toFile(out);
  return out;
}

module.exports = { contactSheets, compare };
