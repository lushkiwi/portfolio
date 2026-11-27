// The emulator behind the DS Player: melonDS's libretro core inside RetroArch,
// compiled to WebAssembly by the EmulatorJS project. Like the GBA Player, it
// all runs here in the browser; nothing is streamed and the ROM never leaves
// the device.
//
// The core is self-hosted under /emu (see public/emu/README.md) and only
// downloaded when a DS game is first started. It is a single-threaded build,
// so the page needs no cross-origin isolation.
//
// RetroArch draws both DS screens, one above the other, into a canvas of its
// own that sits off the page. After every frame they're copied onto two small
// canvases, one per screen of the console, and taps on the touch screen are
// handed back to that canvas as the mouse presses RetroArch listens for.

// libretro's joypad ids (RETRO_DEVICE_ID_JOYPAD_*)
const IDS = { b: 0, y: 1, select: 2, start: 3, up: 4, down: 5, left: 6, right: 7, a: 8, x: 9, l: 10, r: 11 };
export const BUTTONS = Object.keys(IDS);

export const W = 256; // each DS screen is 256×192
export const H = 192;

const asset = (file) => new URL(`${import.meta.env.BASE_URL}emu/${file}`, location.href).href;

// RetroArch's own settings. Saves go straight into /data/saves (not a folder
// per core), so the game's save file is always at a known path.
const RETROARCH_CFG = {
  savefile_directory: '/data/saves',
  savestate_directory: '/data/states',
  system_directory: '/data/system',
  sort_savefiles_enable: false,
  sort_savefiles_by_content_enable: false,
  sort_savestates_enable: false,
  video_smooth: false,
  video_vsync: true,
  video_font_enable: false,
  menu_enable_widgets: false,
  fps_show: false,
  audio_latency: 64,
  pause_nonactive: false,
  input_menu_toggle: 'nul',
  input_enable_hotkey: 'nul',
  savestate_auto_load: false,
  savestate_auto_save: false,
};
// melonDS's: absolute touches (not a mouse-driven cursor), the two screens
// stacked with no gap, straight into the game (no firmware menu). With no DS
// BIOS files given, melonDS uses its own free replacement.
const CORE_OPTIONS = {
  melonds_touch_mode: 'Touch',
  melonds_screen_layout: 'Top/Bottom',
  melonds_screen_gap: '0',
  melonds_boot_directly: 'enabled',
  melonds_console_mode: 'DS',
};
const cfg = (o) =>
  Object.entries(o)
    .map(([k, v]) => `${k} = "${v}"\n`)
    .join('');

// the runtime's script defines window.EJS_Runtime; it's loaded once per page
let runtime = null;
function loadRuntime(signal) {
  runtime ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = asset('melonds_libretro.js');
    s.onload = () => (typeof window.EJS_Runtime === 'function' ? resolve(window.EJS_Runtime) : reject(new Error('runtime')));
    s.onerror = () => reject(new Error('download'));
    document.head.appendChild(s);
  });
  runtime.catch(() => (runtime = null));
  return Promise.race([
    runtime,
    new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })),
  ]);
}

function mkdirs(FS, path) {
  let at = '';
  for (const part of path.split('/').slice(1, -1)) {
    at += `/${part}`;
    try {
      FS.mkdir(at);
    } catch {
      /* already there */
    }
  }
}

