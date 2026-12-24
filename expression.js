// A living face: expressions, blinking, and eyes that look at something.
//
// An expression is a set of offsets on top of the person's own face, so the likeness stays. The skin and the lashes
// carry six of them: two for closing the lids (half and shut, so a lid slides round the eyeball and not through it),
// two for small stirrings of mouth and brows, and the expression before and after a change. They are worked out for
// this very face once per change; after that a frame only sets a few numbers. Beard, brows, teeth and tongue ride along.
import * as THREE from 'three';

const DM = 0.1, RAD = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// Amounts of MakeHuman's expression units. '#' stands for left and right. shut closes one eye, open says that the lips part.
export const EXPRESSIONS = {
  neutral: { name: 'Neutral', units: {} },
  soft: { name: 'Soft smile', units: { 'mouth-corner-puller': 0.45, 'eye-#-slit': 0.1 } },
  smile: { name: 'Smile', units: { 'mouth-corner-puller': 0.85, 'eye-#-slit': 0.25 } },
  big: { name: 'Big smile', units: { 'mouth-corner-puller': 1, 'mouth-part-later': 0.32, 'mouth-elevation': 0.2, 'eye-#-slit': 0.35 }, open: 1 },
  laugh: { name: 'Laugh', units: { 'mouth-corner-puller': 1, 'mouth-open': 0.34, 'mouth-elevation': 0.5, 'eye-#-slit': 0.55, 'eyebrows-#-up': 0.15 }, open: 1 },
  serious: { name: 'Serious', units: { 'mouth-compression': 0.4, 'eyebrows-#-down': 0.45, 'eye-#-slit': 0.15 } },
  surprised: { name: 'Surprised', units: { 'eyebrows-#-up': 0.8, 'eyebrows-#-inner-up': 0.6, 'eye-#-opened-up': 0.8, 'mouth-open': 0.36, 'mouth-protusion': 0.3, 'mouth-elevation': 0.1 }, open: 1 },
  sad: { name: 'Sad', units: { 'eyebrows-#-inner-up': 1, 'mouth-depression': 0.8, 'eye-#-slit': 0.15 } },
  angry: { name: 'Angry', units: { 'eyebrows-#-down': 0.85, 'eye-#-slit': 0.35, 'mouth-compression': 0.5, 'nose-#-elevation': 0.35 } },
  wink: { name: 'Wink', units: { 'mouth-corner-puller': 0.7 }, shut: 'left' },
  brow: { name: 'Raised brow', units: { 'eyebrows-left-up': 1, 'eyebrows-left-extern-up': 0.5, 'eyebrows-right-down': 0.4 } },
  pout: { name: 'Pout', units: { 'mouth-pursing': 0.5, 'mouth-eversion': 0.55, 'eyebrows-#-inner-up': 0.35, 'eyebrows-#-down': 0.2 } },
};
export const GAZES = { ahead: 'Look ahead', me: 'Look at me', around: 'Look around' };

const NAMES = Object.keys(EXPRESSIONS).filter((n) => n !== 'neutral');
const LIDS = ['half', 'blink', 'smile', 'brow', 'before', 'after'], RIDE = ['smile', 'brow', ...NAMES.map((n) => `look ${n}`)];
const EASE = 0.3, SHUT = 0.15; // seconds
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

// The mouth gets darker towards the throat.
function deepen(m, key, light, more = (f) => f) {
  const compile = m.onBeforeCompile;
  m.customProgramCacheKey = () => key;
  m.userData.open = { value: 0 }; // how far the lips are apart; shut, everything looks as look.js draws it
  m.onBeforeCompile = (s) => {
    compile(s); s.uniforms.mouthOpen = m.userData.open;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMouth;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMouth = position;');
    s.fragmentShader = `varying vec3 vMouth; uniform float mouthOpen;\n${more(s.fragmentShader)}`.replace('#include <opaque_fragment>', `outgoingLight *= mix( vec3( 1.0 ), ${light.toFixed(1)} * mix( 0.06, 1.0, smoothstep( 0.112, 0.149, vMouth.z ) ) * vec3( 1.0, 0.95, 0.87 ), mouthOpen );\n#include <opaque_fragment>`);
  };
  return m;
}

