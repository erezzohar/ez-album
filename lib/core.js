'use strict';
// Core rendering helpers for EZ Album: page geometry, themes, text (Hebrew/RTL-aware), photo cells, page composition.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

sharp.cache(false);

// ---------- page geometry ----------
function pageSize(page = {}) {
  const dpi = page.dpi || 300;
  const wCm = page.widthCm || 29.1, hCm = page.heightCm || 21;
  return { W: Math.round(wCm / 2.54 * dpi), H: Math.round(hCm / 2.54 * dpi), dpi };
}

// ---------- themes ----------
// Each theme: colours, fonts (Pango font lists, first available wins), spacing, photo frame style.
const THEMES = {
  classic: {
    name: 'Classic', description: 'White pages, teal accents, serif titles, generous white margins (the Iceland look).',
    bg: '#ffffff', text: '#283038', muted: '#7a8088', accent: '#2c6e7f', rule: '#dee2e4',
    titleFont: 'FrankRuehl, David, Noto Serif Hebrew, Georgia, serif', latinTitleFont: 'Georgia, Times New Roman, serif',
    bodyFont: 'FrankRuehl, David, Noto Serif Hebrew, Georgia, serif', uiFont: 'Segoe UI, Arial, Noto Sans Hebrew, sans-serif',
    margin: 150, gutter: 50, frame: null,
  },
  modern: {
    name: 'Modern', description: 'Near full-bleed photos with thin gutters, bold sans-serif type, black and white.',
    bg: '#ffffff', text: '#111111', muted: '#6b6b6b', accent: '#111111', rule: '#e6e6e6',
    titleFont: 'Segoe UI Semibold, Arial, Noto Sans Hebrew, sans-serif', latinTitleFont: 'Segoe UI Semibold, Arial, sans-serif',
    bodyFont: 'Segoe UI, Arial, Noto Sans Hebrew, sans-serif', uiFont: 'Segoe UI, Arial, Noto Sans Hebrew, sans-serif',
    margin: 70, gutter: 18, frame: null,
  },
  journal: {
    name: 'Travel Journal', description: 'Warm cream paper, brown accents, photos in white frames with soft shadows.',
    bg: '#f4eee2', text: '#3b2f25', muted: '#8a7a68', accent: '#9a5b34', rule: '#ddd2bf',
    titleFont: 'David, FrankRuehl, Noto Serif Hebrew, Georgia, serif', latinTitleFont: 'Georgia, Times New Roman, serif',
    bodyFont: 'David, FrankRuehl, Noto Serif Hebrew, Georgia, serif', uiFont: 'Segoe UI, Arial, Noto Sans Hebrew, sans-serif',
    margin: 190, gutter: 80, frame: { border: 22, color: '#ffffff', shadow: 18 },
  },
};
function getTheme(name) { return THEMES[name] || THEMES.classic; }

// ---------- text ----------
const RLM = '\u200F', NBSP = '\u00A0';
const isRtlText = (s) => /[\u0590-\u05FF\u0600-\u06FF]/.test(s || '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Prepare a string for a right-to-left paragraph: base direction RTL, list separators and dashes kept in RTL order.
function rtlPrep(s) {
  return RLM + String(s).replace(/ · /g, `${RLM}${NBSP}·${RLM} `).replace(/ – /g, `${NBSP}– `);
}

/**
 * Render text to a transparent PNG buffer.
 * opts: { text, font, px, color, width, align: 'start'|'end'|'center', rtl, bold, italic, wrap (default true), lineHeight }
 * 'start' = right edge for RTL text, left edge for LTR text.
 */
async function textImage(opts) {
  const rtl = opts.rtl !== undefined ? opts.rtl : isRtlText(opts.text);
  const body = rtl ? rtlPrep(opts.text) : String(opts.text);
  const attrs = [`font_family="${esc(opts.font)}"`, `size="${Math.round(opts.px * 1024)}"`, `foreground="${opts.color || '#000000'}"`];
  if (opts.bold) attrs.push('weight="bold"');
  if (opts.italic) attrs.push('style="italic"');
  if (opts.letterSpacing) attrs.push(`letter_spacing="${Math.round(opts.letterSpacing * 1024)}"`);
  const markup = `<span ${attrs.join(' ')}>${esc(body)}</span>`;
  // Pango flips LEFT/RIGHT for RTL paragraphs, so 'left' always means "start of the line".
  const align = opts.align === 'center' ? 'centre' : (opts.align === 'end' ? 'right' : 'left');
  const textOpts = { text: markup, rgba: true, dpi: 72, align, spacing: opts.lineHeight ? Math.round(opts.px * (opts.lineHeight - 1)) : 0 };
  if (opts.wrap !== false && opts.width) { textOpts.width = Math.round(opts.width); textOpts.wrap = 'word'; }
  const buf = await sharp({ text: textOpts }).png().toBuffer();
  const meta = await sharp(buf).metadata();
  return { buf, width: meta.width, height: meta.height };
}

// Largest font size <= px that keeps the text on one line within maxWidth.
async function fitOneLine(opts, maxWidth, minPx) {
  let px = opts.px;
  for (;;) {
    const t = await textImage({ ...opts, px, wrap: false });
    if (t.width <= maxWidth || px <= minPx) return { ...t, px };
    px = Math.max(minPx, Math.floor(px * 0.93));
  }
}

// ---------- photos ----------
// "path@fx,fy" -> { file, fx, fy }; fx/fy (0..1) = point to keep centred when cropping.
function parseSrc(src) {
  const m = /^(.*)@([\d.]+),([\d.]+)$/.exec(src);
  return m ? { file: m[1], fx: +m[2], fy: +m[3] } : { file: src, fx: 0.5, fy: 0.5 };
}

const metaCache = new Map();
async function orientedSize(file) {
  if (metaCache.has(file)) return metaCache.get(file);
  const m = await sharp(file).metadata();
  const swap = m.orientation >= 5;
  const r = { width: swap ? m.height : m.width, height: swap ? m.width : m.height };
  metaCache.set(file, r);
  return r;
}

// Crop-to-fill a cell (never stretch). Returns { buf, scale } where scale > 1 means the photo was enlarged.
async function photoCell(src, w, h) {
  const { file, fx, fy } = parseSrc(src);
  if (!fs.existsSync(file)) throw new Error(`missing photo: ${file}`);
  w = Math.round(w); h = Math.round(h);
  const { width: iw, height: ih } = await orientedSize(file);
  const scale = Math.max(w / iw, h / ih);
  const cw = Math.min(iw, Math.round(w / scale)), ch = Math.min(ih, Math.round(h / scale));
  const left = Math.round(Math.min(Math.max(fx * iw - cw / 2, 0), iw - cw));
  const top = Math.round(Math.min(Math.max(fy * ih - ch / 2, 0), ih - ch));
  const buf = await sharp(file).rotate().extract({ left, top, width: cw, height: ch })
    .resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).toBuffer();
  return { buf, scale };
}

