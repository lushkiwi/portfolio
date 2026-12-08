import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import '@fontsource-variable/nunito';
import './styles.css';
import { createDevice, SPEC, SHELL_COLORS } from './device.js';
import { createGba, createDsLite, create3ds } from './handhelds.js';
import { createPlay } from './play.js';
import { studioEnvironment } from './materials.js';
import { initStylus } from './stylus.js';
import { buttonFor, keyOf } from './os/keymap.js';
import { OS } from './os/os.js';
import { track, once, firstFrame, slug } from './metrics.js';
import { projects } from './content.js';
import { esc } from './os/ui.js';

const DEG = Math.PI / 180;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage unavailable: the choice just won't persist */
    }
  },
};

// ── renderers ────────────────────────────────────────────────────────────────
const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (err) {
  once('problem/no-webgl', 'The browser couldn’t start WebGL');
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1;

const cssRenderer = new CSS3DRenderer({ element: document.getElementById('css3d') });
// The 3D layer never scrolls. Focusing something inside it (an emulator focuses
// its canvas as it starts, maybe while its console is still off to the side)
// would scroll it to bring that into view, and slide every screen off its
// console.
cssRenderer.domElement.addEventListener('scroll', (e) => {
  e.currentTarget.scrollLeft = 0;
  e.currentTarget.scrollTop = 0;
});

const scene = new THREE.Scene();
scene.environment = studioEnvironment(renderer);
scene.environmentIntensity = 1;
renderer.shadowMap.enabled = true;

const FOV = 30;
const TAN = Math.tan((FOV * Math.PI) / 360);
const camera = new THREE.PerspectiveCamera(FOV, 1, 40, 4000);

const key = new THREE.DirectionalLight(0xffffff, 1.5);
key.position.set(-180, 260, 320);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = key.shadow.camera.bottom = -125;
key.shadow.camera.right = key.shadow.camera.top = 125;
key.shadow.camera.near = 200;
key.shadow.camera.far = 720;
key.shadow.bias = -0.0006;
key.shadow.normalBias = 0.25;
key.shadow.radius = 3;
scene.add(key);
const rim = new THREE.DirectionalLight(0xffd9d2, 0.5);
rim.position.set(240, 120, -200);
scene.add(rim);

// ── the console ──────────────────────────────────────────────────────────────
const device = createDevice();
const rig = new THREE.Group();
rig.add(device.group);
scene.add(rig);

const savedShell = store.get('shell');
if (savedShell && SHELL_COLORS.some((c) => c.hex === savedShell)) device.setShellColor(savedShell);

// ── the other handhelds ──────────────────────────────────────────────────────
// A GBA and a DS Lite wait in a row to the right of the 3DS. Starting a game
// on one (play.js) slides the row along until that console is in front, and
// going back slides the 3DS back in. stage.pos is where the row is, in slots.
const SLOT = { '3ds': 0, gba: 1, nds: 2, n3ds: 3 };
const SPACING = 300; // mm between neighbours: one is off screen while the next is in front
const consoles = { gba: createGba(), nds: createDsLite(), n3ds: create3ds() };
// the second 3DS, for 3DS games, is Pearl White, or Metallic Black beside a
// white one, so the two never look the same
const PEARL = SHELL_COLORS.find((c) => c.name === 'Pearl White').hex;
const BLACK = SHELL_COLORS.find((c) => c.name === 'Metallic Black').hex;
const pairShell = (hex) => consoles.n3ds.setShellColor(hex === PEARL ? BLACK : PEARL);
pairShell(store.get('shell') || SHELL_COLORS[0].hex);
for (const c of Object.values(consoles)) scene.add(c.rig);
const deviceOf = (id) => (id === '3ds' ? device : consoles[id]);
const stage = {
  to: '3ds',
  from: '3ds',
  pos: 0,
  a: 0,
  b: 0,
  t: 1,
  go: (id) => goTo(id),
  // the console is in front and has opened (the DS) or come on (the GBA)
  settled: (id) => stage.to === id && consoles[id]?.open === 1,
};
const atHome = () => stage.to === '3ds';

// soft contact shadow under the closed console
const shadowTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(0,0,0,0.85)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
})();
const shadow = new THREE.Mesh(
  new THREE.PlaneGeometry(300, 46),
  new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
);
shadow.position.set(0, -92, -60);
scene.add(shadow);

