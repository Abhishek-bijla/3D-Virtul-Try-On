import * as THREE from 'three';
import { FaceLife } from './expression.js';
import { shapeFace } from './features.js';
import { loadRealHead } from './gnm.js';
import { tiptoe } from './stance.js';
import { firmJaw } from './jaw.js';
import { loadBytes, loadJson } from './net.js';
import { loadRealBody } from './gnmbody.js';

const TYPES = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array };
const ASSETS = new URL('assets/', import.meta.url);
const ITEM_PACKS = ['items', 'clothes', 'hair'];
const DM = 0.1; // the source meshes are in decimetres

async function pack(stem) {
  const [info, bytes] = await Promise.all([
    loadJson(new URL(`${stem}.json`, ASSETS)),
    loadBytes(new URL(`${stem}.bin`, ASSETS)),
  ]);
  const wide = new Map();
  const get = (name) => {
    const a = info.arrays[name];
    if (!a) return a;
    if (a[0] !== 'q16') return new TYPES[a[0]](bytes, a[1], a[2]);
    // decimals that are stored with 16 bits (tools/pack_small.py), made full size when a piece is first worn
    if (!wide.has(name)) wide.set(name, Float32Array.from(new Uint16Array(bytes, a[1], a[2]), (q) => a[3] + q * a[4]));
    return wide.get(name);
  };
  return { info, get };
}

export async function loadHumanAssets() {
  const [real, figure, body, skins, units, ...own] = await Promise.all([loadRealHead(), loadRealBody(), pack('body'), loadJson(new URL('skins.json', ASSETS)), pack('face_units'), ...ITEM_PACKS.map(pack)]);
  const packs = [units, ...own];
  // Several item packs act as one; a later pack replaces an item of the same id.
  const home = new Map();
  for (const p of packs) for (const item of p.info.items) home.set(item.id, { p, item });
  const items = {
    info: { items: [...home.values()].map((h) => h.item) },
    get: (name) => home.get(name.slice(0, name.lastIndexOf('.')))?.p.get(name),
  };
  return { body, items, skins, units, real, figure };
}

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const V3 = THREE.Vector3;

export const DEFAULT_SHAPE = {
  gender: 0.5, age: 28, height: 0, weight: 0, muscle: 0, african: 1 / 3, asian: 1 / 3, caucasian: 1 / 3,
  shoulders: 0, chest: 0, bust: 0, waist: 0, belly: 0, hips: 0, seat: 0, arms: 0, thighs: 0, calves: 0, legs: 0, neck: 0, armLength: 0, build: 0,
};

// How a heavy body spreads, for the far end of the weight slider.
const FAT = [['measure-waist-circ-incr', 1.5], ['stomach-tone-decr', 1.1], ['hip-scale-horiz-incr', 0.35], ['torso-scale-depth-incr', 0.8], ['buttocks-volume-incr', 0.45], ['measure-thigh-circ-incr', 0.35], ['measure-calf-circ-incr', 0.4], ['measure-upperarm-circ-incr', 0.4], ['neck-scale-horiz-incr', 0.8], ['head-fat-incr', 0.45]];

const ON_HEAD = new Set(['eyes', 'teeth', 'tongue', 'lashes', 'tears', 'corner', 'brows', 'beard', 'hair', 'hat', 'glasses']);

// A person made of a body, a face shape, and things that fit whatever shape the body takes.
export class Human {
  constructor(assets) {
    this.assets = assets;
    const { body } = assets;
    const g = body.get;
    this.base = g('base');
    this.points = new Float32Array(this.base.length);
    this.shape = { ...DEFAULT_SHAPE };
    this.face = null; // offsets that turn the plain head into the person in the photo
    this.someone = null; // which invented face a person without photos has; null is the average one
    this.features = null; // what was changed by hand on top of it, see features.js
    this.targets = new Map(body.info.targets.map(([name, group, start, count]) => [name, { group, start, count }]));
    this.targetIndex = g('targetIndex');
    this.targetVector = g('targetVector');

    this.group = new THREE.Group();
    this.bones = body.info.bones.map((b) => Object.assign(new THREE.Bone(), { name: b.name }));
    body.info.bones.forEach((b, i) => (b.parent < 0 ? this.group : this.bones[b.parent]).add(this.bones[i]));
    this.bone = Object.fromEntries(this.bones.map((b) => [b.name, b]));
    this.skeleton = new THREE.Skeleton(this.bones);
    this.worn = new Map();
    this.buildSkin();
    this.life = new FaceLife(this);
  }