// ---------- page composition ----------
// A page is { items: [...] }; item types:
//   { type:'photo', x,y,w,h, src }                     cropped photo (theme frame applied)
//   { type:'text',  x,y,w,(h), text, font, px, color, align, bold, italic, oneLine, minPx, valign }
//   { type:'rect',  x,y,w,h, color }
//   { type:'svg',   x,y, svg }                         any SVG overlay (maps, lines)
//   { type:'image', x,y, buf }                         ready-made image buffer
async function renderPage(page, theme, outFile, opts = {}) {
  const { W, H, dpi } = opts.size || pageSize();
  const layers = [];
  const report = { file: outFile, upscale: [] };
  for (const it of page.items) {
    if (it.type === 'rect') {
      layers.push({ input: await sharp({ create: { width: Math.max(1, Math.round(it.w)), height: Math.max(1, Math.round(it.h)), channels: 4, background: it.color } }).png().toBuffer(), left: Math.round(it.x), top: Math.round(it.y) });
    } else if (it.type === 'photo') {
      const fr = it.noFrame ? null : theme.frame;
      if (fr) {
        const inner = await photoCell(it.src, it.w - 2 * fr.border, it.h - 2 * fr.border);
        report.upscale.push(+inner.scale.toFixed(2));
        if (fr.shadow) {
          const sh = await sharp({ create: { width: Math.round(it.w), height: Math.round(it.h), channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.28 } } })
            .extend({ top: fr.shadow * 2, bottom: fr.shadow * 2, left: fr.shadow * 2, right: fr.shadow * 2, background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .blur(fr.shadow).png().toBuffer();
          layers.push({ input: sh, left: Math.round(it.x - fr.shadow * 2 + fr.shadow / 3), top: Math.round(it.y - fr.shadow * 2 + fr.shadow / 2) });
        }
        layers.push({ input: await sharp({ create: { width: Math.round(it.w), height: Math.round(it.h), channels: 4, background: fr.color } }).png().toBuffer(), left: Math.round(it.x), top: Math.round(it.y) });
        layers.push({ input: inner.buf, left: Math.round(it.x + fr.border), top: Math.round(it.y + fr.border) });
      } else {
        const cell = await photoCell(it.src, it.w, it.h);
        report.upscale.push(+cell.scale.toFixed(2));
        layers.push({ input: cell.buf, left: Math.round(it.x), top: Math.round(it.y) });
      }
    } else if (it.type === 'text') {
      const base = { text: it.text, font: it.font, px: it.px, color: it.color, align: it.align || 'start', bold: it.bold, italic: it.italic, rtl: it.rtl, lineHeight: it.lineHeight, letterSpacing: it.letterSpacing };
      const t = it.oneLine ? await fitOneLine(base, it.w, it.minPx || Math.round(it.px * 0.45)) : await textImage({ ...base, width: it.w });
      const rtl = it.rtl !== undefined ? it.rtl : isRtlText(it.text);
      // horizontal placement inside the box according to alignment and direction
      let left = it.x;
      const a = it.align || 'start';
      if (a === 'center') left = it.x + (it.w - t.width) / 2;
      else if ((a === 'start') === rtl) left = it.x + it.w - t.width;      // start of RTL / end of LTR = right edge
      let top = it.y;
      if (it.valign === 'middle' && it.h) top = it.y + (it.h - t.height) / 2;
      if (it.valign === 'bottom' && it.h) top = it.y + it.h - t.height;
      layers.push({ input: t.buf, left: Math.max(0, Math.round(left)), top: Math.max(0, Math.round(top)) });
      it._rendered = { width: t.width, height: t.height, px: t.px };
    } else if (it.type === 'svg') {
      layers.push({ input: Buffer.from(it.svg), left: Math.round(it.x || 0), top: Math.round(it.y || 0) });
    } else if (it.type === 'image') {
      layers.push({ input: it.buf, left: Math.round(it.x), top: Math.round(it.y) });
    }
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  await sharp({ create: { width: W, height: H, channels: 3, background: page.bg || theme.bg } })
    .composite(layers).withMetadata({ density: dpi }).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toFile(outFile);
  return report;
}

module.exports = { pageSize, THEMES, getTheme, textImage, fitOneLine, isRtlText, rtlPrep, parseSrc, orientedSize, photoCell, renderPage };
