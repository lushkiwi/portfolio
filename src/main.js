import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import '@fontsource-variable/nunito';
import './styles.css';
import { createDevice, SPEC, SHELL_COLORS } from './device.js';
import { studioEnvironment } from './materials.js';
import { initStylus } from './stylus.js';
import { OS } from './os/os.js';

const DEG = Math.PI / 180;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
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
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1;

const cssRenderer = new CSS3DRenderer({ element: document.getElementById('css3d') });

const scene = new THREE.Scene();
scene.environment = studioEnvironment(renderer);
scene.environmentIntensity = 1;
renderer.shadowMap.enabled = true;

const FOV = 30;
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
  let copies = '';
  let merge = '<feMergeNode in="mean"/><feMergeNode in="s"/>';
  for (let dy = 0; dy < n; dy++) {
    for (let dx = 0; dx < n; dx++) {
      if (!dx && !dy) continue;
      copies += `<feOffset in="s" dx="${dx}" dy="${dy}" result="o${dx}${dy}"/>`;
      merge += `<feMergeNode in="o${dx}${dy}"/>`;
    }
  }
  lcdSvg.innerHTML = `
    <filter id="lcd" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="${(0.42 * n).toFixed(2)}" result="mean"/>
      <feFlood x="0" y="0" width="1" height="1" flood-color="#000"/>
      <feComposite width="${n}" height="${n}"/>
      <feTile result="grid"/>
      <feComposite in="mean" in2="grid" operator="in" result="s"/>
      ${copies}
      <feMerge>${merge}</feMerge>
    </filter>`;
}

const lcd = { n: 0, wanted: store.get('lcd') !== 'off' };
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
  const cssPxPerMm = window.innerHeight / (2 * Math.tan((FOV * DEG) / 2) * dist.open);
  const devicePx = mmPerLcdPx * cssPxPerMm * window.devicePixelRatio;
  const n = lcd.wanted && devicePx >= 1.6 ? Math.min(5, Math.max(2, Math.round(devicePx))) : 0;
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
function resize() {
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
  dist.focus = fitDist(narrow ? 58 : 86, 93);
  fitScreens();
}
window.addEventListener('resize', resize);
resize();

// ── HUD ──────────────────────────────────────────────────────────────────────
const hint = document.getElementById('hint');
const closeBtn = document.getElementById('close-btn');
const coarse = window.matchMedia('(pointer: coarse)').matches;
function setHint(mode) {
  const text = {
    closed: coarse ? 'Tap the console to open it' : 'Click the console to open it',
    open: coarse
      ? 'Tap an app to select it, tap again to open'
      : 'Click an app to open it  ·  Arrow keys + Enter also work  ·  Esc goes back  ·  Drag the 3D slider',
  }[mode];
  hint.textContent = text;
  hint.classList.toggle('pulse', mode === 'closed');
}
setHint('closed');
initStylus();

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
      store.set('shell', hex);
    },
    // the low-resolution LCD look, on or off
    getLcd: () => lcd.wanted,
    setLcd(on) {
      lcd.wanted = on;
      store.set('lcd', on ? 'on' : 'off');
      fitScreens();
    },
    // the 3D depth slider, 0..1
    getDepth: () => depth.v,
    setDepth: (v) => setDepth(v),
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
  hint.classList.add('hidden');
  canvas.style.cursor = '';
}
let closeTimer = 0;
function closeLid() {
  if (state.target === 0) return;
  os.shutdown();
  setScreens(false);
  state.focusTarget = 0;
  hint.classList.add('hidden');
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => (state.target = 0), 320);
}
closeBtn.addEventListener('click', closeLid);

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
function setDepth(v) {
  depth.v = clamp01(v);
  device.setDepth(depth.v);
  store.set('depth', depth.v.toFixed(2));
}

// ── input ────────────────────────────────────────────────────────────────────
const PRESS_FOR = { left: 'dpad', right: 'dpad', up: 'dpad', down: 'dpad', a: 'a', b: 'b', x: 'x', y: 'y', home: 'home', start: 'start', select: 'select' };
function act(action, button) {
  if (!state.screensOn) return;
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
  h: 'home',
  y: 'y',
};
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const action = KEYS[e.key] || KEYS[e.key.toLowerCase()];
  if (!action) return;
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
  return raycaster.intersectObjects(device.targets, false)[0] || null;
}
function dirFromHit(hit) {
  const local = device.group.worldToLocal(hit.point.clone());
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
  const clickable = hit && (closed || (state.screensOn && hit.object.userData.action));
  canvas.style.cursor = clickable ? 'pointer' : '';
});
canvas.addEventListener('pointerdown', (e) => {
  const hit = pick(e);
  if (!hit) return;
  if (state.target === 0) {
    openLid();
    return;
  }
  const { action, button } = hit.object.userData;
  if (!action) return;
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

// Dragging the depth slider: follow the pointer along the slider's travel.
function dragDepth() {
  const v = device.depthAt(raycaster.ray); // pick() has just aimed the ray
  if (v !== null) setDepth(v);
}
canvas.addEventListener('pointermove', (e) => {
  if (!depth.dragging) return;
  pick(e);
  dragDepth();
});
for (const type of ['pointerup', 'pointercancel']) {
  canvas.addEventListener(type, () => (depth.dragging = false));
}

// Clicking inside a screen shouldn't leave keyboard focus stuck on a control.
for (const s of [topScreen, botScreen]) {
  s.el.addEventListener('pointerup', () => {
    const a = document.activeElement;
    if (a && a !== document.body && a.tagName !== 'INPUT') a.blur();
  });
}

// ── frame loop ───────────────────────────────────────────────────────────────
let lastTime = performance.now();
let t = 0;
const qOffset = new THREE.Quaternion();
const eOffset = new THREE.Euler();
const pivot = new THREE.Vector3();

function frame(now) {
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
    } else if (state.p === 0) {
      setHint('closed');
      hint.classList.remove('hidden');
    }
  }
  state.focus = lerp(state.focus, state.focusTarget, 1 - Math.exp(-dt * 5));
  pointerSm.lerp(pointer, 1 - Math.exp(-dt * 4));

  const poseK = ease(clamp01(state.p / 0.72));
  const lidK = ease(clamp01((state.p - 0.14) / 0.86));
  const idle = 1 - poseK;
  const motion = reducedMotion ? 0 : 1;

  device.setLidAngle(lidK * SPEC.OPEN_ANGLE);
  device.update(dt);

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
  rig.position.y = Math.sin(t * 0.9) * 2.4 * idle * motion;

  camera.position.set(0, 0, lerp(dist.closed, lerp(dist.open, dist.focus, state.focus), poseK));
  camera.lookAt(0, 0, 0);

  shadow.material.opacity = idle * 0.9;
  shadow.scale.setScalar(1 - 0.06 * Math.sin(t * 0.9) * motion);

  renderer.render(scene, camera);
  cssRenderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug handle for poking at the scene from the console.
if (import.meta.env.DEV) window.__console = { state, device, os, openLid, closeLid, act };
