// Moving cloth: skirts, coat tails, sleeves, hems and long hair swing, hang and catch the wind.
//
// A coarse net of points is simulated (extended position based dynamics) and the garment follows it.
// Everything is written back in the resting space of the skeleton, so normal skinning, shadows,
// jewelry and the .glb export keep working, and cloth that has come to rest costs nothing.

const TAU = Math.PI * 2;
const GARMENT = /^(outfit|top|bottom|dress|scarf|cape|shawl|drape|dupatta)/;
const TWO_LEGS = /^(c_shorts|c_salwar|c_toigo_suit_with_jacket_and_bowtie|female_casualsuit02)$/; // short or wide legs that look like a skirt to the test below
const MAX_POINTS = 850; // simulated points in one garment
const SUBSTEPS = 4;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const WINDS = { off: 0, light: 1.8, strong: 4.2 };

// ---------------------------------------------------------------- the body, as something to bump into

const SLICES = 14, TURNS = 24;
const PARTS = [ // name, bone it moves with, from joint, to joint, bones whose skin it covers
  ['pelvis', 'root', 'root', 'spine04', /^(root|pelvis|spine05)/],
  ['torso', 'spine03', 'spine04', 'neck01', /^(spine0[1-4]|clavicle|shoulder)/],
  ['thigh.L', 'upperleg01.L', 'upperleg01.L', 'lowerleg01.L', /^upperleg.*L$/],
  ['thigh.R', 'upperleg01.R', 'upperleg01.R', 'lowerleg01.R', /^upperleg.*R$/],
  ['shin.L', 'lowerleg01.L', 'lowerleg01.L', 'foot.L', /^lowerleg.*L$/],
  ['shin.R', 'lowerleg01.R', 'lowerleg01.R', 'foot.R', /^lowerleg.*R$/],
  ['arm.L', 'upperarm01.L', 'upperarm01.L', 'lowerarm01.L', /^upperarm.*L$/],
  ['arm.R', 'upperarm01.R', 'upperarm01.R', 'lowerarm01.R', /^upperarm.*R$/],
  ['fore.L', 'lowerarm01.L', 'lowerarm01.L', 'wrist.L', /^lowerarm.*L$/],
  ['fore.R', 'lowerarm01.R', 'lowerarm01.R', 'wrist.R', /^lowerarm.*R$/],
  ['head', 'head', 'head', null, /^(head|neck0[23]|eye)/],
];
const P = Object.fromEntries(PARTS.map((p, i) => [p[0], i]));

// How far the skin is from the middle of each limb, in every direction and at every height.
class BodyPart {
  constructor(human, [name, bone, from, to, skin], owner) {
    const names = human.bones.map((b) => b.name), at = (n) => human.joints[names.indexOf(n)];
    this.name = name;
    this.bone = names.indexOf(bone);
    const a = at(from).clone(), b = to ? at(to).clone() : a.clone();
    if (!to) b.y += 0.2 * (human.height / 1.75);
    this.a = a;
    const u = b.clone().sub(a);
    const mine = names.map((n) => skin.test(n)), F = human.fine, n = owner.length;
    // Reach past the joints a little, so no gap opens at a bent knee.
    let len = u.length();
    u.divideScalar(len);
    a.addScaledVector(u, -0.12 * len); len *= 1.24;
    const e1 = u.clone().set(1, 0, 0).addScaledVector(u, -u.x).normalize(), e2 = u.clone().cross(e1);
    this.f = [a.x, a.y, a.z, u.x, u.y, u.z, e1.x, e1.y, e1.z, e2.x, e2.y, e2.z];
    this.len = len;
    const R = this.radius = new Float32Array((SLICES + 1) * TURNS);
    for (let v = 0; v < n; v++) {
      if (!mine[owner[v]]) continue;
      const x = F[v * 3] * 0.1 - a.x, y = F[v * 3 + 1] * 0.1 - a.y, z = F[v * 3 + 2] * 0.1 - a.z;
      const t = (x * u.x + y * u.y + z * u.z) / len;
      if (t < -0.05 || t > 1.05) continue;
      const c = x * e1.x + y * e1.y + z * e1.z, s = x * e2.x + y * e2.y + z * e2.z, r = Math.hypot(c, s);
      const k = Math.round(clamp(t) * SLICES) * TURNS + Math.round((Math.atan2(s, c) / TAU + 1) * TURNS) % TURNS;
      if (r > R[k]) R[k] = r;
    }
    // Fill directions with no skin of their own from the ones beside them.
    for (let pass = 0; pass < TURNS; pass++) {
      let holes = 0;
      const from = R.slice();
      for (let i = 0; i <= SLICES; i++) for (let j = 0; j < TURNS; j++) {
        const k = i * TURNS + j;
        if (from[k]) continue;
        holes++;
        let sum = 0, c = 0;
        for (const q of [i * TURNS + (j + 1) % TURNS, i * TURNS + (j + TURNS - 1) % TURNS, i ? k - TURNS : -1, i < SLICES ? k + TURNS : -1]) if (q >= 0 && from[q]) { sum += from[q]; c++; }
        if (c) R[k] = sum / c;
      }
      if (!holes) break;
    }
    this.most = 0;
    for (const r of R) if (r > this.most) this.most = r;
  }

  // The middle distance from the bone to the skin at a height of the resting body.
  girth(y) {
    const f = this.f, i = Math.round(clamp((y - f[1]) / (f[4] * this.len || 1)) * SLICES) * TURNS;
    let sum = 0;
    for (let k = 0; k < TURNS; k++) sum += this.radius[i + k];
    return sum / TURNS;
  }

  // Distance outside the skin for a point in resting space. Fills "out" with the way outward.
  gap(x, y, z, limit, out) {
    const f = this.f;
    x -= f[0]; y -= f[1]; z -= f[2];
    const t = (x * f[3] + y * f[4] + z * f[5]) / this.len;
    if (t < 0 || t > 1) return 9;
    const c = x * f[6] + y * f[7] + z * f[8], s = x * f[9] + y * f[10] + z * f[11], r2 = c * c + s * s;
    if (r2 > (this.most + limit) * (this.most + limit)) return 9;
    const r = Math.sqrt(r2) || 1e-6, R = this.radius;
    const i = Math.min(SLICES - 1, t * SLICES | 0), ft = t * SLICES - i;
    const g = (Math.atan2(s, c) / TAU + 1) * TURNS, j = g | 0, fj = g - j, j0 = j % TURNS, j1 = (j + 1) % TURNS, k = i * TURNS;
    const a = R[k + j0] + (R[k + j1] - R[k + j0]) * fj, b = R[k + TURNS + j0] + (R[k + TURNS + j1] - R[k + TURNS + j0]) * fj;
    if (out) { const p = c / r, q = s / r; out[0] = f[6] * p + f[9] * q; out[1] = f[7] * p + f[10] * q; out[2] = f[8] * p + f[11] * q; }
    return r - (a + (b - a) * ft);
  }
}

function skinOwners(human) {
  const I = human.assets.body.get('skinIndex'), W = human.assets.body.get('skinWeight'), n = human.fine.length / 3;
  const own = new Uint8Array(n);
  for (let v = 0; v < n; v++) { let best = 0; for (let k = 1; k < 4; k++) if (W[v * 4 + k] > W[v * 4 + best]) best = k; own[v] = I[v * 4 + best]; }
  return own;
}
const owners = new WeakMap();

// ---------------------------------------------------------------- where a garment is loose

