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
