// The 3DS UI kit: the behaviour half of kit.css. os.js makes one UI per app
// launch and hands it to the app's mount() as `ui`. Everything an app hooks up
// through `ui` (listeners, timers, the bar, navs, dialogs) is torn down with
// the app, so apps don't need their own destroy() for those.
//
// An app module looks like this:
//
//   import { kit } from '../kit.js';
//   import './myapp.css';
//   export function mount({ top, bottom, ui, system, os, app }) {
//     // top: the 400×240 upper-screen box, bottom: the 320×240 touch box.
//     // Author both in real 3DS pixels; os.js scales them 1.5×.
//     bottom.classList.add('k-skin-settings');
//     bottom.innerHTML = `<div class="k-layer k-bg-settings"></div>
//       <div class="k-content">
//         <button class="k-btn k-cream k-pill-big" data-focus="go">Go</button>
//       </div>`;
//     ui.bar('slabs', [{ label: 'Back', key: 'b', onPress: 'close' }]);
//     ui.nav(bottom, { onActivate: (el) => … });   // D-pad + A + pointer
//     // optional: return { input(action) { … return true if handled } }
//     // optional: ui.pad((button, down) => …) for held buttons (a game)
//   }
//
// Input order for each button press (ui.input): an open dialog, then the app's
// own input(), then the nav (the focused item's kit.onKey handler first), then
// the bar's key bindings, then the key-scrolled list. Whatever is left over goes
// back to os.js: B and HOME return to the home menu.
import '@fontsource/m-plus-1p/latin-400.css';
import '@fontsource/m-plus-1p/latin-500.css';
import '@fontsource/m-plus-1p/latin-700.css';
import './kit.css';
import { esc } from './ui.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DIRS = ['up', 'down', 'left', 'right'];

// ── glyphs (spec 1.4) ────────────────────────────────────────────────────────
// glyph('a'|'b'|'x'|'y') a circled button letter; 'close' the X close box;
// 'home' the house; 'power'. All take the current text colour.
const letter = (l) =>
  `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.1" fill="none" stroke="currentColor" stroke-width="1.5"/>` +
  `<text x="8" y="11.9" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor" font-family="'M PLUS 1p',sans-serif">${l}</text></svg>`;
const GLYPHS = {
  a: letter('A'),
  b: letter('B'),
  x: letter('X'),
  y: letter('Y'),
  close:
    '<svg viewBox="0 0 14 14" aria-hidden="true"><rect width="14" height="14" rx="3" fill="currentColor"/>' +
    '<path d="M4.2 4.2l5.6 5.6M9.8 4.2l-5.6 5.6" stroke="var(--k-glyph-ink,#3a3d3c)" stroke-width="2" stroke-linecap="round"/></svg>',
  home:
    '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.2 0.8 6.8h1.8V13h3.3V9.2h2.2V13h3.3V6.8h1.8z" fill="currentColor"/></svg>',
  power:
    '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M4.3 3.4a5 5 0 1 0 5.4 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
    '<path d="M7 1.2v5.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
};
export const glyph = (name) => (GLYPHS[name] ? `<span class="k-g k-g-${name}">${GLYPHS[name]}</span>` : '');

// "Ⓑ Cancel": a label with its glyph in front
const labelHtml = (label, g) => `${glyph(g)}<span>${esc(label)}</span>`;

// ── per-element key handlers ────────────────────────────────────────────────
// kit.onKey(el, fn): while el has the focus, fn(action) sees each button press
// first and returns true to keep it (a toggle keeps left/right, a spinner
// up/down). Used by the kit's own toggles and spinners; apps can use it too.
const keyHandlers = new WeakMap();
export const onKey = (el, fn) => keyHandlers.set(el, fn);

