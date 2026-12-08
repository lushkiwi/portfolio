// Playing games on the other handhelds. A game started from the GBA Player or
// the DS Player on the 3DS is played on a console of its own, a GBA or a DS
// Lite, which slides in to take the 3DS's place (main.js moves them; this runs
// the games on them). Going back to the 3DS pauses the game where it is, and
// the switcher at the top of the page brings it back, so a game outlives the
// app that started it and the 3DS can be used in the meantime. One game per
// console, so a GBA game and a DS game can both be waiting.
//
// This also draws the page's own controls for the games: the switcher, the bar
// under a game (back, save and load state, restart, close), and their dialogs
// and notes.
//
// createPlay({ devices, stage, hud }) → play
//   devices   { gba, nds }, from handhelds.js
//   stage     main.js's: { go(id), to, settled(id) } where id is '3ds', 'gba'
//             or 'nds', and settled means that console is in front and has
//             opened (the DS) or come on (the GBA)
// play.games is what the players on the 3DS see (as system.games):
//   current(sysId)   → { meta, loading } | null
//   play(sys, meta)  start a game on its console and slide over to it
//   show(sysId)      slide over to the game already running there
//   close(sysId)     end it (its save is kept first) → Promise
//   subscribe(fn)    fn() whenever a game starts, ends or saves → unsubscribe
// and main.js uses:
//   live(id)         a game is running on that console right now
//   hold(button, down)  a held button for the console in front
//   staged(id)       the stage has set off for id
//   settled(id)      that console has arrived and opened or come on
//   modal            a dialog of ours is up (it has the keyboard)
import { keyHint, useKeys } from './os/keymap.js';
import { esc, when, gameHue } from './os/ui.js';
import { track, once } from './metrics.js';

const svg = (inner) => `<svg viewBox="0 0 20 20" aria-hidden="true">${inner}</svg>`;
const ICON = {
  back: svg('<path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  save: svg(
    '<path d="M3 3h11l3 3v11H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="6" y="3" width="7" height="5" fill="currentColor"/><rect x="6" y="11" width="8" height="6" rx="1" fill="currentColor"/>',
  ),
  load: svg(
    '<path d="M3.5 11v6h13v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 2.5v9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M5.8 8.2 10 12.6l4.2-4.4z" fill="currentColor"/>',
  ),
  restart: svg(
    '<path d="M4.4 7.6A6.4 6.4 0 1 1 3.8 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M2.6 2.6v6.2h6.2z" fill="currentColor"/>',
  ),
  close: svg('<path d="m5 5 10 10M15 5 5 15" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'),
};
const SAVE_EVERY = 4000;
const BOOT_MS = 1700; // the GBA's start-up screen, before its game first runs (handhelds.css)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = () => matchMedia('(pointer: fine)').matches;