// Returns how far (in metres) each point may travel from where plain skinning would put it.
function looseness(sim, item, rest, bone, given, V, T) {
  const { human, parts } = sim, n = rest.length / 3, names = human.bones.map((b) => b.name);
  const y = (name) => human.joints[names.indexOf(name)].y;
  const scale = human.height / 1.75, hip = y('upperleg01.L'), knee = y('lowerleg01.L');
  const reach = new Float32Array(n), kind = new Uint8Array(n); // 1 skirt, 2 trouser, 3 hem, 4 sleeve, 5 hair
  const isHair = item.slot === 'hair';
  const gapTo = (i, list) => { let g = 9; for (const p of list) g = Math.min(g, parts[p].gap(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2], 1)); return g; };
  if (isHair) {
    const chin = y('head') + 0.01 * scale;
    let low = 9;
    for (let i = 0; i < n; i++) low = Math.min(low, rest[i * 3 + 1]);
    if (!given && low > chin - 0.06 * scale) return null; // short hair stays put
    for (let i = 0; i < n; i++) {
      const f = given ? given[i] : smooth(chin + 0.05 * scale - rest[i * 3 + 1], 0, 0.16 * scale);
      reach[i] = f * clamp(0.02 + 0.3 * (chin + 0.1 - rest[i * 3 + 1]), 0.01, 0.12) * scale; kind[i] = 5;
    }
    return { reach, kind };
  }
  let low = 9;
  const arm = names.map((b) => /^(shoulder|upperarm|lowerarm|wrist|finger)/.test(b));
  const legs = names.map((b) => /^(upperleg|lowerleg|foot|toe)/.test(b));
  // Pieces sewn into one garment are told apart: a piece with cloth between the legs down to its hem is a skirt.
  const up = Int32Array.from({ length: n }, (_, i) => i), top = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < T.length; t += 3) { const a = top(V[T[t]]); up[top(V[T[t + 1]])] = a; up[top(V[T[t + 2]])] = a; }
  const pieces = new Map();
  for (let i = 0; i < n; i++) {
    if (arm[bone[i]]) continue;
    const h = rest[i * 3 + 1], k = top(i), p = pieces.get(k) ?? { low: 9, middle: 9, count: 0 };
    low = Math.min(low, h); p.low = Math.min(p.low, h); p.count++;
    if (Math.abs(rest[i * 3]) < 0.02 * scale && !legs[bone[i]]) p.middle = Math.min(p.middle, h);
    pieces.set(k, p);
  }
  // Two trouser legs can touch in the middle, so only cloth that runs from one leg to the other counts there.
  const left = names.map((b) => /L$/.test(b));
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = V[T[t + k]], b = V[T[t + (k + 1) % 3]];
    if (!legs[bone[a]] || !legs[bone[b]] || left[bone[a]] === left[bone[b]]) continue;
    const p = pieces.get(top(a)); p.middle = Math.min(p.middle, Math.max(rest[a * 3 + 1], rest[b * 3 + 1]));
  }
  for (const p of pieces.values()) p.skirt = !TWO_LEGS.test(item.id) && p.count > 30 && (p.middle < hip - 0.22 * scale || (p.middle < hip - 0.1 * scale && p.low > p.middle - 0.08 * scale));
  const skirt = [...pieces.values()].some((p) => p.skirt), trousers = [...pieces.values()].some((p) => !p.skirt && p.count > 60 && p.low < knee);
  const shirt = !skirt && low > hip - 0.45 * scale && item.slot !== 'bottom';
  for (let i = 0; i < n; i++) {
    const h = rest[i * 3 + 1];
    if (arm[bone[i]]) {
      const side = rest[i * 3] > 0 ? 'L' : 'R', g = gapTo(i, [P[`arm.${side}`], P[`fore.${side}`]]);
      if (g > 2) continue;
      const f = given ? given[i] : smooth(g, 0.02 * scale, 0.055 * scale);
      reach[i] = f * clamp(g * 1.5, 0.006, 0.16); kind[i] = 4;
      continue;
    }
    const piece = pieces.get(top(i));
    if (piece.skirt || (skirt && piece.count <= 60)) {
      const below = hip + 0.06 * scale - h;
      const g = gapTo(i, [P.pelvis, P['thigh.L'], P['thigh.R'], P['shin.L'], P['shin.R']]);
      const wide = smooth(below, 0, 0.16 * scale) * (0.35 + 0.65 * smooth(Math.min(g, 1), 0.004, 0.03 * scale));
      const f = given ? given[i] : wide;
      reach[i] = f * clamp(below * 0.62, 0.006, 0.42 * scale); kind[i] = 1;
    } else if (shirt) {
      const g = gapTo(i, [P.pelvis, P['thigh.L'], P['thigh.R'], P.torso]);
      const f = given ? given[i] : smooth(low + 0.2 * scale - h, 0, 0.14 * scale) * smooth(Math.min(g, 1), 0.003, 0.018);
      reach[i] = f * clamp(Math.min(g, 0.08) * 0.8 + 0.12 * Math.max(0, hip - h), 0.004, 0.06); kind[i] = 3;
    } else if (legs[bone[i]]) {
      const side = rest[i * 3] > 0 ? 'L' : 'R', g = gapTo(i, [P[`thigh.${side}`], P[`shin.${side}`]]);
      const f = given ? given[i] : smooth(hip - 0.1 * scale - h, 0, 0.35 * scale) * smooth(Math.min(g, 1), 0.006, 0.03);
      reach[i] = f * clamp(Math.min(g, 0.1) * 0.25, 0.002, 0.014); kind[i] = 2; // trouser legs keep their cut and only stir
    } else if (given) { reach[i] = given[i] * 0.1; kind[i] = 3; } else if (low < knee) {
      // a jacket worn with trousers in one piece: its hem moves a little
      const g = gapTo(i, [P.pelvis, P.torso]);
      reach[i] = smooth(hip + 0.1 * scale - h, 0, 0.12 * scale) * smooth(Math.min(g, 1), 0.012, 0.035) * 0.018; kind[i] = 3;
    }
  }
  return { reach, kind, skirt, trousers };
}

// ---------------------------------------------------------------- the coarse net

// Groups neighbouring points of the garment. Inner and outer layers fall in one group, so they can never swap.
function cluster(rest, side, count, want) {
  const n = rest.length / 3, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n * 3; i++) { const k = i % 3, v = rest[i]; if (v < low[k]) low[k] = v; if (v > high[k]) high[k] = v; }
  const seeds = new Int32Array(want + 1), after = new Int32Array(want + 1);
  let r = 0.012;
  for (let attempt = 0; attempt < 14; attempt++, r *= 1.16) {
    // A box of cells as wide as the groups; each cell holds a chain of the groups that start in it.
    const [ox, oy, oz] = low.map((v) => Math.floor(v / r) - 1), [sx, sy, sz] = high.map((v, k) => Math.floor(v / r) + 2 - (Math.floor(low[k] / r) - 1));
    const first = new Int32Array(sx * sy * sz).fill(-1);
    const near = (x, y, z, kind) => {
      const cx = Math.floor(x / r) - ox, cy = Math.floor(y / r) - oy, cz = Math.floor(z / r) - oz;
      let best = -1, d = r * r;
      for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) for (let o = (a * sy + b) * sz + cz - 1, c = 0; c < 3; c++, o++) for (let s = first[o]; s >= 0; s = after[s]) {
        const j = seeds[s] * 3;
        if (side[seeds[s]] !== kind) continue;
        const ex = rest[j] - x, ey = rest[j + 1] - y, ez = rest[j + 2] - z, q = ex * ex + ey * ey + ez * ez;
        if (q < d) { d = q; best = s; }
      }
      return best;
    };
    let made = 0, i = 0;
    for (; i < n && made <= want; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2];
      if (near(x, y, z, side[i]) >= 0) continue;
      const o = ((Math.floor(x / r) - ox) * sy + Math.floor(y / r) - oy) * sz + Math.floor(z / r) - oz;
      seeds[made] = i; after[made] = first[o]; first[o] = made++;
    }
    if (made > want) continue;
    const of = new Int32Array(n);
    for (let j = 0; j < n; j++) of[j] = near(rest[j * 3], rest[j * 3 + 1], rest[j * 3 + 2], side[j]);
    return { of, count: made, r };
  }
  return null;
}

