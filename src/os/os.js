// The system software on the two screens. The home menu follows the handheld's
// own: status row and a floating banner on the upper screen; applet bar, a
// sideways-scrolling tray of square icons and an Open button on the touch
// screen. Apps then take over both screens: each gets a 400×240 and a 320×240
// box in real 3DS pixels (scaled 1.5× to fill the screens) and a kit UI.
import { contact } from '../content.js';
// the kit first, so its CSS comes before the apps' own and they can override it
import { UI } from './kit.js';
import { track } from '../metrics.js';
import { buildApps, FOLDERS } from './apps.js';
import { loadBest } from './apps/game.js';
import { esc, APPLETS, SOCIAL, folderIcon, FOLDER_OPEN } from './ui.js';

// icon size and spacing for each zoom level (rows of icons in the tray)
const ZOOMS = {
  1: { tile: 168, gap: 34 },
  2: { tile: 103, gap: 22 },
  3: { tile: 66, gap: 15 },
};
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// HOME zooming into the white flash before an app appears, and back
const LEAVE_MS = 140;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The coin counter is an easter egg: it shows how many visitors have opened
// the selected app (a folder: everything in it), from the server's cached
// GoatCounter numbers. Until they arrive, or without them (the dev server),
// it shows Paper Pilot's best score, as it always did.
const RENAMED = { 'kalshi-weather-bot': 'prediction-markets' }; // old app ids still in the counts
let opens = null;
let opensAt = 0;
let opensLoading = null;
function loadOpens() {
  if (opensLoading || (opens && Date.now() - opensAt < 10 * 60e3)) return opensLoading;
  opensLoading = fetch('/api/opens')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d?.opens) return;
      opens = {};
      for (const [k, n] of Object.entries(d.opens)) opens[RENAMED[k] || k] = (opens[RENAMED[k] || k] || 0) + n;
      opensAt = Date.now();
    })
    .catch(() => {})
    .finally(() => (opensLoading = null));
  return opensLoading;
}
// roll a number up (or down) to n, like the handheld's coin counter
function countTo(el, n) {
  cancelAnimationFrame(el._roll);
  const from = Number(el.textContent) || 0;
  if (from === n || reducedMotion()) {
    el.textContent = n;
    return;
  }
  const t0 = performance.now();
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / 320);
    el.textContent = Math.round(from + (n - from) * (1 - (1 - k) ** 3));
    if (k < 1) el._roll = requestAnimationFrame(tick);
  };
  el._roll = requestAnimationFrame(tick);
}

export class OS {
  constructor({ top, bottom, system }) {
    this.top = top;
    this.bottom = bottom;
    this.system = system;
    this.apps = buildApps();
    // folders hold app indices; FOLDERS names them by id
    this.folders = FOLDERS.map((f) => ({ ...f, apps: f.apps.map((id) => this.apps.findIndex((a) => a.id === id)).filter((i) => i >= 0) }));
    this.folder = null; // the open folder, or null for the top level
    this.items = []; // what the tray shows: apps, folders and (in a folder) its open icon
    this.sel = 0; // an index into items
    this.rows = 2;
    this.state = 'off';
    this.ctl = null;
  }

  // ── lifecycle ──────────────────────────────────────────────────────────────
  boot() {
    this.showHome();
  }

  shutdown() {
    this.teardown();
    this.state = 'off';
  }

  teardown() {
    clearInterval(this.clockTimer);
    clearTimeout(this.leaveTimer);
    if (this.ctl && this.ctl.destroy) this.ctl.destroy();
    this.ctl = null;
    this.ui?.destroy();
    this.ui = null;
  }

  // The short white zoom between HOME and an app, then `next`.
  leave(next, instant) {
    if (instant || reducedMotion()) {
      next();
      return;
    }
    this.state = 'busy';
    for (const screen of [this.top, this.bottom]) {
      screen.querySelector('.view')?.classList.add('k-leaving');
      screen.insertAdjacentHTML('beforeend', '<div class="k-flash"></div>');
    }
    clearTimeout(this.leaveTimer);
    this.leaveTimer = setTimeout(next, LEAVE_MS);
  }

