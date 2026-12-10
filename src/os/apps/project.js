// A project write-up, built as a Nintendo eShop software page (ref3ds
// eshop-software-detail-small.png, eshop-main-shelf.png,
// eshop-menu-features-list.png). Upper screen: the project's banner on the
// cream shelf with its name tag, tagline and stack. Touch screen: the orange
// Menu corner tab, the "watch list" pill (here: copy the link), the icon fan
// (More Details, Tech Stack, the neighbouring projects, Links) and the
// full-width blue primary button that opens the project's first link.
// Sub-pages (More Details, Links, Tech Stack, the project Menu) use the eShop
// list look: an orange-tinted header strip and big white rounded rows.
import { projects } from '../../content.js';
import { esc, ICONS } from '../ui.js';
import { onKey } from '../kit.js';
import { track, once, slug } from '../../metrics.js';
import './project.css';

// the write-ups in shelf order (the live project runs in its own app)
const SHELF = projects.filter((p) => !p.embed);

const line = (inner, w = 2.4) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
// the eShop Menu tab's open book, drawn solid
const BOOK =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 4.5c3.2-.9 6.3-.6 8.6 1V21c-2.4-1.4-5.4-1.7-8.6-.9z" fill="currentColor"/>' +
  '<path d="M12.9 5.5c2.3-1.6 5.4-1.9 8.6-1v15.6c-3.2-.8-6.2-.5-8.6.9z" fill="currentColor"/>' +
  '<path d="M15 9.5h4.4M15 12.5h4.4M15 15.5h4.4" stroke="#ff8a3a" stroke-width="1.6" stroke-linecap="round"/></svg>';
const CLIP = line('<rect x="5" y="4.5" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 15h5"/>', 2.2);
const LAYERS = line('<path d="M12 3.5 21 8l-9 4.5L3 8z"/><path d="M3 12.2l9 4.5 9-4.5"/><path d="M3 16.4l9 4.5 9-4.5"/>');
const LINKS = line('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', 2.6);

