window.addEventListener('unhandledrejection', (e) => { const p = document.getElementById('jobs'); if (!p) return; p.hidden = false; document.getElementById('jobTitle').textContent = 'Page error'; document.getElementById('jobLog').textContent += String(e.reason && (e.reason.stack || e.reason.message) || e.reason) + '\n'; });
window.addEventListener('error', (e) => { const p = document.getElementById('jobs'); if (!p) return; p.hidden = false; document.getElementById('jobTitle').textContent = 'Page error'; document.getElementById('jobLog').textContent += (e.message || e) + '\n'; });
'use strict';
// EZ Album UI (vanilla JS). Talks to server.js.
const $ = (s) => document.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v); }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
};
let S = null; let CHECK = null; let base = new URLSearchParams(location.search).get('base') || localStorage.getItem('ezalbum.base') || '';   /* ?base= link opens a trip directly */ let tab = localStorage.getItem('ezalbum.tab') || 'days'; const stepStatus = {};
const api = async (url, body) => { const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText); return j; };
const img = (p, w = 360) => `/img?base=${encodeURIComponent(base)}&p=${encodeURIComponent(p)}&w=${w}&v=${S && S._v}`;
const full = (p) => `/img?base=${encodeURIComponent(base)}&p=${encodeURIComponent(p)}&w=2400&v=${S && S._v}`;
const thumb = (p, w) => h('img', { src: img(p, w), loading: 'lazy', title: p, onclick: () => zoom(p) });
function zoom(p) { const lb = $('#lightbox'); lb.querySelector('img').src = full(p); lb.hidden = false; }
$('#lightbox').onclick = () => { $('#lightbox').hidden = true; };

const STEPS = [
  { id: 'split', title: 'Split into day folders', desc: 'Sorts the photos into DayNN_date folders by camera date; photos without a camera date go to Undated/. Copy keeps the originals in place (videos are left alone); move also tidies videos into Video/.', opts: () => h('select', { id: 'splitMode' }, h('option', { value: 'copy' }, 'copy'), h('option', { value: 'move' }, 'move')) },
  { id: 'select', title: 'Select the best photos', desc: 'Claude groups each day into scenes and copies the best shot of each scene into DayNN/selected (sharp, well exposed, eyes open, no strangers).', perDay: true },
  { id: 'highlights', title: 'Highlights', desc: 'The top 1–3 photos of each day as one image per day in Highlights/. They open each day in the book.' },
  { id: 'contents', title: 'Introduction & contents', desc: 'Trip title, intro text, route map with day markers, and the contents in 3 styles to choose from (Contents tab).' },
  { id: 'pages', title: 'Day pages', desc: 'Each day: an opening page (highlight + title + description), then photo pages from the selected photos.', perDay: true },
  { id: 'covers', title: 'Covers', desc: '3 front and 3 back cover suggestions to choose from (Covers tab).' },
];

async function load() {
  if (!base) return;
  try { S = await api(`/api/state?base=${encodeURIComponent(base)}`); S._v = Date.now(); }
  catch (e) { $('#openInfo').className = 'openinfo bad'; $('#openInfo').textContent = e.message.replace(/^folder not found: .*/, 'Folder not found'); $('#app').hidden = true; return; }
  localStorage.setItem('ezalbum.base', base); $('#base').value = base; $('#app').hidden = false; document.title = `EZ Album · ${S.album.trip.title || base}`;
  // what is open: name + day folders / photos still to split
  const nm = base.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
  const what = S.days.length ? `${S.days.length} day folders` : '';
  const loose = S.rootPhotos ? `${S.rootPhotos.toLocaleString()} photos${S.days.length ? ' not split yet' : ', not split into days yet'}` : '';
  $('#openInfo').className = 'openinfo'; $('#openInfo').replaceChildren(h('b', {}, nm), ` · ${[what, loose].filter(Boolean).join(' · ') || 'no photos found'}`);
  // dates: optional; show what the book uses when they come from the photos
  const fmt = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  $('#startHint').textContent = S.dates.fromPhotos.start && S.dates.start ? `From photos: ${fmt(S.dates.start)}` : '';
  $('#endHint').textContent = S.dates.fromPhotos.end && S.dates.end ? `From photos: ${fmt(S.dates.end)}` : '';
  const t = S.album.trip;
  for (const k of ['title', 'titleLocal', 'start', 'end', 'travellers', 'km', 'language', 'intro']) $(`#t-${k}`).value = t[k] ?? '';
  $('#totalPages').value = S.album.totalPages || ''; $('#openerTitle').value = S.album.openerTitle;
  $('#pagesNow').textContent = S.days.length ? `The book is ${S.bookPages} pages now${S.album.totalPages ? ` (max ${S.album.totalPages})` : ''}` : '';
  const pf = t.planFile || (t.travelezUrl ? 'from link' : '');
  $('#planName').textContent = pf ? `Loaded: ${pf}` : 'No plan loaded'; $('#planName').className = 'hint' + (pf ? ' ok' : '');
  renderThemes(); renderSteps(); renderTabs(); renderAskDays(); runCheck();
}

