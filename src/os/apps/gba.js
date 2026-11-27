// GBA Player: play your own Game Boy Advance games on the console (the shared
// player is player.js; the emulator, gba-emu.js).
//
// Playing, the game fills the upper screen at 1.5× (the GBA's 240×160 is
// 360×240 of the 400×240 LCD), and the touch screen becomes the handheld's
// face: shoulder buttons, a D-pad, A and B, Start and Select, over a toolbar
// (Close · Save state · Load state · Suspend · Restart).
import { glyph } from '../kit.js';
import { esc } from '../ui.js';
import { player, ICON } from './player.js';
import { openShelf } from './player-store.js';
import { start } from './gba-emu.js';
import './gba.css';

// a cartridge, front on: the notch, the ridges and a label well
const CART =
  '<svg viewBox="0 0 48 48" aria-hidden="true">' +
  '<path d="M9 5h30a3 3 0 0 1 3 3v35a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a3 3 0 0 1 3-3z" fill="currentColor"/>' +
  '<rect x="11" y="13" width="26" height="22" rx="2" fill="var(--label, #fff)" opacity=".92"/>' +
  '<path d="M14 8h20" stroke="var(--ridge, #0003)" stroke-width="2" stroke-linecap="round"/></svg>';

export const mount = player({
  id: 'gba',
  name: 'GBA Player',
  // GBA carts top out at 32 MB; leave room
  shelf: openShelf('gba-player', { extensions: ['.gba', '.gb', '.gbc'], maxRom: 64 * 1024 * 1024 }),
  exts: '.gba · .gb · .gbc',
  typeHelp: 'Use a .gba, .gb or .gbc file.',
  welcome: {
    title: 'Bring your own games',
    text: 'Add a Game Boy Advance game from this device. It runs right here in your browser and is never uploaded. In-game saves are kept here too.',
  },
  cart: CART,
  buttons: ['up', 'down', 'left', 'right', 'a', 'b', 'l', 'r', 'start', 'select'],
  maxSave: 1024 * 1024, // GBA saves are 128 KB at most
  screen: (meta) => `<canvas class="gb-screen" width="720" height="480" aria-label="${esc(meta.name)}"></canvas>`,
  start: ({ top, ...opts }) => start({ canvas: top.querySelector('.gb-screen'), ...opts }),
  view,
});

// the touch screen is the handheld's face; data-pad is what a finger on it
// holds, data-show what lights up while that button is held any way
function view({ bottom, ui, meta, act, live, hasState }) {
  const cell = (dirs) => `<i data-pad="${dirs}"></i>`;
  bottom.innerHTML = `
    <div class="k-layer gb-face"></div>
    <div class="gb-pad">
      <div class="gb-sh gb-sh-l" data-pad="l" data-show="l"><span>L</span></div>
      <div class="gb-sh gb-sh-r" data-pad="r" data-show="r"><span>R</span></div>
      <p class="gb-title">${esc(meta.name)}</p>
      <div class="gb-dpad">
        <div class="gb-cross">
          <span class="gb-arm gb-u" data-show="up"></span><span class="gb-arm gb-d" data-show="down"></span>
          <span class="gb-arm gb-l" data-show="left"></span><span class="gb-arm gb-r" data-show="right"></span>
        </div>
        <div class="gb-cells">
          ${cell('up left')}${cell('up')}${cell('up right')}
          ${cell('left')}<i></i>${cell('right')}
          ${cell('down left')}${cell('down')}${cell('down right')}
        </div>
      </div>
      <div class="gb-btn gb-b" data-pad="b" data-show="b"><span>B</span></div>
      <div class="gb-btn gb-a" data-pad="a" data-show="a"><span>A</span></div>
      <div class="gb-pill gb-select" data-pad="select" data-show="select"><i></i><span>Select</span></div>
      <div class="gb-pill gb-start" data-pad="start" data-show="start"><i></i><span>Start</span></div>
    </div>
    <div class="gb-tools">
      <button type="button" class="gb-t" data-act="close" aria-label="Close">${glyph('close')}</button>
      <button type="button" class="gb-t" data-act="save" aria-label="Save state">${ICON.save}<span>Save</span></button>
      <button type="button" class="gb-t" data-act="load" aria-label="Load state">${ICON.load}<span>Load</span></button>
      <button type="button" class="gb-t" data-act="pause" aria-label="Suspend">${ICON.pause}</button>
      <button type="button" class="gb-t" data-act="restart" aria-label="Restart">${ICON.restart}</button>
    </div>`;
  ui.nav(bottom.querySelector('.gb-tools'), { items: '.none', cursor: 'none' });

  // fingers on the face: each pointer holds whatever it's over, and a thumb
  // can roll across the D-pad or from B to A without lifting
  const pad = bottom.querySelector('.gb-pad');
  const fingers = new Map(); // pointerId → { el, buttons }
  const zoneAt = (x, y) => {
    const el = document.elementFromPoint(x, y)?.closest?.('[data-pad]');
    return el && pad.contains(el) ? el : null;
  };
  const setFinger = (id, el) => {
    const was = fingers.get(id);
    if (was?.el === el) return;
    was?.buttons.forEach((b) => ui.hold(b, false));
    const buttons = el ? el.dataset.pad.split(' ') : [];
    buttons.forEach((b) => ui.hold(b, true));
    if (el) fingers.set(id, { el, buttons });
    else fingers.delete(id);
  };
  const lift = (e) => setFinger(e.pointerId, null);
  ui.on(pad, 'pointerdown', (e) => {
    if (!live() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    try {
      pad.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is already gone */
    }
    setFinger(e.pointerId, zoneAt(e.clientX, e.clientY));
  });
  ui.on(pad, 'pointermove', (e) => {
    if (fingers.has(e.pointerId)) setFinger(e.pointerId, zoneAt(e.clientX, e.clientY));
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) ui.on(pad, type, lift);
  ui.on(pad, 'contextmenu', (e) => e.preventDefault());

  const tools = bottom.querySelector('.gb-tools');
  ui.on(tools, 'click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el && !el.classList.contains('is-disabled')) act(el.dataset.act);
  });

  return {
    lift: () => [...fingers.keys()].forEach((id) => setFinger(id, null)),
    suspend: (on) => (tools.hidden = on),
    paint: () => bottom.querySelector('[data-act="load"]')?.classList.toggle('is-disabled', !hasState()),
  };
}