export function createPlay({ devices, stage, hud }) {
  const sessions = new Map(); // sysId → session
  const listeners = new Set();
  let modal = null; // { cancel() }
  const emit = () => listeners.forEach((fn) => fn());

  // ── the page's controls ────────────────────────────────────────────────────
  const switcher = el('nav', 'switcher', { 'aria-label': 'Consoles', hidden: '' });
  const bar = el('div', 'gamebar', { hidden: '' });
  bar.innerHTML = `
    <div class="gamebar-row" role="toolbar" aria-label="Game">
      <button type="button" class="gamebar-btn gamebar-back" data-do="back">${ICON.back}<span>Back to 3DS</span></button>
      <button type="button" class="gamebar-btn" data-do="save" title="Save state">${ICON.save}<span>Save state</span></button>
      <button type="button" class="gamebar-btn" data-do="load" title="Load state">${ICON.load}<span>Load state</span></button>
      <button type="button" class="gamebar-btn" data-do="restart" title="Restart">${ICON.restart}<span>Restart</span></button>
      <button type="button" class="gamebar-btn gamebar-close" data-do="close" title="Close game">${ICON.close}<span>Close</span></button>
    </div>
    <p class="gamebar-keys"></p>`;
  const toastEl = el('p', 'hud-toast', { role: 'status', hidden: '' });
  hud.append(switcher, bar, toastEl);

  switcher.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) stage.go(b.dataset.go);
  });
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    const s = sessions.get(stage.to);
    if (!b || b.disabled) return;
    if (b.dataset.do === 'back') return stage.go('3ds');
    if (!s) return;
    // close works while it's still starting; the rest need the game going
    if (b.dataset.do === 'close') return confirmClose(s);
    if (s.game) ({ save: saveState, load: loadState, restart: confirmRestart })[b.dataset.do]?.(s);
  });
  // a click on the bar shouldn't leave the keyboard on it: the keys are the game's
  bar.addEventListener('pointerup', () => document.activeElement?.blur?.());

  function paint() {
    const list = [...sessions.values()];
    switcher.hidden = !list.length;
    const item = (id, label, name, busy) =>
      `<button type="button" class="switcher-item${stage.to === id ? ' is-on' : ''}" data-go="${id}"${stage.to === id ? ' aria-current="true"' : ''}>
        <b>${label}</b>${name ? `<span>${esc(name)}</span>` : ''}${busy ? '<i class="switcher-busy"></i>' : ''}</button>`;
    switcher.innerHTML = item('3ds', '3DS') + list.map((s) => item(s.sys.id, s.sys.short, s.meta.name, s.loading)).join('');

    const s = sessions.get(stage.to);
    bar.hidden = !s;
    if (!s) return;
    for (const b of bar.querySelectorAll('[data-do="save"], [data-do="restart"]')) b.disabled = !s.game;
    bar.querySelector('[data-do="load"]').disabled = !s.game || !s.hasState;
    bar.querySelector('.gamebar-keys').textContent = s.loading
      ? `Starting ${s.meta.name}…`
      : fine()
        ? `Keys: ${keyHint(s.sys.id, s.sys.buttons)} · Esc back to the 3DS`
        : s.sys.touchHint || 'Tap the buttons on the console to play';
  }

  let toastTimer = 0;
  function toast(text, ms = 1800) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    toastEl.classList.remove('is-out');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('is-out'), ms);
  }

  // dialog({ html, buttons: [label…], focus }) → the index chosen; Esc picks 0
  function dialog({ html, buttons, focus = buttons.length - 1 }) {
    modal?.cancel();
    return new Promise((resolve) => {
      const back = el('div', 'hud-modal');
      back.innerHTML = `<div class="hud-dialog" role="alertdialog" aria-modal="true">
        <div class="hud-dialog-text">${html}</div>
        <div class="hud-dialog-btns">${buttons.map((b, i) => `<button type="button" data-i="${i}" class="${i === focus ? 'is-primary' : ''}">${esc(b)}</button>`).join('')}</div>
      </div>`;
      hud.appendChild(back);
      const btns = [...back.querySelectorAll('button')];
      btns[focus]?.focus();
      const done = (i) => {
        window.removeEventListener('keydown', onKey, true);
        back.remove();
        modal = null;
        sync();
        resolve(i);
      };
      // the dialog has the keyboard while it's up
      const onKey = (e) => {
        if (e.key === 'Tab') return;
        e.stopImmediatePropagation();
        const at = btns.indexOf(document.activeElement);
        if (e.key === 'Escape') done(0);
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          btns[(Math.max(0, at) + (e.key === 'ArrowLeft' ? btns.length - 1 : 1)) % btns.length].focus();
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!e.repeat) done(at >= 0 ? at : focus);
        }
      };
      window.addEventListener('keydown', onKey, true);
      back.addEventListener('click', (e) => {
        const b = e.target.closest('[data-i]');
        if (b) done(Number(b.dataset.i));
        else if (e.target === back) done(0);
      });
      modal = { cancel: () => done(0) };
      sync();
    });
  }

  // ── running the games ──────────────────────────────────────────────────────
  // A game runs while its console is in front, open and on, with nothing over
  // it and the page showing; otherwise it waits, paused, with its save kept.
  function sync() {
    for (const s of sessions.values()) {
      if (!s.game) continue;
      const want = stage.to === s.sys.id && s.ready && !modal && !document.hidden;
      if (want && !s.running) {
        s.running = true;
        s.game.resume();
      } else if (!want && s.running) {
        s.running = false;
        s.attach?.lift?.();
        s.game.pause();
        flush(s);
      }
      s.device.setTouch(s.running);
      s.device.screens.top.el.classList.toggle('hh-paused', !s.running && s.ready && stage.to === s.sys.id);
    }
    paint();
  }

  async function start(sys, meta) {
    if (sessions.has(sys.id)) await end(sessions.get(sys.id));
    track(`play/${sys.id}`, `Started a ${sys.id.toUpperCase()} game`);
    const device = devices[sys.id];
    const abort = new AbortController();
    // ready: its console has settled in front, so it may run; booted: the GBA
    // has shown its start-up screen for this game
    const s = { sys, meta, device, game: null, loading: true, running: false, ready: false, booted: false, abort, hasState: false, disposers: [] };
    // settled: its console has first arrived in front and opened or come on
    s.settled = new Promise((resolve) => (s.arrive = resolve));
    sessions.set(sys.id, s);

    // the console's screens: the game's canvases, and a note over the upper one
    const markup = sys.screens(meta);
    for (const [name, screen] of Object.entries(device.screens)) {
      screen.content.innerHTML = `<div class="hh-game">${markup[name] || ''}</div>`;
      screen.el.classList.remove('hh-paused', 'hh-ready', 'hh-lit');
    }
    device.screens.top.content.insertAdjacentHTML(
      'beforeend',
      `<div class="hh-note"><div class="hh-spin"></div><p>Starting ${esc(meta.name)}…</p></div>
       <div class="hh-pause"><p>Paused</p></div>`,
    );
    device.setCart(gameHue(meta.id));
    emit();
    stage.go(sys.id);
    if (stage.settled(sys.id)) light(s); // already in front: no slide to wait for

    const { signal } = abort;
    try {
      const [rom, save, state] = await Promise.all([
        sys.shelf.loadRom(meta.id),
        sys.shelf.getSave(meta.id).catch(() => null),
        sys.shelf.getState(meta.id).catch(() => null),
      ]);
      if (!rom) throw new Error('missing');
      // Starting the emulator holds up the page for a moment (a fifth of a
      // second or so), which would stall the slide and the lid, so it waits
      // until they're done; on the GBA the start-up screen covers it.
      await Promise.race([s.settled, new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))]);
      if (signal.aborted) return;
      const ext = meta.file.slice(meta.file.lastIndexOf('.')).toLowerCase();
      const top = device.screens.top.content.querySelector('.hh-game');
      const bottom = device.screens.bottom?.content.querySelector('.hh-game');
      const game = await sys.start({
        top,
        bottom,
        rom,
        fileName: `game-${meta.id.replace(/[^a-z0-9]/gi, '').slice(0, 12)}${ext}`,
        sram: save?.data,
        signal,
      });
      const known = save?.data ? new Uint8Array(await save.data.arrayBuffer()) : null;
      if (signal.aborted || sessions.get(sys.id) !== s) {
        game.exit();
        return;
      }
      if (known) game.knownSave(known);
      s.game = game;
      s.loading = false;
      s.hasState = !!state;
      s.startedAt = performance.now();
      sys.shelf.touchGame(meta.id).catch(() => {});
      device.screens.top.el.classList.add('hh-ready');
      s.attach = sys.attach?.({
        bottom,
        game: () => s.game,
        live: () => s.running,
        on(target, type, fn, opts) {
          target.addEventListener(type, fn, opts);
          s.disposers.push(() => target.removeEventListener(type, fn, opts));
        },
      });
      // it starts running; sync pauses it straight away if it's not in front
      s.running = true;
      sync();
      if (s.running) game.audio();
      emit();
    } catch (err) {
      if (signal.aborted || sessions.get(sys.id) !== s) return;
      track(`play/${sys.id}/failed-${err?.message === 'missing' ? 'missing' : 'start'}`, `${sys.id.toUpperCase()} game couldn’t start${err?.message === 'missing' ? ': game gone' : ''}`);
      await end(s);
      if (stage.to === sys.id) stage.go('3ds');
      await dialog({
        html: `<p><b>${esc(meta.name)}</b> couldn’t start.</p><p>${
          err?.message === 'missing'
            ? 'It’s no longer on this device.'
            : esc(err?.explain || 'Check your connection (the emulator downloads the first time it’s used) and try again.')
        }</p>`,
        buttons: ['OK'],
      });
    }
  }

  // The in-game save, kept whenever it changes: every few seconds, whenever
  // the game stops, and before it closes (`final`).
  function flush(s, final = false) {
    if (!s.game) return;
    const blob = s.game.takeSave({ final });
    if (!blob) return;
    s.sys.shelf
      .putSave(s.meta.id, blob)
      .then(() => {
        // many games set up their save memory as they boot; that's not a save
        if (s.running && performance.now() - s.startedAt > 10000) toast('Game saved on this device');
        emit();
      })
      .catch(() => {
        once(`play/${s.sys.id}/save-failed`, `${s.sys.id.toUpperCase()}: couldn’t keep the in-game save`);
        toast('Couldn’t keep the save: storage is full or blocked');
      });
  }
  setInterval(() => sessions.forEach((s) => s.running && flush(s)), SAVE_EVERY);
  // Leaving the page for good, a paused DS game still has to write a save it
  // made just before it paused (melonDS writes two seconds late), and `final`
  // makes it. Kept in the back/forward cache, it may come back, so no.
  window.addEventListener('pagehide', (e) => sessions.forEach((s) => flush(s, !e.persisted)));
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('blur', () => sessions.forEach((s) => s.attach?.lift?.()));

  async function end(s) {
    if (sessions.get(s.sys.id) !== s) return;
    s.abort.abort();
    s.attach?.lift?.();
    s.disposers.splice(0).forEach((f) => f());
    if (s.game) {
      flush(s, true);
      s.game.exit();
      s.game = null;
    }
    s.running = false;
    clearTimeout(s.bootTimer);
    sessions.delete(s.sys.id);
    const { device } = s;
    device.setTouch(false);
    device.setCart(null);
    for (const screen of Object.values(device.screens)) {
      screen.content.innerHTML = '';
      screen.el.classList.remove('hh-lit', 'hh-ready', 'hh-paused');
    }
    emit();
    paint();
  }

  // The console has arrived and opened or come on: its screens light up (with
  // a flash), the first time on the GBA its start-up screen plays, and then
  // the game may run.
  function light(s) {
    if (sessions.get(s.sys.id) !== s) return;
    s.arrive();
    for (const screen of Object.values(s.device.screens)) screen.el.classList.add('hh-lit');
    clearTimeout(s.bootTimer);
    const boot = s.sys.boot && !s.booted && !reduced();
    if (boot) s.device.screens.top.content.insertAdjacentHTML('beforeend', `<div class="hh-boot"><b>${esc(s.meta.name)}</b><i></i></div>`);
    s.bootTimer = setTimeout(
      () => {
        s.device.screens.top.content.querySelector('.hh-boot')?.remove();
        if (sessions.get(s.sys.id) !== s || stage.to !== s.sys.id) return;
        s.booted = true;
        s.ready = true;
        sync();
      },
      boot ? BOOT_MS : 150,
    );
  }
  // leaving: every console goes dark until it settles in front again
  function darken(s) {
    s.ready = false;
    clearTimeout(s.bootTimer);
    s.device.screens.top.content.querySelector('.hh-boot')?.remove();
    for (const screen of Object.values(s.device.screens)) screen.el.classList.remove('hh-lit');
  }

  async function confirmClose(s) {
    const pick = await dialog({
      html: `<p>Close <b>${esc(s.meta.name)}</b>?</p><p>Anything since you last saved will be lost.</p>`,
      buttons: ['Cancel', 'Close game'],
    });
    if (pick !== 1 || sessions.get(s.sys.id) !== s) return;
    stage.go('3ds');
    await end(s);
  }

  async function confirmRestart(s) {
    const pick = await dialog({
      html: '<p>Restart the game?</p><p>Anything since you last saved will be lost.</p>',
      buttons: ['Cancel', 'Restart'],
    });
    if (pick !== 1 || !s.game) return;
    // an emulator that can't reset (the 3DS's) starts the game over instead
    if (!s.game.restart) return start(s.sys, s.meta);
    s.game.restart();
    toast('Restarted');
  }

  let busy = false; // a save or load state is in flight
  async function saveState(s) {
    if (busy || !s.game) return;
    busy = true;
    try {
      const { state, thumb } = await s.game.saveState();
      await s.sys.shelf.putState(s.meta.id, state, thumb);
      s.hasState = true;
      track(`play/${s.sys.id}/save-state`, `${s.sys.id.toUpperCase()}: saved a state`);
      toast('State saved');
      emit();
    } catch {
      track(`play/${s.sys.id}/save-state-failed`, `${s.sys.id.toUpperCase()}: couldn’t save a state`);
      toast('Couldn’t save the state');
    } finally {
      busy = false;
      paint();
    }
  }

  async function loadState(s) {
    if (busy || !s.game) return;
    const saved = await s.sys.shelf.getState(s.meta.id).catch(() => null);
    if (!saved) return toast('No save state yet. Save one first.');
    const pick = await dialog({
      html: `<p>Load the state you saved ${esc(when(saved.at))}?</p><p>Anything since then will be lost.</p>`,
      buttons: ['Cancel', 'Load'],
    });
    if (pick !== 1 || !s.game) return;
    busy = true;
    try {
      await s.game.loadState(saved.data);
      track(`play/${s.sys.id}/load-state`, `${s.sys.id.toUpperCase()}: loaded a state`);
      toast('State loaded');
    } catch {
      track(`play/${s.sys.id}/load-state-failed`, `${s.sys.id.toUpperCase()}: couldn’t load a state`);
      toast('Couldn’t load the state');
    } finally {
      busy = false;
    }
  }

  return {
    games: {
      current(sysId) {
        const s = sessions.get(sysId);
        return s ? { meta: s.meta, loading: s.loading } : null;
      },
      play: (sys, meta) => start(sys, meta),
      show(sysId) {
        if (sessions.has(sysId)) stage.go(sysId);
      },
      close: (sysId) => (sessions.has(sysId) ? end(sessions.get(sysId)) : Promise.resolve()),
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      // another console is in front, so the 3DS isn't the one being used
      away: () => stage.to !== '3ds',
    },
    has: (id) => sessions.has(id),
    live: (id) => !!sessions.get(id)?.running,
    get modal() {
      return !!modal;
    },
    hold(button, down) {
      const s = sessions.get(stage.to);
      if (!s?.running) return;
      s.game.hold(button, down);
      if (down) s.game.audio();
    },
    staged(id) {
      sessions.forEach(darken);
      const s = sessions.get(id);
      if (s) useKeys(s.sys.id, s.sys.buttons);
      sync();
    },
    settled(id) {
      const s = sessions.get(id);
      if (s) light(s);
    },
  };
}

function el(tag, className, attrs = {}) {
  const e = document.createElement(tag);
  e.className = className;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
