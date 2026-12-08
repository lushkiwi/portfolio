// The other handhelds on the stage: a Game Boy Advance, a DS Lite and a second
// 3DS. A game started from the GBA, DS or 3DS Player on the 3DS is played on
// one of these, which slides in to take the 3DS's place (main.js moves them;
// play.js runs the game on them).
//
// Built the way the 3DS is (device.js): procedural geometry in millimetres,
// lying face up with +y out of the face and +z toward the player. `pose` then
// stands each one up to face the camera, turning about `pivot`.
//
// Each returns { rig, group, pose, fit, targets, screens, press, hold, update,
// setPower, setTouch, setCart, setOpen }:
//   rig       what main.js moves and turns; group sits inside it
//   fit       [half width, half height] in mm to frame in the window, and
//   fitNarrow  the same on a phone held upright, where the console matters
//             more than the air around it
//   targets   meshes the pointer can hit; buttons carry userData.action
//   screens   { top, bottom? }: real DOM screens, { el, content }, whose
//             content is width × height layout px (SCREEN_PX)
//   setOpen(k)  0 shut … 1 open (eased by the caller): the DS's lid; the GBA
//             has nothing to open, so it does nothing
//   openTime  seconds to open, or for the GBA to come on (main.js animates it)
//   poseShut  how it sits while shut, turned up to `pose` as it opens
import * as THREE from 'three';
import { CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { roundedSlab, domeButton, barrel, canvasTexture, decalMat, buttonSet, LABEL_FONT, GAP, createDevice, SPEC } from './device.js';
import './handhelds.css';

const DEG = Math.PI / 180;
const flat = (geo) => geo.rotateX(-Math.PI / 2); // lie a plane on the xz plane, facing up

// layout px of each console's screens: the GBA's 240×160 and the DS's 256×192,
// each drawn at a whole multiple a little over the 3DS's own pixel density
export const SCREEN_PX = { gba: [360, 240], nds: [320, 240] };

const plastic = (color, extra = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.3, ...extra });

function shared() {
  return {
    glass: new THREE.MeshStandardMaterial({ color: 0x060707, roughness: 0.25, envMapIntensity: 0.08 }),
    hole: new THREE.MeshBasicMaterial({ color: 0x030304 }),
    ledOff: new THREE.MeshBasicMaterial({ color: 0x0d1a10 }),
    ledOn: new THREE.MeshBasicMaterial({ color: 0x66ff88 }),
  };
}

const add = (parent, geo, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
};

// A screen: real DOM, laid on `anchor` (which faces it the right way), w × h
// layout px spread across widthMm.
function makeScreen(anchor, [w, h], widthMm, kind) {
  const el = document.createElement('div');
  el.className = `hh-screen hh-${kind}`;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  el.innerHTML = '<div class="hh-content"></div><div class="hh-flash"></div><div class="hh-glare"></div>';
  const obj = new CSS3DObject(el);
  obj.scale.setScalar(widthMm / w);
  anchor.add(obj);
  el.style.pointerEvents = 'none';
  return { el, content: el.firstElementChild };
}

// Shadows, pointer targets and the shared behaviour, once a console is built.
function finish({ group, pivot, pose, poseShut = pose, fit, fitNarrow, openTime, buttons, leds, screens, extra = {} }) {
  const targets = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    targets.push(o);
    const solid = !o.material.transparent;
    o.castShadow = solid;
    o.receiveShadow = solid;
  });
  group.position.copy(pivot).negate();
  const rig = new THREE.Group();
  rig.add(group);
  rig.visible = false;
  return {
    rig,
    group,
    pose,
    poseShut,
    fit,
    fitNarrow,
    targets,
    screens,
    press: buttons.press,
    hold: buttons.hold,
    update: buttons.update,
    setPower(on) {
      leds.forEach((m) => (m.visible = on));
    },
    // the touch screen takes the pointer only while a game is being played
    setTouch(on) {
      if (screens.bottom) screens.bottom.el.style.pointerEvents = on ? 'auto' : 'none';
    },
    setCart() {},
    setOpen() {},
    open: 0,
    openTime,
    ...extra,
  };
}