// ── screens: real DOM, placed on the console by the CSS 3D renderer ───────────
// The real screens are 400×240 and 320×240 pixels. Everything on them is laid
// out at 1.5× that (600×360 and 480×360) and then resampled down to the real
// pixel grid by an SVG filter, so text and edges come out as chunky as they do
// on the hardware.
//
// SVG filters only take whole-number sizes, and the browser rasterises a screen
// at whatever size it currently appears. So each screen is wrapped in a box
// (.screen-lcd) with N of its own px per LCD pixel, N being roughly how many
// device pixels an LCD pixel covers on this display. The filter then averages
// the picture, keeps one sample per N×N block and copies it across the block.
// Where rounding leaves a gap the plain average shows through, so the worst
// case is a soft pixel rather than a hole.
const LCD_SCALE = 1.5; // layout px per LCD pixel
const SVG_NS = 'http://www.w3.org/2000/svg';
const lcdSvg = document.body.appendChild(document.createElementNS(SVG_NS, 'svg'));
lcdSvg.setAttribute('width', '0');
lcdSvg.setAttribute('height', '0');
lcdSvg.setAttribute('aria-hidden', 'true');
lcdSvg.style.position = 'absolute';
function lcdFilter(n) {
  // One sample per N×N block, spread back over the block. For odd N the sample
  // sits in the middle and a single dilate grows it to fill the block, which
  // costs the same however big N is. N = 2 has no middle, so it is copied.
  const r = (n - 1) / 2;
  const odd = Number.isInteger(r);
  let spread = '';
  let merge = '<feMergeNode in="mean"/>';
  if (odd) {
    spread = `<feMorphology in="s" operator="dilate" radius="${r}" result="px"/>`;
    merge += '<feMergeNode in="px"/>';
  } else {
    merge += '<feMergeNode in="s"/>';
    for (let dy = 0; dy < n; dy++) {
      for (let dx = 0; dx < n; dx++) {
        if (!dx && !dy) continue;
        spread += `<feOffset in="s" dx="${dx}" dy="${dy}" result="o${dx}${dy}"/>`;
        merge += `<feMergeNode in="o${dx}${dy}"/>`;
      }
    }
  }
  const at = odd ? r : 0;
  lcdSvg.innerHTML = `
    <filter id="lcd" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="${(0.42 * n).toFixed(2)}" result="mean"/>
      <feFlood x="${at}" y="${at}" width="1" height="1" flood-color="#000"/>
      <feComposite x="0" y="0" width="${n}" height="${n}"/>
      <feTile result="grid"/>
      <feComposite in="mean" in2="grid" operator="in" result="s"/>
      ${spread}
      <feMerge>${merge}</feMerge>
    </filter>`;
}

const lcd = { n: 0, wanted: store.get('lcd') !== 'off' };
// The visitor's own zoom and pan on top of the automatic framing. zoom/x/y are
// what is on screen now and ease toward tz/tx/ty; x and y are millimetres.
const view = { zoom: 1, x: 0, y: 0, tz: 1, tx: 0, ty: 0, base: 0, fitZoom: 1, touched: 0 };
const screens = [];
function makeScreen(kind, [w, h], anchor, widthMm) {
  const el = document.createElement('div');
  el.className = `screen screen-${kind} off`;
  el.innerHTML = '<div class="screen-lcd"><div class="screen-content"></div></div><div class="screen-glare"></div>';
  const box = el.firstElementChild;
  const content = box.firstElementChild;
  content.style.width = `${w}px`;
  content.style.height = `${h}px`;
  const obj = new CSS3DObject(el);
  anchor.add(obj);
  el.style.pointerEvents = 'none';
  const screen = {
    el,
    content,
    // k: the wrapper's px per layout px
    fit(k) {
      el.style.width = box.style.width = `${w * k}px`;
      el.style.height = box.style.height = `${h * k}px`;
      content.style.transform = k === 1 ? '' : `scale(${k})`;
      obj.scale.setScalar(widthMm / (w * k));
    },
  };
  screens.push(screen);
  return screen;
}
// Choose N for the current window and display. Below about 1.6 device pixels
// per LCD pixel there is nothing to gain: the display is already that coarse.
function fitScreens() {
  const mmPerLcdPx = (SPEC.TOP.w / SPEC.TOP.px[0]) * LCD_SCALE;
  const cssPxPerMm = (window.innerHeight * view.fitZoom) / (2 * Math.tan((FOV * DEG) / 2) * dist.open);
  const devicePx = mmPerLcdPx * cssPxPerMm * window.devicePixelRatio;
  // 2, 3 or 5: see lcdFilter for why the larger sizes are odd
  const n = !lcd.wanted || devicePx < 1.6 ? 0 : devicePx < 2.5 ? 2 : devicePx < 4.2 ? 3 : 5;
  if (n !== lcd.n || !screens[0].el.style.width) {
    lcd.n = n;
    if (n) lcdFilter(n);
    document.documentElement.classList.toggle('sharp', !n);
    screens.forEach((sc) => sc.fit(n ? n / LCD_SCALE : 1));
  }
}
const topScreen = makeScreen('top', SPEC.TOP.px, device.topAnchor, SPEC.TOP.w);
const botScreen = makeScreen('bottom', SPEC.BOT.px, device.bottomAnchor, SPEC.BOT.w);

// ── state ────────────────────────────────────────────────────────────────────
const state = {
  target: 0, // 0 closed, 1 open
  p: 0, // animated progress toward target
  screensOn: false,
  focus: 0, // 0 whole console in view, 1 leaning in on the screens
  focusTarget: 0,
};
const pointer = new THREE.Vector2();
const pointerSm = new THREE.Vector2();

const qClosed = new THREE.Quaternion()
  .setFromAxisAngle(new THREE.Vector3(0, 0, 1), 5 * DEG)
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 50 * DEG))
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -32 * DEG));
// Opened, the camera looks straight down the bisector of the two halves.
const OPEN_TILT = 90 * DEG - (Math.PI - SPEC.OPEN_ANGLE) / 2;
const qOpen = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), OPEN_TILT);
const closedPivot = new THREE.Vector3(0, (SPEC.LID_Y0 + SPEC.LID_H - SPEC.HB) / 2, 0);

const dist = { closed: 600, open: 400, focus: 340 };
function fitDist(halfW, halfH) {
  const t = Math.tan((FOV * DEG) / 2);
  return Math.max(halfH / t, halfW / (t * camera.aspect));
}
const redraw = { sig: '', at: 0, force: true }; // see the frame loop
function resize() {
  redraw.force = true;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  cssRenderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const narrow = camera.aspect < 0.8;
  dist.closed = fitDist(128, 118);
  // On a phone held upright the screens matter more than the console's edges.
  dist.open = fitDist(narrow ? 62 : 92, 108);
  dist.focus = fitDist(narrow ? 61 : 86, 93);
  for (const c of Object.values(consoles)) c.dist = fitDist(...(narrow ? c.fitNarrow : c.fit));
  clampView();
  fitScreens();
}
window.addEventListener('resize', resize);
resize();