  buildSkin() {
    const g = this.assets.body.get;
    this.start = g('stencilStart');
    this.stencilIndex = g('stencilIndex');
    this.stencilWeight = g('stencilWeight');
    this.fine = new Float32Array((this.start.length - 1) * 3);
    this.skinVertex = g('skinVertex');
    this.triQuad = g('triQuad');
    this.skinTri = g('skinTri');
    const n = this.skinVertex.length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(g('skinUv').slice(), 2));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(spread(g('skinIndex'), this.skinVertex, 4), 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(spread(g('skinWeight'), this.skinVertex, 4), 4, true));
    geo.setIndex(new THREE.BufferAttribute(this.skinTri.slice(), 1));
    geo.setAttribute('soft', new THREE.BufferAttribute(spread(softness(this.refine(this.base, new Float32Array(this.fine.length))), this.skinVertex, 2), 2));
    this.skin = this.makeMesh(geo, new THREE.MeshPhysicalMaterial({ color: 0xc99a80, roughness: 0.5 }), 'Skin');
  }

  makeMesh(geo, material, name) {
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(this.skeleton, new THREE.Matrix4());
    this.group.add(mesh);
    return mesh;
  }

  add(points, name, amount) {
    if (Math.abs(amount) < 1e-4) return;
    const t = this.targets.get(name);
    if (!t) throw new Error(`Unknown shape ${name}`);
    const { targetIndex: I, targetVector: V } = this;
    const k = amount * 0.001;
    for (let i = t.start, end = t.start + t.count; i < end; i++) {
      const p = I[i] * 3;
      points[p] += V[i * 3] * k;
      points[p + 1] += V[i * 3 + 1] * k;
      points[p + 2] += V[i * 3 + 2] * k;
    }
  }

  // Mixes the body from the sliders.
  shapePoints(shape = this.shape) {
    const s = shape;
    const p = Float32Array.from(this.base);
    const genders = { female: 1 - s.gender, male: s.gender };
    const oldness = clamp((s.age - 25) / 65);
    const ages = { young: 1 - oldness, old: oldness };
    const split = (v, lo, hi) => ({ [lo]: clamp(-v), average: 1 - Math.abs(clamp(v, -1, 1)), [hi]: clamp(v) });
    const muscle = split(s.muscle, 'min', 'max');
    // The middle of the slider is a common build. Past it, fat gathers at the belly, waist and limbs.
    const heavy = clamp(s.weight) ** 1.5;
    const weight = split(s.weight + 0.55 * genders.female * (1 - Math.abs(s.weight)), 'min', 'max');
    weight.max *= 1 + 1.5 * heavy;
    weight.min *= 1 + 0.9 * genders.male * clamp(-s.weight);
    const races = s.african + s.asian + s.caucasian || 1;
    for (const [g, gw] of Object.entries(genders)) for (const [a, aw] of Object.entries(ages)) {
      const w = gw * aw;
      if (!w) continue;
      for (const r of ['african', 'asian', 'caucasian']) this.add(p, `${r}-${g}-${a}`, w * s[r] / races);
      for (const [m, mw] of Object.entries(muscle)) for (const [f, fw] of Object.entries(weight)) this.add(p, `universal-${g}-${a}-${m}muscle-${f}weight`, w * mw * fw);
      this.add(p, `height/${g}-${a}-averagemuscle-averageweight-${s.height < 0 ? 'min' : 'max'}height`, w * Math.abs(s.height));
      this.add(p, `proportions/${g}-${a}-averagemuscle-averageweight-idealproportions`, w * 0.6);
    }
    const slide = (name, v, down = 'decr', up = 'incr') => this.add(p, `${name}-${v < 0 ? down : up}`, Math.abs(v));
    if (genders.female) this.add(p, `female-young-averagemuscle-averageweight-${s.bust < 0 ? 'min' : 'max'}cup-averagefirmness`, Math.abs(s.bust) * genders.female * 0.8);
    if (heavy) for (const [name, k] of FAT) this.add(p, name, heavy * k);
    slide('measure-shoulder-dist', s.shoulders);
    slide('torso-scale-depth', s.chest * 0.6);
    slide('torso-muscle-pectoral', s.chest * genders.male * 0.7);
    slide('measure-waist-circ', s.waist);
    slide('stomach-tone', -s.belly);
    slide('hip-scale-horiz', s.hips * 0.8);
    slide('buttocks-volume', s.seat);
    slide('measure-thigh-circ', s.thighs);
    slide('measure-calf-circ', s.calves);
    slide('measure-upperarm-circ', s.arms);
    slide('upperlegs-height', s.legs * 0.6);
    slide('lowerlegs-height', s.legs * 0.6);
    slide('neck-scale-horiz', s.neck * 0.7);
    this.assets.figure?.apply(p, s);
    if (s.armLength) this.stretchArms(p, s.armLength * 0.16); // older saved twins do not have it
    return p;
  }

  // Makes both arms longer or shorter along their bones. The hands move with them and keep their size.
  stretchArms(p, k) {
    const g = this.assets.body.get, info = this.assets.body.info, S = g('jointStart'), J = g('jointVerts');
    this.armShare ??= armShares(this.base, g('skinIndex'), g('skinWeight'), info);
    const joint = (name) => {
      const b = info.bones.findIndex((x) => x.name === name), c = new V3();
      for (let i = S[b]; i < S[b + 1]; i++) c.add(new V3().fromArray(p, J[i] * 3));
      return c.divideScalar(S[b + 1] - S[b]);
    };
    for (const side of ['L', 'R']) {
      const a = joint(`upperarm01.${side}`), b = joint(`lowerarm01.${side}`), c = joint(`wrist.${side}`), sign = side === 'L' ? 1 : -1;
      const u = b.clone().sub(a), w = c.sub(b), l = u.length(), m = w.length();
      u.divideScalar(l); w.divideScalar(m);
      for (let v = 0; v < this.armShare.length; v++) {
        const share = this.armShare[v] * sign;
        if (share <= 0) continue;
        const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
        const s = share * k * clamp((x - a.x) * u.x + (y - a.y) * u.y + (z - a.z) * u.z, 0, l), t = share * k * clamp((x - b.x) * w.x + (y - b.y) * w.y + (z - b.z) * w.z, 0, m);
        p[v * 3] += u.x * s + w.x * t; p[v * 3 + 1] += u.y * s + w.y * t; p[v * 3 + 2] += u.z * s + w.z * t;
      }
    }
  }

  refine(points, out) {
    const { start, stencilIndex: I, stencilWeight: W } = this;
    for (let v = 0; v < start.length - 1; v++) {
      let x = 0, y = 0, z = 0;
      for (let k = start[v]; k < start[v + 1]; k++) {
        const i = I[k] * 3, w = W[k];
        x += points[i] * w; y += points[i + 1] * w; z += points[i + 2] * w;
      }
      out[v * 3] = x; out[v * 3 + 1] = y; out[v * 3 + 2] = z;
    }
    return out;
  }

  // Without photos the head is that of an average real woman or man, or one of the invented faces. Weight, age and muscle come on top.
  invented({ gender, height } = this.shape) {
    const key = `${gender}|${height}`;
    if (this.madeOf !== this.someone || !this.made) { this.madeOf = this.someone; this.made = this.assets.real.pair(this.someone, this.base.length); this.madeKey = null; }
    if (this.madeKey === key) return this.madeFace;
    const plain = this.shapePoints({ ...DEFAULT_SHAPE, gender, height }), { base, size } = this.assets.real.seat(this, plain, { gender }), [f, m] = this.made, out = (this.madeFace ??= new Float32Array(plain.length));
    for (let i = 0; i < out.length; i++) out[i] = base[i] - plain[i] + size * (f[i] + (m[i] - f[i]) * gender);
    this.madeKey = key;
    return out;
  }

  // The points of the body with its head.
  whole(shape = this.shape) {
    const p = this.shapePoints(shape), face = this.face ?? this.invented(shape);
    const body = p.slice();
    for (let i = 0; i < p.length; i++) p[i] += face[i];
    firmJaw(this, p, body, this.features?.jaw_sharp ?? 0);
    return p;
  }

  // Recomputes every surface after a change to the sliders or the face. With head, only what sits on the head follows.
  update({ head = false } = {}) {
    // The skin is only worked out again when the body or face really changed.
    const heel = this.stance?.heel ?? 0, key = JSON.stringify([this.shape, this.features, this.face ? 0 : this.someone, heel, this.tuckId]);
    if (key !== this.shapeKey || this.face !== this.faceKey || this.stale) {
      const p = this.points = this.whole();
      if (this.features) shapeFace(this, p, this.features);
      this.flat = heel ? p.slice() : p; // clothes hang from the leg, however the foot stands
      tiptoe(this.assets.body, p, heel);
      this.refine(this.tuck ? this.tucked(p) : p, this.fine);
      this.fineTri ??= Uint32Array.from(this.skinTri, (i) => this.skinVertex[i] * 3);
      this.fineNormal ??= new Float32Array(this.fine.length);
      this.fillGeometry(this.skin.geometry, this.fine, normalsOf(this.fine, this.fineTri, this.fineNormal), this.skinVertex);
      this.shapeKey = key; this.faceKey = this.face; this.stale = false;
      this.life.changed();
    }
    for (const item of this.worn.values()) if (!head || ON_HEAD.has(item.slot)) this.fit(item);
    this.placeBones();
    this.pose?.();
  }

  // Inside closed shoes the skin gives way a little, so that it never shows through the leather.
  tucked(p) {
    const Q = this.assets.body.get('quads'), n = this.tuck.length;
    this.baseTri ??= (() => { const t = []; for (let q = 0; q < Q.length; q += 4) if (Q[q] < n && Q[q + 1] < n && Q[q + 2] < n && Q[q + 3] < n) t.push(Q[q] * 3, Q[q + 1] * 3, Q[q + 2] * 3, Q[q] * 3, Q[q + 2] * 3, Q[q + 3] * 3); return Uint32Array.from(t); })();
    const out = p.slice(), N = normalsOf(p, this.baseTri, new Float32Array(p.length));
    for (let v = 0; v < n; v++) { const d = this.tuck[v]; if (d) for (let k = v * 3; k < v * 3 + 3; k++) out[k] -= N[k] * d; }
    return out;
  }

  fillGeometry(geo, points, normals, vertex) {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array;
    for (let i = 0, j = 0; i < vertex.length; i++, j += 3) {
      const v = vertex[i] * 3;
      P[j] = points[v] * DM; P[j + 1] = points[v + 1] * DM; P[j + 2] = points[v + 2] * DM;
      N[j] = normals[v]; N[j + 1] = normals[v + 1]; N[j + 2] = normals[v + 2];
    }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    // One generous sphere is enough: people are never culled, and measuring it every time is slow.
    geo.boundingSphere ??= new THREE.Sphere(new V3(), 2.5);
  }

  placeBones() {
    const g = this.assets.body.get;
    const S = g('jointStart'), J = g('jointVerts');
    const info = this.assets.body.info.bones;
    this.joints = info.map((_, b) => {
      const c = new V3();
      for (let k = S[b]; k < S[b + 1]; k++) c.add(new V3().fromArray(this.points, J[k] * 3));
      return c.multiplyScalar(DM / (S[b + 1] - S[b]));
    });
    this.bones.forEach((bone, i) => {
      bone.position.copy(this.joints[i]);
      if (info[i].parent >= 0) bone.position.sub(this.joints[info[i].parent]);
      bone.quaternion.identity();
      this.skeleton.boneInverses[i].makeTranslation(-this.joints[i].x, -this.joints[i].y, -this.joints[i].z);
    });
    let low = Infinity, high = -Infinity;
    for (let i = 1; i < this.fine.length; i += 3) { low = Math.min(low, this.fine[i]); high = Math.max(high, this.fine[i]); }
    if (this.tuck) for (let i = 1; i < this.tuck.length * 3; i += 3) low = Math.min(low, this.points[i]);
    this.height = (high - low) * DM;
    this.ground = (low - (this.stance?.lift ?? 0)) * DM;
  }

  // ---- clothes, hair and eyes: every point rides on three points of the body
  item(id) { return this.assets.items.info.items.find((i) => i.id === id); }

  project(id, points, withOffset) {
    const g = this.assets.items.get, own = withOffset && g(`${id}.place`);
    if (own) return own(points);
    const R = g(`${id}.ref`), B = g(`${id}.bary`), O = g(`${id}.offset`);
    const out = new Float32Array(O.length);
    for (let i = 0; i < O.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        out[i + c] = B[i] * points[R[i] * 3 + c] + B[i + 1] * points[R[i + 1] * 3 + c] + B[i + 2] * points[R[i + 2] * 3 + c] + (withOffset ? O[i + c] : 0);
      }
    }
    return out;
  }

  fit(item) {
    const points = this.project(item.id, item.slot === 'shoes' ? this.points : this.flat, true);
    item.adjust?.(points);
    if (this.item(item.id)?.groups) this.untangle(item.id, points);
    const g = this.assets.items.get;
    this.fillGeometry(item.mesh.geometry, points, smoothNormals(points, g(`${item.id}.tri`), g(`${item.id}.vertex`)), g(`${item.id}.vertex`));
  }

  // On a body far from the average, points of a garment can pass each other where the cloth spans the hollow between the
  // buttocks or the thighs, and a fold turns inside out. Such places are pulled smooth, as cloth under tension is.
  untangle(id, points) {
    const known = (this.woven ??= new Map()), get = this.assets.items.get;
    if (!known.has(id)) {
      const T = get(`${id}.tri`), V = get(`${id}.vertex`), tri = Uint32Array.from(T, (i) => V[i]), near = Array.from({ length: points.length / 3 }, () => new Set());
      for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { near[tri[t + k]].add(tri[t + (k + 1) % 3]); near[tri[t + k]].add(tri[t + (k + 2) % 3]); }
      const base = this.project(id, this.base, true), as = faceNormals(base, tri), mean = normalsOf(base, tri.map((i) => i * 3), new Float32Array(base.length)), plain = new Uint8Array(near.length).fill(1);
      // where a hem or a lapel turns over, both sides face different ways on purpose
      for (let t = 0; t < tri.length; t++) { const i = tri[t] * 3, f = t - t % 3; if (mean[i] * as[f] + mean[i + 1] * as[f + 1] + mean[i + 2] * as[f + 2] < 0.4) plain[tri[t]] = 0; }
      known.set(id, { tri, near: near.map((s) => [...s]), as, plain });
    }
    const hollow = (i) => Math.abs(points[i * 3]) < 0.9 && points[i * 3 + 1] < 1.4 && points[i * 3 + 1] > -2.4 && (points[i * 3 + 2] < 0 || points[i * 3 + 1] < -0.7);
    const { tri, near, as, plain } = known.get(id), now = new Float32Array(tri.length), pull = new Float32Array(near.length);
    let least = Infinity, best = null;
    for (let round = 0; round < 7; round++) {
      faceNormals(points, tri, now); pull.fill(0); let bad = 0;
      for (let t = 0; t < tri.length; t += 3) if (hollow(tri[t]) && plain[tri[t]] && plain[tri[t + 1]] && plain[tri[t + 2]] && now[t] * as[t] + now[t + 1] * as[t + 1] + now[t + 2] * as[t + 2] < 0.1) { bad++; for (let k = 0; k < 3; k++) pull[tri[t + k]] = 1; }
      if (bad < least) { least = bad; best = points.slice(); }
      if (!bad) return;
      if (round === 6) { points.set(best); return; } // the best of all rounds, as pulling one place can tangle the next
      const list = []; for (let i = 0; i < pull.length; i++) if (pull[i] === 1) for (const j of near[i]) if (!pull[j] && plain[j]) pull[j] = 0.6;
      for (let i = 0; i < pull.length; i++) if (pull[i] === 0.6) for (const j of near[i]) if (!pull[j] && plain[j]) pull[j] = 0.25;
      for (let i = 0; i < pull.length; i++) if (pull[i]) list.push(i);
      for (let step = 0; step < 4; step++) for (const i of list) for (let c = 0; c < 3; c++) { let s = 0; for (const j of near[i]) s += points[j * 3 + c]; points[i * 3 + c] += (s / near[i].length - points[i * 3 + c]) * 0.55 * pull[i]; }
    }
  }

  // Puts an item in a slot such as "hair" or "shoes". Pass null to empty the slot.
  wear(slot, id, material) {
    const old = this.worn.get(slot);
    if (slot === 'shoes') { this.stance = id ? this.item(id).stance ?? null : null; this.tuck = (id && this.assets.items.get(`${id}.tuck`)) || null; this.tuckId = this.tuck ? this.item(id).model ?? id : ''; }
    if (old) { this.group.remove(old.mesh); old.mesh.geometry.dispose(); this.worn.delete(slot); }
    if (id) {
      const g = this.assets.items.get;
      const vertex = g(`${id}.vertex`);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertex.length * 3), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(vertex.length * 3), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(g(`${id}.uv`).slice(), 2));
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(spread(g(`${id}.skinIndex`), vertex, 4), 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(spread(g(`${id}.skinWeight`), vertex, 4), 4, true));
      geo.setIndex(new THREE.BufferAttribute(g(`${id}.tri`).slice(), 1));
      const item = { id, slot, mesh: this.makeMesh(geo, material, `${slot}_${id}`) };
      this.worn.set(slot, item);
      if (this.joints) this.fit(item);
    }
    return this.worn.get(slot);
  }

  // Drops the skin that clothes cover, so it can never poke through.
  hideCovered() {
    const hidden = new Uint8Array(this.assets.body.info.bodyVertices);
    for (const { id } of this.worn.values()) {
      const bits = this.assets.items.get(`${id}.hide`);
      if (bits) for (let i = 0; i < hidden.length; i++) hidden[i] |= (bits[i >> 3] >> (i & 7)) & 1;
    }
    const Q = this.assets.body.get('quads');
    const keep = [];
    for (let t = 0; t < this.triQuad.length; t++) {
      const q = this.triQuad[t] * 4;
      if (hidden[Q[q]] && hidden[Q[q + 1]] && hidden[Q[q + 2]] && hidden[Q[q + 3]]) continue;
      keep.push(this.skinTri[t * 3], this.skinTri[t * 3 + 1], this.skinTri[t * 3 + 2]);
    }
    this.skin.geometry.setIndex(keep);
  }

  // Sets blink, smile or brow by hand. Used by the test pages.
  morph(name, amount) { this.life.extra[name] = amount; if (this.joints) this.life.write(); }

  normalsOf(points, tri, out) { return normalsOf(points, tri, out); }
}

