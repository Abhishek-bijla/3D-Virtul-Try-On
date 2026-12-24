import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { JEWELS } from './jewels.js';

const METALS = {
  gold: { name: 'Gold', color: 0xe8b04a, roughness: 0.2 },
  silver: { name: 'Silver', color: 0xe6e8ea, roughness: 0.16 },
  rose: { name: 'Rose gold', color: 0xdf9a80, roughness: 0.2 },
  antique: { name: 'Antique gold', color: 0xb07a30, roughness: 0.36 }, oxidised: { name: 'Oxidised silver', color: 0x8b8d90, roughness: 0.38 }, black: { name: 'Black steel', color: 0x2c2d31, roughness: 0.28 },
};
const GEMS = {
  diamond: { name: 'Diamond', color: 0xf2f7ff }, ruby: { name: 'Ruby', color: 0xb00a24 },
  emerald: { name: 'Emerald', color: 0x07804a }, sapphire: { name: 'Sapphire', color: 0x1438b0 },
  amethyst: { name: 'Amethyst', color: 0x6a2ba6 }, topaz: { name: 'Topaz', color: 0xd98a1c }, turquoise: { name: 'Turquoise', color: 0x22a6a0 }, onyx: { name: 'Onyx', color: 0x0c0c10 },
};
// Clothes are drawn up to 14 millimetres nearer to the eye than they are (see patch in look.js), so what lies on them has to come nearer too.
const OVER = { neck: 0.0168, wrists: 0.006, watch: 0.006, ankles: 0.006 };
const nearer = (m, d) => {
  const g = Object.assign(m.clone(), { name: m.name });
  g.customProgramCacheKey = () => `nearer${d}`;
  g.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    { vec4 near4 = projectionMatrix * vec4( mvPosition.xy, mvPosition.z + ${d.toFixed(4)}, 1.0 ); gl_Position.z = near4.z / near4.w * gl_Position.w; }`); };
  return g;
};
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { PI, sin, cos, max, min, abs } = Math;

// Fits jewelry to a Human. It measures the resting body and hangs every piece on a bone.
export class Jewelry {
  static ITEMS = {
    studs: { name: 'Stud earrings', slot: 'ears' }, hoops: { name: 'Hoop earrings', slot: 'ears' }, drops: { name: 'Drop earrings', slot: 'ears' },
    chain: { name: 'Chain', slot: 'neck', only: 'line' }, pendant: { name: 'Pendant necklace', slot: 'neck' }, pearls: { name: 'Pearl necklace', slot: 'neck', only: 'collar' },
    bangles: { name: 'Bangles', slot: 'wrists', only: 'right' }, watch: { name: 'Watch', slot: 'watch', only: 'left' }, ring: { name: 'Ring', slot: 'ring', only: 'ring4' },
    jhumka: { name: 'Jhumka earrings', slot: 'ears' }, pearldrops: { name: 'Pearl earrings', slot: 'ears' }, bars: { name: 'Long bar earrings', slot: 'ears' },
    choker: { name: 'Stone choker', slot: 'neck', only: 'collar' }, bridal: { name: 'Bridal necklace', slot: 'neck', only: 'collar' }, layers: { name: 'Layered chains', slot: 'neck', only: 'line' }, rope: { name: 'Heavy chain', slot: 'neck', only: 'line' }, mala: { name: 'Bead mala', slot: 'neck' },
    kada: { name: 'Kada', slot: 'wrists', only: 'right' }, tennis: { name: 'Tennis bracelet', slot: 'wrists', only: 'right' }, beads: { name: 'Bead bracelet', slot: 'wrists', only: 'right' },
    band: { name: 'Plain band', slot: 'ring', only: 'ringR4' }, cocktail: { name: 'Large stone ring', slot: 'ring', only: 'ringR3' }, nath: { name: 'Nose ring (nath)', slot: 'nose', only: 'nose' },
    nosepin: { name: 'Nose pin', slot: 'nose', only: 'nose' }, tikka: { name: 'Maang tikka', slot: 'forehead', only: 'forehead' }, anklets: { name: 'Anklets', slot: 'ankles', only: 'ankles' },
    ...Object.fromEntries(Object.entries(JEWELS).map(([id, { name, slot, only }]) => [id, { name, slot, only }])),
  };
  static METALS = Object.fromEntries(Object.entries(METALS).map(([k, v]) => [k, v.name]));
  static GEMS = Object.fromEntries(Object.entries(GEMS).map(([k, v]) => [k, v.name]));

  constructor(human) {
    this.human = human;
    this.pieces = new Map(); // id -> meshes
    this.over = new Map(); // the same materials for pieces that lie on clothes
    const M = (name, o) => Object.assign(new THREE.MeshPhysicalMaterial(o), { name });
    this.materials = {
      metal: M('Metal', { metalness: 1, color: METALS.gold.color, roughness: METALS.gold.roughness }),
      gem: M('Gem', { color: GEMS.diamond.color, metalness: 0.75, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.5 }),
      pearl: M('Pearl', { color: 0xf3ebe0, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2, iridescence: 0.25, iridescenceIOR: 1.4 }),
      wood: M('Wood', { color: 0x5a2d17, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
      strap: M('Strap', { color: 0x2b1a12, roughness: 0.62 }),
      clear: M('Clear stones', { color: GEMS.diamond.color, metalness: 0.75, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.5 }),
      noir: M('Black beads', { color: 0x0b0b0d, roughness: 0.16, clearcoat: 0.8, clearcoatRoughness: 0.08 }),
      red: M('Red enamel', { color: 0x9c0f1c, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08 }),
      green: M('Green enamel', { color: 0x0c5b3a, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08 }),
      blue: M('Blue enamel', { color: 0x1236a8, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }),
      dial: M('Dial', { color: 0x101a2c, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 }),
    };
  }

  // The material for the place where this piece is worn.
  dress(material) {
    const d = OVER[Jewelry.ITEMS[this.id].slot], m = this.materials[material];
    if (!d) return m;
    const key = `${material} ${d}`;
    if (!this.over.has(key)) this.over.set(key, nearer(m, d));
    return this.over.get(key);
  }
  tint(material, set) { for (const m of [this.materials[material], ...[...this.over].filter(([k]) => k.split(' ')[0] === material).map(([, v]) => v)]) set(m); }

  get worn() { return [...this.pieces.keys()]; }

  // Returns true if the piece is on. Only one pair of earrings can be worn at a time.
  wear(id, on = true) {
    const item = Jewelry.ITEMS[id];
    if (!item) throw new Error(`Unknown jewelry ${id}`);
    this.remove(id);
    if (on) {
      if (item.only) for (const other of this.worn) if (Jewelry.ITEMS[other].only === item.only) this.remove(other); // these would lie on top of each other
      if (item.slot === 'ears') for (const other of this.worn) if (Jewelry.ITEMS[other].slot === 'ears') this.remove(other);
      this.build(id);
    }
    if (item.slot === 'watch' && this.pieces.has('bangles')) { this.remove('bangles'); this.build('bangles'); }
    return this.pieces.has(id);
  }
  metal(name) { const { color, roughness } = METALS[name]; this.tint('metal', (m) => { m.color.set(color); m.roughness = roughness; }); }
  gem(name) { this.tint('gem', (m) => m.color.set(GEMS[name].color)); }
  // Call after the shape, the clothes or the hair change.
  rebuild() { for (const id of this.worn) { this.remove(id); this.build(id); } }
  dispose() { for (const id of this.worn) this.remove(id); [...Object.values(this.materials), ...this.over.values()].forEach((m) => m.dispose()); }

  remove(id) {
    for (const m of this.pieces.get(id) ?? []) { m.removeFromParent(); m.geometry.dispose(); }
    this.pieces.delete(id);
  }
  build(id) {
    this.making = [];
    this.id = id;
    this.s = this.human.height / 1.72;
    try { if (JEWELS[id]) JEWELS[id].make(this, SHAPES); else this[id](); this.pieces.set(id, this.making); } catch (e) {
      console.warn(`Could not fit ${id}: ${e.message}`);
      this.making.forEach((m) => { m.removeFromParent(); m.geometry.dispose(); });
    }
  }
  // Hangs shapes, given in resting world position, on a bone.
  put(bone, sets) {
    const origin = this.joint(bone);
    for (const [material, parts] of Object.entries(sets)) {
      if (!parts.length) continue;
      const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
      parts.forEach((p) => p.dispose());
      g.translate(-origin.x, -origin.y, -origin.z);
      const mesh = new THREE.Mesh(g, this.dress(material));
      mesh.name = `Jewelry_${this.id}_${material}`;
      mesh.castShadow = true;
      this.human.bone[bone].add(mesh);
      this.making.push(mesh);
    }
  }
  // A necklace bends with the shoulders, so each link follows the skin nearest to it.
  putSkinned(sets) {
    const h = this.human, all = h.skin.geometry.attributes;
    const P = all.position.array, near = [];
    const neck = this.joint('neck01');
    for (let v = 0; v < P.length / 3; v++) if (abs(P[v * 3 + 1] - neck.y + 0.06) < 0.2 && abs(P[v * 3]) < 0.2) near.push(v);
    for (const [material, parts] of Object.entries(sets)) {
      const index = [], weight = [];
      const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
      for (const g of flat) {
        g.computeBoundingBox();
        const c = g.boundingBox.getCenter(V());
        // A blend over the skin around the link keeps neighbouring links together.
        const sum = new Float64Array(h.bones.length);
        for (const v of near) {
          const d = (P[v * 3] - c.x) ** 2 + (P[v * 3 + 1] - c.y) ** 2 + (P[v * 3 + 2] - c.z) ** 2;
          if (d > 0.003) continue;
          const w = Math.exp(-d / 0.00025);
          for (let k = 0; k < 4; k++) sum[all.skinIndex.array[v * 4 + k]] += w * all.skinWeight.array[v * 4 + k];
        }
        const top = [...sum.keys()].sort((a, b) => sum[b] - sum[a]).slice(0, 4);
        let total = top.reduce((t, b) => t + sum[b], 0);
        if (!total) { top[0] = h.bones.findIndex((b) => b.name === 'spine01'); sum[top[0]] = total = 1; } // far from bare skin, as over a hood
        const part = top.map((b) => sum[b] / total);
        for (let i = 0; i < g.attributes.position.count; i++) { index.push(...top); weight.push(...part); }
      }
      const g = mergeGeometries(flat);
      flat.concat(parts).forEach((p) => p.dispose());
      g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(index, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
      const mesh = new THREE.SkinnedMesh(g, this.dress(material));
      mesh.name = `Jewelry_${this.id}_${material}`;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.bind(h.skeleton, new THREE.Matrix4());
      h.group.add(mesh);
      this.making.push(mesh);
    }
  }
  joint(name) { return this.human.joints[this.human.bones.indexOf(this.human.bone[name])].clone(); }
  skinPoint(i) { return V().fromArray(this.human.fine, i * 3).multiplyScalar(0.1); }

  // The triangles near a place, from the skin and any chosen worn things.
  surface(centre, reach, slots = [], bones) {
    const h = this.human;
    const out = [];
    const take = (P, tri, step, ok) => {
      for (let t = 0; t < tri.length; t += 3) {
        const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
        if (abs(P[a] * step - centre.x) > reach || abs(P[a + 1] * step - centre.y) > reach || abs(P[a + 2] * step - centre.z) > reach) continue;
        if (ok && !ok(tri[t])) continue;
        for (const i of [a, b, c]) out.push(P[i] * step, P[i + 1] * step, P[i + 2] * step);
      }
    };
    const near = (mesh) => {
      if (!bones) return null;
      const I = mesh.geometry.attributes.skinIndex.array, W = mesh.geometry.attributes.skinWeight.array;
      return (v) => { let k = 0; for (let j = 1; j < 4; j++) if (W[v * 4 + j] > W[v * 4 + k]) k = j; return bones.test(h.bones[I[v * 4 + k]].name); };
    };
    take(h.skin.geometry.attributes.position.array, h.skinTri, 1, near(h.skin));
    for (const slot of slots) {
      const m = h.worn.get(slot)?.mesh;
      if (m) take(m.geometry.attributes.position.array, m.geometry.index.array, 1, near(m));
    }
    return Float32Array.from(out);
  }
  // How far from "origin" the outermost surface lies in one direction.
  outer(tris, origin, d) {
    let best = -1;
    const [ox, oy, oz] = origin, { x: dx, y: dy, z: dz } = d;
    for (let i = 0; i < tris.length; i += 9) {
      const ax = tris[i], ay = tris[i + 1], az = tris[i + 2];
      const ux = tris[i + 3] - ax, uy = tris[i + 4] - ay, uz = tris[i + 5] - az, vx = tris[i + 6] - ax, vy = tris[i + 7] - ay, vz = tris[i + 8] - az;
      const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx;
      const det = ux * px + uy * py + uz * pz;
      if (abs(det) < 1e-14) continue;
      const sx = ox - ax, sy = oy - ay, sz = oz - az;
      const u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux;
      const v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < 0 || u + v > 1) continue;
      best = max(best, (vx * qx + vy * qy + vz * qz) / det);
    }
    return best;
  }

  // ---- ears, nose and forehead
  ears(make) {
    const marks = landmarks(this.human);
    for (const side of [1, -1]) {
      const lobe = this.skinPoint(marks[side > 0 ? 'lobeL' : 'lobeR']);
      const sets = { metal: [], gem: [] };
      make(lobe, side, sets, this.s);
      this.put('head', sets);
    }
  }
  studs() {
    this.ears((p, k, { metal, gem }, s) => {
      const at = new THREE.Matrix4().makeRotationZ(-k * PI / 2).setPosition(p.x + k * 0.0012 * s, p.y, p.z);
      gem.push(cut(0.0032 * s).applyMatrix4(at));
      metal.push(...claws(0.0032 * s).map((g) => g.applyMatrix4(at)));
    });
  }
  hoops() {
    this.ears((p, k, { metal }, s) => {
      const r = 0.0165 * s;
      metal.push(new THREE.TorusGeometry(r, 0.0012 * s, 14, 72).rotateY(PI / 2 - k * 0.25).translate(p.x + k * 0.0015 * s, p.y - r + 0.0015 * s, p.z));
    });
  }
  drops() {
    this.ears((p, k, { metal, gem }, s) => {
      const x = p.x + k * 0.0022 * s;
      metal.push(new THREE.SphereGeometry(0.0026 * s, 20, 14).translate(x, p.y, p.z));
      metal.push(new THREE.TorusGeometry(0.0022 * s, 0.0005 * s, 8, 24).translate(x, p.y - 0.0045 * s, p.z));
      metal.push(new THREE.CylinderGeometry(0.0007 * s, 0.0007 * s, 0.008 * s, 8).translate(x, p.y - 0.0105 * s, p.z));
      metal.push(new THREE.CylinderGeometry(0.0008 * s, 0.0026 * s, 0.0035 * s, 16).translate(x, p.y - 0.0155 * s, p.z));
      gem.push(teardrop(0.0042 * s, 0.013 * s).translate(x, p.y - 0.017 * s, p.z));
    });
  }
  jhumka() {
    this.ears((p, k, sets, s) => {
      const { metal, gem } = sets, pearl = (sets.pearl = []), x = p.x + k * 0.003 * s, y = p.y - 0.012 * s;
      metal.push(new THREE.CylinderGeometry(0.0048 * s, 0.0052 * s, 0.0014 * s, 28).rotateZ(PI / 2).translate(p.x + k * 0.0016 * s, p.y, p.z));
      gem.push(cut(0.0028 * s).applyMatrix4(new THREE.Matrix4().makeRotationZ(-k * PI / 2).setPosition(p.x + k * 0.0026 * s, p.y, p.z)));
      metal.push(new THREE.CylinderGeometry(0.0006 * s, 0.0006 * s, 0.009 * s, 8).translate(x, p.y - 0.0075 * s, p.z));
      const bell = [[0.0008, 0], [0.0022, -0.0006], [0.0052, -0.0028], [0.0074, -0.0062], [0.0084, -0.0098], [0.0088, -0.0112], [0.0082, -0.0112], [0.0072, -0.009], [0.0048, -0.0042], [0.0006, -0.0016]];
      metal.push(new THREE.LatheGeometry(bell.map(([a, b]) => new THREE.Vector2(a * s, b * s)).reverse(), 36).translate(x, y, p.z));
      metal.push(new THREE.TorusGeometry(0.0087 * s, 0.0006 * s, 8, 48).rotateX(PI / 2).translate(x, y - 0.0108 * s, p.z));
      for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; pearl.push(new THREE.SphereGeometry(0.0014 * s, 12, 8).translate(x + cos(a) * 0.0083 * s, y - 0.0128 * s, p.z + sin(a) * 0.0083 * s)); gem.push(cut(0.0008 * s).rotateZ(-PI / 2).translate(0.0077 * s, 0, 0).rotateY(a).translate(x, y - 0.0066 * s, p.z)); }
    });
  }
  pearldrops() {
    this.ears((p, k, sets, s) => {
      const x = p.x + k * 0.002 * s; sets.pearl = [new THREE.SphereGeometry(0.0048 * s, 24, 16).translate(x, p.y - 0.0125 * s, p.z)];
      sets.gem.push(cut(0.002 * s).applyMatrix4(new THREE.Matrix4().makeRotationZ(-k * PI / 2).setPosition(x, p.y, p.z)));
      sets.metal.push(new THREE.CylinderGeometry(0.0005 * s, 0.0005 * s, 0.0075 * s, 8).translate(x, p.y - 0.0045 * s, p.z), new THREE.SphereGeometry(0.0018 * s, 16, 8, 0, PI * 2, 0, PI / 2).translate(x, p.y - 0.0084 * s, p.z));
    });
  }
  bars() {
    this.ears((p, k, { metal }, s) => {
      const x = p.x + k * 0.0022 * s;
      metal.push(new THREE.SphereGeometry(0.0021 * s, 18, 12).translate(x, p.y, p.z));
      for (let i = 0; i < 3; i++) metal.push(new THREE.CapsuleGeometry(0.0007 * s, (0.024 + 0.008 * i) * s, 4, 10).translate(x, p.y - (0.0155 + 0.004 * i) * s, p.z + (i - 1) * 0.0022 * s));
    });
  }
  nath(size = 0.0085, stones = 5) {
    const m = landmarks(this.human).nose, s = this.s, p = this.skinPoint(m), n = this.normalAt(m), r = size * s;
    const c = p.clone().addScaledVector(n, 0.0012 * s).add(V(0, -r * 0.93, 0)), side = V(n.x, 0, n.z).normalize(), turn = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), side));
    const metal = [new THREE.TorusGeometry(r, 0.00055 * s, 10, 64).applyMatrix4(turn).translate(c.x, c.y, c.z)], gem = [], pearl = [];
    for (let i = 0; i < stones; i++) { const a = -PI / 2 + (i - (stones - 1) / 2) * 0.36 * 0.0085 / size, q = V(cos(a) * r, sin(a) * r, 0).applyMatrix4(turn).add(c); (i % 2 ? gem : pearl).push(new THREE.SphereGeometry(0.0013 * s, 14, 10).translate(q.x, q.y, q.z)); }
    this.put('head', { metal, gem, pearl });
  }
  nosepin(motif = null) {
    const m = landmarks(this.human).nose;
    const p = this.skinPoint(m), n = this.normalAt(m);
    const at = facing(n).setPosition(p.addScaledVector(n, 0.0004 * this.s));
    if (motif) { const sets = {}; motif(sets, at, this.s); this.put('head', sets); return; }
    this.put('head', { gem: [cut(0.0017 * this.s).applyMatrix4(at)], metal: [new THREE.TorusGeometry(0.0018 * this.s, 0.0003 * this.s, 8, 24).rotateX(PI / 2).applyMatrix4(at)] });
  }
  normalAt(i) {
    const h = this.human, v = h.skinVertex.indexOf(i);
    return V().fromArray(h.skin.geometry.attributes.normal.array, v * 3).normalize();
  }
  tikka(motif = null) {
    const s = this.s;
    const eye = this.joint('eye.L'), head = this.joint('head');
    const centre = V(0, eye.y + 0.03 * s, eye.z - 0.075 * s);
    const skin = this.surface(centre, 0.2 * s, []);
    const all = this.surface(centre, 0.2 * s, ['hair']);
    const o = centre.toArray();
    const line = [];
    for (let i = 0; i <= 26; i++) {
      const a = THREE.MathUtils.lerp(0.3, 1.75, i / 26); // from the forehead up over the crown
      const d = V(0, sin(a), cos(a));
      const base = this.outer(skin, o, d);
      if (base < 0) continue;
      line.push({ d, r: min(max(base, this.outer(all, o, d)), base + 0.03 * s) + 0.0013 * s });
    }
    if (line.length < 20) throw new Error('no forehead found');
    taut(line.map((p) => p), 30, false);
    const points = line.map((p) => centre.clone().addScaledVector(p.d, p.r));
    const curve = new THREE.CatmullRomCurve3(points);
    const metal = links(curve, false, 0.0034 * s, 0.0005 * s);
    const gem = [], pearl = [];
    const n = points[0].clone().sub(centre).normalize().add(V(0, -0.15, 0.4)).normalize();
    const c = points[0].clone().addScaledVector(n, 0.0008 * s);
    const at = facing(n).setPosition(c);
    if (motif) { const sets = { metal }; motif(sets, new THREE.Matrix4().makeBasis(V(1, 0, 0), n, V().crossVectors(V(1, 0, 0), n)).setPosition(c), s); this.put('head', sets); return; }
    metal.push(new THREE.CylinderGeometry(0.0082 * s, 0.0088 * s, 0.0014 * s, 40).applyMatrix4(at));
    gem.push(cut(0.0042 * s).translate(0, 0.0012 * s, 0).applyMatrix4(at));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      gem.push(cut(0.0012 * s).translate(cos(a) * 0.0063 * s, 0.0008 * s, sin(a) * 0.0063 * s).applyMatrix4(at));
    }
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.36;
      pearl.push(new THREE.SphereGeometry(0.0016 * s, 14, 10).translate(c.x + sin(a) * 0.0106 * s, c.y - cos(a) * 0.0106 * s, c.z + 0.0012 * s));
    }
    this.put('head', { metal, gem, pearl });
  }

  // ---- neck
  // A closed line that lies on the shoulders and chest, pulled tight across hollows.
  drape(drop, back = 0.012, lift = 0.0016) {
    const s = this.s, N = 96;
    const neck = this.joint('neck01');
    const tris = this.surface(neck.clone().add(V(0, -0.06 * s, 0)), 0.24 * s, ['outfit', 'top', 'dress'], /spine|neck|clavicle|shoulder|breast|upperarm01/);
    const line = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * PI * 2, front = (1 + cos(a)) / 2;
      const o = V(neck.x, neck.y + s * (back - (drop + back) * front ** 1.7), neck.z);
      const e = THREE.MathUtils.lerp(0.75, 0.1, front);
      const d = V(sin(a) * cos(e), sin(e), cos(a) * cos(e));
      line.push({ o, d, r: this.outer(tris, o.toArray(), d) });
    }
    const found = line.filter((p) => p.r > 0);
    if (found.length < N * 0.4) throw new Error('the neck could not be measured');
    line.forEach((p, i) => { for (let k = 1; p.r <= 0; k++) p.r = max(line[(i + k) % N].r, line[(i - k + N) % N].r); });
    line.forEach((p) => { p.r += lift * s; });
    taut(line, 160, true);
    return new THREE.CatmullRomCurve3(line.map((p) => p.o.clone().addScaledVector(p.d, p.r)), true);
  }
  chain() { this.putSkinned({ metal: links(this.drape(0.07), true, 0.0062 * this.s, 0.00095 * this.s) }); }
  // Places along a necklace: the point, the way out of the body, and how far it is from the middle of the chest (0 to 1).
  row(curve, pitch, make) {
    const n = Math.round(curve.getLength() / pitch), mid = this.joint('neck01');
    for (let i = 0; i < n; i++) {
      const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n), out = V(p.x - mid.x, 0, p.z - mid.z); out.addScaledVector(t, -out.dot(t)).normalize();
      make(p, new THREE.Matrix4().makeBasis(t, out, V().crossVectors(t, out)).setPosition(p), min(i, n - i) / (n / 2), i);
    }
  }
  choker() {
    const s = this.s, metal = [], gem = [], curve = this.drape(0.028, 0.022, 0.003);
    this.row(curve, 0.0066 * s, (p, at) => { gem.push(cut(0.0026 * s).translate(0, 0.0006 * s, 0).applyMatrix4(at)); metal.push(new THREE.CylinderGeometry(0.003 * s, 0.0031 * s, 0.0016 * s, 16).translate(0, -0.0006 * s, 0).applyMatrix4(at)); });
    this.putSkinned({ metal, gem });
  }
  bridal() {
    const s = this.s, metal = [], gem = [], pearl = [], curve = this.drape(0.052, 0.018, 0.0032);
    this.row(curve, 0.0098 * s, (p, at, far) => {
      const big = 1 - 0.45 * far; metal.push(new THREE.CylinderGeometry(0.0046 * s * big, 0.0048 * s * big, 0.0016 * s, 24).applyMatrix4(at)); gem.push(cut(0.003 * s * big).translate(0, 0.0012 * s, 0).applyMatrix4(at));
      for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; metal.push(new THREE.SphereGeometry(0.0007 * s, 8, 6).translate(cos(a) * 0.004 * s * big, 0.0009 * s, sin(a) * 0.004 * s * big).applyMatrix4(at)); }
      if (far < 0.62) { const low = 0.0055 * s * big, more = far < 0.4 ? 1 : 0; for (let j = 0; j <= more; j++) (j ? gem : pearl).push((j ? cut(0.0022 * s).rotateX(0) : new THREE.SphereGeometry(0.0021 * s, 14, 10)).translate(0, 0.0004 * s, 0).applyMatrix4(at).translate(0, -low - j * 0.0046 * s - 0.0012 * s, 0.0005 * s + j * 0.0012 * s)); }
    });
    this.putSkinned({ metal, gem, pearl });
  }
  layers() { const s = this.s; this.putSkinned({ metal: [...links(this.drape(0.055), true, 0.0036 * s, 0.00055 * s), ...links(this.drape(0.09, 0.012, 0.002), true, 0.0052 * s, 0.0008 * s), ...links(this.drape(0.13, 0.012, 0.0024), true, 0.004 * s, 0.0006 * s)] }); }
  rope() { this.putSkinned({ metal: links(this.drape(0.085, 0.012, 0.0032), true, 0.0098 * this.s, 0.0021 * this.s) }); }
  mala() {
    const s = this.s, wood = [], metal = []; this.row(this.drape(0.17, 0.012, 0.0042), 0.0086 * s, (p, at, far, i) => (i % 9 ? wood : metal).push(new THREE.SphereGeometry(0.0043 * s, 14, 10).applyMatrix4(at)));
    this.putSkinned({ wood, metal });
  }
  pendant() {
    const s = this.s;
    const curve = this.drape(0.115);
    const metal = links(curve, true, 0.0036 * s, 0.00052 * s);
    const p = curve.getPointAt(0);
    // The pendant leans with the chest below the chain.
    const tris = this.surface(p, 0.09 * s, ['outfit', 'top', 'dress']);
    const lean = (y) => p.z - 0.08 * s + this.outer(tris, [p.x, y, p.z - 0.08 * s], V(0, 0, 1));
    const top = p.y - 0.004 * s, low = p.y - 0.024 * s;
    const z = max(lean(top), lean(low), lean((top + low) / 2), p.z - 0.004 * s) + 0.0028 * s;
    metal.push(new THREE.TorusGeometry(0.0026 * s, 0.0006 * s, 8, 24).rotateY(PI / 2).translate(p.x, p.y - 0.0016 * s, p.z + 0.0008 * s));
    const y = p.y - 0.0125 * s;
    const ring = new THREE.TorusGeometry(0.0072 * s, 0.0008 * s, 10, 48).scale(1, 1.2, 1).translate(p.x, y, z);
    const gem = [cut(0.0068 * s).rotateX(PI / 2).scale(1, 1.2, 0.8).translate(p.x, y, z)];
    metal.push(ring);
    this.putSkinned({ metal, gem });
  }
  pearls() {
    const s = this.s;
    const curve = this.drape(0.045, 0.02, 0.0036);
    const n = Math.round(curve.getLength() / (0.0076 * s));
    const pearl = [];
    for (let i = 0; i < n; i++) {
      const p = curve.getPointAt(i / n);
      pearl.push(new THREE.SphereGeometry(0.0037 * s, 18, 12).translate(p.x, p.y, p.z));
    }
    this.putSkinned({ pearl });
  }

  // ---- arms and legs
  // Measures round a limb. Angle 0 points to the back of the hand, the front of the shin or the nail.
  girth(from, to, along, reach, slots, bones, zero, tilt = 0) {
    const a = this.joint(from), b = this.joint(to);
    const axis = b.clone().sub(a);
    const mid = a.addScaledVector(axis, along);
    axis.normalize();
    const x = zero.clone().addScaledVector(axis, -zero.dot(axis)).normalize();
    if (tilt) axis.applyAxisAngle(V().crossVectors(axis, x).normalize(), tilt), x.addScaledVector(axis, -x.dot(axis)).normalize();
    const y = V().crossVectors(axis, x);
    const tris = this.surface(mid, reach, slots, bones);
    const ray = (t) => x.clone().multiplyScalar(cos(t)).addScaledVector(y, sin(t));
    const N = 48;
    for (let pass = 0; ; pass++) {
      const line = [];
      for (let i = 0; i < N; i++) { const d = ray((i / N) * PI * 2); line.push({ d, r: this.outer(tris, mid.toArray(), d) }); }
      if (line.filter((p) => p.r > 0).length < N * 0.7) throw new Error(`${from} could not be measured`);
      line.forEach((p, i) => { for (let k = 1; p.r <= 0; k++) p.r = max(line[(i + k) % N].r, line[(i - k + N) % N].r); });
      if (pass === 2) return { mid, axis, x, y, line, radius: max(...line.map((p) => p.r)) };
      const c = line.reduce((sum, p) => sum.addScaledVector(p.d, p.r), V()).divideScalar(N);
      mid.add(c);
    }
  }
  back(k) { // out of the back of the hand
    const w = this.joint(`wrist.${k}`);
    return this.joint(`finger2-1.${k}`).sub(w).cross(this.joint(`finger5-1.${k}`).sub(w)).normalize().multiplyScalar(k === 'L' ? 1 : -1);
  }
  bangles() {
    const s = this.s;
    for (const k of this.worn.some((id) => Jewelry.ITEMS[id].slot === 'watch') ? ['R'] : ['L', 'R']) {
      const metal = [], gem = [];
      const g = this.girth(`lowerarm02.${k}`, `wrist.${k}`, 0.8, 0.075 * s, ['outfit', 'top', 'dress'], /lowerarm|wrist/, this.back(k));
      const widths = [0.0012, 0.0019, 0.0012, 0.0012, 0.0019, 0.0012];
      let z = 0;
      widths.forEach((w, i) => {
        const w2 = w * s, r = g.radius * 1.05 + 0.0022 * s;
        const lean = new THREE.Matrix4().makeRotationX(0.045 * sin(i * 2.4)).multiply(new THREE.Matrix4().makeRotationY(0.045 * cos(i * 1.7)));
        const m = new THREE.Matrix4().makeBasis(g.x, g.y, g.axis).setPosition(g.mid.clone().addScaledVector(g.axis, -z));
        const T = m.multiply(lean);
        metal.push(new THREE.TorusGeometry(r, w2, 12, 96).applyMatrix4(T));
        if (w > 0.0015) for (let j = 0; j < 24; j++) {
          const a = (j / 24) * PI * 2;
          gem.push(cut(0.0011 * s).rotateZ(-PI / 2).translate(r + w2 * 0.9, 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(a)).applyMatrix4(T));
        }
        z += w2 + (widths[i + 1] ?? 0) * s + 0.0013 * s;
      });
      this.put(`lowerarm02.${k}`, { metal, gem });
    }
  }
  // A line round the right wrist, for bracelets.
  wrist(lift) {
    const s = this.s, g = this.girth('lowerarm02.R', 'wrist.R', 0.84, 0.075 * s, ['outfit', 'top', 'dress'], /lowerarm|wrist/, this.back('R'));
    g.line.forEach((p) => { p.r += lift * s; }); taut(g.line, 60, true);
    return { g, curve: new THREE.CatmullRomCurve3(g.line.map((p) => g.mid.clone().addScaledVector(p.d, p.r)), true) };
  }
  around({ g, curve }, pitch, make) {
    const n = Math.round(curve.getLength() / pitch);
    for (let i = 0; i < n; i++) { const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n), out = p.clone().sub(g.mid); out.addScaledVector(t, -out.dot(t)).normalize(); make(new THREE.Matrix4().makeBasis(t, out, V().crossVectors(t, out)).setPosition(p), i); }
  }
  kada() { this.put('lowerarm02.R', { metal: [new THREE.TubeGeometry(this.wrist(0.0042).curve, 120, 0.0031 * this.s, 16, true)] }); }
  tennis() {
    const s = this.s, metal = [], gem = [];
    this.around(this.wrist(0.0022), 0.0044 * s, (at) => { gem.push(cut(0.0019 * s).translate(0, 0.0004 * s, 0).applyMatrix4(at)); metal.push(new THREE.CylinderGeometry(0.0021 * s, 0.0021 * s, 0.0013 * s, 14).translate(0, -0.0005 * s, 0).applyMatrix4(at)); });
    this.put('lowerarm02.R', { metal, gem });
  }
  beads() {
    const s = this.s, wood = [], metal = [];
    this.around(this.wrist(0.0042), 0.0082 * s, (at, i) => (i ? wood : metal).push(new THREE.SphereGeometry(0.0041 * s, 16, 12).applyMatrix4(at)));
    this.put('lowerarm02.R', { wood, metal });
  }
  finger(f, k, wire) {
    const s = this.s, g = this.girth(`finger${f}-1.${k}`, `finger${f}-2.${k}`, 0.68, 0.02 * s, [], new RegExp(`finger${f}`), this.back(k));
    g.line.forEach((p) => { p.r += 0.0005 * s; }); taut(g.line, 40, true);
    return { g, metal: [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(g.line.map((p) => g.mid.clone().addScaledVector(p.d, p.r)), true), 72, wire * s, 12, true)] };
  }
  band() { this.put('finger4-1.R', { metal: this.finger(4, 'R', 0.0014).metal }); }
  cocktail() {
    const s = this.s, { g, metal } = this.finger(3, 'R', 0.0011), at = new THREE.Matrix4().makeBasis(g.y, g.x, g.axis.clone().negate()).setPosition(g.mid.clone().addScaledVector(g.x, g.line[0].r + 0.0034 * s)), gem = [cut(0.0052 * s).applyMatrix4(at)];
    metal.push(...claws(0.0052 * s).map((c) => c.applyMatrix4(at)), new THREE.TorusGeometry(0.0068 * s, 0.0008 * s, 8, 40).rotateX(PI / 2).translate(0, -0.0012 * s, 0).applyMatrix4(at));
    for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; gem.push(cut(0.0011 * s).translate(cos(a) * 0.0068 * s, -0.0002 * s, sin(a) * 0.0068 * s).applyMatrix4(at)); }
    this.put('finger3-1.R', { metal, gem });
  }
  // look: strap 'leather', 'steel' or 'rubber', square case, size, hands or digits, stones round the edge.
  watch({ strap: band = 'leather', square = false, size = 1, digits = false, stones = false, subs = false } = {}) {
    const s = this.s, z = s * size;
    const g = this.girth('lowerarm02.L', 'wrist.L', 0.8, 0.075 * s, ['outfit', 'top', 'dress'], /lowerarm|wrist/, this.back('L'));
    taut(g.line, 60, true);
    const strap = [], metal = [], dial = [], gem = [], clear = [], noir = [];
    if (band === 'steel') {
      const n = 34, curve = new THREE.CatmullRomCurve3(g.line.map((p) => g.mid.clone().addScaledVector(p.d, p.r + 0.0016 * s)), true), step = curve.getLength() / n;
      for (let i = 0; i < n; i++) {
        const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n), out = p.clone().sub(g.mid); out.addScaledVector(t, -out.dot(t)).normalize();
        const at = new THREE.Matrix4().makeBasis(t, out, V().crossVectors(t, out)).setPosition(p);
        for (const [w, x] of [[0.0044, -0.0056], [0.0062, 0], [0.0044, 0.0056]]) metal.push(new THREE.CapsuleGeometry(step * 0.3, w * z, 3, 8).rotateX(PI / 2).scale(1.35, 0.62, 1).translate(0, 0, x * z).applyMatrix4(at));
      }
    } else (band === 'rubber' ? noir : strap).push(ribbon(g, (size < 0.8 ? 0.0055 : 0.009) * s, 0.0021 * s));
    const at = new THREE.Matrix4().makeBasis(g.y, g.x, g.axis.clone().negate()).setPosition(g.mid.clone().addScaledVector(g.x, g.line[0].r));
    const P = (list, geo) => list.push(geo.applyMatrix4(at));
    if (square) {
      P(metal, slab(0.0162 * z, 0.0172 * z, 0.0042 * z, 0.0072 * s, 0.0008 * s));
      P(digits ? noir : dial, slab(0.0146 * z, 0.0156 * z, 0.0034 * z, 0.0006 * s, 0.0001 * s).translate(0, 0.0079 * s, 0));
    } else {
      P(metal, new THREE.CylinderGeometry(0.0172 * z, 0.0178 * z, 0.0072 * s, 64).translate(0, 0.0036 * s, 0));
      P(metal, new THREE.TorusGeometry(0.0164 * z, 0.0011 * z, 10, 64).rotateX(PI / 2).translate(0, 0.0074 * s, 0));
      P(dial, new THREE.CylinderGeometry(0.0156 * z, 0.0156 * z, 0.0006 * s, 64).translate(0, 0.0074 * s, 0));
    }
    P(metal, new THREE.CylinderGeometry(0.0022 * z, 0.0022 * z, 0.0035 * z, 16).rotateX(PI / 2).translate(0, 0.0038 * s, -0.0192 * z));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(metal, new THREE.BoxGeometry(0.0062 * z, 0.0028 * s, 0.0024 * z).rotateZ(-sx * 0.55).translate(sx * 0.0176 * z, 0.0024 * s, sz * 0.0102 * z));
    const high = square ? 0.0006 * s : 0;
    if (digits) {
      const lit = { 0: 'abcdef', 1: 'bc', 8: 'abcdefg', 4: 'bcfg' }, bar = { a: [0, -1, 0], g: [0, 0, 0], d: [0, 1, 0], f: [-1, -0.5, 1], b: [1, -0.5, 1], e: [-1, 0.5, 1], c: [1, 0.5, 1] };
      [1, 0, 0, 8].forEach((d, i) => { for (const k of lit[d]) { const [x, y, up] = bar[k]; P(clear, new THREE.BoxGeometry((up ? 0.0005 : 0.0019) * z, 0.0003 * s, (up ? 0.0026 : 0.0005) * z).translate(((i - 1.5) * 0.0054 + (i > 1 ? 0.0008 : -0.0008) + x * 0.0012) * z, 0.0088 * s, y * 0.0029 * z).rotateY(-PI / 2)); } });
      for (const y of [-1, 1]) P(clear, new THREE.BoxGeometry(0.0006 * z, 0.0003 * s, 0.0006 * z).translate(0, 0.0088 * s, y * 0.0013 * z).rotateY(-PI / 2));
    } else {
      for (let i = 0; i < 12; i++) P(metal, new THREE.BoxGeometry((i % 3 ? 0.0005 : 0.001) * z, 0.0004 * s, 0.0024 * z).translate(0, 0.0079 * s + high, 0.0132 * z).rotateY(i * PI / 6));
      for (const [turn, len, w] of [[305, 0.0075, 0.0011], [60, 0.0112, 0.0008]]) P(metal, new THREE.BoxGeometry(w * z, 0.0004 * s, len * z).translate(0, 0.0081 * s + high, len * z / 2).rotateY(-PI / 2 - turn * PI / 180));
      P(metal, new THREE.CylinderGeometry(0.0009 * z, 0.0009 * z, 0.0008 * s, 16).translate(0, 0.0082 * s + high, 0));
      if (subs) for (const [x, y] of [[0.006, 0], [-0.003, 0.0052], [-0.003, -0.0052]]) P(metal, new THREE.TorusGeometry(0.0033 * z, 0.0002 * z, 6, 32).rotateX(PI / 2).translate(x * z, 0.0079 * s, y * z));
    }
    if (stones) for (let i = 0; i < 36; i++) { const a = i / 36 * PI * 2; P(clear, cut(0.0011 * z).translate(cos(a) * 0.0166 * z, 0.0086 * s, sin(a) * 0.0166 * z)); }
    this.put('lowerarm02.L', { metal, strap, dial, gem, clear, noir });
  }
  ring() {
    const s = this.s;
    const g = this.girth('finger4-1.L', 'finger4-2.L', 0.68, 0.02 * s, [], /finger4/, this.back('L'));
    g.line.forEach((p) => { p.r += 0.0005 * s; });
    taut(g.line, 40, true);
    const metal = [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(g.line.map((p) => g.mid.clone().addScaledVector(p.d, p.r)), true), 72, 0.0009 * s, 12, true)];
    const top = new THREE.Matrix4().makeBasis(g.y, g.x, g.axis.clone().negate()).setPosition(g.mid.clone().addScaledVector(g.x, g.line[0].r + 0.0024 * s));
    metal.push(...claws(0.0027 * s).map((c) => c.applyMatrix4(top)));
    this.put('finger4-1.L', { metal, gem: [cut(0.0027 * s).applyMatrix4(top)] });
  }
  // A line round an ankle.
  ankle(k, lift = 0.0014) {
    const s = this.s, g = this.girth(`lowerleg02.${k}`, `foot.${k}`, 0.8, 0.11 * s, ['outfit', 'bottom', 'dress', 'shoes'], /lowerleg|foot/, V(0, 0, 1), 0.16);
    g.line.forEach((p) => { p.r += lift * s; }); taut(g.line, 60, true);
    return { g, curve: new THREE.CatmullRomCurve3(g.line.map((p) => g.mid.clone().addScaledVector(p.d, p.r)), true) };
  }
  anklets() {
    const s = this.s;
    for (const k of ['L', 'R']) {
      const { g, curve } = this.ankle(k), metal = links(curve, true, 0.0046 * s, 0.0007 * s);
      for (let i = 0; i < 16; i++) {
        const p = curve.getPointAt(i / 16), out = p.clone().sub(g.mid).normalize();
        p.addScaledVector(out, 0.0012 * s);
        metal.push(new THREE.TorusGeometry(0.0012 * s, 0.0003 * s, 6, 14).translate(p.x, p.y - 0.0016 * s, p.z));
        metal.push(new THREE.SphereGeometry(0.0021 * s, 14, 10).translate(p.x, p.y - 0.0044 * s, p.z));
      }
      this.put(`lowerleg02.${k}`, { metal });
    }
  }
}

// ---- shapes
// Smooths a line of distances without ever letting it sink below the surface.
function taut(line, rounds, closed) {
  const floor = line.map((p) => p.r), N = line.length;
  for (let k = 0; k < rounds; k++) {
    const r = line.map((p) => p.r);
    line.forEach((p, i) => {
      if (!closed && (i === 0 || i === N - 1)) return;
      p.r = max(floor[i], (r[(i + 1) % N] + r[(i - 1 + N) % N] + 2 * r[i]) / 4);
    });
  }
  return line;
}
function links(curve, closed, pitch, wire) {
  const n = 2 * Math.round(curve.getLength() / pitch / 2);
  const one = new THREE.TorusGeometry(pitch * 0.42, wire, 6, 12).scale(1.5, 1, 1);
  const out = [];
  let up = V(0.3, 1, 0.2).normalize();
  for (let i = 0; i < n + (closed ? 0 : 1); i++) {
    const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n);
    up = up.clone().addScaledVector(t, -up.dot(t)).normalize();
    const m = new THREE.Matrix4().makeBasis(t, up, V().crossVectors(t, up)).multiply(new THREE.Matrix4().makeRotationX(PI / 4 + (i % 2) * PI / 2)).setPosition(p);
    out.push(one.clone().applyMatrix4(m));
  }
  one.dispose();
  return out;
}
// A brilliant-cut stone facing +y.
function cut(r) {
  const crown = new THREE.CylinderGeometry(r * 0.58, r, r * 0.36, 8, 1).translate(0, r * 0.18, 0);
  const base = new THREE.CylinderGeometry(r, 0, r * 0.75, 8, 1, true).rotateY(PI / 8).translate(0, -r * 0.375, 0);
  const g = mergeGeometries([crown.toNonIndexed(), base.toNonIndexed()]);
  g.computeVertexNormals();
  return g;
}
function claws(r) {
  const out = [new THREE.TorusGeometry(r * 0.72, r * 0.13, 8, 28).rotateX(PI / 2).translate(0, -r * 0.45, 0)];
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i * PI) / 2;
    out.push(new THREE.CapsuleGeometry(r * 0.13, r * 0.7, 4, 8).translate(cos(a) * r * 0.98, -r * 0.1, sin(a) * r * 0.98));
  }
  return out;
}
function teardrop(r, length) {
  const profile = [];
  for (let i = 0; i <= 7; i++) { const t = i / 7; profile.push(new THREE.Vector2(max(r * sin(PI * t ** 1.6) * (1 - 0.12 * t), 0), -length * t)); }
  const g = new THREE.LatheGeometry(profile.reverse(), 10).toNonIndexed();
  g.computeVertexNormals();
  return g;
}
// A flat plate with round corners, facing +y.
function slab(w, h, r, thick, edge) {
  const f = new THREE.Shape(); f.moveTo(-w + r, -h); f.lineTo(w - r, -h); f.quadraticCurveTo(w, -h, w, -h + r); f.lineTo(w, h - r); f.quadraticCurveTo(w, h, w - r, h); f.lineTo(-w + r, h); f.quadraticCurveTo(-w, h, -w, h - r); f.lineTo(-w, -h + r); f.quadraticCurveTo(-w, -h, -w + r, -h);
  return new THREE.ExtrudeGeometry(f, { depth: thick, bevelThickness: edge, bevelSize: edge, bevelSegments: 2, curveSegments: 8 }).rotateX(-PI / 2);
}
const SHAPES = { cut, claws, teardrop, links, ribbon, taut, facing: (n) => facing(n) };
const facing = (n) => new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n));
// A flat strap round a measured limb.
function ribbon(g, half, thick) {
  const position = [], index = [];
  const N = g.line.length;
  const loop = [[0, -half], [thick, -half * 0.94], [thick, half * 0.94], [0, half]];
  g.line.forEach((p) => loop.forEach(([up, w]) => position.push(...g.mid.clone().addScaledVector(p.d, p.r + 0.0003 + up).addScaledVector(g.axis, w).toArray())));
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
    const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = ((i + 1) % N) * 4 + k, d = ((i + 1) % N) * 4 + ((k + 1) % 4);
    index.push(a, c, b, b, c, d);
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// The mesh is the same for everyone, so places such as the ear lobe are fixed points on it.
const found = new WeakMap();
function landmarks(human) {
  let m = found.get(human.assets);
  if (m) return m;
  const P = human.refine(human.shapePoints({ ...human.shape, age: 28, gender: 0.5, weight: 0, muscle: 0, height: 0, african: 1 / 3, asian: 1 / 3, caucasian: 1 / 3 }), new Float32Array(human.fine.length));
  const used = new Set(human.skinVertex);
  let top = -Infinity;
  for (const i of used) top = max(top, P[i * 3 + 1]);
  const pick = (ok, score) => { let best = -1, value = -Infinity; for (const i of used) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (y > top - 2.4 && ok(x, y, z)) { const v = score(x, y, z); if (v > value) { value = v; best = i; } } } return best; };
  const get = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  m = {};
  for (const [key, k] of [['lobeL', 1], ['lobeR', -1]]) {
    const tip = get(pick(() => true, (x) => x * k));
    // the lowest part of the ear that still stands out from the head
    const low = get(pick((x, y, z) => (tip[0] - x) * k < 0.17 && abs(z - tip[2]) < 0.35 && y < tip[1], (x, y) => -y));
    m[key] = pick((x, y, z) => Math.hypot(x - low[0], y - low[1], z - low[2]) < 0.12 && y > low[1] + 0.045, (x) => x * k);
  }
  const tip = get(pick((x) => abs(x) < 0.05, (x, y, z) => z));
  m.nose = pick((x, y, z) => y > tip[1] - 0.03 && y < tip[1] + 0.06 && z > tip[2] - 0.17, (x, y, z) => x);
  found.set(human.assets, m);
  return m;
}