export function tongueMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x9a4a4c, roughness: 0.4, envMapIntensity: 0.4 });
  m.name = 'Tongue';
  return deepen(m, 'tongue', 1, (f) => f.replace('#include <map_fragment>', `{ float groove = exp( - pow2( vMouth.x / 0.0016 ) ); vec2 g = vMouth.xz * 900.0;
    float bud = sin( g.x + sin( g.y * 1.3 ) ) * sin( g.y + sin( g.x * 0.7 ) ); diffuseColor.rgb *= ( 1.0 - 0.3 * groove ) * ( 1.0 + 0.1 * bud ); }`));
}

// Teeth that catch the light behind open lips. look.js draws them for a mouth that is nearly shut.
// Behind shut lips it is dark, so no white line shows between them.
export const brightTeeth = (m) => deepen(m, 'teeth open', 2, (f) => f.replace('#include <opaque_fragment>', 'outgoingLight *= mix( vec3( 0.16, 0.09, 0.08 ), vec3( 1.0 ), mouthOpen );\n#include <opaque_fragment>'));

// What an older saved twin meant: it only knew an amount of smile.
export function readExpression(state) {
  if (!EXPRESSIONS[state.expression]) { state.expression = state.smile > 0 ? 'smile' : 'neutral'; state.strength = state.smile > 0 ? clamp(state.smile) : 1; }
  state.strength = clamp(state.strength ?? 1, 0.1, 1);
  if (!GAZES[state.gaze]) state.gaze = 'ahead';
  state.smile = 0;
}

export class FaceLife {
  constructor(human) {
    this.human = human;
    this.name = 'neutral'; this.strength = 1; this.gaze = 'ahead';
    this.fade = 1; this.clock = 0; this.extra = { blink: 0, smile: 0, brow: 0 };
    this.weights = NAMES.map(() => 0); this.weightsWas = this.weights.slice();
    this.blinkAt = 1.5; this.fixAt = 0; this.glanceAt = 4; this.glanceEnd = 0;
    this.jitter = [0, 0]; this.glance = [0, 0, 0]; this.eyes = [0, 0]; this.head = [0, 0];
    this.headWas = new THREE.Quaternion(); this.headSet = new THREE.Quaternion(9, 9, 9, 9);
    this.stale = true;
  }

  // ---------------------------------------------------------------- shapes

  units() {
    if (this.unitMap) return this.unitMap;
    const { info, get } = this.human.assets.units;
    this.unitI = get('unitIndex'); this.unitV = get('unitVector');
    return (this.unitMap = new Map(info.units.map(([n, start, count]) => [n, [start, start + count]])));
  }

  // The offsets of an expression on the base mesh, in decimetres, without closed lids.
  offsets(name, amount) {
    const units = this.units(), out = new Float32Array(this.human.base.length), { unitI: I, unitV: V } = this;
    for (const [key, k] of Object.entries(EXPRESSIONS[name].units)) for (const n of key.includes('#') ? ['left', 'right'].map((s) => key.replace('#', s)) : [key]) {
      const [a, b] = units.get(n), w = k * amount * 0.001;
      for (let i = a; i < b; i++) for (let c = 0; c < 3; c++) out[I[i] * 3 + c] += V[i * 3 + c] * w;
    }
    return out;
  }

  // The small lift of both brows that goes with a thought.
  browLift() {
    const { base } = this.human, out = new Float32Array(base.length);
    for (let i = 0; i < out.length; i += 3) {
      const x = Math.abs(base[i]), y = base[i + 1];
      if (base[i + 2] > 0.7 && y > 7.2) out[i + 1] = 0.05 * Math.exp(-(((y - 7.62) / (y < 7.62 ? 0.13 : 0.3)) ** 2)) * Math.exp(-(((x - 0.3) / 0.32) ** 2));
    }
    return out;
  }