const plans = new WeakMap(), grownPlans = new WeakMap();
const PLAN = ['skirt', 'trousers', 'list', 'of', 'members', 'count', 'kind', 'ea', 'eb', 'ek', 'tris', 'pi', 'pw', 'fi', 'fw', 'fineOn', 'gi', 'gw', 'slots', 'ft', 'still', 'm', 'free', 'on', 'anchor', 'via', 'chain'];

class Garment {
  constructor(sim, item) {
    this.sim = sim; this.item = item;
    const { human } = sim, get = human.assets.items.get, id = item.id;
    this.vertex = get(`${id}.vertex`); this.tri = get(`${id}.tri`);
    if (!item.mesh?.isSkinnedMesh || !this.vertex) return;
    const geo = item.mesh.geometry, pos = geo.attributes.position.array;
    const n = this.n = get(`${id}.offset`).length / 3;
    // A garment that was already moving goes back to its resting shape first.
    if (item.cloth?.moved) human.fit(item);
    const rest = this.rest = new Float32Array(n * 3);
    for (let i = 0; i < this.vertex.length; i++) for (let k = 0; k < 3; k++) rest[this.vertex[i] * 3 + k] = pos[i * 3 + k];
    item.rest = pos.slice(); // the untouched shape, for anything that measures the clothes

    this.hair = item.slot === 'hair';
    // Clothes are known by name. Hair can grow again with another length, so it is known by its own triangles.
    const known = human.item(id).cards ? grownPlans : plans.get(human.assets) ?? new Map(), key = known === grownPlans ? this.tri : id;
    if (known !== grownPlans) plans.set(human.assets, known);
    const plan = known.get(key);
    if (plan === null) return;
    if (!plan) { known.set(key, null); if (!this.plan(rest)) return; known.set(key, Object.fromEntries(PLAN.map((k) => [k, this[k]]))); } else Object.assign(this, plan);
    this.fitTo(rest);
  }

