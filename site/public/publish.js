// Publish an album: upload a share folder made by EZ Album (album.json + pages/ + thumbs/) to a TravelEZ trip.
// Only those page images go up; the folder's other files are never read. TravelEZ's rules allow it only for
// the trip's owner and participants, and show the album only to the trip's members.
import { auth, db, storage, A, F, S, he as heDefault, ready, myTrips } from '/ez.js';

const he = localStorage.getItem('ezLang') ? localStorage.getItem('ezLang') === 'he' : heDefault;
const $ = (id) => document.getElementById(id);
const T = he ? {
  home: 'האלבומים שלי', title: 'פרסום אלבום ל-TravelEZ', intro: 'העמודים יעלו לטיול שתבחרו, ויוצגו רק למשתתפי הטיול.',
  step1: 'בחירת תיקיית השיתוף', step1Sub: 'התיקייה שיצר EZ Album (למשל Georgia_Album, בתוך תיקיית הטיול). רק העמודים המוכנים יעלו.',
  pick: 'בחירת תיקייה…', step2: 'לאיזה טיול?', step2Sub: 'טיולים שאתם הבעלים או משתתפים בהם.', step3: 'פרסום', step3Sub: 'אפשר לפרסם שוב בכל עת; הפרסום מחליף את הגרסה הקודמת.',
  go: 'פרסום', notFolder: 'זו לא תיקיית שיתוף של EZ Album (חסר album.json). ב-EZ Album: שיתוף ← יצירת תיקיית שיתוף.',
  missing: (n) => `חסרים ${n} קבצי עמודים בתיקייה. צרו את תיקיית השיתוף מחדש.`, tooBig: (f) => `הקובץ ${f} גדול מ-8MB.`,
  found: (t, n, mb) => `${t}: ${n} עמודים, ${mb} MB`, noTrips: 'לא נמצאו טיולים שאתם בעלים או משתתפים בהם ב-TravelEZ.',
  replace: 'לטיול הזה כבר יש את האלבום הזה. הפרסום יחליף אותו.', fresh: 'אלבום חדש בטיול הזה.',
  up: (k, n) => `מעלה ${k} מתוך ${n}…`, checking: 'בודק מה כבר עלה…', same: (n) => `${n} עמודים כבר עלו ולא השתנו.`, nothing: 'הכול כבר עלה.',
  failed: (n) => `${n} קבצים לא עלו. לחצו שוב על פרסום כדי להשלים (מה שכבר עלה לא יעלה שוב).`, saving: 'שומר…', cleaning: 'מנקה קבצים ישנים…', done: 'פורסם!', open: 'פתיחת האלבום', signin: 'יש להתחבר קודם.',
} : {
  home: 'My albums', title: 'Publish an album to TravelEZ', intro: 'The pages go to the trip you choose, and only its members can see them.',
  step1: 'Choose the share folder', step1Sub: 'The folder EZ Album made (e.g. Georgia_Album, inside the trip folder). Only the finished pages are uploaded.',
  pick: 'Choose folder…', step2: 'Which trip?', step2Sub: 'Trips you own or take part in.', step3: 'Publish', step3Sub: 'You can publish again at any time; it replaces the previous version.',
  go: 'Publish', notFolder: "This isn't an EZ Album share folder (no album.json). In EZ Album: Share → Create share folder.",
  missing: (n) => `${n} page files are missing from the folder. Create the share folder again.`, tooBig: (f) => `${f} is larger than 8 MB.`,
  found: (t, n, mb) => `${t}: ${n} pages, ${mb} MB`, noTrips: 'No TravelEZ trips found that you own or take part in.',
  replace: 'This trip already has this album. Publishing replaces it.', fresh: 'A new album for this trip.',
  up: (k, n) => `Uploading ${k} of ${n}…`, checking: 'Checking what is already uploaded…', same: (n) => `${n} files are already uploaded and unchanged.`, nothing: 'Everything is already uploaded.',
  failed: (n) => `${n} files didn't upload. Click Publish again to finish (files already uploaded are skipped).`, saving: 'Saving…', cleaning: 'Removing old files…', done: 'Published!', open: 'Open the album', signin: 'Please sign in first.',
};
document.documentElement.lang = he ? 'he' : 'en'; document.documentElement.dir = he ? 'rtl' : 'ltr';
for (const [id, k] of Object.entries({ tHome: 'home', tTitle: 'title', tIntro: 'intro', tStep1: 'step1', tStep1Sub: 'step1Sub', tPick: 'pick', tStep2: 'step2', tStep2Sub: 'step2Sub', tStep3: 'step3', tStep3Sub: 'step3Sub', go: 'go' })) $(id).textContent = T[k];
const err = (m) => { $('err').textContent = m || ''; $('err').hidden = !m; };
const info = (id, m) => { $(id).textContent = m; $(id).hidden = !m; };