// Engraved lettering and the seams around buttons, on a face-sized decal.
function faceDecal(w, d, zc, ink, draw) {
  const ppm = 8;
  const tex = canvasTexture(w * ppm, d * ppm, (ctx) => {
    const X = (x) => (x + w / 2) * ppm;
    const Z = (z) => (z - zc + d / 2) * ppm;
    const disc = (x, z, r, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(X(x), Z(z), r * ppm, 0, Math.PI * 2);
      ctx.fill();
    };
    const cross = (x, z, arm, thick, fill) => {
      ctx.fillStyle = fill;
      for (const [aw, ad] of [
        [arm, thick],
        [thick, arm],
      ]) {
        ctx.beginPath();
        ctx.roundRect(X(x - aw / 2), Z(z - ad / 2), aw * ppm, ad * ppm, 1.6 * ppm);
        ctx.fill();
      }
    };
    const text = (s, x, z, size, align = 'left', weight = 600) => {
      ctx.fillStyle = ink;
      ctx.font = `${weight} ${size * ppm}px ${LABEL_FONT}`;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillText(s, X(x), Z(z));
    };
    draw({ disc, cross, text, ctx, X, Z, ppm });
  });
  return tex;
}

// the little arrows engraved on a D-pad's arms
function dpadMarks(ink) {
  return canvasTexture(160, 160, (ctx) => {
    ctx.fillStyle = ink;
    for (const a of [0, 90, 180, 270]) {
      ctx.save();
      ctx.translate(80, 80);
      ctx.rotate(a * DEG);
      ctx.beginPath();
      ctx.moveTo(0, -70);
      ctx.lineTo(-9, -56);
      ctx.lineTo(9, -56);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  });
}

function dpad(group, mat, marks, { x, z }, y, arm = 19.4, thick = 6.4, h = 2) {
  const pad = new THREE.Group();
  pad.position.set(x, y, z);
  add(pad, roundedSlab(arm, thick, h, 1.2, 0.55), mat, 0, h / 2, 0);
  add(pad, roundedSlab(thick, arm, h, 1.2, 0.55), mat, 0, h / 2, 0);
  add(pad, flat(new THREE.PlaneGeometry(arm, arm)), decalMat(marks), 0, h + 0.02, 0);
  group.add(pad);
  pad.children.forEach((c) => (c.userData.center = { x, z }));
  return pad;
}

function letter(ch, color, size = 84) {
  return canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = color;
    ctx.font = `600 ${size}px ${LABEL_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, 64, 70);
  });
}

// ── Game Boy Advance ─────────────────────────────────────────────────────────
// The original, landscape one, in indigo: the screen in a dark lens in the
// middle, the D-pad left, A and B on the slant right, Start and Select below
// the D-pad, a speaker grille bottom right and L and R on the top corners. A
// cartridge stands in the slot at the back while a game is in.
export function createGba() {
  const W = 144;
  const D = 82;
  const H = 21;
  const SCREEN = { w: 61.2, h: 40.8, z: -10.5 };
  const LENS = { w: 76, d: 58, z: -7.5 }; // the dark glass the screen sits in
  const mat = {
    ...shared(),
    shell: plastic('#5b49c8', { roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.22 }),
    back: plastic('#4f3fb4', { roughness: 0.5 }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x1e1c26, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.04 }),
    key: plastic('#36324a', { roughness: 0.48, clearcoat: 0.15 }),
    shoulder: plastic('#8f86c9', { roughness: 0.45 }),
    cart: plastic('#8a8a92', { roughness: 0.55 }),
  };
  const INK = 'rgba(236,232,255,0.55)';
  const group = new THREE.Group();
  const buttons = buttonSet();

  // two shells with a part line between them
  add(group, roundedSlab(W, D, 9.2, [30, 17], [5, 0.5]), mat.shell, 0, -4.6, 0);
  add(group, roundedSlab(W - 0.8, D - 0.8, H - 9.2, [29.6, 16.6], [0.5, 3.5]), mat.back, 0, -9.2 - (H - 9.2) / 2, 0);

  // the dark lens around the screen
  add(group, roundedSlab(LENS.w, LENS.d, 1, 5, 0.4), mat.lens, 0, 0.15, LENS.z);
  const LENS_TOP = 0.65;
  add(group, flat(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h)), mat.glass, 0, LENS_TOP + 0.02, SCREEN.z);
  const anchor = new THREE.Object3D();
  anchor.position.set(0, LENS_TOP + 0.06, SCREEN.z);
  anchor.rotation.x = -Math.PI / 2;
  group.add(anchor);
  const screen = makeScreen(anchor, SCREEN_PX.gba, SCREEN.w, 'gba');

  // power light, at the lens's top left
  const LED = { x: -34.4, z: -25 };
  const lensMarks = canvasTexture(LENS.w * 8, LENS.d * 8, (ctx) => {
    const X = (x) => (x + LENS.w / 2) * 8;
    const Z = (z) => (z - LENS.z + LENS.d / 2) * 8;
    ctx.fillStyle = 'rgba(220,218,235,0.5)';
    ctx.font = `600 ${1.9 * 8}px ${LABEL_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('POWER', X(LED.x), Z(LED.z + 3.6));
    // a fine rule under the screen, where the real one has its wordmark
    ctx.fillStyle = 'rgba(220,218,235,0.16)';
    ctx.fillRect(X(-22), Z(15.2), 44 * 8, 0.35 * 8);
  });
  add(group, flat(new THREE.PlaneGeometry(LENS.w, LENS.d)), decalMat(lensMarks), 0, LENS_TOP + 0.01, LENS.z);
  add(group, flat(new THREE.CircleGeometry(1, 20)), mat.ledOff, LED.x, LENS_TOP + 0.02, LED.z);
  const led = add(group, flat(new THREE.CircleGeometry(1, 20)), mat.ledOn, LED.x, LENS_TOP + 0.04, LED.z);
  led.visible = false;

  const DPAD = { x: -53.5, z: -8 };
  const A = { x: 60, z: -13 };
  const B = { x: 47.5, z: -4.5 };
  const START = { x: -55, z: 19 };
  const SELECT = { x: -55, z: 27 };

  const decal = faceDecal(W, D, 0, INK, ({ disc, cross, text }) => {
    cross(DPAD.x, DPAD.z, 21.6, 8.4, GAP);
    for (const p of [A, B]) disc(p.x, p.z, 5.9, GAP);
    for (const p of [START, SELECT]) disc(p.x, p.z, 3.2, GAP);
    text('A', A.x + 4.6, A.z + 7.6, 3.4, 'center', 700);
    text('B', B.x + 4.6, B.z + 7.6, 3.4, 'center', 700);
    text('START', START.x + 4.6, START.z + 0.1, 2.3);
    text('SELECT', SELECT.x + 4.6, SELECT.z + 0.1, 2.3);
    // the speaker: a slanted grid of holes
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6 - r; c++) disc(41 + c * 3.4 + r * 1.7, 18 + r * 3, 0.85, 'rgba(0,0,0,0.72)');
    }
  });
  add(group, flat(new THREE.PlaneGeometry(W, D)), decalMat(decal), 0, 0.02, 0);

  buttons.add('dpad', dpad(group, mat.key, dpadMarks('rgba(200,196,225,0.35)'), DPAD, 0), 'dir');
  for (const [name, p] of [
    ['a', A],
    ['b', B],
  ]) {
    buttons.add(name, add(group, domeButton(5, 1.9, 0.9), mat.key, p.x, 0, p.z), name);
  }
  for (const [name, p] of [
    ['start', START],
    ['select', SELECT],
  ]) {
    buttons.add(name, add(group, domeButton(2.6, 1.1, 0.6), mat.key, p.x, 0, p.z), name);
  }

  // L and R ride the top corners, just proud of the edge
  for (const s of [-1, 1]) {
    const sh = add(group, roundedSlab(28, 7, 10, [2.5, 3.5], 1.6), mat.shoulder, s * 46.5, -10.5, -D / 2 + 1.3);
    buttons.add(s < 0 ? 'l' : 'r', sh, s < 0 ? 'l' : 'r');
  }

  // a cartridge in the slot at the back, showing above the top edge
  const cartMat = mat.cart.clone();
  const cart = add(group, roundedSlab(57.5, 35, 7.6, [1.2, 2], 1), cartMat, 0, -14.6, -D / 2 + 17.5 - 12);
  add(cart, roundedSlab(44, 6, 7.9, 1, 0.6), mat.cart, 0, 0, -12); // grip ridges
  cart.visible = false;

  const pivot = new THREE.Vector3(0, 0, -6);
  // stood up, and turned a little toward the floor, as you'd hold one
  const pose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 100 * DEG);
  return finish({
    group,
    pivot,
    pose,
    fit: [96, 74],
    fitNarrow: [76, 60],
    openTime: 0.35,
    buttons,
    leds: [led],
    screens: { top: screen },
    extra: {
      // setCart(colour): a cartridge in the slot, or none (null)
      setCart(color) {
        cart.visible = !!color;
        if (color) cartMat.color.set(color);
      },
    },
  });
}