  // Works out the net and its threads. Done once for a garment, then reused for every body shape.
  plan(rest) {
    const { sim, item, n } = this, { human } = sim, get = human.assets.items.get, id = item.id, geo = item.mesh.geometry;
    const SI = get(`${id}.skinIndex`), SW = get(`${id}.skinWeight`), bone = new Uint8Array(n);
    for (let v = 0; v < n; v++) { let b = 0; for (let k = 1; k < 4; k++) if (SW[v * 4 + k] > SW[v * 4 + b]) b = k; bone[v] = SI[v * 4 + b]; }
    let given = get(`${id}.free`);
    if (given) given = Float32Array.from(given, given instanceof Uint8Array ? (x) => x / 255 : (x) => x);
    if (given && given.length !== n) given = null;
    const loose = looseness(sim, item, rest, bone, given, this.vertex, this.tri);
    if (!loose) return false;
    const { reach, kind } = loose;
    let most = 0;
    for (const r of reach) most = Math.max(most, r);
    if (most < 0.004) return;
    this.skirt = !!loose.skirt; this.trousers = !!loose.trousers;

    // The part that moves, with a border of fixed points around it.
    const T = this.tri, V = this.vertex, on = new Uint8Array(n);
    for (let v = 0; v < n; v++) on[v] = reach[v] > 0.0015 ? 1 : 0;
    const used = on.slice();
    for (let ring = 0; ring < 2; ring++) {
      const now = used.slice();
      for (let t = 0; t < T.length; t += 3) { const a = V[T[t]], b = V[T[t + 1]], c = V[T[t + 2]]; if (now[a] || now[b] || now[c]) used[a] = used[b] = used[c] = 1; }
    }
    const list = []; for (let v = 0; v < n; v++) if (used[v]) list.push(v);
    this.list = Int32Array.from(list);
    const m = list.length, index = new Int32Array(n).fill(-1);
    list.forEach((v, i) => { index[v] = i; });
    const R = new Float32Array(m * 3), side = new Uint8Array(m);
    list.forEach((v, i) => {
      for (let k = 0; k < 3; k++) R[i * 3 + k] = rest[v * 3 + k];
      side[i] = kind[v] === 1 || kind[v] === 5 || kind[v] === 3 ? 0 : (rest[v * 3] > 0 ? 1 : 2) + (kind[v] === 4 ? 2 : 0);
    });
    const net = cluster(R, side, m, MAX_POINTS);
    if (!net) return;
    const { of, count: c } = net;
    this.count = c;

    const members = new Float32Array(c);
    this.of = of; this.members = members;
    const X0 = new Float32Array(c * 3), far = this.far = new Float32Array(c);
    const kinds = this.kind = new Uint8Array(c), names = human.bones.length;
    const pinned = new Uint8Array(c), W = new Float32Array(c * names);
    list.forEach((v, i) => {
      const p = of[i]; members[p]++;
      for (let k = 0; k < 3; k++) X0[p * 3 + k] += R[i * 3 + k];
      far[p] += reach[v]; if (!on[v]) pinned[p]++;
      kinds[p] = kind[v] || kinds[p];
      for (let k = 0; k < 4; k++) W[p * names + SI[v * 4 + k]] += SW[v * 4 + k] / 255;
    });
    for (let p = 0; p < c; p++) {
      for (let k = 0; k < 3; k++) X0[p * 3 + k] /= members[p];
      far[p] /= members[p];
      if (pinned[p] > members[p] * 0.5) far[p] = 0;
      for (let b = 0; b < names; b++) W[p * names + b] /= members[p];
    }

    // Threads between groups.
    const edges = new Map(), tris = [], opposite = new Map(), seen = new Set();
    const E = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
    for (let t = 0; t < T.length; t += 3) {
      const i = index[V[T[t]]], j = index[V[T[t + 1]]], k = index[V[T[t + 2]]];
      if (i < 0 || j < 0 || k < 0) continue;
      const a = of[i], b = of[j], d = of[k];
      for (const [p, q, o] of [[a, b, d], [b, d, a], [d, a, b]]) if (p !== q) {
        const key = E(p, q); edges.set(key, 1);
        if (o !== p && o !== q) { const was = opposite.get(key); if (was === undefined) opposite.set(key, o); else if (was >= 0 && was !== o) { edges.set(E(was, o), edges.get(E(was, o)) ?? 0); opposite.set(key, -1); } }
      }
      if (a !== b && b !== d && a !== d) { const lo = Math.min(a, b, d), hi = Math.max(a, b, d), s = (lo * 65536 + (a + b + d - lo - hi)) * 65536 + hi; if (!seen.has(s)) { seen.add(s); tris.push(a, b, d); } }
    }
    const near = Array.from({ length: c }, () => []);
    for (const [key, real] of edges) if (real) { const a = Math.floor(key / 65536), b = key % 65536; near[a].push(b); near[b].push(a); }
    const dist = (a, b) => Math.hypot(X0[a * 3] - X0[b * 3], X0[a * 3 + 1] - X0[b * 3 + 1], X0[a * 3 + 2] - X0[b * 3 + 2]);

    // Longest thread from each point back to where the garment is held.
    const away = new Float32Array(c).fill(Infinity), anchor = new Int32Array(c).fill(-1), back = new Int32Array(c).fill(-1), queue = [];
    for (let p = 0; p < c; p++) if (!far[p]) { away[p] = 0; anchor[p] = p; queue.push(p); }
    for (let q = 0; q < queue.length; q++) { // relaxes until settled; the net is small
      const a = queue[q];
      for (const b of near[a]) { const d = away[a] + dist(a, b); if (d < away[b] - 1e-6) { away[b] = d; anchor[b] = anchor[a]; back[b] = a; queue.push(b); } }
      if (queue.length > 200000) break;
    }
    for (let p = 0; p < c; p++) if (anchor[p] < 0) { far[p] = 0; away[p] = 0; anchor[p] = p; }
    this.anchor = anchor; this.via = back; this.chain = Int32Array.from({ length: c }, (_, i) => i).sort((a, b) => away[a] - away[b]);
    const order = [...edges.entries()].map(([key, real]) => [Math.floor(key / 65536), key % 65536, real]).filter(([a, b]) => far[a] || far[b])
      .sort((x, y) => Math.min(away[x[0]], away[x[1]]) - Math.min(away[y[0]], away[y[1]]));
    this.ea = Int32Array.from(order, (e) => e[0]); this.eb = Int32Array.from(order, (e) => e[1]);
    const stiffBend = this.hair ? 0.5 : 0.05;
    this.ek = Float32Array.from(order, (e) => (e[2] ? 1 : stiffBend));
    this.tris = Int32Array.from(tris);
    // Skinning that changes gently across the garment, so a skirt spans two moving legs without tearing.
    let now = W;
    const mix = new Float32Array(c);
    for (let p = 0; p < c; p++) mix[p] = kinds[p] === 1 ? smooth(far[p], 0, 0.05) : kinds[p] === 5 ? 0.3 * Math.min(1, far[p] * 30) : 0;
    if (this.skirt || this.hair) {
      for (let pass = 0; pass < 14; pass++) {
        const next = now.slice();
        for (let p = 0; p < c; p++) {
          if (!mix[p] || !near[p].length) continue;
          for (let b = 0; b < names; b++) { let s = 0; for (const q of near[p]) s += now[q * names + b]; next[p * names + b] += (s / near[p].length - next[p * names + b]) * 0.7 * mix[p]; }
        }
        now = next;
      }
      const root = human.bones.findIndex((b) => b.name === 'root');
      if (this.skirt) for (let p = 0; p < c; p++) if (mix[p]) { const k = 0.4 * mix[p]; for (let b = 0; b < names; b++) now[p * names + b] *= 1 - k; now[p * names + root] += k; }
    }
    const best = (get4, out, w, i) => {
      const top = [];
      for (let b = 0; b < names; b++) { const v = get4(b); if (v > 0.003) top.push([v, b]); }
      top.sort((x, y) => y[0] - x[0]); top.length = Math.min(4, top.length);
      const sum = top.reduce((s, t) => s + t[0], 0) || 1;
      for (let k = 0; k < 4; k++) { out[i * 4 + k] = top[k]?.[1] ?? 0; w[i * 4 + k] = (top[k]?.[0] ?? 0) / sum; }
    };
    this.pi = new Uint8Array(c * 4); this.pw = new Float32Array(c * 4);
    for (let p = 0; p < c; p++) best((b) => now[p * names + b], this.pi, this.pw, p);

    // How each point of the real garment follows the net.
    // This runs for every strand point (up to 100,000 of them), so it makes no arrays on the way.
    const exact = c === m;
    const fi = this.fi = new Int32Array(m * 4), fw = this.fw = new Float32Array(m * 4);
    const fineI = new Uint8Array(m * 4), fineW = new Float32Array(m * 4);
    const rings = new Array(c), bonesOf = new Array(c); // two rings of neighbours, and the bones that hold each point
    const ringOf = (p) => { const s = new Set([p, ...near[p]]); for (const q of near[p]) for (const r of near[q]) s.add(r); return rings[p] = Int32Array.from(s); };
    const holds = (p) => { const s = []; for (let b = 0; b < names; b++) if (now[p * names + b]) s.push(b); return bonesOf[p] = s; };
    const nd = new Float64Array(5), nq = new Int32Array(5), raw = new Float32Array(names), told = new Int32Array(names), topB = new Int32Array(4), topV = new Float64Array(4);
    for (let i = 0; i < m; i++) {
      const own = of[i], v = list[i];
      let got = 0, sum = 0;
      if (exact) { nq[0] = own; nd[0] = sum = 1; got = 1; } else {
        const x = R[i * 3], y = R[i * 3 + 1], z = R[i * 3 + 2], around = rings[own] ?? ringOf(own);
        for (let j = 0; j < around.length; j++) { // the five nearest, closest first
          const q = around[j], a = X0[q * 3] - x, b = X0[q * 3 + 1] - y, e = X0[q * 3 + 2] - z, d = a * a + b * b + e * e;
          if (got === 5 && d >= nd[4]) continue;
          let k = got < 5 ? got++ : 4;
          for (; k && nd[k - 1] > d; k--) { nd[k] = nd[k - 1]; nq[k] = nq[k - 1]; }
          nd[k] = d; nq[k] = q;
        }
        const edge = (Math.sqrt(nd[got - 1]) || net.r) * 1.05 + 1e-6;
        got = Math.min(4, got);
        for (let k = 0; k < got; k++) { const w = Math.max(1e-4, (1 - Math.min(1, nd[k] / (edge * edge))) ** 2); nd[k] = w; sum += w; }
      }
      let blend = 0;
      for (let k = 0; k < 4; k++) {
        const w = k < got ? nd[k] / sum : 0;
        fi[i * 4 + k] = k < got ? nq[k] : own; fw[i * 4 + k] = w;
        if (w) blend += w * mix[nq[k]];
      }
      blend *= on[v];
      if (blend > 0.001) {
        let n = 0;
        const add = (b, w) => { if (!raw[b]) told[n++] = b; raw[b] += w; };
        for (let k = 0; k < 4; k++) if (SW[v * 4 + k]) add(SI[v * 4 + k], (1 - blend) * SW[v * 4 + k] / 255);
        for (let k = 0; k < got; k++) { const q = nq[k], w = blend * nd[k] / sum; for (const b of bonesOf[q] ?? holds(q)) add(b, w * now[q * names + b]); }
        topV.fill(0); topB.fill(0);
        for (let j = 0; j < n; j++) {
          const b = told[j], w = raw[b]; raw[b] = 0;
          if (!(w > 0.003)) continue;
          let k = 4;
          while (k && (topV[k - 1] < w || (topV[k - 1] === w && topB[k - 1] > b))) k--;
          for (let l = 3; l > k; l--) { topV[l] = topV[l - 1]; topB[l] = topB[l - 1]; }
          if (k < 4) { topV[k] = w; topB[k] = b; }
        }
        const all = topV[0] + topV[1] + topV[2] + topV[3] || 1;
        for (let k = 0; k < 4; k++) { fineI[i * 4 + k] = topB[k]; fineW[i * 4 + k] = topV[k] / all; }
      } else for (let k = 0; k < 4; k++) { fineI[i * 4 + k] = SI[v * 4 + k]; fineW[i * 4 + k] = SW[v * 4 + k] / 255; }
    }
    this.fineOn = Float32Array.from(list, (v) => on[v] ? smooth(reach[v], 0.0005, 0.008) : 0);
    // The drawn mesh gets the gentler skinning too.
    const gi = this.gi = geo.attributes.skinIndex.array.slice(), gw = this.gw = geo.attributes.skinWeight.array.slice(), slots = [];
    for (let i = 0; i < V.length; i++) {
      const f = index[V[i]];
      if (f < 0) continue;
      slots.push(i, f);
      let left = 255;
      for (let k = 3; k >= 0; k--) { gi[i * 4 + k] = fineI[f * 4 + k]; const w = k ? Math.round(fineW[f * 4 + k] * 255) : left; gw[i * 4 + k] = w; left -= w; }
    }
    // both edges of a lock of hair follow the same bones: single hairs are drawn between them, and would become ribbons
    if (this.hair && geo.attributes.fibre) for (let i = 0; i < V.length - 1; i += 2) for (let k = 0; k < 4; k++) { gi[i * 4 + 4 + k] = gi[i * 4 + k]; gw[i * 4 + 4 + k] = gw[i * 4 + k]; }
    this.slots = Int32Array.from(slots);
    const tt = [], still = []; // triangles that move, and still ones beside them
    for (let t = 0; t < T.length; t += 3) {
      const a = index[V[T[t]]], b = index[V[T[t + 1]]], d = index[V[T[t + 2]]];
      if (a >= 0 && b >= 0 && d >= 0) tt.push(a, b, d); else for (const q of [a, b, d]) if (q >= 0) still.push(V[T[t]], V[T[t + 1]], V[T[t + 2]], q);
    }
    this.ft = Int32Array.from(tt); this.still = Int32Array.from(still); this.m = m; this.free = far; this.on = on;
    return true;
  }

