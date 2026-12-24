// More jewelry, as a list of designs. Each one is built from small motifs and fitted by the Jewelry class (jewelry.js).
//
// A motif is made lying flat: x runs along the chain, y points out of the body and z points down.
import * as THREE from 'three';

const { PI, sin, cos, abs, round } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mm = 0.001;

// ---- shapes
let K; // the shapes that jewelry.js shares: cut, claws, teardrop, links, ribbon, taut, facing
const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const tube = (points, r, closed = false, n = 48) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), n, r, 8, closed);
const loop = (r, wire) => new THREE.TorusGeometry(r, wire, 8, 36).rotateX(PI / 2);
const disc = (r, thick) => new THREE.CylinderGeometry(r, r * 1.05, thick, 36);
const stem = (r, len) => new THREE.CylinderGeometry(r, r, len, 8).rotateX(PI / 2);

// An outline drawn with y upwards becomes a plate with soft edges.
function plate(draw, size, thick = 0.9 * mm, holes = []) {
  const f = new THREE.Shape(); draw(f, size);
  for (const h of holes) { const p = new THREE.Path(); h(p, size); f.holes.push(p); }
  return new THREE.ExtrudeGeometry(f, { depth: thick * 0.4, bevelThickness: thick * 0.3, bevelSize: thick * 0.3, bevelSegments: 2, curveSegments: 14 }).rotateX(-PI / 2);
}
const heart = (f, r) => { f.moveTo(0, -r); f.bezierCurveTo(-0.5 * r, -0.5 * r, -1.1 * r, 0, -1.02 * r, 0.42 * r); f.bezierCurveTo(-0.92 * r, 0.98 * r, -0.2 * r, 0.98 * r, 0, 0.45 * r); f.bezierCurveTo(0.2 * r, 0.98 * r, 0.92 * r, 0.98 * r, 1.02 * r, 0.42 * r); f.bezierCurveTo(1.1 * r, 0, 0.5 * r, -0.5 * r, 0, -r); };
const star = (f, r) => { for (let i = 0; i <= 10; i++) { const a = PI / 2 + i * PI / 5, q = i % 2 ? r * 0.45 : r; f[i ? 'lineTo' : 'moveTo'](cos(a) * q, sin(a) * q); } };
const moon = (f, r) => { f.absarc(0, 0, r, 0.75, PI * 2 - 0.75, false); f.absarc(r * 0.42, 0, r * 0.755, PI * 2 - 1.12, 1.12, true); };
const bowl = (f, r) => { f.absarc(0, 0, r, PI + -0.42, PI * 2 + 0.42, false); f.absarc(0, r * 0.42, r * 0.8, -0.02, PI + 0.02, true); }; // a crescent lying on its back
const leaf = (f, r) => { f.moveTo(0, r); f.bezierCurveTo(0.62 * r, 0.45 * r, 0.52 * r, -0.5 * r, 0, -r); f.bezierCurveTo(-0.52 * r, -0.5 * r, -0.62 * r, 0.45 * r, 0, r); };
const cross = (f, r) => { const w = 0.17 * r, x = 0.62 * r, y = 0.32 * r; [[-w, r], [w, r], [w, y + w], [x, y + w], [x, y - w], [w, y - w], [w, -r], [-w, -r], [-w, y - w], [-x, y - w], [-x, y + w], [-w, y + w]].forEach((p, i) => f[i ? 'lineTo' : 'moveTo'](...p)); };
const tag = (f, r) => { f.absarc(0, 0.62 * r, 0.52 * r, 0, PI, false); f.absarc(0, -0.62 * r, 0.52 * r, PI, PI * 2, false); };
const wing = (k) => (f, r) => { f.moveTo(0, 0.12 * r); f.bezierCurveTo(k * 0.3 * r, 1.0 * r, k * 1.25 * r, 1.0 * r, k * 1.05 * r, 0.3 * r); f.bezierCurveTo(k * 0.95 * r, 0, k * 0.6 * r, -0.05 * r, k * 0.5 * r, -0.05 * r); f.bezierCurveTo(k * 0.95 * r, -0.2 * r, k * 0.8 * r, -0.95 * r, k * 0.42 * r, -0.75 * r); f.bezierCurveTo(k * 0.2 * r, -0.62 * r, k * 0.05 * r, -0.3 * r, 0, -0.12 * r); };
const bolt = (f, r) => [[0.15, 1], [-0.5, -0.12], [-0.05, -0.12], [-0.2, -1], [0.5, 0.22], [0.05, 0.22], [0.42, 1]].forEach(([x, y], i) => f[i ? 'lineTo' : 'moveTo'](x * r, y * r));
const kite = (f, r) => { f.moveTo(0, r); f.lineTo(0.6 * r, 0.1 * r); f.lineTo(0, -r); f.lineTo(-0.6 * r, 0.1 * r); f.closePath(); };
const square = (f, r) => { f.moveTo(-r, -r); f.lineTo(r, -r); f.lineTo(r, r); f.lineTo(-r, r); f.closePath(); };
const three = (f, r) => { for (let i = 0; i <= 3; i++) { const a = PI / 2 + i * PI * 2 / 3; f[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r); } };
const paisley = (f, r) => { f.moveTo(0.55 * r, r); f.bezierCurveTo(-0.1 * r, 0.95 * r, -0.75 * r, 0.3 * r, -0.72 * r, -0.35 * r); f.bezierCurveTo(-0.68 * r, -1.15 * r, 0.68 * r, -1.15 * r, 0.7 * r, -0.32 * r); f.bezierCurveTo(0.7 * r, 0.3 * r, 0.02 * r, 0.35 * r, 0.55 * r, r); };

