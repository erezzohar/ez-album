'use strict';
// EZ Album web app: local server (http://localhost:4510) + browser UI in public/.
// Mechanical steps run the CLI (node cli/ez.js); judgment steps run Claude Code skills headless (claude -p "/ez-album-...").
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const sharp = require('sharp');
const A = require('./lib/album');
const B = require('./lib/book');
const { validate } = require('./lib/validate');
const { viewerHtml, albumData } = require('./lib/viewer');
const { THEMES } = require('./lib/core');
const { normalize, applyPlan } = require('./lib/tripplan');

const PORT = +process.env.EZALBUM_PORT || 4510;
const APP = __dirname;
const CFG_FILE = path.join(os.homedir(), '.ezalbum.json');
const VERSION = require('./package.json').version;

// ---------- who may talk to this server ----------
// The app's own page (http://localhost:PORT) and the EZ Album website. The website must also send the pairing
// token, which only reaches it through this computer (GET /pair redirects to the website with it). Every other
// website is refused, so a page you happen to visit can't start runs, read your folders or open files.
const SITE = process.env.EZALBUM_SITE || 'https://travelez-album.web.app';
const SITE_ORIGINS = new Set(['https://travelez-album.web.app', 'https://album.travelez.app', ...(process.env.EZALBUM_DEV_ORIGIN ? [process.env.EZALBUM_DEV_ORIGIN] : [])]);
const LOCAL_ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);
const TOKEN_FILE = path.join(os.homedir(), '.ezalbum-token');
const TOKEN = (() => {
  try { const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); if (/^[a-f0-9]{48}$/.test(t)) return t; } catch (_) {}
  const t = require('crypto').randomBytes(24).toString('hex'); fs.writeFileSync(TOKEN_FILE, t, { mode: 0o600 }); return t;
})();
const sameToken = (t) => typeof t === 'string' && t.length === TOKEN.length && require('crypto').timingSafeEqual(Buffer.from(t), Buffer.from(TOKEN));
const cfg = () => A.readJson(CFG_FILE, { recent: [] });
const remember = (base) => { const c = cfg(); c.recent = [base, ...c.recent.filter((b) => b !== base)].slice(0, 10); A.writeJson(CFG_FILE, c); };
const knownBase = (p) => cfg().recent.some((b) => path.resolve(p).toLowerCase().startsWith(path.resolve(b).toLowerCase() + path.sep) || path.resolve(p).toLowerCase() === path.resolve(b).toLowerCase());

// ---------- jobs ----------
const jobs = new Map(); let jobSeq = 0;
function newJob(title, base) {
  const job = { id: ++jobSeq, title, base, status: 'running', log: [], started: Date.now(), listeners: new Set() };
  jobs.set(job.id, job); return job;
}
function log(job, line) { const l = String(line).replace(/\s+$/, ''); if (!l) return; job.log.push(l); if (job.log.length > 4000) job.log.shift(); for (const s of job.listeners) s.write(`data: ${JSON.stringify({ line: l })}\n\n`); }
function finish(job, status) { job.status = status; job.ended = Date.now(); for (const s of job.listeners) { s.write(`data: ${JSON.stringify({ status })}\n\n`); s.end(); } job.listeners.clear(); }

function runProc(job, cmd, args, opts = {}) {
  return new Promise((resolve) => {
    log(job, `$ ${cmd} ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`);
    const p = spawn(cmd, args, { cwd: APP, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...opts });   // no stdin: claude -p would wait for it
    job.procs = job.procs || new Set(); job.procs.add(p); p.on('close', () => job.procs.delete(p));
    let buf = '';
    const onData = (d) => {
      buf += d.toString('utf8'); let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); (opts.parse || ((x) => log(job, x)))(line); }
    };
    p.stdout.on('data', onData); p.stderr.on('data', (d) => log(job, d.toString('utf8')));
    p.on('error', (e) => { log(job, `ERROR: ${e.message}`); resolve(1); });
    p.on('close', (code) => { if (buf) (opts.parse || ((x) => log(job, x)))(buf); resolve(code); });
  });
}

