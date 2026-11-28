// Résumé, built as the Health & Safety / e-manual viewer (ref3ds
// healthsafety-contents.png, healthsafety-page-back-enlarge.png).
// Contents: the touch screen holds the white "Contents" sheet with numbered
// chapter rows under coloured section bars; the upper screen is the manual's
// cover. A chapter opens as one long manual page that starts on the upper
// screen and carries on down the touch screen, scrolled with the D-pad, a
// drag, or the wheel; ◀ ▶ turn to the previous / next chapter.
import { profile, work, education, certifications, resume } from '../../content.js';
import { esc } from '../ui.js';
import { track, once, slug } from '../../metrics.js';
import './resume.css';

// section colours: the lime is measured; the others are picked to sit beside it
const SEC = {
  top: '#ee7186',
  Experience: '#97c75c',
  Education: '#5fb3d9',
  Certifications: '#f0a23c',
  Skills: '#a98bd6',
  'Résumé PDF': '#ee7186',
};
const UP = 240; // page px shown on the upper screen
const DOWN = 212; // page px shown on the touch screen, above the bar
const STEP = 44; // one D-pad press: two lines of body text

const file = resume.pdf ? resume.pdf.split('/').pop() : '';

// ── the pages ──────────────────────────────────────────────────────────────
const facts = (rows) =>
  `<dl class="rs-facts">${rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
    .join('')}</dl>`;
