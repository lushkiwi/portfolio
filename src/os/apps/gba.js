// GBA Player: play your own Game Boy Advance games (the shared player is
// player.js; the emulator, gba-emu.js). A game plays on a Game Boy Advance
// that slides in beside the 3DS (handhelds.js, play.js): the game fills its
// screen, and its own buttons, or the keyboard, play it.
import { esc } from '../ui.js';
import { player } from './player.js';
import { openShelf } from './player-store.js';
import { start } from './gba-emu.js';

// a cartridge, front on: the notch, the ridges and a label well
const CART =
  '<svg viewBox="0 0 48 48" aria-hidden="true">' +
  '<path d="M9 5h30a3 3 0 0 1 3 3v35a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a3 3 0 0 1 3-3z" fill="currentColor"/>' +
  '<rect x="11" y="13" width="26" height="22" rx="2" fill="var(--label, #fff)" opacity=".92"/>' +
  '<path d="M14 8h20" stroke="var(--ridge, #0003)" stroke-width="2" stroke-linecap="round"/></svg>';

export const mount = player({
  id: 'gba',
  name: 'GBA Player',
  short: 'GBA',
  device: 'Game Boy Advance',
  // GBA carts top out at 32 MB; leave room
  shelf: openShelf('gba-player', { extensions: ['.gba', '.gb', '.gbc'], maxRom: 64 * 1024 * 1024 }),
  exts: '.gba · .gb · .gbc',
  typeHelp: 'Use a .gba, .gb or .gbc file.',
  welcome: {
    title: 'Bring your own games',
    text: 'Add a Game Boy Advance game from this device. It plays on a Game Boy Advance right here in your browser and is never uploaded. In-game saves are kept here too.',
  },
  cart: CART,
  buttons: ['up', 'down', 'left', 'right', 'a', 'b', 'l', 'r', 'start', 'select'],
  maxSave: 1024 * 1024, // GBA saves are 128 KB at most
  touchHint: 'Tap the buttons on the Game Boy Advance to play',
  boot: true, // a start-up screen as it comes on (play.js)
  // the GBA's 240×160 at 3× (it's drawn at 360×240 layout px)
  screens: (meta) => ({ top: `<canvas class="hh-gba-game" width="720" height="480" aria-label="${esc(meta.name)}"></canvas>` }),
  start: ({ top, ...opts }) => start({ canvas: top.querySelector('canvas'), ...opts }),
});