  // Fits the net to the garment as it lies on this body.
  fitTo(rest) {
    const { sim, item, list, of, members, count: c, m, free: far, kind: kinds, ea, eb, tris, slots, still } = this, { human } = sim;
    const geo = item.mesh.geometry, size = human.height / 1.75, y = (name) => human.joints[human.bones.findIndex((b) => b.name === name)].y;
    geo.attributes.skinIndex.array.set(this.gi); geo.attributes.skinWeight.array.set(this.gw);
    geo.attributes.skinIndex.needsUpdate = geo.attributes.skinWeight.needsUpdate = true;
    geo.attributes.position.usage = geo.attributes.normal.usage = 35048; // redrawn often
    const X0 = this.x0 = new Float32Array(c * 3), R = this.fr = new Float32Array(m * 3);
    let low = 9;
    for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) { const v = R[i * 3 + k] = rest[list[i] * 3 + k]; X0[of[i] * 3 + k] += v / members[of[i]]; if (k === 1 && v < low) low = v; }
    const length = (a, b) => Math.hypot(X0[a * 3] - X0[b * 3], X0[a * 3 + 1] - X0[b * 3 + 1], X0[a * 3 + 2] - X0[b * 3 + 2]);
    this.el = Float32Array.from(ea, (a, e) => length(a, eb[e]));
    this.away = this.paths(length);
    const area = new Float32Array(c);
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, d] = [tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3];
      const s = cross(X0, a, b, d) / 6;
      area[tris[t]] += s; area[tris[t + 1]] += s; area[tris[t + 2]] += s;
    }
    this.light = Float32Array.from(area, (a) => 1 / (Math.max(a, 2e-5) * (this.hair ? 0.7 : 0.2))); // 1 / mass

    this.fp = R.slice(); this.fnrm = new Float32Array(m * 3); this.nb = new Float32Array(m * 3);
    for (let t = 0; t < still.length; t += 4) facet(rest, still[t] * 3, still[t + 1] * 3, still[t + 2] * 3, this.nb, still[t + 3] * 3);

    // Which limbs each point can touch, and how close it already sits to them.
    const touch = [], start = [0], keep = [];
    const over = this.trousers || (item.slot !== 'bottom' && human.worn.has('bottom')); // worn over trousers
    const legs = [P.pelvis, P['thigh.L'], P['thigh.R'], P['shin.L'], P['shin.R']];
    for (let p = 0; p < c; p++) {
      if (far[p]) {
        const s = X0[p * 3] > 0 ? 'L' : 'R', k = kinds[p];
        const set = k === 1 ? legs : k === 2 ? [P[`thigh.${s}`], P[`shin.${s}`]] : k === 4 ? [P[`arm.${s}`], P[`fore.${s}`]] : k === 5 ? [P.head, P.torso, P[`arm.${s}`]] : [P.pelvis, P.torso, P['thigh.L'], P['thigh.R']];
        const room = k === 3 ? 0.03 : k === 5 ? 0.012 : k === 1 ? (over ? 0.03 : 0.011) : 0.008;
        for (const q of set) { const g = sim.parts[q].gap(X0[p * 3], X0[p * 3 + 1], X0[p * 3 + 2], 0.5); touch.push(q); keep.push(g < 8 ? Math.max(Math.min(g * 0.9, room), -0.03) : room * 0.7); }
      }
      start.push(touch.length);
    }
    this.touch = Int32Array.from(touch); this.keep = Float32Array.from(keep); this.start = Int32Array.from(start);

    // A skirt can fly up only so far that it still covers the person.
    this.lift = new Float32Array(c).fill(9);
    const cover = Math.max(y('lowerleg01.L') - 0.04 * size, 0) - low; // long skirts stay below the knee, short ones hardly rise
    if (this.skirt) for (let p = 0; p < c; p++) if (kinds[p] === 1) this.lift[p] = clamp(cover, 0.012, 0.18) * smooth(far[p], 0, 0.25) + 0.004;

    this.legRoom(sim, X0, c, kinds);

    this.x = new Float32Array(c * 3); this.v = new Float32Array(c * 3); this.q = new Float32Array(c * 3);
    this.goal = new Float32Array(c * 3); this.was = new Float32Array(c * 3); this.push = new Float32Array(c * 3);
    this.dx = new Float32Array(c * 3); // where the net is, in resting space, minus its resting place
    this.mat = new Float32Array(c * 12);
    this.pull = this.hair ? 0.05 : 0.0015;
    this.ready = true;
    item.cloth = this;
    this.probe = 0; this.stamp = NaN;
    for (let k = 0; k < slots.length; k += 2) if (this.on[list[slots[k + 1]]]) { this.probe = slots[k] * 3; break; }
    this.reset();
  }

  // A skirt goes round both legs. Each of its points keeps to its own side of them, so a fast leg
  // can never end up on the outside.
  legRoom(sim, X0, c, kinds) {
    this.side = null;
    if (!this.skirt) return;
    const rest = sim.legsAt(null), at = [0, 0];
    this.side = new Float32Array(c * 4); // which way is out (x, z), and the distance kept from each leg
    for (let p = 0; p < c; p++) {
      if (kinds[p] !== 1) continue;
      const x = X0[p * 3], y = X0[p * 3 + 1], z = X0[p * 3 + 2];
      let mx = 0, mz = 0;
      for (const s of [0, 1]) { legAt(rest, s, y, at); mx += at[0] / 2; mz += at[1] / 2; }
      const l = Math.hypot(x - mx, z - mz) || 1, dx = (x - mx) / l, dz = (z - mz) / l;
      this.side[p * 4] = dx; this.side[p * 4 + 1] = dz;
      for (const s of [0, 1]) {
        legAt(rest, s, y, at);
        const thigh = sim.parts[P[s ? 'thigh.R' : 'thigh.L']], shin = sim.parts[P[s ? 'shin.R' : 'shin.L']];
        this.side[p * 4 + 2 + s] = Math.min((x - at[0]) * dx + (z - at[1]) * dz - 0.002, 0.95 * (y > rest[s * 9 + 4] ? thigh : shin).girth(y));
      }
    }
  }

  // Length of cloth from each point back to where it is held.
  paths(length) {
    const out = new Float32Array(this.count);
    for (const p of this.chain) if (this.via[p] >= 0) out[p] = out[this.via[p]] + length(p, this.via[p]);
    return out;
  }

  // Places the net where plain skinning puts it.
  place(out) {
    const { pi, pw, x0, mat, count, sim: { palette: B } } = this;
    for (let p = 0; p < count; p++) {
      const m = p * 12;
      for (let k = 0; k < 12; k++) mat[m + k] = 0;
      for (let j = 0; j < 4; j++) { const w = pw[p * 4 + j]; if (!w) continue; const b = pi[p * 4 + j] * 12; for (let k = 0; k < 12; k++) mat[m + k] += w * B[b + k]; }
      const x = x0[p * 3], y = x0[p * 3 + 1], z = x0[p * 3 + 2];
      out[p * 3] = mat[m] * x + mat[m + 1] * y + mat[m + 2] * z + mat[m + 3];
      out[p * 3 + 1] = mat[m + 4] * x + mat[m + 5] * y + mat[m + 6] * z + mat[m + 7];
      out[p * 3 + 2] = mat[m + 8] * x + mat[m + 9] * y + mat[m + 10] * z + mat[m + 11];
    }
  }

  // True while the mesh holds a moved shape rather than the plain one.
  get moved() { return this.ready && this.stamp === this.item.mesh.geometry.attributes.position.array[this.probe]; }

  reset() {
    this.place(this.goal);
    this.x.set(this.goal); this.was.set(this.goal); this.v.fill(0); this.dx.fill(0);
    this.write();
  }

  // Carries on from wherever the cloth came to rest.
  resume() {
    this.place(this.goal);
    const { x, x0, dx, mat, goal, was } = this;
    was.set(goal);
    for (let p = 0; p < this.count; p++) {
      const a = p * 3, m = p * 12, u = x0[a] + dx[a], v = x0[a + 1] + dx[a + 1], w = x0[a + 2] + dx[a + 2];
      for (let k = 0; k < 3; k++) x[a + k] = mat[m + k * 4] * u + mat[m + k * 4 + 1] * v + mat[m + k * 4 + 2] * w + mat[m + k * 4 + 3];
    }
    this.v.fill(0);
  }

  forces(time) {
    const { tris, x, v, push, light, sim } = this, [wx, wy, wz] = sim.air, gust = sim.gust;
    push.fill(0);
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
      const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-9) continue;
      nx /= l; ny /= l; nz /= l;
      // ripples travel with the wind
      const g = gust ? 1 + 0.75 * Math.sin((x[a] * wx + x[a + 2] * wz) * -gust * 9 + x[a + 1] * 7 + time * 8.3) * Math.sin(x[a + 1] * 11 - x[a] * 5 + time * 5.1) : 0;
      const rx = wx * g - (v[a] + v[b] + v[c]) / 3, ry = wy * g - (v[a + 1] + v[b + 1] + v[c + 1]) / 3, rz = wz * g - (v[a + 2] + v[b + 2] + v[c + 2]) / 3;
      const s = nx * rx + ny * ry + nz * rz, f = l / 6 * s * (0.35 + 0.5 * Math.min(6, Math.abs(s)));
      for (const i of [a, b, c]) { const k = f * light[i / 3]; push[i] += nx * k; push[i + 1] += ny * k; push[i + 2] += nz * k; }
    }
    for (let i = 0; i < push.length; i++) push[i] = clamp(push[i], -40, 40);
  }

  step(dt, time) {
    this.was.set(this.goal);
    this.place(this.goal);
    this.forces(time);
    const { x, v, q, goal, was, push, free, ea, eb, el, ek, anchor, away, count, lift, touch, keep, start, sim, pull, kind } = this;
    const h = dt / SUBSTEPS, damp = Math.exp(-(this.hair ? 3.5 : 0.9) * h), floor = sim.human.ground + 0.004, out = [0, 0, 0];
    const kick = sim.kick, soft = this.hair ? 1 : 0.9;
    let speed = 0;
    for (let s = 1; s <= SUBSTEPS; s++) {
      const f = s / SUBSTEPS;
      for (let p = 0; p < count; p++) {
        const i = p * 3;
        if (!free[p]) { for (let k = i; k < i + 3; k++) x[k] = was[k] + (goal[k] - was[k]) * f; continue; }
        for (let k = i, j = 0; j < 3; k++, j++) {
          q[k] = x[k];
          v[k] = (v[k] + (push[k] + (j === 1 ? -9.81 : 0)) * h + (s === 1 ? kick[j] * Math.min(1, free[p] * 5) : 0)) * damp;
          x[k] += v[k] * h;
          x[k] += (was[k] + (goal[k] - was[k]) * f - x[k]) * pull;
        }
      }
      for (let e = 0; e < ea.length; e++) {
        const a = ea[e], b = eb[e], fa = free[a] ? 1 : 0, fb = free[b] ? 1 : 0, i = a * 3, j = b * 3;
        const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        let k = ek[e];
        const d = l - el[e];
        if (k === 1) k = d > 0 ? soft : 0.35; // cloth resists stretching much more than folding
        const c = k * d / (l * (fa + fb));
        if (fa) { x[i] += dx * c; x[i + 1] += dy * c; x[i + 2] += dz * c; }
        if (fb) { x[j] -= dx * c; x[j + 1] -= dy * c; x[j + 2] -= dz * c; }
      }
      const C = sim.blend(f), legs = this.side && sim.legsAt(C), at = SPOT;
      for (let p = 0; p < count; p++) {
        const r = free[p];
        if (!r) continue;
        const i = p * 3, o = anchor[p] * 3;
        let dx = x[i] - x[o], dy = x[i + 1] - x[o + 1], dz = x[i + 2] - x[o + 2], l = dx * dx + dy * dy + dz * dz, most = away[p] * 1.02;
        if (l > most * most) { l = most / Math.sqrt(l); x[i] = x[o] + dx * l; x[i + 1] = x[o + 1] + dy * l; x[i + 2] = x[o + 2] + dz * l; }
        const gx = was[i] + (goal[i] - was[i]) * f, gy = was[i + 1] + (goal[i + 1] - was[i + 1]) * f, gz = was[i + 2] + (goal[i + 2] - was[i + 2]) * f;
        dx = x[i] - gx; dy = x[i + 1] - gy; dz = x[i + 2] - gz; l = dx * dx + dy * dy + dz * dz;
        if (l > r * r) { l = r / Math.sqrt(l); dx *= l; dy *= l; dz *= l; x[i] = gx + dx; x[i + 1] = gy + dy; x[i + 2] = gz + dz; }
        if (dy > lift[p]) x[i + 1] = gy + lift[p];
        for (let t = start[p]; t < start[p + 1]; t++) {
          const part = sim.parts[touch[t]], m = touch[t] * 12;
          // into the limb's resting space (its matrix is a pure turn and shift)
          const ax = x[i] - C[m + 3], ay = x[i + 1] - C[m + 7], az = x[i + 2] - C[m + 11];
          const g = keep[t] - part.gap(C[m] * ax + C[m + 4] * ay + C[m + 8] * az, C[m + 1] * ax + C[m + 5] * ay + C[m + 9] * az, C[m + 2] * ax + C[m + 6] * ay + C[m + 10] * az, 0.02, out);
          if (g > 0) {
            x[i] += (C[m] * out[0] + C[m + 1] * out[1] + C[m + 2] * out[2]) * g;
            x[i + 1] += (C[m + 4] * out[0] + C[m + 5] * out[1] + C[m + 6] * out[2]) * g;
            x[i + 2] += (C[m + 8] * out[0] + C[m + 9] * out[1] + C[m + 10] * out[2]) * g;
            for (let k = i; k < i + 3; k++) q[k] += (x[k] - q[k]) * 0.12; // rubbing
          }
        }
        if (kind[p] === 2 || kind[p] === 4 || kind[p] === 3) { // a bent knee or elbow must not push fitted cloth away from where it belongs
          const ex = x[i] - gx, ey = x[i + 1] - gy, ez = x[i + 2] - gz, e = ex * ex + ey * ey + ez * ez, most = kind[p] === 2 ? r : r * 1.3 + 0.004;
          if (e > most * most) { const k = most / Math.sqrt(e); x[i] = gx + ex * k; x[i + 1] = gy + ey * k; x[i + 2] = gz + ez * k; }
        }
        if (this.side && kind[p] === 1) {
          const S = this.side, d = p * 4, u = S[d], w = S[d + 1], M = P.pelvis * 12;
          let nx = C[M] * u + C[M + 2] * w, nz = C[M + 8] * u + C[M + 10] * w;
          const n = Math.sqrt(nx * nx + nz * nz) || 1; nx /= n; nz /= n;
          for (let k = 0; k < 2; k++) {
            legAt(legs, k, x[i + 1], at);
            const short = S[d + 2 + k] - ((x[i] - at[0]) * nx + (x[i + 2] - at[1]) * nz);
            if (short > 0) { x[i] += nx * short; x[i + 2] += nz * short; q[i] += nx * short * 0.9; q[i + 2] += nz * short * 0.9; }
          }
        }
        if (x[i + 1] < floor && gy > floor) x[i + 1] = floor;
        for (let k = i; k < i + 3; k++) { v[k] = clamp((x[k] - q[k]) / h, -9, 9); speed = Math.max(speed, Math.abs(v[k])); }
      }
    }
    if (!Number.isFinite(speed)) { this.reset(); return 0; }
    this.back();
    this.write();
    return speed;
  }

  // Undoes the skinning, so the mesh holds the shape that skinning will turn into the simulated one.
  back() {
    const { x, x0, dx, mat, free, goal } = this;
    for (let p = 0; p < this.count; p++) {
      const i = p * 3;
      if (!free[p]) { dx[i] = dx[i + 1] = dx[i + 2] = 0; continue; }
      const m = p * 12, a = mat[m], b = mat[m + 1], c = mat[m + 2], d = mat[m + 4], e = mat[m + 5], f = mat[m + 6], g = mat[m + 8], h = mat[m + 9], k = mat[m + 10];
      const A = e * k - f * h, B = f * g - d * k, C = d * h - e * g;
      let det = a * A + b * B + c * C;
      det = det < 0.2 ? 0.2 : det;
      const u = x[i] - goal[i], v = x[i + 1] - goal[i + 1], w = x[i + 2] - goal[i + 2];
      dx[i] = (A * u + (c * h - b * k) * v + (b * f - c * e) * w) / det;
      dx[i + 1] = (B * u + (a * k - c * g) * v + (c * d - a * f) * w) / det;
      dx[i + 2] = (C * u + (b * g - a * h) * v + (a * e - b * d) * w) / det;
    }
  }

  write() {
    const { fi, fw, fr, fp, dx, ft, fnrm: N, nb, m, slots, fineOn, item } = this;
    for (let i = 0; i < m; i++) {
      const a = i * 3, k = i * 4, on = fineOn[i];
      if (!on) continue;
      const p = fi[k] * 3, q = fi[k + 1] * 3, r = fi[k + 2] * 3, s = fi[k + 3] * 3, A = fw[k], B = fw[k + 1], C = fw[k + 2], D = fw[k + 3];
      fp[a] = fr[a] + (dx[p] * A + dx[q] * B + dx[r] * C + dx[s] * D) * on;
      fp[a + 1] = fr[a + 1] + (dx[p + 1] * A + dx[q + 1] * B + dx[r + 1] * C + dx[s + 1] * D) * on;
      fp[a + 2] = fr[a + 2] + (dx[p + 2] * A + dx[q + 2] * B + dx[r + 2] * C + dx[s + 2] * D) * on;
    }
    N.set(nb);
    for (let t = 0; t < ft.length; t += 3) {
      const a = ft[t] * 3, b = ft[t + 1] * 3, c = ft[t + 2] * 3;
      const ux = fp[b] - fp[a], uy = fp[b + 1] - fp[a + 1], uz = fp[b + 2] - fp[a + 2], vx = fp[c] - fp[a], vy = fp[c + 1] - fp[a + 1], vz = fp[c + 2] - fp[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
    }
    const geo = item.mesh.geometry, G = geo.attributes.position.array, H = geo.attributes.normal.array;
    for (let i = 0; i < m * 3; i += 3) { const l = 1 / (Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]) || 1); N[i] *= l; N[i + 1] *= l; N[i + 2] *= l; }
    for (let i = 0; i < slots.length; i += 2) {
      const a = slots[i] * 3, b = slots[i + 1] * 3;
      G[a] = fp[b]; G[a + 1] = fp[b + 1]; G[a + 2] = fp[b + 2]; H[a] = N[b]; H[a + 1] = N[b + 1]; H[a + 2] = N[b + 2];
    }
    this.stamp = G[this.probe];
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
  }
}