// For every point of the skin: how near it is to the line between the lips, and how much it gives.
function softness(P) {
  const n = P.length / 3, out = new Float32Array(n * 2), ramp = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const well = (x, y, z, r) => Math.exp(-((x * x + y * y + z * z) / (r * r)));
  for (let i = 0; i < n; i++) {
    const x = Math.abs(P[i * 3]), y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (y < 5.9 || y > 7.3 || z < 0.5) continue;
    out[i * 2 + 1] = Math.min(1, well(x - 0.42, y - 6.72, z - 1.1, 0.3) + 0.8 * well(x - 0.2, y - 6.25, z - 1.15, 0.28) + 0.35 * well(x, y - 6.6, z - 1.5, 0.2)) * Math.min(1, Math.max(0, (7.2 - y) / 0.25));
    // where the lips turn inwards to meet
    out[i * 2] = ramp(1.555 - 1.3 * x * x - z, 0, 0.022) * ramp(Math.abs(y - 6.61), 0.05, 0.025) * ramp(x, 0.25, 0.2);
  }
  return out;
}

// How much each point belongs to an arm: above zero for the left one, below for the right one.
// Points outside the skin, which carry joints and clothes, go with the nearest point of the skin.
function armShares(base, index, weight, info) {
  const n = info.bodyVertices, out = new Float32Array(base.length / 3), arm = info.bones.map((b) => /^(upperarm|lowerarm|wrist|finger)/.test(b.name));
  for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) if (arm[index[v * 4 + k]]) out[v] += weight[v * 4 + k] / 255;
  for (let v = n; v < out.length; v++) {
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const d = (base[i * 3] - base[v * 3]) ** 2 + (base[i * 3 + 1] - base[v * 3 + 1]) ** 2 + (base[i * 3 + 2] - base[v * 3 + 2]) ** 2;
      if (d < best) { best = d; out[v] = out[i]; }
    }
  }
  for (let v = 0; v < out.length; v++) if (base[v * 3] < 0) out[v] = -out[v];
  return out;
}