const user = await ready();
if (!user) { location.replace('/?next=/publish'); throw new Error(T.signin); }
$('who').textContent = user.displayName || user.email || '';

let pkg = null; let trips = [];
const trips$ = myTrips(user.uid).then((all) => all.filter((t) => t.ownerId === user.uid || (t.participantIds || []).includes(user.uid)));

$('folder').onchange = async () => {
  err(null); pkg = null; $('s2').hidden = $('s3').hidden = true; info('folderInfo', '');
  const files = [...$('folder').files];
  const byPath = new Map(files.map((f) => [f.webkitRelativePath.split('/').slice(1).join('/'), f]));
  const meta = byPath.get('album.json');
  if (!meta) { err(T.notFolder); return; }
  let j; try { j = JSON.parse(await meta.text()); } catch { j = null; }
  if (!j || !j.ezAlbum || !j.record || !Array.isArray(j.record.pages)) { err(T.notFolder); return; }
  const up = []; let missing = 0;
  for (const p of j.record.pages) for (const kind of ['pages', 'thumbs']) {
    const f = byPath.get(`${kind}/${p.file}`);
    if (!f) { missing++; continue; }
    if (f.size > 8 * 1024 * 1024) { err(T.tooBig(`${kind}/${p.file}`)); return; }
    up.push({ path: `${kind}/${p.file}`, file: f });
  }
  if (missing) { err(T.missing(missing)); return; }
  pkg = { ...j, up };
  const r = j.record; const name = he && r.titleLocal ? r.titleLocal : r.title;
  info('folderInfo', T.found(name, r.pageCount, (up.reduce((s, x) => s + x.file.size, 0) / 1048576).toFixed(1)));
  trips = await trips$;
  if (!trips.length) { err(T.noTrips); return; }
  // TravelEZ stores local ISO strings (no zone) or Timestamps: take the calendar date as written
  const date = (v) => { if (typeof v === 'string') return v.slice(0, 10); const d = v && v.toDate ? v.toDate() : null; return d ? d.toLocaleDateString('en-CA') : ''; };
  trips.sort((a, b) => date(b.startDate).localeCompare(date(a.startDate)));
  const sel = $('trip'); sel.replaceChildren();
  // pre-select the trip whose name or dates match the album
  const want = [j.tripTitle, r.title, r.titleLocal].filter(Boolean).map((s) => s.toLowerCase());
  let best = -1;
  trips.forEach((t, i) => {
    const o = document.createElement('option'); o.value = t.id; o.textContent = [t.name || t.id, date(t.startDate)].filter(Boolean).join(' · '); sel.append(o);
    const n = String(t.name || '').toLowerCase();
    if (best < 0 && (want.some((w) => w && (n.includes(w) || w.includes(n))) || (r.start && date(t.startDate) === r.start))) best = i;
  });
  sel.selectedIndex = Math.max(0, best);
  $('s2').hidden = false; $('s3').hidden = false; tripChanged();
};

