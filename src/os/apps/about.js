// About Me, built as the Friend List's own friend card (ref3ds friendlist-*.png).
// Upper screen: the status bar and the peach friend card, with the portrait
// standing on the card's floor. Touch screen: the two-tab header, a speech
// bubble, the fan of cards (skills and interests) and the arched Close bar.
// "Profile" shows the tagline and the cards; "Message" scrolls the bio.
import { profile } from '../../content.js';
import { esc, ICONS } from '../ui.js';
import { onKey } from '../kit.js';
import './about.css';

// white line glyphs for the badges and cards
const CAP =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M2 9.5 12 5l10 4.5L12 14z" fill="currentColor"/><path d="M6.5 12v4.5c3 2.4 8 2.4 11 0V12"/><path d="M21 10v5"/></svg>';
const CODE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/></svg>';
const STAR =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3.2l2.6 5.5 6 .7-4.4 4.1 1.2 5.9L12 16.5l-5.4 2.9 1.2-5.9-4.4-4.1 6-.7z"/></svg>';
const ADD =
  '<svg viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="17" height="17" rx="3"/><path d="M7 15.2c1.6 1.8 5.4 1.8 7 0" stroke-linecap="round"/><circle cx="7.6" cy="11" r="1.2" fill="currentColor" stroke="none"/><circle cx="13.4" cy="11" r="1.2" fill="currentColor" stroke="none"/><circle cx="20" cy="6.5" r="5.2" fill="currentColor" stroke="#fff" stroke-width="1.6"/><path d="M20 4v5M17.5 6.5h5" stroke="#fff" stroke-width="1.8"/></svg>';