  // ── home menu ──────────────────────────────────────────────────────────────
  showHome() {
    this.teardown();
    this.state = 'home';
    this.system.setFocus(false);

    this.top.innerHTML = `
      <div class="view hm-top">
        <div class="hm-pattern d3" style="--z:-18"></div>
        <div class="hm-status">
          <span class="hm-signal"><i></i><i></i><i></i><i></i></span>
          <span class="hm-net">Internet</span>
          <span class="hm-coin"></span>
          <span class="hm-coins">${loadBest()}</span>
          <span class="hm-date"></span>
          <span class="hm-batt"><i></i></span>
        </div>
        <div class="hm-banner"></div>
        <div class="hm-foot">
          <span><kbd>A</kbd>Open</span>
          <span><kbd>B</kbd>Close</span>
        </div>
      </div>`;

    // The applet bar: shortcuts into the apps and out to the first two links.
    const appBtn = (id, icon) => {
      const app = this.apps.find((a) => a.id === id);
      return app ? `<button type="button" data-app="${id}" aria-label="${esc(app.title)}" title="${esc(app.title)}">${icon}</button>` : '';
    };
    // a link shows its own brand glyph when it has one, so it reads as what it is
    const linkBtn = (link, icon) =>
      link
        ? `<a class="${SOCIAL[link.icon] ? `brand brand-${esc(link.icon)}` : ''}" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(link.label)}" title="${esc(link.label)}">${SOCIAL[link.icon] || icon}</a>`
        : '';
    this.bottom.innerHTML = `
      <div class="view hm-bottom">
        <div class="hm-bar">
          <div class="hm-tab hm-tab-l">${appBtn('settings', APPLETS.settings)}</div>
          <div class="hm-applets">
            ${appBtn('resume', APPLETS.pencil)}
            ${appBtn('about', APPLETS.face)}
            ${appBtn('contact', APPLETS.bubble)}
            ${linkBtn(contact.links[0], APPLETS.globe)}
            ${linkBtn(contact.links[1], APPLETS.people)}
          </div>
          <div class="hm-tab hm-tab-r">
            <button type="button" data-zoom="-1" aria-label="Larger icons" title="Larger icons">${APPLETS.zoomIn}</button>
            <button type="button" data-zoom="1" aria-label="Smaller icons" title="Smaller icons">${APPLETS.zoomOut}</button>
          </div>
        </div>
        <div class="hm-scroll"><div class="hm-track"><div class="hm-tray"></div></div></div>
        <button class="hm-arrow hm-arrow-l" type="button" aria-label="Scroll left" hidden>${APPLETS.arrow}</button>
        <button class="hm-arrow hm-arrow-r" type="button" aria-label="Scroll right" hidden>${APPLETS.arrow}</button>
        <div class="hm-balloon"></div>
        <div class="hm-stripes"></div>
        <button class="hm-open" type="button">Open</button>
      </div>`;

    const q = (s) => this.bottom.querySelector(s);
    this.scroll = q('.hm-scroll');
    this.tray = q('.hm-tray');
    this.balloon = q('.hm-balloon');

    const tileAt = (e) => {
      const el = e.target.closest('.hm-tile[data-i]');
      return el ? Number(el.dataset.i) : -1;
    };
    this.tray.addEventListener('pointerover', (e) => {
      const i = tileAt(e);
      if (i >= 0 && e.pointerType === 'mouse') this.select(i);
    });
    this.tray.addEventListener('click', (e) => {
      const i = tileAt(e);
      if (i < 0) return;
      // A mouse has already selected the icon by hovering, so its click opens.
      // On touch the first tap selects and the second opens, as on the console.
      if (i === this.sel) this.activate(i);
      else this.select(i);
    });
    q('.hm-bar').addEventListener('click', (e) => {
      const app = e.target.closest('[data-app]');
      const zoom = e.target.closest('[data-zoom]');
      if (app) this.launch(this.apps.findIndex((a) => a.id === app.dataset.app));
      else if (zoom) this.setRows(this.rows + Number(zoom.dataset.zoom));
    });
    q('.hm-open').addEventListener('click', () => this.activate());
    const step = () => (ZOOMS[this.rows].tile + ZOOMS[this.rows].gap) * 2;
    q('.hm-arrow-l').addEventListener('click', () => this.scroll.scrollBy({ left: -step(), behavior: 'smooth' }));
    q('.hm-arrow-r').addEventListener('click', () => this.scroll.scrollBy({ left: step(), behavior: 'smooth' }));
    this.scroll.addEventListener('scroll', () => this.syncOverlays());

    this.startClock();
    this.setRows(this.rows);
    loadOpens()?.then(() => this.state === 'home' && this.showCoins());
  }