// ── DS Lite ──────────────────────────────────────────────────────────────────
// Cobalt outside and black inside, opened out: the touch screen on the lower
// half between the D-pad and A B X Y, Start and Select under those, and the
// upper screen between two speaker grilles on the lid.
export function createDsLite() {
  const W = 133;
  const D = 74;
  const HB = 10.6; // lower half
  const LID_H = 9.6;
  const LID_Y0 = 0.8;
  const R = 4.8; // hinge radius
  const OPEN = 158 * DEG;
  const HINGE = new THREE.Vector3(0, LID_Y0 + LID_H - R, -D / 2 + R);
  const SCREEN = { w: 62, h: 46.5 };
  const mat = {
    ...shared(),
    outer: plastic('#2b57b3', { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }),
    inner: plastic('#16171c', { roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.06 }),
    key: plastic('#565b68', { roughness: 0.45, clearcoat: 0.2 }),
    bezel: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.4, envMapIntensity: 0.2 }),
  };
  const INK = 'rgba(210,214,228,0.5)';
  const group = new THREE.Group();
  const buttons = buttonSet();

  // ── lower half ──
  add(group, roundedSlab(W, D, HB, [10, 5], [2.4, 2.4]), mat.outer, 0, -HB / 2, 0);
  const PLATE = { w: W - 5, d: D - 11, zc: 2.5 };
  add(group, roundedSlab(PLATE.w, PLATE.d, 0.8, [8.6, 2.6], 0.3), mat.inner, 0, 0, PLATE.zc);
  const Y0 = 0.4;

  const BOT_Z = 3.2;
  add(group, roundedSlab(SCREEN.w + 2.4, SCREEN.h + 2.4, 0.2, 1, 0.08), mat.bezel, 0, Y0 - 0.04, BOT_Z);
  add(group, flat(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h)), mat.glass, 0, Y0 + 0.08, BOT_Z);
  const botAnchor = new THREE.Object3D();
  botAnchor.position.set(0, Y0 + 0.12, BOT_Z);
  botAnchor.rotation.x = -Math.PI / 2;
  group.add(botAnchor);
  const bottom = makeScreen(botAnchor, SCREEN_PX.nds, SCREEN.w, 'nds');

  const DPAD = { x: -49.5, z: -5 };
  const FACE = { x: 49.5, z: -5, off: 7.6 };
  const START = { x: 47, z: 15 };
  const SELECT = { x: 47, z: 22.5 };
  const faces = [
    ['a', 'A', 1, 0],
    ['b', 'B', 0, 1],
    ['x', 'X', 0, -1],
    ['y', 'Y', -1, 0],
  ];
  const decal = faceDecal(PLATE.w, PLATE.d, PLATE.zc, INK, ({ disc, cross, text }) => {
    cross(DPAD.x, DPAD.z, 21, 8.2, GAP);
    for (const [, , dx, dz] of faces) disc(FACE.x + dx * FACE.off, FACE.z + dz * FACE.off, 4.6, GAP);
    for (const p of [START, SELECT]) disc(p.x, p.z, 2.9, GAP);
    text('START', START.x + 4, START.z + 0.1, 2.1);
    text('SELECT', SELECT.x + 4, SELECT.z + 0.1, 2.1);
    // the power light and its mark, beside the hinge
    text('POWER', -49.5, 21.5, 1.9, 'center');
  });
  add(group, flat(new THREE.PlaneGeometry(PLATE.w, PLATE.d)), decalMat(decal), 0, Y0 + 0.02, PLATE.zc);
  add(group, flat(new THREE.CircleGeometry(0.9, 20)), mat.ledOff, -49.5, Y0 + 0.03, 17.8);
  const led = add(group, flat(new THREE.CircleGeometry(0.9, 20)), mat.ledOn, -49.5, Y0 + 0.05, 17.8);
  led.visible = false;

  buttons.add('dpad', dpad(group, mat.key, dpadMarks('rgba(220,224,235,0.3)'), DPAD, Y0, 19, 6.2, 1.6), 'dir');
  for (const [name, ch, dx, dz] of faces) {
    const btn = add(group, domeButton(4.1, 1.5, 0.75), mat.key, FACE.x + dx * FACE.off, Y0, FACE.z + dz * FACE.off);
    add(btn, flat(new THREE.CircleGeometry(2.8, 24)), decalMat(letter(ch, 'rgba(225,228,238,0.75)')), 0, 1.52, 0);
    buttons.add(name, btn, name);
  }
  buttons.add('start', add(group, domeButton(2.4, 1, 0.55), mat.key, START.x, Y0, START.z), 'start');
  buttons.add('select', add(group, domeButton(2.4, 1, 0.55), mat.key, SELECT.x, Y0, SELECT.z), 'select');

  // shoulders and the hinge knuckles on the lower half
  for (const s of [-1, 1]) {
    const sh = add(group, roundedSlab(22, 5, 5, 2.2, 1.1), mat.key, s * 52, -3.4, -D / 2 + 1.2);
    buttons.add(s < 0 ? 'l' : 'r', sh, s < 0 ? 'l' : 'r');
    add(group, barrel(R, 13, 1.6), mat.outer, s * (W / 2 - 6.5), HINGE.y, HINGE.z);
  }

  // ── lid ── (hinge coordinates, closed pose: +z toward the free edge, -y the
  // inner face; see device.js)
  const lid = new THREE.Group();
  lid.position.copy(HINGE);
  group.add(lid);
  const z0 = R + 0.6;
  const z1 = D - R;
  const LID = { d: z1 - z0, zc: (z0 + z1) / 2, yc: LID_Y0 + LID_H / 2 - HINGE.y };
  const lidInner = LID.yc - LID_H / 2;
  add(lid, roundedSlab(W, LID.d, LID_H, [10, 4], [2.4, 1.6]), mat.outer, 0, LID.yc, LID.zc);
  add(lid, barrel(R, W - 27, 1), mat.outer);
  add(lid, new THREE.BoxGeometry(W - 27, 7, 6), mat.outer, 0, 0, 3);
  const IN = { w: W - 3, d: LID.d - 3 };
  add(lid, roundedSlab(IN.w, IN.d, 0.6, [8.6, 2.4], 0.25), mat.inner, 0, lidInner, LID.zc);
  const TOP_Z = LID.zc + 1;
  const face = lidInner - 0.3;
  add(lid, roundedSlab(SCREEN.w + 2.4, SCREEN.h + 2.4, 0.2, 1, 0.08), mat.bezel, 0, face + 0.04, TOP_Z);
  add(lid, new THREE.PlaneGeometry(SCREEN.w, SCREEN.h).rotateX(Math.PI / 2), mat.glass, 0, face - 0.08, TOP_Z);
  const topAnchor = new THREE.Object3D();
  topAnchor.position.set(0, face - 0.12, TOP_Z);
  topAnchor.rotation.x = Math.PI / 2;
  lid.add(topAnchor);
  const top = makeScreen(topAnchor, SCREEN_PX.nds, SCREEN.w, 'nds');

  // speaker grilles either side of the upper screen
  const lidDecal = canvasTexture(IN.w * 8, IN.d * 8, (ctx) => {
    const X = (x) => (x + IN.w / 2) * 8;
    const Z = (z) => (LID.zc + IN.d / 2 - z) * 8;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    for (const s of [-1, 1]) {
      for (let r = -2; r <= 2; r++) {
        for (let c = -1; c <= 1; c++) {
          ctx.beginPath();
          ctx.arc(X(s * 51 + c * 3.2 + (r % 2 ? 1.6 : 0)), Z(TOP_Z + r * 3), 0.75 * 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  });
  add(lid, new THREE.PlaneGeometry(IN.w, IN.d).rotateX(Math.PI / 2), decalMat(lidDecal), 0, face - 0.03, LID.zc);

  // opened, the camera looks down the bisector of the two halves
  const pose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 90 * DEG - (Math.PI - OPEN) / 2);
  // Shut, it turns about its own middle; open, about the hinge (as the 3DS
  // does), so it stays in the middle of the window either way.
  const closedPivot = new THREE.Vector3(0, (LID_Y0 + LID_H - HB) / 2, 0);
  const pivot = new THREE.Vector3();
  const setOpen = (k) => {
    lid.rotation.x = -OPEN * k;
    group.position.copy(pivot.lerpVectors(closedPivot, HINGE, k)).negate();
    // the screens are DOM, drawn over everything: only once the lid is clear
    for (const sc of [top, bottom]) sc.el.style.visibility = k > 0.97 ? '' : 'hidden';
  };
  setOpen(0);
  // shut, it lies back and turns a little, showing its lid and front edge, as
  // the shut 3DS does
  const poseShut = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 0, 1), 4 * DEG)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 52 * DEG))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -24 * DEG));
  return finish({
    group,
    pivot: closedPivot,
    pose,
    poseShut,
    fit: [74, 88],
    fitNarrow: [69, 84],
    openTime: 1,
    buttons,
    leds: [led],
    screens: { top, bottom },
    extra: { setOpen },
  });
}