// Where a leg is at a height, following hip, knee and ankle. Above and below them it stays at the end.
const SPOT = [0, 0];
function legAt(L, side, y, out) {
  const o = side * 9, i = y > L[o + 4] ? o : o + 3, top = L[i + 1], t = clamp((top - y) / Math.max(top - L[i + 4], 0.02));
  out[0] = L[i] + (L[i + 3] - L[i]) * t; out[1] = L[i + 2] + (L[i + 5] - L[i + 2]) * t;
}

function cross(X, a, b, c) {
  const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
}
function facet(X, a, b, c, out, o) {
  const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
  out[o] += uy * vz - uz * vy; out[o + 1] += uz * vx - ux * vz; out[o + 2] += ux * vy - uy * vx;
}

// ---------------------------------------------------------------- everything the person wears

export class ClothSim {
  constructor(human) {
    this.human = human;
    this.on = true;
    this.level = 0; this.time = 0; this.gust = 0; this.air = [0, 0, 0]; this.kick = [0, 0, 0];
    this.cost = 0; // milliseconds for a frame, smoothed
    this.garments = [];
    this.asleep = false;
    this.palette = new Float32Array(human.bones.length * 12);
    if (human.joints) this.rebuild();
  }

  get enabled() { return this.on; }
  set enabled(v) {
    v = !!v;
    if (v === this.on) return;
    this.on = v;
    if (v) this.wake(); else { this.pose(); for (const g of this.garments) g.reset(); }
  }