// start({ top, bottom, rom, fileName, sram, signal }) → a Game. top and bottom
// are the console's two screen canvases (256×192 each); rom is a Blob; sram
// the game's save to start from, if it has one.
export async function start({ top, bottom, rom, fileName, sram, signal }) {
  const EJS_Runtime = await loadRuntime(signal);
  const bytes = new Uint8Array(await rom.arrayBuffer());
  if (signal?.aborted) throw new Error('aborted');

  // RetroArch's canvas, off the page at the DS's own size: 256×384, both
  // screens. Its key listeners go on `parent`, which never has the focus, so
  // only the page's own keys (main.js) reach the game.
  const holder = document.createElement('div');
  holder.className = 'nd-emu';
  holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;height:${H * 2}px;overflow:hidden;pointer-events:none;opacity:0`;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `display:block;width:${W}px;height:${H * 2}px`;
  canvas.tabIndex = -1;
  holder.appendChild(canvas);
  document.body.appendChild(holder);

  const base = fileName.replace(/\.[^.]+$/, '');
  const tops = top.getContext('2d');
  const bottoms = bottom.getContext('2d');
  let Module;
  try {
    Module = await EJS_Runtime({
      noInitialRun: true,
      arguments: [],
      preRun: [],
      postRun: [],
      canvas,
      parent: holder,
      callbacks: {
        // melonDS asks where its options file goes as it starts
        setupCoreSettingFile: (path) => {
          mkdirs(Module.FS, path);
          Module.FS.writeFile(path, cfg(CORE_OPTIONS));
        },
      },
      print: () => {},
      printErr: () => {},
      locateFile: (file) => asset(file),
      getSavExt: () => '.sav',
      // right after each frame, while it's still in the canvas: copy the two
      // screens out to the console's
      postMainLoop: () => {
        const c = Module?.canvas;
        if (!c?.width) return;
        const h = c.height / 2;
        tops.drawImage(c, 0, 0, c.width, h, 0, 0, W, H);
        bottoms.drawImage(c, 0, h, c.width, h, 0, 0, W, H);
      },
    });
    if (signal?.aborted) throw new Error('aborted');
    const { FS } = Module;
    mkdirs(FS, '/home/web_user/.config/retroarch/retroarch.cfg');
    FS.writeFile('/home/web_user/.config/retroarch/retroarch.cfg', cfg(RETROARCH_CFG));
    for (const dir of ['/data/saves/', '/data/states/', '/data/system/']) mkdirs(FS, dir);
    if (sram) FS.writeFile(`/data/saves/${base}.sav`, new Uint8Array(await sram.arrayBuffer()));
    FS.writeFile(`/${fileName}`, bytes);
    Module.callMain([`/${fileName}`]);
    Module.resumeMainLoop?.();
    // the core has its own copy of the game now
    try {
      FS.unlink(`/${fileName}`);
    } catch {
      /* fine */
    }
  } catch (err) {
    holder.remove();
    try {
      Module?.abort?.();
    } catch {
      /* it's stopping, that's all */
    }
    throw err;
  }
  return new Game(Module, holder, top, `/data/saves/${base}.sav`);
}

class Game {
  constructor(Module, holder, top, savePath) {
    this.M = Module;
    this.holder = holder;
    this.top = top;
    this.savePath = savePath;
    const fn = (name, ret, args) => Module.cwrap(name, ret, args);
    this.f = {
      input: fn('simulate_input', null, ['number', 'number', 'number']),
      loop: fn('toggleMainLoop', null, ['number']),
      restart: fn('system_restart', '', []),
      stateInfo: fn('save_state_info', 'string', []),
      loadState: fn('load_state', 'number', ['string', 'number']),
    };
    this.down = new Map(); // button → how many things hold it
    this.lastSave = null;
    this.paused = false;
    this.over = false;
    this.touching = false;
  }

  // held buttons: counted, so a key and a finger on the same button both
  // have to let go before the game sees it released
  hold(button, down) {
    if (this.over || !(button in IDS)) return;
    const n = this.down.get(button) || 0;
    const next = Math.max(0, n + (down ? 1 : -1));
    this.down.set(button, next);
    if (n === 0 && next > 0) this.f.input(0, IDS[button], 1);
    else if (n > 0 && next === 0) this.f.input(0, IDS[button], 0);
  }
  releaseAll() {
    if (this.over) return;
    for (const [button, n] of this.down) if (n > 0) this.f.input(0, IDS[button], 0);
    this.down.clear();
    if (this.touching) this.touch('up', 0, 0);
  }

  // The stylus. x, y in the touch screen's own 256×192 px; phase is down, move
  // or up. RetroArch reads the mouse over its canvas (in device px, so the
  // offset is divided by the pixel ratio) as a pointer on its bottom half.
  touch(phase, x, y) {
    if (this.over || (phase !== 'down' && !this.touching)) return;
    this.touching = phase !== 'up';
    const c = this.M.canvas;
    const r = c.getBoundingClientRect();
    const k = window.devicePixelRatio || 1;
    const px = Math.min(W - 0.5, Math.max(0, x));
    const py = Math.min(H - 0.5, Math.max(0, y));
    const at = { clientX: r.left + ((px / W) * r.width) / k, clientY: r.top + (((H + py) / (H * 2)) * r.height) / k };
    const send = (type) =>
      c.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, ...at }));
    if (phase === 'down') send('mousemove');
    send(phase === 'down' ? 'mousedown' : phase === 'up' ? 'mouseup' : 'mousemove');
  }

  pause() {
    if (this.over || this.paused) return;
    this.releaseAll();
    this.paused = true;
    this.f.loop(0);
    this.audio('suspend');
  }
  resume() {
    if (this.over || !this.paused) return;
    this.paused = false;
    this.f.loop(1);
    this.audio('resume');
  }
  restart() {
    if (this.over) return;
    this.releaseAll();
    this.f.restart();
  }

  // Browsers only let sound start from a tap or key press, so each press
  // during play nudges the audio on.
  audio(how = 'resume') {
    try {
      const ctx = this.M.AL?.currentCtx?.audioCtx;
      if (ctx && (how === 'suspend' ? ctx.state === 'running' : ctx.state === 'suspended')) ctx[how]();
    } catch {
      /* no audio context yet */
    }
  }

  // The game's save as it is right now, or null when it has none (or it hasn't
  // changed since the last call). melonDS writes it to its file itself, two
  // seconds after the game last wrote to it. `final` makes it write now: a
  // reset flushes it, which is fine when the game is about to close anyway.
  takeSave({ force = false, final = false } = {}) {
    if (this.over) return null;
    try {
      if (final) this.f.restart();
      const { FS } = this.M;
      if (!FS.analyzePath(this.savePath).exists) return null;
      const bytes = FS.readFile(this.savePath);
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
    const [size, at, ok] = this.f.stateInfo().split('|');
    if (ok !== '1') throw new Error(size || 'state');
    const state = new Blob([this.M.HEAPU8.slice(+at, +at + +size)], { type: 'application/octet-stream' });
    const thumb = await new Promise((resolve) => this.top.toBlob(resolve, 'image/png'));
    return { state, thumb };
  }
  // RetroArch reads the file on its next frame (which may be after a resume),
  // so it stays until the next load replaces it
  async loadState(blob) {
    this.releaseAll();
    this.M.FS.writeFile('/game.state', new Uint8Array(await blob.arrayBuffer()));
    this.f.loadState('/game.state', 0);
  }

  exit() {
    if (this.over) return;
    this.releaseAll();
    this.over = true;
    try {
      this.f.loop(0);
    } catch {
      /* already stopped */
    }
    this.M.postMainLoop = null;
    try {
      this.M.AL?.currentCtx?.audioCtx?.close();
    } catch {
      /* no audio */
    }
    this.holder.remove();
    try {
      this.M.abort();
    } catch {
      /* abort() throws by design: it's how the runtime stops */
    }
  }
}

function same(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