function renderThemes() {
  $('#themes').replaceChildren(...S.themes.map((th) => h('button', { type: 'button', class: 'theme' + (S.album.theme === th.id ? ' on' : ''), onclick: () => setTheme(th.id) },
    h('div', { class: 'swatch', style: `background:${th.bg};color:${th.text};border:1px solid #0001` }, h('span', { style: `border-bottom:4px solid ${th.accent}` }, th.name)), h('small', {}, th.description))));
}
async function setTheme(id) {
  if (S.album.theme === id) return;
  const r = await api('/api/settings', { base, theme: id }); S.album.theme = id; renderThemes();
  if (r.rerenderJob) watchJob(r.rerenderJob, 'Re-rendering the book in the new style');
}

function renderSteps() {
  const dayCount = S.days.length;
  $('#steps').replaceChildren(...STEPS.map((st, i) => {
    const status = stepStatus[st.id];
    const daySel = st.perDay && dayCount ? h('select', { id: `day-${st.id}` }, h('option', { value: '' }, 'all days'), ...S.days.map((d) => h('option', { value: d.n }, `Day ${d.n}`))) : null;
    const probs = CHECK ? CHECK.issues.filter((x) => x.area === st.id && x.level === 'error').length : 0;
    return h('li', {}, h('b', {}, `${i + 1}. ${st.title}`), h('small', {}, st.desc),
      h('div', { class: 'act' }, status ? h('span', { class: `badge ${status}` }, status) : null, probs ? h('span', { class: 'badge failed', title: 'See Check album' }, `${probs} problem${probs > 1 ? 's' : ''}`) : null, st.opts ? st.opts() : null, daySel,
        h('button', { type: 'button', class: 'primary', disabled: status === 'running' || (i > 0 && !dayCount), onclick: () => runStep(st) }, 'Run')));
  }));
}
async function runStep(st) {
  const body = { base, step: st.id };
  if (st.id === 'split') body.mode = $('#splitMode').value;
  const ds = $(`#day-${st.id}`); if (ds && ds.value) body.day = +ds.value;
  if (st.id === 'split' && body.mode === 'move' && !confirm('Move the photos into day folders? (an undo manifest is kept)')) return;
  const r = await api('/api/run', body); stepStatus[st.id] = 'running'; renderSteps();
  watchJob(r.job, st.title, (s) => { stepStatus[st.id] = s; renderSteps(); load(); });
}

function watchJob(id, title, onEnd) {
  $('#jobs').hidden = false; $('#jobTitle').textContent = title; $('#jobStatus').className = 'badge running'; $('#jobStatus').textContent = 'running'; $('#jobLog').textContent = '';
  const es = new EventSource(`/api/jobs/${id}/stream`);
  es.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.line) { const pre = $('#jobLog'); pre.textContent += d.line + '\n'; pre.scrollTop = pre.scrollHeight; }
    if (d.status) { es.close(); $('#jobStatus').className = `badge ${d.status}`; $('#jobStatus').textContent = d.status; (onEnd ? onEnd(d.status) : load()); afterJob(d.status); }
  };
}
$('#jobClose').onclick = () => { $('#jobs').hidden = true; };