// Claude Code headless: the skills live in this app's .claude/skills, so claude runs with cwd = app folder.
const CLAUDE_TOOLS = ['--allowedTools', 'Bash(node:*)', 'PowerShell(node:*)', 'Read', 'Write', 'Edit', 'Glob', 'Grep'];
function runClaude(job, prompt, base) {
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--add-dir', base, ...CLAUDE_TOOLS];
  const parse = (line) => {
    if (!line.trim()) return;
    let ev; try { ev = JSON.parse(line); } catch (_) { return log(job, line); }
    if (ev.type === 'assistant' && ev.message && ev.message.content) {
      for (const c of ev.message.content) {
        if (c.type === 'text' && c.text.trim()) log(job, c.text.trim());
        if (c.type === 'tool_use') log(job, `  · ${c.name} ${c.input && (c.input.command || c.input.file_path || c.input.pattern || '')}`.slice(0, 300));
      }
    } else if (ev.type === 'result') log(job, `— finished: ${ev.subtype || ''} ${ev.total_cost_usd ? '($' + ev.total_cost_usd.toFixed(2) + ')' : ''}`);
  };
  return runProc(job, process.env.EZALBUM_CLAUDE || 'claude', args, { parse });
}

async function pool(items, n, fn) { const q = [...items]; await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); })); }

const STEPS = {
  split: { title: '1 · Split into day folders', run: async (job, base, o) => runProc(job, process.execPath, ['cli/ez.js', 'split', base, '--mode', o.mode === 'move' ? 'move' : 'copy']) },
  select: { title: '2 · Select best photo per scene', perDay: true, skill: 'ez-album-select' },
  highlights: { title: '3 · Highlights (1-3 per day)', skill: 'ez-album-highlights' },
  contents: { title: '4 · Introduction & contents', skill: 'ez-album-contents' },
  pages: { title: '5 · Day pages', perDay: true, skill: 'ez-album-pages' },
  covers: { title: '6 · Covers', skill: 'ez-album-cover' },
  render: { title: 'Re-render book (theme/language)', run: async (job, base) => runProc(job, process.execPath, ['cli/ez.js', 'render-all', base]) },
};

// A skill can end "successfully" without producing anything (e.g. a blocked command). Check the output exists.
function dayMissing(step, base, n) {
  const d = A.dayFolders(base).find((x) => x.n === n); if (!d) return null;
  const sel = path.join(base, d.folder, 'selected'); const nSel = fs.existsSync(sel) ? fs.readdirSync(sel).filter((f) => /\.(jpe?g|png)$/i.test(f)).length : 0;
  if (step === 'select') return nSel ? null : 'no photos were copied to selected/';
  if (step === 'pages') { const bk = A.P(base).book; const re = new RegExp('^p\\d{3}_Day' + String(n).padStart(2, '0') + '_');
    return fs.existsSync(bk) && fs.readdirSync(bk).some((f) => re.test(f)) ? null : (nSel ? 'no pages were rendered to Book/' : 'no selected photos (run step 2 first)'); }
  return null;
}
function stepMissing(step, base) {
  if (step === 'highlights') { const no = A.dayFolders(base).filter((d) => !B.highlightFile(base, d.n)).map((d) => d.n); return no.length ? 'no highlight for day ' + no.join(', ') : null; }
  if (step === 'contents') { const bk = A.P(base).book; return fs.existsSync(bk) && fs.readdirSync(bk).some((f) => /_Contents\.jpg$/.test(f)) ? null : 'contents pages were not rendered'; }
  if (step === 'covers') return fs.existsSync(A.P(base).coversOut) && fs.readdirSync(A.P(base).coversOut).length ? null : 'no covers were rendered';
  return null;
}

