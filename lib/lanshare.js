'use strict';
// Temporary home-network sharing of a share folder (<base>/<Title>_Album): a tiny read-only web server that other
// computers on the same Wi-Fi/LAN can open. Serves only that folder, GET only, no directory listings. Stop with Ctrl+C.
const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');

const TYPES = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.css': 'text/css', '.js': 'text/javascript' };

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) {
    if (a.family !== 'IPv4' || a.internal) continue;
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address) && !/vethernet|virtual|vmware|vbox|wsl|hyper-v|docker/i.test(name)) out.push(a.address);
  }
  return out;
}

function serveFolder(dir, { port = 8080, minutes = 0, log = console.log } = {}) {
  const root = path.resolve(dir);
  if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error(`${root} has no index.html. Create the share folder first (Share → Create share folder).`);
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (_) { res.writeHead(400); return res.end(); }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(root, '.' + rel);
    if (!file.startsWith(root + path.sep) || path.basename(file).startsWith('.') || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
  server.listen(port, '0.0.0.0', () => {
    const ips = lanAddresses();
    log(`Sharing ${root}`);
    log(ips.length ? `Open on another computer at home:\n${ips.map((ip) => `   http://${ip}:${port}/`).join('\n')}` : `No home-network address found. Is this computer on Wi-Fi/LAN?`);
    log(`On this computer: http://localhost:${port}/`);
    log(minutes ? `Stops by itself in ${minutes} minutes (or press Ctrl+C).` : 'Press Ctrl+C to stop sharing.');
  });
  if (minutes) setTimeout(() => { log('Time is up: sharing stopped.'); server.close(); process.exit(0); }, minutes * 60000).unref();
  return server;
}

module.exports = { serveFolder, lanAddresses };
