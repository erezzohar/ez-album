window.addEventListener('unhandledrejection', (e) => showError(e.reason && (e.reason.message || e.reason)));
window.addEventListener('error', (e) => showError(e.message || e));
function showError(msg) { const p = document.getElementById('jobs'); if (!p) return; p.hidden = false; document.getElementById('jobTitle').textContent = 'Something went wrong'; document.getElementById('jobLog').textContent += String(msg) + '\n'; }
'use strict';
// EZ Album UI (vanilla JS). Talks to server.js. Routes: #/album #/build #/photos #/design #/trip #/share; "Ask Claude" chat on the right.

// ---------- helpers ----------
const $ = (s) => document.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v); }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
};
const ICONS = {
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5',
  wand: 'M15 4V2M15 10V8M11 6h2M17 6h2M3 21l12-12M13.5 7.5l3 3',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5a1.5 1.5 0 1 0 0-.01',
  palette: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.6 0-1-.8-1.4-.8-2.3 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  share: 'M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18',
  refresh: 'M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5', external: 'M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
};
const icon = (name) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[name] || ''); s.append(p); return s; };
const paintIcons = (root = document) => root.querySelectorAll('[data-icon]').forEach((el) => { if (!el.firstChild || el.firstChild.nodeName !== 'svg') el.prepend(icon(el.dataset.icon)); });
// Served by the local helper itself: relative URLs. Served by the EZ Album website: EZ_HELPER is the helper's address
// and every call carries the pairing token (header, or ?ezt= where a header can't be set: EventSource).
const HELPER = window.EZ_HELPER || '';
const TOKEN = () => (HELPER ? localStorage.getItem('ezHelperToken') || '' : '');
const at = (url) => HELPER + url;
const atT = (url) => (HELPER ? HELPER + url + (url.includes('?') ? '&' : '?') + 'ezt=' + TOKEN() : url);
const api = async (url, body) => { const hd = HELPER ? { 'x-ez-token': TOKEN() } : {}; const r = await fetch(at(url), body ? { method: 'POST', headers: { 'Content-Type': 'application/json', ...hd }, body: JSON.stringify(body) } : { headers: hd }); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText); return j; };
const img = (p, w = 360) => HELPER + `/img?base=${encodeURIComponent(base)}&p=${encodeURIComponent(p)}&w=${w}&v=${S && S._v}`;
const full = (p) => HELPER + `/img?base=${encodeURIComponent(base)}&p=${encodeURIComponent(p)}&w=2400&v=${S && S._v}`;
const thumb = (p, w) => h('img', { src: img(p, w), loading: 'lazy', title: p, onclick: () => zoom(p) });
function zoom(p) { const lb = $('#lightbox'); lb.querySelector('img').src = full(p); lb.hidden = false; }
$('#lightbox').onclick = () => { $('#lightbox').hidden = true; };
const empty = (t) => h('div', { class: 'empty' }, t);
const fmtDate = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => (d ? new Date(d + 'T12:00:00').toLocaleDateString(undefined, o) : '');
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;

let S = null; let CHECK = null; let base = new URLSearchParams(location.search).get('base') || localStorage.getItem('ezalbum.base') || '';
const stepStatus = {}; let photoTab = localStorage.getItem('ezalbum.photoTab') || 'days'; let designTab = localStorage.getItem('ezalbum.designTab') || 'style';

// ---------- appearance ----------
function setUi(mode) { document.documentElement.dataset.theme = mode; localStorage.setItem('ezalbum.ui', mode); document.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.ui === mode)); }
document.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => setUi(b.dataset.ui); });
setUi(document.documentElement.dataset.theme);

