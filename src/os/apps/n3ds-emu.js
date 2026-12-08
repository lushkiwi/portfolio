// The emulator behind the 3DS Player: Azahar, compiled to WebAssembly by the
// web-3ds project (github.com/lushkiwi/web-3ds; azahar.js is its page-side
// API, copied from there). Like the other players it all runs here in the
// browser; nothing is streamed, and the game is read from this device's
// storage a piece at a time, never whole.
//
// The engine is self-hosted under /emu/3ds (see public/emu/README.md) and only
// downloaded when a 3DS game is first started. It runs in a worker with
// threads of its own, which need SharedArrayBuffer, so the page must be
// cross-origin isolated (server/index.mjs, vite.config.js).
//
// It draws both screens with WebGL into one canvas, 400×480: the upper screen
// on top, the touch screen centred under it. That canvas sits in the console's
// upper screen, showing only its top half; after each new frame the touch
// screen's part is copied onto a canvas of its own in the lower screen.
//
// In-game saves aren't handed over like the GBA's and the DS's: the engine
// keeps them itself, in this browser's IndexedDB, and so it does its save
// states (the player uses its first slot).
import { Engine, BIT, STATUS, isSupported } from './azahar.js';

export const W = 400; // the upper screen; the touch screen is 320×240
export const H = 240;
export const TOUCH_W = 320;

const base = () => new URL(`${import.meta.env.BASE_URL}emu/3ds/`, location.href).href;
const PAD = { cup: [0, 1], cdown: [0, -1], cleft: [-1, 0], cright: [1, 0] };
export const BUTTONS = ['up', 'down', 'left', 'right', 'cup', 'cdown', 'cleft', 'cright', 'a', 'b', 'x', 'y', 'l', 'r', 'start', 'select'];

// Why this browser can't run it, in words for the player, or ''.
let support = null;
export function unsupported() {
  if (support === null) {
    const problems = isSupported();
    support = !problems.length
      ? ''
      : problems.some((p) => /isolated|SharedArrayBuffer/.test(p))
        ? 'This browser can’t run the 3DS emulator: it needs Chrome, Edge or Firefox, on a computer.'
        : problems.some((p) => /WebGL2/.test(p))
          ? 'The 3DS emulator needs WebGL 2. Turn on hardware acceleration in your browser’s settings, then reload.'
          : 'This browser can’t run the 3DS emulator. Try Chrome or Edge on a computer.';
  }
  return support;
}

// The core's messages, made into something a player can act on.
const HINTS = [
  [/encrypted|must be decrypted/i, 'This dump is encrypted. Dump it again decrypted (GodMode9’s “Decrypt” option does it).'],
  [/ROM metadata|unrecognized file format|invalid format|obtain loader/i, 'It doesn’t look like a 3DS game the emulator can read. Use a decrypted .3ds, .cci or .cxi, or a .3dsx homebrew.'],
  [/GBA Virtual Console/i, 'GBA Virtual Console titles aren’t supported.'],
  [/system archive|shared font/i, 'It needs system files from a real console, which aren’t included.'],
  [/WebGL2/i, 'Turn on hardware acceleration in your browser’s settings.'],
  [/memory/i, 'The browser couldn’t set aside the memory the emulator needs. Close other tabs and try again.'],
  [/fetch|network|import|load/i, 'Check your connection (the emulator downloads the first time it’s used) and try again.'],
];
const explain = (message) => HINTS.find(([re]) => re.test(message))?.[1] || 'The emulator stopped while starting it. Try again, or try another dump of the game.';

// What a file is, before it's added: a reason it can't be played, or ''.
export function check(file) {
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (ext === '.cia') return 'a .cia is an installer, not a game the emulator can start. Use a decrypted .3ds, .cci or .cxi dump instead.';
  if (['.zip', '.7z', '.rar'].includes(ext)) return 'archives aren’t supported. Take the game file out of it first.';
  if (['.nds', '.gba', '.gb', '.gbc'].includes(ext)) return 'that’s a game for an older handheld. Add it in the GBA Player or the DS Player.';
  return '';
}

// One engine at a time: the next waits for the last to save and stop, as each
// takes a gigabyte of memory.
let lastExit = Promise.resolve();

// start({ top, bottom, rom, fileName, signal }) → a Game. top holds the
// engine's canvas, bottom the touch screen's; rom is the game's Blob.
export async function start({ top, bottom, rom, fileName, signal }) {
  await lastExit;
  if (signal?.aborted) throw new Error('aborted');
  const frame = top.querySelector('canvas');
  const touch = bottom.querySelector('canvas');
  const engine = new Engine({ base: base() });
  const stop = () => engine.worker?.terminate();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    // a File, as the engine wants a name; it wraps the stored Blob, no copy
    await engine.boot(new File([rom], fileName), { canvas: frame });
  } catch (err) {
    stop();
    if (signal?.aborted) throw new Error('aborted');
    throw Object.assign(new Error('start'), { explain: explain(String(err?.message || err)) });
  } finally {
    signal?.removeEventListener('abort', stop);
  }
  if (signal?.aborted) {
    stop();
    throw new Error('aborted');
  }
  return new Game(engine, frame, touch, top);
}