// ── HUD ──────────────────────────────────────────────────────────────────────
const hud = document.getElementById('hud');
const hint = document.getElementById('hint');
const closeBtn = document.getElementById('close-btn');
const coarse = window.matchMedia('(pointer: coarse)').matches;
function setHint(mode) {
  const text = {
    closed: coarse ? 'Tap the console to open it' : 'Click the console to open it',
    open: coarse
      ? 'Tap an app to select it, tap again to open  ·  Pinch to zoom, two fingers to move'
      : 'Click an app to open it  ·  Arrow keys + Enter also work  ·  Esc goes back  ·  Scroll to zoom',
  }[mode];
  hint.textContent = text;
  hint.classList.toggle('pulse', mode === 'closed');
}
setHint('closed');
initStylus();

// ── games on the other handhelds, and the stage that brings them in ──────────
const play = createPlay({ devices: consoles, stage, hud });
function goTo(id) {
  if (id === stage.to || !(id in SLOT)) return;
  padRelease();
  drag = null;
  padPointer = null;
  stage.from = stage.to;
  stage.to = id;
  stage.a = stage.pos;
  stage.b = SLOT[id];
  stage.t = reducedMotion ? 1 : 0;
  if (reducedMotion) stage.pos = stage.b;
  resetView();
  canvas.style.cursor = '';
  hud.classList.toggle('away', id !== '3ds');
  play.staged(id);
  redraw.force = true;
}
// something in front is playing a game: it holds still and has the buttons
const playingNow = () => (atHome() ? os.padActive : play.live(stage.to));

// ── the on-screen system ─────────────────────────────────────────────────────
const os = new OS({
  top: topScreen.content,
  bottom: botScreen.content,
  system: {
    // Lean in while an app is open; the hint only belongs on the home menu.
    setFocus(on) {
      state.focusTarget = on ? 1 : 0;
      hint.classList.toggle('hidden', on);
    },
    closeLid: () => closeLid(),
    getShellColor: () => store.get('shell') || SHELL_COLORS[0].hex,
    setShellColor(hex) {
      device.setShellColor(hex);
      pairShell(hex);
      store.set('shell', hex);
      const c = SHELL_COLORS.find((x) => x.hex === hex);
      if (c) track(`settings/shell/${slug(c.name)}`, `Shell colour: ${c.name}`);
    },
    // the low-resolution LCD look, on or off
    getLcd: () => lcd.wanted,
    setLcd(on) {
      lcd.wanted = on;
      store.set('lcd', on ? 'on' : 'off');
      track(`settings/lcd/${on ? 'on' : 'off'}`, `LCD look ${on ? 'on' : 'off'}`);
      fitScreens();
    },
    // the 3D depth slider, 0..1
    getDepth: () => depth.v,
    setDepth: (v) => setDepth(v),
    // the game players' games, which play on the other handhelds (play.js)
    games: play.games,
  },
});

function setScreens(on) {
  state.screensOn = on;
  for (const s of [topScreen, botScreen]) {
    s.el.classList.toggle('off', !on);
    s.el.style.pointerEvents = on ? 'auto' : 'none';
  }
  device.setPower(on);
  closeBtn.hidden = !on;
}

function openLid() {
  if (state.target === 1) return;
  state.target = 1;
  showJump(false);
  track('lid/open', 'Opened the lid');
  resetView();
  hint.classList.add('hidden');
  canvas.style.cursor = '';
}
let closeTimer = 0;
function closeLid() {
  if (state.target === 0) return;
  pendingApp = null;
  os.shutdown();
  setScreens(false);
  resetView();
  state.focusTarget = 0;
  hint.classList.add('hidden');
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => (state.target = 0), 320);
}
closeBtn.addEventListener('click', closeLid);

