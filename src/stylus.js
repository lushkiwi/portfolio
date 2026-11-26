// Replaces the mouse pointer with a 3D stylus whose nib is the hot spot. It
// renders into its own small transparent canvas that follows the pointer,
// because the console's screens are DOM layers above the main WebGL canvas
// and a pen drawn in the main scene would slide under them.

import * as THREE from 'three';
import { studioEnvironment } from './materials.js';
import './stylus.css';

// Canvas size and where the nib sits in it, in CSS px at full size. The pen
// leans up and right of the nib, so the nib lives near the bottom-left corner
// and the rest is room for the pen, its lean and its shadow.
const BOX_W = 300;
const BOX_H = 336;
const TIP_X = 40;
const TIP_Y = BOX_H - 40;
// How far the camera is from the nib. Close enough for real foreshortening
// of the cap end, far enough not to look like a fish-eye.
const CAM_D = 950;

const LENGTH = 280;
const GIRTH = 1.15; // radii in the profiles below are scaled by this
const HOVER = 9; // px the nib floats above the surface when not pressed
const REST_AZIMUTH = THREE.MathUtils.degToRad(33); // lean to the right of vertical
const REST_ELEVATION = THREE.MathUtils.degToRad(28); // tilt toward the viewer
const PRESS_AZIMUTH = THREE.MathUtils.degToRad(3);
const PRESS_ELEVATION = THREE.MathUtils.degToRad(-4);
// Light comes from the upper left and in front, so shadows fall down-right.
const SHADOW_X = 0.75;
const SHADOW_Y = -0.6;

// The body trails the nib: a move drags the top this much the other way, then
// a slightly underdamped spring brings it home.
const LAG = 0.45;
const MAX_LAG = 72;
const SPRING_W = 15;
const SPRING_Z = 0.42;

const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

// The real stylus barrel is a flattened oval; the nib stays round and the
// flattening blends in along the taper.
function flatten(geometry, from, to, k) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const f = 1 - (1 - k) * smooth(from, to, pos.getY(i));
    pos.setZ(i, pos.getZ(i) * f);
    // normals of a squashed surface stretch the other way
    const n = new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i) / f).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

// Profile points are [radius, height]; the nib's point is the origin.
const lathe = (points, segments = 48) =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r * GIRTH, y)),
    segments,
    Math.PI, // puts the lathe seam on the back, away from the camera
  );

function buildPen() {
  const plastic = new THREE.MeshPhysicalMaterial({
    color: 0x09090b,
    roughness: 0.3,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    // a faint grazing sheen keeps the silhouette readable on the dark page
    sheen: 0.6,
    sheenColor: 0x868d9a,
    sheenRoughness: 0.45,
  });
  const satin = new THREE.MeshPhysicalMaterial({ color: 0x1a1a1e, roughness: 0.42, metalness: 0.35, clearcoat: 0.4 });
  const matte = new THREE.MeshStandardMaterial({ color: 0x020203, roughness: 0.85 });

  const body = lathe([
    [0, 0], [0.8, 0.2], [1.5, 0.7], [2, 1.5], [2.6, 3.5], [3.6, 8], [4.4, 12.5], [4.8, 14.4], // nib
    [5.6, 16], [6.8, 24], [8.2, 36], [9.3, 48], [9.85, 57], [10, 62], // taper
    [10, 140], [10, 236], [10, 246], // barrel
    [10.2, 247], [10.2, 266], [9.8, 272], [8.8, 276], [7, 278.6], [4.5, 279.7], [0, LENGTH], // cap
  ]);
  const collar = lathe([[9.9, 236.2], [10.5, 236.8], [10.75, 238], [10.75, 244.4], [10.5, 245.6], [9.9, 246.2]]);
  const pen = new THREE.Group();
  pen.add(new THREE.Mesh(flatten(body, 14, 60, 0.84), plastic));
  pen.add(new THREE.Mesh(flatten(collar, 0, 1, 0.84), satin));

  // grip notch: a short recessed slot on the face of the cap
  const notch = new THREE.Mesh(new THREE.CapsuleGeometry(1.7, 11, 4, 16), matte);
  notch.scale.z = 0.5;
  notch.position.set(0, 259, 10.2 * GIRTH * 0.84 - 0.55);
  pen.add(notch);
  return pen;
}

// Soft round blob for shadows; `along` fades it out toward one end instead.
// Drawn as grey levels because an alphaMap reads the colour, not the alpha.
function shadowTexture(along) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (along) {
    const img = g.createImageData(64, 64);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const u = (x - 31.5) / 32;
        const v = y / 63;
        const a = Math.exp(-u * u * 6) * (1 - v) * (1 - v) * smooth(0, 0.08, v) * 255;
        img.data.set([a, a, a, 255], (y * 64 + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
  } else {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.45, '#8c8c8c');
    grad.addColorStop(1, '#000');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

const shadowMesh = (along) =>
  new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).translate(0, along ? 0.5 : 0, 0),
    new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: shadowTexture(along), transparent: true, depthWrite: false, toneMapped: false }),
  );