async function tripChanged() {
  if (!pkg) return;
  const snap = await F.getDoc(F.doc(db, 'trips', $('trip').value, 'albums', pkg.albumId)).catch(() => null);
  info('tripInfo', snap && snap.exists() ? T.replace : T.fresh);
}
$('trip').onchange = tripChanged;

$('go').onclick = async () => {
  if (!pkg) return; err(null);
  const tripId = $('trip').value; const base = `trips/${tripId}/albums/${pkg.albumId}`;
  $('go').disabled = true; $('folder').disabled = true; $('trip').disabled = true; $('bar').hidden = false;
  let n = pkg.up.length; let k = 0;
  const step = (m) => { info('progress', m); $('barFill').style.width = Math.round((k / Math.max(n, 1)) * 100) + '%'; };
  const pool = async (items, size, fn) => { const q = [...items]; await Promise.all(Array.from({ length: size }, async () => { for (let x; (x = q.shift());) await fn(x); })); };
  try {
    // fingerprint each file; skip files already uploaded with the same fingerprint (re-publish, or resume after a failure)
    step(T.checking);
    const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
    await pool(pkg.up, 8, async (x) => { x.sha = x.sha || hex(await crypto.subtle.digest('SHA-256', await x.file.arrayBuffer())); });
    const have = new Map();
    for (const kind of ['pages', 'thumbs']) {
      const list = await S.listAll(S.ref(storage, `${base}/${kind}`)).catch(() => ({ items: [] }));
      await pool(list.items, 8, async (it) => { const m = await S.getMetadata(it).catch(() => null); if (m) have.set(it.fullPath, (m.customMetadata || {}).sha256); });
    }
    const todo = pkg.up.filter((x) => have.get(`${base}/${x.path}`) !== x.sha);
    const skipped = pkg.up.length - todo.length; n = todo.length;
    const failed = [];
    const upload = async (x) => {
      for (let attempt = 1; ; attempt++) {
        try {
          await S.uploadBytes(S.ref(storage, `${base}/${x.path}`), x.file, { contentType: 'image/jpeg', cacheControl: 'private, max-age=3600', customMetadata: { sha256: x.sha } });
          return true;
        } catch (e) {
          if (attempt >= 3) { console.warn(x.path, e); failed.push(x.path); return false; }
          await new Promise((r) => setTimeout(r, attempt * 2000));   // e.g. a permission still being applied
        }
      }
    };
    step(T.up(0, n));
    await pool(todo, 4, async (x) => { await upload(x); k++; step(T.up(k, n)); });
    if (failed.length) throw new Error(T.failed(failed.length));
    step(T.saving);
    await F.setDoc(F.doc(db, 'trips', tripId, 'albums', pkg.albumId), { ...pkg.record, updatedAt: new Date().toISOString(), publishedBy: user.uid });
    // a re-publish may have fewer pages: remove files the new version doesn't use
    step(T.cleaning);
    const keep = new Set(pkg.up.map((x) => `${base}/${x.path}`));
    for (const kind of ['pages', 'thumbs']) {
      const list = await S.listAll(S.ref(storage, `${base}/${kind}`)).catch(() => ({ items: [] }));
      for (const it of list.items) if (!keep.has(it.fullPath)) await S.deleteObject(it).catch(() => {});
    }
    $('barFill').style.width = '100%'; info('progress', (n === 0 ? T.nothing + ' ' : skipped ? T.same(skipped) + ' ' : '') + T.done);
    const a = document.createElement('a'); a.href = `/a/${encodeURIComponent(tripId)}/${encodeURIComponent(pkg.albumId)}`; a.className = 'btn-link'; a.textContent = T.open;
    $('progress').append(' ', a);
  } catch (e) {
    console.error(e); err((e && e.message || String(e)).replace(/^Firebase: /, ''));
    $('go').disabled = false; $('folder').disabled = false; $('trip').disabled = false;
  }
};