async function startStep(step, base, opts) {
  const S = STEPS[step]; if (!S) throw new Error('unknown step');
  opts = { ...opts, note: String(opts.note || '').replace(/\s+/g, ' ').trim().slice(0, 800) };   // free-text request from the user, passed to the skill
  const job = newJob(S.title + (opts.day ? ` — Day ${opts.day}` : '') + (opts.note ? ' — fix' : ''), base);
  if (opts.note) log(job, `Request: ${opts.note}`);
  (async () => {
    try {
      let code = 0;
      if (S.run) code = await S.run(job, base, opts);
      else if (S.perDay) {
        const days = opts.day ? [+opts.day] : A.dayFolders(base).map((d) => d.n);
        let fails = 0;
        await pool(days, +opts.parallel || 3, async (n) => {
          const c = await runClaude(job, `/${S.skill} ${base} --day ${n}${opts.note ? ' ' + opts.note : ''}`, base);
          const miss = c === 0 ? dayMissing(step, base, n) : null;
          log(job, `Day ${n}: ${c !== 0 ? 'FAILED (exit ' + c + ')' : miss ? 'INCOMPLETE: ' + miss : 'done'}`); if (c || miss) fails++;
        });
        code = fails ? 1 : 0;
      } else {
        code = await runClaude(job, `/${S.skill} ${base}${opts.day ? ' --day ' + opts.day : ''}${opts.note ? ' ' + opts.note : ''}`, base);
        const miss = code === 0 ? stepMissing(step, base) : null; if (miss) { log(job, 'INCOMPLETE: ' + miss); code = 1; }
      }
      try { const r = validate(base); log(job, `Album check: ${r.errors} errors, ${r.warnings} warnings${r.errors ? ' (see Check album)' : ''}`); for (const i of r.issues.filter((x) => x.level === 'error').slice(0, 12)) log(job, `  ✗ ${i.message}`); } catch (_) {}
      finish(job, code === 0 ? 'done' : 'failed');
    } catch (e) { log(job, 'ERROR: ' + e.message); finish(job, 'failed'); }
  })();
  return job;
}

// ---------- chat ("Ask Claude"): one Claude Code session per conversation, continued with --resume ----------
// Conversations are kept in <base>/_ezalbum/chats/<id>.json (on this computer only).
const chatDir = (base) => path.join(A.P(base).root, 'chats');
const chatFile = (base, id) => { if (!/^[a-z0-9]+$/.test(id)) throw new Error('bad chat id'); return path.join(chatDir(base), id + '.json'); };
const loadChat = (base, id) => A.readJson(chatFile(base, id), null);
const saveChat = (base, c) => { c.updated = Date.now(); A.writeJson(chatFile(base, c.id), c); };
function listChats(base) {
  if (!fs.existsSync(chatDir(base))) return [];
  return fs.readdirSync(chatDir(base)).filter((f) => f.endsWith('.json')).map((f) => { try { const c = A.readJson(path.join(chatDir(base), f)); return { id: c.id, title: c.title, updated: c.updated, turns: c.messages.filter((m) => m.role === 'user').length, cost: c.cost || 0 }; } catch (_) { return null; } })
    .filter(Boolean).sort((a, b) => b.updated - a.updated);
}
const chatBusy = new Map();   // base -> job: one answer at a time per album (they edit the same files)
function stepText(c) {
  const i = c.input || {}; const f = (p) => String(p || '').split(/[\\/]/).pop();
  if (c.name === 'Bash' || c.name === 'PowerShell') return 'Ran ' + String(i.command || '').replace(/^node cli\/ez\.js /, '').replace(/"[^"]*[\\/]([^"\\/]+)"/g, '$1').slice(0, 140);
  if (c.name === 'Read') return 'Looked at ' + f(i.file_path);
  if (c.name === 'Edit' || c.name === 'Write') return 'Changed ' + f(i.file_path);
  if (c.name === 'Glob' || c.name === 'Grep') return 'Searched ' + String(i.pattern || '').slice(0, 60);
  if (c.name === 'Skill') return 'Loaded the album instructions';
  return c.name;
}
function chatTurn(base, chatId, text, context) {
  if (chatBusy.has(base)) throw new Error('Claude is still working on the previous message.');
  const c = (chatId && loadChat(base, chatId)) || { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: text.replace(/\s+/g, ' ').slice(0, 70), created: Date.now(), sessionId: null, cost: 0, messages: [] };
  c.messages.push({ role: 'user', text, context: context || '', at: Date.now() });
  const msg = { role: 'assistant', text: '', steps: [], status: 'running', at: Date.now() }; c.messages.push(msg); saveChat(base, c);
  const where = context ? `[The user is looking at: ${context}]` : '';
  const prompt = c.sessionId ? `${where}\n${text}` : `/ez-album-chat ${base} ${where}\n\nRequest: ${text}`;
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--add-dir', base, ...CLAUDE_TOOLS, ...(c.sessionId ? ['--resume', c.sessionId] : [])];
  const job = newJob('Chat', base); job.events = []; chatBusy.set(base, job);
  const emit = (o) => { job.events.push(o); for (const s of job.listeners) s.write(`data: ${JSON.stringify({ chat: o })}\n\n`); };
  let lastSay = null;
  const parse = (line) => {
    if (!line.trim()) return; let ev; try { ev = JSON.parse(line); } catch (_) { return; }
    if (ev.session_id && !c.sessionId) c.sessionId = ev.session_id;
    if (ev.type === 'assistant' && ev.message && ev.message.content) {
      for (const x of ev.message.content) {
        if (x.type === 'text' && x.text.trim()) { lastSay = x.text.trim(); const st = { kind: 'say', text: lastSay }; msg.steps.push(st); emit({ type: 'step', step: st }); }
        if (x.type === 'tool_use') { const st = { kind: 'tool', text: stepText(x) }; msg.steps.push(st); emit({ type: 'step', step: st }); }
      }
    } else if (ev.type === 'result') {
      msg.text = (ev.result || lastSay || '').trim(); msg.cost = ev.total_cost_usd || 0; c.cost = (c.cost || 0) + msg.cost;
      if (ev.is_error) msg.status = 'error';
      if (msg.steps.length && msg.steps[msg.steps.length - 1].kind === 'say' && msg.steps[msg.steps.length - 1].text === msg.text) msg.steps.pop();   // the answer itself is not a step
    }
  };
  runProc(job, process.env.EZALBUM_CLAUDE || 'claude', args, { parse }).then((code) => {
    if (msg.status === 'running') msg.status = job.stopped ? 'stopped' : code === 0 ? 'done' : 'error';
    if (!msg.text) msg.text = job.stopped ? 'Stopped.' : msg.status === 'error' ? 'Something went wrong — see the steps.' : '';
    saveChat(base, c); chatBusy.delete(base);
    emit({ type: 'done', message: msg, chatId: c.id, cost: c.cost });
    finish(job, msg.status === 'done' ? 'done' : 'failed');
  });
  return { chatId: c.id, job: job.id };
}
function stopJob(job) {
  job.stopped = true;
  for (const p of job.procs || []) { try { if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true }); else p.kill('SIGTERM'); } catch (_) {} }
}