// ── geometry ────────────────────────────────────────────────────────────────
// Layout boxes in the native px of `root`, ignoring transforms (the screens sit
// under a 3D transform, so client rects would be skewed) but minus scrolling.
function boxIn(el, root) {
  let x = 0;
  let y = 0;
  let n = el;
  while (n && n !== root) {
    x += n.offsetLeft;
    y += n.offsetTop;
    const p = n.offsetParent;
    for (let a = n.parentElement; a && a !== p; a = a.parentElement) {
      x -= a.scrollLeft;
      y -= a.scrollTop;
    }
    if (p && p !== root) {
      x -= p.scrollLeft;
      y -= p.scrollTop;
    }
    if (!p || !root.contains(p)) break;
    n = p;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}
// el's top relative to the content of the scroller it sits in
function topWithin(el, scroller) {
  let y = 0;
  for (let n = el; n && n !== scroller; n = n.offsetParent) {
    y += n.offsetTop;
    if (!scroller.contains(n.offsetParent)) break;
  }
  return y;
}
// keep el fully visible inside its .k-scroll (if any), with a little margin
function reveal(el, root, smooth = true) {
  const sc = el.closest('.k-scroll');
  if (!sc || !root.contains(sc)) return;
  const y = topWithin(el, sc);
  const m = 4;
  let to = sc.scrollTop;
  if (y - m < sc.scrollTop) to = y - m;
  else if (y + el.offsetHeight + m > sc.scrollTop + sc.clientHeight) to = y + el.offsetHeight + m - sc.clientHeight;
  if (to !== sc.scrollTop) sc.scrollTo({ top: Math.max(0, to), behavior: smooth ? 'smooth' : 'auto' });
}

// ── Nav: D-pad focus over a set of items ──────────────────────────────────────
// Items are the elements matching opts.items (default [data-focus]) inside
// root, re-queried on every move so re-rendering is fine. Arrow keys move
// spatially to the nearest item that way, A clicks the focused item (with the
// press animation), a click or tap on an item focuses and activates it, and a
// mouse hover focuses it. Give items a stable data-focus value and the focus
// survives a re-render.
//   opts.cursor      'ring' (green, default) | 'bracket' | 'outline' | 'mint' | 'orange' | 'none'
//                    (per item: set data-cursor yourself)
//   opts.initial     index, data-focus value or element to start on
//   opts.onFocus(el) called when the focus moves (upper-screen help text…)
//   opts.onActivate(el, event)  called on click / tap / A
//   opts.hover       false to stop mouse hover moving the focus
class Nav {
  constructor(ui, root, opts = {}) {
    this.ui = ui;
    this.root = root;
    this.opts = { items: '[data-focus]', cursor: 'ring', hover: true, initial: 0, ...opts };
    this.el = null;
    this.key = null;
    this.off = [];
    const on = (type, fn) => {
      root.addEventListener(type, fn);
      this.off.push(() => root.removeEventListener(type, fn));
    };
    on('click', (e) => {
      const el = this.itemFrom(e.target);
      if (!el || this.isDisabled(el)) return;
      this.focus(el, { scroll: false });
      this.opts.onActivate?.(el, e);
    });
    // only a mouse that actually moves: Chrome also fires pointerover when the
    // page changes under a resting pointer, which would steal the D-pad's focus
    on('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || !this.opts.hover || (!e.movementX && !e.movementY)) return;
      const el = this.itemFrom(e.target);
      if (el && el !== this.el && !this.isDisabled(el)) {
        this.focus(el, { scroll: false });
        ui.cursor(true);
      }
    });
    this.focus(this.opts.initial, { scroll: false });
  }
  itemFrom(t) {
    const el = t.closest?.(this.opts.items);
    return el && this.owns(el) ? el : null;
  }
  // an open dialog's buttons belong to the dialog's nav, not the page's
  owns(el) {
    return this.root.contains(el) && el.closest('.k-dim') === this.root.closest('.k-dim');
  }
  isDisabled(el) {
    return el.disabled || el.classList.contains('is-disabled');
  }
  items() {
    return [...this.root.querySelectorAll(this.opts.items)].filter(
      (el) => this.owns(el) && (el.offsetParent !== null || el.getClientRects().length),
    );
  }
  // the focused element, re-found by its data-focus value after a re-render
  current() {
    if (this.el && this.el.isConnected) return this.el;
    if (this.key != null) {
      const el = this.items().find((i) => i.dataset.focus === this.key);
      if (el) return this.focus(el, { scroll: false, silent: true });
    }
    return this.focus(0, { scroll: false });
  }
  focus(target, { scroll = true, silent = false } = {}) {
    const items = this.items();
    let el = target;
    if (typeof target === 'number') el = items[target] || items[0];
    else if (typeof target === 'string') el = items.find((i) => i.dataset.focus === target) || items[0];
    if (!el) return null;
    if (this.el && this.el !== el) this.el.classList.remove('is-focus');
    const moved = el !== this.el;
    this.el = el;
    this.key = el.dataset.focus ?? null;
    el.classList.add('is-focus');
    if (!el.dataset.cursor && this.opts.cursor !== 'none') el.dataset.cursor = this.opts.cursor;
    if (scroll) reveal(el, this.root);
    if (moved && !silent) this.opts.onFocus?.(el);
    return el;
  }
  // nearest item in that direction: distance along it plus twice the sideways offset
  move(dir) {
    const cur = this.current();
    if (!cur) return false;
    const a = boxIn(cur, this.root);
    const ax = a.x + a.w / 2;
    const ay = a.y + a.h / 2;
    let best = null;
    let bestScore = Infinity;
    for (const el of this.items()) {
      if (el === cur || this.isDisabled(el)) continue;
      const b = boxIn(el, this.root);
      const bx = b.x + b.w / 2;
      const by = b.y + b.h / 2;
      let along;
      let side;
      if (dir === 'down') {
        if (b.y < a.y + a.h - 2 && by <= ay + 2) continue;
        along = by - ay;
        side = Math.abs(bx - ax);
      } else if (dir === 'up') {
        if (b.y + b.h > a.y + 2 && by >= ay - 2) continue;
        along = ay - by;
        side = Math.abs(bx - ax);
      } else if (dir === 'right') {
        if (b.x < a.x + a.w - 2 && bx <= ax + 2) continue;
        along = bx - ax;
        side = Math.abs(by - ay);
      } else {
        if (b.x + b.w > a.x + 2 && bx >= ax - 2) continue;
        along = ax - bx;
        side = Math.abs(by - ay);
      }
      if (along <= 0) continue;
      const score = along + side * 2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (!best) return false;
    this.focus(best);
    return true;
  }
  activate() {
    const el = this.current();
    if (!el || this.isDisabled(el)) return false;
    this.ui.press(el, () => el.click());
    return true;
  }
  input(action) {
    const el = this.current();
    const h = el && keyHandlers.get(el);
    if (h && h(action)) return true;
    if (DIRS.includes(action)) return this.move(action);
    if (action === 'a') return this.activate();
    return false;
  }
  destroy() {
    this.off.forEach((f) => f());
    this.el?.classList.remove('is-focus');
  }
}

// ── Scroller: a .k-scroll viewport bound to a drawn scroll bar ───────────────
// bar: an empty element with class k-sbar (Settings style) or "k-sbar k-home"
// (HOME style). Position and size it in CSS; the scroller fills it in.
class Scroller {
  constructor(ui, viewport, bar, { step = 40 } = {}) {
    this.vp = viewport;
    this.bar = bar;
    this.step = step;
    bar.innerHTML = '<button type="button" class="k-sbar-up" aria-label="Scroll up"></button><div class="k-sbar-track"><div class="k-sbar-thumb"></div></div><button type="button" class="k-sbar-down" aria-label="Scroll down"></button>';
    this.track = bar.querySelector('.k-sbar-track');
    this.thumb = bar.querySelector('.k-sbar-thumb');
    this.home = bar.classList.contains('k-home');
    const sync = () => this.sync();
    ui.on(viewport, 'scroll', sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(viewport);
    if (viewport.firstElementChild) ro.observe(viewport.firstElementChild);
    ui.cleanup(() => ro.disconnect());

    // arrow caps: one step per press, repeating while held
    for (const [sel, dir] of [
      ['.k-sbar-up', -1],
      ['.k-sbar-down', 1],
    ]) {
      const btn = bar.querySelector(sel);
      let hold = 0;
      const stop = () => clearInterval(hold);
      ui.on(btn, 'pointerdown', (e) => {
        e.preventDefault();
        this.by(dir);
        stop();
        let n = 0;
        hold = setInterval(() => n++ > 2 && this.by(dir, false), 110);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => ui.on(btn, t, stop));
      ui.cleanup(stop);
    }
    // the track pages; the thumb drags
    ui.on(this.track, 'pointerdown', (e) => {
      if (e.target === this.thumb) return;
      const r = this.thumb.getBoundingClientRect();
      viewport.scrollBy({ top: (e.clientY < r.top ? -1 : 1) * viewport.clientHeight * 0.9, behavior: 'smooth' });
    });
    ui.on(this.thumb, 'pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.thumb.setPointerCapture(e.pointerId);
      // client px → native px, measured now because the screen is transformed
      const k = this.thumb.offsetHeight / Math.max(1, this.thumb.getBoundingClientRect().height);
      const y0 = e.clientY;
      const s0 = viewport.scrollTop;
      const room = this.track.clientHeight - this.thumb.offsetHeight;
      const max = viewport.scrollHeight - viewport.clientHeight;
      const move = (ev) => {
        viewport.scrollTop = s0 + ((ev.clientY - y0) * k * max) / Math.max(1, room);
      };
      const up = () => {
        this.thumb.removeEventListener('pointermove', move);
        this.thumb.removeEventListener('pointerup', up);
        this.thumb.removeEventListener('pointercancel', up);
      };
      this.thumb.addEventListener('pointermove', move);
      this.thumb.addEventListener('pointerup', up);
      this.thumb.addEventListener('pointercancel', up);
    });
    sync();
  }
  by(dir, smooth = true) {
    this.vp.scrollBy({ top: dir * this.step, behavior: smooth ? 'smooth' : 'auto' });
  }
  sync() {
    const { vp, track, thumb } = this;
    const max = vp.scrollHeight - vp.clientHeight;
    const room = track.clientHeight;
    this.bar.classList.toggle('is-idle', max <= 1);
    thumb.style.visibility = max <= 1 ? 'hidden' : '';
    const h = this.home ? 48 : Math.max(16, Math.round((room * vp.clientHeight) / Math.max(1, vp.scrollHeight)));
    if (!this.home) thumb.style.height = `${h}px`;
    thumb.style.top = `${max > 0 ? Math.round(((room - h) * vp.scrollTop) / max) : 0}px`;
  }
}

// ── UI: one per app launch ──────────────────────────────────────────────────
export class UI {
  constructor({ top, bottom, onClose }) {
    this.top = top;
    this.bottom = bottom;
    this.onClose = onClose;
    this.disposers = [];
    this.navObj = null;
    this.modal = null;
    this.app = null; // the object mount() returned, if any
    this.barSpec = null;
    this.keyScroll = null;
    this.padFn = null;
    this.escHome = false; // see os.escIsHome
  }

  // ── lifecycle helpers: all undone by destroy() ──
  on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    this.disposers.push(() => target.removeEventListener(type, fn, opts));
  }
  every(ms, fn) {
    const id = setInterval(fn, ms);
    this.disposers.push(() => clearInterval(id));
    return id;
  }
  after(ms, fn) {
    const id = setTimeout(fn, ms);
    this.disposers.push(() => clearTimeout(id));
    return id;
  }
  cleanup(fn) {
    this.disposers.push(fn);
  }
  destroy() {
    this.padFn = null;
    this.navObj?.destroy();
    this.disposers.splice(0).forEach((f) => f());
    this.modal = null;
  }
  // leave the app (back to the home menu)
  close() {
    this.onClose?.();
  }

  // Show or hide the selection cursor on both screens. The nav turns it on
  // when the D-pad is used or the mouse hovers, and off when a finger taps.
  cursor(on) {
    for (const s of [this.top, this.bottom]) s.classList.toggle('k-cursor-on', on);
  }

  // Press animation, then the action (A on a focused item, B on the bar).
  press(el, fn) {
    el.classList.add('is-pressed');
    setTimeout(() => {
      el.classList.remove('is-pressed');
      fn();
    }, 90);
  }

  // ── focus ──
  // ui.nav(root, opts) → Nav. One nav is active at a time; a new one replaces
  // the last (call it again after swapping a page). See the Nav class above.
  nav(root, opts) {
    this.navObj?.destroy();
    this.navObj = new Nav(this, root, opts);
    return this.navObj;
  }

  // ── bottom bar ──
  // ui.bar(type, items) draws a bottom bar on the touch screen, replacing the
  // last one; ui.bar(null) removes it.
  //   type  'slabs'  System Settings tabs: items[0] left, items[1] right
  //                  (or set side: 'l' | 'r')
  //         'close'  System Settings full-width "Close" with the X box
  //         'light'  HOME light segmented bar; cells split evenly or by width
  //         'arch'   Friend List / Download Play arched "Close"
  //         'flat'   Notifications flat dark bar
  //         'sage'   Activity Log sage bar
  //   item  { label, glyph ('a'|'b'|'x'|'y'|'close'|'home'), key ('a'|'b'),
  //           onPress (fn or 'close'), disabled, dark (light bar: the dark
  //           Close cell), on (light bar: shown pressed in), width (px), side }
  // Returns { el, buttons, set(i, { label, glyph, disabled, on }) }.
  // B presses the item with key 'b'; with no such item B leaves the app.
  bar(type, items = []) {
    this.bottom.querySelector(':scope > .k-bar')?.remove();
    this.barSpec = null;
    if (!type) return null;
    const el = document.createElement('div');
    el.className = `k-bar k-bar-${type}${this.barShown ? '' : ' k-bar-in'}`;
    this.barShown = true;
    items = items.map((it) => ({ ...it }));
    if ((type === 'close' || type === 'arch') && items.length === 0) items = [{ label: 'Close' }];
    if (type === 'close' || type === 'arch') {
      items[0].glyph ??= 'close';
      items[0].key ??= 'b';
      items[0].onPress ??= 'close';
    }
    // cell positions for the segmented bars
    const fixed = items.reduce((s, it) => s + (it.width || 0), 0);
    const flex = items.filter((it) => !it.width).length;
    let x = 0;
    el.innerHTML = items
      .map((it, i) => {
        let cls = 'k-b';
        let style = '';
        if (type === 'slabs') {
          const side = it.side || (i === 0 ? 'l' : 'r');
          cls += ` k-slab k-${side}`;
        } else if (type !== 'close' && type !== 'arch') {
          const w = it.width || Math.round((320 - fixed) / flex);
          const width = i === items.length - 1 ? 320 - x : w;
          style = `left:${x}px;width:${width}px`;
          x += width;
        }
        if (it.dark) cls += ' k-dark';
        if (it.on) cls += ' is-on';
        if (it.disabled) cls += ' is-disabled';
        return `<button type="button" class="${cls}" style="${style}" data-i="${i}">${labelHtml(it.label, it.glyph)}</button>`;
      })
      .join('');
    const buttons = [...el.children];
    el.addEventListener('click', (e) => {
      const b = e.target.closest('.k-b');
      if (!b || b.classList.contains('is-disabled') || this.modal) return;
      this.runBar(items[Number(b.dataset.i)]);
    });
    this.bottom.appendChild(el);
    this.barSpec = { items, buttons };
    return {
      el,
      buttons,
      set: (i, patch) => {
        Object.assign(items[i], patch);
        const b = buttons[i];
        if ('label' in patch || 'glyph' in patch) b.innerHTML = labelHtml(items[i].label, items[i].glyph);
        if ('disabled' in patch) b.classList.toggle('is-disabled', !!patch.disabled);
        if ('on' in patch) b.classList.toggle('is-on', !!patch.on);
      },
    };
  }
  runBar(item) {
    if (item.onPress === 'close') this.close();
    else item.onPress?.();
  }

  // ── dialogs (spec 1.9) ──
  // ui.dialog({ text | html, buttons, skin, cancel, focus }) → Promise<index>,
  // or -1 when cancelled with B and no button is the cancel button.
  //   skin     'settings' (gold buttons, default) | 'home' (white, use glyphs)
  //   buttons  [{ label, glyph }] left to right; default Cancel / OK
  //   cancel   index B presses (default 0); focus: index A starts on (last)
  // The dialog dims the whole touch screen and takes every button press until
  // it closes.
  dialog({ text = '', html, buttons, skin = 'settings', cancel = 0, focus } = {}) {
    buttons ??= skin === 'home' ? [{ label: 'Cancel', glyph: 'b' }, { label: 'OK', glyph: 'a' }] : [{ label: 'Cancel' }, { label: 'OK' }];
    return new Promise((resolve) => {
      const dim = document.createElement('div');
      dim.className = 'k-dim';
      const btnCls = skin === 'settings' ? 'k-b k-gold' : 'k-b';
      dim.innerHTML = `
        <div class="k-dialog k-${skin}" role="alertdialog">
          <div class="k-dialog-text">${html ?? esc(text)}</div>
          <div class="k-dialog-btns">${buttons
            .map((b, i) => `<button type="button" class="${btnCls}" data-focus="${i}">${labelHtml(b.label, b.glyph)}</button>`)
            .join('')}</div>
        </div>`;
      this.bottom.appendChild(dim);
      const box = dim.firstElementChild;
      const prevCursor = this.bottom.classList.contains('k-cursor-on');
      const nav = new Nav(this, box, {
        initial: focus ?? buttons.length - 1,
        onActivate: (el) => finish(Number(el.dataset.focus)),
      });
      let done = false;
      const finish = (i) => {
        if (done) return;
        done = true;
        this.modal = null;
        nav.destroy();
        dim.classList.add('is-closing');
        setTimeout(() => dim.remove(), 100);
        this.cursor(prevCursor);
        resolve(i);
      };
      this.modal = {
        input: (action) => {
          if (action === 'b') {
            if (cancel >= 0 && buttons[cancel]) {
              const el = box.querySelectorAll('.k-b')[cancel];
              this.press(el, () => finish(cancel));
            } else finish(-1);
          } else if (DIRS.includes(action) || action === 'a') {
            if (action !== 'a') this.cursor(true);
            nav.input(action);
          }
          return true;
        },
      };
      this.cleanup(() => finish(-1));
    });
  }

  // ── lists ──
  // ui.scroller(viewport, bar, { step, keys }) binds a .k-scroll viewport to a
  // drawn scroll bar (see Scroller). keys (default true): up/down that no nav
  // item takes scroll this list by `step`.
  scroller(viewport, bar, opts = {}) {
    const s = new Scroller(this, viewport, bar, opts);
    if (opts.keys !== false) this.keyScroll = s;
    return s;
  }

  // ── upper-screen status bar (spec 1.2) ──
  // ui.status(container, { net }) adds the status bar and keeps its clock
  // ticking. net: the "Internet" pill (default true).
  status(container, { net = true } = {}) {
    const el = document.createElement('div');
    el.className = 'k-status';
    el.innerHTML = `
      <svg class="k-sig" viewBox="0 0 20 14" aria-hidden="true">
        <rect x="0" y="9" width="2.6" height="3" fill="#2aa0d8"/><rect x="0" y="5" width="2.6" height="2.6" fill="#2aa0d8"/>
        <rect x="5" y="8" width="3" height="5" fill="#2aa0d8"/><rect x="10" y="5" width="3" height="8" fill="#2aa0d8"/>
        <rect x="15" y="1" width="3" height="12" fill="#2aa0d8"/></svg>
      ${net ? '<span class="k-net">Internet</span>' : ''}
      <span class="k-clock"></span>
      <span class="k-batt"></span>`;
    container.appendChild(el);
    const clock = el.querySelector('.k-clock');
    const pad = (n) => String(n).padStart(2, '0');
    const tick = () => {
      const d = new Date();
      clock.innerHTML = `${d.getMonth() + 1}/${d.getDate()} (${DAYS[d.getDay()]})  ${pad(d.getHours())}<i>:</i>${pad(d.getMinutes())}`;
    };
    tick();
    this.every(10000, tick);
    return el;
  }

  // ── controls ──
  // ui.toggle(el, { options, value, onChange, steps }) turns el into the
  // segmented Yes/No toggle (spec 1.8), or with steps: true the number
  // selector. el gets data-focus if it has none, so the nav reaches it;
  // left/right change the value while it has the focus, A steps it.
  // Returns { get(), set(i) }.
  toggle(el, { options = ['No', 'Yes'], value = 0, onChange, steps = false } = {}) {
    el.classList.add('k-toggle');
    if (steps) el.classList.add('k-steps');
    if (el.dataset.focus == null) el.dataset.focus = el.id || 'toggle';
    el.setAttribute('role', 'radiogroup');
    el.innerHTML = options.map((o, i) => `<span class="k-opt" data-i="${i}" role="radio">${esc(o)}</span>`).join('');
    let v = value;
    const paint = () =>
      el.querySelectorAll('.k-opt').forEach((c, i) => {
        c.classList.toggle('is-on', i === v);
        c.setAttribute('aria-checked', String(i === v));
      });
    const set = (i, fire = true) => {
      i = Math.max(0, Math.min(options.length - 1, i));
      if (i === v) return;
      v = i;
      paint();
      if (fire) onChange?.(v);
    };
    this.on(el, 'click', (e) => {
      const c = e.target.closest('.k-opt');
      if (c) set(Number(c.dataset.i));
    });
    onKey(el, (action) => {
      if (action === 'left') set(v - 1);
      else if (action === 'right') set(v + 1);
      else if (action === 'a') set(options.length === 2 ? 1 - v : (v + 1) % options.length);
      else return false;
      return true;
    });
    paint();
    return { get: () => v, set: (i) => set(i, false) };
  }

  // ui.spinner(el, { value, min, max, step, format, caption, onChange }) turns
  // el into an up/down spinner (spec 1.8): cream arrow tiles above and below a
  // big value. up/down change it while it has the focus. Returns { get, set }.
  spinner(el, { value = 0, min = 0, max = 9, step = 1, format = String, caption = '', onChange } = {}) {
    el.classList.add('k-spin');
    if (el.dataset.focus == null) el.dataset.focus = el.id || 'spin';
    el.dataset.cursor ||= 'none';
    el.innerHTML = `
      <button type="button" class="k-btn k-cream k-spin-btn k-up" aria-label="Increase"></button>
      <div class="k-spin-val"></div>
      <button type="button" class="k-btn k-cream k-spin-btn k-down" aria-label="Decrease"></button>
      ${caption ? `<div class="k-spin-cap">${esc(caption)}</div>` : ''}`;
    const val = el.querySelector('.k-spin-val');
    let v = value;
    const paint = () => (val.textContent = format(v));
    const set = (n, fire = true) => {
      n = Math.max(min, Math.min(max, Math.round(n / step) * step));
      if (n === v) return;
      v = n;
      paint();
      if (fire) onChange?.(v);
    };
    this.on(el.querySelector('.k-up'), 'click', () => set(v + step));
    this.on(el.querySelector('.k-down'), 'click', () => set(v - step));
    onKey(el, (action) => {
      if (action === 'up') this.press(el.querySelector('.k-up'), () => set(v + step));
      else if (action === 'down') this.press(el.querySelector('.k-down'), () => set(v - step));
      else return action === 'a';
      return true;
    });
    paint();
    return { get: () => v, set: (n) => set(n, false) };
  }

  // ── held buttons (a game) ──
  // ui.pad(fn) hands the console's buttons to the app as held state: fn(button,
  // down) on every press and release of up/down/left/right, a, b, x, y, l, r,
  // start and select, from the keyboard, the console's own buttons and the
  // app's touch controls (ui.hold). While a pad is set, those presses don't go
  // through input(), only HOME does, and two fingers no longer pinch-zoom (they
  // are playing). ui.pad(null) gives the buttons back.
  pad(fn) {
    this.padFn = fn || null;
  }
  hold(button, down) {
    this.padFn?.(button, down);
  }

  // ── input from os.js ──
  // Returns true when something in the app took the button press.
  input(action) {
    if (this.modal) return this.modal.input(action);
    if (this.app?.input?.(action)) return true;
    if (DIRS.includes(action)) this.cursor(true);
    if (this.navObj?.input(action)) return true;
    if (this.barSpec) {
      const i = this.barSpec.items.findIndex((it) => it.key === action && !it.disabled);
      if (i >= 0) {
        this.press(this.barSpec.buttons[i], () => this.runBar(this.barSpec.items[i]));
        return true;
      }
    }
    if (this.keyScroll && (action === 'up' || action === 'down')) {
      this.keyScroll.by(action === 'up' ? -1 : 1);
      return true;
    }
    // a direction with nowhere to go still belongs to the app
    return DIRS.includes(action);
  }

  // a tap hides the cursor again, as on the hardware
  watchPointer() {
    const hide = (e) => {
      if (e.pointerType !== 'mouse') this.cursor(false);
    };
    this.on(this.bottom, 'pointerdown', hide);
    this.on(this.top, 'pointerdown', hide);
  }
}

export const kit = { glyph, onKey, UI };