const bullets = (items) => `<ul class="rs-list">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;

function buildChapters() {
  const ch = [];
  ch.push({
    sec: null,
    title: 'Summary',
    body: `
      <p class="rs-name">${esc(profile.name)}</p>
      ${facts([
        ['Studying', String(profile.title).split(' · ')[0]],
        ['Working', String(profile.title).split(' · ')[1]],
        ['Based in', profile.location],
      ])}
      <p class="rs-p">${esc(resume.summary)}</p>`,
  });
  for (const w of work) {
    ch.push({
      sec: 'Experience',
      title: w.company,
      head: w.role,
      body: `
        ${facts([
          ['Company', w.company],
          ['Period', w.period],
          ['Location', w.location],
        ])}
        <p class="rs-p">${esc(w.summary)}</p>
        ${w.highlights?.length ? `<h3 class="rs-sub">Highlights</h3>${bullets(w.highlights)}` : ''}`,
    });
  }
  for (const e of education) {
    ch.push({
      sec: 'Education',
      title: e.degree,
      body: `
        ${facts([
          ['School', e.school],
          ['Period', e.period],
        ])}
        ${e.notes ? `<p class="rs-p">${esc(e.notes)}</p>` : ''}`,
    });
  }
  for (const c of certifications) {
    ch.push({
      sec: 'Certifications',
      title: c.name,
      body: `
        ${facts([
          ['Issued by', c.issuer],
          ['Date', c.period],
        ])}
        ${c.notes ? `<h3 class="rs-sub">Covers</h3><p class="rs-p">${esc(c.notes)}</p>` : ''}`,
    });
  }
  for (const g of profile.skillGroups || [{ label: 'Skills', items: profile.skills }]) {
    // short words go in two columns; longer ones get the full line
    const cols = g.items.every((t) => t.length <= 11) ? ' rs-cols' : '';
    ch.push({ sec: 'Skills', title: g.label, body: `<ul class="rs-list${cols}">${g.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` });
  }
  if (resume.pdf) ch.push({ sec: 'Résumé PDF', title: 'Download the PDF', pdf: true });
  return ch.map((c, i) => ({ ...c, n: i + 1, color: SEC[c.sec || 'top'] }));
}

function pageHtml(c, next) {
  return `
    <div class="rs-pagehead" style="--c:${c.color}">
      <span class="rs-num">${c.n}</span><span class="rs-sec">${esc(c.sec || 'Résumé')}</span>
    </div>
    <h2 class="rs-title">${esc(c.head || c.title)}</h2>
    <div class="rs-crule" style="--c:${c.color}"></div>
    ${c.body}
    <p class="rs-end">${next ? `▶ Next: ${esc(next.title)}` : 'End of the résumé'}</p>`;
}

export function mount({ top, bottom, ui }) {
  top.classList.add('k-skin-home', 'rs');
  bottom.classList.add('k-skin-home', 'rs');
  const chapters = buildChapters();
  const roles = String(profile.title).split(' · ');

  // ── PDF: the HOME dialog offers Open (new tab) or Save ──
  async function pdf() {
    if (!resume.pdf) return;
    const i = await ui.dialog({
      skin: 'home',
      text: `Résumé PDF\n${file}\n\nSave a copy, or open it\nin a new tab?`,
      buttons: [{ label: 'Cancel', glyph: 'b' }, { label: 'Open' }, { label: 'Save' }],
      cancel: 0,
      focus: 2,
    });
    if (i === 1 || i === 2) track(`resume/${i === 1 ? 'open' : 'save'}`, `Résumé PDF: ${i === 1 ? 'opened' : 'saved'}`);
    if (i === 1) window.open(resume.pdf, '_blank', 'noopener');
    else if (i === 2) {
      // `download` saves it where the browser honours it (same origin); where it
      // doesn't (iOS Safari) target=_blank opens it without leaving the console
      const a = document.createElement('a');
      a.href = resume.pdf;
      a.download = file;
      a.target = '_blank';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }

  let mode = 'contents';
  let cur = 0; // chapter shown or focused
  let page = null; // { s, max, set(s) } while a page is open

  // ── contents ────────────────────────────────────────────────────────────
  function showContents(focus = 0) {
    mode = 'contents';
    page = null;
    top.innerHTML = `
      <div class="k-layer k-over rs-frame d3" style="--z:-8"></div>
      <div class="rs-cover d3" style="--z:-2">
        <p class="rs-cover-k">Résumé</p>
        <p class="rs-cover-name">${esc(profile.name)}</p>
        ${roles.map((r) => `<p class="rs-cover-role">${esc(r)}</p>`).join('')}
        <p class="rs-cover-loc">${esc(profile.location)}</p>
      </div>
      <div class="rs-peek d3" style="--z:3">
        <span class="rs-num"></span><span class="rs-peek-t"></span><span class="rs-peek-a"></span>
      </div>`;
    let last = null;
    bottom.innerHTML = `
      <div class="k-layer rs-frame"></div>
      <div class="k-scroll rs-toc">
        <div class="rs-sheet">
          <p class="rs-head">Contents</p>
          ${chapters
            .map((c) => {
              const bar = c.sec && c.sec !== last ? `<div class="k-hsec rs-hsec" style="background:${c.color}">${esc(c.sec)}</div>` : '';
              last = c.sec;
              return `${bar}<button type="button" class="k-hrow rs-row" data-focus="${c.n}" style="--c:${c.color}">
                <span class="rs-num">${c.n}</span><span class="rs-rt">${esc(c.title)}</span></button>`;
            })
            .join('')}
        </div>
      </div>
      <div class="k-sbar k-home rs-tsbar"></div>`;
    ui.bar('light', [
      { label: 'Close', glyph: 'close', dark: true, key: 'b', onPress: 'close' },
      { label: 'Download PDF', glyph: 'y', disabled: !resume.pdf, onPress: pdf },
    ]);
    const peek = (el) => {
      const c = chapters[Number(el.dataset.focus) - 1];
      cur = c.n - 1;
      const p = top.querySelector('.rs-peek');
      p.style.setProperty('--c', c.color);
      p.querySelector('.rs-num').textContent = c.n;
      p.querySelector('.rs-peek-t').textContent = c.title;
      p.querySelector('.rs-peek-a').textContent = c.pdf ? 'Ⓐ Save or open' : 'Ⓐ Read';
    };
    ui.scroller(bottom.querySelector('.rs-toc'), bottom.querySelector('.rs-tsbar'), { keys: false });
    const nav = ui.nav(bottom.querySelector('.rs-toc'), {
      initial: String(focus + 1),
      onFocus: peek,
      onActivate: (el) => {
        const c = chapters[Number(el.dataset.focus) - 1];
        if (c.pdf) pdf();
        else showPage(c.n - 1);
      },
    });
    // come back to the row we left, scrolled into view
    const el = nav.current();
    if (el) {
      peek(el);
      const sc = bottom.querySelector('.rs-toc');
      sc.scrollTop = Math.max(0, el.offsetTop - 70);
    }
  }

  // ── a page: one column, the top on the upper screen, the rest below ────
  function showPage(i) {
    mode = 'page';
    cur = i;
    const c = chapters[i];
    const key = `resume/chapter/${c.n}-${slug(c.title)}`;
    once(key, `Résumé: read ${c.title}`);
    const next = chapters[i + 1] && !chapters[i + 1].pdf ? chapters[i + 1] : null;
    const html = pageHtml(c, next);
    top.innerHTML = `
      <div class="k-layer k-over rs-frame d3" style="--z:-8"></div>
      <div class="rs-win rs-win-top d3" style="--z:-1"><div class="rs-page" style="--c:${c.color}">${html}</div></div>
      <div class="rs-ind d3" style="--z:0"><i></i></div>`;
    bottom.innerHTML = `<div class="rs-win rs-win-bot"><div class="rs-page" style="--c:${c.color}" aria-hidden="true">${html}</div></div>`;
    ui.bar('light', [
      { label: '', glyph: 'close', dark: true, width: 40, onPress: 'close' },
      { label: 'Back', glyph: 'b', key: 'b', width: 120, onPress: () => showContents(cur) },
      { label: 'Download PDF', glyph: 'y', disabled: !resume.pdf, onPress: pdf },
    ]);
    ui.nav(bottom, { cursor: 'none' });
    ui.keyScroll = null;

    const [pa, pb] = [top.querySelector('.rs-page'), bottom.querySelector('.rs-page')];
    const thumb = top.querySelector('.rs-ind i');
    const H = pa.offsetHeight;
    const max = Math.max(0, H - UP - DOWN);
    const room = 224; // indicator track height
    const th = Math.max(24, Math.round((room * (UP + DOWN)) / Math.max(H, UP + DOWN)));
    thumb.style.height = `${th}px`;
    top.querySelector('.rs-ind').classList.toggle('is-idle', max === 0);
    page = {
      s: 0,
      max,
      set(s, smooth = true) {
        this.s = Math.round(Math.max(0, Math.min(max, s)));
        for (const p of [pa, pb]) p.classList.toggle('is-smooth', smooth);
        pa.style.transform = `translateY(${-this.s}px)`;
        pb.style.transform = `translateY(${-this.s - UP}px)`;
        thumb.style.transform = `translateY(${max ? Math.round(((room - th) * this.s) / max) : 0}px)`;
        if (this.s >= max - 4) once(`${key}/end`, `Résumé: reached the end of ${c.title}`);
      },
    };
    page.set(0, false);

    // drag the touch-screen half of the page; the wheel works on either screen
    const win = bottom.querySelector('.rs-win');
    let drag = null;
    ui.on(win, 'pointerdown', (e) => {
      const k = win.offsetHeight / Math.max(1, win.getBoundingClientRect().height);
      drag = { y: e.clientY, s: page.s, k, id: e.pointerId };
      win.setPointerCapture(e.pointerId);
    });
    ui.on(win, 'pointermove', (e) => {
      if (drag && e.pointerId === drag.id) page.set(drag.s - (e.clientY - drag.y) * drag.k, false);
    });
    for (const t of ['pointerup', 'pointercancel']) ui.on(win, t, () => (drag = null));
    for (const s of [top, bottom]) {
      ui.on(
        s.querySelector('.rs-win'),
        'wheel',
        (e) => {
          e.preventDefault();
          page.set(page.s + e.deltaY * 0.6, false);
        },
        { passive: false },
      );
    }
  }

  // previous / next chapter, skipping the PDF entry
  const turn = (d) => {
    const j = cur + d;
    if (j < 0 || j >= chapters.length || chapters[j].pdf) return;
    showPage(j);
  };

  showContents(0);

  return {
    input(action) {
      if (action === 'y' || action === 'x') {
        if (action === 'y') pdf();
        else ui.close();
        return true;
      }
      if (mode !== 'page' || !page) return false;
      if (action === 'up' || action === 'down') page.set(page.s + (action === 'up' ? -STEP : STEP));
      else if (action === 'left' || action === 'right') turn(action === 'left' ? -1 : 1);
      else if (action === 'a') page.set(page.s >= page.max ? 0 : page.s + DOWN - STEP);
      else return false;
      return true;
    },
  };
}