// ── jump to: straight into an app from the closed console ─────────────────────
// A shortcut for visitors who want the résumé, projects, work or contact
// details without finding them on the home menu. Picking one opens the lid and
// launches that app as soon as the console has booted.
const jump = document.getElementById('jump');
const jumpBtn = document.getElementById('jump-btn');
const jumpMenu = document.getElementById('jump-menu');
let pendingApp = null;
{
  // each row is the app as the home menu shows it: its icon tile, its name and
  // its one-line description. The projects sit together in a recessed tray,
  // by name only (their taglines are whole sentences). sub overrides a
  // description too long for one line here. On a phone the panel is a compact
  // grid, which uses the short names instead (styles.css).
  const item = (id, sub = true) => {
    const app = os.apps.find((a) => a.id === id);
    if (!app) return '';
    const short = { contact: 'Contact', work: 'Work' }[id] || app.short || app.title;
    return `<button type="button" data-app="${id}" style="--accent:${app.color}" aria-label="${esc(app.title)}">
        <span class="jump-tile"><span class="hm-icon">${app.icon}</span></span>
        <span class="jump-text" aria-hidden="true"><b>${esc(app.title)}</b><em>${esc(short)}</em>${sub ? `<small>${esc(sub === true ? app.subtitle : sub)}</small>` : ''}</span>
      </button>`;
  };
  jumpMenu.innerHTML = `<div class="jump-scroll">
    ${item('resume')}
    <div class="jump-tray"><p>Projects</p>${projects.map((p) => item(p.id, false)).join('')}</div>
    ${item('work')}
    ${item('contact', 'Email, LinkedIn, GitHub and more')}
  </div>`;
}
const jumpItems = () => [...jumpMenu.querySelectorAll('button')];
function setJumpOpen(open, focusFirst = false) {
  jumpMenu.hidden = !open;
  jumpBtn.setAttribute('aria-expanded', String(open));
  if (open && focusFirst) jumpItems()[0]?.focus();
}
// The menu starts open whenever the console is closed, if it has room: docked
// under the console on a phone (styles.css), or beside it in a window wide
// enough that it doesn't cover it (the closed console is about 0.76 of the
// window's height across, centred). Otherwise it waits to be asked for.
const docked = window.matchMedia('(max-aspect-ratio: 4/5), (max-width: 600px)');
function roomForJump() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return docked.matches || (h >= 520 && w / 2 + 0.38 * h + 330 < w);
}
function showJump(on) {
  jump.hidden = !on;
  setJumpOpen(on && roomForJump());
}
showJump(true);
jumpBtn.addEventListener('click', () => setJumpOpen(jumpMenu.hidden, false));
jumpMenu.addEventListener('click', (e) => {
  const b = e.target.closest('[data-app]');
  if (!b) return;
  pendingApp = b.dataset.app;
  track(`jump/${pendingApp}`, `Jumped to ${b.getAttribute('aria-label')}`);
  openLid();
});
jump.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    setJumpOpen(false);
    jumpBtn.focus();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (jumpMenu.hidden) return setJumpOpen(true, true);
    const items = jumpItems();
    const i = items.indexOf(document.activeElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    items[(i + step + items.length) % items.length].focus();
  }
});

// ── zoom and pan ─────────────────────────────────────────────────────────────
// Pinch, scroll or use the buttons to zoom; drag the background (or move two
// fingers) to pan. Zooming moves the camera rather than scaling the page, so
// the console stays sharp at any size.
function baseDist() {
  const k = ease(clamp01(state.p / 0.72));
  return lerp(dist.closed, lerp(dist.open, dist.focus, state.focus), k);
}
// Out: the whole console with air around it. In: about a third of a screen.
function zoomLimits() {
  const base = view.base || baseDist();
  const k = ease(clamp01(state.p / 0.72));
  const far = lerp(dist.closed, fitDist(100, 116), k) * 1.15;
  const near = Math.max(100, fitDist(22, 20));
  return [Math.min(1, base / far), Math.max(1, base / near)];
}
function clampView() {
  const [lo, hi] = zoomLimits();
  view.tz = clamp(view.tz, lo, hi);
  // the picture can slide as far as the console's edges and no further
  const h = ((view.base || baseDist()) / view.tz) * TAN;
  const lx = Math.max(0, 100 - h * camera.aspect);
  const ly = Math.max(0, 116 - h);
  view.tx = clamp(view.tx, -lx, lx);
  view.ty = clamp(view.ty, -ly, ly);
}
// Zoom to z, keeping whatever is under (cx, cy) where it is.
function zoomAt(z, cx = window.innerWidth / 2, cy = window.innerHeight / 2) {
  once('input/zoom', 'Zoomed in or out');
  const [lo, hi] = zoomLimits();
  z = clamp(z, lo, hi);
  const base = view.base || baseDist();
  const dh = (base / view.tz - base / z) * TAN;
  view.tx += ((cx / window.innerWidth) * 2 - 1) * camera.aspect * dh;
  view.ty += (1 - (cy / window.innerHeight) * 2) * dh;
  view.tz = z;
  view.touched = performance.now();
  clampView();
}
function panBy(dxPx, dyPx) {
  const mmPerPx = (2 * ((view.base || baseDist()) / view.tz) * TAN) / window.innerHeight;
  view.tx -= dxPx * mmPerPx;
  view.ty += dyPx * mmPerPx;
  view.touched = performance.now();
  clampView();
}
function resetView() {
  view.tz = 1;
  view.tx = view.ty = 0;
  view.touched = performance.now();
}

const zoomUi = document.getElementById('zoom');
const zoomReset = document.getElementById('zoom-reset');
document.getElementById('zoom-in').addEventListener('click', () => zoomAt(view.tz * 1.35));
document.getElementById('zoom-out').addEventListener('click', () => zoomAt(view.tz / 1.35));
zoomReset.addEventListener('click', resetView);

