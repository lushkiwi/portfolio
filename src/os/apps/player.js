// The game players (GBA Player, DS Player): play your own games. The games,
// their saves and their save states live in this browser (player-store.js)
// and the emulator runs here too; nothing is uploaded or streamed. This is
// what the players share; each console's module (gba.js, nds.js) describes
// the console and how its game is drawn.
//
// The player is the shelf: the upper screen shows the highlighted game as a
// cartridge (its label is the last save state's picture), the touch screen
// lists the games over HOME's light Close │ Options │ Add game bar. A game
// isn't played on the 3DS itself: it goes to a handheld of its own, a GBA or a
// DS, which slides in to take the 3DS's place (system.games, which is
// play.js). It keeps running there after this app closes, paused while the
// 3DS is in front, so the shelf shows which game is in and goes back to it.
//
// A console (sys) gives:
//   id, name, short, device  'gba', 'GBA Player', 'GBA', 'Game Boy Advance'
//   shelf                    openShelf(…) from player-store.js
//   exts, typeHelp           '.gba · .gb · .gbc', 'Use a .gba, .gb or .gbc file.'
//   welcome                  the empty shelf's card: { title, text }
//   cart                     the cartridge art (svg)
//   buttons                  its buttons, for the game keys (keymap.js)
//   maxSave                  the biggest in-game save it imports
//   touchHint                under the game, on a touch screen
//   screens(meta)            the game's markup for each of the handheld's
//                            screens: { top, bottom? }
//   start(opts)              → a Game (see gba-emu.js), given { top, bottom,
//                            rom, fileName, sram, signal }, top and bottom
//                            holding screens(meta)
//   boot                     optional: play a start-up screen as the
//                            handheld first comes on with a game (play.js)
//   attach(ctx)              optional: wires up the handheld's touch screen
//                            (see nds.js) → { lift() }
//   saves                    optional: false when its in-game saves can't be
//                            exported or imported as a .sav (the 3DS's are
//                            whole folders, kept by its emulator)
//   unsupported()            optional: why this browser can't play its games,
//                            or ''
import { glyph } from '../kit.js';
import { esc, when, gameHue as hue } from '../ui.js';
import { keys, keyOf, keyName, RESERVED, BUTTON_NAME, HINT_NAME } from '../keymap.js';
import { track } from '../../metrics.js';
import './player.css';