// ---------- routes ----------
const ROUTES = ['album', 'build', 'photos', 'design', 'trip', 'share'];
const route = () => { const r = (location.hash.match(/^#\/(\w+)/) || [])[1]; return ROUTES.includes(r) ? r : 'album'; };
function showRoute() {
  const r = route();
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.route === r));
  $('#welcome').hidden = !!S;
  document.querySelectorAll('main > section').forEach((s) => { s.hidden = !S || s.dataset.view !== r; });
  if (S && r === 'album') ensureViewer();
  updateCtx();
}
addEventListener('hashchange', showRoute);

// ---------- load a trip ----------
async function load() {
  if (!base) { S = null; showRoute(); return; }
  try { S = await api(`/api/state?base=${encodeURIComponent(base)}`); S._v = Date.now(); }
  catch (e) { S = null; showRoute(); $('#folderName').textContent = 'Folder not found'; return; }
  localStorage.setItem('ezalbum.base', base); $('#base').value = base;
  const nm = base.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
  const t = S.album.trip;
  document.title = `EZ Album · ${t.title || nm}`;
  $('#folderName').textContent = nm; $('#folderBtn').title = base;
  $('#tripName').textContent = t.title ? `${t.title}${S.dates.start ? ' · ' + fmtDate(S.dates.start, { month: 'short', year: 'numeric' }) : ''}` : nm;
  // trip form
  $('#startHint').textContent = S.dates.fromPhotos.start && S.dates.start ? `From photos: ${fmtDate(S.dates.start)}` : '';
  $('#endHint').textContent = S.dates.fromPhotos.end && S.dates.end ? `From photos: ${fmtDate(S.dates.end)}` : '';
  for (const k of ['title', 'titleLocal', 'start', 'end', 'travellers', 'km', 'language', 'intro']) $(`#t-${k}`).value = t[k] ?? '';
  $('#totalPages').value = S.album.totalPages || ''; $('#openerTitle').value = S.album.openerTitle;
  $('#pagesNow').textContent = S.days.length ? `The book is ${S.bookPages} pages now${S.album.totalPages ? ` (max ${S.album.totalPages})` : ''}` : '';
  const pf = t.planFile || (t.travelezUrl ? 'from link' : '');
  $('#planName').textContent = pf ? `Loaded: ${pf}` : 'No plan loaded'; $('#planName').className = 'hint' + (pf ? ' ok' : '');
  renderSteps(); renderPhotos(); renderDesign(); renderAskDays(); renderKpis();
  showRoute(); runCheck(); loadChatList(); renderChat();
}

// ---------- album (KPIs + viewer) ----------
function renderKpis() {
  const sel = S.days.reduce((a, d) => a + d.selected.length, 0), orig = S.days.reduce((a, d) => a + d.originals, 0);
  const pages = S.book.filter((p) => /\/p\d{3}_/.test(p) && !/p000|p999/.test(p)).length;
  const probs = CHECK ? CHECK.errors : null;
  const k = (n, l, s, cls = '') => h('div', { class: 'kpi' }, h('div', { class: 'n' }, n), h('div', { class: 'l' }, l), h('div', { class: 's ' + cls }, s));
  const range = S.dates.start ? `${fmtDate(S.dates.start, { day: 'numeric', month: 'short' })} – ${fmtDate(S.dates.end)}` : 'not split into days yet';
  $('#kpis').replaceChildren(
    k(S.days.length, 'Days', range, 'warm'),
    k(sel.toLocaleString(), 'Photos in the book', orig ? `chosen from ${orig.toLocaleString()}` : 'no photos yet'),
    k(pages, 'Pages', S.album.totalPages ? `maximum ${S.album.totalPages}` : `${S.bookPages} planned · plus covers`),
    k(probs == null ? '…' : probs, probs ? 'Problems' : 'Album check', probs == null ? 'checking' : probs ? 'see Build → Album check' : 'everything is in place', probs ? 'warm' : 'good'),
    h('div', { class: 'bar' },
      h('span', {}, `${S.themes.find((x) => x.id === S.album.theme)?.name || ''} style · ${S.album.trip.language === 'he' ? 'Hebrew' : 'English'}`),
      h('span', { class: 'grow' }),
      probs ? h('button', { type: 'button', class: 'chipbtn', onclick: () => { location.hash = '#/build'; } }, 'Fix problems') : null,
      h('button', { type: 'button', class: 'chipbtn', onclick: () => { location.hash = '#/design'; } }, 'Change style'),
      h('button', { type: 'button', class: 'chipbtn solid', onclick: () => openChat() }, icon('chat'), 'Ask Claude to change something')));
  const n = CHECK ? CHECK.errors : 0; $('#navProblems').hidden = !n; $('#navProblems').textContent = n;
}
let viewerFor = null; let viewerPos = null; let viewerStale = false;   // stale: the book was re-rendered since the viewer loaded   // viewerPos: what the viewer shows now (sent by the viewer)
function ensureViewer(force) {
  const has = S.book.some((p) => /\/p\d{3}_/.test(p));
  $('#viewer').hidden = !has; $('#viewerEmpty').hidden = has;
  if (!has) return;
  const key = base + S._v;
  if (!force && viewerFor === base && !viewerStale) return;
  viewerFor = base; viewerStale = false;
  const at = viewerPos ? `#p${viewerPos.first}` : '';
  $('#viewer').src = HELPER + `/album?base=${encodeURIComponent(base)}&embed=1&t=${Date.now()}${at}`;
  void key;
}
addEventListener('message', (e) => {
  if (e.source !== $('#viewer').contentWindow || !e.data || !e.data.ezAlbum) return;
  viewerPos = e.data.ezAlbum;
  $('#viewerWhere').textContent = whereText();
  updateCtx();
});
function whereText() {
  if (!viewerPos) return '';
  const p = viewerPos.pages; const d = viewerPos.days;
  const what = p.length ? (p.length > 1 ? `pages ${p.join('–')}` : `page ${p[0]}`) : viewerPos.labels.join(', ').toLowerCase();
  return what + (d.length ? ` (${d.map((x) => 'Day ' + x).join(', ')})` : '');
}
$('#viewerReload').onclick = () => ensureViewer(true);
$('#viewerOpen').onclick = () => window.open(HELPER + `/album?base=${encodeURIComponent(base)}${viewerPos ? '#p' + viewerPos.first : ''}`, '_blank');

// ---------- build: steps ----------
const STEPS = [
  { id: 'split', title: 'Split into day folders', desc: 'Sorts the photos into DayNN_date folders by camera date; photos without a camera date go to Undated/. Copy keeps the originals in place (videos are left alone); move also tidies videos into Video/.', opts: () => h('select', { id: 'splitMode' }, h('option', { value: 'copy' }, 'copy'), h('option', { value: 'move' }, 'move')) },
  { id: 'select', title: 'Select the best photos', desc: 'Claude groups each day into scenes and copies the best shot of each scene into DayNN/selected (sharp, well exposed, eyes open, no strangers).', perDay: true },
  { id: 'highlights', title: 'Highlights', desc: 'The top 1–3 photos of each day as one image per day. They open each day in the book.' },
  { id: 'contents', title: 'Introduction & contents', desc: 'Trip title, intro text, route map with day markers, and the contents in 3 styles to choose from (Design → Contents).' },
  { id: 'pages', title: 'Day pages', desc: 'Each day: an opening page (highlight + title + description), then photo pages from the selected photos.', perDay: true },
  { id: 'covers', title: 'Covers', desc: '3 front and 3 back cover suggestions to choose from (Design → Covers).' },
];
function renderSteps() {
  const dayCount = S.days.length;
  $('#steps').replaceChildren(...STEPS.map((st, i) => {
    const status = stepStatus[st.id];
    const probs = CHECK ? CHECK.issues.filter((x) => x.area === st.id && x.level === 'error').length : 0;
    const daySel = st.perDay && dayCount ? h('select', { id: `day-${st.id}` }, h('option', { value: '' }, 'all days'), ...S.days.map((d) => h('option', { value: d.n }, `Day ${d.n}`))) : null;
    return h('li', {}, h('b', {}, st.title), h('small', {}, st.desc),
      h('div', { class: 'act' }, status ? h('span', { class: `badge ${status}` }, status) : null,
        probs ? h('span', { class: 'badge failed', title: 'See Album check below' }, plural(probs, 'problem')) : (CHECK && dayCount && i > 0 && st.id !== 'split' ? h('span', { class: 'badge done' }, 'ok') : null),
        st.opts ? st.opts() : null, daySel,
        h('button', { type: 'button', class: 'btn primary', disabled: status === 'running' || (i > 0 && !dayCount), onclick: () => runStep(st) }, 'Run')));
  }));
}
async function runStep(st) {
  const body = { base, step: st.id };
  if (st.id === 'split') body.mode = $('#splitMode').value;
  const ds = $(`#day-${st.id}`); if (ds && ds.value) body.day = +ds.value;
  if (st.id === 'split' && body.mode === 'move' && !confirm('Move the photos into day folders? (an undo manifest is kept)')) return;
  const r = await api('/api/run', body); stepStatus[st.id] = 'running'; renderSteps();
  watchJob(r.job, st.title, (s) => { stepStatus[st.id] = s; load(); });
}

// ---------- job log (bottom left) ----------
let jobId = null;
function watchJob(id, title, onEnd) {
  jobId = id; $('#jobView').hidden = true; $('#jobs').hidden = false; $('#jobTitle').textContent = title; $('#jobStatus').className = 'badge running'; $('#jobStatus').textContent = 'running'; $('#jobLog').textContent = ''; $('#jobStop').hidden = false;
  const es = new EventSource(atT(`/api/jobs/${id}/stream`));
  es.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.line) { const pre = $('#jobLog'); pre.textContent += d.line + '\n'; pre.scrollTop = pre.scrollHeight; }
    if (d.status) { es.close(); $('#jobStop').hidden = true; $('#jobStatus').className = `badge ${d.status}`; $('#jobStatus').textContent = d.status; (onEnd ? onEnd(d.status) : load()); afterJob(); }
  };
}
$('#jobClose').onclick = () => { $('#jobs').hidden = true; };
$('#jobView').onclick = () => { $('#jobView').hidden = true; location.hash = '#/album'; };
$('#jobStop').onclick = () => { if (jobId) api(`/api/jobs/${jobId}/stop`, {}); };
function afterJob() { viewerStale = true; $('#jobView').hidden = route() === 'album' || !S || !S.book.length; runCheck().then((c) => { if (c && c.errors && $('#jobStatus').textContent === 'done') { $('#jobStatus').textContent += ` · ${plural(c.errors, 'problem')} in the album`; $('#jobStatus').className = 'badge warn'; } }); if (route() === 'album') ensureViewer(true); }