  // The parts of each eye on the average head: which points the upper lid moves, and the two rims that must meet.
  lids() {
    if (this.lidParts) return this.lidParts;
    const { human } = this, { base } = human, body = human.assets.body.info.bodyVertices, S = human.assets.body.get('jointStart'), J = human.assets.body.get('jointVerts');
    return (this.lidParts = ['left', 'right'].map((side) => {
      const bone = human.assets.body.info.bones.findIndex((b) => b.name === `eye.${side === 'left' ? 'L' : 'R'}`), ring = [...J.slice(S[bone], S[bone + 1])];
      const centre = (P) => [0, 1, 2].map((k) => ring.reduce((s, i) => s + P[i * 3 + k], 0) / ring.length);
      const c = centre(base), d = new Float32Array(base.length), sign = Math.sign(c[0]), upper = [], lower = [], moved = [];
      human.add(d, `units/caucasian/eye-${side}-closure`, 1);
      for (let i = 0; i < base.length / 3; i++) {
        const j = i * 3, x = (base[j] - c[0]) * sign, y = base[j + 1] - c[1], z = base[j + 2] - c[2], r = Math.hypot(x, y, z);
        if (Math.hypot(d[j], d[j + 1], d[j + 2]) > 5e-4) {
          const to = Math.hypot(x, y + d[j + 1], z + d[j + 2]);
          moved.push({ i, x, dy: d[j + 1], grow: to / r });
          if (i < body && d[j + 1] < -0.012 && r > 0.15) upper.push({ i, x, y, dy: d[j + 1] });
        } else if (i < body && r < 0.2 && r > 0.158 && y < 0 && z > 0.03) lower.push({ i, x, y });
      }
      return { sign, centre, moved, upper, lower };
    }));
  }

  // Closes one eye of this face: the upper lid goes down until it meets the lower one, sliding on the eyeball.
  closeLid(points, eye, amount, out) {
    const c = eye.centre(points), COLS = 15, x0 = -0.14, x1 = 0.16, need = new Float32Array(COLS);
    const low = (list, x, f) => { let m = Infinity; for (const p of list) if (Math.abs(p.x - x) < 0.026) m = Math.min(m, f(p)); return m; };
    for (let k = 0; k < COLS; k++) {
      const x = x0 + (x1 - x0) * k / (COLS - 1), Y = (p) => points[p.i * 3 + 1] - c[1];
      const top = low(eye.upper, x, Y), rim = -low(eye.lower, x, (p) => -Y(p)), top1 = low(eye.upper, x, (p) => p.y + p.dy), top0 = low(eye.upper, x, (p) => p.y), rim0 = -low(eye.lower, x, (p) => -p.y);
      const k1 = (top - rim + Math.max(rim0 - top1, 0.008)) / (top0 - top1);
      need[k] = Number.isFinite(k1) ? clamp(k1, 0, 1.9) : -1;
    }
    for (let k = 0; k < COLS; k++) if (need[k] < 0) need[k] = need.find((v, j) => v >= 0 && Math.abs(j - k) < 4) ?? 1;
    const even = need.map((v, k) => (need[Math.max(0, k - 1)] + 2 * v + need[Math.min(COLS - 1, k + 1)]) / 4);
    for (const { i, x, dy, grow } of eye.moved) {
      const u = clamp((x - x0) / (x1 - x0)) * (COLS - 1), a = Math.min(COLS - 2, Math.floor(u)), j = i * 3;
      const px = points[j] - c[0], py = points[j + 1] - c[1], pz = points[j + 2] - c[2], r = Math.hypot(px, py, pz) * mix(1, grow, amount);
      const y = py + dy * mix(even[a], even[a + 1], u - a) * amount, z = Math.sqrt(Math.max(r * r - px * px - y * y, 0));
      out[j + 1] += y - py; out[j + 2] += pz > 0 ? z - pz : 0;
    }
    return out;
  }