// ---- motifs. Each adds its parts to sets, placed by the matrix at.
class Pen {
  constructor(sets, at, s) { this.sets = sets; this.at = at; this.s = s; }
  add(material, geo, x = 0, z = 0, y = 0) { (this.sets[material] ??= []).push(geo.translate(x, y, z).applyMatrix4(this.at)); return this; }
  move(x, z, y = 0, turn = 0) { return new Pen(this.sets, this.at.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z)), this.s); }
  stone(r, x = 0, z = 0, material = 'gem', y = 0.3 * r) { this.add(material, K.cut(r), x, z, y); return this.add('metal', new THREE.CylinderGeometry(r * 1.12, r * 1.16, r * 0.5, 18), x, z, y - r * 0.3); }
  halo(r, n, small, material = 'clear') { this.stone(r * 0.72); for (let i = 0; i < n; i++) { const a = i / n * PI * 2; this.stone(small, cos(a) * r, sin(a) * r, material, 0); } return this; }
  pearl(r, x = 0, z = 0, y = 0) { return this.add('pearl', ball(r, 18, 12), x, z, y); }
  bead(material, r, x = 0, z = 0, y = 0) { return this.add(material, ball(r), x, z, y); }
  shape(draw, r, x = 0, z = 0, material = 'metal', thick = 1.1 * mm, holes) { return this.add(material, plate(draw, r, thick, holes), x, z); }
  hang(len, x = 0, z = 0) { return this.add('metal', stem(0.35 * mm, len), x, z + len / 2); }
  drop(r, len, x = 0, z = 0, material = 'gem') { return this.add(material, K.teardrop(r, len).rotateX(-PI / 2), x, z).add('metal', ball(r * 0.34, 10, 8), x, z); }
  flower(r, n = 6, petal = 'metal', heart = 'gem') {
    for (let i = 0; i < n; i++) { const a = i / n * PI * 2; this.add(petal, ball(r * 0.36).scale(1.25, 0.42, 0.85).rotateY(-a), cos(a) * r * 0.62, sin(a) * r * 0.62); }
    return this.stone(r * 0.3, 0, 0, heart, r * 0.2);
  }
  tassel(len, n = 7, x = 0, z = 0) {
    this.add('metal', new THREE.CylinderGeometry(1.7 * mm, 1.3 * mm, 2.4 * mm, 16).rotateX(-PI / 2), x, z + 1.2 * mm);
    for (let i = 0; i < n; i++) { const a = i / n * PI * 2, q = i ? 1.05 * mm : 0; this.add('metal', stem(0.28 * mm, len), x + cos(a) * q, z + len / 2 + 2 * mm, sin(a) * q).add('metal', ball(0.5 * mm, 8, 6), x + cos(a) * q, z + len + 2 * mm, sin(a) * q); }
    return this;
  }
  bell(r, x = 0, z = 0) {
    const line = [[0.1, 0], [0.3, 0.08], [0.62, 0.36], [0.86, 0.78], [0.96, 1.1], [1, 1.26], [0.92, 1.26], [0.78, 0.9], [0.5, 0.45], [0.08, 0.16]];
    this.add('metal', new THREE.LatheGeometry(line.map(([a, b]) => new THREE.Vector2(a * r, -b * r)).reverse(), 32).rotateX(-PI / 2), x, z);
    for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; this.pearl(r * 0.15, x + cos(a) * r * 0.93, z + r * 1.42, sin(a) * r * 0.93); }
    return this;
  }
}

// ---- places
// Earrings that hang from the lobe, turned a little to the front so they are seen.
function hung(j, draw, turn = 0.62) {
  j.ears((p, k, sets, s) => {
    const out = V(k * cos(turn * PI / 2), 0, sin(turn * PI / 2)), down = V(0, -1, 0), at = new THREE.Matrix4().makeBasis(V().crossVectors(out, down), out, down).setPosition(p.x + k * 2.2 * mm * s, p.y, p.z).scale(V(s, s, s));
    draw(new Pen(sets, at, s), k);
  });
}
// Flat on the lobe.
const flat = (j, draw) => hung(j, draw, 0.18);

