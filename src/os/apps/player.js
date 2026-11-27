// The game players (GBA Player, DS Player): play your own games on the
// console. The games, their saves and their save states live in this browser
// (player-store.js) and the emulator runs here too; nothing is uploaded or
// streamed. This is what the players share; each console's module (gba.js,
// nds.js) describes the console and draws its play screens.
//
// Two modes. The shelf: the upper screen shows the highlighted game as a
// cartridge (its label is the last save state's picture), the touch screen
// lists the games over HOME's light Close │ Options │ Add game bar. Playing:
// the console's module lays out both screens. The console's own buttons and
// the keyboard play it, held down for as long as they're pressed (ui.pad).
// HOME suspends the game, as HOME does on the hardware.
//
// A console (sys) gives:
//   id, name                 'gba', 'GBA Player'
//   shelf                    openShelf(…) from player-store.js
//   exts, typeHelp           '.gba · .gb · .gbc', 'Use a .gba, .gb or .gbc file.'
//   welcome                  the empty shelf's card: { title, text }
//   cart                     the cartridge art (svg)
//   buttons                  its buttons, for the game keys (keymap.js)
//   maxSave                  the biggest in-game save it imports
//   touchHint                shown as the game starts on a touch screen
//   screen(meta)             the upper screen's game markup
//   start(opts)              → a Game (see gba-emu.js), given { top, bottom,
//                            rom, fileName, sram, signal }
//   view(ctx)                draws the touch screen for play (see below)
import { glyph } from '../kit.js';
import { esc } from '../ui.js';
import { keys, useKeys, keyOf, keyName, RESERVED } from '../keymap.js';
import './player.css';