const svg = (box, inner) => `<svg viewBox="${box}" aria-hidden="true">${inner}</svg>`;
const ICON = {
  plus: svg('0 0 20 20', '<path d="M10 3.5v13M3.5 10h13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'),
  keys: svg(
    '0 0 20 20',
    '<rect x="1.8" y="5" width="16.4" height="10.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 8.4h1M8.2 8.4h1M11.4 8.4h1M14.6 8.4h.4M5.6 12h8.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ),
  play: svg('0 0 20 20', '<path d="M5.5 3.2v13.6L16.6 10z" fill="currentColor"/>'),
};

export function player(sys) {
  return function mount({ top, bottom, ui, system }) {
    for (const el of [top, bottom]) el.classList.add('k-skin-home', 'gb', `gb-${sys.id}`);
    const shelf = sys.shelf;
    const games = system.games; // absent outside the 3D page (lab.html)
    const running = () => games?.current(sys.id) || null; // { meta, loading }
    const isIn = (id) => running()?.meta.id === id;

    let gone = false; // the app was closed (an await came back too late)
    let list = [];
    const info = new Map(); // id → { save, saveAt, state: { at, thumb (object URL) } }
    let focusId = null; // the shelf row in focus
    ui.cleanup(() => {
      gone = true;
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

    // a file dropped anywhere on the page goes on the shelf
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    ui.on(window, 'dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    ui.on(window, 'drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      addGames([...e.dataTransfer.files]);
    });

    // a game starting, ending or saving on its handheld: show it here too
    // (after whatever dialog or pane is up)
    let refreshing = false;
    const refresh = () => {
      if (gone || refreshing) return;
      if (ui.modal || pane) {
        refreshing = true;
        ui.after(400, () => ((refreshing = false), refresh()));
        return;
      }
      showShelf(focusId);
    };
    if (games) ui.cleanup(games.subscribe(refresh));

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
      try {
        list = await shelf.listGames();
        await Promise.all(list.map(loadInfo));
      } catch {
        list = [];
        noStorage = true;
      }
      if (gone || pane) return;
      renderShelf(focus);
    }

    function renderShelf(focus) {
      top.innerHTML = `
        <div class="k-layer gb-sky d3" style="--z:-10"></div>
        <div class="gb-grid d3" style="--z:-6"></div>
        <div class="gb-card d3" style="--z:2"></div>`;
      ui.status(top);
      const card = top.querySelector('.gb-card');

      if (!list.length) {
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
            ${list
              .map((g) => {
                const tag = isIn(g.id) ? `<span class="gb-tag gb-tag-in">${ICON.play}In ${esc(sys.short)}</span>` : info.get(g.id)?.save ? '<span class="gb-tag">Save</span>' : '';
                return `<button type="button" class="k-hrow gb-row" data-focus="${esc(g.id)}" style="--c:${hue(g.id)}">
                  <span class="gb-mini">${sys.cart}</span><span class="gb-rt">${esc(g.name)}</span>${tag}</button>`;
              })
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
        focusId = id;
        selected = list.find((g) => g.id === id) || null;
        bar.set(1, { disabled: !selected });
        card.innerHTML = selected ? gameCard(selected) : id === 'controls' ? controlsCard() : welcomeCard();
      };
      const nav = ui.nav(bottom.querySelector('.gb-rows') || bottom.querySelector('.gb-empty'), {
        initial: focus && (focus === 'controls' || list.some((g) => g.id === focus)) ? focus : 0,
        onFocus: (el) => paintCard(el.dataset.focus),
        onActivate: (el) => {
          const id = el.dataset.focus;
          if (id === 'add') romPicker.click();
          else if (id === 'controls') openControls(() => showShelf('controls'));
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
        <p>${esc(sys.unsupported?.() || sys.welcome.text)}</p>
      </div>`;

    const controlsCard = () => `
      <div class="gb-cart gb-cart-empty gb-keycard" style="--c:#8f86d6">${ICON.keys}</div>
      <div class="gb-meta">
        <p class="gb-kicker">${esc(sys.name)}</p>
        <h2>Controls</h2>
        <p>Choose which keys on your keyboard press each button. The console's own buttons always work too.</p>
      </div>`;

    function gameCard(g) {
      const i = info.get(g.id) || {};
      const label = i.state?.thumb ? `<img class="gb-shot" src="${i.state.thumb}" alt="">` : `<span class="gb-initial">${esc(initials(g.name))}</span>`;
      const now = isIn(g.id);
      return `
        <div class="gb-cart" style="--c:${hue(g.id)}">${sys.cart}<div class="gb-label">${label}</div></div>
        <div class="gb-meta">
          <p class="gb-kicker${now ? ' gb-kicker-in' : ''}">${now ? `In the ${esc(sys.device)}, waiting` : g.played ? `Played ${when(g.played)}` : 'Not played yet'}</p>
          <h2>${esc(g.name)}</h2>
          <ul>
            ${
              sys.saves === false
                ? `<li class="${g.played ? 'is-yes' : ''}">${g.played ? 'In-game saves kept on this device' : 'In-game saves stay on this device'}</li>`
                : `<li class="${i.save ? 'is-yes' : ''}">${i.save ? 'In-game save on this device' : 'No in-game save yet'}</li>`
            }
            <li class="${i.state ? 'is-yes' : ''}">${i.state ? `Save state from ${when(i.state.at)}` : 'No save state'}</li>
          </ul>
          <p class="gb-keys">${glyph('a')}${now ? 'Go back to it' : `Play on the ${esc(sys.short)}`}<span></span>${glyph('x')}Options</p>
        </div>`;
    }

    async function addGames(files) {
      let last = null;
      const problems = [];
      for (const file of files) {
        try {
          last = await shelf.addGame(file);
          track(`play/${sys.id}/added`, `${sys.id.toUpperCase()}: added a game`);
        } catch (err) {
          const why = ['type', 'size', 'check'].includes(err.message) ? err.message : 'storage';
          track(`play/${sys.id}/add-rejected/${why}`, `${sys.id.toUpperCase()}: a game couldn’t be added (${why === 'storage' ? 'storage' : why === 'check' ? 'can’t be played' : `wrong ${why}`})`);
          problems.push(
            err.reason
              ? `“${file.name}”: ${err.reason}`
              : err.message === 'type'
              ? `“${file.name}” isn’t a game this player knows. ${sys.typeHelp}`
              : err.message === 'size'
                ? `“${file.name}” doesn’t look like a game (it’s the wrong size).`
                : `“${file.name}” couldn’t be kept. The browser may be out of space or blocking storage.`,
          );
        }
      }
      if (gone) return;
      if (problems.length) await ui.dialog({ skin: 'home', text: problems.join('\n\n'), buttons: [{ label: 'OK', glyph: 'a' }] });
      if (!gone) showShelf(last?.id);
    }

    async function options(g) {
      if (!g) return;
      const i = info.get(g.id) || {};
      const saves = sys.saves !== false;
      const pick = await ui.dialog({
        skin: 'home',
        html: `<div><b>${esc(g.name)}</b><small class="gb-dsub">${mb(g.size)}${saves ? ` · ${i.save ? 'has an in-game save' : 'no in-game save yet'}` : ''}</small></div>`,
        buttons: saves
          ? [{ label: 'Back', glyph: 'b' }, { label: 'Saves', glyph: 'a' }, { label: 'Remove' }]
          : [{ label: 'Back', glyph: 'b' }, { label: 'Remove' }],
        focus: saves ? 1 : 0,
      });
      if (saves && pick === 1) return saveFile(g);
      if (pick === (saves ? 2 : 1)) {
        const sure = await ui.dialog({
          skin: 'home',
          html: `<div>Remove <b>${esc(g.name)}</b>?\n\n${isIn(g.id) ? `It’s in the ${esc(sys.device)} now, and closes. ` : ''}${
            saves ? 'Its saves on this device go too. Export the in-game save first to keep it.' : 'Its in-game saves stay on this device, for if you add it again.'
          }</div>`,
          buttons: [
            { label: 'Cancel', glyph: 'b' },
            { label: 'Remove', glyph: 'a' },
          ],
          focus: 0,
        });
        if (sure === 1) {
          if (isIn(g.id)) await games.close(sys.id);
          await shelf.removeGame(g.id).catch(() => {});
          if (!gone) showShelf();
        }
      }
    }

    // back up the in-game save as a .sav, or bring one from another emulator
    async function saveFile(g) {
      const i = info.get(g.id) || {};
      if (isIn(g.id)) {
        // the running game would write its own save straight back over one
        await ui.dialog({
          skin: 'home',
          text: `Close ${g.name} on the ${sys.device} first, then its in-game save can be exported or replaced.`,
          buttons: [{ label: 'OK', glyph: 'a' }],
        });
        return;
      }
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
      if (!gone) showShelf(g.id);
    }

    // ── playing: on the handheld ──────────────────────────────────────────────
    async function play(id) {
      const meta = list.find((g) => g.id === id);
      if (!meta) return;
      if (!games) {
        await ui.dialog({ skin: 'home', text: 'Games play on the full console page.', buttons: [{ label: 'OK', glyph: 'a' }] });
        return;
      }
      const why = sys.unsupported?.();
      if (why) {
        track(`play/${sys.id}/failed-unsupported`, `${sys.id.toUpperCase()}: this browser can’t play`);
        await ui.dialog({ skin: 'home', text: why, buttons: [{ label: 'OK', glyph: 'a' }] });
        return;
      }
      const now = running();
      if (now?.meta.id === id) return games.show(sys.id);
      if (now) {
        const pick = await ui.dialog({
          skin: 'home',
          html: `<div>Take out <b>${esc(now.meta.name)}</b> and play <b>${esc(meta.name)}</b>?\n\nIts in-game save is kept, but anything since then will be lost.</div>`,
          buttons: [
            { label: 'Cancel', glyph: 'b' },
            { label: 'Play', glyph: 'a' },
          ],
        });
        if (pick !== 1 || gone) return;
      }
      games.play(sys, meta);
    }

    // ── Controls: the game keys ─────────────────────────────────────────────
    // A list of the console's buttons over the touch screen: choose one, then
    // press the key it should be. Back (B, or Esc) returns to the shelf.
    let pane = null; // { close }
    function openControls(onClose) {
      pane?.close();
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
        // the keys belong to whichever console is in front
        if (games?.away()) return stop();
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
      pane = {
        close() {
          stop();
          el.remove();
          pane = null;
        },
      };
      ui.cleanup(() => window.removeEventListener('keydown', onKeyDown, true));

      const bar = ui.bar('light', [
        { label: 'Back', glyph: 'b', key: 'b', onPress: () => (pane.close(), onClose()) },
        { label: 'Defaults', glyph: 'y', key: 'y', onPress: () => (k.reset(), stop()) },
      ]);
      ui.nav(el.querySelector('.gb-ctl-rows'), { onActivate: (row) => (listening === row.dataset.focus ? stop() : listen(row.dataset.focus)) });
      paint();
    }

    showShelf();
  };
}

// ── helpers ──────────────────────────────────────────────────────────────────
const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';

const mb = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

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
