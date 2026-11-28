// System Settings, after the real one (ref3ds settings-*.png): a 2×2 menu of
// cream tiles on the yellow skin, slab tabs along the bottom, and help for the
// highlighted item on the upper screen. Pages: Shell Colour, Screen (LCD look
// and 3D depth), Controls, and Power (a confirm dialog that closes the lid).
import { SHELL_COLORS } from '../../device.js';
import { esc } from '../ui.js';
import { glyph } from '../kit.js';
import { track } from '../../metrics.js';
import './settings.css';

// 48×48 flat line icons in the four Settings accent colours
const icon = (color, inner) =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const ICON = {
  shell: icon(
    '#e8738a',
    '<rect x="5" y="14" width="30" height="26" rx="5"/><path d="M5 27h30"/><circle cx="12" cy="20.5" r="1.2" fill="#e8738a"/>' +
      '<path d="M38 5c3 4.2 5 7 5 9.6a5 5 0 0 1-10 0c0-2.6 2-5.4 5-9.6z" fill="#e8738a"/>',
  ),
  screen: icon(
    '#4c9fd0',
    '<rect x="5" y="5" width="38" height="20" rx="3"/><rect x="11" y="29" width="26" height="15" rx="3"/>' +
      '<path d="M15 12h4.5l-3 3.2c2 0 3.2 1 3.2 2.4 0 1.5-1.3 2.4-3 2.4M25 12v8h2.5a4 4 0 0 0 0-8z" stroke-width="2.6"/>',
  ),
  controls: icon(
    '#2aa36b',
    '<path d="M11 10h6v7h7v6h-7v7h-6v-7H4v-6h7z" fill="#2aa36b" stroke-width="2"/>' +
      '<circle cx="36" cy="15" r="4.5" fill="#2aa36b" stroke="none"/><circle cx="36" cy="31" r="4.5" fill="#2aa36b" stroke="none"/>' +
      '<circle cx="28" cy="23" r="3.6" stroke-width="2.6"/><circle cx="44" cy="23" r="3.6" stroke-width="2.6"/><path d="M8 41h32"/>',
  ),
  power: icon('#ee9a3a', '<path d="M15 12.5a15 15 0 1 0 18 0"/><path d="M24 6v16"/>'),
};

const MENU = [
  { id: 'shell', label: 'Shell<br>Colour', title: 'Shell Colour', help: "Choose the colour of the console's shell. A new colour is painted on at once and remembered next time." },
  { id: 'screen', label: 'Screen', title: 'Screen', help: 'Turn the low-resolution LCD look on or off, and set how deep the 3D effect on the upper screen goes.' },
  { id: 'controls', label: 'Controls', title: 'Controls', help: 'See which keys on your keyboard work the buttons on this console.' },
  { id: 'power', label: 'Power', title: 'Power', help: 'Turn the console off and close the lid.' },
];

