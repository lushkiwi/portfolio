// Paper Pilot: a one-button game. The flight runs on the upper screen at the
// LCD's own 400×240 (one canvas pixel per LCD pixel), drawn as an ink doodle on
// notebook paper. The touch screen is a Game Notes page (ref3ds
// gamenotes-*.png): the whole page is the flap button, with the score and best
// written on it, over the charcoal toolbar (Close · Fly · Pause · Restart ·
// Best). Pausing shows HOME's "Suspended Software" panel over the blurred
// frame and HOME's light "Close │ Resume" bar (home-*.png).
//
// The game is the same game as before: the simulation still runs in the old
// 600×360 world with the same constants, and is drawn at 2/3 scale.
import { glyph } from '../kit.js';
import { esc } from '../ui.js';
import './game.css';

// the world the physics runs in, and the screen it's drawn on
const W = 600;
const H = 360;
const SW = 400;
const SH = 240;
const K = SW / W; // world → screen px
const OVER = 18; // the background canvas overscans for the parallax

const GRAVITY = 1150;
const FLAP = -335;
const SPEED = 172;
const GAP = 124;
const GATE_W = 44;
const SPACING = 225;
const PLANE_X = 150;
const RADIUS = 10;
const BEST_KEY = 'paper-pilot-best';

export function loadBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}
function saveBest(v) {
  try {
    localStorage.setItem(BEST_KEY, String(v));
  } catch {
    /* no storage: the best score lasts for this visit only */
  }
}

// chunky 5×7 digits for the score on the canvas
const DIGITS = [
  '01110100011000110001100011000101110',
  '00100011000010000100001000010001110',
  '01110100010000100010001000100011111',
  '11110000010000101110000010000111110',
  '00010001100101010010111110001000010',
  '11111100001111000001000011000101110',
  '00110010001000011110100011000101110',
  '11111000010001000100010000100001000',
  '01110100011000101110100011000101110',
  '01110100011000101111000010001001100',
];