// Kinds of chain along a line.
function chain(j, curve, kind, sets) {
  const s = j.s, add = (m, list) => (sets[m] ??= []).push(...list);
  if (kind === 'fine') add('metal', K.links(curve, true, 3.4 * mm * s, 0.48 * mm * s));
  if (kind === 'cable') add('metal', K.links(curve, true, 5.4 * mm * s, 0.85 * mm * s));
  if (kind === 'cuban') j.row(curve, 6.2 * mm * s, (p, at) => add('metal', [new THREE.TorusGeometry(3.9 * mm * s, 1.35 * mm * s, 10, 20).rotateX(PI / 2).scale(1.25, 0.95, 1).rotateY(0.62).rotateX(0.28).applyMatrix4(at)]));
  if (kind === 'snake') { j.row(curve, 1.9 * mm * s, (p, at) => add('metal', [new THREE.TorusGeometry(1.35 * mm * s, 0.75 * mm * s, 6, 14).rotateY(PI / 2).applyMatrix4(at)])); }
  if (kind === 'balls') j.row(curve, 3.3 * mm * s, (p, at) => add('metal', [ball(1.35 * mm * s, 12, 8).applyMatrix4(at)]));
  if (kind === 'pearls') j.row(curve, 6.3 * mm * s, (p, at) => add('pearl', [ball(3.05 * mm * s, 18, 12).applyMatrix4(at)]));
  if (kind === 'black') j.row(curve, 3.2 * mm * s, (p, at, far, i) => add(i % 8 ? 'noir' : 'metal', [ball(1.5 * mm * s, 12, 8).applyMatrix4(at)]));
  if (kind === 'box') j.row(curve, 2.5 * mm * s, (p, at, far, i) => add('metal', [new THREE.BoxGeometry(2 * mm * s, 1.7 * mm * s, 1.7 * mm * s).rotateX(i % 2 ? PI / 4 : 0).applyMatrix4(at)]));
}
// A chain with something hanging at the front. tall is the height of the pendant.
function pendant(j, drop, kind, tall, draw, lift = 1.6 * mm) {
  const s = j.s, curve = j.drape(drop, 0.012, lift / mm * mm), sets = {}, p = curve.getPointAt(0);
  chain(j, curve, kind, sets);
  const tris = j.surface(p, 0.09 * s, ['outfit', 'top', 'dress']), lean = (y) => p.z - 0.08 * s + j.outer(tris, [p.x, y, p.z - 0.08 * s], V(0, 0, 1));
  const zs = [0.1, 0.5, 1].map((t) => lean(p.y - tall * s * t)), z = Math.max(...zs, p.z - 0.004 * s) + 2.6 * mm * s;
  (sets.metal ??= []).push(new THREE.TorusGeometry(2.4 * mm * s, 0.5 * mm * s, 8, 24).rotateY(PI / 2).translate(p.x, p.y - 1.4 * mm * s, p.z + 0.8 * mm * s));
  const at = new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, 0, 1), V(0, -1, 0)).setPosition(p.x, p.y - 3 * mm * s, z).scale(V(s, s, s));
  draw(new Pen(sets, at, s));
  j.putSkinned(sets);
}
// Motifs side by side along a necklace.
function string(j, [drop, back, lift, tilt = 0], pitch, draw, kind = null) {
  const s = j.s, sets = {}, curve = j.drape(drop, back, lift * mm);
  if (kind) chain(j, curve, kind, sets);
  j.row(curve, pitch * mm * s, (p, at, far, i) => draw(new Pen(sets, at.clone().multiply(new THREE.Matrix4().makeRotationX(-tilt)).scale(V(s, s, s)), s), far, i)); // tilt follows the slope of the chest
  j.putSkinned(sets);
}
// On a wrist or ankle, z points to the hand or the foot.
const penOn = (sets, at, s) => new Pen(sets, at.clone().multiply(new THREE.Matrix4().makeRotationY(PI)).scale(V(s, s, s)), s);
// The same round the right wrist.
function bracelet(j, lift, pitch, draw, kind = null) {
  const s = j.s, sets = {}, w = j.wrist(lift * mm);
  if (kind) wire(w.curve, kind, sets, s);
  j.around(w, pitch * mm * s, (at, i) => draw(penOn(sets, at, s), i));
  j.put('lowerarm02.R', sets);
}
const wire = (curve, kind, sets, s) => { if (kind === 'fine' || kind === 'cable') (sets.metal ??= []).push(...K.links(curve, true, (kind === 'fine' ? 3.4 : 5.4) * mm * s, (kind === 'fine' ? 0.5 : 0.95) * mm * s)); else (sets[kind] ??= []).push(new THREE.TubeGeometry(curve, 120, 1.5 * mm * s, 10, true)); };
// Whole rings of metal round the wrist, side by side along the arm.
function hoops(j, list) {
  const s = j.s, sets = {}, { g, curve } = j.wrist(2.6 * mm);
  for (const [z, r, material, twist] of list) {
    const pts = curve.getSpacedPoints(120).slice(0, 120).map((p) => p.clone().addScaledVector(g.axis, -z * mm * s));
    if (!twist) { (sets[material] ??= []).push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 120, r * mm * s, 10, true)); continue; }
    for (const side of [0, PI]) (sets[material] ??= []).push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p, i) => { const a = i / 120 * PI * 2 * twist + side, out = p.clone().sub(g.mid).addScaledVector(g.axis, -p.clone().sub(g.mid).dot(g.axis)).normalize(); return p.clone().addScaledVector(out, cos(a) * r * 0.62 * mm * s).addScaledVector(g.axis, sin(a) * r * 0.62 * mm * s); }), true), 360, r * 0.72 * mm * s, 8, true));
  }
  return { sets, g, curve };
}
// The top of a ring, facing out of the back of the finger.
function onFinger(j, f, k, wireWidth, height, draw) {
  const s = j.s, { g, metal } = j.finger(f, k, wireWidth * mm), sets = { metal };
  const at = new THREE.Matrix4().makeBasis(g.y, g.x, g.axis.clone().negate()).setPosition(g.mid.clone().addScaledVector(g.x, g.line[0].r + height * mm * s)).scale(V(s, s, s));
  draw(new Pen(sets, at, s), g);
  j.put(`finger${f}-1.${k}`, sets);
}
// Stones all round a finger.
function allRound(j, pen, g, r, material, count) {
  for (let i = 0; i < count; i++) {
    const p = g.line[round(i / count * g.line.length) % g.line.length], out = p.d, side = V().crossVectors(g.axis, out).normalize();
    const at = new THREE.Matrix4().makeBasis(side, out, V().crossVectors(side, out)).setPosition(g.mid.clone().addScaledVector(out, p.r + 1.1 * mm * j.s)).scale(V(j.s, j.s, j.s));
    new Pen(pen.sets, at, j.s).stone(r, 0, 0, material, 0);
  }
}

// ---- the designs
const list = {};
const add = (slot, only, items) => { for (const [id, name, make] of items) list[id] = { name, slot, only, make: (j, shapes) => { K = shapes; make(j); } }; };