  // Call after a change of clothes, hair, body or pose.
  rebuild() {
    const { human } = this;
    this.pose();
    if (!owners.has(human.assets)) owners.set(human.assets, skinOwners(human));
    const own = owners.get(human.assets);
    this.parts = PARTS.map((p) => new BodyPart(human, p, own));
    this.limbs = new Float32Array(PARTS.length * 12); this.limbsWas = new Float32Array(PARTS.length * 12); this.mixed = new Float32Array(PARTS.length * 12);
    this.garments = []; this.seen = [...human.worn.values()].map((i) => i.mesh);
    for (const item of human.worn.values()) if (GARMENT.test(item.slot) || item.slot === 'hair' || human.assets.items.get(`${item.id}.free`)) {
      const g = new Garment(this, item);
      if (g.ready) this.garments.push(g);
    }
    this.copyLimbs(); this.limbsWas.set(this.limbs);
    this.uncover();
    this.asleep = false; this.calm = 0;
  }

  // Keeps the legs under a swinging skirt drawn; what is higher up stays hidden under the cloth.
  uncover() {
    const { human } = this, skirts = this.garments.filter((g) => g.skirt);
    if (!skirts.length) return;
    const body = human.assets.body, get = human.assets.items.get, count = body.info.bodyVertices, hidden = new Uint8Array(count);
    const names = human.bones.map((b) => b.name), hip = human.joints[names.indexOf('upperleg01.L')].y;
    const line = (hip - 0.13 * human.height / 1.75) * 10; // decimetres
    for (const item of human.worn.values()) {
      const bits = get(`${item.id}.hide`), skirt = item.cloth?.skirt && skirts.includes(item.cloth);
      if (bits) for (let i = 0; i < count; i++) if ((bits[i >> 3] >> (i & 7)) & 1 && !(skirt && human.points[i * 3 + 1] < line)) hidden[i] = 1;
    }
    const Q = body.get('quads'), { triQuad: O, skinTri: T } = human, keep = [];
    for (let t = 0; t < O.length; t++) {
      const q = O[t] * 4;
      if (hidden[Q[q]] && hidden[Q[q + 1]] && hidden[Q[q + 2]] && hidden[Q[q + 3]]) continue;
      keep.push(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]);
    }
    human.skin.geometry.setIndex(keep);
  }

  // Where every bone is now, in the person's own space.
  pose() {
    const { human, palette: M } = this, { bones, joints } = human, info = human.assets.body.info.bones;
    const q = this.turns ??= new Float32Array(bones.length * 4), p = this.spots ??= new Float32Array(bones.length * 3);
    for (let b = 0; b < bones.length; b++) {
      const bone = bones[b], up = info[b].parent, { x, y, z, w } = bone.quaternion, t = bone.position;
      let qx = x, qy = y, qz = z, qw = w, px = t.x, py = t.y, pz = t.z;
      if (up >= 0) {
        const X = q[up * 4], Y = q[up * 4 + 1], Z = q[up * 4 + 2], W = q[up * 4 + 3];
        qx = W * x + X * w + Y * z - Z * y; qy = W * y - X * z + Y * w + Z * x; qz = W * z + X * y - Y * x + Z * w; qw = W * w - X * x - Y * y - Z * z;
        const cx = 2 * (Y * pz - Z * py), cy = 2 * (Z * px - X * pz), cz = 2 * (X * py - Y * px);
        const rx = px + W * cx + Y * cz - Z * cy, ry = py + W * cy + Z * cx - X * cz, rz = pz + W * cz + X * cy - Y * cx;
        px = rx + p[up * 3]; py = ry + p[up * 3 + 1]; pz = rz + p[up * 3 + 2];
      }
      q[b * 4] = qx; q[b * 4 + 1] = qy; q[b * 4 + 2] = qz; q[b * 4 + 3] = qw; p[b * 3] = px; p[b * 3 + 1] = py; p[b * 3 + 2] = pz;
      const m = b * 12, j = joints[b];
      M[m] = 1 - 2 * (qy * qy + qz * qz); M[m + 1] = 2 * (qx * qy - qz * qw); M[m + 2] = 2 * (qx * qz + qy * qw);
      M[m + 4] = 2 * (qx * qy + qz * qw); M[m + 5] = 1 - 2 * (qx * qx + qz * qz); M[m + 6] = 2 * (qy * qz - qx * qw);
      M[m + 8] = 2 * (qx * qz - qy * qw); M[m + 9] = 2 * (qy * qz + qx * qw); M[m + 10] = 1 - 2 * (qx * qx + qy * qy);
      M[m + 3] = px - (M[m] * j.x + M[m + 1] * j.y + M[m + 2] * j.z);
      M[m + 7] = py - (M[m + 4] * j.x + M[m + 5] * j.y + M[m + 6] * j.z);
      M[m + 11] = pz - (M[m + 8] * j.x + M[m + 9] * j.y + M[m + 10] * j.z);
    }
  }

  // Hip, knee and ankle of both legs, moved by the limbs' matrices or at rest.
  legsAt(C) {
    const { joints, bones } = this.human, out = this.legSpots ??= new Float32Array(18);
    const J = this.legJoints ??= ['L', 'R'].map((s) => ['upperleg01', 'lowerleg01', 'foot'].map((b) => bones.findIndex((x) => x.name === `${b}.${s}`)));
    J.forEach((list, s) => list.forEach((b, k) => {
      const j = joints[b], m = P[`${k < 2 ? 'thigh' : 'shin'}.${s ? 'R' : 'L'}`] * 12, o = s * 9 + k * 3;
      for (let r = 0; r < 3; r++) out[o + r] = C ? C[m + r * 4] * j.x + C[m + r * 4 + 1] * j.y + C[m + r * 4 + 2] * j.z + C[m + r * 4 + 3] : j.getComponent(r);
    }));
    return out;
  }

  copyLimbs() { this.parts.forEach((part, i) => { for (let k = 0; k < 12; k++) this.limbs[i * 12 + k] = this.palette[part.bone * 12 + k]; }); }
  blend(f) { const { limbs: a, limbsWas: b, mixed: c } = this; for (let i = 0; i < c.length; i++) c[i] = b[i] + (a[i] - b[i]) * f; return c; }

  // 'off', 'light' or 'strong'
  wind(level = 'off') { this.level = typeof level === 'number' ? level : WINDS[level] ?? 0; this.wake(); }
  impulse(v) { this.kick = [v.x ?? v[0], v.y ?? v[1], v.z ?? v[2]]; this.wake(); }
  wake() {
    if (this.asleep) { this.pose(); for (const g of this.garments) g.resume(); this.copyLimbs(); this.limbsWas.set(this.limbs); }
    this.asleep = false; this.calm = 0;
  }

  // Has the body moved enough since the cloth fell asleep to matter? Breathing alone is not.
  stirred() {
    const p = this.spots, s = this.still;
    if (!s) return true;
    for (let i = 0; i < p.length; i++) if (Math.abs(p[i] - s[i]) > 0.009) return true;
    return false;
  }

  // Runs ahead unseen, so clothes appear already hanging naturally.
  settle(seconds = 0.8) {
    if (!this.on) return;
    this.wake();
    this.pose(); this.copyLimbs(); this.limbsWas.set(this.limbs);
    for (let t = 0; t < seconds; t += 1 / 60) this.advance(1 / 60);
    for (const g of this.garments) g.v.fill(0);
  }

  // True when the body or the clothes changed and nobody called rebuild().
  get stale() {
    const { worn } = this.human;
    if (worn.size !== this.seen?.length) return true;
    let i = 0;
    for (const item of worn.values()) if (this.seen[i++] !== item.mesh) return true;
    for (const g of this.garments) if (!g.moved) return true;
    return false;
  }

  step(dt) {
    if (this.on && this.stale) this.rebuild();
    if (!this.on || !this.garments.length) { this.cost = 0; return; }
    const t0 = performance.now();
    if (!(dt > 0)) return;
    this.pose();
    if (dt > 0.25) { // the page was hidden: start again from the plain shape
      for (const g of this.garments) g.reset();
      this.copyLimbs(); this.limbsWas.set(this.limbs); this.asleep = false; this.calm = 0;
      return;
    }
    if (this.asleep) {
      if (!this.level && !this.stirred()) { this.cost *= 0.9; return; }
      this.wake();
    }
    this.limbsWas.set(this.limbs); this.copyLimbs();
    // One round for each drawn frame; slow frames get two so the cloth stays firm.
    if (dt > 0.034) { this.advance(dt / 2); this.limbsWas.set(this.limbs); this.advance(dt / 2); } else this.advance(dt);
    this.cost += (performance.now() - t0 - this.cost) * 0.1;
  }

  advance(dt) {
    this.time += dt;
    const t = this.time, s = this.level;
    this.gust = s ? 0.35 : 0;
    if (s) {
      const turn = 0.9 * Math.sin(t * 0.21) + 0.5 * Math.sin(t * 0.083 + 2) + 0.7;
      const force = s * (0.62 + 0.3 * Math.sin(t * 0.9) + 0.22 * Math.sin(t * 2.3 + 1) + 0.12 * Math.sin(t * 5.7));
      this.air = [Math.cos(turn) * force, 0.05 * force, Math.sin(turn) * force];
    } else this.air = [0, 0, 0];
    let speed = 0;
    for (const g of this.garments) speed = Math.max(speed, g.step(dt, t));
    this.kick = [0, 0, 0];
    this.calm = speed < 0.06 && !s ? this.calm + dt : 0;
    if (this.calm > 0.5) { this.asleep = true; this.still = this.spots.slice(); }
  }

  // The shapes as they hang now, in resting space, ready for a file. The meshes themselves already hold them.
  bake() {
    return new Map(this.garments.map(({ item }) => [item.slot, { id: item.id, position: item.mesh.geometry.attributes.position.array.slice(), normal: item.mesh.geometry.attributes.normal.array.slice() }]));
  }
}
