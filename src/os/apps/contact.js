// Contact & Socials, built as the Friend List (ref3ds friendlist-*.png), in
// the same style as About Me. Touch screen: the header, a speech bubble with
// the selected channel's address, the friend-card carousel (one card per
// channel) with its "n / 6" counter, and the arched Close bar. Upper screen:
// the selected channel as a friend card: its badge where the portrait goes,
// the handle in the name position, the address where the friend code goes and
// what the channel is for where the favourite title goes.
import { contact } from '../../content.js';
import { esc, ICONS, SOCIAL } from '../ui.js';
import { onKey } from '../kit.js';
import { track } from '../../metrics.js';
import './contact.css';

// brand badges (colour behind the white glyph) and what each channel is for
const BRAND = {
  email: { bg: 'linear-gradient(#f3874f,#e1602a)', for: 'The best way to reach me' },
  linkedin: { bg: 'linear-gradient(#2a86d8,#0a66c2)', for: 'Work, internships and my résumé' },
  github: { bg: 'linear-gradient(#3d444d,#1f2328)', for: 'Code for my projects' },
  instagram: { bg: 'radial-gradient(circle at 30% 105%,#fdd56a 0,#fd8a3a 28%,#e1306c 58%,#8a3ab9 95%)', for: 'Photos and everyday life' },
  tiktok: { bg: 'linear-gradient(#2a2a2e,#0b0b0d)', for: 'Short videos' },
  x: { bg: 'linear-gradient(#2a2a2a,#000)', for: 'Posts and quick thoughts' },
};
const COPY =
  '<svg viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="14" rx="2.5"/><path d="M3.6 9l8.4 6 8.4-6"/><circle cx="20.5" cy="6.5" r="5.2" fill="currentColor" stroke="#fff" stroke-width="1.6"/><path d="M20.5 4v5M18 6.5h5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>';

const bare = (url) => String(url).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

// one card per channel: Email first, then the links in content order
const CHANNELS = [
  {
    key: 'email',
    label: 'Email',
    name: 'Email',
    address: contact.email,
    href: `mailto:${contact.email}`,
    status: 'ok',
    glyph: ICONS.mail,
  },
  ...contact.links.map((l) => ({
    key: l.icon,
    label: l.label,
    name: l.handle,
    address: bare(l.url),
    href: l.url,
    status: 'online',
    glyph: SOCIAL[l.icon] || ICONS.link,
  })),
];
const STATUS = { ok: 'OK to Join', online: 'Online' };
const brand = (c) => BRAND[c.key] || { bg: 'linear-gradient(#5aa9d8,#2a7fbf)', for: c.label };
const badge = (c, cls) => `<span class="${cls} ct-b-${esc(c.key)}" style="background:${brand(c).bg}">${c.glyph}</span>`;