add('ears', undefined, [
  ['e_pearl_stud', 'Pearl studs', (j) => flat(j, (p) => p.pearl(3.6 * mm, 0, 0, 2 * mm).add('metal', loop(2.6 * mm, 0.45 * mm)))],
  ['e_halo', 'Halo studs', (j) => flat(j, (p) => p.halo(4 * mm, 12, 0.85 * mm))],
  ['e_flower', 'Flower studs', (j) => flat(j, (p) => p.flower(5 * mm, 6))],
  ['e_heart', 'Heart studs', (j) => flat(j, (p) => p.shape(heart, 3.6 * mm))],
  ['e_moon', 'Moon and star earrings', (j) => flat(j, (p, k) => (k > 0 ? p.shape(moon, 4 * mm) : p.shape(star, 4 * mm)))],
  ['e_square', 'Square stone studs', (j) => flat(j, (p) => p.add('gem', K.cut(4.2 * mm).rotateY(PI / 8).scale(0.95, 1, 0.95), 0, 0, 1 * mm).shape(square, 3.4 * mm, 0, 0, 'metal', 1.4 * mm))],
  ['e_huggie', 'Small hoops with stones', (j) => j.ears((p, k, sets, s) => {
    const r = 6 * mm * s, c = [p.x + k * 1.2 * mm * s, p.y - r + 2 * mm * s, p.z]; (sets.metal).push(new THREE.TorusGeometry(r, 1.35 * mm * s, 12, 56).rotateY(PI / 2).translate(...c)); sets.clear = [];
    for (let i = 0; i < 12; i++) { const a = -PI * 0.95 + i / 11 * PI * 0.9, q = r + 1.1 * mm * s; sets.clear.push(K.cut(0.85 * mm * s).rotateX(PI / 2 - a).translate(c[0], c[1] + sin(a) * q, c[2] + cos(a) * q)); }
  })],
  ['e_hoop_big', 'Large hoops', (j) => j.ears((p, k, { metal }, s) => { const r = 27 * mm * s; metal.push(new THREE.TorusGeometry(r, 1.25 * mm * s, 12, 96).rotateY(PI / 2 - k * 0.5).translate(p.x + k * 3.4 * mm * s, p.y - r + 1.5 * mm * s, p.z)); })],
  ['e_hoop_twist', 'Twisted hoops', (j) => j.ears((p, k, { metal }, s) => {
    const r = 14 * mm * s, turn = new THREE.Matrix4().makeRotationY(PI / 2 - k * 0.3).setPosition(p.x + k * 2 * mm * s, p.y - r + 1.5 * mm * s, p.z);
    for (const side of [0, PI]) metal.push(tube(Array.from({ length: 120 }, (_, i) => { const a = i / 120 * PI * 2, b = a * 13 + side, q = r + cos(b) * 0.95 * mm * s; return V(cos(a) * q, sin(a) * q, sin(b) * 0.95 * mm * s); }), 1 * mm * s, true, 240).applyMatrix4(turn));
  })],
  ['e_chandbali', 'Chandbali earrings', (j) => hung(j, (p) => {
    p.stone(2.6 * mm).hang(3 * mm, 0, 2.4 * mm).shape(bowl, 11 * mm, 0, 15 * mm, 'metal', 1.4 * mm).stone(2.1 * mm, 0, 8.6 * mm);
    for (let i = 0; i < 9; i++) { const a = -0.14 + i / 8 * (PI + 0.28), x = cos(a), z = sin(a); p.stone(1 * mm, x * 8.9 * mm, 15 * mm + z * 8.6 * mm, 'gem', 1.1 * mm).pearl(1.35 * mm, x * 12.8 * mm, 15 * mm + z * 12.8 * mm); }
  })],
  ['e_chandelier', 'Chandelier earrings', (j) => hung(j, (p) => {
    p.halo(3.4 * mm, 10, 0.75 * mm);
    [[3, 9.5], [5, 17.5]].forEach(([n, z], row) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 4.2 * mm, bend = -abs(i - (n - 1) / 2) * 1.6 * mm; p.stone(1.7 * mm, x, z * mm + bend, row ? 'gem' : 'clear').hang(3.4 * mm, x * 0.9, (z - 5) * mm + bend); if (row) p.drop(2.1 * mm, 7 * mm, x, (z + 3) * mm + bend, i % 2 ? 'clear' : 'gem'); } });
  })],
  ['e_star_drop', 'Star drops', (j) => hung(j, (p) => p.stone(1.7 * mm, 0, 0, 'clear').hang(13 * mm, 0, 1.4 * mm).shape(star, 5 * mm, 0, 19 * mm))],
  ['e_leaf', 'Leaf earrings', (j) => hung(j, (p) => { p.stone(1.6 * mm); for (let i = 0; i < 4; i++) p.move((i % 2 ? 1 : -1) * 2.2 * mm, (5 + i * 5.2) * mm, 0, (i % 2 ? 1 : -1) * 0.62).shape(leaf, 4.2 * mm); p.shape(leaf, 4.6 * mm, 0, 27 * mm); p.hang(25 * mm); })],
  ['e_feather', 'Feather earrings', (j) => hung(j, (p) => { p.bead('metal', 1.6 * mm).hang(38 * mm, 0, 2 * mm); for (let i = 0; i < 15; i++) for (const k of [-1, 1]) { const t = i / 14, w = (3 + 5.5 * sin(PI * (0.15 + 0.8 * t))) * mm; p.move(k * w * 0.42, (12 + i * 1.95) * mm, 0, k * 0.9).add('metal', new THREE.CapsuleGeometry(0.62 * mm, w, 3, 8).rotateX(PI / 2).scale(1.5, 0.5, 1)); } })],
  ['e_tassel', 'Tassel earrings', (j) => hung(j, (p) => p.halo(3.2 * mm, 10, 0.7 * mm).hang(3 * mm, 0, 4 * mm).tassel(34 * mm, 9, 0, 6.5 * mm))],
  ['e_jhumka2', 'Two-tier jhumka', (j) => hung(j, (p) => p.flower(5.2 * mm, 8, 'metal', 'gem').hang(4 * mm, 0, 4 * mm).bell(5.4 * mm, 0, 7.5 * mm).hang(5 * mm, 0, 12 * mm).bell(8.6 * mm, 0, 17 * mm))],
  ['e_drop_halo', 'Teardrop earrings', (j) => hung(j, (p) => {
    p.stone(1.9 * mm, 0, 0, 'clear').hang(5 * mm, 0, 1.6 * mm).drop(4.6 * mm, 13 * mm, 0, 6.5 * mm);
    for (let i = 0; i < 18; i++) { const t = i / 18 * PI * 2, x = 6 * mm * sin(t) * (0.62 + 0.38 * cos(t + PI)), z = (13.8 - 8.2 * cos(t)) * mm; p.stone(0.85 * mm, x, z, 'clear', 0); }
  })],
  ['e_triangle', 'Triangle earrings', (j) => hung(j, (p) => p.bead('metal', 1.8 * mm).hang(5 * mm).shape((f, r) => { for (let i = 0; i <= 3; i++) { const a = PI / 2 + i * PI * 2 / 3; f[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r); } }, 11 * mm, 0, 15 * mm, 'metal', 1.3 * mm, [(f, r) => three(f, r * 0.74)]))],
  ['e_peacock', 'Peacock earrings', (j) => hung(j, (p) => {
    p.shape(paisley, 6.5 * mm, 0, 5 * mm).stone(2.4 * mm, 0, 7 * mm, 'gem', 1.2 * mm).stone(1 * mm, -0.6 * mm, 2.4 * mm, 'clear', 1 * mm);
    for (let i = 0; i < 7; i++) { const a = PI * (0.12 + 0.76 * i / 6), x = cos(a), z = sin(a); p.move(x * 11 * mm, (8 + z * 11) * mm, 0, a - PI / 2 + PI).shape(leaf, 3.6 * mm, 0, 0, i % 2 ? 'blue' : 'green').pearl(1.2 * mm, 0, -4.8 * mm); }
    p.add('metal', loop(8 * mm, 0.5 * mm), 0, 8 * mm);
  })],
  ['e_butterfly', 'Butterfly earrings', (j) => hung(j, (p) => p.shape(wing(1), 6 * mm).shape(wing(-1), 6 * mm).stone(0.9 * mm, 0, 0, 'clear', 1 * mm).hang(9 * mm, 0, 2 * mm).pearl(2.6 * mm, 0, 13 * mm))],
]);

