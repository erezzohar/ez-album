#!/usr/bin/env node
'use strict';
// ez-album: start EZ Album on this computer (the helper the website's builder talks to) and open the builder.
//   ez-album          start (or, if it's already running, just open the builder)
//   ez-album stop     stop it
// Keep the window open while you work; closing it stops EZ Album.
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const PORT = +process.env.EZALBUM_PORT || 4510;

const call = (method, p) => new Promise((res) => {
  const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, timeout: 1500 }, (x) => { let b = ''; x.on('data', (c) => { b += c; }); x.on('end', () => { try { res(JSON.parse(b)); } catch { res(null); } }); });
  r.on('error', () => res(null)); r.on('timeout', () => { r.destroy(); res(null); }); r.end();
});
const open = (url) => {
  if (process.env.EZALBUM_NO_OPEN) { console.log('(would open ' + url + ')'); return; }
  const [cmd, ...a] = process.platform === 'win32' ? ['cmd', '/c', 'start', '""', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url];
  spawn(cmd, a, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
};

(async () => {
  const pairUrl = `http://localhost:${PORT}/pair`;
  if (process.argv[2] === 'stop') {
    const r = await call('POST', '/api/quit'); console.log(r ? 'EZ Album stopped.' : 'EZ Album was not running.'); return;
  }
  const running = await call('GET', '/api/hello');
  if (running && running.app === 'ez-album') { console.log(`EZ Album ${running.version} is already running. Opening the builder…`); open(pairUrl); return; }

  // first-run checks: Claude Code is what does the work, with the user's own account
  const c = spawnSync('claude --version', { encoding: 'utf8', shell: true, windowsHide: true });   // the shell finds claude.exe / claude.cmd / claude
  if (c.status !== 0) {
    console.log('Claude Code was not found. Install it and sign in once (run "claude"):\n  https://docs.claude.com/en/docs/claude-code/setup\nEZ Album starts anyway; building steps will fail until Claude Code works.\n');
  } else console.log(`Claude Code ${String(c.stdout).trim()}`);

  require('../server.js');
  setTimeout(() => { console.log('Opening the builder in your browser… Keep this window open while you work (Ctrl+C stops EZ Album).'); open(pairUrl); }, 600);
})();
