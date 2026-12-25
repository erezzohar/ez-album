'use strict';
// Reads a trip plan exported from TravelEZ (see docs/TRAVELEZ_EXPORT.md for the JSON format).
// The TravelEZ page itself is rendered with JavaScript, so the app needs the JSON export:
// tries the given URL, then <url>/export.json and <url>?format=json.
const https = require('https');
const http = require('http');

function get(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { headers: { Accept: 'application/json', 'User-Agent': 'EZAlbum/0.1' }, timeout: 20000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume(); return resolve(get(new URL(res.headers.location, url).toString(), redirects - 1));
      }
      let body = ''; res.setEncoding('utf8');
      res.on('data', (c) => { body += c; if (body.length > 5e6) req.destroy(new Error('response too large')); });
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] || '', body }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function candidates(url) {
  const u = url.trim().replace(/\/+$/, '');
  return [u, `${u}/export.json`, `${u}${u.includes('?') ? '&' : '?'}format=json`];
}

async function fetchPlan(url) {
  const tried = [];
  for (const c of candidates(url)) {
    try {
      const r = await get(c);
      tried.push(`${c} -> ${r.status}`);
      if (r.status === 200) {
        try { return { url: c, plan: normalize(JSON.parse(r.body)) }; } catch (_) { /* not JSON, try next */ }
      }
    } catch (e) { tried.push(`${c} -> ${e.message}`); }
  }
  const err = new Error('Could not read a JSON trip plan from this link. TravelEZ pages need the JSON export (see docs/TRAVELEZ_EXPORT.md). Tried:\n' + tried.join('\n'));
  err.tried = tried;
  throw err;
}

// ---------- TravelEZ native export ({ trip, activities, accommodations, flights, carRentals, version }) ----------
// Only trip facts are taken (dates, places, coordinates); names, bookings, prices and account ids are ignored.
const isTravelEzExport = (j) => j && j.trip && typeof j.trip === 'object' && (Array.isArray(j.activities) || Array.isArray(j.accommodations));
// TravelEZ stores whole dates as the UTC instant of local midnight ("2025-07-28T21:00:00.000Z" = 29 Jul in Israel/Georgia);
// adding 12 h before taking the date gives the local calendar day for any time zone within ±12 h.
// Values without a zone ("2025-07-30T00:00:00.000") are already local.
function localDay(s) {
  if (!s || typeof s !== 'string') return '';
  if (/(Z|[+-]\d\d:?\d\d)$/.test(s)) { const t = Date.parse(s); return isNaN(t) ? '' : new Date(t + 12 * 3600e3).toISOString().slice(0, 10); }
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
}
const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const num = (v) => (v === undefined || v === null || v === '' || isNaN(+v) ? null : +v);

