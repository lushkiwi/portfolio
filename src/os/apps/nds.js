// DS Player: play your own Nintendo DS games on the console (the shared player
// is player.js; the emulator, nds-emu.js).
//
// Playing, the console is a DS, the way a 3DS plays DS games: the DS's upper
// screen fills the upper LCD's height at 1.25× (its 256×192 is 320×240 of the
// 400×240, between black bars) and its touch screen fills the touch screen
// exactly (256×192 at 1.25× is 320×240). Tap or drag on it with a finger or the
// mouse. The console's buttons (or the keyboard) are the DS's: D-pad or Circle
// Pad, A B X Y, L R, Start, Select. HOME suspends the game into HOME's menu
// (save states, restart, the game keys).
import { esc } from '../ui.js';
import { player } from './player.js';
import { openShelf } from './player-store.js';
import { start, W, H } from './nds-emu.js';
import './nds.css';

// a DS game card, front on: the clipped corner, a label well and the grip
const CARD =
  '<svg viewBox="0 0 48 48" aria-hidden="true">' +
  '<path d="M9 4h24l7 7v31a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="currentColor"/>' +
  '<rect x="11" y="9" width="25" height="24" rx="2" fill="var(--label, #fff)" opacity=".92"/>' +
  '<path d="M13 38h22M13 41h22" stroke="var(--ridge, #0003)" stroke-width="1.6" stroke-linecap="round"/></svg>';

export const mount = player({
  id: 'nds',
  name: 'DS Player',
  // DS cards go up to 512 MB
  shelf: openShelf('ds-player', { extensions: ['.nds'], maxRom: 512 * 1024 * 1024 }),
  exts: '.nds',
  typeHelp: 'Use a .nds file.',
  welcome: {
    title: 'Bring your own games',
    text: 'Add a Nintendo DS game from this device. It runs right here in your browser, both screens and touch, and is never uploaded.',
  },
  cart: CARD,
  buttons: ['up', 'down', 'left', 'right', 'a', 'b', 'x', 'y', 'l', 'r', 'start', 'select'],
  maxSave: 16 * 1024 * 1024, // the biggest DS saves are 8 MB
  touchHint: 'Tap the touch screen to touch. HOME: save states and more',
  screen: (meta) => `<canvas class="gb-screen nd-top" width="${W}" height="${H}" aria-label="${esc(meta.name)}"></canvas>`,
  start: ({ top, bottom, ...opts }) => start({ top: top.querySelector('.nd-top'), bottom: bottom.querySelector('.nd-touch'), ...opts }),
  view,
});

function view({ bottom, ui, live, game }) {
  bottom.innerHTML = `
    <div class="k-layer gb-black"></div>
    <canvas class="nd-touch" width="${W}" height="${H}" aria-label="Touch screen"></canvas>`;
  ui.nav(bottom, { items: '.none', cursor: 'none' });

  // the stylus: one finger (or the mouse) at a time, in the DS's own pixels
  const screen = bottom.querySelector('.nd-touch');
  let finger = null;
  const at = (e) => {
    // offsetX/Y are in the canvas's own layout px (320×240), whatever the 3D
    // transform the screens sit under
    const x = (e.offsetX / screen.clientWidth) * W;
    const y = (e.offsetY / screen.clientHeight) * H;
    return [x, y];
  };
  const touch = (phase, e) => game()?.touch(phase, ...at(e));
  ui.on(screen, 'pointerdown', (e) => {
    if (!live() || finger !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    finger = e.pointerId;
    try {
      screen.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is already gone */
    }
    game()?.audio();
    touch('down', e);
  });
  ui.on(screen, 'pointermove', (e) => {
    if (e.pointerId === finger) touch('move', e);
  });
  const lift = (e) => {
    if (e.pointerId !== finger) return;
    finger = null;
    touch('up', e);
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) ui.on(screen, type, lift);
  ui.on(screen, 'contextmenu', (e) => e.preventDefault());

  // the game lets go of the touch itself when it pauses
  return { lift: () => (finger = null) };
}
