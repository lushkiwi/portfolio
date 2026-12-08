// 3DS Player: play your own 3DS games (the shared player is player.js; the
// emulator, n3ds-emu.js). A game plays on a second 3DS, in another colour, that
// slides in beside this one (handhelds.js, play.js): both of its screens at
// 1.5× (as this 3DS draws its own), its own buttons, Circle Pad and touch
// screen, or the keyboard.
import { esc } from '../ui.js';
import { player } from './player.js';
import { openShelf } from './player-store.js';
import { start, check, unsupported, BUTTONS, W, H, TOUCH_W } from './n3ds-emu.js';
import './n3ds.css';

// a 3DS game card, front on: the DS card's shape with the tab on its top edge
const CARD =
  '<svg viewBox="0 0 48 48" aria-hidden="true">' +
  '<path d="M9 5h20v-1.6a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1V5h2l2 2v35a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" fill="currentColor"/>' +
  '<rect x="11" y="9" width="26" height="24" rx="2" fill="var(--label, #fff)" opacity=".92"/>' +
  '<path d="M13 38h22M13 41h22" stroke="var(--ridge, #0003)" stroke-width="1.6" stroke-linecap="round"/></svg>';

export const mount = player({
  id: 'n3ds',
  name: '3DS Player',
  short: '3DS',
  device: 'second 3DS',
  // the biggest 3DS cards are 4 GB
  shelf: openShelf('3ds-player', {
    extensions: ['.3ds', '.cci', '.cxi', '.app', '.3dsx', '.elf'],
    maxRom: 4.5 * 1024 ** 3,
    large: true,
    check,
  }),
  exts: '.3ds · .cci · .3dsx',
  typeHelp: 'Use a decrypted .3ds, .cci or .cxi, or a .3dsx homebrew.',
  welcome: {
    title: 'Bring your own games',
    text: 'Add a decrypted 3DS game or homebrew. It plays on a second 3DS right here in your browser, and is never uploaded.',
  },
  cart: CARD,
  buttons: BUTTONS,
  saves: false, // the emulator keeps them (n3ds-emu.js)
  unsupported,
  touchHint: 'Tap the 3DS’s buttons and Circle Pad to play, and its lower screen to touch',
  screens: (meta) => ({
    top: `<canvas class="n3-frame" width="${W}" height="${H * 2}" aria-label="${esc(meta.name)}"></canvas>`,
    bottom: `<canvas class="n3-touch" width="${TOUCH_W}" height="${H}" aria-label="Touch screen"></canvas>`,
  }),
  start,
  attach,
});

// The stylus: one finger (or the mouse) at a time on the lower screen, in the
// 3DS's own pixels.
function attach({ bottom, game, live, on }) {
  const screen = bottom.querySelector('.n3-touch');
  let finger = null;
  // offsetX/Y are in the canvas's own layout px (480×360), whatever the 3D
  // transform the screen sits under
  const at = (e) => [(e.offsetX / screen.clientWidth) * TOUCH_W, (e.offsetY / screen.clientHeight) * H];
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

  return {
    lift() {
      if (finger === null) return;
      finger = null;
      game()?.touch('up', 0, 0);
    },
  };
}