// Two fingers anywhere: pinch to zoom, move together to pan. Touch events
// rather than pointer events, because these also arrive over the screens,
// where one finger has to keep scrolling and tapping as usual.
let pinch = null;
let pinchEnded = 0;
function twoFingers(e) {
  const [a, b] = e.touches;
  return {
    d: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  };
}
const touchOpts = { passive: false, capture: true };
window.addEventListener(
  'touchstart',
  (e) => {
    // two thumbs on a game are playing it, not zooming
    if (e.touches.length !== 2 || playingNow()) return;
    pinch = twoFingers(e);
    drag = null;
    depth.dragging = false;
    if (e.cancelable) e.preventDefault();
  },
  touchOpts,
);
window.addEventListener(
  'touchmove',
  (e) => {
    if (!pinch || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    const now = twoFingers(e);
    panBy(now.x - pinch.x, now.y - pinch.y);
    zoomAt((view.tz * now.d) / pinch.d, now.x, now.y);
    pinch = now;
  },
  touchOpts,
);
for (const type of ['touchend', 'touchcancel']) {
  window.addEventListener(
    type,
    (e) => {
      if (!pinch || e.touches.length >= 2) return;
      pinch = null;
      pinchEnded = performance.now();
    },
    touchOpts,
  );
}
// lifting out of a pinch shouldn't count as a tap on whatever was underneath
window.addEventListener(
  'click',
  (e) => {
    if (performance.now() - pinchEnded > 350 || !e.isTrusted) return;
    e.stopPropagation();
    e.preventDefault();
  },
  true,
);

// Mouse wheel and trackpad. Over a screen a plain scroll belongs to the app.
window.addEventListener(
  'wheel',
  (e) => {
    const overScreen = e.target instanceof Element && e.target.closest('.screen');
    if (!e.ctrlKey && !e.metaKey && overScreen) return;
    if (e.target instanceof Element && e.target.closest('#zoom, .hud-btn, #jump')) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    const dy = clamp(e.deltaY * unit, -240, 240);
    zoomAt(view.tz * Math.exp(-dy * (e.ctrlKey ? 0.012 : 0.0022)), e.clientX, e.clientY);
  },
  { passive: false },
);
// Safari's own pinch events (trackpad on a Mac; on iOS the touch handlers
// above do the work, this only stops the page itself from zooming).
let gestureZoom = 1;
window.addEventListener('gesturestart', (e) => {
  e.preventDefault();
  gestureZoom = view.tz;
});
window.addEventListener('gesturechange', (e) => {
  e.preventDefault();
  if (!pinch && !('ontouchstart' in window)) zoomAt(gestureZoom * e.scale, e.clientX, e.clientY);
});
window.addEventListener('gestureend', (e) => e.preventDefault());

// ── the 3D depth slider ──────────────────────────────────────────────────────
// A browser can't show a different picture to each eye, so depth comes from
// parallax instead: layers on the upper screen that sit "behind" or "in front
// of" the glass slide against each other as the console tilts with the
// pointer. The slider sets how far apart the layers are, and how much the
// console tilts. Layers opt in with the .d3 class and a --z depth in mm
// (negative is behind the glass).
const DEPTH_GAIN = 1.6; // exaggeration over true geometry, so it reads at this size
const depth = { v: 0.6, dragging: false, dx: 0, dy: 0 };
{
  const saved = parseFloat(store.get('depth'));
  if (saved >= 0 && saved <= 1) depth.v = saved;
}
device.setDepth(depth.v);
let depthTimer = 0;
function setDepth(v) {
  depth.v = clamp01(v);
  device.setDepth(depth.v);
  store.set('depth', depth.v.toFixed(2));
  // one event where the slider comes to rest, not one per step of a drag
  clearTimeout(depthTimer);
  depthTimer = setTimeout(() => {
    const step = Math.round(depth.v * 5);
    track(`settings/3d-depth/${step || 'off'}`, `3D depth: ${step || 'off'}`);
  }, 1500);
}

// ── input ────────────────────────────────────────────────────────────────────
const PRESS_FOR = {
  left: 'dpad',
  right: 'dpad',
  up: 'dpad',
  down: 'dpad',
  cleft: 'circle',
  cright: 'circle',
  cup: 'circle',
  cdown: 'circle',
  a: 'a',
  b: 'b',
  x: 'x',
  y: 'y',
  l: 'l',
  r: 'r',
  home: 'home',
  start: 'start',
  select: 'select',
};
function act(action, button) {
  if (!state.screensOn || !atHome()) return;
  device.press(button || PRESS_FOR[action]);
  if (action === 'select') return;
  const handled = os.input(action === 'start' ? 'a' : action);
  if (!handled && action === 'b') closeLid();
}

const KEYS = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  Enter: 'a',
  ' ': 'a',
  z: 'a',
  Escape: 'b',
  Backspace: 'b',
  x: 'b',
  c: 'x',
  v: 'y',
  h: 'home',
  y: 'y',
};
// While an app is playing a game (ui.pad), its game keys (keymap.js) are held
// buttons instead: down on keydown, up on keyup, and Esc goes HOME. The same
// goes for a game on the GBA or the DS, where Esc goes back to the 3DS.
const PAD_BUTTONS = new Set(['up', 'down', 'left', 'right', 'cup', 'cdown', 'cleft', 'cright', 'a', 'b', 'x', 'y', 'l', 'r', 'start', 'select']);
// On the second 3DS the Circle Pad is a stick of its own (cup, cdown, …), not
// a second D-pad as it is for the 3DS's menus.
const STICK = { up: 'cup', down: 'cdown', left: 'cleft', right: 'cright' };
function padDir(hit) {
  const dir = dirFromHit(hit);
  return hit.object.userData.button === 'circle' && deviceOf(stage.to).stick ? STICK[dir] : dir;
}

// Every key, pointer or touch control holding a button down, by where it came
// from, so the same button held two ways is only let go when both let go. A
// button belongs to the console in front when it went down.
const held = new Map(); // source → { button, part, dev }
const sendHold = (dev, button, down) => (dev === '3ds' ? os.hold(button, down) : play.hold(button, down));
function padDown(source, button, part = PRESS_FOR[button]) {
  if (held.has(source)) padUp(source);
  held.set(source, { button, part, dev: stage.to });
  deviceOf(stage.to).hold(part, true);
  sendHold(stage.to, button, true);
}
function padUp(source) {
  const h = held.get(source);
  if (!h) return;
  held.delete(source);
  deviceOf(h.dev).hold(h.part, false);
  sendHold(h.dev, h.button, false);
}
function padRelease() {
  for (const source of [...held.keys()]) padUp(source);
}
window.addEventListener('blur', padRelease);
document.addEventListener('visibilitychange', () => document.hidden && padRelease());