const svg = (box, inner) => `<svg viewBox="${box}" aria-hidden="true">${inner}</svg>`;
export const ICON = {
  plus: svg('0 0 20 20', '<path d="M10 3.5v13M3.5 10h13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'),
  save: svg(
    '0 0 20 20',
    '<path d="M3 3h11l3 3v11H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="6" y="3" width="7" height="5" fill="currentColor"/><rect x="6" y="11" width="8" height="6" rx="1" fill="currentColor"/>',
  ),
  load: svg(
    '0 0 20 20',
    '<path d="M3.5 11v6h13v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 2.5v9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M5.8 8.2 10 12.6l4.2-4.4z" fill="currentColor"/>',
  ),
  play: svg('0 0 20 20', '<path d="M5.5 3.2v13.6L16.6 10z" fill="currentColor"/>'),
  keys: svg(
    '0 0 20 20',
    '<rect x="1.8" y="5" width="16.4" height="10.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 8.4h1M8.2 8.4h1M11.4 8.4h1M14.6 8.4h.4M5.6 12h8.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ),
  pause: svg('0 0 20 20', '<rect x="4" y="3" width="4.4" height="14" rx="1" fill="currentColor"/><rect x="11.6" y="3" width="4.4" height="14" rx="1" fill="currentColor"/>'),
  restart: svg(
    '0 0 20 20',
    '<path d="M4.4 7.6A6.4 6.4 0 1 1 3.8 12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M2.6 2.6v6.2h6.2z" fill="currentColor"/>',
  ),
};

// how each button is named in the Controls pane and the key hint
const BUTTON_NAME = { up: 'Up', down: 'Down', left: 'Left', right: 'Right', a: 'A', b: 'B', x: 'X', y: 'Y', l: 'L', r: 'R', start: 'Start', select: 'Select' };
const HINT_NAME = { a: 'Ⓐ', b: 'Ⓑ', x: 'Ⓧ', y: 'Ⓨ', l: 'L', r: 'R', start: 'Start', select: 'Select' };
const ARROWS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const DIRS = Object.keys(ARROWS);

// The touch screen while playing is the console module's: sys.view(ctx) draws
// it into ctx.bottom and returns
//   { lift()          let go of every finger on it
//     suspend(on)     HOME's suspend started or ended (the player draws
//                     HOME's menu over the touch screen itself)
//     paint()         something changed (a save state was made) }
// ctx gives it { bottom, ui, meta, act(name), live(), game(), hasState() };
// act runs one of the player's actions: close, save, load, pause, restart.
export function player(sys) {
  return function mount({ top, bottom, ui }) {
    for (const el of [top, bottom]) el.classList.add('k-skin-home', 'gb', `gb-${sys.id}`);
    const shelf = sys.shelf;

    let gone = false; // the app was closed (an await came back too late)
    let mode = 'shelf'; // shelf | loading | play
    let suspended = false;
    let games = [];
    const info = new Map(); // id → { save, saveAt, state: { at, thumb (object URL) } }
    let game = null; // the running emulator
    let cur = null; // the running game's metadata
    let view = null; // the console's touch-screen view while playing
    let abort = null;
    let busy = false; // a save/load state is in flight
    let startedAt = 0; // when the running game started
    ui.cleanup(() => {
      gone = true;
      abort?.abort();
      stopEmulator();
      for (const i of info.values()) if (i.state?.thumb) URL.revokeObjectURL(i.state.thumb);
    });

    // one hidden file picker for games and one for save files
    // No `accept` filter: macOS and iOS grey out files whose extension they
    // don't know (.gba, .nds, .sav), so the picker takes any file and the
    // shelf checks each one after.
    const picker = (multiple, onPick) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.hidden = true;
      input.multiple = multiple;
      document.body.appendChild(input);
      ui.cleanup(() => input.remove());
      input.addEventListener('change', () => {
        const files = [...input.files];
        input.value = '';
        if (files.length) onPick(files);
      });
      return input;
    };
    const romPicker = picker(true, (files) => addGames(files));
    let saveTarget = null;
    const savePicker = picker(false, ([file]) => importSave(saveTarget, file));

    // a file dropped anywhere on the page while the shelf is up goes on it
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    ui.on(window, 'dragover', (e) => {
      if (mode !== 'shelf' || !hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    ui.on(window, 'drop', (e) => {
      if (mode !== 'shelf' || !hasFiles(e)) return;
      e.preventDefault();
      addGames([...e.dataTransfer.files]);
    });

    // ── the shelf ────────────────────────────────────────────────────────────
    async function loadInfo(g) {
      const [save, state] = await Promise.all([shelf.getSave(g.id).catch(() => null), shelf.getState(g.id).catch(() => null)]);
      const old = info.get(g.id);
      if (old?.state?.thumb) URL.revokeObjectURL(old.state.thumb);
      info.set(g.id, {
        save: !!save,
        saveAt: save?.at || 0,
        state: state ? { at: state.at, thumb: state.thumb ? URL.createObjectURL(state.thumb) : null } : null,
      });
    }

    let noStorage = false;
    async function showShelf(focus) {
      mode = 'shelf';
      suspended = false;
      view = null;
      ui.escHome = false;
      ui.pad(null);
      top.classList.remove('gb-playing', 'gb-is-paused');
      bottom.classList.remove('gb-playing', 'gb-is-paused');
      try {
        games = await shelf.listGames();
        await Promise.all(games.map(loadInfo));
      } catch {
        games = [];
        noStorage = true;
      }
      if (gone || mode !== 'shelf') return;
      renderShelf(focus);
    }

    function renderShelf(focus) {
      top.innerHTML = `
        <div class="k-layer gb-sky d3" style="--z:-10"></div>
        <div class="gb-grid d3" style="--z:-6"></div>
        <div class="gb-card d3" style="--z:2"></div>`;
      ui.status(top);
      const card = top.querySelector('.gb-card');

      if (!games.length) {
        bottom.innerHTML = `
          <div class="k-layer k-bg-pinstripe"></div>
          <div class="gb-empty">
            <button type="button" class="gb-addbig" data-focus="add">
              <span class="gb-addico">${ICON.plus}</span><span><b>Add a game</b><small>${esc(sys.exts)}</small></span>
            </button>
            <p>${noStorage ? 'This browser is blocking storage, so games can’t be kept.' : 'Or drop a file onto the page.<br>It stays on this device.'}</p>
            ${noStorage ? '' : '<p class="gb-tip">Not in the file list? Games from a .zip keep the date they were made, so look near the bottom, or search by name.</p>'}
          </div>`;
      } else {
        bottom.innerHTML = `
          <div class="k-layer k-bg-pinstripe"></div>
          <div class="k-scroll gb-list"><div class="gb-rows">
            ${games
              .map(
                (g) => `<button type="button" class="k-hrow gb-row" data-focus="${esc(g.id)}" style="--c:${hue(g.id)}">
                  <span class="gb-mini">${sys.cart}</span><span class="gb-rt">${esc(g.name)}</span>
                  ${info.get(g.id)?.save ? '<span class="gb-tag">Save</span>' : ''}</button>`,
              )
              .join('')}
            <button type="button" class="k-hrow gb-row gb-add" data-focus="add"><span class="gb-mini gb-plus">${ICON.plus}</span><span class="gb-rt">Add a game…</span></button>
            <button type="button" class="k-hrow gb-row gb-add" data-focus="controls"><span class="gb-mini gb-plus gb-keyico">${ICON.keys}</span><span class="gb-rt">Controls…</span></button>
          </div></div>
          <div class="k-sbar k-home gb-sbar"></div>`;
        ui.scroller(bottom.querySelector('.gb-list'), bottom.querySelector('.gb-sbar'), { keys: false });
      }

      const bar = ui.bar('light', [
        { label: 'Close', glyph: 'close', dark: true, key: 'b', onPress: 'close', width: 86 },
        { label: 'Options', glyph: 'x', key: 'x', disabled: true, onPress: () => options(selected) },
        { label: 'Add game', glyph: 'y', key: 'y', onPress: () => romPicker.click() },
      ]);
      let selected = null;
      const paintCard = (id) => {
        selected = games.find((g) => g.id === id) || null;
        bar.set(1, { disabled: !selected });
        card.innerHTML = selected ? gameCard(selected) : id === 'controls' ? controlsCard() : welcomeCard();
      };
      const nav = ui.nav(bottom.querySelector('.gb-rows') || bottom.querySelector('.gb-empty'), {
        initial: focus && (focus === 'controls' || games.some((g) => g.id === focus)) ? focus : 0,
        onFocus: (el) => paintCard(el.dataset.focus),
        onActivate: (el) => {
          const id = el.dataset.focus;
          if (id === 'add') romPicker.click();
          else if (id === 'controls') openControls(() => renderShelf('controls'));
          else play(id);
        },
      });
      paintCard(nav.current()?.dataset.focus);
    }

    const welcomeCard = () => `
      <div class="gb-cart gb-cart-empty" style="--c:#8f86d6">${sys.cart}</div>
      <div class="gb-meta">
        <p class="gb-kicker">${esc(sys.name)}</p>
        <h2>${esc(sys.welcome.title)}</h2>
        <p>${esc(sys.welcome.text)}</p>
      </div>`;

    const controlsCard = () => `
      <div class="gb-cart gb-cart-empty gb-keycard" style="--c:#8f86d6">${ICON.keys}</div>
      <div class="gb-meta">
        <p class="gb-kicker">${esc(sys.name)}</p>
        <h2>Controls</h2>
        <p>Choose which keys on your keyboard press each button. The console's own buttons and the touch screen always work too.</p>
      </div>`;

    function gameCard(g) {
      const i = info.get(g.id) || {};
      const label = i.state?.thumb ? `<img class="gb-shot" src="${i.state.thumb}" alt="">` : `<span class="gb-initial">${esc(initials(g.name))}</span>`;
      return `
        <div class="gb-cart" style="--c:${hue(g.id)}">${sys.cart}<div class="gb-label">${label}</div></div>
        <div class="gb-meta">
          <p class="gb-kicker">${g.played ? `Played ${when(g.played)}` : 'Not played yet'}</p>
          <h2>${esc(g.name)}</h2>
          <ul>
            <li class="${i.save ? 'is-yes' : ''}">${i.save ? 'In-game save on this device' : 'No in-game save yet'}</li>
            <li class="${i.state ? 'is-yes' : ''}">${i.state ? `Save state from ${when(i.state.at)}` : 'No save state'}</li>
          </ul>
          <p class="gb-keys">${glyph('a')}Play<span></span>${glyph('x')}Options</p>
        </div>`;
    }

    async function addGames(files) {
      if (mode !== 'shelf') return;
      let last = null;
      const problems = [];
      for (const file of files) {
        try {
          last = await shelf.addGame(file);
        } catch (err) {
          problems.push(
            err.message === 'type'
              ? `“${file.name}” isn’t a game this player knows. ${sys.typeHelp}`
              : err.message === 'size'
                ? `“${file.name}” doesn’t look like a game (it’s the wrong size).`
                : `“${file.name}” couldn’t be kept. The browser may be out of space or blocking storage.`,
          );
        }
      }
      if (gone) return;
      if (problems.length) await ui.dialog({ skin: 'home', text: problems.join('\n\n'), buttons: [{ label: 'OK', glyph: 'a' }] });
      if (!gone && mode === 'shelf') showShelf(last?.id);
    }

    async function options(g) {
      if (!g) return;
      const i = info.get(g.id) || {};
      const pick = await ui.dialog({
        skin: 'home',
        html: `<div><b>${esc(g.name)}</b><small class="gb-dsub">${mb(g.size)} · ${i.save ? 'has an in-game save' : 'no in-game save yet'}</small></div>`,
        buttons: [
          { label: 'Back', glyph: 'b' },
          { label: 'Saves', glyph: 'a' },
          { label: 'Remove' },
        ],
        focus: 1,
      });
      if (pick === 1) return saveFile(g);
      if (pick === 2) {
        const sure = await ui.dialog({
          skin: 'home',
          html: `<div>Remove <b>${esc(g.name)}</b>?\n\nIts saves on this device go too. Export the in-game save first to keep it.</div>`,
          buttons: [
            { label: 'Cancel', glyph: 'b' },
            { label: 'Remove', glyph: 'a' },
          ],
          focus: 0,
        });
        if (sure === 1) {
          await shelf.removeGame(g.id).catch(() => {});
          if (!gone) showShelf();
        }
      }
    }

    // back up the in-game save as a .sav, or bring one from another emulator
    async function saveFile(g) {
      const i = info.get(g.id) || {};
      const buttons = [{ label: 'Back', glyph: 'b' }, { label: 'Import', glyph: i.save ? undefined : 'a' }];
      if (i.save) buttons.push({ label: 'Export', glyph: 'a' });
      const pick = await ui.dialog({
        skin: 'home',
        html: `<div>In-game save<small class="gb-dsub">${
          i.save ? `Last saved ${when(i.saveAt)}. Export it to a .sav file, or import one to replace it.` : 'None yet. Import a .sav file from another emulator to carry on where you were.'
        }</small></div>`,
        buttons,
        focus: buttons.length - 1,
      });
      if (pick === 1) {
        saveTarget = g;
        savePicker.click();
      } else if (pick === 2) {
        const save = await shelf.getSave(g.id).catch(() => null);
        if (save) download(save.data, `${g.file.replace(/\.[^.]+$/, '')}.sav`);
      }
    }

    async function importSave(g, file) {
      if (!g || gone) return;
      if (file.size > sys.maxSave || file.size === 0) {
        await ui.dialog({ skin: 'home', text: `That file doesn’t look like a save for this game.`, buttons: [{ label: 'OK', glyph: 'a' }] });
        return;
      }
      await shelf.putSave(g.id, new Blob([await file.arrayBuffer()])).catch(() => {});
      if (!gone && mode === 'shelf') showShelf(g.id);
    }

    // ── playing ──────────────────────────────────────────────────────────────
    async function play(id) {
      const meta = games.find((g) => g.id === id);
      if (!meta || mode !== 'shelf') return;
      mode = 'loading';
      cur = meta;
      renderPlay(meta);
      abort = new AbortController();
      const { signal } = abort;
      try {
        const [rom, save] = await Promise.all([shelf.loadRom(id), shelf.getSave(id).catch(() => null)]);
        if (!rom) throw new Error('missing');
        const ext = meta.file.slice(meta.file.lastIndexOf('.')).toLowerCase();
        const g = await sys.start({
          top,
          bottom,
          rom,
          fileName: `game-${id.replace(/[^a-z0-9]/gi, '').slice(0, 12)}${ext}`,
          sram: save?.data,
          signal,
        });
        if (gone || signal.aborted) {
          g.exit();
          return;
        }
        game = g;
        if (save?.data) game.knownSave(new Uint8Array(await save.data.arrayBuffer()));
        shelf.touchGame(id).catch(() => {});
        mode = 'play';
        useKeys(sys.id, sys.buttons);
        startedAt = performance.now();
        top.classList.remove('gb-is-loading');
        ui.pad(onPad);
        game.audio();
        const hint = matchMedia('(pointer: fine)').matches ? keyHint() : sys.touchHint;
        if (hint) toast(hint, 5000);
      } catch (err) {
        if (gone || signal.aborted) return;
        stopEmulator();
        mode = 'loading';
        await ui.dialog({
          skin: 'home',
          text: `The game couldn’t start.\n\n${err?.message === 'missing' ? 'It’s no longer on this device.' : 'Check your connection (the emulator downloads the first time) and try again.'}`,
          buttons: [{ label: 'OK', glyph: 'a' }],
        });
        if (!gone) showShelf(id);
      }
    }

    // which buttons are down right now, from any source, for the touch
    // screen's look: anything with data-show~="a" lights up while A is held
    const downs = new Map();
    function onPad(button, down) {
      if (!game || suspended) return;
      game.hold(button, down);
      if (down) game.audio();
      const n = Math.max(0, (downs.get(button) || 0) + (down ? 1 : -1));
      downs.set(button, n);
      for (const el of bottom.querySelectorAll(`[data-show~="${button}"]`)) el.classList.toggle('is-down', n > 0);
    }

    function renderPlay(meta) {
      top.classList.add('gb-playing', 'gb-is-loading');
      bottom.classList.add('gb-playing');
      top.innerHTML = `
        <div class="k-layer gb-black"></div>
        ${sys.screen(meta)}
        <div class="gb-load"><div class="k-loading">${'<i></i>'.repeat(8)}</div><p>Starting ${esc(meta.name)}…</p></div>
        <div class="gb-toast" hidden></div>
        <div class="gb-susp d3" style="--z:3" hidden>
          <div class="gb-panel">
            <p class="gb-strip">Suspended Software</p>
            <div class="gb-cart gb-cart-sm" style="--c:${hue(meta.id)}">${sys.cart}</div>
            <p class="gb-name">${esc(meta.name)}</p>
            <p class="gb-foot">${glyph('a')}Resume suspended software</p>
          </div>
        </div>`;
      ui.bar(null);
      view = sys.view({
        bottom,
        ui,
        meta,
        live: () => mode === 'play' && !suspended && !!game,
        game: () => game,
        hasState: () => !!(cur && info.get(cur.id)?.state),
        act: (name) => {
          if (mode !== 'play' || !game) return;
          if (name === 'close') confirmClose();
          else if (name === 'save') saveState();
          else if (name === 'load') loadState();
          else if (name === 'pause') suspend();
          else if (name === 'restart') confirmRestart();
        },
      });
      view.paint?.();
    }
    // forget what's held (the game itself lets go of everything when it pauses)
    function clearDowns() {
      view?.lift?.();
      downs.clear();
      bottom.querySelectorAll('.is-down').forEach((el) => el.classList.remove('is-down'));
    }

    // the in-game save, kept whenever it changes: every few seconds, and
    // before anything that could end the game (`final`: it's ending now)
    function flush(final = false) {
      if (!game || !cur) return;
      const blob = game.takeSave({ final });
      if (!blob) return;
      const id = cur.id;
      shelf
        .putSave(id, blob)
        .then(() => {
          const i = info.get(id);
          if (i) Object.assign(i, { save: true, saveAt: Date.now() });
          // many games set up their save memory as they boot; that's not a save
          if (!gone && mode === 'play' && cur?.id === id && performance.now() - startedAt > 10000) toast('Game saved on this device');
        })
        .catch(() => toast('Couldn’t keep the save: storage is full or blocked'));
    }
    ui.every(4000, () => mode === 'play' && !suspended && flush());
    ui.on(window, 'pagehide', () => flush());
    ui.on(document, 'visibilitychange', () => {
      if (!document.hidden || mode !== 'play') return;
      flush();
      suspend();
    });
    ui.on(window, 'blur', () => view?.lift?.());

    function stopEmulator() {
      clearDowns();
      if (!game) return;
      flush(true);
      game.exit();
      game = null;
    }

    // HOME: the game stops behind a Suspended Software panel
    function suspend() {
      if (mode !== 'play' || suspended || !game) return;
      suspended = true;
      clearDowns();
      game.pause();
      flush();
      ui.pad(null);
      top.classList.add('gb-is-paused');
      bottom.classList.add('gb-is-paused');
      top.querySelector('.gb-susp').hidden = false;
      view?.suspend?.(true);
      showMenu('resume');
      ui.escHome = true; // Esc goes back in, as it came out
    }

    // HOME's menu over the touch screen while suspended. A runs the focused
    // tile; B asks to close; X and Y save and load a state; HOME resumes.
    function showMenu(focus) {
      bottom.querySelector(':scope > .gb-menu')?.remove();
      const el = document.createElement('div');
      el.className = 'gb-menu';
      const tile = (id, icon, label, g = '', cls = '') => `<button type="button" class="gb-m ${cls}" data-focus="${id}">${icon}<span>${label}</span>${g}</button>`;
      el.innerHTML = `<div class="gb-mgrid">
        ${tile('resume', ICON.play, 'Resume', '', 'gb-m-go')}
        ${tile('save', ICON.save, 'Save state', glyph('x'))}
        ${tile('load', ICON.load, 'Load state', glyph('y'))}
        ${tile('restart', ICON.restart, 'Restart')}
        ${tile('controls', ICON.keys, 'Controls')}
        ${tile('close', glyph('close'), 'Close', glyph('b'), 'gb-m-close')}
      </div>`;
      bottom.appendChild(el);
      paintMenu();
      ui.bar(null);
      ui.nav(el, {
        initial: focus,
        onActivate: (t) => {
          const id = t.dataset.focus;
          if (id === 'resume') resume();
          else if (id === 'save') saveState();
          else if (id === 'load') loadState();
          else if (id === 'restart') confirmRestart();
          else if (id === 'controls') openControls(() => showMenu('controls'));
          else if (id === 'close') confirmClose();
        },
      });
    }
    function paintMenu() {
      bottom.querySelector('.gb-menu [data-focus="load"]')?.classList.toggle('is-disabled', !(cur && info.get(cur.id)?.state));
    }
    function resume() {
      if (!suspended || !game) return;
      suspended = false;
      top.classList.remove('gb-is-paused');
      bottom.classList.remove('gb-is-paused');
      top.querySelector('.gb-susp').hidden = true;
      closeControls();
      ui.escHome = false;
      bottom.querySelector(':scope > .gb-menu')?.remove();
      view?.suspend?.(false);
      ui.bar(null);
      ui.nav(bottom, { items: '.none', cursor: 'none' });
      game.resume();
      ui.pad(onPad);
    }

    // a dialog over a running game stops it while it's up
    async function ask(opts) {
      const running = mode === 'play' && !suspended && game;
      if (running) {
        clearDowns();
        game.pause();
      }
      const pick = await ui.dialog({ skin: 'home', ...opts });
      if (running && !gone && game && mode === 'play' && !suspended) game.resume();
      return pick;
    }

    async function confirmClose() {
      const pick = await ask({
        html: `<div>Close <b>${esc(cur.name)}</b>?\n\nAnything since you last saved will be lost.</div>`,
        buttons: [
          { label: 'Cancel', glyph: 'b' },
          { label: 'Close', glyph: 'a' },
        ],
      });
      if (pick !== 1 || gone) return;
      const id = cur.id;
      stopEmulator();
      showShelf(id);
    }

    async function confirmRestart() {
      const pick = await ask({
        text: 'Restart the game?\n\nAnything since you last saved will be lost.',
        buttons: [
          { label: 'Cancel', glyph: 'b' },
          { label: 'Restart', glyph: 'a' },
        ],
      });
      if (pick === 1 && game) {
        game.restart();
        if (suspended) resume();
        toast('Restarted');
      }
    }

    async function saveState() {
      if (!game || busy) return;
      busy = true;
      const id = cur.id;
      try {
        const { state, thumb } = await game.saveState();
        await shelf.putState(id, state, thumb);
        await loadInfo(cur);
        view?.paint?.();
        paintMenu();
        toast('State saved');
      } catch {
        toast('Couldn’t save the state');
      } finally {
        busy = false;
      }
    }

    async function loadState() {
      if (!game || busy) return;
      const saved = await shelf.getState(cur.id).catch(() => null);
      if (!saved) return toast('No save state yet. Save one first.');
      const pick = await ask({
        text: `Load the state you saved ${when(saved.at)}?\n\nAnything since then will be lost.`,
        buttons: [
          { label: 'Cancel', glyph: 'b' },
          { label: 'Load', glyph: 'a' },
        ],
      });
      if (pick !== 1 || !game) return;
      busy = true;
      try {
        await game.loadState(saved.data);
        // loaded from HOME's menu: straight back into the game
        if (suspended) resume();
        toast('State loaded');
      } catch {
        toast('Couldn’t load the state');
      } finally {
        busy = false;
      }
    }

    // ── Controls: the game keys ─────────────────────────────────────────────
    // A list of the console's buttons over the touch screen: choose one, then
    // press the key it should be. Back (B, or Esc) returns to where it opened.
    let pane = null; // { close }
    function openControls(onClose) {
      closeControls();
      const k = keys(sys.id, sys.buttons);
      const el = document.createElement('div');
      el.className = 'gb-ctl';
      el.innerHTML = `
        <p class="gb-ctl-head">Choose a button, then press its new key.</p>
        <div class="k-scroll gb-ctl-list"><div class="gb-ctl-rows">
          ${sys.buttons
            .map(
              (b) => `<button type="button" class="k-hrow gb-ctl-row" data-focus="${b}">
                <span class="gb-ctl-b">${HINT_NAME[b]?.length === 1 ? glyph(b) : ''}${BUTTON_NAME[b]}</span><span class="gb-ctl-k"></span></button>`,
            )
            .join('')}
        </div></div>
        <div class="k-sbar k-home gb-sbar gb-ctl-sbar"></div>`;
      bottom.appendChild(el);
      ui.scroller(el.querySelector('.gb-ctl-list'), el.querySelector('.gb-ctl-sbar'), { keys: false });

      let listening = null; // the button waiting for its key
      const paint = () => {
        for (const row of el.querySelectorAll('.gb-ctl-row')) {
          const b = row.dataset.focus;
          row.classList.toggle('is-listening', b === listening);
          row.querySelector('.gb-ctl-k').textContent = b === listening ? 'Press a key…' : k.forButton(b).map(keyName).join(' / ') || 'None';
        }
        bar.set(1, { disabled: k.isDefault() });
      };
      // the key goes to the pane, not the console, while it's listening
      const onKeyDown = (e) => {
        if (!listening || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        const key = keyOf(e);
        if (key === 'Escape') return stop();
        if (RESERVED.has(key)) return;
        k.bind(listening, key);
        stop();
      };
      const stop = () => {
        listening = null;
        window.removeEventListener('keydown', onKeyDown, true);
        paint();
      };
      const listen = (b) => {
        listening = b;
        window.addEventListener('keydown', onKeyDown, true);
        paint();
      };
      const close = () => {
        stop();
        el.remove();
        pane = null;
      };
      // in the pane Esc is Back (B), as everywhere outside a game
      const escWas = ui.escHome;
      ui.escHome = false;
      pane = { close: () => ((ui.escHome = escWas), close()) };
      ui.cleanup(() => window.removeEventListener('keydown', onKeyDown, true));

      const bar = ui.bar('light', [
        { label: 'Back', glyph: 'b', key: 'b', onPress: () => (pane.close(), onClose()) },
        { label: 'Defaults', glyph: 'y', key: 'y', onPress: () => (k.reset(), stop()) },
      ]);
      ui.nav(el.querySelector('.gb-ctl-rows'), { onActivate: (row) => (listening === row.dataset.focus ? stop() : listen(row.dataset.focus)) });
      paint();
    }
    function closeControls() {
      pane?.close();
    }

    // "Keys: arrows · Z Ⓐ · X Ⓑ · …", from the keys as they're set now
    function keyHint() {
      const k = keys(sys.id, sys.buttons);
      const first = (b) => k.forButton(b).map(keyName)[0];
      const arrows = DIRS.every((d) => k.forButton(d).includes(ARROWS[d]));
      const parts = sys.buttons
        .filter((b) => !(arrows && DIRS.includes(b)) && first(b))
        .map((b) => `${first(b)} ${HINT_NAME[b] || BUTTON_NAME[b]}`);
      return `Keys: ${arrows ? 'arrows · ' : ''}${parts.join(' · ')} · Esc HOME`;
    }

    let toastTimer = 0;
    function toast(text, ms = 1800) {
      const el = top.querySelector('.gb-toast');
      if (!el) return;
      el.textContent = text;
      el.hidden = false;
      el.classList.remove('is-out');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.add('is-out'), ms);
    }
    ui.cleanup(() => clearTimeout(toastTimer));

    showShelf();

    return {
      input(action) {
        if (mode === 'play') {
          if (suspended) {
            // HOME goes back in, from anywhere; the Controls pane's bar has B
            if (action === 'home') return resume(), true;
            if (pane) return false;
            if (action === 'b') return confirmClose(), true;
            if (action === 'x') return saveState(), true;
            if (action === 'y') {
              if (cur && info.get(cur.id)?.state) loadState();
              return true;
            }
            // the D-pad and A move round HOME's menu and choose
            return !['up', 'down', 'left', 'right', 'a'].includes(action);
          }
          if (action === 'home') suspend();
          return true; // everything else is the game's
        }
        if (mode === 'loading') {
          if (action === 'b' || action === 'home') {
            abort?.abort();
            stopEmulator();
            showShelf(cur?.id);
          }
          return true;
        }
        return false;
      },
    };
  };
}

// ── helpers ──────────────────────────────────────────────────────────────────
// a steady colour per game, for its cartridge
function hue(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return `hsl(${h} 42% 46%)`;
}

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';

const mb = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function when(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  const d = new Date(t);
  const today = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `today, ${time}`;
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `yesterday, ${time}`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