// ── a second 3DS ─────────────────────────────────────────────────────────────
// For the 3DS Player's games: the same console the site runs on (device.js),
// in another colour (main.js picks it), opened out the same way. Its screens
// are DOM like the others', at the 3DS's own 1.5×: 600×360 and 480×360.
export function create3ds() {
  const d = createDevice();
  const { HB, LID_Y0, LID_H, HINGE, OPEN_ANGLE, TOP, BOT } = SPEC;
  const top = makeScreen(d.topAnchor, TOP.px, TOP.w, 'n3ds');
  const bottom = makeScreen(d.bottomAnchor, BOT.px, BOT.w, 'n3ds');
  // the slider's own position, all the way down: it does nothing here
  d.setDepth(0);

  const pose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 90 * DEG - (Math.PI - OPEN_ANGLE) / 2);
  const closedPivot = new THREE.Vector3(0, (LID_Y0 + LID_H - HB) / 2, 0);
  const pivot = new THREE.Vector3();
  const setOpen = (k) => {
    d.setLidAngle(OPEN_ANGLE * k);
    d.group.position.copy(pivot.lerpVectors(closedPivot, HINGE, k)).negate();
    for (const sc of [top, bottom]) sc.el.style.visibility = k > 0.97 ? '' : 'hidden';
  };
  setOpen(0);
  const poseShut = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 0, 1), 4 * DEG)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 50 * DEG))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -26 * DEG));
  return finish({
    group: d.group,
    pivot: closedPivot,
    pose,
    poseShut,
    fit: [96, 114],
    fitNarrow: [66, 110],
    openTime: 1.1,
    buttons: d,
    leds: [],
    screens: { top, bottom },
    extra: {
      setOpen,
      setPower: (on) => d.setPower(on),
      setShellColor: (hex) => d.setShellColor(hex),
      // the Circle Pad is a stick here, not four directions (main.js)
      stick: true,
    },
  });
}