let escBack = false; // the Esc that left a game is still down
window.addEventListener('keyup', (e) => {
  if (e.key === 'Escape') escBack = false;
  padUp(`key:${keyOf(e)}`);
});
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // the jump menu's own keys (Enter on an item mustn't open the lid instead)
  if (e.target instanceof Element && e.target.closest('#jump')) return;
  // on the GBA or the DS: the game's keys, and Esc back to the 3DS
  if (!atHome() && !(e.target instanceof HTMLInputElement)) {
    const k = keyOf(e);
    const button = buttonFor(k);
    if (button) {
      e.preventDefault();
      if (!e.repeat && play.live(stage.to)) padDown(`key:${k}`, button);
      return;
    }
    if (k === 'Escape') {
      e.preventDefault();
      if (!e.repeat) {
        escBack = true;
        goTo('3ds');
      }
      return;
    }
  }
  // an Esc held down to leave a game mustn't go on to work the 3DS (B, then
  // the lid) once it's back in front
  if (e.key === 'Escape' && escBack && e.repeat) {
    e.preventDefault();
    return;
  }
  if (atHome() && os.padActive && state.screensOn && !(e.target instanceof HTMLInputElement)) {
    const k = keyOf(e);
    const button = buttonFor(k);
    if (button) {
      e.preventDefault();
      if (!e.repeat) padDown(`key:${k}`, button);
      return;
    }
    if (k === 'Escape') {
      e.preventDefault();
      act('home');
      return;
    }
  }
  if (e.key === 'Escape' && atHome() && os.escIsHome && state.screensOn && !e.repeat) {
    e.preventDefault();
    act('home');
    return;
  }
  const zoomKey = { '+': 1.35, '=': 1.35, '-': 1 / 1.35, _: 1 / 1.35 }[e.key];
  if (zoomKey || e.key === '0') {
    if (e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    if (zoomKey) zoomAt(view.tz * zoomKey);
    else resetView();
    return;
  }
  const action = KEYS[e.key] || KEYS[e.key.toLowerCase()];
  if (!action || !atHome()) return;
  if (state.target === 0 && state.p < 0.05) {
    if (action === 'a') {
      e.preventDefault();
      openLid();
    }
    return;
  }
  e.preventDefault();
  if (!e.repeat || action !== 'a') act(action);
});

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pick(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  // only the console in front, once it has arrived
  if (stage.t < 1) return null;
  return raycaster.intersectObjects(deviceOf(stage.to).targets, false)[0] || null;
}
function dirFromHit(hit) {
  const local = deviceOf(stage.to).group.worldToLocal(hit.point.clone());
  const c = hit.object.userData.center || hit.object.parent.userData.center;
  const dx = local.x - c.x;
  const dz = local.z - c.z;
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 'right' : 'left';
  return dz > 0 ? 'down' : 'up';
}

window.addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const hit = pick(e);
  const closed = state.target === 0;
  const clickable = hit && (atHome() ? closed || (state.screensOn && hit.object.userData.action) : play.live(stage.to) && hit.object.userData.action);
  canvas.style.cursor = clickable ? 'pointer' : '';
});
// Dragging anything that isn't a control moves the view. A press on the closed
// console only opens it if the pointer comes back up without having dragged.
let drag = null;
function startDrag(e, tap) {
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, tap };
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    /* the pointer is already gone; the drag just won't follow outside the canvas */
  }
}
canvas.addEventListener('pointerdown', (e) => {
  if (pinch || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const hit = pick(e);
  // the GBA, the DS or the second 3DS: its buttons play the game (its HOME
  // button goes back to this 3DS); anything else moves the view
  if (!atHome()) {
    const { action, button } = hit ? hit.object.userData : {};
    if (action === 'home') {
      deviceOf(stage.to).press('home');
      goTo('3ds');
      return;
    }
    const padAction = action === 'dir' ? padDir(hit) : action;
    if (play.live(stage.to) && PAD_BUTTONS.has(padAction)) {
      padDown(`ptr:${e.pointerId}`, padAction, button);
      padPointer = { id: e.pointerId, object: hit.object, button };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* gone already: its pointerup will still let go */
      }
    } else {
      startDrag(e, null);
    }
    return;
  }
  if (state.target === 0) {
    startDrag(e, hit ? openLid : null);
    return;
  }
  const { action, button } = hit ? hit.object.userData : {};
  if (!action) {
    startDrag(e, null);
    return;
  }
  // a game holds the console's buttons for as long as they're pressed
  const padAction = action === 'dir' ? dirFromHit(hit) : action;
  if (os.padActive && PAD_BUTTONS.has(padAction)) {
    padDown(`ptr:${e.pointerId}`, padAction, button);
    padPointer = { id: e.pointerId, object: hit.object, button };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* gone already: its pointerup will still let go */
    }
    return;
  }
  if (action === 'depth') {
    depth.dragging = true;
    canvas.setPointerCapture(e.pointerId);
    dragDepth();
  } else if (action === 'power') {
    device.press('power');
    closeLid();
  } else if (action === 'dir') {
    act(dirFromHit(hit), button);
  } else {
    act(action, button);
  }
});

