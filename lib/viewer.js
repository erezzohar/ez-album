'use strict';
// Album viewer: one self-contained HTML page (inline CSS + JS, no server, works from file://) that shows the finished
// book as spreads, with a contents sidebar, a page grid, keyboard/swipe navigation and right-to-left page order.
// Used live by the app (/album?base=…) and by the share export (index.html next to pages/ and thumbs/).
const fs = require('fs');
const path = require('path');
const A = require('./album');

const UI = {
  he: { contents: 'תוכן', allPages: 'כל העמודים', day: 'יום', page: 'עמוד', pages: 'עמודים', of: 'מתוך', front: 'כריכה קדמית', back: 'כריכה אחורית', intro: 'פתיחה', toc: 'תוכן העניינים', prev: 'הקודם', next: 'הבא', single: 'עמוד בודד', spread: 'כפולה', full: 'מסך מלא', close: 'סגירה', hint: 'חצים במקלדת, החלקה או לחיצה על צד העמוד', noImg: 'העמודים לא נטענים', noImgLive: 'EZ Album לא פועל. הפעילו אותו (npm start) ורעננו את הדף.', noImgFile: 'חסרה תיקיית pages ליד index.html.', noImgWeb: 'בדקו את החיבור לאינטרנט ורעננו את הדף.' },
  en: { contents: 'Contents', allPages: 'All pages', day: 'Day', page: 'Page', pages: 'Pages', of: 'of', front: 'Front cover', back: 'Back cover', intro: 'Introduction', toc: 'Contents', prev: 'Previous', next: 'Next', single: 'Single page', spread: 'Spread', full: 'Full screen', close: 'Close', hint: 'Arrow keys, swipe, or click the side of a page', noImg: "The pages can't be loaded", noImgLive: 'EZ Album is not running. Start it (npm start) and reload this page.', noImgFile: 'The pages folder next to index.html is missing.', noImgWeb: 'Check your internet connection and reload the page.' },
};

// The book's pages in order, from the files in Book/.
function bookPages(base) {
  const dir = A.P(base).book; if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^p\d{3}_.*\.jpg$/i.test(f)).sort().map((f) => {
    const no = +f.slice(1, 4); const m = /^p\d{3}_Day(\d+)_/.exec(f);
    const kind = no === 0 ? 'front' : no === 999 ? 'back' : m ? 'day' : /Contents/i.test(f) ? 'contents' : 'intro';
    return { no, file: f, kind, day: m ? +m[1] : null };
  });
}