// ---------- state for the UI ----------
const rel = (base, f) => path.relative(base, f).split(path.sep).join('/');
const imgs = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort() : []);
function state(base) {
  const album = A.loadAlbum(base); const plan = A.planPages(base, album); const P = A.P(base);
  return {
    base, album, bookPages: A.bookPageCount(plan),
    rootPhotos: fs.readdirSync(base).filter((f) => /\.(jpe?g|png|heic|heif|webp|tiff?)$/i.test(f)).length,   // not split into days yet
    dates: { start: album.trip.start || (album.days[0] && album.days[0].date) || '', end: album.trip.end || (album.days.length && album.days[album.days.length - 1].date) || '', fromPhotos: { start: !album.trip.start, end: !album.trip.end } },
    themes: Object.entries(THEMES).map(([id, t]) => ({ id, name: t.name, description: t.description, bg: t.bg, accent: t.accent, text: t.text })),
    contentsVariants: Object.entries(B.CONTENTS_VARIANTS).map(([id, v]) => ({ id, name: v.name, pages: imgs(path.join(P.book, `_contents_${id}`)).map((f) => rel(base, path.join(P.book, `_contents_${id}`, f))) })),
    days: album.days.map((d) => {
      const s = A.loadDay(base, d.n); const pl = plan.find((x) => x.n === d.n);
      const dayDir = path.join(base, d.folder);
      return { ...d, originals: imgs(dayDir).length, selected: imgs(path.join(dayDir, 'selected')).map((f) => `${d.folder}/selected/${f}`), highlight: (() => { const h = B.highlightFile(base, d.n); return h ? rel(base, h) : null; })(), pagesSpec: (s.pages || []).length, description: s.description, pageRange: pl ? [pl.start, pl.end] : null };
    }),
    book: imgs(P.book).map((f) => `Book/${f}`),
    covers: A.loadCovers(base), coverFiles: imgs(P.coversOut).map((f) => `Covers/${f}`),
    jobs: [...jobs.values()].filter((j) => j.base === base).map((j) => ({ id: j.id, title: j.title, status: j.status, started: j.started })),
  };
}

