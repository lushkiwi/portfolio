// Work History, built as the Activity Log (ref3ds activitylog-*.png).
// Touch screen: the ranked list on mint graph paper, one white card per role
// (a drawn company tile, how long it ran, the dates, the mint rule, the role),
// the teal selection outline, a chunky scroll bar and the sage bottom bar.
// Upper screen: the daily-records chart turned into a timeline. Each role is
// a green bar on a month axis, the selected one lit on its yellow months and
// named in the green header callout. A role opens as a page of cards in the
// same style: summary, highlights and stack, scrolled with the D-pad.
import { work } from '../../content.js';
import { esc } from '../ui.js';
import './work.css';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TILE = ['#3f8fd4', '#ef8a2e', '#c4572a', '#2fa38a', '#8a62c9'];

// "Jun 2026" → months since year 0 (fractional for "Present": today)
function monthOf(s, end) {
  const m = /([A-Za-z]{3})[a-z]*\.?\s+(\d{4})/.exec(s || '');
  if (m) {
    const i = MON.indexOf(m[1].slice(0, 1).toUpperCase() + m[1].slice(1, 3).toLowerCase());
    if (i >= 0) return Number(m[2]) * 12 + i + (end ? 1 : 0);
  }
  const d = new Date();
  return d.getFullYear() * 12 + d.getMonth() + d.getDate() / 31;
}
function span(period) {
  const [a, b] = String(period).split(/\s*[–—-]\s*/);
  return { a: monthOf(a, false), b: monthOf(b || a, true) };
}
// "1 yr 3 mo" — how long the role has run, the ranking's "time played"
function length(a, b) {
  const n = Math.max(1, Math.round(b - a));
  const y = Math.floor(n / 12);
  const m = n % 12;
  return [y && `${y} yr`, m && `${m} mo`].filter(Boolean).join(' ');
}
// a company tile: initials, or a short single word as it is
function initials(name) {
  const w = String(name).split(/\s+/).filter(Boolean);
  if (w.length === 1) return w[0].slice(0, 4);
  const use = w.length > 2 ? w.slice(-2) : w;
  return use.map((x) => x[0].toUpperCase()).join('');
}