function albumData(base, srcFor) {
  const album = A.loadAlbum(base); const t = album.trip; const lang = UI[t.language] ? t.language : 'en';
  const pages = bookPages(base).map((p) => ({ no: p.no, kind: p.kind, day: p.day, ...srcFor(p) }));
  const days = album.days.map((d) => {
    const first = pages.find((p) => p.day === d.n);
    return first && { n: d.n, date: d.date, title: d.title || '', titleLocal: d.titleLocal || '', places: (d.places || []).slice(0, 5), first: first.no };
  }).filter(Boolean);
  return { title: t.title || path.basename(base), titleLocal: t.titleLocal || '', start: t.start || (album.days[0] || {}).date || '', end: t.end || (album.days[album.days.length - 1] || {}).date || '', lang, rtl: lang === 'he', ui: UI[lang], pages, days };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// viewerHtml(data): a self-contained page with the album inline.
// viewerHtml(null, { boot }): an empty viewer for a hosted site. `boot` is HTML (e.g. a module <script>) that
// fetches the album and calls window.ezStart(data); it may define window.ezSrc(path) -> Promise<url> to turn
// the page paths in data into loadable URLs (e.g. signed-in storage reads).
function viewerHtml(data, opts = {}) {
  const json = data ? JSON.stringify(data).replace(/</g, '\\u003c') : 'null';
  if (!data) data = { lang: 'en', rtl: false, title: opts.title || 'EZ Album', titleLocal: '' };
  return `<!doctype html>
<html lang="${data.lang}" dir="${data.rtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(data.titleLocal && data.rtl ? data.titleLocal : data.title)}</title>
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden}
body{background:#2b2d31;color:#e8e6e3;font:15px/1.4 "Segoe UI",system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;overflow:hidden}
header{display:flex;align-items:center;gap:10px;padding:8px 14px;background:#1d1f23;border-bottom:1px solid #000;flex:none}
header h1{font:600 18px Georgia,serif;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
header .where{color:#a9adb5;font-size:13px;white-space:nowrap;margin-inline-start:auto}
button{font:inherit;color:inherit;background:#33363c;border:1px solid #44474e;border-radius:6px;padding:6px 10px;cursor:pointer}
button:hover{background:#3d4047}button.on{background:#5b6170}
.wrap{flex:1;display:flex;min-height:0;min-width:0;overflow:hidden}
.oops{position:absolute;inset:auto 20px 50% 20px;transform:translateY(50%);text-align:center;color:#e8e6e3;font-size:15px;line-height:1.6}.oops b{display:block;font-size:17px;margin-bottom:4px}
nav{width:300px;flex:none;background:#232529;overflow:auto;border-inline-end:1px solid #000;padding:8px 0}
nav[hidden]{display:none}
nav a{display:block;padding:7px 16px;color:inherit;text-decoration:none;border-inline-start:3px solid transparent}
nav a:hover{background:#2e3136}nav a.on{border-inline-start-color:#d9a066;background:#2e3136}
nav a small{display:block;color:#9a9ea6;font-size:12px;unicode-bidi:plaintext}nav a small.pl{color:#b7b2aa}nav a .en{display:block;font-family:Georgia,serif;font-style:italic;color:#c8c3bb;font-size:13px}
nav .sep{height:1px;background:#33363c;margin:6px 0}
main{flex:1;position:relative;display:flex;align-items:center;justify-content:center;min-width:0;padding:18px;user-select:none;overflow:hidden}
.spread{display:flex;max-width:100%;max-height:100%;box-shadow:0 10px 40px #0008;position:relative}
/* dir=rtl already lays the spread out right to left: the even page lands on the right */
.spread{direction:inherit}
.spread img{display:block;max-height:calc(100vh - 110px);height:auto;background:#fff}
.spread.two img{max-width:calc((100vw - var(--nav) - 60px)/2)}
.spread.one img{max-width:calc(100vw - var(--nav) - 60px)}
.spread .blank{background:transparent}
.spread.two::after{content:"";position:absolute;top:0;bottom:0;left:50%;width:40px;margin-left:-20px;background:linear-gradient(90deg,#0000,#0002 45%,#0003 50%,#0002 55%,#0000);pointer-events:none}
.turn{position:absolute;top:0;bottom:0;width:18%;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:42px;color:#fff0;transition:color .15s}
.turn:hover{color:#fff8}.turn.l{left:0}.turn.r{right:0}
.grid{position:fixed;inset:0;background:#1d1f23f5;z-index:5;overflow:auto;padding:60px 20px 20px}
.grid[hidden]{display:none}
.grid .close{position:fixed;top:12px;inset-inline-end:16px}
.grid .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:18px;max-width:1500px;margin:0 auto}
.grid figure{margin:0;cursor:pointer}.grid img{width:100%;aspect-ratio:29.1/21;object-fit:contain;display:block;background:#3a3d43;box-shadow:0 2px 8px #0006}
.grid figcaption{font-size:12px;color:#a9adb5;text-align:center;margin-top:4px}
.grid figure.on img{outline:3px solid #d9a066}
.hint{position:absolute;bottom:8px;left:0;right:0;text-align:center;color:#8a8e96;font-size:12px;pointer-events:none}
@media (max-width:900px){nav{position:fixed;top:47px;bottom:0;z-index:4;width:min(320px,85vw);inset-inline-start:0}.hint{display:none}}
</style>
</head>
<body>
<header>
  <button id="tocBtn" title="">☰</button>
  <h1 id="title"></h1>
  <span class="where" id="where"></span>
  <button id="prev" dir="ltr">‹</button><button id="next" dir="ltr">›</button>
  <button id="modeBtn"></button><button id="gridBtn"></button><button id="fsBtn">⛶</button>
</header>
<div class="wrap">
  <nav id="toc"></nav>
  <main id="stage"><div class="spread" id="spread"></div><div class="turn l" id="turnL" dir="ltr">‹</div><div class="turn r" id="turnR" dir="ltr">›</div><div class="hint" id="hint"></div></main>
</div>
<div class="grid" id="grid" hidden><button class="close" id="gridClose">×</button><div class="g" id="g"></div></div>
<script>
function ezViewer(D) {
document.documentElement.lang = D.lang; document.documentElement.dir = D.rtl ? 'rtl' : 'ltr';
document.title = D.rtl && D.titleLocal ? D.titleLocal : D.title;
const U = D.ui, $ = (s) => document.getElementById(s);
// set an <img> source; a hosted site resolves page paths to URLs through window.ezSrc
const put = (im, u) => { if (!window.ezSrc) { im.src = u; return; } window.ezSrc(u).then((x) => { im.src = x; }, () => { if (im.onerror) im.onerror(); }); };
document.body.classList.toggle('rtl', D.rtl);
const narrow = () => matchMedia('(max-width: 900px), (orientation: portrait)').matches;
let single = narrow(), cur = 0;                       // cur = index into D.pages of the first page shown
const fmtDate = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString(D.lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
$('title').textContent = D.rtl && D.titleLocal ? D.titleLocal : D.title;
$('hint').textContent = U.hint; $('gridBtn').textContent = U.allPages; $('tocBtn').title = U.contents; $('fsBtn').title = U.full;
$('prev').title = U.prev; $('next').title = U.next;
if (D.rtl) { $('prev').textContent = '›'; $('next').textContent = '‹'; }

// Spreads like the printed book: covers alone, page 1 alone, then (2,3), (4,5)…
function spreads() {
  const out = []; const P = D.pages;
  if (single) return P.map((p, i) => [i]);
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (p.kind === 'front' || p.kind === 'back' || p.no === 1) { out.push([i]); continue; }
    const q = P[i + 1];
    if (p.no % 2 === 0 && q && q.no === p.no + 1 && q.kind !== 'back') { out.push([i, i + 1]); i++; } else out.push([i]);
  }
  return out;
}
let S = spreads();
const spreadOf = (i) => S.findIndex((s) => s.includes(i));
function label(p) {
  if (p.kind === 'front') return U.front; if (p.kind === 'back') return U.back;
  return U.page + ' ' + p.no;
}
function show(i, push = true) {
  cur = Math.max(0, Math.min(D.pages.length - 1, i)); const s = S[spreadOf(cur)]; cur = s[0];
  const el = $('spread'); el.className = 'spread ' + (s.length === 2 || (!single && D.pages[s[0]].kind !== 'front' && D.pages[s[0]].kind !== 'back') ? 'two' : 'one'); el.replaceChildren();
  const ps = s.map((k) => D.pages[k]);
  // in a two-page slot the even page sits on the left (LTR) / right (RTL, via row-reverse)
  let slots = ps;
  if (el.classList.contains('two') && ps.length === 1) slots = ps[0].no % 2 ? [null, ps[0]] : [ps[0], null];
  for (const p of slots) {
    const im = document.createElement('img');
    if (p) { im.onerror = pageFailed; im.onload = () => { const o = document.querySelector('.oops'); if (o) o.remove(); $('spread').style.visibility = ''; }; put(im, p.src); im.alt = label(p); } else { im.className = 'blank'; const o = D.pages[s[0]]; put(im, o.src); im.style.visibility = 'hidden'; }
    el.append(im);
  }
  const nums = ps.filter((p) => p.kind !== 'front' && p.kind !== 'back').map((p) => p.no);
  $('where').textContent = nums.length ? (nums.length > 1 ? U.pages + ' ' + nums.join('–') : U.page + ' ' + nums[0]) + ' ' + U.of + ' ' + Math.max(...D.pages.filter((p) => p.no < 999).map((p) => p.no)) : label(ps[0]);
  document.querySelectorAll('#toc a').forEach((a) => a.classList.toggle('on', +a.dataset.i <= cur && cur < +a.dataset.end));
  if (push) history.replaceState(null, '', '#p' + D.pages[cur].no);
  // inside the EZ Album app: tell it which pages are open (the chat uses this as "this page")
  if (parent !== window) parent.postMessage({ ezAlbum: { pages: nums, labels: ps.map(label), days: [...new Set(ps.map((p) => p.day).filter(Boolean))], first: D.pages[cur].no } }, '*');
  // preload neighbours
  for (const k of [...(S[spreadOf(cur) + 1] || []), ...(S[spreadOf(cur) - 1] || [])]) { const im = new Image(); put(im, D.pages[k].src); }
}
function pageFailed() {
  if (document.querySelector('.oops')) return;
  $('spread').style.visibility = 'hidden';
  const o = document.createElement('div'); o.className = 'oops';
  const b = document.createElement('b'); b.textContent = U.noImg;
  o.append(b, window.ezSrc ? U.noImgWeb : location.protocol === 'file:' ? U.noImgFile : U.noImgLive); $('stage').append(o);
}
const step = (d) => { const k = spreadOf(cur) + d; if (k >= 0 && k < S.length) show(S[k][0]); };
$('next').onclick = () => step(1); $('prev').onclick = () => step(-1);
// clicking the left/right edge turns the page in reading direction
$('turnL').onclick = () => step(D.rtl ? 1 : -1); $('turnR').onclick = () => step(D.rtl ? -1 : 1);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { $('grid').hidden = true; return; }
  const fwd = { ArrowRight: D.rtl ? -1 : 1, ArrowLeft: D.rtl ? 1 : -1, PageDown: 1, PageUp: -1, ' ': 1 }[e.key];
  if (fwd) { e.preventDefault(); step(fwd); }
  if (e.key === 'Home') show(0); if (e.key === 'End') show(D.pages.length - 1);
});
let tx = null; $('stage').addEventListener('touchstart', (e) => { tx = e.touches[0].clientX; }, { passive: true });
$('stage').addEventListener('touchend', (e) => { if (tx == null) return; const dx = e.changedTouches[0].clientX - tx; tx = null; if (Math.abs(dx) > 50) step((dx < 0) !== D.rtl ? 1 : -1); });

// contents sidebar
function toc() {
  const a = (i, title, sub, en, places) => { const el = document.createElement('a'); el.href = '#p' + D.pages[i].no; el.dataset.i = i; el.textContent = title;
    if (en) { const s = document.createElement('span'); s.className = 'en'; s.textContent = en; s.dir = 'ltr'; el.append(s); }
    if (sub) { const s = document.createElement('small'); s.textContent = sub; el.append(s); }
    if (places) { const s = document.createElement('small'); s.className = 'pl'; s.dir = 'auto'; s.textContent = places; el.append(s); }
    el.onclick = (e) => { e.preventDefault(); show(i); if (narrow()) $('toc').hidden = true; }; return el; };
  const nav = $('toc'); nav.replaceChildren(); const idx = (pred) => D.pages.findIndex(pred);
  const items = [];
  const f = idx((p) => p.kind === 'front'); if (f >= 0) items.push(a(f, U.front));
  const it = idx((p) => p.kind === 'intro'); if (it >= 0) items.push(a(it, U.intro, fmtDate(D.start) + (D.end && D.end !== D.start ? ' – ' + fmtDate(D.end) : '')));
  const c = idx((p) => p.kind === 'contents'); if (c >= 0) items.push(a(c, U.toc));
  for (const el of items) nav.append(el);
  nav.append(Object.assign(document.createElement('div'), { className: 'sep' }));
  for (const d of D.days) {
    const i = idx((p) => p.no === d.first);
    const main = D.rtl && d.titleLocal ? d.titleLocal : d.title || U.day + ' ' + d.n;
    nav.append(a(i, U.day + ' ' + d.n + ' · ' + main, fmtDate(d.date), D.rtl && d.titleLocal && d.title ? d.title : '', d.places.join('  ·  ')));
  }
  const b = idx((p) => p.kind === 'back'); if (b >= 0) { nav.append(Object.assign(document.createElement('div'), { className: 'sep' })); nav.append(a(b, U.back)); }
  // each entry is "on" until the next entry starts
  const as = [...nav.querySelectorAll('a')]; as.forEach((el, k) => { el.dataset.end = as[k + 1] ? as[k + 1].dataset.i : D.pages.length; });
}
$('tocBtn').onclick = () => { $('toc').hidden = !$('toc').hidden; setNav(); };
function setNav() { document.documentElement.style.setProperty('--nav', $('toc').hidden || narrow() ? '0px' : '300px'); }

// page grid
function grid() {
  const g = $('g'); g.replaceChildren();
  D.pages.forEach((p, i) => { const f = document.createElement('figure'); f.className = i === cur ? 'on' : ''; const im = document.createElement('img'); im.loading = 'lazy'; put(im, p.thumb || p.src);
    const cap = document.createElement('figcaption'); cap.textContent = label(p) + (p.day ? ' · ' + U.day + ' ' + p.day : '');
    f.append(im, cap); f.onclick = () => { $('grid').hidden = true; show(i); }; g.append(f); });
}
$('gridBtn').onclick = () => { grid(); $('grid').hidden = false; }; $('gridClose').onclick = () => { $('grid').hidden = true; };
function setMode() { $('modeBtn').textContent = single ? U.spread : U.single; S = spreads(); show(cur, false); }
$('modeBtn').onclick = () => { single = !single; setMode(); };
$('fsBtn').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
addEventListener('resize', setNav);

// inside the EZ Album app: it can send {ezGo: pageNo}; with ?embed=1 the app shows its own title and contents
addEventListener('message', (e) => { const g = e.data && e.data.ezGo; if (g != null) { const i = D.pages.findIndex((p) => p.no === +g); if (i >= 0) show(i); } });
if (parent !== window && new URLSearchParams(location.search).get('embed')) { $('toc').hidden = true; document.querySelector('header h1').style.display = 'none'; }
if (narrow()) $('toc').hidden = true;
toc(); setNav(); setMode();
const h = /^#p(\\d+)$/.exec(location.hash); show(h ? Math.max(0, D.pages.findIndex((p) => p.no === +h[1])) : 0);
}
window.ezUI = ${JSON.stringify(UI)};
const EZ_DATA = ${json};
if (EZ_DATA) ezViewer(EZ_DATA); else window.ezStart = ezViewer;
</script>${opts.boot || ''}
</body>
</html>
`;
}

module.exports = { viewerHtml, albumData, bookPages, UI };
