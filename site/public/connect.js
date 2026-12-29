// /build: the EZ Album builder, served by the website, working through the helper on this computer
// (EZ Album running locally, http://127.0.0.1:4510). The website only shows the screens: photos, image work
// and Claude Code all stay on this computer. The helper answers this website only with the pairing token,
// which reaches it from the helper itself (http://localhost:4510/pair redirects here with #pair=...).
(() => {
const HELPER = 'http://127.0.0.1:4510';
window.EZ_HELPER = HELPER;

const m = /^#pair=([a-f0-9]{48})$/.exec(location.hash);
if (m) { localStorage.setItem('ezHelperToken', m[1]); history.replaceState(null, '', location.pathname + location.search); }

const he = /^he\b/i.test(navigator.language || '') && localStorage.getItem('ezLang') !== 'en';
const T = he ? {
  title: 'מחברים את EZ Album במחשב הזה',
  intro: 'בניית האלבום רצה על המחשב שלכם: התמונות לא עוזבות אותו, והעיבוד נעשה עם חשבון Claude שלכם. האתר הזה רק מציג את המסכים.',
  stepsTitle: 'פעם אחת, במחשב הזה:',
  steps: ['התקינו <a href="https://nodejs.org" target="_blank" rel="noopener">Node.js</a> ו-<a href="https://docs.claude.com/en/docs/claude-code/setup" target="_blank" rel="noopener">Claude Code</a>, והתחברו ל-Claude (הריצו <code>claude</code> פעם אחת).', 'הפעילו את EZ Album בחלון פקודות (Terminal / PowerShell):', 'הדפדפן יבקש לאשר גישה ל"מכשירים ברשת המקומית": אשרו. זו הגישה ל-EZ Album במחשב שלכם.'],
  waiting: 'ממתין ל-EZ Album במחשב הזה…', notPaired: 'EZ Album פועל, אבל הדפדפן הזה עוד לא מחובר אליו.', pair: 'חיבור הדפדפן', copy: 'העתקה', copied: 'הועתק',
  old: (v) => `גרסת EZ Album במחשב (${v}) ישנה. עצרו אותה (Ctrl+C) והפעילו שוב את הפקודה.`, back: 'לאלבומים',
} : {
  title: 'Connect EZ Album on this computer',
  intro: 'Building an album runs on your computer: your photos never leave it, and the work uses your own Claude account. This website only shows the screens.',
  stepsTitle: 'Once, on this computer:',
  steps: ['Install <a href="https://nodejs.org" target="_blank" rel="noopener">Node.js</a> and <a href="https://docs.claude.com/en/docs/claude-code/setup" target="_blank" rel="noopener">Claude Code</a>, and sign in to Claude (run <code>claude</code> once).', 'Start EZ Album in a terminal (Terminal / PowerShell):', 'Your browser asks to allow access to "devices on your local network": allow it. That is how this page reaches EZ Album on your computer.'],
  waiting: 'Waiting for EZ Album on this computer…', notPaired: 'EZ Album is running, but this browser is not connected to it yet.', pair: 'Connect this browser', copy: 'Copy', copied: 'Copied',
  old: (v) => `EZ Album on this computer (${v}) is out of date. Stop it (Ctrl+C) and run the command again.`, back: 'My albums',
};
const MIN_VERSION = '0.2.0';
const CMD = 'npx github:erezzohar/ez-album';
const newer = (a, b) => { const p = (v) => String(v).split('.').map(Number); const [x, y] = [p(a), p(b)]; for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

const gate = document.getElementById('gate');
function show(state, version) {
  gate.hidden = false; document.documentElement.dir = he ? 'rtl' : 'ltr';
  gate.innerHTML = `<div class="gate-card"><a class="gate-back" href="/">← ${T.back}</a><h1>${T.title}</h1><p class="muted">${T.intro}</p>
    <div class="gate-status ${state}"><span class="dot"></span><span>${state === 'unpaired' ? T.notPaired : state === 'old' ? T.old(version) : T.waiting}</span>
    ${state === 'unpaired' ? `<a class="gate-btn" href="${HELPER}/pair">${T.pair}</a>` : ''}</div>
    <h3>${T.stepsTitle}</h3><ol><li>${T.steps[0]}</li><li>${T.steps[1]}<div class="cmd"><code>${CMD}</code><button type="button" id="copyCmd">${T.copy}</button></div></li><li>${T.steps[2]}</li></ol></div>`;
  document.getElementById('copyCmd').onclick = (e) => navigator.clipboard.writeText(CMD).then(() => { e.target.textContent = T.copied; });
}

let started = false;
async function check() {
  if (started) return;
  let r = null;
  try {
    const res = await fetch(HELPER + '/api/hello', { headers: { 'x-ez-token': localStorage.getItem('ezHelperToken') || '' } });
    r = await res.json();
  } catch { r = null; }
  if (!r || r.app !== 'ez-album') { if (gate.hidden || !gate.querySelector('.waiting')) show('waiting'); return setTimeout(check, 2500); }
  if (newer(MIN_VERSION, r.version)) { show('old', r.version); return setTimeout(check, 4000); }
  if (!r.paired) { show('unpaired'); return setTimeout(check, 2500); }
  started = true; gate.hidden = true; document.documentElement.classList.remove('gated');
  const s = document.createElement('script'); s.src = '/build/app.js'; document.body.append(s);
}
check();
})();