// ---------- tabs ----------
const TABS = [['days', 'Days'], ['selected', 'Selected'], ['highlights', 'Highlights'], ['contents', 'Contents'], ['pages', 'Pages'], ['covers', 'Covers']];
function renderTabs() {
  $('#tabs').replaceChildren(...TABS.map(([id, label]) => h('button', { type: 'button', class: tab === id ? 'on' : '', onclick: () => { tab = id; localStorage.setItem('ezalbum.tab', id); renderTabs(); } }, label)));
  const v = $('#view'); v.replaceChildren(VIEWS[tab]());
}
const empty = (t) => h('div', { class: 'empty' }, t);
const rtl = () => S.album.trip.language === 'he';
const VIEWS = {
  days: () => S.days.length ? h('table', { class: 'days' }, h('tr', {}, ...['Day', 'Date', 'Title', 'Places', 'Photos', 'Selected', 'Pages'].map((x) => h('th', { style: 'text-align:left;padding:4px 10px' }, x))),
    ...S.days.map((d) => h('tr', {}, ...[d.n, d.date, d.title || '—', (d.places || []).join(' · '), d.originals, d.selected.length, d.pageRange ? `${d.pageRange[0]}–${d.pageRange[1]}` : ''].map((x) => h('td', { style: 'padding:4px 10px', dir: 'auto' }, x))))) : empty('No day folders yet — run step 1.'),
  selected: () => h('div', {}, ...S.days.map((d) => h('div', { class: 'day' }, h('h3', {}, `Day ${d.n}`, h('small', {}, `${d.date} · ${d.selected.length} of ${d.originals}`)), d.selected.length ? h('div', { class: 'thumbs' }, ...d.selected.map((p) => thumb(p, 240))) : empty('Not selected yet.')))),
  highlights: () => { const hs = S.days.filter((d) => d.highlight); return hs.length ? h('div', { class: 'thumbs big' }, ...hs.map((d) => thumb(d.highlight, 480))) : empty('No highlights yet — run step 3.'); },
  contents: () => h('div', { class: 'choices' }, ...S.contentsVariants.map((v) => h('div', { class: 'choice' + (S.album.contentsVariant === v.id ? ' on' : '') },
    h('header', {}, h('b', {}, `${v.id} · ${v.name}`), S.album.contentsVariant === v.id ? h('span', { class: 'badge done' }, 'in the book') : h('button', { type: 'button', onclick: () => choose('contents', v.id) }, 'Use this')),
    v.pages.length ? h('div', { class: 'thumbs' }, ...(rtl() ? v.pages.slice().reverse() : v.pages).map((p) => thumb(p, 420))) : empty('Not rendered yet — run step 4.')))),
  pages: () => {
    const pages = S.book.filter((p) => /\/p\d{3}_/.test(p) && !/p000|p999/.test(p));
    if (!pages.length) return empty('No pages yet.');
    const sp = []; sp.push([pages[0]]); for (let i = 1; i < pages.length; i += 2) sp.push(pages.slice(i, i + 2));
    return h('div', { class: 'spreads' }, ...sp.map((s) => h('div', {}, h('div', { class: 'spread' + (rtl() ? ' rtl' : '') }, ...s.map((p) => h('img', { src: img(p, 900), loading: 'lazy', onclick: () => zoom(p) }))), h('div', { class: 'cap' }, s.map((p) => p.split('/').pop().replace('.jpg', '')).join('  ·  ')))));
  },
  covers: () => {
    const files = S.coverFiles; if (!files.length) return empty('No covers yet — run step 6.');
    return h('div', { class: 'choices' }, ...['Front', 'Back'].map((side) => h('div', {}, h('h3', {}, `${side} cover`), h('div', { class: 'choices' }, ...files.filter((f) => f.includes(`/${side}_`)).map((f) => {
      const id = f.split('_').pop().replace('.jpg', ''); const on = S.covers[side === 'Front' ? 'chosenFront' : 'chosenBack'] === id;
      return h('div', { class: 'choice' + (on ? ' on' : '') }, h('header', {}, h('b', {}, `${side} ${id}`), on ? h('span', { class: 'badge done' }, 'chosen') : h('button', { type: 'button', onclick: () => choose(side.toLowerCase(), id) }, 'Choose')), h('div', { class: 'thumbs' }, thumb(f, 700)));
    })))));
  },
};
async function choose(kind, id) { const r = await api('/api/choose', { base, kind, id }); watchJob(r.job, `Using ${kind} ${id}`); }

