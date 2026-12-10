// Draft Predictor, built as the handheld's Internet Browser (ref3ds browser-*.png).
// Touch screen: the live site in an iframe above the browser's toolbar
// (Close · Reload · Zoom − · Zoom + · Menu). "Menu" opens the slate menu panel
// with the address, Open in New Tab and Project Info, over the light
// "Close │ Info │ Hide" bar. Project Info is a scrolled HOME-style text page.
// Upper screen: the status bar with the "Internet" pill, the browser's blue
// load line, and the project as a title card.
// The iframe keeps running whatever is on top of it; its container is .hires
// while it is on screen, which turns the LCD filter off for the touch screen.
import { esc, ICONS } from '../ui.js';
import { glyph } from '../kit.js';
import './predictor.css';

// How long to wait for the iframe's load event before offering a way out.
const LOAD_TIMEOUT = 10000;
// The site's logical width (CSS px) at each zoom step; the page area is 320
// native px wide, so 480 lays it out at 1.5× (the old, legacy-era size).
const ZOOMS = [800, 640, 480, 400, 320];
const ZOOM_DEFAULT = 2;
const PAGE_H = 212; // native px above the toolbar

// toolbar / menu glyphs, drawn for the 20-px cells
const I = {
  reload:
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M15.6 7.4A6.4 6.4 0 1 0 16.3 12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M17.4 2.6v6.2h-6.2z" fill="currentColor"/></svg>',
  zoomOut:
    '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.4" cy="8.4" r="6.2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12.9 12.9l5 5" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M5.3 8.4h6.2" stroke="currentColor" stroke-width="2.2"/></svg>',
  zoomIn:
    '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.4" cy="8.4" r="6.2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12.9 12.9l5 5" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M5.3 8.4h6.2M8.4 5.3v6.2" stroke="currentColor" stroke-width="2.2"/></svg>',
  globe:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9.2"/><path d="M2.8 12h18.4M12 2.8c-3.2 3.4-3.2 15 0 18.4M12 2.8c3.2 3.4 3.2 15 0 18.4M4.5 7h15M4.5 17h15"/></svg>',
  newtab:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5H3.5v13h13V12"/><path d="M11 3h6v6M17 3l-7.5 7.5"/></svg>',
  info:
    '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="10" cy="5.9" r="1.4" fill="currentColor"/><path d="M10 8.6v6.2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  link:
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 15L15 5M7.5 5H15v7.5"/></svg>',
};

const extLink = (url) => `href="${esc(url)}" target="_blank" rel="noopener noreferrer"`;

// "top-5 (baseline 40%)" -> ["top-5", "baseline 40%"]
const splitLabel = (label) => {
  const m = /^(.*?)\s*\((.*)\)$/.exec(label);
  return m ? [m[1], m[2]] : [label, ''];
};