const iconOf = (p) => ICONS[p.icon] || ICONS.code;
const host = (url) => String(url).replace(/^https?:\/\//, '').replace(/\/$/, '');
const ext = (url) => `href="${esc(url)}" target="_blank" rel="noopener noreferrer"`;

// what the primary button says, by what the first link is
function verb(l) {
  const s = `${l.label} ${l.url}`.toLowerCase();
  if (s.includes('github.com')) return 'View Source';
  if (s.includes('medium.com')) return 'Read the Article';
  if (/live|site|demo/.test(s)) return 'Open Live Site';
  return `Open ${l.label}`;
}

// a small square thumbnail: the project's icon on its colour (fan, menu)
const thumb = (p) => `<span class="es-thumb" style="--c:${esc(p.color)}">${iconOf(p)}</span>`;

// the banner art: the project's colour, a gloss, floating squares like the
// eShop's own banners, and its icon on a white tile with the short name
const SQUARES = [
  [18, 14, 26, -14],
  [62, 70, 16, 18],
  [292, 18, 30, 12],
  [330, 74, 18, -20],
  [250, 84, 12, 30],
  [118, 8, 12, 24],
  [212, 10, 14, -8],
];
const banner = (p) => `
  <div class="es-art" style="--c:${esc(p.color)}">
    ${SQUARES.map(([x, y, s, r]) => `<i style="left:${x}px;top:${y}px;width:${s}px;height:${s}px;transform:rotate(${r}deg)"></i>`).join('')}
  </div>`;

export const mountProject = (start) => ({ top, bottom, ui, os }) => {
  top.classList.add('es');
  bottom.classList.add('es');
  let idx = Math.max(0, SHELF.indexOf(start));
  let p = SHELF[idx];

  // ── upper screen ──
  // Depth: the cream shelf behind the glass, the banner a little behind it,
  // its icon tile popping out, the text on the glass.
  top.innerHTML = `
    <div class="k-layer k-over k-bg-cream es-shelf d3" style="--z:-10"></div>
    <div class="es-top"></div>`;
  const topBox = top.querySelector('.es-top');
  let onTop = null; // the project the upper screen shows right now
  // q is the project to show: this page's own, or a neighbour previewed while
  // its icon sits in the middle of the fan (only the page's own counts as viewed)
  function paintTop(q = p) {
    if (q === p) once(`project/${p.id}`, `Viewed ${p.name}`);
    if (q === onTop) return;
    onTop = q;
    topBox.innerHTML = `
      <div class="es-banner d3" style="--z:-3">${banner(q)}</div>
      <div class="es-logo d3" style="--z:3;--c:${esc(q.color)}">
        <span class="es-logo-tile" style="--c:${esc(q.color)}">${iconOf(q)}</span>
        <span class="es-logo-name">${esc(q.short || q.name)}</span>
      </div>
      <div class="es-nametag d3" style="--z:1"><span>${esc(q.name)}</span></div>
      <p class="es-tagline d3" style="--z:0">${esc(q.tagline)}</p>
      <div class="es-tags d3" style="--z:0">${q.stack.map((s) => `<span class="es-chip">${esc(s)}</span>`).join('')}</div>`;
    // the info line holds what fits; the rest is counted and lives on Tech Stack
    const tags = topBox.querySelector('.es-tags');
    const chips = [...tags.children];
    let hidden = 0;
    while (tags.scrollWidth > tags.clientWidth + 1 && chips.length - hidden > 1) {
      chips[chips.length - 1 - hidden].remove();
      hidden++;
      tags.querySelector('.es-more')?.remove();
      tags.insertAdjacentHTML('beforeend', `<span class="es-chip es-more">+${hidden}</span>`);
    }
  }

  // ── touch screen ──
  bottom.innerHTML = `
    <div class="k-layer k-bg-cream"></div>
    <div class="es-page k-content"></div>`;
  const page = bottom.querySelector('.es-page');
  const corner = `<button type="button" class="es-corner" data-focus="menu" aria-label="Menu: all projects">${BOOK}</button>`;
  const head = (title) => `<div class="es-head"><span>${esc(title)}</span></div>`;
  let fanAt = 0; // which fan entry sits in the middle

  const goTo = (i, focus = 'fan') => {
    idx = (i + SHELF.length) % SHELF.length;
    p = SHELF[idx];
    fanAt = 0;
    paintTop();
    show('detail', focus);
  };

  const PAGES = {
    // ── the software page ──
    detail(focus = 'fan') {
      const n = SHELF.length;
      const prev = SHELF[(idx + n - 1) % n];
      const next = SHELF[(idx + 1) % n];
      const first = p.links?.[0];
      // ring order: centre, right, back-right, back-left, left
      const fan = [
        { id: 'details', label: 'More Details', art: thumb(p) },
        { id: 'stack', label: 'Tech Stack', art: `<span class="es-ico">${LAYERS}</span>` },
        { id: 'next', label: next.short || next.name, art: thumb(next) },
        { id: 'prev', label: prev.short || prev.name, art: thumb(prev) },
        { id: 'links', label: 'Links', art: `<span class="es-ico">${LINKS}</span>` },
      ];
      page.innerHTML = `
        ${corner}
        <button type="button" class="es-watch" data-focus="copy" ${first ? '' : 'disabled'}>
          <span>Copy Link</span><span class="es-disc">${CLIP}</span>
        </button>
        <div class="es-fan">
          ${fan
            .map(
              (f, k) => `
            <div class="es-ftile" data-k="${k}">
              <span class="es-face">${f.art}</span>
              <span class="es-flabel">${esc(f.label)}</span>
            </div>`,
            )
            .join('')}
          <div class="es-slot" data-focus="fan" data-cursor="none" role="button" aria-label="Open the middle entry"></div>
        </div>
        <div class="es-tag"><span></span></div>
        ${
          // a project that runs as an app here (Clamshell) opens it instead
          p.app
            ? `<button type="button" class="es-buy" data-focus="play">Play on This Console</button>`
            : first
              ? `<a class="es-buy" data-focus="buy" ${ext(first.url)}>${esc(verb(first))}</a>`
              : ''
        }
        <button type="button" class="es-small" data-focus="contact">Contact Me</button>`;

      const tiles = [...page.querySelectorAll('.es-ftile')];
      const tag = page.querySelector('.es-tag span');
      const layout = () => {
        tiles.forEach((t, k) => {
          let d = (k - fanAt + 5) % 5;
          if (d > 2) d -= 5;
          t.dataset.d = String(d);
        });
        tag.textContent = fan[fanAt].label;
        // a neighbour's icon in the middle previews that project up top
        const id = fan[fanAt].id;
        paintTop(id === 'next' ? next : id === 'prev' ? prev : p);
      };
      const turn = (step) => {
        fanAt = (fanAt + step + 5) % 5;
        layout();
      };
      const open = (id) => {
        if (id === 'next') goTo(idx + 1);
        else if (id === 'prev') goTo(idx - 1);
        else show(id);
      };
      layout();

      // tap a side tile to bring it round; tap (or A on) the middle to open it
      const fanEl = page.querySelector('.es-fan');
      let swipe = null;
      let swiped = false;
      ui.on(fanEl, 'click', (e) => {
        const t = e.target.closest('.es-ftile');
        if (!t || swiped) return;
        const d = Number(t.dataset.d);
        if (d) turn(d);
      });
      ui.on(fanEl, 'pointerdown', (e) => {
        swiped = false;
        swipe = { x: e.clientX, k: fanEl.offsetWidth / Math.max(1, fanEl.getBoundingClientRect().width) };
      });
      ui.on(fanEl, 'pointermove', (e) => {
        if (!swipe) return;
        const dx = (e.clientX - swipe.x) * swipe.k;
        if (Math.abs(dx) > 36) {
          turn(-Math.sign(dx));
          swipe.x = e.clientX;
          swiped = true;
        }
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => ui.on(fanEl, t, () => (swipe = null)));
      const slot = page.querySelector('.es-slot');
      onKey(slot, (action) => {
        if (action === 'left') turn(-1);
        else if (action === 'right') turn(1);
        else return false;
        return true;
      });

      ui.bar('slabs', [{ label: 'Back', key: 'b', onPress: 'close' }]);
      ui.nav(page, {
        cursor: 'orange',
        initial: focus,
        onActivate: (el) => {
          const id = el.dataset.focus;
          if (id === 'fan') {
            if (!swiped) open(fan[fanAt].id);
          } else if (id === 'menu') show('menu');
          else if (id === 'copy') copyLink();
          else if (id === 'contact' || id === 'play') {
            const target = id === 'play' ? p.app : 'contact';
            const i = os.apps.findIndex((a) => a.id === target);
            if (id === 'play') track(`project/${p.id}/play`, `${p.name}: opened ${os.apps[i]?.title || target}`);
            if (i >= 0) os.launch(i);
          }
          // the blue button is a real link: the browser opens it
        },
      });
    },

    // ── More Details: the write-up as scrolling text ──
    details() {
      page.innerHTML = `
        ${corner}
        ${head('More Details')}
        <div class="es-panel"><div class="k-scroll es-text"><div>
          <h2>${esc(p.name)}</h2>
          ${p.description.map((d) => `<p>${esc(d)}</p>`).join('')}
        </div></div></div>
        <div class="k-sbar es-sbar"></div>`;
      const text = page.querySelector('.es-text');
      ui.scroller(text, page.querySelector('.es-sbar'), { step: 44 });
      const end = () => text.scrollTop + text.clientHeight >= text.scrollHeight - 8 && once(`project/${p.id}/details/end`, `${p.name}: read the whole write-up`);
      ui.on(text, 'scroll', end, { passive: true });
      ui.after(1500, end); // short enough to fit without scrolling
      sub('details');
    },

    // ── Links: one row per link, each opening in a new tab ──
    links() {
      page.innerHTML = `
        ${corner}
        ${head('Links')}
        <div class="k-scroll es-list"><div>
          ${(p.links || [])
            .map(
              (l, i) => `
            <a class="es-row" data-focus="l${i}" ${ext(l.url)}>
              <span class="es-row-ico">${LINKS}</span>
              <span class="es-row-main"><b>${esc(l.label)}</b><small>${esc(host(l.url))}</small></span>
              <span class="es-row-out">${ICONS.arrow}</span>
            </a>`,
            )
            .join('')}
        </div></div>`;
      sub('links', 'l0');
    },

    // ── Tech Stack: every entry as a tag ──
    stack() {
      page.innerHTML = `
        ${corner}
        ${head('Tech Stack')}
        <div class="es-panel es-stack">${p.stack.map((s) => `<span class="es-chip big">${esc(s)}</span>`).join('')}</div>`;
      sub('stack');
    },

    // ── Menu: the other write-ups, as the eShop menu list ──
    menu() {
      page.innerHTML = `
        ${corner}
        ${head('Projects')}
        <div class="k-scroll es-list"><div>
          ${SHELF.map(
            (q, i) => `
            <button type="button" class="es-row${i === idx ? ' is-here' : ''}" data-focus="p${i}" data-i="${i}">
              ${thumb(q)}
              <span class="es-row-main"><b>${esc(q.name)}</b><small>${i === idx ? 'Viewing now' : esc(q.stack.slice(0, 3).join(' · '))}</small></span>
            </button>`,
          ).join('')}
        </div></div>
        <div class="k-sbar es-sbar es-sbar-list"></div>`;
      ui.scroller(page.querySelector('.es-list'), page.querySelector('.es-sbar'), { step: 52, keys: false });
      sub('menu', `p${idx}`, (el) => el.dataset.i != null && goTo(Number(el.dataset.i)));
    },
  };

  // a sub-page: Back returns to the software page; the corner tab is the Menu
  function sub(from, initial = 'menu', activate) {
    ui.bar('slabs', [{ label: 'Back', key: 'b', onPress: () => show('detail') }]);
    ui.nav(page, {
      cursor: 'orange',
      initial,
      onActivate: (el) => {
        if (el.dataset.focus === 'menu') {
          if (from !== 'menu') show('menu');
        } else activate?.(el);
      },
    });
  }

  function show(next, focus) {
    if (next !== 'detail') {
      once(`project/${p.id}/${next}`, `${p.name}: opened ${next}`);
      paintTop(); // a sub-page is about this project, not a previewed neighbour
    }
    ui.keyScroll = null;
    page.dataset.view = next;
    PAGES[next](focus);
  }

  // "Add to Watch List" here copies the first link, or shows it to copy by hand
  async function copyLink() {
    const url = p.links?.[0]?.url;
    if (!url) return;
    track(`project/${p.id}/copy-link`, `${p.name}: copied the link`);
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      ok = false;
    }
    await ui.dialog({
      skin: 'home',
      text: ok ? `Link copied.\n\n${host(url)}` : `Copy this link:\n\n${url}`,
      buttons: [{ label: 'OK', glyph: 'a' }],
    });
  }

  // the blue button and the Links rows are real links: count the click
  ui.on(page, 'click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a) return;
    const l = p.links?.find((x) => x.url === a.getAttribute('href'));
    track(`project/${p.id}/link/${slug(l?.label || host(a.href))}`, `${p.name}: opened ${l?.label || host(a.href)}`);
  });

  paintTop();
  show('detail');
};