export function mount({ top, bottom, ui }) {
  top.classList.add('k-skin-home', 'ct');
  bottom.classList.add('k-skin-home', 'ct');
  let cur = 0;

  // ── upper screen: the friend card ──
  // Depth: pinstripes behind the glass, the card a little behind it, the badge
  // standing out in front, the status bar on the glass.
  top.innerHTML = `
    <div class="k-layer k-over k-bg-pinstripe d3" style="--z:-10"></div>
    <div class="ct-card d3" style="--z:-2"></div>
    <div class="ct-portrait d3" style="--z:5"></div>`;
  ui.status(top);
  const card = top.querySelector('.ct-card');
  const portrait = top.querySelector('.ct-portrait');
  const paintTop = () => {
    const c = CHANNELS[cur];
    card.classList.toggle('is-ok', c.status === 'ok');
    card.innerHTML = `
      <div class="ct-wedge"></div>
      <div class="ct-floor"></div>
      <p class="ct-label">${esc(c.label)}:</p>
      <div class="ct-title">${badge(c, 'ct-mini')}<span>${esc(brand(c).for)}</span></div>
      <div class="ct-shadow"></div>
      <p class="ct-name${c.name.length > 13 ? ' long' : ''}">${esc(c.name)}</p>
      <p class="ct-code">${c.key === 'email' ? 'Address' : 'Link'}: <span class="ct-sel">${esc(c.address)}</span></p>`;
    portrait.innerHTML = badge(c, 'ct-big');
  };

  // ── touch screen ──
  bottom.innerHTML = `
    <div class="k-layer k-bg-spotlight"></div>
    <div class="ct-head">
      <span class="ct-title-tab">Contact &amp; Socials</span>
      <button type="button" class="ct-add" data-focus="copy" aria-label="Copy my email address" title="Copy my email address">${COPY}</button>
    </div>
    <div class="ct-bubble"><p class="ct-addr"></p></div>
    <div class="ct-fan">
      ${CHANNELS.map(
        (c, i) => `
        <div class="ct-fcard${c.status === 'ok' ? ' is-ok' : ''}" data-i="${i}">
          <span class="ct-status">${STATUS[c.status]}</span>
          ${badge(c, 'ct-face')}
          <span class="ct-fname${c.name.length > 12 ? ' long' : ''}">${esc(c.name)}</span>
        </div>`,
      ).join('')}
      <a class="ct-slot" data-focus="fan" draggable="false"></a>
    </div>
    <p class="ct-count"></p>`;
  ui.bar('arch');

  const fan = bottom.querySelector('.ct-fan');
  const slot = fan.querySelector('.ct-slot');
  const count = bottom.querySelector('.ct-count');
  const addr = bottom.querySelector('.ct-addr');
  const layout = () => {
    const c = CHANNELS[cur];
    fan.querySelectorAll('.ct-fcard').forEach((el) => {
      const d = Number(el.dataset.i) - cur;
      el.dataset.d = String(Math.max(-2, Math.min(2, d)));
      el.setAttribute('aria-hidden', String(d !== 0));
    });
    count.textContent = `${cur + 1} / ${CHANNELS.length}`;
    addr.textContent = c.address;
    addr.classList.toggle('long', c.address.length > 24);
    // the centred card is a real link, so the browser opens it: mailto in
    // place (it only hands over to the mail app), the rest in a new tab
    slot.setAttribute('href', c.href);
    slot.setAttribute('aria-label', `${c.label}: ${c.address}`);
    if (c.key === 'email') {
      slot.removeAttribute('target');
      slot.removeAttribute('rel');
    } else {
      slot.target = '_blank';
      slot.rel = 'noopener noreferrer';
    }
    paintTop();
  };
  const turn = (i) => {
    const next = Math.max(0, Math.min(CHANNELS.length - 1, i));
    if (next === cur) return;
    cur = next;
    layout();
  };

  // tap a side card to bring it round; swipe to turn; tap the middle to open
  let swipe = null;
  let swiped = false;
  ui.on(fan, 'click', (e) => {
    const c = e.target.closest('.ct-fcard');
    if (c && !swiped) turn(Number(c.dataset.i));
  });
  ui.on(fan, 'pointerdown', (e) => {
    swiped = false;
    swipe = { x: e.clientX, k: fan.offsetWidth / Math.max(1, fan.getBoundingClientRect().width) };
  });
  ui.on(fan, 'pointermove', (e) => {
    if (!swipe) return;
    const dx = (e.clientX - swipe.x) * swipe.k;
    if (Math.abs(dx) > 36) {
      turn(cur - Math.sign(dx));
      swipe.x = e.clientX;
      swiped = true;
    }
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => ui.on(fan, t, () => (swipe = null)));
  // the middle card is a link: a drag must swipe, not start a link drag
  ui.on(fan, 'dragstart', (e) => e.preventDefault());
  // a swipe that ends on the middle card must not open it
  ui.on(slot, 'click', (e) => {
    if (swiped) {
      e.preventDefault();
      e.stopPropagation();
      swiped = false;
      return;
    }
    track(`contact/${CHANNELS[cur].key}`, `Opened ${CHANNELS[cur].label}`);
  });
  onKey(slot, (action) => {
    if (action === 'left') turn(cur - 1);
    else if (action === 'right') turn(cur + 1);
    else return false;
    return true;
  });

  ui.nav(bottom, {
    initial: 'fan',
    onActivate: (el) => {
      if (el.dataset.focus === 'copy') copyEmail();
    },
  });
  layout();

  async function copyEmail() {
    track('contact/copy-email', 'Copied the email address');
    let ok = false;
    try {
      await navigator.clipboard.writeText(contact.email);
      ok = true;
    } catch {
      ok = false;
    }
    await ui.dialog({
      skin: 'home',
      text: ok ? `Email address copied.\n\n${contact.email}` : `My email address:\n\n${contact.email}`,
      buttons: [{ label: 'OK', glyph: 'a' }],
    });
  }
}
