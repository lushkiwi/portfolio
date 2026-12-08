// Game keys: which keyboard key holds which console button while a game is
// playing (main.js reads them; the game players' Controls pane changes them).
// Each player keeps its own set, remembered in this browser; the one in use
// is the one for the console in front (useKeys, from play.js).
//
// A set maps key → button, where a key is KeyboardEvent.key, with letters in
// lower case (keyOf). Esc always leaves the game (back to the 3DS), so it
// can't be bound.

const DEFAULTS = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  z: 'a',
  ' ': 'a',
  x: 'b',
  c: 'x',
  v: 'y',
  a: 'l',
  s: 'r',
  Enter: 'start',
  Shift: 'select',
};
// A 3DS game moves with the Circle Pad, so there the arrows work it, and
// I J K L the D-pad.
const PROFILE_DEFAULTS = {
  n3ds: {
    ArrowUp: 'cup',
    ArrowDown: 'cdown',
    ArrowLeft: 'cleft',
    ArrowRight: 'cright',
    i: 'up',
    k: 'down',
    j: 'left',
    l: 'right',
    z: 'a',
    ' ': 'a',
    x: 'b',
    c: 'x',
    v: 'y',
    a: 'l',
    s: 'r',
    Enter: 'start',
    Shift: 'select',
  },
};
export const RESERVED = new Set(['Escape', 'Tab', 'Meta', 'Control', 'Alt', 'CapsLock', 'OS', 'ContextMenu']);
const store = (profile) => `console.keys.${profile}`;

export const keyOf = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);

// the defaults for a console with these buttons
const defaultsFor = (profile, buttons) =>
  Object.fromEntries(Object.entries(PROFILE_DEFAULTS[profile] || DEFAULTS).filter(([, b]) => buttons.includes(b)));

const sets = new Map(); // profile → { buttons, map }
let current = DEFAULTS;
let active = null; // the profile whose keys are in use

function load(profile, buttons) {
  if (sets.has(profile)) return sets.get(profile);
  let map = null;
  try {
    map = JSON.parse(localStorage.getItem(store(profile)) || 'null');
  } catch {
    /* unreadable or blocked: the defaults */
  }
  const valid = map && typeof map === 'object' && Object.values(map).every((b) => buttons.includes(b));
  const set = { buttons, map: valid ? map : defaultsFor(profile, buttons) };
  sets.set(profile, set);
  return set;
}
function save(profile) {
  try {
    localStorage.setItem(store(profile), JSON.stringify(sets.get(profile).map));
  } catch {
    /* storage unavailable: the keys just won't be remembered */
  }
}

// keys(profile, buttons) → the console's keys, for the Controls pane:
//   { forButton(b) → [key…], bind(b, key), reset(), isDefault() }
export function keys(profile, buttons) {
  const set = load(profile, buttons);
  return {
    forButton: (b) => Object.keys(set.map).filter((k) => set.map[k] === b),
    // one key per button once you choose it: the key leaves any other button
    bind(b, key) {
      const map = Object.fromEntries(Object.entries(set.map).filter(([k, v]) => k !== key && v !== b));
      map[key] = b;
      set.map = map;
      save(profile);
      if (active === profile) current = map;
    },
    reset() {
      set.map = defaultsFor(profile, buttons);
      save(profile);
      if (active === profile) current = set.map;
    },
    isDefault: () => JSON.stringify(set.map) === JSON.stringify(defaultsFor(profile, buttons)),
  };
}

// a player starting a game makes its keys the ones in use
export function useKeys(profile, buttons) {
  active = profile;
  current = load(profile, buttons).map;
}

// main.js: the button a key holds right now, if any
export const buttonFor = (key) => current[key] || null;

// how a key is written on screen
const NAMES = { ' ': 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', Shift: 'Shift', Backspace: 'Backspace' };
export const keyName = (key) => NAMES[key] || (key.length === 1 ? key.toUpperCase() : key);

// how each button is named in the Controls pane and the key hint
export const BUTTON_NAME = {
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  a: 'A',
  b: 'B',
  x: 'X',
  y: 'Y',
  l: 'L',
  r: 'R',
  start: 'Start',
  select: 'Select',
  cup: 'Circle Pad up',
  cdown: 'Circle Pad down',
  cleft: 'Circle Pad left',
  cright: 'Circle Pad right',
};
export const HINT_NAME = { a: 'Ⓐ', b: 'Ⓑ', x: 'Ⓧ', y: 'Ⓨ', l: 'L', r: 'R', start: 'Start', select: 'Select' };
const ARROWS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const DIRS = Object.keys(ARROWS);
const PAD_DIRS = ['cup', 'cdown', 'cleft', 'cright'];

// "arrows · Z Ⓐ · X Ⓑ · …", from a console's keys as they're set now
export function keyHint(profile, buttons) {
  const k = keys(profile, buttons);
  const first = (b) => k.forButton(b).map(keyName)[0];
  // the arrows, all four on the D-pad or all four on the Circle Pad
  const on = (set) => set.every((d, i) => k.forButton(d).includes(ARROWS[DIRS[i]]));
  const arrows = on(DIRS) ? DIRS : on(PAD_DIRS) ? PAD_DIRS : null;
  // with the arrows on the Circle Pad, the D-pad's four keys go together ("IJKL D-pad")
  const dpad = arrows === PAD_DIRS && DIRS.every((d) => first(d)?.length === 1) ? ['up', 'left', 'down', 'right'] : null;
  const parts = buttons
    .filter((b) => !arrows?.includes(b) && !dpad?.includes(b) && first(b))
    .map((b) => `${first(b)} ${HINT_NAME[b] || BUTTON_NAME[b]}`);
  return [
    ...(arrows ? [arrows === DIRS ? 'Arrows' : 'Arrows Circle Pad'] : []),
    ...(dpad ? [`${dpad.map(first).join('')} D-pad`] : []),
    ...parts,
  ].join(' · ');
}