add('neck', undefined, [
  ['n_solitaire', 'Single stone pendant', (j) => pendant(j, 0.075, 'fine', 0.012, (p) => p.stone(3.6 * mm, 0, 4 * mm))],
  ['n_heart', 'Heart pendant', (j) => pendant(j, 0.1, 'fine', 0.02, (p) => p.shape(heart, 8 * mm, 0, 9 * mm, 'metal', 2.4 * mm))],
  ['n_star', 'Star pendant', (j) => pendant(j, 0.09, 'fine', 0.018, (p) => p.shape(star, 8 * mm, 0, 8.6 * mm, 'metal', 1.8 * mm).stone(1.6 * mm, 0, 8.6 * mm, 'clear', 1.7 * mm))],
  ['n_moon', 'Moon pendant', (j) => pendant(j, 0.1, 'fine', 0.018, (p) => { p.shape(moon, 8 * mm, 0, 9 * mm, 'metal', 1.8 * mm); for (let i = 0; i < 7; i++) { const a = 1.35 + i / 6 * (PI * 2 - 2.7); p.stone(0.8 * mm, cos(a) * 6.3 * mm, 9 * mm - sin(a) * 6.3 * mm, 'clear', 1.6 * mm); } })],
  ['n_cross', 'Cross pendant', (j) => pendant(j, 0.12, 'box', 0.032, (p) => p.shape(cross, 15 * mm, 0, 16 * mm, 'metal', 2.4 * mm))],
  ['n_eye', 'Evil eye pendant', (j) => pendant(j, 0.095, 'fine', 0.017, (p) => p.add('metal', disc(8.4 * mm, 1.5 * mm), 0, 9 * mm).add('blue', disc(7.6 * mm, 1.2 * mm), 0, 9 * mm, 0.7 * mm).add('pearl', disc(4.8 * mm, 0.8 * mm), 0, 9 * mm, 1.3 * mm).add('noir', disc(2.3 * mm, 0.8 * mm), 0, 9 * mm, 1.7 * mm))],
  ['n_coin', 'Coin pendant', (j) => pendant(j, 0.13, 'cable', 0.026, (p) => { p.add('metal', disc(11.5 * mm, 1.4 * mm), 0, 12.5 * mm).add('metal', loop(11 * mm, 0.9 * mm), 0, 12.5 * mm, 0.8 * mm).shape(star, 5 * mm, 0, 12.5 * mm, 'metal', 2.6 * mm); for (let i = 0; i < 24; i++) { const a = i / 24 * PI * 2; p.bead('metal', 0.55 * mm, cos(a) * 9 * mm, 12.5 * mm + sin(a) * 9 * mm, 0.9 * mm); } })],
  ['n_tags', 'Dog tags', (j) => pendant(j, 0.17, 'balls', 0.05, (p) => { for (const [x, z, y, t] of [[-3, 24, 0, 0.1], [4, 25, 1.4, -0.12]]) p.move(x * mm, z * mm, y * mm, t).shape(tag, 21 * mm, 0, 0, 'metal', 1.2 * mm, [(f, r) => f.absarc(0, 0.92 * r, 0.09 * r, 0, PI * 2, true)]); })],
  ['n_infinity', 'Infinity necklace', (j) => pendant(j, 0.07, 'fine', 0.01, (p) => p.add('metal', tube(Array.from({ length: 64 }, (_, i) => { const a = i / 64 * PI * 2; return V(11 * mm * sin(a), 0.7 * mm * cos(a), 5 * mm * sin(2 * a)); }), 1 * mm, true, 128), 0, 4 * mm))],
  ['n_butterfly', 'Butterfly necklace', (j) => pendant(j, 0.08, 'fine', 0.018, (p) => { p.shape(wing(1), 9 * mm, 0, 8 * mm, 'gem', 1.3 * mm).shape(wing(-1), 9 * mm, 0, 8 * mm, 'gem', 1.3 * mm).add('metal', new THREE.CapsuleGeometry(0.9 * mm, 8 * mm, 4, 10).rotateX(PI / 2), 0, 8 * mm, 1.2 * mm); })],
  ['n_bolt', 'Lightning pendant', (j) => pendant(j, 0.12, 'cable', 0.026, (p) => p.shape(bolt, 13 * mm, 0, 13.5 * mm, 'metal', 2.2 * mm))],
  ['n_lotus', 'Lotus pendant', (j) => pendant(j, 0.105, 'fine', 0.022, (p) => { for (const [t, r] of [[1.15, 7], [-1.15, 7], [0.6, 8.4], [-0.6, 8.4], [0, 9.4]]) p.move(0, 15 * mm, (1.2 - abs(t)) * mm, t).shape(leaf, r * mm * 0.92, 0, -r * 0.8 * mm); p.stone(1.8 * mm, 0, 15 * mm, 'gem', 2.4 * mm); })],
  ['n_bar', 'Bar necklace', (j) => pendant(j, 0.065, 'fine', 0.008, (p) => p.add('metal', new THREE.CapsuleGeometry(1.3 * mm, 30 * mm, 4, 12).rotateZ(PI / 2), 0, 2 * mm))],
  ['n_mangal', 'Mangalsutra', (j) => pendant(j, 0.15, 'black', 0.026, (p) => { for (const x of [-1, 1]) { p.add('metal', new THREE.SphereGeometry(6 * mm, 24, 12, 0, PI * 2, 0, PI / 2).scale(1, 0.55, 1), x * 7.4 * mm, 8 * mm).add('metal', loop(6 * mm, 0.6 * mm), x * 7.4 * mm, 8 * mm); } p.stone(2.2 * mm, 0, 3 * mm).drop(2.4 * mm, 8 * mm, 0, 15 * mm); })],
  ['n_rani', 'Long bridal haar', (j) => {
    string(j, [0.21, 0.012, 4.2, 0.12], 11.5, (p, far, i) => { const b = 1 - 0.4 * far; p.flower(5.2 * mm * b, 8); if (far < 0.75) { p.drop(1.9 * mm * b, 6 * mm * b, 0, 5.5 * mm * b); p.pearl(1.3 * mm, 5.6 * mm, 0); } if (far < 0.03) p.move(0, 13 * mm, 0.6 * mm).halo(7 * mm, 14, 1.1 * mm).shape(bowl, 11 * mm, 0, 3 * mm, 'metal', 1.2 * mm); });
  }],
]);
add('neck', 'line', [
  ['n_cuban', 'Cuban chain', (j) => { const sets = {}; chain(j, j.drape(0.08, 0.012, 0.0034), 'cuban', sets); j.putSkinned(sets); }],
  ['n_snake', 'Snake chain', (j) => { const sets = {}; chain(j, j.drape(0.06, 0.012, 0.0022), 'snake', sets); j.putSkinned(sets); }],
  ['n_balls', 'Ball chain', (j) => { const sets = {}; chain(j, j.drape(0.1, 0.012, 0.0018), 'balls', sets); j.putSkinned(sets); }],
  ['n_box', 'Box chain', (j) => { const sets = {}; chain(j, j.drape(0.09, 0.012, 0.0016), 'box', sets); j.putSkinned(sets); }],
  ['n_turquoise', 'Stone bead strand', (j) => string(j, [0.14, 0.012, 3.6], 7.4, (p, far, i) => (i % 6 ? p.bead('gem', 3.5 * mm) : p.bead('metal', 2.4 * mm)))],
  ['n_blackbeads', 'Black bead strand', (j) => string(j, [0.12, 0.012, 3.2], 6.6, (p) => p.bead('noir', 3.2 * mm))],
]);
add('neck', 'collar', [
  ['n_tennis', 'Diamond line necklace', (j) => string(j, [0.05, 0.02, 2.2], 4.6, (p) => p.stone(1.95 * mm, 0, 0, 'clear'))],
  ['n_pearl3', 'Three-row pearl choker', (j) => { const sets = {}; for (const d of [0.02, 0.031, 0.042]) j.row(j.drape(d, 0.026 - d * 0.1, 0.0032), 5.8 * mm * j.s, (p, at) => (sets.pearl ??= []).push(ball(2.8 * mm * j.s, 16, 10).applyMatrix4(at))); j.putSkinned(sets); }],
  ['n_pearl_drop', 'Pearls with a stone', (j) => pendant(j, 0.05, 'pearls', 0.018, (p) => p.halo(4.6 * mm, 12, 0.9 * mm).drop(3 * mm, 10 * mm, 0, 6 * mm), 3.4 * mm)],
  ['n_kundan', 'Kundan choker', (j) => string(j, [0.034, 0.02, 3.4], 10.2, (p, far, i) => { p.shape(square, 4 * mm, 0, 0, 'metal', 1.6 * mm).add(i % 2 ? 'gem' : 'clear', K.cut(3.6 * mm).rotateY(PI / 8), 0, 0, 1.6 * mm); for (const z of [-5.4, 5.4]) for (const x of [-3.2, 0, 3.2]) p.pearl(1.35 * mm, x * mm, z * mm); if (far < 0.7) p.drop(1.8 * mm, 6 * mm, 0, 7.4 * mm, i % 2 ? 'clear' : 'gem'); })],
  ['n_temple', 'Temple coin necklace', (j) => string(j, [0.075, 0.016, 2.8, 0.5], 8.6, (p, far, i) => { const b = 1 - 0.3 * far; p.bead('metal', 1.5 * mm, 0, -1 * mm).move(0, 5 * mm * b, 0.3 * mm).add('metal', disc(4.3 * mm * b, 0.9 * mm)).add('metal', loop(4 * mm * b, 0.45 * mm), 0, 0, 0.5 * mm).add('metal', K.cut(1.9 * mm * b), 0, 0, 0.6 * mm).stone(1 * mm, 0, -5 * mm * b, 'gem', 0.6 * mm); }, 'fine')],
  ['n_bib', 'Statement drops', (j) => string(j, [0.062, 0.018, 3, 0.62], 7.2, (p, far) => { p.stone(1.7 * mm, 0, 0, 'clear'); if (far < 0.72) { const b = 1 - 0.85 * far; p.hang(4 * mm * b, 0, 1.6 * mm).drop(3.3 * mm * (0.55 + 0.45 * b), 13 * mm * b, 0, 5 * mm * b); } })],
  ['n_velvet', 'Ribbon choker with a charm', (j) => { const s = j.s, sets = {}, curve = j.drape(0.026, 0.024, 0.0022), n = 96, geo = []; j.row(curve, curve.getLength() / n, (p, at, far, i) => { geo.push(new THREE.BoxGeometry(curve.getLength() / n * 1.25, 1.1 * mm * s, 9 * mm * s).applyMatrix4(at)); if (!i) new Pen(sets, at.clone().scale(V(s, s, s)), s).add('metal', loop(1.8 * mm, 0.4 * mm).rotateZ(PI / 2), 0, 5 * mm, 0.6 * mm).drop(2.8 * mm, 9 * mm, 0, 7.4 * mm); }); sets.strap = geo; j.putSkinned(sets); }],
  ['n_flowers', 'Flower necklace', (j) => string(j, [0.058, 0.018, 2.8, 0.5], 9.4, (p, far, i) => { p.flower(4.6 * mm, 5, i % 2 ? 'pearl' : 'metal', 'gem'); }, 'fine')],
  ['n_leaves', 'Leaf necklace', (j) => string(j, [0.056, 0.018, 2.4, 0.5], 6.4, (p, far, i) => { const k = i % 2 ? 1 : -1; p.move(0, k * 1.8 * mm, 0, PI / 2 + k * 0.55).shape(leaf, 4.6 * mm); if (i % 4 === 0) p.stone(1.1 * mm, 0, 0, 'clear', 1 * mm); })],
]);