// ---------- http ----------
const send = (res, code, body, type = 'application/json; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch (_) { r({}); } }); });
const checkBase = (b) => { if (!b || !fs.existsSync(b) || !fs.statSync(b).isDirectory()) throw new Error(`folder not found: ${b}`); return path.resolve(b); };

// ---------- folder browser (the browser itself cannot hand a web page a full local path) ----------
const PHOTO_RE = /\.(jpe?g|png|heic|heif|webp|tiff?)$/i;
function quickPlaces() {
  const home = os.homedir();
  const drives = process.platform === 'win32' ? [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => `${c}:\\`).filter((d) => { try { return fs.existsSync(d); } catch (_) { return false; } }) : [];
  // photo folders: the profile's Pictures (also under OneDrive) and a top-level Pictures/Photos folder on any drive (e.g. C:\Pictures)
  const pics = [path.join(home, 'Pictures'), path.join(home, 'OneDrive', 'Pictures'), ...drives.flatMap((d) => [path.join(d, 'Pictures'), path.join(d, 'Photos')])]
    .filter((p, i, a) => fs.existsSync(p) && a.findIndex((x) => x.toLowerCase() === p.toLowerCase()) === i)
    .map((p) => ({ label: p.startsWith(home) ? (p.includes('OneDrive') ? 'OneDrive Pictures' : 'Pictures') : p.replace(/\\$/, ''), path: p, pictures: true, subs: (() => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).length; } catch (_) { return 0; } })() }))
    .sort((a, b) => b.subs - a.subs);           // the folder with the most sub-folders (where trips live) first
  const q = [...pics, { label: 'Home', path: home }, { label: 'Desktop', path: path.join(home, 'Desktop') }, { label: 'Downloads', path: path.join(home, 'Downloads') }];
  q.push(...drives.map((d) => ({ label: d.slice(0, 2), path: d, drive: true })));
  if (process.platform !== 'win32') q.push({ label: '/', path: '/', drive: true });
  for (const r of cfg().recent) if (fs.existsSync(r)) q.push({ label: path.basename(r) || r, path: r, recent: true });
  return q.filter((x) => x.drive || x.recent || fs.existsSync(x.path));
}
function browse(dir) {
  const p = path.resolve(dir);
  const entries = fs.readdirSync(p, { withFileTypes: true });
  const dirs = [];
  for (const e of entries) {
    if (!e.isDirectory() || /^[.$]/.test(e.name) || e.name === '_ezalbum' || e.name === 'node_modules' || /^(System Volume Information|Windows|Program Files.*|ProgramData|AppData)$/i.test(e.name)) continue;
    const full = path.join(p, e.name);
    let photos = 0, days = 0;
    try { for (const c of fs.readdirSync(full, { withFileTypes: true })) { if (c.isFile() && PHOTO_RE.test(c.name)) photos++; else if (c.isDirectory() && A.DAY_DIR_RE.test(c.name)) days++; } } catch (_) { continue; }   // no access
    dirs.push({ name: e.name, path: full, photos, days });
  }
  dirs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  const parent = path.dirname(p) !== p ? path.dirname(p) : null;
  const crumbs = []; for (let c = p; ; c = path.dirname(c)) { crumbs.unshift({ name: path.basename(c) || c.replace(/[\\/]+$/, ''), path: c }); if (path.dirname(c) === c) break; }
  return { path: p, parent, crumbs, photos: entries.filter((e) => e.isFile() && PHOTO_RE.test(e.name)).length, days: entries.filter((e) => e.isDirectory() && A.DAY_DIR_RE.test(e.name)).length, dirs };
}