// ---------- album check ----------
const AREA = { split: 'Split', select: 'Selection', highlights: 'Highlights', contents: 'Introduction & contents', pages: 'Day pages', covers: 'Covers', share: 'Share folder' };
async function runCheck() {
  if (!base || !S) return;
  try { CHECK = await api(`/api/check?base=${encodeURIComponent(base)}`); } catch (e) { $('#checkSum').textContent = e.message; return; }
  renderCheck(); renderSteps(); renderKpis();
  return CHECK;
}
function renderCheck() {
  const c = CHECK; const notes = $('#showNotes').checked;
  $('#checkSum').replaceChildren(c.errors ? h('b', { class: 'e' }, plural(c.errors, 'problem')) : h('b', { class: 'ok' }, 'No problems'),
    ...[c.warnings ? h('span', {}, ' · ', h('b', { class: 'w' }, plural(c.warnings, 'warning'))) : null, c.infos ? ` · ${plural(c.infos, 'note')}` : null].filter(Boolean));
  const list = c.issues.filter((i) => notes || i.level !== 'info');
  if (!list.length) return $('#issues').replaceChildren(h('li', { class: 'allgood' }, c.infos ? '✓ Everything is in place (tick “show notes” for remarks).' : '✓ Everything is in place.'));
  $('#issues').replaceChildren(...list.map((i) => {
    const inp = i.fix ? h('input', { dir: 'auto', placeholder: 'What exactly to fix (optional)', title: 'Optional: tell Claude what you want. Empty = the standard fix.' }) : null;
    const btn = i.fix ? h('button', { type: 'button', class: 'btn' + (i.level === 'error' ? ' primary' : ''), title: i.fix.cli ? 'Re-renders without Claude unless you type a request' : 'Runs Claude for this step', onclick: () => fix(i.fix, inp.value, btn) }, i.fix.label) : null;
    if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
    return h('li', { class: i.level + (i.fix ? '' : ' noinput') }, h('span', { class: 'lv' }, i.level === 'info' ? 'i' : '!'),
      h('span', { class: 'msg', dir: 'auto' }, i.message, h('small', {}, AREA[i.area] || i.area)), inp, btn);
  }));
}
async function fix(f, note, btn) {
  if (btn) btn.disabled = true;
  try { const r = await api('/api/fix', { base, fix: f, note }); watchJob(r.job, `${f.label}${f.day ? ' — Day ' + f.day : ''}${note ? ': ' + note : ''}`); }
  catch (e) { alert(e.message); if (btn) btn.disabled = false; }
}
$('#checkBtn').onclick = runCheck; $('#showNotes').onchange = () => CHECK && renderCheck();
function renderAskDays() {
  const sel = $('#askDay'); const v = sel.value;
  sel.replaceChildren(h('option', { value: '' }, 'whole album / all days'), ...S.days.map((d) => h('option', { value: d.n }, `Day ${d.n}${d.title ? ' · ' + d.title : ''}`))); sel.value = v;
}
$('#askFixBtn').onclick = () => {
  const note = $('#askNote').value.trim(); if (!note) { $('#askNote').focus(); return; }
  const step = $('#askStep').value; const day = $('#askDay').value ? +$('#askDay').value : undefined;
  if ((step === 'select' || step === 'pages') && !day && !confirm('No day chosen: this runs for every day. Continue?')) return;
  fix({ step, day, label: $('#askStep').selectedOptions[0].textContent }, note).then(() => { $('#askNote').value = ''; });
};