add('wrists', 'right', [
  ['w_chain', 'Chain bracelet', (j) => { const sets = {}; wire(j.wrist(2.4 * mm).curve, 'cable', sets, j.s); j.put('lowerarm02.R', sets); }],
  ['w_charms', 'Charm bracelet', (j) => bracelet(j, 2.6, 13, (p, i) => { const q = p.move(0, 5 * mm); q.add('metal', loop(1.2 * mm, 0.3 * mm), 0, -3.4 * mm); [() => q.shape(heart, 3.4 * mm), () => q.stone(2 * mm), () => q.shape(star, 3.6 * mm), () => q.pearl(2.3 * mm), () => q.shape(moon, 3.4 * mm)][i % 5](); }, 'cable')],
  ['w_pearls', 'Pearl bracelet', (j) => bracelet(j, 3.4, 6.6, (p, i) => (i ? p.pearl(3.2 * mm) : p.stone(2.6 * mm, 0, 0, 'clear')))],
  ['w_black', 'Black bead bracelet', (j) => bracelet(j, 4.2, 8.3, (p, i) => p.bead(i % 11 ? 'noir' : 'metal', 4.1 * mm))],
  ['w_eye', 'Evil eye bracelet', (j) => eyeBracelet(j)],
  ['w_leather', 'Leather bracelet', (j) => { const s = j.s, { sets, g, curve } = hoops(j, [[-3, 1.5, 'strap', 9], [1.2, 1.5, 'strap', 9]]); const t = curve.getTangentAt(0), out = V().crossVectors(t, g.axis).normalize(); (sets.metal ??= []).push(new THREE.CylinderGeometry(4.6 * mm * s, 4.6 * mm * s, 12 * mm * s, 24).scale(0.62, 1, 1).applyMatrix4(new THREE.Matrix4().makeBasis(out, t, V().crossVectors(out, t)).setPosition(curve.getPointAt(0)))); j.put('lowerarm02.R', sets); }],
  ['w_twist', 'Twisted kada', (j) => { const { sets } = hoops(j, [[0, 2.4, 'metal', 16]]); j.put('lowerarm02.R', sets); }],
  ['w_lac', 'Red and gold bangles', (j) => { const { sets } = hoops(j, [[-9, 1.5, 'metal'], [-6, 1.3, 'red'], [-3.2, 1.3, 'red'], [-0.4, 1.5, 'metal'], [2.4, 1.3, 'red'], [5.2, 1.3, 'red'], [8.2, 1.5, 'metal']]); j.put('lowerarm02.R', sets); }],
  ['w_green', 'Green glass bangles', (j) => { const { sets } = hoops(j, [-9, -6.4, -3.8, -1.2, 1.4, 4, 6.6].map((z, i) => [z, 1.15, i % 3 === 1 ? 'metal' : 'green'])); j.put('lowerarm02.R', sets); }],
  ['w_kangan', 'Bridal kangan', (j) => { const s = j.s, { sets, g, curve } = hoops(j, [[-6, 1.6, 'metal'], [6, 1.6, 'metal'], [-2.5, 2.1, 'metal'], [2.5, 2.1, 'metal']]); j.around({ g, curve }, 9 * mm * s, (at, i) => { const p = new Pen(sets, at.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.6 * mm * s, 0)).scale(V(s, s, s)), s); i % 2 ? p.stone(2.6 * mm) : p.flower(4.2 * mm, 6, 'metal', 'clear'); }); j.put('lowerarm02.R', sets); }],
]);
// A blue glass eye on top of the wrist.
function eyeBracelet(j) {
  const s = j.s, sets = {}, w = j.wrist(2.4 * mm); wire(w.curve, 'fine', sets, s);
  j.around(w, w.curve.getLength() / 8, (at, i) => { const p = new Pen(sets, at.clone().scale(V(s, s, s)), s); if (i) p.bead(i % 2 ? 'blue' : 'pearl', 1.9 * mm); else p.add('metal', disc(5.2 * mm, 1.4 * mm)).add('blue', disc(4.6 * mm, 1.2 * mm), 0, 0, 0.7 * mm).add('pearl', disc(2.9 * mm, 0.8 * mm), 0, 0, 1.2 * mm).add('noir', disc(1.4 * mm, 0.8 * mm), 0, 0, 1.6 * mm); });
  j.put('lowerarm02.R', sets);
}