  // the coin counter for the selected entry (see loadOpens above)
  showCoins() {
    const el = this.top.querySelector('.hm-coins');
    const e = this.items[this.sel];
    if (!el || !e) return;
    if (!opens) {
      el.textContent = loadBest();
      return;
    }
    const ids = e.kind === 'app' ? [e.id] : e.folder.apps.map((j) => this.apps[j].id);
    const n = ids.reduce((sum, id) => sum + (opens[id] || 0), 0);
    countTo(el, n);
    const what = e.kind === 'app' ? 'opened this' : 'opened something in this folder';
    const line = `${n} ${n === 1 ? 'visitor has' : 'visitors have'} ${what}`;
    el.title = line;
    this.top.querySelector('.hm-coin').title = line;
  }

  startClock() {
    const pad = (n) => String(n).padStart(2, '0');
    const tick = () => {
      const el = this.top.querySelector('.hm-date');
      if (!el) return;
      const d = new Date();
      el.innerHTML = `${d.getMonth() + 1}/${d.getDate()} (${DAYS[d.getDay()]}) ${pad(d.getHours())}<i>:</i>${pad(d.getMinutes())}`;
    };
    tick();
    clearInterval(this.clockTimer);
    this.clockTimer = setInterval(tick, 10000);
  }

  // ── folders ────────────────────────────────────────────────────────────────
  // The tray's entries. At the top level a folder takes the place of its first
  // app; inside one, the opened folder comes first (it closes the folder), then
  // what it holds.
  homeItems() {
    const app = (i) => ({ kind: 'app', i, ...this.apps[i] });
    const f = this.folders.find((x) => x.id === this.folder);
    if (f) {
      return [
        { kind: 'close', folder: f, title: f.title, subtitle: 'Close this folder', icon: FOLDER_OPEN },
        ...f.apps.map(app),
      ];
    }
    const out = [];
    this.apps.forEach((a, i) => {
      const holder = this.folders.find((x) => x.apps.includes(i));
      if (!holder) out.push(app(i));
      else if (holder.apps[0] === i) {
        out.push({
          kind: 'folder',
          folder: holder,
          title: holder.title,
          subtitle: this.folderLine(holder),
          icon: folderIcon(holder.title),
        });
      }
    });
    return out;
  }

  // what's inside, for the upper screen: "Draft Predictor, Draftdle, Clamshell and 7 more"
  folderLine(f) {
    const names = f.apps.map((j) => this.apps[j].short || this.apps[j].title);
    if (names.length <= 4) return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');
    return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  }

  openFolder(f) {
    this.folder = f.id;
    track(`folder/${f.id}`, `Opened the ${f.title} folder`);
    this.sel = Math.min(1, f.apps.length); // the first thing inside
    this.setRows(this.rows, { into: true });
    this.scroll.scrollLeft = 0;
  }

  closeFolder() {
    const id = this.folder;
    this.folder = null;
    this.items = this.homeItems();
    this.sel = Math.max(0, this.items.findIndex((e) => e.kind === 'folder' && e.folder.id === id));
    this.setRows(this.rows, { into: true });
  }

  // A or a second tap on the selected entry
  activate(i = this.sel) {
    const e = this.items[i];
    if (!e) return;
    if (e.kind === 'app') this.launch(e.i);
    else if (e.kind === 'folder') this.openFolder(e.folder);
    else this.closeFolder();
  }