// ---------- trip form ----------
$('#saveTrip').onclick = async () => {
  const trip = {}; for (const k of ['title', 'titleLocal', 'start', 'end', 'intro', 'language']) trip[k] = $(`#t-${k}`).value;
  for (const k of ['travellers', 'km']) trip[k] = $(`#t-${k}`).value ? +$(`#t-${k}`).value : null;
  const r = await api('/api/settings', { base, trip, totalPages: $('#totalPages').value ? +$('#totalPages').value : null, openerTitle: $('#openerTitle').value });   // empty = automatic
  if (r.rerenderJob) watchJob(r.rerenderJob, 'Re-rendering the book'); else load();
};
// TravelEZ plan: a normal file chooser; the browser reads the JSON and sends its text (no path needed)
$('#planBtn').onclick = () => { $('#planFile').value = ''; $('#planFile').click(); };
$('#planFile').onchange = async () => {
  const f = $('#planFile').files[0]; if (!f) return;
  try {
    const r = await api('/api/plan-file', { base, name: f.name, text: await f.text() });
    if (!r.photoDays) alert(`Loaded "${r.title || f.name}": ${r.planDays} days, ${r.stops} places (${r.start} – ${r.end}).\n\nThe photos are not split into days yet — the plan is attached to the day folders automatically when you run step 1.`);
    else {
      const miss = r.unmatchedPlanDays && r.unmatchedPlanDays.length ? `\n\nPlan days without photos: ${r.unmatchedPlanDays.join(', ')}` : '';
      alert(`Loaded "${r.title || f.name}": ${r.matchedDays} of ${r.planDays} plan days matched your ${r.photoDays} photo days (${r.stops} places).${miss}`);
    }
    load();
  } catch (e) { alert(e.message); }
};
$('#open').onsubmit = (e) => { e.preventDefault(); base = $('#base').value.trim(); load(); };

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
  // breadcrumbs (from the server, which knows the real parent folders): every ancestor is clickable
  $('#pickCrumbs').replaceChildren(...r.crumbs.flatMap((c, i) => [i ? h('span', {}, '›') : null, h('button', { type: 'button', onclick: () => pickGo(c.path) }, c.name)]).filter(Boolean));
  const up = r.parent ? [h('li', { onclick: () => pickGo(r.parent) }, h('span', { class: 'ico' }), h('span', { class: 'n' }, '..'), h('small', {}, 'up'))] : [];
  const rows = r.dirs.map((d) => h('li', { class: d.days ? 'trip' : '', title: d.path, onclick: () => pickGo(d.path) }, h('span', { class: 'ico' }), h('span', { class: 'n' }, d.name),
    h('small', {}, [d.days ? `${d.days} day folders` : '', d.photos ? `${d.photos} photos` : ''].filter(Boolean).join(' · '))));
  $('#pickList').replaceChildren(...up, ...(rows.length ? rows : [h('li', { class: 'none' }, 'No sub-folders')]));
  $('#pickUse').disabled = false;
  $('#pickInfo').textContent = `${r.path}  —  ${r.days ? `${r.days} day folders, ` : ''}${r.photos} photos here`;
}
// opens at the current trip's parent folder (to switch trips easily), else the folder of the last trip, else Pictures
$('#browseBtn').onclick = async () => {
  $('#picker').hidden = false;
  const cur = $('#base').value.trim();
  if (cur) return pickGo(cur.replace(/[\\/][^\\/]+[\\/]?$/, '') || cur);
  const r = await api('/api/browse'); pickGo(startFolder(r.places));
};
$('#pickClose').onclick = () => { $('#picker').hidden = true; };
$('#picker').onclick = (e) => { if (e.target.id === 'picker') $('#picker').hidden = true; };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#picker').hidden = true; });
$('#pickUse').onclick = () => { if (!pickPath) return; $('#picker').hidden = true; $('#base').value = pickPath; base = pickPath; load(); };
api('/api/recent').then((c) => $('#recent').replaceChildren(...(c.recent || []).map((r) => h('option', { value: r }))));
const startFolder = (places) => { const recent = places.find((x) => x.recent); const pics = places.find((x) => x.pictures); return recent ? recent.path.replace(/[\\/][^\\/]+[\\/]?$/, '') : pics ? pics.path : (places.find((x) => x.label === 'Home') || {}).path || null; };
if (base) load(); else api('/api/browse').then((r) => { $('#picker').hidden = false; pickGo(startFolder(r.places)); });   // first visit: start by choosing the folder