// ---------- photos ----------
const rtl = () => S.album.trip.language === 'he';
function subtabs(el, tabs, cur, set) { el.replaceChildren(...tabs.map(([id, label]) => h('button', { type: 'button', class: cur === id ? 'on' : '', onclick: () => set(id) }, label))); }
function renderPhotos() {
  subtabs($('#photoTabs'), [['days', 'Days'], ['selected', 'Selected'], ['highlights', 'Highlights']], photoTab, (t) => { photoTab = t; localStorage.setItem('ezalbum.photoTab', t); renderPhotos(); });
  const v = {
    days: () => S.days.length ? h('table', { class: 'days' }, h('tr', {}, ...['Day', 'Date', 'Title', 'Places', 'Photos', 'Selected', 'Pages'].map((x) => h('th', {}, x))),
      ...S.days.map((d) => h('tr', {}, ...[d.n, fmtDate(d.date), d.title || '—', (d.places || []).join(' · '), d.originals, d.selected.length, d.pageRange ? `${d.pageRange[0]}–${d.pageRange[1]}` : ''].map((x) => h('td', { dir: 'auto' }, x))))) : empty('No day folders yet. Run step 1 in Build.'),
    selected: () => h('div', {}, ...S.days.map((d) => h('div', { class: 'day' }, h('h3', {}, `Day ${d.n}`, h('small', {}, `${fmtDate(d.date)} · ${d.selected.length} of ${d.originals}`)), d.selected.length ? h('div', { class: 'thumbs' }, ...d.selected.map((p) => thumb(p, 240))) : empty('Not selected yet.')))),
    highlights: () => { const hs = S.days.filter((d) => d.highlight); return hs.length ? h('div', { class: 'thumbs big' }, ...hs.map((d) => thumb(d.highlight, 480))) : empty('No highlights yet. Run step 3 in Build.'); },
  };
  $('#photoView').replaceChildren(v[photoTab]());
}