export const mountPredictor = (project) => ({ top, bottom, ui }) => {
  // the address without the scheme or a trailing slash: lolpredictor.pro/draftdle
  const host = (({ host: h, pathname }) => h + pathname.replace(/\/$/, ''))(new URL(project.embed));
  top.classList.add('k-skin-home', 'pr');
  bottom.classList.add('k-skin-home', 'pr');

  // ── upper screen: title card ──
  // Depth: page behind the glass, the card a little behind, the stats out in
  // front, status bar and load line on the glass.
  top.innerHTML = `
    <div class="k-layer k-over pr-desk d3" style="--z:-10"></div>
    <div class="pr-card d3" style="--z:-3">
      <div class="pr-badge" style="--c:${esc(project.color)}">${ICONS[project.icon] || ICONS.code}</div>
      <p class="pr-name">${esc(project.name)}</p>
      <p class="pr-host">${I.globe}<span>${esc(host)}</span></p>
      <p class="pr-tag">${esc(project.tagline)}</p>
      <p class="pr-stack">${project.stack.map((s) => `<span>${esc(s)}</span>`).join('')}</p>
    </div>
    <div class="pr-stats d3" style="--z:3">
      ${(project.stats || [])
        .map((s) => {
          const [label, note] = splitLabel(s.label);
          return `<div class="pr-stat"><b>${esc(s.value)}</b><span>${esc(label)}</span>${note ? `<em>${esc(note)}</em>` : ''}</div>`;
        })
        .join('')}
    </div>
    <div class="pr-load"><i></i></div>
    <div class="pr-hint d3" style="--z:2" hidden>Keys are going to the page. Tap the toolbar to take them back.</div>`;
  ui.status(top);
  const load = top.querySelector('.pr-load');
  const hint = top.querySelector('.pr-hint');

  // ── touch screen ──
  bottom.innerHTML = `
    <div class="pr-live hires">
      <div class="pr-frame"></div>
      <div class="pr-status">
        <div class="pr-loading"><div class="k-loading">${'<i></i>'.repeat(8)}</div><p>Loading ${esc(host)}…</p></div>
        <div class="pr-fail" hidden>
          <p class="pr-fail-head">${esc(host)} isn't loading here.</p>
          <p class="pr-fail-text">It may be slow to wake up, or blocked on this network.</p>
          <a class="k-btn k-white pr-fail-btn" data-focus="fail" ${extLink(project.embed)}>${I.newtab}<span>Open in a new tab</span></a>
        </div>
      </div>
    </div>
    <div class="pr-tools" role="toolbar" aria-label="Browser">
      <button type="button" class="pr-t pr-t-close" data-focus="t-close" data-act="close">${glyph('close')}<span>Close</span></button>
      <button type="button" class="pr-t pr-t-reload" data-focus="t-reload" data-act="reload" aria-label="Reload">${I.reload}</button>
      <button type="button" class="pr-t" data-focus="t-out" data-act="out" aria-label="Zoom out">${I.zoomOut}</button>
      <button type="button" class="pr-t" data-focus="t-in" data-act="in" aria-label="Zoom in">${I.zoomIn}</button>
      <button type="button" class="pr-t pr-t-menu" data-focus="t-menu" data-act="menu">Menu</button>
    </div>
    <div class="pr-menu" hidden>
      <div class="pr-panel">
        <div class="pr-url">
          <span class="pr-url-tag">${I.globe}<b>URL</b></span>
          <button type="button" class="pr-url-field" data-focus="m-url" data-act="copy" title="Copy the address"><span>${esc(project.embed)}</span></button>
        </div>
        <div class="pr-pair">
          <a class="pr-cell" data-focus="m-tab" ${extLink(project.embed)}>${I.newtab}<span>Open in New Tab</span></a>
          <button type="button" class="pr-cell" data-focus="m-info" data-act="info">${I.info}<span>Project Info</span></button>
        </div>
        <div class="pr-strip">
          <button type="button" class="pr-s" data-focus="m-reload" data-act="reload" aria-label="Reload">${I.reload}</button>
          <button type="button" class="pr-s" data-focus="m-zoom" data-act="zoomreset" aria-label="Actual size"><span class="pr-zoomlbl"></span></button>
          <button type="button" class="pr-s pr-s-txt" data-focus="m-copy" data-act="copy">Copy URL</button>
        </div>
        <i class="pr-tail"></i>
      </div>
    </div>
    <div class="pr-info k-bg-white" hidden>
      <div class="k-scroll pr-text">
        <div>
          <p class="pr-i-head">${esc(project.name)}</p>
          <p class="pr-i-tag">${esc(project.tagline)}</p>
          ${project.description.map((p) => `<p class="pr-i-p">${esc(p)}</p>`).join('')}
          <p class="pr-i-sub">Links</p>
          ${(project.links || [])
            .map((l, i) => `<a class="k-btn k-white pr-i-link" data-focus="l${i}" ${extLink(l.url)}><span>${esc(l.label)}</span>${I.link}</a>`)
            .join('')}
        </div>
      </div>
      <div class="k-sbar k-home pr-sbar"></div>
    </div>`;

  const live = bottom.querySelector('.pr-live');
  const holder = bottom.querySelector('.pr-frame');
  const status = bottom.querySelector('.pr-status');
  const loading = bottom.querySelector('.pr-loading');
  const fail = bottom.querySelector('.pr-fail');
  const tools = bottom.querySelector('.pr-tools');
  const menu = bottom.querySelector('.pr-menu');
  const info = bottom.querySelector('.pr-info');
  const text = bottom.querySelector('.pr-text');
  const urlField = bottom.querySelector('.pr-url-field span');
  const scroller = ui.scroller(text, bottom.querySelector('.pr-sbar'), { step: 44, keys: false });

  // ── the site ──
  let timer = 0;
  const frame = document.createElement('iframe');
  frame.title = `${project.name}, live at ${host}`;
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  // The page is cross-origin isolated (for the 3DS Player), so another site
  // can only be framed without its cookies (credentialless). Firefox has the
  // isolation but not that, and would block the site: it goes straight to the
  // way out instead.
  const blocked = window.crossOriginIsolated && !('credentialless' in HTMLIFrameElement.prototype);
  if (window.crossOriginIsolated) frame.credentialless = true;
  frame.addEventListener('load', () => {
    if (blocked) return;
    clearTimeout(timer);
    status.hidden = true;
    load.classList.remove('is-going');
    load.classList.add('is-done');
  });
  holder.appendChild(frame);
  const start = () => {
    clearTimeout(timer);
    status.hidden = false;
    loading.hidden = false;
    fail.hidden = true;
    load.classList.remove('is-done', 'is-fail', 'is-going');
    void load.offsetWidth; // restart the line's animation
    load.classList.add('is-going');
    // Set src after the load listener so a cached page can't load unheard.
    // A reload re-assigns it, which loads the page again without any request
    // to the prediction API until someone uses the site.
    if (!blocked) frame.src = project.embed;
    // a late load still wins: the load handler hides all this again
    timer = setTimeout(() => {
      loading.hidden = true;
      fail.hidden = false;
      load.classList.remove('is-going');
      load.classList.add('is-fail');
      if (view === 'live') ui.nav(bottom, { initial: 'fail', cursor: 'ring' });
    }, blocked ? 0 : LOAD_TIMEOUT);
  };

  // zoom: the site is laid out at ZOOMS[z] CSS px wide and scaled to fit
  let zoom = ZOOM_DEFAULT;
  const zoomBtns = { out: tools.querySelector('[data-act="out"]'), in: tools.querySelector('[data-act="in"]') };
  const setZoom = (z) => {
    zoom = Math.max(0, Math.min(ZOOMS.length - 1, z));
    const w = ZOOMS[zoom];
    const k = 320 / w;
    frame.style.width = `${w}px`;
    frame.style.height = `${Math.round(PAGE_H / k)}px`;
    frame.style.transform = `scale(${k})`;
    zoomBtns.out.classList.toggle('is-disabled', zoom === 0);
    zoomBtns.in.classList.toggle('is-disabled', zoom === ZOOMS.length - 1);
    bottom.querySelector('.pr-zoomlbl').textContent = `${Math.round((480 / w) * 100)}%`;
  };

  // Keys typed while the site has focus never reach this page. Anything on
  // our side (toolbar, menu) takes focus back, and the upper screen says so.
  const release = () => {
    if (document.activeElement === frame) {
      frame.blur();
      window.focus();
    }
    hint.hidden = true;
  };
  ui.on(window, 'blur', () =>
    setTimeout(() => {
      if (document.activeElement === frame) hint.hidden = false;
    }),
  );
  ui.on(window, 'focus', () => (hint.hidden = true));

  // ── views: live page, menu over it, or the info page ──
  let view = '';
  const show = (next) => {
    release();
    view = next;
    // visibility rather than display keeps the site laid out, and alive;
    // the LCD filter stays off only while the site is what you see
    live.classList.toggle('away', view === 'info');
    live.classList.toggle('hires', view === 'live');
    menu.hidden = view !== 'menu';
    info.hidden = view !== 'info';
    tools.hidden = view !== 'live';
    if (view === 'live') {
      ui.bar(null);
      ui.keyScroll = null;
      ui.nav(bottom, { initial: fail.hidden ? 't-menu' : 'fail', cursor: 'ring' });
    } else if (view === 'menu') {
      ui.bar('light', [
        { label: 'Close', glyph: 'close', dark: true, onPress: 'close' },
        { label: 'Info', onPress: () => show('info') },
        { label: 'Hide', key: 'b', onPress: () => show('live') },
      ]);
      ui.keyScroll = null;
      ui.nav(menu, { initial: 'm-tab', cursor: 'ring' });
    } else {
      ui.bar('light', [
        { label: 'Close', glyph: 'close', dark: true, onPress: 'close', width: 120 },
        { label: 'Back', glyph: 'b', key: 'b', onPress: () => show('live') },
      ]);
      text.scrollTop = 0;
      scroller.sync();
      ui.keyScroll = scroller;
      ui.nav(info, { initial: 'l0', cursor: 'ring' });
    }
  };

  const copied = () => {
    urlField.textContent = 'Copied!';
    ui.after(1200, () => (urlField.textContent = project.embed));
  };
  const act = (name) => {
    release();
    if (name === 'close') ui.close();
    else if (name === 'reload') {
      start();
      if (view !== 'live') show('live');
    } else if (name === 'out') setZoom(zoom - 1);
    else if (name === 'in') setZoom(zoom + 1);
    else if (name === 'zoomreset') setZoom(ZOOM_DEFAULT);
    else if (name === 'menu') show('menu');
    else if (name === 'info') show('info');
    else if (name === 'copy') navigator.clipboard?.writeText(project.embed).then(copied, () => {});
  };
  // every [data-act] control, by tap, click or A (the nav clicks it)
  ui.on(bottom, 'click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el && !el.classList.contains('is-disabled')) act(el.dataset.act);
  });
  // links open a new tab; give the keys back to this page first
  ui.on(bottom, 'pointerdown', (e) => {
    if (e.target.closest('.pr-tools, .pr-menu, .pr-info')) release();
  });
  // tapping outside the panel hides the menu, as on the hardware
  ui.on(menu, 'click', (e) => {
    if (e.target === menu) show('live');
  });

  setZoom(ZOOM_DEFAULT);
  start();
  show('live');

  return {
    input(action) {
      release();
      if (view === 'live' && action === 'b') {
        ui.press(tools.querySelector('.pr-t-close'), () => ui.close());
        return true;
      }
      // the info page reads with up/down; the links take the cursor once the
      // end of the text is in view
      if (view === 'info' && (action === 'up' || action === 'down')) {
        const atEnd = text.scrollTop + text.clientHeight >= text.scrollHeight - 2;
        const cur = info.querySelector('.is-focus');
        const cursorOn = bottom.classList.contains('k-cursor-on');
        if (action === 'down' && !atEnd) scroller.by(1);
        else if (action === 'up' && !(cursorOn && cur && cur.dataset.focus !== 'l0')) scroller.by(-1);
        else {
          ui.cursor(true);
          ui.navObj?.input(action);
        }
        return true;
      }
      return false;
    },
    destroy() {
      clearTimeout(timer);
      // hand the keys back before the home menu wants the arrow keys again
      if (document.activeElement === frame) frame.blur();
      frame.remove();
      window.focus();
    },
  };
};
