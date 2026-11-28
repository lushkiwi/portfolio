// Visitor metrics, through GoatCounter (goatcounter.com): no cookies and no
// personal data, so no consent banner. The page view is counted when the
// script loads; track() adds events for what people do on the console, and
// they show up on the dashboard beside the pages, prefixed with "event:".
// An event is only a name, so the detail lives in it: `engaged/3m`,
// `visit/apps/2-3`, `resume/chapter/2-experience`.
//
// GoatCounter skips localhost, so `vite dev` and lab.html don't count.
const SITE = 'shikharhjoshi'; // the code from <code>.goatcounter.com

const queue = [];
const apps = new Set(); // the different apps this visit opened

function flush() {
  const gc = window.goatcounter;
  if (!gc || !gc.count) return;
  while (queue.length) gc.count(queue.shift());
}

const live = typeof document !== 'undefined';

if (live) {
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.dataset.goatcounter = `https://${SITE}.goatcounter.com/count`;
  s.addEventListener('load', flush);
  document.head.appendChild(s);
}

// track('app/about', 'Opened About Me'): one event. Anything sent before the
// script has loaded waits for it; if a blocker stops it, nothing is sent.
export function track(name, title = name) {
  if (name.startsWith('app/')) apps.add(name);
  queue.push({ path: name, title, event: true });
  flush();
}

// once(): the same, at most once per page load, for "got this far" events
// (a chapter read to the end) that shouldn't count again on every revisit.
const sent = new Set();
export function once(name, title) {
  if (sent.has(name)) return;
  sent.add(name);
  track(name, title);
}

// 'Experience & Skills' → 'experience-skills'
export const slug = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

// ── how long people stay ─────────────────────────────────────────────────
// Time with the tab in view, not since load: one event as each mark passes.
const MARKS = [
  [30, '30s', '30 seconds'],
  [60, '1m', '1 minute'],
  [180, '3m', '3 minutes'],
  [600, '10m', '10 minutes'],
];
let seen = 0;
if (live) {
  const timer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    seen++;
    for (const [t, k, label] of MARKS) if (seen === t) track(`engaged/${k}`, `Stayed ${label}`);
    if (seen >= MARKS[MARKS.length - 1][0]) clearInterval(timer);
  }, 1000);
}

// ── how much they explore ────────────────────────────────────────────────
// How many different apps a visit opened, sent once as the page is left
// (or the tab hidden, which on phones is often the last thing that happens).
let summed = false;
function summary() {
  if (summed) return;
  summed = true;
  const n = apps.size;
  const bucket = n === 0 ? '0' : n === 1 ? '1' : n <= 3 ? '2-3' : '4-plus';
  track(`visit/apps/${bucket}`, `Opened ${bucket.replace('-plus', ' or more')} app${n === 1 ? '' : 's'}`);
}
if (live) {
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && summary());
  window.addEventListener('pagehide', summary);
}

// ── how people use the console ───────────────────────────────────────────
if (live) {
  window.addEventListener(
    'pointerdown',
    (e) => once(`input/${e.pointerType || 'mouse'}`, `Used ${e.pointerType === 'touch' ? 'touch' : e.pointerType === 'pen' ? 'a pen' : 'a mouse'}`),
    { capture: true, passive: true },
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) once('input/keyboard', 'Used the keyboard');
    },
    { capture: true, passive: true },
  );
}

// ── problems ─────────────────────────────────────────────────────────────
// Uncaught errors and rejected promises, each kind once per page load and at
// most five, so one broken loop can't send hundreds.
let errors = 0;
function fault(message, where = '') {
  const msg = String(message || 'Unknown error').slice(0, 160);
  const name = `error/${slug(msg) || 'unknown'}`;
  if (sent.has(name) || errors >= 5) return;
  errors++;
  once(name, where ? `${msg} (${where})` : msg);
}
if (live) {
  window.addEventListener('error', (e) => {
    const file = e.filename ? e.filename.split('/').pop().split('?')[0] : '';
    fault(e.message, file && `${file}:${e.lineno}`);
  });
  window.addEventListener('unhandledrejection', (e) => fault(e.reason?.message || e.reason));
}

// How long the console took to appear, from the start of navigation.
export function firstFrame(ms) {
  const s = ms / 1000;
  const bucket = s < 1 ? 'under-1s' : s < 2 ? '1-2s' : s < 4 ? '2-4s' : s < 8 ? '4-8s' : '8s-plus';
  once(`perf/first-frame/${bucket}`, `Console appeared in ${bucket.replace('under-', 'under ').replace('-plus', ' or more').replace('-', '–')}`);
}