// white line icons for the toolbar and panels
const I = {
  plane:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 4 2 11.2l6.6 2.6L22 4 10.8 15.6l1.4 5.6 3-4.4L22 4z" fill="currentColor"/><path d="M8.6 13.8 22 4" stroke="var(--ink2,#2f3231)" stroke-width="1.2"/></svg>',
  pause: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4" y="3" width="4.4" height="14" rx="1" fill="currentColor"/><rect x="11.6" y="3" width="4.4" height="14" rx="1" fill="currentColor"/></svg>',
  play: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3l12 7-12 7z" fill="currentColor"/></svg>',
  restart:
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.4 7.6A6.4 6.4 0 1 1 3.8 12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M2.6 2.6v6.2h6.2z" fill="currentColor"/></svg>',
  star: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8l2.5 5.3 5.8.7-4.3 4 1.1 5.8L10 14.8l-5.1 2.8 1.1-5.8-4.3-4 5.8-.7z" fill="currentColor"/></svg>',
};

export function mount({ top, bottom, ui, app }) {
  top.classList.add('k-skin-home', 'pp');
  bottom.classList.add('k-skin-home', 'pp');

  // ── upper screen: two canvases for depth, and the HOME-style panels ──
  top.innerHTML = `
    <canvas class="pp-bg d3" style="--z:-8" width="${SW + OVER * 2}" height="${SH + OVER * 2}" aria-hidden="true"></canvas>
    <canvas class="pp-fg d3" style="--z:0" width="${SW}" height="${SH}" aria-label="Paper Pilot"></canvas>
    <div class="pp-panel pp-msg d3" style="--z:4" hidden>
      <p class="pp-strip"></p>
      <div class="pp-body"></div>
      <p class="pp-foot"></p>
    </div>
    <div class="pp-susp d3" style="--z:3" hidden>
      <div class="pp-panel pp-big">
        <p class="pp-strip">Suspended Software</p>
        <div class="pp-icon">${I.plane}</div>
        <p class="pp-name">${esc(app.title)}</p>
        <p class="pp-foot">${glyph('a')}Resume suspended software</p>
      </div>
    </div>`;
  const bg = top.querySelector('.pp-bg');
  const fg = top.querySelector('.pp-fg');
  const bx = bg.getContext('2d');
  const fx = fg.getContext('2d');
  const msg = top.querySelector('.pp-msg');
  const susp = top.querySelector('.pp-susp');
  // HOME's status bar shows over suspended software
  ui.status(susp);

  // ── touch screen: a Game Notes page over its charcoal toolbar ──
  bottom.innerHTML = `
    <div class="k-layer pp-desk"></div>
    <div class="pp-page" data-flap>
      <div class="pp-score"><span>Score</span><b data-score>0</b></div>
      <div class="pp-best"><span>Best</span><b data-best>0</b></div>
      <button type="button" class="pp-fly" data-focus="fly" data-flap>
        <span class="pp-fly-ico">${I.plane}</span>
        <span class="pp-fly-txt"><b>Fly!</b><small>${glyph('a')}or tap the page</small></span>
      </button>
      <div class="pp-paused" hidden><p>Paused</p><small>${glyph('a')}or tap the page to resume</small></div>
    </div>
    <div class="pp-tools">
      <button type="button" class="pp-t" data-focus="t-close" data-act="close" aria-label="Close">${glyph('close')}</button>
      <button type="button" class="pp-t" data-focus="t-fly" data-act="fly" aria-label="Fly">${I.plane}</button>
      <button type="button" class="pp-t" data-focus="t-pause" data-act="pause" aria-label="Pause">${I.pause}</button>
      <button type="button" class="pp-t" data-focus="t-restart" data-act="restart" aria-label="Restart">${I.restart}</button>
      <div class="pp-t pp-t-best">${I.star}<span>Best</span><b data-best>0</b></div>
    </div>`;
  const page = bottom.querySelector('.pp-page');
  const tools = bottom.querySelector('.pp-tools');
  const scoreEl = bottom.querySelector('[data-score]');
  const bestEls = bottom.querySelectorAll('[data-best]');
  const flyCell = tools.querySelector('[data-act="fly"]');
  const pauseCell = tools.querySelector('[data-act="pause"]');

  let best = loadBest();
  const showBest = () => bestEls.forEach((el) => (el.textContent = best));
  showBest();

  // ── the game ──
  let mode = 'ready'; // ready | play | dead
  let paused = false;
  let y = H / 2;
  let vy = 0;
  let gates = [];
  let score = 0;
  let time = 0;
  let deadAt = 0;
  let scroll = 0; // how far the paper has moved, for the background
  let newBest = false;
  const trail = [];
  // doodled clouds on the paper, drifting at half speed
  const clouds = Array.from({ length: 5 }, (_, i) => ({ x: i * 96 + Math.random() * 40, y: 30 + Math.random() * 150, s: 0.7 + Math.random() * 0.6 }));

  function reset() {
    y = H / 2;
    vy = 0;
    gates = [];
    score = 0;
    trail.length = 0;
    newBest = false;
    scoreEl.textContent = 0;
  }

  function flap() {
    if (paused) return resume();
    if (mode === 'dead') {
      if (time - deadAt < 0.4) return;
      reset();
    }
    mode = 'play';
    vy = FLAP;
    paint();
  }

  function die() {
    mode = 'dead';
    deadAt = time;
    if (score > best) {
      best = score;
      newBest = true;
      saveBest(best);
      showBest();
    }
    paint();
  }

  function pause() {
    if (mode !== 'play' || paused) return;
    paused = true;
    paint();
  }
  function resume() {
    if (!paused) return;
    paused = false;
    paint();
  }
  function restart() {
    paused = false;
    reset();
    mode = 'ready';
    paint();
  }

  function update(dt) {
    if (paused) return;
    time += dt;
    if (mode !== 'dead') scroll += SPEED * dt;

    if (mode === 'ready') {
      y = H / 2 + Math.sin(time * 3) * 9;
      vy = Math.cos(time * 3) * 27;
      return;
    }

    vy += GRAVITY * dt;
    y += vy * dt;

    if (mode === 'dead') {
      y = Math.min(y, H - RADIUS);
      return;
    }

    trail.push({ x: PLANE_X - 12, y, life: 1 });
    for (const p of trail) {
      p.x -= SPEED * dt;
      p.life -= dt * 2.2;
    }
    while (trail.length && trail[0].life <= 0) trail.shift();

    const last = gates[gates.length - 1];
    if (!last || last.x < W - SPACING) {
      const margin = GAP / 2 + 34;
      gates.push({ x: W + 10, gapY: margin + Math.random() * (H - margin * 2), passed: false, n: Math.random() });
    }
    for (const g of gates) {
      g.x -= SPEED * dt;
      if (!g.passed && g.x + GATE_W < PLANE_X - RADIUS) {
        g.passed = true;
        score += 1;
        scoreEl.textContent = score;
      }
      const overlapsX = PLANE_X + RADIUS > g.x && PLANE_X - RADIUS < g.x + GATE_W;
      if (overlapsX && (y - RADIUS < g.gapY - GAP / 2 || y + RADIUS > g.gapY + GAP / 2)) die();
    }
    if (gates.length && gates[0].x < -GATE_W - 20) gates.shift();
    if (y + RADIUS > H || y - RADIUS < 0) die();
  }

  // ── drawing, in screen px; every edge lands on whole pixels ──
  const r = Math.round;
  const INK = '#24272a';
  const RED = '#e2412f';
  const BLUE = '#2f6fd6';

  // the paper: ruled lines and a margin, scrolling with the flight
  function drawPaper() {
    const w = SW + OVER * 2;
    const h = SH + OVER * 2;
    bx.fillStyle = '#fbfbf6';
    bx.fillRect(0, 0, w, h);
    const off = r((scroll * K * 0.35) % 24);
    bx.fillStyle = '#d5e3ef';
    for (let ly = 14; ly < h; ly += 16) bx.fillRect(0, ly, w, 1);
    // faint squares like graph paper, scrolling
    bx.fillStyle = '#ecf1f5';
    for (let lx = -off; lx < w; lx += 24) bx.fillRect(lx, 0, 1, h);
    // doodled clouds: blue-grey ink outlines
    for (const c of clouds) {
      let x = c.x - ((scroll * K * 0.5) % (w + 120));
      if (x < -80) x += w + 120;
      cloud(r(x), r(c.y), c.s);
    }
  }
  function cloud(x, y, s) {
    bx.strokeStyle = '#9db4c8';
    bx.fillStyle = '#ffffff';
    bx.lineWidth = 2;
    bx.beginPath();
    const bumps = [
      [0, 0, 9],
      [12, -6, 11],
      [26, -2, 10],
      [36, 3, 7],
      [18, 5, 9],
    ];
    for (const [dx, dy, rr] of bumps) {
      bx.moveTo(x + dx * s + rr * s, y + dy * s);
      bx.arc(x + dx * s, y + dy * s, rr * s, 0, Math.PI * 2);
    }
    bx.stroke();
    bx.fill();
  }

  // a gate: a hatched red block with an ink outline and a thicker lip at the gap
  function drawGate(gx, y0, y1, lipAt) {
    const x = r(gx * K);
    const w = r(GATE_W * K);
    const t = r(y0 * K);
    const b = r(y1 * K);
    fx.fillStyle = '#fde3dc';
    fx.fillRect(x, t, w, b - t);
    // diagonal marker hatching, clipped to the block
    fx.save();
    fx.beginPath();
    fx.rect(x, t, w, b - t);
    fx.clip();
    fx.fillStyle = RED;
    for (let d = t - w; d < b; d += 5) {
      for (let i = 0; i < w; i++) fx.fillRect(x + i, d + i, 1, 2);
    }
    fx.restore();
    fx.fillStyle = INK;
    fx.fillRect(x, t, 2, b - t);
    fx.fillRect(x + w - 2, t, 2, b - t);
    // the lip
    const ly = lipAt === 'bottom' ? b - 8 : t;
    fx.fillStyle = '#fff6f2';
    fx.fillRect(x - 3, ly, w + 6, 8);
    fx.fillStyle = RED;
    fx.fillRect(x - 1, ly + 2, w + 2, 4);
    fx.strokeStyle = INK;
    fx.lineWidth = 2;
    fx.strokeRect(x - 2, ly + 1, w + 4, 6);
  }

  // the paper plane: a white dart with an ink outline and a blue fold
  function drawPlane() {
    const px = PLANE_X * K;
    const py = y * K;
    const a = Math.max(-0.55, Math.min(1.25, vy / 520));
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const pt = (dx, dy) => [r(px + dx * ca - dy * sa) + 0.5, r(py + dx * sa + dy * ca) + 0.5];
    const poly = (pts, fill, stroke) => {
      fx.beginPath();
      pts.forEach(([dx, dy], i) => fx[i ? 'lineTo' : 'moveTo'](...pt(dx, dy)));
      fx.closePath();
      if (fill) {
        fx.fillStyle = fill;
        fx.fill();
      }
      if (stroke) {
        fx.strokeStyle = stroke;
        fx.lineWidth = 2;
        fx.lineJoin = 'round';
        fx.stroke();
      }
    };
    poly([[12, 0], [-10, -7], [-5, 0], [-10, 7]], '#ffffff', INK);
    poly([[12, 0], [-5, 0], [-8, 5]], '#a9c4ee', null);
    fx.strokeStyle = BLUE;
    fx.lineWidth = 1;
    fx.beginPath();
    fx.moveTo(...pt(11, 0));
    fx.lineTo(...pt(-5, 0));
    fx.stroke();
  }

  // a number in the chunky digit font, s px per dot, with an ink outline
  function drawNumber(n, cx, ty, s) {
    const str = String(n);
    const cw = 6 * s;
    const x0 = r(cx - (str.length * cw - s) / 2);
    for (const pass of [0, 1]) {
      fx.fillStyle = pass ? '#ffffff' : INK;
      const o = pass ? 0 : 2;
      [...str].forEach((ch, i) => {
        const bits = DIGITS[ch.charCodeAt(0) - 48];
        for (let j = 0; j < 35; j++) {
          if (bits[j] !== '1') continue;
          const gx = x0 + i * cw + (j % 5) * s;
          const gy = ty + Math.floor(j / 5) * s;
          fx.fillRect(gx - o, gy - o, s + o * 2, s + o * 2);
        }
      });
    }
  }

  function draw() {
    drawPaper();
    fx.clearRect(0, 0, SW, SH);
    for (const g of gates) {
      drawGate(g.x, -GATE_W, g.gapY - GAP / 2, 'bottom');
      drawGate(g.x, g.gapY + GAP / 2, H + GATE_W, 'top');
    }
    // the trail: little pencil dots
    fx.fillStyle = '#7f8c99';
    for (const p of trail) {
      if (p.life < 0.15) continue;
      const s = p.life > 0.6 ? 2 : 1;
      fx.fillRect(r(p.x * K), r(p.y * K), s, s);
    }
    drawPlane();
    if (mode === 'play') drawNumber(score, SW / 2, 12, 4);
  }

  // ── the panels and the touch screen follow the mode ──
  const strip = msg.querySelector('.pp-strip');
  const body = msg.querySelector('.pp-body');
  const foot = msg.querySelector('.pp-foot');
  let barMode = '';
  function paint() {
    msg.hidden = mode === 'play' || paused;
    if (mode === 'ready') {
      strip.textContent = 'Paper Pilot';
      body.innerHTML = `<span class="pp-icon">${I.plane}</span><span class="pp-line">Thread the plane through the gates.</span>`;
      foot.innerHTML = `${glyph('a')}Fly`;
    } else if (mode === 'dead') {
      strip.textContent = newBest ? 'New Best!' : 'Crashed!';
      body.innerHTML = `<span class="pp-num">${score}</span><span class="pp-line">${newBest ? 'Your best yet.' : `Best: ${best}`}</span>`;
      foot.innerHTML = `${glyph('a')}Try again`;
    }
    susp.hidden = !paused;
    top.classList.toggle('pp-is-paused', paused);
    bottom.querySelector('.pp-paused').hidden = !paused;
    flyCell.classList.toggle('is-on', mode === 'play' && !paused);
    pauseCell.classList.toggle('is-on', paused);
    pauseCell.classList.toggle('is-disabled', mode !== 'play' && !paused);
    // paused: HOME's light Close │ Resume bar replaces the toolbar
    const want = paused ? 'home' : 'tools';
    if (want !== barMode) {
      barMode = want;
      tools.hidden = paused;
      if (paused) {
        ui.bar('light', [
          { label: 'Close', glyph: 'close', dark: true, onPress: 'close', width: 106 },
          { label: 'Resume', glyph: 'a', key: 'a', onPress: resume },
        ]);
        ui.nav(bottom, { items: '.none', cursor: 'none' });
      } else {
        ui.bar(null);
        ui.nav(bottom, { initial: 'fly', cursor: 'ring' });
      }
    }
  }

  let raf = 0;
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(Math.max(now - last, 0) / 1000, 1 / 30);
    last = now;
    update(dt);
    if (!paused) draw();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  ui.cleanup(() => cancelAnimationFrame(raf));

  // pointer: the flight and the page flap on touch-down (no waiting for click)
  const onFlap = (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    flap();
  };
  ui.on(fg, 'pointerdown', onFlap);
  ui.on(page, 'pointerdown', (e) => {
    if (!paused) onFlap(e);
  });
  ui.on(bottom.querySelector('.pp-paused'), 'pointerdown', (e) => {
    e.preventDefault();
    resume();
  });
  // the fly button flaps on pointerdown above; A reaches it through the nav
  ui.on(bottom.querySelector('.pp-fly'), 'click', (e) => {
    if (e.detail === 0) flap(); // keyboard/A click, not a pointer one
  });
  ui.on(tools, 'click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.classList.contains('is-disabled')) return;
    const a = el.dataset.act;
    if (a === 'close') ui.close();
    else if (a === 'fly') flap();
    else if (a === 'pause') (paused ? resume : pause)();
    else if (a === 'restart') restart();
  });
  // a hidden tab pauses the flight rather than letting it crash
  ui.on(document, 'visibilitychange', () => document.hidden && pause());

  paint();

  return {
    input(action) {
      if (paused) {
        if (action === 'a' || action === 'start' || action === 'x' || action === 'y') {
          resume();
          return true;
        }
        return action !== 'b' && action !== 'home';
      }
      // A and up flap from anywhere, unless the D-pad has put the cursor on
      // the toolbar: then the nav has the D-pad and A
      const onTools = bottom.classList.contains('k-cursor-on') && tools.contains(ui.navObj?.current());
      if (!onTools && (action === 'a' || action === 'up')) {
        flap();
        return true;
      }
      if (action === 'start' || action === 'x') {
        pause();
        return true;
      }
      if (action === 'y' || action === 'select') {
        restart();
        return true;
      }
      if (action === 'b') {
        ui.press(tools.querySelector('[data-act="close"]'), () => ui.close());
        return true;
      }
      return false;
    },
  };
}