export function mount({ top, bottom, ui, os }) {
  top.classList.add('k-skin-home', 'ab');
  bottom.classList.add('k-skin-home', 'ab');

  // ── upper screen: the friend card ──
  // Depth: pinstripes behind the glass, the card a little behind it, the
  // portrait standing out in front, the status bar on the glass.
  const roles = String(profile.title).split(' · ');
  const portrait = profile.photo
    ? `<img src="${esc(profile.photo)}" alt="Portrait of ${esc(profile.name)}" />`
    : `<span class="ab-initials">${esc(profile.initials)}</span>`;
  top.innerHTML = `
    <div class="k-layer k-over k-bg-pinstripe d3" style="--z:-10"></div>
    <div class="ab-card d3" style="--z:-2">
      <div class="ab-floor"></div>
      <p class="ab-label">Currently:</p>
      ${roles
        .slice(0, 2)
        .map((r, i) => `<div class="ab-role ab-role-${i}"><span class="ab-badge">${i ? ICONS.briefcase : CAP}</span><span>${esc(r)}</span></div>`)
        .join('')}
      <div class="ab-shadow"></div>
      <p class="ab-name">${esc(profile.name)}</p>
      <p class="ab-code">Location: ${esc(profile.location)}</p>
    </div>
    <div class="ab-portrait d3${profile.photo ? ' photo' : ''}" style="--z:5">${portrait}</div>`;
  ui.status(top);

  // ── touch screen ──
  const cards = [
    ...profile.skills.map((s) => ({ kind: 'Skill', name: s })),
    ...profile.interests.map((s) => ({ kind: 'Interest', name: s })),
  ];
  bottom.innerHTML = `
    <div class="k-layer k-bg-spotlight"></div>
    <div class="ab-tabs">
      <button type="button" class="ab-tab" data-focus="profile" data-tab="profile">Profile</button>
      <button type="button" class="ab-tab" data-focus="message" data-tab="message">Message</button>
      <button type="button" class="ab-add" data-focus="contact" aria-label="Contact &amp; Socials" title="Contact &amp; Socials">${ADD}</button>
    </div>
    <div class="ab-pane ab-profile">
      <div class="ab-bubble"><p>${esc(profile.tagline)}</p></div>
      <div class="ab-fan">
        ${cards
          .map(
            (c, i) => `
          <div class="ab-fcard ${c.kind === 'Skill' ? 'skill' : 'interest'}" data-i="${i}">
            <span class="ab-kind">${esc(c.kind)}</span>
            <span class="ab-ring">${c.kind === 'Skill' ? CODE : STAR}</span>
            <span class="ab-fname${c.name.length > 14 ? ' long' : ''}">${esc(c.name)}</span>
          </div>`,
          )
          .join('')}
        <div class="ab-slot" data-focus="fan" role="button" aria-label="Skills and interests"></div>
      </div>
      <p class="ab-count"></p>
    </div>
    <div class="ab-pane ab-message" hidden>
      <div class="ab-bubble big"><div class="k-scroll ab-text"><div>${profile.bio.map((p) => `<p>${esc(p)}</p>`).join('')}</div></div></div>
      <div class="k-sbar k-home ab-sbar"></div>
    </div>`;
  ui.bar('arch');

  // the card fan: the centre card upright, neighbours tilted out to the sides
  const fan = bottom.querySelector('.ab-fan');
  const count = bottom.querySelector('.ab-count');
  let cur = 0;
  const layout = () => {
    fan.querySelectorAll('.ab-fcard').forEach((el) => {
      const d = Number(el.dataset.i) - cur;
      el.dataset.d = String(Math.max(-2, Math.min(2, d)));
      el.setAttribute('aria-hidden', String(d !== 0));
    });
    count.textContent = `${cur + 1} / ${cards.length}`;
  };
  const turn = (i) => {
    cur = Math.max(0, Math.min(cards.length - 1, i));
    layout();
  };
  ui.on(fan, 'click', (e) => {
    const card = e.target.closest('.ab-fcard');
    if (card) turn(Number(card.dataset.i));
  });
  // swipe the fan sideways
  let swipe = null;
  ui.on(fan, 'pointerdown', (e) => (swipe = { x: e.clientX, i: cur, k: 1 / Math.max(0.1, fan.getBoundingClientRect().width / fan.offsetWidth) }));
  ui.on(fan, 'pointermove', (e) => {
    if (!swipe) return;
    const dx = (e.clientX - swipe.x) * swipe.k;
    if (Math.abs(dx) > 40) {
      turn(swipe.i - Math.sign(dx));
      swipe = { ...swipe, x: e.clientX, i: cur };
    }
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => ui.on(fan, t, () => (swipe = null)));
  const slot = fan.querySelector('.ab-slot');
  onKey(slot, (action) => {
    if (action === 'left') turn(cur - 1);
    else if (action === 'right') turn(cur + 1);
    else return action === 'a';
    return true;
  });
  layout();

  // tabs
  const scroller = ui.scroller(bottom.querySelector('.ab-text'), bottom.querySelector('.ab-sbar'), { step: 40, keys: false });
  let tab = '';
  const nav = ui.nav(bottom, {
    initial: 'fan',
    onActivate: (el) => {
      if (el.dataset.tab) setTab(el.dataset.tab);
      else if (el.dataset.focus === 'contact') {
        const i = os.apps.findIndex((a) => a.id === 'contact');
        if (i >= 0) os.launch(i);
      }
    },
  });
  function setTab(next) {
    if (next === tab) return;
    tab = next;
    bottom.querySelectorAll('.ab-tab').forEach((t) => t.classList.toggle('is-on', t.dataset.tab === tab));
    bottom.querySelector('.ab-profile').hidden = tab !== 'profile';
    bottom.querySelector('.ab-message').hidden = tab !== 'message';
    // the bio scrolls with up/down; the profile's fan takes left/right
    ui.keyScroll = tab === 'message' ? scroller : null;
    if (tab === 'message') scroller.sync();
  }
  setTab('profile');

  return {
    // on the Message tab, down from the tabs scrolls the bio rather than
    // looking for something to focus
    input(action) {
      if (tab === 'message' && (action === 'up' || action === 'down') && nav.current()?.dataset.tab) {
        scroller.by(action === 'up' ? -1 : 1);
        return true;
      }
      return false;
    },
  };
}
