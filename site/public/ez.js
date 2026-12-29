// Firebase for the EZ Album site: the TravelEZ project, its sign-in, trips and album pages.
// Settings come from Firebase Hosting's reserved /__/firebase/init.json, so no keys live in the code.
const V = '11.10.0';
const cdn = (m) => `https://www.gstatic.com/firebasejs/${V}/firebase-${m}.js`;
const [{ initializeApp }, A, F, S] = await Promise.all([cdn('app'), cdn('auth'), cdn('firestore'), cdn('storage')].map((u) => import(u)));

const config = await (await fetch('/__/firebase/init.json')).json();
const app = initializeApp(config);
export const auth = A.getAuth(app);
export const db = F.getFirestore(app);
export const storage = S.getStorage(app);

// Local testing only: on localhost with ?emu=1 (remembered), talk to the Firebase emulators instead of TravelEZ.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
if (local && new URLSearchParams(location.search).has('emu')) sessionStorage.setItem('ezEmu', '1');
if (local && sessionStorage.getItem('ezEmu')) {
  A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  F.connectFirestoreEmulator(db, '127.0.0.1', 8085);
  S.connectStorageEmulator(storage, '127.0.0.1', 9198);
}
export { A, F, S };

export const he = /^he\b/i.test(navigator.language || '') || /\bhe\b/.test(localStorage.getItem('ezLang') || '');

/** Resolves with the signed-in user, or null, once Firebase knows. */
export const ready = () => new Promise((res) => { const off = A.onAuthStateChanged(auth, (u) => { off(); res(u); }); });

/** The trips the user owns, joins or views (TravelEZ membership). */
export async function myTrips(uid) {
  const trips = F.collection(db, 'trips');
  const qs = [F.where('ownerId', '==', uid), F.where('participantIds', 'array-contains', uid), F.where('sharedToUserIds', 'array-contains', uid)];
  const seen = new Map();
  for (const snap of await Promise.all(qs.map((w) => F.getDocs(F.query(trips, w)).catch(() => null)))) {
    if (snap) snap.forEach((d) => seen.set(d.id, { id: d.id, ...d.data() }));
  }
  return [...seen.values()];
}

/** Albums of those trips: [{ tripId, tripName, id, ...albumDoc }] newest first. */
export async function myAlbums(uid) {
  const trips = await myTrips(uid);
  const lists = await Promise.all(trips.map(async (t) => {
    try {
      const s = await F.getDocs(F.collection(db, 'trips', t.id, 'albums'));
      return s.docs.map((d) => ({ tripId: t.id, tripName: t.name || t.title || '', id: d.id, ...d.data() }));
    } catch { return []; }
  }));
  return lists.flat().sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')));
}

/** Signed-in URL for a file of an album (members only, enforced by storage rules). */
const urls = new Map();
export function albumFileUrl(tripId, albumId, file) {
  const p = `trips/${tripId}/albums/${albumId}/${file}`;
  if (!urls.has(p)) urls.set(p, S.getDownloadURL(S.ref(storage, p)).catch((e) => { urls.delete(p); throw e; }));
  return urls.get(p);
}