  // Works out the shapes for this face and the chosen expression.
  bake(before = null) {
    const { human } = this, P = human.points, n = P.length, plus = (a, b) => { const o = Float32Array.from(a); for (let i = 0; i < n; i++) o[i] += b[i]; return o; };
    const [left, right] = this.lids(), spec = EXPRESSIONS[this.name], after = this.offsets(this.name, this.strength);
    if (spec.shut) this.closeLid(plus(P, after), spec.shut === 'left' ? left : right, Math.min(1, this.strength * 1.25), after);
    const now = plus(P, after), half = new Float32Array(n), shut = new Float32Array(n);
    for (const [eye, side] of [[left, 'left'], [right, 'right']]) if (spec.shut !== side) { this.closeLid(now, eye, 0.5, half); this.closeLid(now, eye, 1, shut); }
    this.stir ??= (() => { const s = new Float32Array(n); human.add(s, 'units/caucasian/mouth-corner-puller', 1); return [s, this.browLift()]; })();
    this.after = after; this.before = before ?? after; this.baked = this.strength;
    this.shapes = [half, shut, ...this.stir, this.before, after];
    this.bakeSkin(now);
    this.lashes = null;
    this.stale = false;
  }

  bakeSkin(now) {
    const { human } = this, { skinVertex: S, skin } = human, P = human.points, geo = skin.geometry;
    if (!this.near) { // the skin of the head, all that ever moves here
      const f = human.refine(human.base, new Float32Array(human.fine.length)), tri = [];
      for (let t = 0; t < human.skinTri.length; t += 3) if (f[S[human.skinTri[t]] * 3 + 1] > 5.6) for (let k = 0; k < 3; k++) tri.push(S[human.skinTri[t + k]] * 3);
      this.near = { tri: Uint32Array.from(tri), list: Uint32Array.from(S.keys()).filter((i) => f[S[i] * 3 + 1] > 5.6) };
      this.work = [0, 1, 2, 3].map(() => new Float32Array(human.fine.length));
    }
    if (!geo.morphAttributes.position?.length) attach(skin, LIDS, true);
    const { near } = this, [F, N, G, M] = this.work, moved = new Float32Array(P.length);
    const normals = (points, f, n) => human.normalsOf(human.refine(points, f), near.tri, n);
    let from = null;
    this.shapes.forEach((shape, k) => {
      // lids start from the expression, everything else from the resting face
      const lid = k < 2, start = lid ? now : P;
      if (from !== start) { normals(start, F, N); from = start; }
      for (let i = 0; i < moved.length; i++) moved[i] = start[i] + shape[i];
      normals(moved, G, M);
      const A = geo.morphAttributes.position[k].array, B = geo.morphAttributes.normal[k].array;
      for (const i of near.list) { const v = S[i] * 3, j = i * 3; for (let c = 0; c < 3; c++) { A[j + c] = (G[v + c] - F[v + c]) * DM; B[j + c] = M[v + c] - N[v + c]; } }
    });
    geo.dispose(); // sends the new shapes to the graphics card
  }

  // Lashes turn with the lid they grow on.
  bakeLashes(item) {
    const { human } = this, { mesh, id } = item, vertex = human.assets.items.get(`${id}.vertex`), geo = mesh.geometry, P = human.points, eyes = this.lids().map((e) => e.centre(P));
    if (!geo.morphAttributes.position?.length) attach(mesh, LIDS, false);
    const place = human.project(id, P, true), root = human.project(id, P, false), now = Float32Array.from(P);
    for (let i = 0; i < now.length; i++) now[i] += this.after[i];
    this.shapes.forEach((shape, k) => {
      const start = k < 2 ? human.project(id, now, false) : root, d = human.project(id, shape, false), A = geo.morphAttributes.position[k].array;
      for (let i = 0; i < d.length; i += 3) {
        const c = place[i] > 0 ? eyes[0] : eyes[1], y = start[i + 1] - c[1], z = start[i + 2] - c[2];
        const turn = Math.atan2(y + d[i + 1], z + d[i + 2]) - Math.atan2(y, z), oy = place[i + 1] - root[i + 1], oz = place[i + 2] - root[i + 2];
        d[i + 1] += oy * Math.cos(turn) + oz * Math.sin(turn) - oy; d[i + 2] += oz * Math.cos(turn) - oy * Math.sin(turn) - oz;
      }
      for (let i = 0; i < vertex.length; i++) for (let c = 0; c < 3; c++) A[i * 3 + c] = d[vertex[i] * 3 + c] * DM;
    });
    geo.dispose();
    this.lashes = mesh;
  }