  // Lay the tray out for a zoom level. Icons fill column by column.
  setRows(rows, { into = false } = {}) {
    this.rows = Math.min(3, Math.max(1, rows));
    const { tile, gap } = ZOOMS[this.rows];
    this.items = this.homeItems();
    this.sel = Math.min(this.sel, this.items.length - 1);
    // one spare column of empty slots, and never fewer columns than fill the tray
    const cols = Math.max(Math.ceil(this.items.length / this.rows) + 1, Math.ceil((360 + gap) / (tile + gap)));
    let html = '';
    for (let i = 0; i < cols * this.rows; i++) {
      const e = this.items[i];
      html += e ? this.tileHTML(e, i) : '<div class="hm-tile empty"></div>';
    }
    this.tray.innerHTML = html;
    this.tray.classList.toggle('in-folder', !!this.folder);
    // icons drop in when a folder opens or closes, as on the handheld
    if (into && !reducedMotion()) {
      this.tray.classList.remove('into');
      void this.tray.offsetWidth;
      this.tray.classList.add('into');
    }
    this.tray.style.setProperty('--rows', this.rows);
    this.tray.style.setProperty('--tile', `${tile}px`);
    this.tray.style.setProperty('--gap', `${gap}px`);
    this.bottom.querySelectorAll('[data-zoom]').forEach((b) => {
      b.disabled = this.rows + Number(b.dataset.zoom) < 1 || this.rows + Number(b.dataset.zoom) > 3;
    });
    this.select(this.sel, { force: true, reveal: true });
  }

  // one icon in the tray; a folder's is drawn whole, on the folder's own tile
  tileHTML(e, i) {
    const cls = e.kind === 'app' ? '' : ' hm-folder';
    const label = e.kind === 'folder' ? `${e.title} folder` : e.kind === 'close' ? `Close the ${e.title} folder` : e.title;
    return `<div class="hm-tile${cls}" data-i="${i}" role="button" aria-label="${esc(label)}" style="--accent:${e.color || '#e7dcc0'};--col:${Math.floor(i / this.rows)}">
             <div class="hm-icon">${e.icon}</div>
           </div>`;
  }

  select(i, { force = false, reveal = false } = {}) {
    if (i === this.sel && !force) return;
    this.sel = i;
    const app = this.items[i];

    this.tray.querySelector('.hm-cursor')?.remove();
    const tile = this.tray.querySelector(`.hm-tile[data-i="${i}"]`);
    tile.insertAdjacentHTML('beforeend', '<div class="hm-cursor"><i></i><i></i><i></i><i></i></div>');
    this.selTile = tile;

    if (reveal) {
      // keep the selected icon comfortably inside the visible part of the tray
      const left = tile.offsetLeft + this.tray.offsetLeft;
      const margin = 44;
      const view = this.scroll.clientWidth;
      if (left - margin < this.scroll.scrollLeft) this.scroll.scrollLeft = left - margin;
      else if (left + tile.offsetWidth + margin > this.scroll.scrollLeft + view) {
        this.scroll.scrollLeft = left + tile.offsetWidth + margin - view;
      }
    }

    this.balloon.textContent = app.title;
    this.syncOverlays();
    this.showCoins();

    this.top.querySelector('.hm-banner').innerHTML = `
      <div class="hm-float d3" style="--z:14">
        <div class="hm-tile${app.kind === 'app' ? '' : ' hm-folder'}" style="--accent:${app.color || '#e7dcc0'}"><div class="hm-icon">${app.icon}</div></div>
      </div>
      <div class="hm-shadow d3" style="--z:3"></div>
      <div class="hm-title d3" style="--z:6">${esc(app.title)}</div>
      <div class="hm-sub d3" style="--z:6">${esc(app.subtitle)}</div>`;
  }

