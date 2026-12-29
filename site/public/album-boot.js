// Hosted album page: /a/<tripId>/<albumId>. Signs in (TravelEZ account), loads the album record and hands it to
// the viewer (window.ezStart); page images are fetched as signed-in storage reads (members of the trip only).
import { auth, db, F, he, ready, albumFileUrl } from '/ez.js';

const gate = document.getElementById('ezGate');
const T = he
  ? { load: 'טוען את האלבום…', signin: 'יש להתחבר כדי לראות את האלבום', go: 'התחברות', none: 'האלבום לא נמצא, או שאין לך גישה אליו.', hint: 'אלבומים פתוחים רק למשתתפי הטיול ב-TravelEZ.', back: 'לכל האלבומים' }
  : { load: 'Loading the album…', signin: 'Sign in to see this album', go: 'Sign in', none: "This album wasn't found, or you don't have access to it.", hint: 'Albums are open only to the trip’s members in TravelEZ.', back: 'All albums' };
const say = (title, sub, link) => {
  gate.replaceChildren();
  const b = document.createElement('b'); b.textContent = title; gate.append(b);
  if (sub) { const p = document.createElement('p'); p.textContent = sub; gate.append(p); }
  if (link) { const a = document.createElement('a'); a.href = link[1]; a.textContent = link[0]; a.className = 'btn'; gate.append(a); }
  gate.hidden = false;
};
say(T.load);

const [, , tripId, albumId] = location.pathname.split('/');
const user = await ready();
if (!user) {
  say(T.signin, T.hint, [T.go, '/?next=' + encodeURIComponent(location.pathname + location.hash)]);
} else {
  try {
    if (!tripId || !albumId) throw new Error('bad link');
    const snap = await F.getDoc(F.doc(db, 'trips', tripId, 'albums', albumId));
    if (!snap.exists()) throw new Error('missing');
    const a = snap.data();
    const lang = a.lang === 'he' ? 'he' : 'en';
    window.ezSrc = (file) => albumFileUrl(tripId, albumId, file);
    gate.hidden = true;
    window.ezStart({
      title: a.title || '', titleLocal: a.titleLocal || '', start: a.start || '', end: a.end || '',
      lang, rtl: lang === 'he', ui: window.ezUI[lang],
      pages: (a.pages || []).map((p) => ({ ...p, src: 'pages/' + p.file, thumb: 'thumbs/' + p.file })),
      days: a.days || [],
    });
    const back = document.createElement('a'); back.href = '/'; back.className = 'ez-home'; back.title = T.back; back.textContent = '⌂';
    document.querySelector('header').prepend(back);
  } catch (e) {
    console.warn(e);
    say(T.none, T.hint, [T.back, '/']);
  }
}
