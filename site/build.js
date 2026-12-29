'use strict';
// Builds the hosted album viewer (public/album.html) from the same viewer the app and the share folder use.
// Run before deploying:  node site/build.js   (npm run site:build)
const fs = require('fs');
const path = require('path');
const { viewerHtml } = require('../lib/viewer');

const html = viewerHtml(null, {
  title: 'EZ Album',
  boot: '\n<div id="ezGate" class="ez-gate">…</div>\n<link rel="icon" href="/icon.svg">\n<link rel="stylesheet" href="/gate.css">\n<script type="module" src="/album-boot.js"></script>\n',
});
fs.writeFileSync(path.join(__dirname, 'public', 'album.html'), html);
console.log('Wrote site/public/album.html');

// The builder at /build: the app's own screens (public/), talking to the helper on the user's computer.
const pub = path.join(__dirname, '..', 'public'); const out = path.join(__dirname, 'public', 'build');
fs.mkdirSync(out, { recursive: true });
for (const f of ['app.js', 'style.css']) fs.copyFileSync(path.join(pub, f), path.join(out, f));
let page = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
const swap = (a, b) => { if (!page.includes(a)) throw new Error('build: index.html changed, missing ' + a); page = page.replace(a, b); };
swap('<title>EZ Album</title>', '<title>EZ Album · Builder</title>\n<link rel="icon" href="/icon.svg">');
swap('<link rel="stylesheet" href="/static/style.css">', '<link rel="stylesheet" href="/build/style.css">\n<link rel="stylesheet" href="/build/gate.css">');
swap('<html lang="en">', '<html lang="en" class="gated">');
swap('<body>', '<body>\n<div id="gate" class="gate" hidden></div>');
swap('<script src="/static/app.js"></script>', '<script src="/connect.js"></script>');
fs.writeFileSync(path.join(__dirname, 'public', 'build.html'), page);
console.log('Wrote site/public/build.html + build/');