export function mount({ top, bottom, ui, system }) {
  top.classList.add('k-skin-settings', 'st');
  bottom.classList.add('k-skin-settings', 'st');

  // ── upper screen: help for whatever is highlighted ──
  // Four depth layers: the yellow behind the glass, a large faint watermark of
  // the icon, the text on the glass, and the icon floating just in front.
  top.innerHTML = `
    <div class="k-layer k-over k-bg-settings d3" style="--z:-10"></div>
    <div class="st-mark d3" style="--z:-5"></div>
    <div class="st-head d3" style="--z:0"><span class="k-heading">System Settings</span><div class="k-rule"></div></div>
    <div class="st-icon d3" style="--z:5"></div>
    <div class="st-help d3" style="--z:1"><h2 class="st-title"></h2><p class="k-explain"></p></div>`;
  const help = (title, text, ic, head = 'System Settings') => {
    top.querySelector('.st-head .k-heading').textContent = head;
    top.querySelector('.st-title').textContent = title;
    top.querySelector('.k-explain').textContent = text;
    // a long explanation takes smaller type, so it stays on the screen
    top.querySelector('.st-help').classList.toggle('is-long', text.length > 110);
    top.querySelector('.st-icon').innerHTML = ic || '';
    top.querySelector('.st-mark').innerHTML = ic || '';
  };

  const show = (next, focus) => {
    bottom.innerHTML = '<div class="k-layer k-bg-settings"></div><div class="k-content st-page"></div>';
    const body = bottom.querySelector('.st-page');
    PAGES[next](body, focus);
  };
  const back = (from) => ({ label: 'Back', key: 'b', onPress: () => show('menu', from) });

  const PAGES = {
    // ── the main menu: four tiles and a full-width Close ──
    menu(body, focus = 'shell') {
      body.innerHTML = MENU.map(
        (m, i) => `
        <button type="button" class="k-btn k-cream k-tile st-tile st-tile-${i}" data-focus="${m.id}">
          <span class="k-icon">${ICON[m.id]}</span><span>${m.label}</span>
        </button>`,
      ).join('');
      ui.bar('close');
      ui.nav(body, {
        initial: focus,
        cursor: 'bracket',
        onFocus: (el) => {
          const m = MENU.find((x) => x.id === el.dataset.focus);
          help(m.title, m.help, ICON[m.id]);
        },
        onActivate: (el) => {
          const id = el.dataset.focus;
          if (id === 'power') powerOff();
          else show(id);
        },
      });
      const m = MENU.find((x) => x.id === focus);
      help(m.title, m.help, ICON[m.id]);
    },

    // ── Shell Colour: six swatch tiles; the one in use is filled teal ──
    shell(body) {
      const paint = () => {
        const cur = system.getShellColor();
        body.querySelectorAll('.st-swatch').forEach((b) => {
          const on = b.dataset.hex === cur;
          b.classList.toggle('k-teal', on);
          b.classList.toggle('k-cream', !on);
          b.setAttribute('aria-pressed', String(on));
        });
      };
      body.innerHTML = `
        <p class="k-heading st-ask">Select a colour.</p>
        ${SHELL_COLORS.map(
          (c, i) => `
          <button type="button" class="k-btn st-swatch st-sw-${i}" data-focus="${esc(c.hex)}" data-hex="${esc(c.hex)}">
            <span class="st-clam" style="--c:${esc(c.hex)}"></span><span class="st-name">${esc(c.name)}</span>
          </button>`,
        ).join('')}`;
      paint();
      ui.bar('slabs', [back('shell')]);
      const describe = (el) => {
        const c = SHELL_COLORS.find((x) => x.hex === el.dataset.hex);
        const using = c.hex === system.getShellColor();
        help(c.name, using ? 'This is the colour the console is painted now.' : 'Tap this colour, or press Ⓐ, to paint the console with it.', clamIcon(c.hex), 'Shell Colour');
      };
      ui.nav(body, {
        initial: system.getShellColor(),
        cursor: 'bracket',
        onFocus: describe,
        onActivate: (el) => {
          system.setShellColor(el.dataset.hex);
          paint();
          describe(el);
        },
      });
      describe(body.querySelector('.is-focus'));
    },

    // ── Screen: the LCD look and the 3D depth ──
    screen(body) {
      body.innerHTML = `
        <p class="k-heading st-q st-q1">Low-resolution LCD</p>
        <div class="st-toggle" data-focus="lcd"></div>
        <p class="k-heading st-q st-q2">3D depth</p>
        <div class="st-depth" data-focus="depth"></div>
        <p class="st-note">The 3D slider beside the upper screen<br>does the same.</p>`;
      ui.toggle(body.querySelector('.st-toggle'), {
        value: system.getLcd() ? 1 : 0,
        onChange: (v) => system.setLcd(v === 1),
      });
      const STEPS = 5;
      const depth = ui.toggle(body.querySelector('.st-depth'), {
        steps: true,
        options: ['Off', '1', '2', '3', '4', '5'],
        value: Math.round(system.getDepth() * STEPS),
        onChange: (v) => system.setDepth(v / STEPS),
      });
      // the physical slider moves it too: follow along
      ui.every(250, () => depth.set(Math.round(system.getDepth() * STEPS)));
      ui.bar('slabs', [back('screen')]);
      const HELP = {
        lcd: [
          'Low-resolution LCD',
          "Yes draws the screens at the console's real 400×240 and 320×240 pixels. No draws them sharp. ◀ ▶ to change.",
        ],
        depth: ['3D depth', 'How far the layers on the upper screen part as the console tilts. ◀ ▶ to change.'],
      };
      ui.nav(body, {
        cursor: 'ring',
        onFocus: (el) => help(...HELP[el.dataset.focus], ICON.screen, 'Screen'),
      });
      help(...HELP.lcd, ICON.screen, 'Screen');
    },

    // ── Controls: which key is which button ──
    controls(body) {
      const row = (k, g) => `<div class="st-key"><span class="st-cap">${k}</span><span class="st-btn">${g}</span></div>`;
      body.innerHTML = `
        <div class="st-keys">
          ${row('Arrow keys', '<span class="st-dpad"></span>+Control Pad')}
          ${row('Enter / Z', `${glyph('a')}Button`)}
          ${row('Esc / X', `${glyph('b')}Button`)}
          ${row('H', `${glyph('home')}HOME`)}
        </div>
        <p class="k-explain st-tap">You can also tap or click the screens.</p>`;
      ui.bar('slabs', [back('controls')]);
      ui.nav(body);
      help('Controls', 'Press Ⓐ to choose, Ⓑ to go back, and HOME to return to the HOME Menu at any time. To change the keys for games, open Controls in the GBA or DS Player.', ICON.controls, 'Controls');
    },
  };

  // Power: the gold-button confirm dialog, then the lid closes
  async function powerOff() {
    help('Power', 'Turn the console off and close the lid.', ICON.power);
    const ok = await ui.dialog({ text: 'Turn off the console?\n\nThe lid will close.', buttons: [{ label: 'Cancel' }, { label: 'OK' }] });
    if (ok === 1) {
      track('settings/power-off', 'Turned off from Settings');
      system.closeLid();
    }
  }

  // B on a sub-page presses its Back slab; on the menu, the Close bar's B
  // leaves the app
  show('menu');
}

// a small closed console in the given colour, for the upper-screen help
const clamIcon = (hex) =>
  `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="4" y="9" width="40" height="32" rx="6" fill="${hex}" stroke="#00000040" stroke-width="1.5"/>` +
  '<path d="M4 25h40" stroke="#00000040" stroke-width="1.5"/><rect x="8" y="12" width="32" height="5" rx="2.5" fill="#ffffff50"/></svg>';