// ---------- album check ----------
const AREA = { split: 'Split', select: 'Selection', highlights: 'Highlights', contents: 'Introduction & contents', pages: 'Day pages', covers: 'Covers' };
async function runCheck() {
  if (!base) return;
  try { CHECK = await api(`/api/check?base=${encodeURIComponent(base)}`); } catch (e) { $('#checkSum').textContent = e.message; return; }
  renderCheck(); renderSteps();
  return CHECK;
}
function renderCheck() {
  const c = CHECK; const notes = $('#showNotes').checked;
  $('#checkSum').replaceChildren(c.errors ? h('b', { class: 'e' }, `${c.errors} problem${c.errors > 1 ? 's' : ''}`) : h('b', { class: 'ok' }, 'No problems'),
    c.warnings ? h('span', {}, ' · ', h('b', { class: 'w' }, `${c.warnings} warning${c.warnings > 1 ? 's' : ''}`)) : null,
    c.infos ? ` · ${c.infos} note${c.infos > 1 ? 's' : ''}` : null);
  const list = c.issues.filter((i) => notes || i.level !== 'info');
  if (!list.length) return $('#issues').replaceChildren(h('li', { class: 'allgood' }, c.infos ? 'Everything is in place (tick “show notes” for remarks).' : 'Everything is in place.'));
  $('#issues').replaceChildren(...list.map((i) => {
    const inp = i.fix ? h('input', { dir: 'auto', placeholder: 'What exactly to fix (optional)', title: 'Optional: tell Claude what you want. Empty = the standard fix.' }) : null;
    const btn = i.fix ? h('button', { type: 'button', class: i.level === 'error' ? 'primary' : '', title: i.fix.cli ? 'Re-renders without Claude unless you type a request' : 'Runs Claude for this step', onclick: () => fix(i.fix, inp.value, btn) }, i.fix.label) : null;
    if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
    return h('li', { class: i.level + (i.fix ? '' : ' noinput') }, h('span', { class: 'lv' }, i.level === 'error' ? '!' : i.level === 'warn' ? '!' : 'i'),
      h('span', { class: 'msg', dir: 'auto' }, i.message, h('small', {}, AREA[i.area] || i.area)), inp, btn);
  }));
}
async function fix(f, note, btn) {
  if (btn) btn.disabled = true;
  try { const r = await api('/api/fix', { base, fix: f, note }); watchJob(r.job, `${f.label}${f.day ? ' — Day ' + f.day : ''}${note ? ': ' + note : ''}`); }
  catch (e) { alert(e.message); if (btn) btn.disabled = false; }
}
function afterJob() { runCheck().then((c) => { if (c && c.errors) { $('#jobStatus').textContent += ` · ${c.errors} problem${c.errors > 1 ? 's' : ''} in the album`; $('#jobStatus').className = 'badge warn'; } }); }
$('#checkBtn').onclick = runCheck; $('#showNotes').onchange = () => CHECK && renderCheck();
function renderAskDays() {
  const sel = $('#askDay'); const v = sel.value;
  sel.replaceChildren(h('option', { value: '' }, 'whole album / all days'), ...S.days.map((d) => h('option', { value: d.n }, `Day ${d.n}${d.title ? ' · ' + d.title : ''}`))); sel.value = v;
}
$('#askBtn').onclick = () => {
  const note = $('#askNote').value.trim(); if (!note) { $('#askNote').focus(); return; }
  const step = $('#askStep').value; const day = $('#askDay').value ? +$('#askDay').value : undefined;
  if ((step === 'select' || step === 'pages') && !day && !confirm('No day chosen: this runs for every day. Continue?')) return;
  fix({ step, day, label: $('#askStep').selectedOptions[0].textContent }, note).then(() => { $('#askNote').value = ''; });
};

// ---------- view & share ----------
$('#viewBtn').onclick = () => window.open(`/album?base=${encodeURIComponent(base)}`, '_blank');
$('#exportBtn').onclick = async () => {
  const r = await api('/api/export', { base, zip: $('#expZip').checked, print: $('#expPrint').checked });
  $('#exportInfo').textContent = 'Creating the share folder…';
  watchJob(r.job, 'Create share folder', async (st) => {
    if (st !== 'done') { $('#exportInfo').textContent = 'Failed — see the log.'; return; }
    const j = await api(`/api/jobs/${r.job}`); const res = (j.log || []).join('\n');
    const folder = (/Folder: (.+?)  \(/.exec(res) || [])[1]; const zip = (/Zip: (.+?)  \(/.exec(res) || [])[1]; const size = (/Folder: .+?\((.+?)\)/.exec(res) || [])[1];
    const name = (p) => p.split(/[\\/]/).pop();
    $('#exportInfo').replaceChildren(h('b', {}, name(folder)), ` (${size})`, zip ? ` and ${name(zip)}` : '', ' — open index.html in any browser.',
      h('button', { type: 'button', onclick: () => api('/api/reveal', { base, path: name(folder) }) }, 'Open folder'));
  });
};