// ---------- design ----------
function renderDesign() {
  subtabs($('#designTabs'), [['style', 'Style'], ['contents', 'Contents'], ['covers', 'Covers']], designTab, (t) => { designTab = t; localStorage.setItem('ezalbum.designTab', t); renderDesign(); });
  const card = (...k) => h('div', { class: 'card' }, ...k);
  const v = {
    style: () => card(h('div', { class: 'card-head' }, h('h2', {}, 'Album style'), h('span', { class: 'hint' }, 'The whole book re-renders. For other colours or backgrounds, ask Claude.')),
      h('div', { class: 'themes' }, ...S.themes.map((th) => h('button', { type: 'button', class: 'theme' + (S.album.theme === th.id ? ' on' : ''), onclick: () => setTheme(th.id) },
        h('div', { class: 'swatch', style: `background:${th.bg};color:${th.text};border:1px solid #0001` }, h('span', { style: `border-bottom:4px solid ${th.accent}` }, th.name)), h('small', {}, th.description))))),
    contents: () => h('div', { class: 'choices' }, ...S.contentsVariants.map((cv) => h('div', { class: 'choice' + (S.album.contentsVariant === cv.id ? ' on' : '') },
      h('header', {}, h('b', {}, `${cv.id} · ${cv.name}`), S.album.contentsVariant === cv.id ? h('span', { class: 'badge done' }, 'in the book') : h('button', { type: 'button', class: 'btn', onclick: () => choose('contents', cv.id) }, 'Use this')),
      cv.pages.length ? h('div', { class: 'thumbs' }, ...(rtl() ? cv.pages.slice().reverse() : cv.pages).map((p) => thumb(p, 420))) : empty('Not rendered yet. Run step 4 in Build.')))),
    covers: () => {
      const files = S.coverFiles; if (!files.length) return card(empty('No covers yet. Run step 6 in Build.'));
      return h('div', { class: 'choices' }, ...['Front', 'Back'].map((side) => card(h('div', { class: 'card-head' }, h('h2', {}, `${side} cover`)), h('div', { class: 'covers' }, ...files.filter((f) => f.includes(`/${side}_`)).map((f) => {
        const id = f.split('_').pop().replace('.jpg', ''); const on = S.covers[side === 'Front' ? 'chosenFront' : 'chosenBack'] === id;
        return h('div', { class: 'choice' + (on ? ' on' : '') }, h('header', {}, h('b', {}, `${side} ${id}`), on ? h('span', { class: 'badge done' }, 'chosen') : h('button', { type: 'button', class: 'btn', onclick: () => choose(side.toLowerCase(), id) }, 'Choose')), h('div', { class: 'thumbs' }, thumb(f, 700)));
      })))));
    },
  };
  $('#designView').replaceChildren(v[designTab]());
}
async function setTheme(id) {
  if (S.album.theme === id) return;
  const r = await api('/api/settings', { base, theme: id }); S.album.theme = id; renderDesign();
  if (r.rerenderJob) watchJob(r.rerenderJob, 'Re-rendering the book in the new style');
}
async function choose(kind, id) { const r = await api('/api/choose', { base, kind, id }); watchJob(r.job, `Using ${kind} ${id}`); }

// ---------- trip ----------
$('#saveTrip').onclick = async () => {
  const trip = {}; for (const k of ['title', 'titleLocal', 'start', 'end', 'intro', 'language']) trip[k] = $(`#t-${k}`).value;
  for (const k of ['travellers', 'km']) trip[k] = $(`#t-${k}`).value ? +$(`#t-${k}`).value : null;
  const r = await api('/api/settings', { base, trip, totalPages: $('#totalPages').value ? +$('#totalPages').value : null, openerTitle: $('#openerTitle').value });
  if (r.rerenderJob) watchJob(r.rerenderJob, 'Re-rendering the book'); else load();
};
$('#planBtn').onclick = () => { $('#planFile').value = ''; $('#planFile').click(); };
$('#planFile').onchange = async () => {
  const f = $('#planFile').files[0]; if (!f) return;
  try {
    const r = await api('/api/plan-file', { base, name: f.name, text: await f.text() });
    if (!r.photoDays) alert(`Loaded "${r.title || f.name}": ${r.planDays} days, ${r.stops} places (${r.start} – ${r.end}).\n\nThe photos are not split into days yet. The plan is attached to the day folders automatically when you run step 1.`);
    else alert(`Loaded "${r.title || f.name}": ${r.matchedDays} of ${r.planDays} plan days matched your ${r.photoDays} photo days (${r.stops} places).${r.unmatchedPlanDays && r.unmatchedPlanDays.length ? `\n\nPlan days without photos: ${r.unmatchedPlanDays.join(', ')}` : ''}`);
    load();
  } catch (e) { alert(e.message); }
};