// A thumb held on the D-pad or circle pad can roll to another direction.
let padPointer = null;
canvas.addEventListener('pointermove', (e) => {
  if (!padPointer || e.pointerId !== padPointer.id || padPointer.object.userData.action !== 'dir') return;
  const hit = pick(e);
  if (!hit || hit.object.userData.button !== padPointer.button) return;
  const dir = atHome() ? dirFromHit(hit) : padDir(hit);
  if (held.get(`ptr:${e.pointerId}`)?.button !== dir) padDown(`ptr:${e.pointerId}`, dir, padPointer.button);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, (e) => {
    padUp(`ptr:${e.pointerId}`);
    if (padPointer?.id === e.pointerId) padPointer = null;
  });
}

// Dragging the depth slider: follow the pointer along the slider's travel.
function dragDepth() {
  const v = device.depthAt(raycaster.ray); // pick() has just aimed the ray
  if (v !== null) setDepth(v);
}
canvas.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 6) panBy(dx, dy);
  }
  if (!depth.dragging) return;
  pick(e);
  dragDepth();
});
canvas.addEventListener('pointerup', (e) => {
  if (drag && e.pointerId === drag.id && drag.moved <= 6 && drag.tap) drag.tap();
});
for (const type of ['pointerup', 'pointercancel']) {
  canvas.addEventListener(type, () => {
    depth.dragging = false;
    drag = null;
  });
}

// Clicking inside a screen shouldn't leave keyboard focus stuck on a control.
for (const s of [topScreen, botScreen]) {
  s.el.addEventListener('pointerup', () => {
    const a = document.activeElement;
    if (a && a !== document.body && a.tagName !== 'INPUT') a.blur();
  });
}

// ── frame loop ───────────────────────────────────────────────────────────────
// While a game is playing (playingNow) the emulator shares this thread, so
// the console holds still: the pointer stops tilting it, and the scene is only
// drawn again when something on it moves (a button, the lid, the camera), or
// a few times a second regardless, in case something else changed (redraw is
// declared by resize(), which forces the next frame).
const REDRAW_MS = 250;
const still = new THREE.Vector2();
let lastTime = performance.now();
let t = 0;
const qOffset = new THREE.Quaternion();
const eOffset = new THREE.Euler();
const pivot = new THREE.Vector3();
const qSlide = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
// Place a console o slots from the front of the row: off to the side, turned
// in toward the middle and set back a little, like cards in a fan.
function onStage(obj, o) {
  const k = clamp(o, -1.5, 1.5);
  obj.position.x += o * SPACING;
  obj.position.z -= Math.abs(k) * 80;
  obj.quaternion.premultiply(qSlide.setFromAxisAngle(UP, -k * 0.55));
}