function normalizeTravelEz(j) {
  const t = j.trip;
  const acts = (j.activities || []).filter((a) => a && a.title);
  const stays = (j.accommodations || []).map((a) => ({ name: a.name || '', in: localDay(a.checkInDate), out: localDay(a.checkOutDate), region: a.region && a.region.name, lat: num(a.location && a.location.lat), lon: num(a.location && a.location.lng) }));
  let start = localDay(t.startDate), end = localDay(t.endDate);
  const dated = acts.map((a) => localDay(a.date)).filter(Boolean);
  if (!start) start = [...dated, ...stays.map((s) => s.in)].filter(Boolean).sort()[0] || '';
  if (!end) end = [...dated, ...stays.map((s) => s.out)].filter(Boolean).sort().pop() || start;
  const days = [];
  for (let d = start, n = 1; d && d <= end && n <= 120; d = addDays(d, 1), n++) {
    const today = acts.filter((a) => localDay(a.date) === d)
      .map((a, i) => ({ a, i, o: a.order == null ? 1e6 + i : +a.order })).sort((x, y) => x.o - y.o).map((x) => x.a);
    const stay = stays.find((s) => s.in && s.out && s.in <= d && d < s.out);
    const regions = [...new Set([...today.flatMap((a) => (a.regions || []).map((r) => (r && r.name) || r)), stay && stay.region].filter(Boolean))];
    days.push({
      n, date: d, title: '', km: null,
      notes: [regions.length ? `Region: ${regions.join(', ')}` : '', stay ? `Night: ${stay.name}` : ''].filter(Boolean).join('. '),
      overnight: stay ? { name: stay.name, lat: stay.lat, lon: stay.lon, type: 'accommodation' } : null,
      stops: today.map((a) => ({ name: a.title, lat: num(a.location && a.location.lat), lon: num(a.location && a.location.lng), type: a.type || '' })),
      regions,
    });
  }
  // flight times are real moments (not stored midnights): take the calendar day on this computer's clock
  const clockDay = (s) => { const t = Date.parse(s); if (isNaN(t)) return ''; const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const flights = (j.flights || []).map((f) => ({ date: clockDay(f.departureTime), from: f.fromLocation || '', to: f.toLocation || '' }));
  for (const f of flights) { const d = days.find((x) => x.date === f.date); if (d) d.notes = [d.notes, `Flight ${f.from} → ${f.to}`].filter(Boolean).join('. '); }
  return {
    source: 'travelez-export', title: t.name || (t.market && t.market.title) || '', subtitle: (t.market && t.market.title) || '',
    summary: (t.market && t.market.summary) || '', country: (t.mainCountry && t.mainCountry.name) || '',
    start, end, travellers: null, totalKm: num(t.totalRouteDistance), days,
    unscheduled: acts.filter((a) => !localDay(a.date)).map((a) => ({ name: a.title, lat: num(a.location && a.location.lat), lon: num(a.location && a.location.lng), type: a.type || '' })),
  };
}

// Accept TravelEZ's own export, the documented simple format and a few obvious variants; output the shape EZ Album uses.
function normalize(j) {
  if (isTravelEzExport(j)) return normalizeTravelEz(j);
  const t = j.trip || j;
  const days = (t.days || t.itinerary || []).map((d, i) => ({
    n: d.day || d.n || i + 1,
    date: d.date || '',
    title: d.title || d.name || '',
    km: d.km ?? d.distanceKm ?? null,
    notes: d.notes || d.description || '',
    overnight: d.overnight ? place(d.overnight) : null,
    stops: (d.stops || d.places || d.activities || []).map(place).filter((p) => p.name),
  }));
  return {
    title: t.title || t.name || '', start: t.start || t.startDate || (days[0] && days[0].date) || '', end: t.end || t.endDate || (days[days.length - 1] && days[days.length - 1].date) || '',
    travellers: t.travellers ?? t.travelers ?? null, totalKm: t.totalKm ?? t.distanceKm ?? (days.every((d) => d.km != null) ? days.reduce((a, d) => a + d.km, 0) : null),
    country: t.country || '', days,
  };
  function place(p) { return typeof p === 'string' ? { name: p } : { name: p.name || p.title || '', lat: num(p.lat ?? p.latitude), lon: num(p.lon ?? p.lng ?? p.longitude), type: p.type || '' }; }
  function num(v) { return v === undefined || v === null || v === '' ? null : +v; }
}

/**
 * Put a normalized plan into the album: trip facts (only where still empty), each day's title, places (stop names in
 * their original spelling), map point, and the route through all stops. A copy of the plan is kept in _ezalbum/work/tripplan.json
 * for the skills (titles, notes, km). source = { travelezUrl, planUrl } or { planFile }.
 */
function applyPlan(base, plan, source = {}) {
  const path = require('path');
  const A = require('./album');
  if (!plan || !Array.isArray(plan.days) || !plan.days.length) throw new Error('No trip days found in this file. Use the JSON exported from TravelEZ (trip + activities + accommodations), or the simple format in docs/TRAVELEZ_EXPORT.md.');
  A.writeJson(path.join(A.P(base).work, 'tripplan.json'), plan);
  const album = A.loadAlbum(base);
  Object.assign(album.trip, source);
  for (const k of ['title', 'start', 'end', 'travellers']) if (plan[k] && !album.trip[k]) album.trip[k] = plan[k];
  if (plan.totalKm && !album.trip.km) album.trip.km = plan.totalKm;
  let matched = 0;
  for (const pd of plan.days) {
    const d = album.days.find((x) => x.date === pd.date) || (!pd.date && album.days.find((x) => x.n === pd.n));
    if (!d) continue;
    matched++;
    if (!d.title && pd.title) d.title = pd.title;
    // places: the day's planned stops (original names); a day without activities (arrival, travel) gets its region instead
    if ((!d.places || !d.places.length) && pd.stops.length) d.places = pd.stops.map((s) => s.name).slice(0, 6);
    else if ((!d.places || !d.places.length) && pd.regions && pd.regions.length) d.places = pd.regions.slice(0, 3);
    // map point: middle stop with coordinates, else where the night was spent
    const geo = pd.stops.filter((s) => s.lat != null && s.lon != null);
    if (!geo.length && pd.overnight && pd.overnight.lat != null) geo.push(pd.overnight);
    if (d.lat == null && geo.length) { const mid = geo[Math.floor(geo.length / 2)]; d.lat = mid.lat; d.lon = mid.lon; }
  }
  const route = plan.days.flatMap((pd) => [...pd.stops, pd.overnight].filter((s) => s && s.lat != null && s.lon != null).map((s) => [s.lat, s.lon]));
  if (route.length > 1) album.route = route;
  A.saveAlbum(base, album);
  return { title: plan.title, start: plan.start, end: plan.end, planDays: plan.days.length, photoDays: album.days.length, matchedDays: matched, stops: plan.days.reduce((a, d) => a + d.stops.length, 0),
    unmatchedPlanDays: plan.days.filter((pd) => !album.days.find((x) => x.date === pd.date)).map((pd) => pd.date || `day ${pd.n}`) };
}

module.exports = { fetchPlan, normalize, applyPlan };