export function mount({ top, bottom, ui }) {
  top.classList.add('wk');
  bottom.classList.add('wk');
  const jobs = work.map((w, i) => {
    const { a, b } = span(w.period);
    return { ...w, i, a, b, len: length(a, b), ini: initials(w.company), tile: TILE[i % TILE.length] };
  });
  const tile = (j, cls = '') =>
    `<span class="wk-tile${cls}" style="--t:${j.tile}"><b class="${j.ini.length > 2 ? 'long' : ''}">${esc(j.ini)}</b></span>`;

  // ── upper screen: the timeline chart ──
  const a0 = Math.floor(Math.min(...jobs.map((j) => j.a)));
  const a1 = Math.ceil(Math.max(...jobs.map((j) => j.b)));
  const months = Math.max(1, a1 - a0);
  const X0 = 8;
  const W = 384; // chart x 8–392
  const px = (m) => X0 + ((m - a0) * W) / months;
  const ROW = 36;
  const Y0 = 12; // first bar's top inside the chart (y 90–210)
  const now = monthOf('', true);
  const cols = Array.from({ length: months }, (_, k) => {
    const m = a0 + k;
    return `<i class="wk-col${Math.floor(m / 12) % 2 ? ' odd' : ''}" data-m="${m}" style="left:${px(m)}px;width:${px(m + 1) - px(m)}px"></i>`;
  }).join('');
  // axis captions: each quarter; the first one and each January carry the year
  let first = true;
  const ticks = Array.from({ length: months }, (_, k) => a0 + k)
    .filter((m) => m % 3 === 0 && m > a0)
    .map((m) => {
      const label = first || m % 12 === 0 ? `${MON[m % 12]} ${Math.floor(m / 12)}` : MON[m % 12];
      first = false;
      return `<span class="wk-tick" style="left:${px(m)}px"><i></i>${esc(label)}</span>`;
    })
    .join('');
  // the dotted month marks along the axis
  const dots = Array.from({ length: months + 1 }, (_, k) => `<i class="wk-dot" style="left:${px(a0 + k)}px"></i>`).join('');
  const bars = jobs
    .map(
      (j) => `
      <div class="wk-bar" data-i="${j.i}" style="left:${px(j.a)}px;width:${px(Math.min(j.b, a1)) - px(j.a)}px;top:${Y0 + j.i * ROW}px">
        <span>${esc(j.company)}</span>
      </div>`,
    )
    .join('');
  top.innerHTML = `
    <div class="k-layer k-over k-bg-graph wk-paper d3" style="--z:-8"></div>
    <div class="wk-chart d3" style="--z:-3">
      <div class="wk-cols">${cols}</div>
      <div class="wk-grid"></div>
      ${now < a1 ? `<div class="wk-now" style="left:${px(now)}px"></div>` : ''}
      ${bars}
    </div>
    <div class="wk-strip d3" style="--z:-1"><span class="wk-date"></span></div>
    <div class="wk-axis d3" style="--z:-1">${dots}${ticks}</div>
    <div class="wk-callout d3" style="--z:3"><p class="wk-c1"></p><p class="wk-c2"></p></div>
    <div class="wk-photo d3" style="--z:6"></div>`;

  let sel = 0;
  function select(i) {
    sel = i;
    const j = jobs[i];
    top.querySelector('.wk-c1').textContent = j.role;
    top.querySelector('.wk-c2').textContent = j.company;
    top.querySelector('.wk-date').innerHTML = `${esc(j.period)}${j.location ? ` <em>(${esc(j.location)})</em>` : ''}`;
    top.querySelector('.wk-photo').innerHTML = tile(j);
    top.querySelectorAll('.wk-bar').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.i) === i));
    top.querySelectorAll('.wk-col').forEach((c) => {
      const m = Number(c.dataset.m);
      c.classList.toggle('is-on', m + 1 > j.a && m < j.b);
    });
  }

  // ── touch screen: the ranked list ──
  function showList() {
    bottom.innerHTML = `
      <div class="k-layer k-bg-graph wk-paper"></div>
      <div class="wk-head"><span>Work History</span></div>
      <div class="k-scroll wk-scroll"><div class="wk-rows">
        ${jobs
          .map(
            (j) => `
          <button type="button" class="wk-card wk-row" data-focus="${j.i}">
            ${tile(j)}
            <span class="wk-top"><span>${esc(j.len)}</span><span class="wk-when">${esc(j.period)}</span></span>
            <span class="wk-name">${esc(j.role)}</span>
          </button>`,
          )
          .join('')}
      </div></div>
      <div class="k-sbar wk-sbar"></div>`;
    ui.scroller(bottom.querySelector('.wk-scroll'), bottom.querySelector('.wk-sbar'), { step: 48, keys: false });
    ui.bar('sage', [
      { label: 'Close', glyph: 'close', key: 'b', onPress: 'close' },
      { label: 'Details', glyph: 'a', onPress: () => showDetail(sel) },
    ]);
    const sc = bottom.querySelector('.wk-scroll');
    const nav = ui.nav(sc, {
      cursor: 'none',
      initial: String(sel),
      onFocus: (el) => select(Number(el.dataset.focus)),
      onActivate: (el) => showDetail(Number(el.dataset.focus)),
    });
    // back from a role further down: keep its card in view
    const el = nav.current();
    if (el && el.offsetTop + el.offsetHeight > sc.clientHeight) sc.scrollTop = el.offsetTop - 8;
    select(sel);
  }

  // ── a role's page: the same cards, scrolled ──
  let detail = false;
  function showDetail(i) {
    detail = true;
    select(i);
    const j = jobs[i];
    const card = (label, right, body, cls = '') => `
      <div class="wk-card wk-info${cls}">
        <span class="wk-top"><span>${esc(label)}</span><span class="wk-when">${esc(right)}</span></span>
        <div class="wk-text">${body}</div>
      </div>`;
    bottom.innerHTML = `
      <div class="k-layer k-bg-graph wk-paper"></div>
      <div class="wk-head"><span>${esc(j.company)}</span><span class="wk-of">${i + 1}/${jobs.length}</span></div>
      <div class="k-scroll wk-scroll"><div class="wk-rows">
        ${card(j.len, j.period, `<p class="wk-role">${esc(j.role)}</p>${j.location ? `<p class="wk-loc">${esc(j.location)}</p>` : ''}`, ' wk-first')}
        ${card('Summary', '', `<p>${esc(j.summary)}</p>`)}
        ${(j.highlights || []).map((h, k, all) => card('Highlight', `${k + 1}/${all.length}`, `<p>${esc(h)}</p>`)).join('')}
        ${
          j.stack?.length
            ? card('Stack', `${j.stack.length} tools`, `<ul class="wk-stack">${j.stack.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`)
            : ''
        }
      </div></div>
      <div class="k-sbar wk-sbar"></div>`;
    const sc = ui.scroller(bottom.querySelector('.wk-scroll'), bottom.querySelector('.wk-sbar'), { step: 44 });
    sc.vp.scrollTop = 0;
    ui.bar('sage', [
      { label: 'Back', glyph: 'b', key: 'b', onPress: back },
      { label: jobs.length > 1 ? 'Next Role' : 'Back', onPress: () => (jobs.length > 1 ? showDetail((sel + 1) % jobs.length) : back()) },
    ]);
    ui.nav(bottom, { cursor: 'none' });
  }
  function back() {
    detail = false;
    ui.keyScroll = null;
    showList();
  }

  showList();

  return {
    // on a role's page ◀ ▶ step through the roles
    input(action) {
      if (!detail || (action !== 'left' && action !== 'right')) return false;
      const n = sel + (action === 'left' ? -1 : 1);
      if (n >= 0 && n < jobs.length) showDetail(n);
      return true;
    },
  };
}