const server = http.createServer(async (req, res) => {
  // only answer requests addressed to this local server (blocks other websites reaching it via DNS rebinding)
  const host = String(req.headers.host || '').toLowerCase();
  if (host !== `localhost:${PORT}` && host !== `127.0.0.1:${PORT}`) { res.writeHead(403); return res.end('forbidden'); }
  const u = new URL(req.url, `http://localhost:${PORT}`);
  // browsers always send Origin on POSTs and on cross-site fetches; plain navigations and <img> loads have none
  const origin = req.headers.origin;
  if (origin && !LOCAL_ORIGINS.has(origin)) {
    if (!SITE_ORIGINS.has(origin)) { res.writeHead(403); return res.end('forbidden'); }
    res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {      // CORS preflight (+ Chrome's private-network access check)
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'content-type, x-ez-token', 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600' });
      return res.end();
    }
    const paired = sameToken(req.headers['x-ez-token'] || u.searchParams.get('ezt'));
    if (u.pathname === '/api/hello') return send(res, 200, { app: 'ez-album', version: VERSION, paired });
    if (!paired) return send(res, 401, { error: 'not paired', paired: false });
  }
  try {
    if (u.pathname === '/api/hello') return send(res, 200, { app: 'ez-album', version: VERSION, paired: true });
    if (u.pathname === '/pair') {        // hands the pairing token to the EZ Album website (never to another site)
      res.writeHead(302, { Location: `${SITE}/build#pair=${TOKEN}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); return res.end();
    }
    if (req.method === 'POST' && u.pathname === '/api/quit' && !origin) { send(res, 200, { ok: true }); return setTimeout(() => process.exit(0), 100); }
    if (u.pathname === '/api/browse') {
      const p = u.searchParams.get('path');
      return send(res, 200, { places: quickPlaces(), ...(p ? browse(p) : { path: null, dirs: [] }) });
    }
    if (req.method === 'GET' && (u.pathname === '/' || u.pathname.startsWith('/static/'))) {
      const f = u.pathname === '/' ? 'index.html' : u.pathname.slice(8);
      const file = path.join(APP, 'public', path.normalize(f).replace(/^(\.\.[\\/])+/, ''));
      if (!file.startsWith(path.join(APP, 'public')) || !fs.existsSync(file)) return send(res, 404, 'not found', 'text/plain');
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream';
      return send(res, 200, fs.readFileSync(file), type + '; charset=utf-8');
    }
    if (u.pathname === '/api/recent') return send(res, 200, cfg());
    if (u.pathname === '/api/state') { const base = checkBase(u.searchParams.get('base')); remember(base); return send(res, 200, state(base)); }
    if (u.pathname === '/img') {           // image or thumbnail from inside a known trip folder only
      const base = checkBase(u.searchParams.get('base')); const file = path.resolve(base, u.searchParams.get('p') || '');
      if (!knownBase(file) || !fs.existsSync(file)) return send(res, 404, 'not found', 'text/plain');
      const w = Math.min(+u.searchParams.get('w') || 0, 2400);
      if (!w) return send(res, 200, fs.readFileSync(file), 'image/jpeg');
      const st = fs.statSync(file); const key = `${path.basename(file)}_${w}_${st.size}_${+st.mtime}.jpg`;
      const cache = path.join(A.P(base).work, 'thumbs', key.replace(/[^\w.-]/g, '_'));
      if (!fs.existsSync(cache)) { fs.mkdirSync(path.dirname(cache), { recursive: true }); await sharp(file).rotate().resize(w, w, { fit: 'inside' }).jpeg({ quality: 82 }).toFile(cache); }
      return send(res, 200, fs.readFileSync(cache), 'image/jpeg');
    }
    if (req.method === 'POST' && u.pathname === '/api/settings') {
      const b = await readBody(req); const base = checkBase(b.base); const a = A.loadAlbum(base);
      const before = JSON.stringify([a.theme, a.trip.language, a.openerTitle]);
      for (const k of ['theme', 'totalPages', 'openerTitle', 'contentsVariant']) if (b[k] !== undefined) a[k] = b[k];
      if (b.trip) Object.assign(a.trip, b.trip);
      A.saveAlbum(base, a);
      const changed = before !== JSON.stringify([a.theme, a.trip.language, a.openerTitle]);
      const job = changed && b.rerender !== false ? await startStep('render', base, {}) : null;
      return send(res, 200, { ok: true, rerenderJob: job && job.id });
    }
    if (req.method === 'POST' && u.pathname === '/api/plan-file') {      // TravelEZ export file chosen in the browser (contents sent as text)
      const b = await readBody(req); const base = checkBase(b.base);
      let json; try { json = JSON.parse(String(b.text || '').replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`"${b.name}" is not a JSON file: ${e.message}`); }
      return send(res, 200, applyPlan(base, normalize(json), { planFile: String(b.name || 'trip plan.json') }));
    }
    if (req.method === 'POST' && u.pathname === '/api/plan') {
      const b = await readBody(req); const base = checkBase(b.base);
      const job = newJob('Load TravelEZ plan', base);
      runProc(job, process.execPath, ['cli/ez.js', 'fetch-plan', base, b.url]).then((c) => finish(job, c ? 'failed' : 'done'));
      return send(res, 200, { job: job.id });
    }
    if (req.method === 'POST' && u.pathname === '/api/run') {
      const b = await readBody(req); const base = checkBase(b.base); remember(base);
      const job = await startStep(b.step, base, b); return send(res, 200, { job: job.id });
    }
    if (u.pathname === '/api/chats') { const base = checkBase(u.searchParams.get('base')); return send(res, 200, { chats: listChats(base), busy: chatBusy.has(base) ? chatBusy.get(base).id : null }); }
    if (u.pathname === '/api/chat' && req.method === 'GET') { const base = checkBase(u.searchParams.get('base')); const c = loadChat(base, u.searchParams.get('id') || ''); if (!c) return send(res, 404, { error: 'no chat' }); return send(res, 200, c); }
    if (u.pathname === '/api/chat' && req.method === 'POST') {
      const b = await readBody(req); const base = checkBase(b.base); const text = String(b.text || '').trim().slice(0, 4000);
      if (!text) throw new Error('empty message');
      return send(res, 200, chatTurn(base, b.chatId || null, text, String(b.context || '').slice(0, 300)));
    }
    if (u.pathname === '/api/chat/delete' && req.method === 'POST') {
      const b = await readBody(req); const base = checkBase(b.base); const f = chatFile(base, String(b.id || ''));
      if (fs.existsSync(f)) fs.unlinkSync(f); return send(res, 200, { ok: true });
    }
    if (u.pathname === '/api/check') { const base = checkBase(u.searchParams.get('base')); return send(res, 200, validate(base)); }
    if (req.method === 'POST' && u.pathname === '/api/fix') {         // fix one problem: plain re-render when possible, else the step's skill (+ the user's note)
      const b = await readBody(req); const base = checkBase(b.base); const f = b.fix || {}; const note = String(b.note || '').trim();
      if (f.cli && !note) {
        const job = newJob(f.label || 'Fix', base); const a = [...f.cli]; const cmd = a.shift();
        if (!['day', 'highlight', 'contents', 'covers', 'render-all', 'export'].includes(cmd)) throw new Error('unknown fix');
        runProc(job, process.execPath, ['cli/ez.js', cmd, base, ...a.map(String)]).then((c) => {
          try { const r = validate(base); log(job, `Album check: ${r.errors} errors, ${r.warnings} warnings`); } catch (_) {}
          finish(job, c ? 'failed' : 'done');
        });
        return send(res, 200, { job: job.id });
      }
      if (!STEPS[f.step] || STEPS[f.step].run) throw new Error('choose what to fix');
      const job = await startStep(f.step, base, { day: f.day, note }); return send(res, 200, { job: job.id });
    }
    if (req.method === 'POST' && u.pathname === '/api/export') {
      const b = await readBody(req); const base = checkBase(b.base); const job = newJob('Share folder', base);
      runProc(job, process.execPath, ['cli/ez.js', 'export', base, ...(b.print ? ['--print'] : []), ...(b.zip === false ? ['--no-zip'] : [])]).then((c) => finish(job, c ? 'failed' : 'done'));
      return send(res, 200, { job: job.id });
    }
    if (req.method === 'POST' && u.pathname === '/api/publish-prep') {   // share folder ready for the website's publish page?
      const b = await readBody(req); const base = checkBase(b.base); const P = require('./lib/publish');
      let m = null; try { m = P.publishManifest(base); if (!fs.existsSync(path.join(P.shareFolder(base), 'album.json'))) m = null; } catch { m = null; }
      if (m) return send(res, 200, { folder: P.shareFolder(base), pages: m.record.pageCount, mb: (m.files.reduce((t, f) => t + f.bytes, 0) / 1048576).toFixed(1) });
      const job = newJob('Share folder', base);       // missing, stale or from before publishing existed: make it again
      runProc(job, process.execPath, ['cli/ez.js', 'export', base]).then((c) => finish(job, c ? 'failed' : 'done'));
      return send(res, 200, { job: job.id });
    }
    if (req.method === 'POST' && u.pathname === '/api/reveal') {      // open a folder of this trip in the file manager
      const b = await readBody(req); const base = checkBase(b.base); const p = path.resolve(base, b.path || '.');
      if (!knownBase(p) || !fs.existsSync(p)) throw new Error('not found');
      const [cmd, ...a] = process.platform === 'win32' ? ['explorer.exe', p] : process.platform === 'darwin' ? ['open', p] : ['xdg-open', p];
      spawn(cmd, a, { detached: true, stdio: 'ignore' }).unref(); return send(res, 200, { ok: true });
    }
    if (u.pathname === '/album') {          // live album viewer (same page as the share export, images served by /img)
      const base = checkBase(u.searchParams.get('base')); const q = (p, w) => `/img?base=${encodeURIComponent(base)}&p=${encodeURIComponent('Book/' + p.file)}&w=${w}&v=${fs.statSync(path.join(A.P(base).book, p.file)).mtimeMs | 0}`;
      return send(res, 200, viewerHtml(albumData(base, (p) => ({ src: q(p, 2000), thumb: q(p, 440) }))), 'text/html; charset=utf-8');
    }
    if (req.method === 'POST' && u.pathname === '/api/choose') {
      const b = await readBody(req); const base = checkBase(b.base);
      const job = newJob(`Use ${b.kind} ${b.id}`, base);
      if (b.kind === 'contents') { const a = A.loadAlbum(base); a.contentsVariant = b.id; A.saveAlbum(base, a); runProc(job, process.execPath, ['cli/ez.js', 'contents', base]).then((c) => finish(job, c ? 'failed' : 'done')); }
      else { const c = A.loadCovers(base); c[b.kind === 'front' ? 'chosenFront' : 'chosenBack'] = b.id; A.saveCovers(base, c); runProc(job, process.execPath, ['cli/ez.js', 'covers', base]).then((x) => finish(job, x ? 'failed' : 'done')); }
      return send(res, 200, { job: job.id });
    }
    const st = /^\/api\/jobs\/(\d+)\/stop$/.exec(u.pathname);
    if (st && req.method === 'POST') { const job = jobs.get(+st[1]); if (job && job.status === 'running') stopJob(job); return send(res, 200, { ok: true }); }
    const m = /^\/api\/jobs\/(\d+)(\/stream)?$/.exec(u.pathname);
    if (m) {
      const job = jobs.get(+m[1]); if (!job) return send(res, 404, { error: 'no job' });
      if (!m[2]) return send(res, 200, { ...job, listeners: undefined, procs: undefined });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      if (job.events) for (const e of job.events) res.write(`data: ${JSON.stringify({ chat: e })}\n\n`);
      else for (const l of job.log) res.write(`data: ${JSON.stringify({ line: l })}\n\n`);
      if (job.status !== 'running') { res.write(`data: ${JSON.stringify({ status: job.status })}\n\n`); return res.end(); }
      job.listeners.add(res); req.on('close', () => job.listeners.delete(res)); return;
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { send(res, 400, { error: e.message }); }
});

server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use: EZ Album is probably already running.` : e.message); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => console.log(`EZ Album helper running at http://localhost:${PORT}\nOpen the builder: ${SITE}/build  (first time on this browser: http://localhost:${PORT}/pair)`));