class Game {
  constructor(engine, frame, touch, top) {
    this.e = engine;
    this.frame = frame;
    this.touchCtx = touch.getContext('2d');
    this.top = top;
    this.down = new Map(); // button → how many things hold it
    this.paused = false;
    this.over = false;
    this.seen = -1;
    this.syncedAt = performance.now();
    engine.addEventListener('error', (e) => this.fail(e.detail?.message));
    const draw = () => {
      if (this.over) return;
      this.raf = requestAnimationFrame(draw);
      if (this.paused) return;
      if (this.e.status === STATUS.ERROR) return this.fail(this.e.lastMessage());
      const n = this.e.frames;
      if (n === this.seen) return;
      this.seen = n;
      // the touch screen: 320×240 from the middle of the lower half
      const { width: w, height: h } = this.frame;
      try {
        this.touchCtx.drawImage(this.frame, w * 0.1, h / 2, w * 0.8, h / 2, 0, 0, TOUCH_W, H);
      } catch {
        /* no frame yet */
      }
    };
    this.raf = requestAnimationFrame(draw);
  }

  // the core stopped: say so on the upper screen
  fail(message) {
    if (this.failed || this.over) return;
    this.failed = true;
    this.top.insertAdjacentHTML('beforeend', '<div class="n3-stopped"><p><b>The game stopped.</b></p><p></p></div>');
    this.top.querySelector('.n3-stopped p:last-child').textContent = explain(String(message || ''));
  }

  // held buttons: counted, so a key and a finger on the same button both
  // have to let go before the game sees it released
  hold(button, down) {
    if (this.over || !(button in BIT || button in PAD)) return;
    const n = this.down.get(button) || 0;
    this.down.set(button, Math.max(0, n + (down ? 1 : -1)));
    this.send();
  }
  send() {
    let buttons = 0;
    let lx = 0;
    let ly = 0;
    for (const [b, n] of this.down) {
      if (!n) continue;
      if (b in PAD) {
        lx += PAD[b][0];
        ly += PAD[b][1];
      } else buttons |= 1 << BIT[b];
    }
    // a diagonal is as far as a straight push, as the real pad's is
    const len = Math.hypot(lx, ly) || 1;
    this.e.setInput({ buttons, lx: lx / len, ly: ly / len });
  }
  releaseAll() {
    if (this.over) return;
    this.down.clear();
    this.send();
    this.e.touch(0, 0, false);
  }

  // The stylus. x, y in the touch screen's own 320×240 px; phase is down,
  // move or up.
  touch(phase, x, y) {
    if (this.over) return;
    this.e.touch(Math.min(TOUCH_W - 1, Math.max(0, x)), Math.min(H - 1, Math.max(0, y)), phase !== 'up');
  }

  pause() {
    if (this.over || this.paused) return;
    this.releaseAll();
    this.paused = true;
    this.e.setPaused(true);
    this.sound('suspend');
  }
  resume() {
    if (this.over || !this.paused) return;
    this.paused = false;
    this.e.setPaused(false);
    this.sound('resume');
  }
  // the audio context's own suspend or resume, which fail quietly once it's
  // closed (a game closing while one is still on its way)
  sound(how) {
    this.e.audio?.ctx[how]().catch(() => {});
  }
  // no restart: the engine can't reset, so play.js starts the game over

  // Browsers only let sound start after a tap or key press, so each press
  // during play nudges it on. The first makes the audio worklet.
  audio(how = 'resume') {
    if (this.over) return;
    if (how === 'suspend') this.sound('suspend');
    else if (!this.paused) this.e.enableAudio().catch(() => {});
  }

  // The engine keeps the in-game saves itself, and writes them to this
  // browser's storage every ten seconds. This makes it write them now as the
  // game stops or closes; there's never a save to hand back.
  takeSave({ final = false } = {}) {
    if (this.over) return null;
    if (final || this.paused || performance.now() - this.syncedAt > 10000) {
      this.syncedAt = performance.now();
      this.e.sync();
    }
    return null;
  }
  knownSave() {}

  // The state goes in the engine's first slot; the shelf keeps a marker and
  // the picture for the cartridge's label.
  async saveState() {
    await this.e.saveState(1);
    const shot = document.createElement('canvas');
    shot.width = W;
    shot.height = H;
    const { width: w, height: h } = this.frame;
    shot.getContext('2d').drawImage(this.frame, 0, 0, w, h / 2, 0, 0, W, H);
    const thumb = await new Promise((resolve) => shot.toBlob(resolve, 'image/png'));
    return { state: new Blob(['3ds slot 1'], { type: 'text/plain' }), thumb };
  }
  async loadState() {
    this.releaseAll();
    await this.e.loadState(1);
  }

  // Saves written first (a few seconds at most), then the engine and its
  // gigabyte of memory go.
  exit() {
    if (this.over) return;
    this.releaseAll();
    this.over = true;
    cancelAnimationFrame(this.raf);
    const e = this.e;
    e.setPaused(true);
    lastExit = Promise.race([e.command('sync-saves').catch(() => {}), new Promise((r) => setTimeout(r, 3000))]).then(() => {
      e.audio?.ctx.close().catch(() => {});
      e.worker?.terminate();
    });
  }
}
