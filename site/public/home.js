import { auth, A, he as heDefault, ready, myAlbums, albumFileUrl } from '/ez.js';

let he = localStorage.getItem('ezLang') ? localStorage.getItem('ezLang') === 'he' : heDefault;
const $ = (id) => document.getElementById(id);
const STR = {
  en: {
    hero: 'Your trips, as photo books', sub: 'Albums made with EZ Album and shared with the people on the trip in TravelEZ.',
    signin: 'Sign in with your TravelEZ account', signinSub: 'You will see the albums of every trip you are part of.',
    google: 'Continue with Google', apple: 'Continue with Apple', or: 'or', emailBtn: 'Sign in', forgot: 'Forgot password?',
    email: 'Email', pass: 'Password', mine: 'My albums', publish: 'Publish an album', empty: 'No albums yet. When someone publishes an album for a trip you are part of, it shows up here.',
    pages: 'pages', out: 'Sign out', build: 'Build an album from your own photos',
    buildSub: 'EZ Album picks the best photos of each day, lays out the pages and writes the captions. It runs on your computer with your own Claude account; only finished pages are published, and only to the trip’s members.',
    steps: ['Install Node.js and Claude Code, and sign in to Claude.', 'Start EZ Album on your computer with one command (the builder shows it).', 'Open the builder, choose your trip’s photo folder, build the book, then Publish to TravelEZ.'], open: 'Open the builder',
    foot: 'EZ Album is part of TravelEZ. Albums are private to each trip’s members.', reset: 'A password reset email was sent.', lang: 'עברית',
  },
  he: {
    hero: 'הטיולים שלכם, כספרי תמונות', sub: 'אלבומים שנבנו ב-EZ Album ומשותפים עם משתתפי הטיול ב-TravelEZ.',
    signin: 'התחברות עם חשבון TravelEZ', signinSub: 'תראו את האלבומים של כל טיול שאתם משתתפים בו.',
    google: 'המשך עם Google', apple: 'המשך עם Apple', or: 'או', emailBtn: 'התחברות', forgot: 'שכחת סיסמה?',
    email: 'אימייל', pass: 'סיסמה', mine: 'האלבומים שלי', publish: 'פרסום אלבום', empty: 'עדיין אין אלבומים. כשמישהו יפרסם אלבום לטיול שאתם משתתפים בו, הוא יופיע כאן.',
    pages: 'עמודים', out: 'התנתקות', build: 'בניית אלבום מהתמונות שלכם',
    buildSub: 'EZ Album בוחר את התמונות הטובות של כל יום, מעמד את העמודים וכותב את הכיתובים. הוא רץ על המחשב שלכם עם חשבון Claude שלכם; רק העמודים המוכנים מתפרסמים, ורק למשתתפי הטיול.',
    steps: ['התקינו Node.js ו-Claude Code, והתחברו ל-Claude.', 'הפעילו את EZ Album במחשב בפקודה אחת (הבונה מציג אותה).', 'פתחו את הבונה, בחרו את תיקיית התמונות של הטיול, בנו את הספר ופרסמו ל-TravelEZ.'], open: 'פתיחת הבונה',
    foot: 'EZ Album הוא חלק מ-TravelEZ. האלבומים פרטיים למשתתפי כל טיול.', reset: 'נשלח אימייל לאיפוס סיסמה.', lang: 'English',
  },
};
let T = STR.en;

function texts() {
  T = he ? STR.he : STR.en;
  document.documentElement.lang = he ? 'he' : 'en'; document.documentElement.dir = he ? 'rtl' : 'ltr';
  const set = { tHero: 'hero', tSub: 'sub', tSignin: 'signin', tSigninSub: 'signinSub', tGoogle: 'google', tApple: 'apple', tOr: 'or', tEmailBtn: 'emailBtn', forgot: 'forgot', tMine: 'mine', pubBtn: 'publish', empty: 'empty', outBtn: 'out', tBuild: 'build', tBuildSub: 'buildSub', tFoot: 'foot', langBtn: 'lang', openBuild: 'open' };
  for (const [id, k] of Object.entries(set)) $(id).textContent = T[k];
  $('email').placeholder = T.email; $('pass').placeholder = T.pass;
  $('tSteps').replaceChildren(...T.steps.map((s) => Object.assign(document.createElement('li'), { textContent: s })));
}
$('langBtn').onclick = () => { he = !he; localStorage.setItem('ezLang', he ? 'he' : 'en'); texts(); if (lastAlbums) renderAlbums(lastAlbums); };

const showErr = (e) => { const el = $('err'); el.textContent = e ? (e.message || String(e)).replace(/^Firebase: /, '') : ''; el.hidden = !e; };
const popup = (p) => A.signInWithPopup(auth, p).catch(showErr);
$('google').onclick = () => popup(new A.GoogleAuthProvider());
$('apple').onclick = () => { const p = new A.OAuthProvider('apple.com'); p.addScope('email'); p.addScope('name'); popup(p); };
$('emailForm').onsubmit = (e) => { e.preventDefault(); showErr(null); A.signInWithEmailAndPassword(auth, $('email').value.trim(), $('pass').value).catch(showErr); };
$('forgot').onclick = () => { const m = $('email').value.trim(); if (!m) { $('email').focus(); return; } A.sendPasswordResetEmail(auth, m).then(() => showErr({ message: T.reset }), showErr); };
$('outBtn').onclick = () => A.signOut(auth);

let lastAlbums = null;
const fmt = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString(he ? 'he-IL' : 'en-GB', { month: 'short', year: 'numeric' }) : '';
function renderAlbums(list) {
  lastAlbums = list;
  $('list').replaceChildren(); $('empty').hidden = list.length > 0;
  for (const a of list) {
    const card = document.createElement('a'); card.className = 'album'; card.href = `/a/${encodeURIComponent(a.tripId)}/${encodeURIComponent(a.id)}`;
    const img = document.createElement('img'); img.alt = ''; img.loading = 'lazy';
    if (a.cover) albumFileUrl(a.tripId, a.id, a.cover).then((u) => { img.src = u; }, () => {});
    const title = document.createElement('b'); title.textContent = (a.lang === 'he' && a.titleLocal) ? a.titleLocal : a.title || a.tripName;
    if (a.lang === 'he') title.dir = 'rtl';
    const sub = document.createElement('small');
    sub.textContent = [fmt(a.start), a.pageCount ? `${a.pageCount} ${T.pages}` : '', a.tripName && a.tripName !== a.title ? a.tripName : ''].filter(Boolean).join(' · ');
    card.append(img, title, sub); $('list').append(card);
  }
}

texts();
async function onUser(u) {
  $('signin').hidden = !!u; $('albums').hidden = !u; $('outBtn').hidden = !u; $('who').hidden = !u;
  if (!u) return;
  $('who').textContent = u.displayName || u.email || '';
  const next = new URLSearchParams(location.search).get('next');
  if (next && (/^\/a\/[^/]+\/[^/]+/.test(next) || next === '/publish')) { location.replace(next); return; }
  try { renderAlbums(await myAlbums(u.uid)); } catch (e) { showErr(e); }
}
onUser(await ready());
A.onAuthStateChanged(auth, onUser);