  // Position the title balloon over the selected icon and show the scroll
  // arrows only when there is somewhere to scroll to. Offsets are used rather
  // than client rects because the screen itself sits under a 3D transform.
  syncOverlays() {
    const { scroll, tray, balloon, selTile } = this;
    if (!selTile) return;
    const max = scroll.scrollWidth - scroll.clientWidth;
    this.bottom.querySelector('.hm-arrow-l').hidden = scroll.scrollLeft < 4;
    this.bottom.querySelector('.hm-arrow-r').hidden = scroll.scrollLeft > max - 4;

    const x = selTile.offsetLeft + tray.offsetLeft - scroll.scrollLeft + selTile.offsetWidth / 2;
    const y = scroll.offsetTop + tray.offsetTop + selTile.offsetTop;
    const half = balloon.offsetWidth / 2 + 6;
    const width = scroll.clientWidth;
    balloon.style.left = `${Math.min(width - half, Math.max(half, x))}px`;
    balloon.style.top = `${y - 15}px`;
    balloon.classList.toggle('off', x < 20 || x > width - 20);
  }

  // ── apps ───────────────────────────────────────────────────────────────────
  // launch(i, { instant }) opens app i; instant skips the transition (lab.html).
  launch(i, { instant = false } = {}) {
    const app = this.apps[i];
    if (!app || this.state === 'busy') return;
    // HOME comes back to where the app lives: inside its folder, on its icon
    this.folder = this.folders.find((f) => f.apps.includes(i))?.id ?? null;
    this.sel = Math.max(0, this.homeItems().findIndex((e) => e.kind === 'app' && e.i === i));
    this.system.setFocus(true);
    this.leave(() => this.mountApp(app), instant);
  }

  mountApp(app) {
    this.teardown();
    this.state = 'app';
    this.selTile = null;
    // The app owns both screens: a native-pixel box on each (see kit.css).
    this.top.innerHTML = `<div class="view k-app k-entering"><div class="k-screen k-top k-app-${app.id}"></div></div>`;
    this.bottom.innerHTML = `<div class="view k-app k-entering"><div class="k-screen k-bot k-app-${app.id}"></div></div>`;
    const top = this.top.querySelector('.k-screen');
    const bottom = this.bottom.querySelector('.k-screen');
    const ui = new UI({ top, bottom, onClose: () => this.closeApp() });
    this.ui = ui;
    ui.watchPointer();
    ui.after(220, () => [top, bottom].forEach((s) => s.parentElement.classList.remove('k-entering')));
    track(`app/${app.id}`, `Opened ${app.title}`);
    this.ctl = app.mount({ top, bottom, ui, os: this, system: this.system, app }) || null;
    ui.app = this.ctl;
  }

  // back to the home menu, with the same white zoom
  closeApp({ instant = false } = {}) {
    if (this.state !== 'app') return;
    this.leave(() => this.showHome(), instant);
  }

  // ── held buttons, for an app that is playing a game (ui.pad) ───────────────
  get padActive() {
    return this.state === 'app' && !!this.ui?.padFn && !this.ui.modal;
  }
  hold(button, down) {
    if (this.padActive || !down) this.ui?.hold(button, down);
  }
  // the app wants Esc to be HOME even with no game running (a suspended game)
  get escIsHome() {
    return this.state === 'app' && !!this.ui?.escHome && !this.ui.modal;
  }

  // ── input from keys and the console's own buttons ──────────────────────────
  // Returns false when nothing here wanted the action.
  input(action) {
    if (this.state === 'home') {
      const n = this.items.length;
      const r = this.rows;
      const s = this.sel;
      let next = s;
      if (action === 'left') next = s - r;
      else if (action === 'right') next = Math.floor(s / r) < Math.floor((n - 1) / r) ? Math.min(n - 1, s + r) : s;
      else if (action === 'up') next = s % r > 0 ? s - 1 : s;
      else if (action === 'down') next = s % r < r - 1 ? s + 1 : s;
      else if (action === 'a') this.activate();
      else if (action === 'b') {
        if (!this.folder) return false;
        this.closeFolder();
      }
      if (next !== s && next >= 0 && next < n) this.select(next, { reveal: true });
      return true;
    }
    if (this.state === 'app') {
      // the app (its dialog, its own input(), its nav, its bar) gets first say
      if (this.ui.input(action)) return true;
      if (action === 'b' || action === 'home') this.closeApp();
      return true;
    }
    // mid-transition: swallow the press
    if (this.state === 'busy') return true;
    return false;
  }
}