add('watch', 'left', [
  ['t_steel', 'Steel watch', (j) => j.watch({ strap: 'steel' })],
  ['t_chrono', 'Chronograph', (j) => j.watch({ strap: 'rubber', size: 1.12, subs: true })],
  ['t_square', 'Square watch', (j) => j.watch({ square: true, size: 0.92 })],
  ['t_smart', 'Smart watch', (j) => j.watch({ strap: 'rubber', square: true, digits: true, size: 1.05 })],
  ['t_dress', 'Small watch with stones', (j) => j.watch({ size: 0.72, stones: true })],
]);

add('ring', 'ring4', [
  ['r_halo', 'Halo ring', (j) => onFinger(j, 4, 'L', 0.85, 2.2, (p) => p.halo(3.7 * mm, 12, 0.75 * mm))],
  ['r_three', 'Three-stone ring', (j) => onFinger(j, 4, 'L', 0.95, 2, (p) => p.stone(2.6 * mm).stone(1.8 * mm, 4.2 * mm, 0, 'clear', -0.4 * mm).stone(1.8 * mm, -4.2 * mm, 0, 'clear', -0.4 * mm))],
  ['r_eternity', 'Eternity ring', (j) => onFinger(j, 4, 'L', 0.95, 0, (p, g) => allRound(j, p, g, 1.15 * mm, 'clear', 24))],
  ['r_heart', 'Heart ring', (j) => onFinger(j, 4, 'L', 0.8, 1.4, (p) => p.move(0, 0, 0, PI).shape(heart, 3.4 * mm, 0, 0, 'gem', 2 * mm))],
]);
add('ring', 'ringR3', [
  ['r_signet', 'Signet ring', (j) => onFinger(j, 3, 'R', 1.5, 1.5, (p) => p.add('metal', new THREE.CylinderGeometry(5.4 * mm, 4 * mm, 3 * mm, 40).scale(0.9, 1, 1.05)).add('noir', disc(4.4 * mm, 0.8 * mm), 0, 0, 1.5 * mm))],
  ['r_flower', 'Flower ring', (j) => onFinger(j, 3, 'R', 0.9, 2, (p) => p.flower(6.2 * mm, 7, 'metal', 'gem'))],
  ['r_oval', 'Oval stone ring', (j) => onFinger(j, 3, 'R', 1.1, 3, (p) => p.add('gem', new THREE.SphereGeometry(5 * mm, 28, 16, 0, PI * 2, 0, PI / 2).scale(0.82, 0.7, 1.15)).add('metal', loop(5 * mm, 0.6 * mm).scale(0.84, 1, 1.17)).add('metal', new THREE.CylinderGeometry(4.6 * mm, 2 * mm, 2.6 * mm, 28).scale(0.82, 1, 1.15), 0, 0, -1.2 * mm))],
]);
add('ring', 'ringR4', [
  ['r_stack', 'Stacked bands', (j) => { const s = j.s, sets = { metal: [], clear: [] }; const { g } = j.finger(4, 'R', 0.9 * mm); for (const z of [-2.2, 0, 2.2]) sets.metal.push(tube(g.line.map((p) => g.mid.clone().addScaledVector(p.d, p.r).addScaledVector(g.axis, z * mm * s)), 0.85 * mm * s, true, 72)); const top = { sets }; allRound(j, top, g, 0.8 * mm, 'clear', 24); j.put('finger4-1.R', sets); }],
  ['r_twist', 'Twisted ring', (j) => { const s = j.s, { g } = j.finger(4, 'R', 0.9 * mm), curve = new THREE.CatmullRomCurve3(g.line.map((p) => g.mid.clone().addScaledVector(p.d, p.r + 0.5 * mm * s)), true), pts = curve.getSpacedPoints(96).slice(0, 96); j.put('finger4-1.R', { metal: [0, PI].map((side) => tube(pts.map((p, i) => { const a = i / 96 * PI * 2 * 9 + side; return p.clone().addScaledVector(p.clone().sub(g.mid).normalize(), cos(a) * 0.6 * mm * s).addScaledVector(g.axis, sin(a) * 0.6 * mm * s); }), 0.75 * mm * s, true, 200)) }); }],
]);