// ---------- share ----------
$('#exportBtn').onclick = async () => {
  const r = await api('/api/export', { base, zip: $('#expZip').checked, print: $('#expPrint').checked });
  $('#exportInfo').textContent = 'Creating the share folder…';
  watchJob(r.job, 'Create share folder', async (st) => {
    if (st !== 'done') { $('#exportInfo').textContent = 'Failed. See the log.'; return; }
    const j = await api(`/api/jobs/${r.job}`); const res = (j.log || []).join('\n');
    const folder = (/Folder: (.+?)  \(/.exec(res) || [])[1]; const zip = (/Zip: (.+?)  \(/.exec(res) || [])[1]; const size = (/Folder: .+?\((.+?)\)/.exec(res) || [])[1];
    const name = (p) => p.split(/[\\/]/).pop();
    $('#exportInfo').replaceChildren('✓ ', h('b', {}, name(folder)), ` (${size})`, zip ? ` and ${name(zip)}` : '', '. Open index.html in any browser.',
      h('button', { type: 'button', class: 'btn', onclick: () => api('/api/reveal', { base, path: name(folder) }) }, icon('folder'), 'Open folder'));
  });
};

const SITE = 'https://travelez-album.web.app';
$('#publishBtn').onclick = async () => {
  const info = $('#publishInfo'); const name = (p) => p.split(/[\\/]/).pop();
  const ready = async () => {
    const r = await api('/api/publish-prep', { base });
    if (r.job) {
      info.textContent = 'Updating the share folder first…';
      watchJob(r.job, 'Update share folder', (st) => { if (st === 'done') ready(); else info.textContent = 'Failed. See the log.'; });
      return;
    }
    api('/api/reveal', { base, path: name(r.folder) });
    window.open(SITE + '/publish', '_blank', 'noopener');
    info.replaceChildren('✓ The publish page is open in a new tab. Sign in, click ', h('b', {}, 'Choose folder'), ' and pick ', h('b', {}, name(r.folder)),
      ` (${r.pages} pages, ${r.mb} MB), shown in the window that just opened. `,
      h('button', { type: 'button', class: 'btn', onclick: () => window.open(SITE + '/publish', '_blank', 'noopener') }, 'Open publish page again'));
  };
  try { await ready(); } catch (e) { info.textContent = e.message; }
};

// ---------- chat ("Ask Claude") ----------
let ctxText = ''; let chatId = localStorage.getItem('ezalbum.chat') || null; let chatData = null; let chatJob = null; let ctxOn = true;
const SUGGEST = [
  'Make the first photo on this page bigger',
  'Remove the second photo from this page',
  'Change the background of this page to white',
  'Switch the whole album to the Modern style',
  'Rewrite this day\'s description, shorter and warmer',
  'Which pages have photos that are cropped badly?',
];
function openChat(text) {
  $('#chat').hidden = false; $('#askBtn').classList.add('on'); localStorage.setItem('ezalbum.chatOpen', '1');
  if (text) { $('#chatInput').value = text; } $('#chatInput').focus(); renderChat();
}
function closeChat() { $('#chat').hidden = true; $('#askBtn').classList.remove('on'); localStorage.removeItem('ezalbum.chatOpen'); }
$('#askBtn').onclick = () => ($('#chat').hidden ? openChat() : closeChat());
$('#chatClose').onclick = closeChat;
$('#chatNew').onclick = () => { if (chatJob) return; chatId = null; chatData = null; localStorage.removeItem('ezalbum.chat'); renderChat(); $('#chatInput').focus(); };
$('#chatHist').onclick = () => { const l = $('#chatHistList'); l.hidden = !l.hidden; if (!l.hidden) loadChatList(); };
$('#chatsBtn').onclick = () => { openChat(); $('#chatHistList').hidden = false; loadChatList(); };
async function loadChatList() {
  if (!base || !S) return;
  const r = await api(`/api/chats?base=${encodeURIComponent(base)}`);
  if (r.busy && !chatJob) followChat(r.busy);
  $('#chatHistList').replaceChildren(...(r.chats.length ? r.chats.map((c) => h('div', { class: 'it', onclick: () => { $('#chatHistList').hidden = true; openChatId(c.id); } },
    h('span', { dir: 'auto' }, c.title), h('small', {}, new Date(c.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })),
    h('button', { type: 'button', class: 'icon', title: 'Delete', onclick: async (e) => { e.stopPropagation(); if (!confirm('Delete this chat?')) return; await api('/api/chat/delete', { base, id: c.id }); if (c.id === chatId) { chatId = null; chatData = null; renderChat(); } loadChatList(); } }, icon('trash'))))
    : [h('div', { class: 'none' }, 'No chats yet for this trip.')]));
  if (chatId && !chatData) openChatId(chatId, true);
}
async function openChatId(id, quiet) {
  try { chatData = await api(`/api/chat?base=${encodeURIComponent(base)}&id=${id}`); chatId = id; localStorage.setItem('ezalbum.chat', id); }
  catch (e) { chatId = null; chatData = null; localStorage.removeItem('ezalbum.chat'); if (!quiet) alert(e.message); }
  renderChat();
}
function updateCtx() {
  const r = route(); let txt = '';
  if (S && r === 'album' && viewerPos) txt = `album viewer, ${whereText()}`;
  else if (S) txt = { build: 'the Build screen', photos: `the Photos screen (${photoTab})`, design: `the Design screen (${designTab})`, trip: 'the Trip details screen', share: 'the Share screen', album: 'the album viewer' }[r];
  ctxText = txt;
  const chip = $('#ctxChip');
  chip.hidden = !txt;
  chip.replaceChildren(ctxOn ? `Looking at: ${txt}` : 'Not sending what you are looking at', h('button', { type: 'button', title: ctxOn ? 'Don\'t send this' : 'Send what I am looking at', onclick: () => { ctxOn = !ctxOn; updateCtx(); } }, ctxOn ? '×' : '+'));
}

// tiny, safe markdown: escapes everything, then bold / code / lists / tables / headings
function md(src) {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  const out = []; const lines = String(src || '').split(/\r?\n/); let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out.push(`<pre>${esc(buf.join('\n'))}</pre>`); continue; }
    if (/^\s*\|/.test(l)) { const rows = []; while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      out.push('<table>' + rows.filter((r) => !/^\s*\|[\s:-|]+\|\s*$/.test(r)).map((r, k) => '<tr>' + r.trim().replace(/^\||\|$/g, '').split('|').map((c) => `<${k ? 'td' : 'th'} dir="auto">${inline(c.trim())}</${k ? 'td' : 'th'}>`).join('') + '</tr>').join('') + '</table>'); continue; }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) { const ol = /^\s*\d+\./.test(l); const items = []; while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''));
      out.push(`<${ol ? 'ol' : 'ul'}>${items.map((x) => `<li dir="auto">${inline(x)}</li>`).join('')}</${ol ? 'ol' : 'ul'}>`); continue; }
    if (/^#{1,4}\s/.test(l)) { out.push(`<p dir="auto"><b>${inline(l.replace(/^#+\s/, ''))}</b></p>`); i++; continue; }
    if (!l.trim()) { i++; continue; }
    const para = []; while (i < lines.length && lines[i].trim() && !/^(```|\s*\||\s*([-*]|\d+\.)\s+|#{1,4}\s)/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p dir="auto">${para.map(inline).join('<br>')}</p>`);
  }
  return out.join('');
}
function stepsView(m, open) {
  const n = m.steps.length; if (!n) return null;
  const tools = m.steps.filter((s) => s.kind === 'tool').length;
  return h('details', open ? { open: '' } : {}, h('summary', {}, `${m.status === 'running' ? 'Working' : 'Worked'} · ${plural(tools, 'step')}${m.cost ? ` · $${m.cost.toFixed(2)}` : ''}`),
    h('ul', {}, ...m.steps.map((s) => h('li', { class: s.kind, dir: 'auto' }, s.text))));
}
function renderChat() {
  const body = $('#chatBody'); const msgs = chatData ? chatData.messages : [];
  $('#chatTitle').textContent = chatData ? chatData.title : 'New chat';
  const running = !!chatJob;
  $('#chatSend').textContent = running ? 'Stop' : 'Send';
  $('#chatNew').disabled = running;
  if (!msgs.length) {
    body.replaceChildren(h('div', { class: 'chat-intro' },
      h('p', {}, S ? 'Ask Claude to change the album the way you would ask a designer: add, remove or swap photos, make one bigger, change a background, the style, a title or a text. It edits the album and re-renders the pages, then the viewer refreshes.' : 'Choose a trip folder first.'),
      S ? h('p', { class: 'hint' }, 'Claude sees which pages you are looking at in the Album viewer, so "this page" works. Each answer runs Claude Code on this computer and costs a little (shown under the answer).') : null,
      S ? h('div', { class: 'chips' }, ...SUGGEST.map((s) => h('button', { type: 'button', onclick: () => sendChat(s) }, s))) : null));
    return;
  }
  body.replaceChildren(...msgs.map((m) => {
    if (m.role === 'user') return h('div', { class: 'msg-u', dir: 'auto' }, m.text, m.context ? h('small', {}, `looking at ${m.context}`) : null);
    const el = h('div', { class: 'msg-a' + (m.status === 'error' ? ' error' : '') });
    const st = stepsView(m, m.status === 'running'); if (st) el.append(st);
    if (m.status === 'running') el.append(h('div', { class: 'working' }, h('span', { class: 'dots' }, h('i'), h('i'), h('i')), m.steps.length ? (m.steps[m.steps.length - 1].text.slice(0, 90)) : 'Claude is reading the album…'));
    else { const t = h('div', { class: 'text' }); t.innerHTML = md(m.text); el.append(t); if (m.status === 'stopped') el.append(h('div', { class: 'meta' }, 'Stopped')); }
    return el;
  }));
  body.scrollTop = body.scrollHeight;
}
async function sendChat(text) {
  text = (text ?? $('#chatInput').value).trim(); if (!text || chatJob || !S) return;
  const context = ctxOn ? ctxText : '';
  let r; try { r = await api('/api/chat', { base, chatId, text, context }); } catch (e) { alert(e.message); return; }
  $('#chatInput').value = '';
  chatId = r.chatId; localStorage.setItem('ezalbum.chat', chatId);
  if (!chatData || chatData.id !== chatId) chatData = { id: chatId, title: text.slice(0, 70), messages: [] };
  chatData.messages.push({ role: 'user', text, context }, { role: 'assistant', text: '', steps: [], status: 'running' });
  followChat(r.job);
}
function followChat(job) {
  chatJob = job; renderChat();
  const es = new EventSource(atT(`/api/jobs/${job}/stream`));
  es.onmessage = (m) => {
    const d = JSON.parse(m.data);
    const cur = chatData && chatData.messages[chatData.messages.length - 1];
    if (d.chat && d.chat.type === 'step' && cur && cur.status === 'running') { cur.steps.push(d.chat.step); renderChat(); }
    if (d.chat && d.chat.type === 'done') {
      es.close(); chatJob = null;
      viewerStale = true; openChatId(d.chat.chatId, true).then(() => { load().then(() => { if (route() === 'album') ensureViewer(true); }); });
    }
    if (d.status && chatJob) { es.close(); chatJob = null; renderChat(); }
  };
}
$('#chatSend').onclick = () => (chatJob ? api(`/api/jobs/${chatJob}/stop`, {}) : sendChat());
$('#chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } });

// ---------- folder picker (served by the local server: a web page cannot read a full local path itself) ----------
let pickPath = null;
async function pickGo(p) {
  let r;
  try { r = await api(`/api/browse${p ? `?path=${encodeURIComponent(p)}` : ''}`); } catch (e) { $('#pickInfo').textContent = e.message; return; }
  pickPath = r.path;
  const pl = r.places.filter((x) => !x.drive && !x.recent), dr = r.places.filter((x) => x.drive), rc = r.places.filter((x) => x.recent);
  const pbtn = (x) => h('button', { type: 'button', title: x.path, class: r.path && x.path.toLowerCase() === r.path.toLowerCase() ? 'on' : '', onclick: () => pickGo(x.path) }, x.label);
  $('#pickPlaces').replaceChildren(...[...pl.map(pbtn), dr.length ? h('div', { class: 'sep' }, 'Drives') : null, ...dr.map(pbtn), rc.length ? h('div', { class: 'sep' }, 'Recent trips') : null, ...rc.map(pbtn)].filter(Boolean));
  if (!r.path) { $('#pickCrumbs').replaceChildren(h('span', {}, 'Choose a place on the left')); $('#pickList').replaceChildren(); $('#pickUse').disabled = true; $('#pickInfo').textContent = ''; return; }
  $('#pickCrumbs').replaceChildren(...r.crumbs.flatMap((c, i) => [i ? h('span', {}, '›') : null, h('button', { type: 'button', onclick: () => pickGo(c.path) }, c.name)]).filter(Boolean));
  const up = r.parent ? [h('li', { onclick: () => pickGo(r.parent) }, h('span', { class: 'ico' }), h('span', { class: 'n' }, '..'), h('small', {}, 'up'))] : [];
  const rows = r.dirs.map((d) => h('li', { class: d.days ? 'trip' : '', title: d.path, onclick: () => pickGo(d.path) }, h('span', { class: 'ico' }), h('span', { class: 'n' }, d.name),
    h('small', {}, [d.days ? `${d.days} day folders` : '', d.photos ? `${d.photos} photos` : ''].filter(Boolean).join(' · '))));
  $('#pickList').replaceChildren(...up, ...(rows.length ? rows : [h('li', { class: 'none' }, 'No sub-folders')]));
  $('#pickUse').disabled = false;
  $('#pickInfo').textContent = `${r.path}  —  ${r.days ? `${r.days} day folders, ` : ''}${r.photos} photos here`;
}
const startFolder = (places) => { const recent = places.find((x) => x.recent); const pics = places.find((x) => x.pictures); return recent ? recent.path.replace(/[\\/][^\\/]+[\\/]?$/, '') : pics ? pics.path : (places.find((x) => x.label === 'Home') || {}).path || null; };
async function openPicker() {
  $('#picker').hidden = false;
  if (base) return pickGo(base.replace(/[\\/][^\\/]+[\\/]?$/, '') || base);
  const r = await api('/api/browse'); pickGo(startFolder(r.places));
}
function useFolder(p) { if (!p) return; $('#picker').hidden = true; if (p !== base) { chatId = null; chatData = null; localStorage.removeItem('ezalbum.chat'); viewerPos = null; } base = p; load(); }
$('#folderBtn').onclick = openPicker; $('#welcomePick').onclick = openPicker;
$('#pickClose').onclick = () => { $('#picker').hidden = true; };
$('#picker').onclick = (e) => { if (e.target.id === 'picker') $('#picker').hidden = true; };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#picker').hidden = true; $('#chatHistList').hidden = true; } });
$('#pickUse').onclick = () => useFolder(pickPath);
$('#pathForm').onsubmit = (e) => { e.preventDefault(); useFolder($('#base').value.trim()); };
api('/api/recent').then((c) => $('#recent').replaceChildren(...(c.recent || []).map((r) => h('option', { value: r }))));

// ---------- start ----------
paintIcons();
if (localStorage.getItem('ezalbum.chatOpen') || new URLSearchParams(location.search).get('chat')) openChat();   // ?chat=1 opens the chat panel
if (base) load(); else { showRoute(); openPicker(); }