let firstDrawn = false;
function frame(now) {
  if (!firstDrawn) {
    firstDrawn = true;
    firstFrame(now);
  }
  const dt = Math.min(Math.max(now - lastTime, 0) / 1000, 0.05);
  lastTime = now;
  t += dt;

  // open / close progress
  if (state.p !== state.target) {
    const step = dt / (reducedMotion ? 0.5 : 1.7);
    state.p = state.target > state.p ? Math.min(1, state.p + step) : Math.max(0, state.p - step);
    if (state.p === 1) {
      setScreens(true);
      os.boot();
      setHint('open');
      hint.classList.remove('hidden');
      if (pendingApp) {
        const i = os.apps.findIndex((a) => a.id === pendingApp);
        pendingApp = null;
        if (i >= 0) os.launch(i);
      }
    } else if (state.p === 0 && state.target === 0) {
      setHint('closed');
      hint.classList.remove('hidden');
      showJump(true);
    }
  }
  state.focus = lerp(state.focus, state.focusTarget, 1 - Math.exp(-dt * 5));
  // the row of consoles sliding along
  if (stage.t < 1) {
    stage.t = Math.min(1, stage.t + dt / 1.1);
    stage.pos = lerp(stage.a, stage.b, ease(stage.t));
  }
  const playing = playingNow();
  pointerSm.lerp(playing ? still : pointer, 1 - Math.exp(-dt * 4));

  const poseK = ease(clamp01(state.p / 0.72));
  const lidK = ease(clamp01((state.p - 0.14) / 0.86));
  const idle = 1 - poseK;
  const motion = reducedMotion ? 0 : 1;

  device.setLidAngle(lidK * SPEC.OPEN_ANGLE);
  let buttonsMoved = device.update(dt);

  // the rig rotates about whatever point should stay centred on screen:
  // the middle of the closed console, or the hinge line once it is open
  pivot.lerpVectors(closedPivot, SPEC.HINGE, poseK);
  device.group.position.copy(pivot).negate();

  // opened, the console tilts further with the pointer the deeper the 3D is set
  const tiltX = 0.03 + 0.05 * depth.v;
  const tiltY = 0.04 + 0.08 * depth.v;
  eOffset.set(
    pointerSm.y * (0.16 * idle + tiltX * poseK) * motion,
    (Math.sin(t * 0.55) * 0.14 * idle + pointerSm.x * (0.3 * idle + tiltY * poseK)) * motion,
    0,
  );
  // how far a layer one millimetre in front of the glass appears to slide
  const perMm = (SPEC.TOP.px[0] / SPEC.TOP.w) * DEPTH_GAIN * depth.v * poseK;
  const dx = Math.tan(eOffset.y) * perMm;
  const dy = Math.tan(eOffset.x) * perMm;
  if (Math.abs(dx - depth.dx) > 0.004 || Math.abs(dy - depth.dy) > 0.004) {
    depth.dx = dx;
    depth.dy = dy;
    topScreen.content.style.setProperty('--dx', `${dx.toFixed(3)}px`);
    topScreen.content.style.setProperty('--dy', `${dy.toFixed(3)}px`);
  }
  qOffset.setFromEuler(eOffset);
  rig.quaternion.slerpQuaternions(qClosed, qOpen, poseK).premultiply(qOffset);
  rig.position.set(0, Math.sin(t * 0.9) * 2.4 * idle * motion, 0);
  // Kept drawn even off to the side: hiding its screens and showing them
  // again would mean laying them all out and drawing them afresh, right as
  // the 3DS slides back in. Off-screen it costs next to nothing.
  onStage(rig, 0 - stage.pos);

  // the GBA, the DS and the second 3DS: tilting a little with the pointer
  // until a game runs
  for (const [id, c] of Object.entries(consoles)) {
    const o = SLOT[id] - stage.pos;
    // In front, once it has arrived, the DS opens and the GBA comes on; it
    // shuts again as it leaves. play.js starts the game once it's settled.
    const want = stage.to === id && stage.t === 1 ? 1 : 0;
    if (c.open !== want) {
      c.open = reducedMotion ? want : want ? Math.min(1, c.open + dt / c.openTime) : Math.max(0, c.open - dt / 0.45);
      c.setOpen(ease(c.open));
      if (c.open === 1) play.settled(id);
    }
    c.setPower(play.has(id) && c.open > 0.4);
    c.rig.visible = play.has(id) || id === stage.to || id === stage.from;
    if (!c.rig.visible) continue;
    eOffset.set(pointerSm.y * 0.07 * motion, pointerSm.x * 0.12 * motion, 0);
    c.rig.quaternion.slerpQuaternions(c.poseShut, c.pose, ease(c.open)).premultiply(qOffset.setFromEuler(eOffset));
    c.rig.position.set(0, 0, 0);
    onStage(c.rig, o);
    if (c.update(dt)) buttonsMoved = true;
  }

  // the camera frames whichever console is in front, blending on the way
  const bases = [lerp(dist.closed, lerp(dist.open, dist.focus, state.focus), poseK), consoles.gba.dist, consoles.nds.dist, consoles.n3ds.dist];
  const slot = Math.min(bases.length - 2, Math.floor(stage.pos));
  view.base = lerp(bases[slot], bases[slot + 1], stage.pos - slot);
  clampView();
  const viewK = 1 - Math.exp(-dt * (pinch || drag ? 40 : 14));
  view.zoom *= Math.pow(view.tz / view.zoom, viewK);
  view.x = lerp(view.x, view.tx, viewK);
  view.y = lerp(view.y, view.ty, viewK);
  camera.position.set(view.x, view.y, view.base / view.zoom);
  camera.lookAt(view.x, view.y, 0);
  // once the zoom has come to rest, re-fit the LCD grid to the new size
  if (!pinch && view.fitZoom !== view.tz && now - view.touched > 220) {
    view.fitZoom = view.tz;
    fitScreens();
  }
  const pct = Math.round(view.tz * 100);
  const moved = pct !== 100 || Math.abs(view.tx) + Math.abs(view.ty) > 0.5;
  if (pct !== view.pct || moved !== view.moved) {
    view.pct = pct;
    view.moved = moved;
    zoomReset.textContent = `${pct}%`;
    zoomUi.classList.toggle('changed', moved);
    zoomUi.parentElement.classList.toggle('zoomed', pct > 115);
  }

  shadow.material.opacity = idle * 0.9 * clamp01(1 - Math.abs(stage.pos) * 1.5);
  shadow.position.x = -stage.pos * SPACING;
  shadow.scale.setScalar(1 - 0.06 * Math.sin(t * 0.9) * motion);

  requestAnimationFrame(frame);
  if (playing) {
    const q = rig.quaternion;
    const sig = [camera.position.x, camera.position.y, camera.position.z, q.x, q.y, q.z, q.w, rig.position.y, lidK, stage.pos, consoles.gba.open, consoles.nds.open, consoles.n3ds.open].map((v) => v.toFixed(4)).join();
    if (sig === redraw.sig && !buttonsMoved && !redraw.force && now - redraw.at < REDRAW_MS) return;
    redraw.sig = sig;
  }
  redraw.force = false;
  redraw.at = now;
  renderer.render(scene, camera);
  cssRenderer.render(scene, camera);
}
requestAnimationFrame(frame);

// Get the other consoles ready to draw while nothing else is going on: their
// shaders compiled and their printed details on the graphics card. Otherwise
// that happens on the first frames of the first slide to each, and stalls it.
setTimeout(() => {
  for (const c of Object.values(consoles)) c.rig.visible = true; // the next frame puts these back
  renderer.compileAsync(scene, camera).catch(() => {});
  scene.traverse((o) => {
    for (const m of [o.material].flat()) if (m?.map) renderer.initTexture(m.map);
  });
}, 1200);

// Debug handle for poking at the scene from the console.
if (import.meta.env.DEV) {
  window.__console = { state, device, os, openLid, closeLid, act, view, zoomAt, panBy, resetView, lcd, stage, goTo, play, consoles, scene, camera };
  // ?open&zoom=2&app=1 sets up a state on devices that can't be scripted
  const q = new URLSearchParams(location.search);
  if (q.has('open')) openLid();
  if (q.has('app')) setTimeout(() => act('a'), 3200);
  if (q.has('zoom')) setTimeout(() => zoomAt(+q.get('zoom'), window.innerWidth / 2, window.innerHeight * (+q.get('at') || 0.5)), 4200);
}