export function initStylus() {
  // Only for devices that actually have a pointer to replace.
  if (!window.matchMedia('(pointer: fine)').matches) return;
  // once per page, however many times it's called
  if (document.getElementById('pen')) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const el = document.createElement('div');
  el.id = 'pen';
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(-1, 1.4, 1.6);
  // from behind and above-right: a cool rim along the far edge of the barrel
  const rim = new THREE.DirectionalLight(0xc8d6ff, 2.4);
  rim.position.set(1.2, 1, -1.4);
  scene.add(key, rim);

  const camera = new THREE.PerspectiveCamera();
  const root = new THREE.Group(); // at the nib; scales about it so the nib never moves
  const pen = buildPen();
  pen.matrixAutoUpdate = false;
  root.add(pen);
  const blob = shadowMesh(false);
  const streak = shadowMesh(true);
  blob.renderOrder = streak.renderOrder = -1;
  scene.add(blob, streak, root);

  // Sizes everything for the viewport: a little smaller on small screens.
  let size = 1;
  let tipX = 0;
  let tipY = 0;
  function resize() {
    const r = Math.min(window.innerWidth / 1440, window.innerHeight / 900);
    size = THREE.MathUtils.clamp(0.55 + 0.45 * r, 0.82, 1);
    const w = Math.round(BOX_W * size);
    const h = Math.round(BOX_H * size);
    tipX = Math.round(TIP_X * size);
    tipY = Math.round(TIP_Y * size);
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    renderer.setSize(w, h);
    // The camera sits straight out from the nib, so the nib projects to the
    // same pixel at any height; a view offset moves that pixel to (tipX, tipY).
    // The fov makes one world unit one CSS px at the surface.
    const d = CAM_D * size;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(h / d));
    camera.aspect = w / h;
    camera.near = d * 0.5;
    camera.far = d * 1.5;
    camera.position.set(0, 0, d);
    camera.setViewOffset(w * 2, h * 2, w - tipX, h - tipY, w, h);
    camera.updateProjectionMatrix();
    root.scale.setScalar(size);
    kick();
  }

  // ── motion state ──
  const lag = new THREE.Vector2(); // where the top trails to, in px
  const lagV = new THREE.Vector2();
  let press = 0;
  let pressV = 0;
  let pressTo = 0;
  let vis = 0;
  let visV = 0;
  let visTo = 0;
  let clock = 0;

  const axis = new THREE.Vector3();
  const front = new THREE.Vector3();
  const side = new THREE.Vector3();
  const toward = new THREE.Vector3(0, 0, 1);
  const mid = new THREE.Vector3();

  // critically damped step toward a target; returns the new [value, velocity]
  const ease = (x, v, to, w, dt) => {
    v += (w * w * (to - x) - 2 * w * v) * dt;
    return [x + v * dt, v];
  };

  function step(dt) {
    clock += dt;
    [press, pressV] = ease(press, pressV, pressTo, 38, dt);
    if (reduced.matches) {
      vis = visTo;
      visV = 0;
      lag.set(0, 0);
      lagV.set(0, 0);
    } else {
      [vis, visV] = ease(vis, visV, visTo, 24, dt);
      const k = SPRING_W * SPRING_W;
      const c = 2 * SPRING_Z * SPRING_W;
      lagV.x += (-k * lag.x - c * lagV.x) * dt;
      lagV.y += (-k * lag.y - c * lagV.y) * dt;
      lag.addScaledVector(lagV, dt);
    }
  }

  function pose() {
    const sway = reduced.matches ? 0 : 1;
    const a = REST_AZIMUTH + PRESS_AZIMUTH * press + sway * 0.026 * Math.sin(clock * 0.7);
    const e = REST_ELEVATION + PRESS_ELEVATION * press + sway * 0.02 * Math.sin(clock * 0.53 + 1);
    const len = LENGTH * size;
    axis.set(Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)).multiplyScalar(len);
    // the lag is capped softly so a flick can't throw the pen out of its box
    const m = lag.length();
    const s = m > 0 ? (MAX_LAG * size * Math.tanh(m / (MAX_LAG * size))) / m : 0;
    axis.x += lag.x * s;
    axis.y += lag.y * s;
    axis.normalize();
    // keep the same face (and the cap's notch) turned toward the camera
    front.copy(toward).addScaledVector(axis, -axis.z).normalize();
    side.crossVectors(axis, front);
    pen.matrix.makeBasis(side, axis, front);

    const z = HOVER * size * (1 - press);
    const grow = 0.82 + 0.18 * vis;
    root.position.set(0, 0, z);
    root.scale.setScalar(size * grow);
    root.updateMatrixWorld(true);

    // Contact shadow: offset from the nib while hovering, tight under it when down.
    const r = THREE.MathUtils.lerp(19, 9, press) * size * grow;
    blob.position.set(z * SHADOW_X, z * SHADOW_Y, 0);
    blob.scale.set(r, r, 1);
    blob.material.opacity = THREE.MathUtils.lerp(0.5, 0.75, press) * vis;
    // and a faint one for the lower barrel, which stands higher off the surface
    mid.copy(axis).multiplyScalar(130 * size * grow);
    mid.z += z;
    const sx = mid.x + mid.z * SHADOW_X - blob.position.x;
    const sy = mid.y + mid.z * SHADOW_Y - blob.position.y;
    streak.position.copy(blob.position);
    streak.rotation.z = Math.atan2(sy, sx) - Math.PI / 2;
    streak.scale.set(26 * size * grow, Math.hypot(sx, sy), 1);
    streak.material.opacity = THREE.MathUtils.lerp(0.42, 0.5, press) * vis;

    el.style.opacity = vis.toFixed(3);
  }

  // ── render loop: runs only while something is moving ──
  let raf = 0;
  let last = 0;
  let drawn = 0;
  const settled = () =>
    lag.lengthSq() < 0.01 && lagV.lengthSq() < 0.25 &&
    Math.abs(press - pressTo) < 0.002 && Math.abs(pressV) < 0.01 &&
    Math.abs(vis - visTo) < 0.002 && Math.abs(visV) < 0.01;

  function frame(now) {
    raf = 0;
    let dt = Math.min((now - (last || now)) / 1000, 0.1);
    last = now;
    while (dt > 0) {
      const h = Math.min(dt, 1 / 120); // small steps keep the spring stable
      step(h);
      dt -= h;
    }
    const busy = !settled();
    if (!busy && visTo === 0) {
      // fully faded out: park until the pointer is back
      vis = 0;
      pose();
      last = 0;
      return;
    }
    // Idle sway is a few px over many seconds, so ~24fps is plenty for it.
    if (busy || now - drawn > 40) {
      pose();
      renderer.render(scene, camera);
      drawn = now;
    }
    if (busy || !reduced.matches) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function kick() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  const html = document.documentElement;
  const show = (on) => {
    html.classList.toggle('has-stylus', on);
    if (on && visTo === 0 && vis < 0.05) {
      // coming back in: arrive upright rather than swinging from the last spot
      lag.set(0, 0);
      lagV.set(0, 0);
    }
    visTo = on ? 1 : 0;
    if (!on) pressTo = 0;
    kick();
  };

  // Inside an iframe the pointer's moves go to the framed page, not this one,
  // so the stylus would stick at the frame's edge. Hand over to the system
  // cursor there; the next move back out here brings the stylus back.
  const isFrame = (node) => node instanceof HTMLIFrameElement;
  document.addEventListener('pointerover', (e) => {
    if (isFrame(e.target)) show(false);
  });
  // Leaving for a child frame can also arrive as an out with nowhere to go.
  document.addEventListener('pointerout', (e) => {
    if (e.pointerType === 'mouse' && (!e.relatedTarget || isFrame(e.relatedTarget))) show(false);
  });
  // Clicking into a frame takes focus with it.
  window.addEventListener('blur', () => {
    pressTo = 0;
    kick();
    if (isFrame(document.activeElement)) show(false);
  });

  // Browsers don't all send the events above when the pointer crosses into a
  // cross-origin frame. As a backstop: when moves stop arriving, look a step
  // further along the last movement, and if that's a frame, assume it went in.
  let idle = 0;
  let px = 0;
  let py = 0;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || isFrame(e.target)) {
      show(false);
      return;
    }
    const ahead = [e.clientX + (e.clientX - px) * 1.5, e.clientY + (e.clientY - py) * 1.5];
    // the top keeps some of where it was, so it trails behind the nib
    if (visTo === 1 && !reduced.matches) {
      lag.x -= (e.clientX - px) * LAG;
      lag.y += (e.clientY - py) * LAG; // screen y runs down, world y up
    }
    px = e.clientX;
    py = e.clientY;
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (isFrame(document.elementFromPoint(...ahead))) show(false);
    }, 120);
    el.style.transform = `translate3d(${px - tipX}px, ${py - tipY}px, 0)`;
    show(true);
  });
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    pressTo = 1;
    kick();
  });
  window.addEventListener('pointerup', () => {
    pressTo = 0;
    kick();
  });
  document.addEventListener('mouseleave', () => show(false));

  window.addEventListener('resize', resize);
  reduced.addEventListener('change', kick);
  resize();
}