add('nose', 'nose', [
  ['o_ring', 'Small nose ring', (j) => j.nath(0.0052, 0)],
  ['o_bridal', 'Large bridal nath', (j) => j.nath(0.0135, 9)],
  ['o_flower', 'Flower nose pin', (j) => j.nosepin((sets, at, s) => new Pen(sets, at.clone().scale(V(s, s, s)), s).flower(2.6 * mm, 6))],
]);
add('forehead', 'forehead', [
  ['f_moon', 'Crescent tikka', (j) => j.tikka((sets, at, s) => { const p = new Pen(sets, at.clone().scale(V(s, s, s)), s); p.stone(2.2 * mm, 0, 0, 'gem', 1.6 * mm).move(0, 8.6 * mm, 2.4 * mm).shape(bowl, 7.4 * mm, 0, 0, 'metal', 1.4 * mm); p.stone(1.7 * mm, 0, 6.6 * mm, 'gem', 2.4 * mm); for (let i = 0; i < 7; i++) { const a = PI * (0.1 + 0.8 * i / 6); p.pearl(1.2 * mm, cos(a) * 8.8 * mm, (8.6 + sin(a) * 8.8) * mm, 0.8 * mm).stone(0.7 * mm, cos(a) * 6 * mm, (8.6 + sin(a) * 6) * mm, 'clear', 3 * mm); } })],
  ['f_drop', 'Teardrop tikka', (j) => j.tikka((sets, at, s) => new Pen(sets, at.clone().scale(V(s, s, s)), s).halo(4.6 * mm, 12, 0.9 * mm).drop(3.2 * mm, 10 * mm, 0, 6.5 * mm))],
  ['f_pearl', 'Pearl tikka', (j) => j.tikka((sets, at, s) => { const p = new Pen(sets, at.clone().scale(V(s, s, s)), s).flower(6 * mm, 8, 'pearl', 'gem'); p.pearl(2.4 * mm, 0, 9 * mm); })],
]);
add('ankles', 'ankles', [
  ['a_chain', 'Fine anklet with a charm', (j) => { const s = j.s, sets = {}, { g, curve } = j.ankle('R'); wire(curve, 'fine', sets, s); j.around({ g, curve }, curve.getLength() / 3, (at, i) => { penOn(sets, at, s).move(0, 4 * mm)[i ? 'pearl' : 'stone'](1.8 * mm); }); j.put('lowerleg02.R', sets); }],
  ['a_beads', 'Beaded anklets', (j) => { const s = j.s; for (const k of ['L', 'R']) { const sets = {}, a = j.ankle(k, 0.0024); j.around(a, 4.6 * mm * s, (at, i) => new Pen(sets, at.clone().scale(V(s, s, s)), s).bead(i % 4 ? 'gem' : 'metal', 2.2 * mm)); j.put(`lowerleg02.${k}`, sets); } }],
  ['a_bridal', 'Bridal payal', (j) => { const s = j.s; for (const k of ['L', 'R']) { const sets = {}, a = j.ankle(k, 0.0018); wire(a.curve, 'cable', sets, s); j.around(a, 8.4 * mm * s, (at, i) => { const p = penOn(sets, at, s).stone(1.7 * mm); p.hang(3 * mm, 0, 1.4 * mm).bead('metal', 1.9 * mm, 0, 5.6 * mm); }); j.put(`lowerleg02.${k}`, sets); } }],
]);

export const JEWELS = list;