  // Things that follow the skin in a straight line keep every expression at once and are never worked out again.
  ride(item) {
    const { human } = this, vertex = human.assets.items.get(`${item.id}.vertex`);
    this.rideShapes ??= [...this.stir, ...NAMES.map((n) => this.offsets(n, 1))];
    attach(item.mesh, RIDE, false);
    const list = item.mesh.geometry.morphAttributes.position;
    this.rideShapes.forEach((shape, k) => { const d = human.project(item.id, shape, false), A = list[k].array; for (let i = 0; i < vertex.length; i++) for (let c = 0; c < 3; c++) A[i * 3 + c] = d[vertex[i] * 3 + c] * DM; });
    // single hairs share the points of their locks
    for (const child of item.mesh.children) if (child.isMesh) { child.geometry.morphAttributes.position = list; child.geometry.morphTargetsRelative = true; child.updateMorphTargets(); }
  }

  // Makes sure that everything on the head can move before it is drawn.
  prepare() {
    const { worn } = this.human;
    if (this.stale) this.bake();
    const lashes = worn.get('lashes');
    if (lashes && this.lashes !== lashes.mesh) this.bakeLashes(lashes);
    for (const slot of ['brows', 'beard', 'teeth', 'tongue', 'tears', 'corner']) { const item = worn.get(slot); if (item?.mesh.geometry.attributes.position.count && !item.mesh.geometry.morphAttributes.position) this.ride(item); }
  }

  // ---------------------------------------------------------------- expressions

  show(name, strength = 1, now = false) {
    if (!EXPRESSIONS[name]) name = 'neutral';
    const f = this.eased(), a = this.before, b = this.after;
    const from = a && b && !now ? a.map((v, i) => mix(v, b[i], f)) : null;
    this.weightsWas = this.weights.slice();
    this.name = name; this.strength = strength;
    this.fade = from && !calm.matches ? 0 : 1;
    if (this.human.joints) this.bake(from); else this.stale = true;
    this.blinkAt = Math.max(this.blinkAt, this.clock + 0.8);
    this.write();
  }

  // While the slider moves, the same shape is only shown weaker or stronger. show() then fits the lids again.
  drag(strength) { this.strength = strength; this.fade = 1; this.blinkAt = Math.max(this.blinkAt, this.clock + 0.5); this.write(); }

  eased() { return smooth(this.fade, 0, 1); }

  // ---------------------------------------------------------------- every frame

  // The shape of the body or face changed.
  changed() { this.stale = true; this.since = this.clock; }

  step(dt, camera = null) {
    if (!this.human.joints) return;
    this.clock += dt; this.camera = camera;
    // while a slider of the body moves, the old offsets are good enough
    if (this.stale && this.shapes && this.clock - (this.since ?? 0) < 0.25) this.stale = false, this.later = true;
    else if (this.later && this.clock - this.since >= 0.25) { this.later = false; this.stale = true; }
    if (this.fade < 1) this.fade = Math.min(1, this.fade + dt / EASE);
    this.look(dt);
    this.stirs();
    this.write();
  }

  stirs() {
    const t = this.clock, e = this.extra;
    if (calm.matches) { e.blink = e.smile = e.brow = 0; return; }
    e.smile = 0.018 * (Math.sin(t * 0.71 + 2) + Math.sin(t * 1.13)); e.brow = 0.1 * Math.sin(t * 0.53);
    let u = (t - this.blinkAt) / SHUT;
    if (u >= 1) { this.blinkAt = t + (Math.random() < 0.16 && !this.double ? 0.12 : 3 + 2 * Math.random()); this.double = this.blinkAt - t < 1; u = -1; }
    // down fast, up a little slower
    e.blink = u <= 0 ? 0 : u < 0.4 ? smooth(u, 0, 0.36) : 1 - smooth(u, 0.5, 1);
  }

