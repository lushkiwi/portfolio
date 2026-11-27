// DS Player: play your own Nintendo DS games (the shared player is player.js;
// the emulator, nds-emu.js). A game plays on a DS Lite that slides in beside
// the 3DS (handhelds.js, play.js): both of its screens, at 1.25× (256×192 is
// 320×240 layout px), its own buttons or the keyboard, and a finger or the
// mouse on its touch screen as the stylus.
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
  short: 'DS',
  device: 'DS Lite',
  // DS cards go up to 512 MB
  shelf: openShelf('ds-player', { extensions: ['.nds'], maxRom: 512 * 1024 * 1024 }),
  exts: '.nds',
  typeHelp: 'Use a .nds file.',
  welcome: {
    title: 'Bring your own games',
    text: 'Add a Nintendo DS game from this device. It plays on a DS Lite right here in your browser, both screens and touch, and is never uploaded.',
  },
  cart: CARD,
  buttons: ['up', 'down', 'left', 'right', 'a', 'b', 'x', 'y', 'l', 'r', 'start', 'select'],
  maxSave: 16 * 1024 * 1024, // the biggest DS saves are 8 MB
  touchHint: 'Tap the DS Lite’s buttons to play, and its lower screen to touch',
  screens: (meta) => ({
    top: `<canvas class="nd-screen" width="${W}" height="${H}" aria-label="${esc(meta.name)}"></canvas>`,
    bottom: `<canvas class="nd-screen nd-touch" width="${W}" height="${H}" aria-label="Touch screen"></canvas>`,
  }),
  start: ({ top, bottom, ...opts }) => start({ top: top.querySelector('canvas'), bottom: bottom.querySelector('canvas'), ...opts }),
  attach,
});

// The stylus: one finger (or the mouse) at a time on the lower screen, in the
// DS's own pixels.
function attach({ bottom, game, live, on }) {
  const screen = bottom.querySelector('.nd-touch');
  let finger = null;
  // offsetX/Y are in the canvas's own layout px (320×240), whatever the 3D
  // transform the screen sits under
  const at = (e) => [(e.offsetX / screen.clientWidth) * W, (e.offsetY / screen.clientHeight) * H];
  const touch = (phase, e) => game()?.touch(phase, ...at(e));
  on(screen, 'pointerdown', (e) => {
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
  on(screen, 'pointermove', (e) => {
    if (e.pointerId === finger) touch('move', e);
  });
  const lift = (e) => {
    if (e.pointerId !== finger) return;
    finger = null;
    touch('up', e);
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(screen, type, lift);
  on(screen, 'contextmenu', (e) => e.preventDefault());

  // the window lost the pointer, or the game is about to pause: lift the stylus
  return {
    lift() {
      if (finger === null) return;
      finger = null;
      game()?.touch('up', 0, 0);
    },
  };
}
