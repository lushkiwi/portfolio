// The emulator behind the GBA Player: mGBA's libretro core inside RetroArch,
// compiled to WebAssembly, driven through Nostalgist. It all runs here in the
// browser, on this device; nothing is streamed and the ROM is never uploaded.
//
// The core is self-hosted under /emu (see public/emu/README.md) and is only
// downloaded when a game is first started, along with Nostalgist itself. It is
// a single-threaded build, so the page needs no cross-origin isolation (which
// would break the live site the Draft Predictor app frames).

// The console's buttons → the keys RetroArch's player 1 is bound to (its own
// defaults, which no RetroArch hotkey shares). Nostalgist presses a button by
// sending its bound key straight to RetroArch's handlers, never as a DOM event,
// so the page's key handling never sees these. RetroArch listens for real keys
// only on its canvas, and the canvas never keeps the focus (see start), so the
// page's own keys (main.js) are the only way in: X on the keyboard can't also
// reach RetroArch as its A.
const BINDS = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  a: 'x',
  b: 'z',
  l: 'q',
  r: 'w',
  start: 'enter',
  select: 'rshift',
};
export const BUTTONS = Object.keys(BINDS);

// the GBA's 240×160 at 3×: drawn at 360×240 on the upper screen, which os.js
// scales a further 1.5×, so this is about one canvas px per device px
const SIZE = { width: 720, height: 480 };

const asset = (file) => new URL(`${import.meta.env.BASE_URL}emu/${file}`, location.href).href;

const retroarchConfig = {
  ...Object.fromEntries(Object.entries(BINDS).map(([button, key]) => [`input_player1_${button}`, key])),
  // RetroArch's own menu and hotkeys stay out of the way
  input_menu_toggle: 'nul',
  input_enable_hotkey: 'nul',
  // crisp pixels, no on-screen messages from RetroArch itself
  video_smooth: false,
  video_font_enable: false,
  menu_enable_widgets: false,
  notification_show_autoconfig: false,
  notification_show_remap_load: false,
  notification_show_config_override_load: false,
  notification_show_set_initial_disk: false,
  notification_show_fast_forward: false,
  // the player saves states itself, one per game, with a thumbnail
  savestate_auto_load: false,
  savestate_auto_save: false,
  savestate_thumbnail_enable: true,
  // keep running if the page loses focus (the player pauses it itself)
  pause_nonactive: false,
};

// start({ canvas, rom, fileName, sram }) → a Game. rom is a Blob; sram, the
// game's battery save to start from, if it has one.
export async function start({ canvas, rom, fileName, sram, signal }) {
  // RetroArch focuses its canvas to listen for keys there; the page keeps the
  // keyboard (see BINDS), so the focus is handed straight back
  canvas.tabIndex = -1;
  canvas.addEventListener('focus', () => canvas.blur());
  const { Nostalgist } = await import('nostalgist');
  const nostalgist = await Nostalgist.launch({
    core: 'mgba',
    element: canvas,
    rom: { fileName, fileContent: rom },
    ...(sram ? { sram } : {}),
    sramType: 'srm',
    respondToGlobalEvents: false,
    size: SIZE,
    style: { width: '360px', height: '240px', backgroundColor: '#000', imageRendering: 'pixelated' },
    retroarchConfig,
    resolveCoreJs: () => asset('mgba_libretro.js'),
    resolveCoreWasm: () => asset('mgba_libretro.wasm'),
    signal,
  });
  return new Game(nostalgist);
}

class Game {
  constructor(nostalgist) {
    this.n = nostalgist;
    this.down = new Map(); // button → how many things hold it
    this.lastSave = null;
    this.paused = false;
    this.over = false;
  }

  // held buttons: counted, so a key and a finger on the same button both
  // have to let go before the game sees it released
  hold(button, down) {
    if (this.over || !BINDS[button]) return;
    const n = this.down.get(button) || 0;
    const next = Math.max(0, n + (down ? 1 : -1));
    this.down.set(button, next);
    if (n === 0 && next > 0) this.n.pressDown(button);
    else if (n > 0 && next === 0) this.n.pressUp(button);
  }
  releaseAll() {
    for (const [button, n] of this.down) if (n > 0) this.n.pressUp(button);
    this.down.clear();
  }

  pause() {
    if (this.over || this.paused) return;
    this.releaseAll();
    this.paused = true;
    this.n.pause();
    this.audio('suspend');
  }
  resume() {
    if (this.over || !this.paused) return;
    this.paused = false;
    this.n.resume();
    this.audio('resume');
  }
  restart() {
    if (this.over) return;
    this.releaseAll();
    this.paused = false;
    this.n.restart();
  }

  // Browsers only let sound start from a tap or key press, and the emulator
  // starts after a download, so each press during play nudges the audio on.
  audio(how = 'resume') {
    try {
      const ctx = this.n.getEmscriptenAL()?.currentCtx?.audioCtx;
      if (ctx && (how === 'suspend' ? ctx.state === 'running' : ctx.state === 'suspended')) ctx[how]();
    } catch {
      /* no audio context yet */
    }
  }

  // The battery save as it is right now, or null when the game has none (or
  // it hasn't changed since the last call). RetroArch writes the cart's save
  // memory to its in-memory file system on request; it's read straight back.
  takeSave({ force = false } = {}) {
    if (this.over) return null;
    try {
      const emulator = this.n.getEmulator();
      emulator.callCommand('_cmd_savefiles');
      const FS = this.n.getEmscriptenFS();
      const path = emulator.sramFilePath;
      if (!FS.analyzePath(path).exists) return null;
      const bytes = FS.readFile(path);
      if (!bytes.length) return null;
      if (!force && this.lastSave && same(bytes, this.lastSave)) return null;
      this.lastSave = bytes.slice();
      return new Blob([bytes], { type: 'application/octet-stream' });
    } catch {
      return null;
    }
  }
  // what the game was started with counts as already saved
  knownSave(bytes) {
    this.lastSave = bytes;
  }

  async saveState() {
    const { state, thumbnail } = await this.n.saveState();
    return { state, thumb: thumbnail || null };
  }
  async loadState(blob) {
    this.releaseAll();
    await this.n.loadState(blob);
  }

  exit() {
    if (this.over) return;
    this.over = true;
    try {
      this.n.exit({ removeCanvas: false });
    } catch {
      /* already gone */
    }
  }
}

function same(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