  // Where the eyes go. The eyes jump there first, then the head turns part of the way and the eyes give back that part.
  look(dt, still = false) {
    const { human, camera } = this, head = human.bone.head, t = this.clock, quiet = still || calm.matches, R = Math.random;
    if (head.quaternion.equals(this.headSet)) head.quaternion.copy(this.headWas);
    this.headWas.copy(head.quaternion);
    let yaw = 0, pitch = 0, near = 0;
    if (this.gaze === 'me' && camera) {
      const eye = (this.spot ??= new THREE.Vector3()).copy(human.joints[this.eyeIndex ??= human.bones.findIndex((b) => b.name === 'eye.L')]).sub(human.joints[this.headIndex ??= human.bones.indexOf(head)]);
      eye.x = 0;
      const to = (this.to ??= new THREE.Vector3()).setFromMatrixPosition(camera.matrixWorld);
      head.updateWorldMatrix(true, false); head.worldToLocal(to).sub(eye);
      yaw = Math.atan2(to.x, to.z) / RAD; pitch = Math.atan2(to.y, Math.hypot(to.x, to.z)) / RAD;
      const seen = 1 - smooth(Math.abs(yaw), 62, 85); // nobody looks over the shoulder for long
      yaw *= seen; pitch *= seen; near = seen * Math.atan(Math.abs(human.joints[this.eyeIndex].x) / Math.max(to.length(), 0.25)) / RAD;
    }
    if (quiet) { this.glance = [0, 0, 0]; this.jitter = [0, 0]; } else {
      if (t > this.fixAt) { this.fixAt = t + 0.35 + 1.5 * R(); const k = this.gaze === 'me' ? 0.45 : 0.9; this.jitter = [(R() - 0.5) * 2 * k, (R() - 0.5) * k]; }
      if (this.gaze === 'around') { if (t > this.glanceAt) { this.glanceAt = t + 0.9 + 1.9 * R(); this.glance = R() < 0.3 ? [0, 0, 0] : [(R() < 0.5 ? -1 : 1) * (8 + 22 * R()), -11 + 18 * R(), 0.45]; if (R() < 0.35) this.blinkAt = Math.min(this.blinkAt, t); } }
      else if (this.glance[2] && t > this.glanceEnd) { this.glance = [0, 0, 0]; }
      else if (t > this.glanceAt) { this.glanceAt = t + 6 + 6 * R(); this.glanceEnd = t + 0.5 + 0.9 * R(); this.glance = [(R() < 0.5 ? -1 : 1) * (7 + 8 * R()), -6 + 8 * R(), 0.2]; }
    }
    const [gx, gy, share] = this.glance, all = [yaw + gx, pitch + gy];
    const want = [yaw - clamp(yaw * 0.62, -20, 20) + gx * share, pitch - clamp(pitch * 0.6, -12, 10) + gy * share];
    want[0] = clamp(want[0], -26, 26); want[1] = clamp(want[1], -14, 14);
    const slow = still ? 1 : 1 - Math.exp(-dt / 0.28), fast = still ? 1 : 1 - Math.exp(-dt / 0.028);
    for (const k of [0, 1]) this.head[k] = mix(this.head[k], want[k], slow);
    const e = [clamp(all[0] - this.head[0], -25, 25) + this.jitter[0], clamp(all[1] - this.head[1], -20, 16) + this.jitter[1]];
    for (const k of [0, 1]) this.eyes[k] = mix(this.eyes[k], e[k], fast);
    const E = (this.euler ??= new THREE.Euler(0, 0, 0, 'YXZ')), q = (this.turn ??= new THREE.Quaternion());
    head.quaternion.multiply(q.setFromEuler(E.set(-this.head[1] * RAD, this.head[0] * RAD, 0)));
    this.headSet.copy(head.quaternion);
    for (const [s, k] of [['L', 1], ['R', -1]]) human.bone[`eye.${s}`].quaternion.setFromEuler(E.set(-this.eyes[1] * RAD, clamp(this.eyes[0] - k * near, -26, 26) * RAD, 0));
  }

