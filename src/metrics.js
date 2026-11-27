// Visitor metrics, through GoatCounter (goatcounter.com): no cookies and no
// personal data, so no consent banner. The page view is counted when the
// script loads; track() adds events for what people do on the console, and
// they show up on the dashboard beside the pages, prefixed with "event:".
//
// GoatCounter skips localhost, so `vite dev` and lab.html don't count.
const SITE = 'shikharhjoshi'; // the code from <code>.goatcounter.com

const queue = [];

function flush() {
  const gc = window.goatcounter;
  if (!gc || !gc.count) return;
  while (queue.length) gc.count(queue.shift());
}

if (typeof document !== 'undefined') {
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
  queue.push({ path: name, title, event: true });
  flush();
}