function spread(source, vertex, size) {
  const out = new source.constructor(vertex.length * size);
  for (let i = 0; i < vertex.length; i++) for (let k = 0; k < size; k++) out[i * size + k] = source[vertex[i] * size + k];
  return out;
}

// Normals shared across texture seams, so seams do not show.
export function smoothNormals(points, tri, vertex) {
  const t3 = new Uint32Array(tri.length);
  for (let i = 0; i < tri.length; i++) t3[i] = vertex[tri[i]] * 3;
  return normalsOf(points, t3, new Float32Array(points.length));
}

// The direction each triangle faces.
function faceNormals(P, tri, out = new Float32Array(tri.length)) {
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z) || 1;
    out[t] = x / l; out[t + 1] = y / l; out[t + 2] = z / l;
  }
  return out;
}

function normalsOf(P, tri, n) {
  n.fill(0);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    const px = P[a], py = P[a + 1], pz = P[a + 2];
    const ux = P[b] - px, uy = P[b + 1] - py, uz = P[b + 2] - pz, vx = P[c] - px, vy = P[c + 1] - py, vz = P[c + 2] - pz;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z;
    n[b] += x; n[b + 1] += y; n[b + 2] += z;
    n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = 1 / (Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1);
    n[i] *= l; n[i + 1] *= l; n[i + 2] *= l;
  }
  return n;
}