  // Hands the amounts to everything on the head.
  write() {
    this.prepare();
    const { extra } = this, f = this.eased(), k = this.strength / (this.baked || 1), neutral = this.name === 'neutral';
    // the upper lid goes along when the eyes look down or up
    const lid = clamp(-this.eyes[1] * 0.017, -0.12, 0.34), a = lid + (1 - lid) * extra.blink;
    const lids = [a <= 0.5 ? 2 * a : 2 * (1 - a), a <= 0.5 ? 0 : 2 * a - 1, extra.smile, extra.brow, 1 - f, neutral ? 0 : f * k];
    for (let i = 0; i < NAMES.length; i++) this.weights[i] = mix(this.weightsWas[i], NAMES[i] === this.name ? this.strength : 0, f);
    const set = (mesh, list, from = 0) => { const m = mesh?.morphTargetInfluences; if (m) for (let i = from; i < m.length; i++) m[i] = list[i]; };
    set(this.human.skin, lids);
    const ride = this.rideList ??= []; ride[0] = extra.smile; ride[1] = extra.brow; for (let i = 0; i < NAMES.length; i++) ride[i + 2] = this.weights[i];
    const open = clamp(NAMES.reduce((sum, n, i) => sum + (EXPRESSIONS[n].open ? this.weights[i] * 2.5 : 0), 0));
    for (const [slot, item] of this.human.worn) {
      if (item.mesh.material.userData?.open) item.mesh.material.userData.open.value = open;
      if (slot === 'tongue' || slot === 'teeth') item.mesh.visible = open > 0; // nothing glints through closed lips
      if (slot === 'lashes') set(item.mesh, lids);
      else if (slot === 'brows' || slot === 'beard' || slot === 'teeth' || slot === 'tongue' || slot === 'tears' || slot === 'corner') { set(item.mesh, ride); for (const c of item.mesh.children) set(c, ride); }
    }
  }

  // For a picture or a file: the expression in full, eyes open and at rest.
  hold(camera = this.camera) {
    if (this.later) { this.later = false; this.stale = true; }
    this.camera = camera; this.fade = 1;
    this.extra = { blink: 0, smile: 0, brow: 0 };
    this.blinkAt = this.clock + 1;
    this.look(0, true);
    this.write();
    this.human.group.updateMatrixWorld(true);
  }

  // For a file: a mesh of the copy gets the expression in its own points, and keeps blink, smile and brow as shapes to use elsewhere.
  bakeInto(mesh) {
    const g = mesh.geometry, M = g.morphAttributes.position, W = mesh.morphTargetInfluences;
    if (!M?.length || !W) return;
    for (const kind of ['position', 'normal']) {
      const list = g.morphAttributes[kind]; if (!list) continue;
      const a = g.attributes[kind].clone(), A = a.array;
      list.forEach((m, k) => { const w = W[k], D = m.array; if (w) for (let i = 0; i < A.length; i++) A[i] += D[i] * w; });
      if (kind === 'normal') for (let i = 0; i < A.length; i += 3) { const l = Math.hypot(A[i], A[i + 1], A[i + 2]) || 1; A[i] /= l; A[i + 1] /= l; A[i + 2] /= l; }
      g.attributes[kind] = a;
    }
    const keep = M.filter((m) => ['blink', 'smile', 'brow'].includes(m.name));
    g.morphAttributes = { position: keep };
    mesh.updateMorphTargets();
  }
}

// Gives a mesh empty shapes with these names.
function attach(mesh, names, normals) {
  const g = mesh.geometry, n = g.attributes.position.count, make = () => names.map((name) => Object.assign(new THREE.BufferAttribute(new Float32Array(n * 3), 3), { name }));
  g.morphAttributes.position = make();
  if (normals) g.morphAttributes.normal = make();
  g.morphTargetsRelative = true;
  mesh.updateMorphTargets();
}
