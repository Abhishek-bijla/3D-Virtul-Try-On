// Body measurements in centimetres, taken on the 3D body as with a tape, and the way back: sliders for a size that is typed in.
import { heightToSlider } from './bodyscan.js';

const DM = 0.1; // the body is in decimetres
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const DENSITY = 1000; // kilograms in a cubic metre of body, with air in the lungs

// key: [name, smallest and largest cm that can be typed]
export const SIZES = {
  height: ['Height', 135, 215], kg: ['Weight', 30, 200], chest: ['Chest', 60, 170], waist: ['Waist', 45, 180], hips: ['Hips', 65, 180], shoulders: ['Shoulder width', 28, 65],
  neck: ['Neck', 25, 60], arm: ['Arm length', 40, 80], leg: ['Inside leg', 55, 110],
};
// The sliders that change each size, with how freely each one moves.
const SLIDERS = {
  chest: { chest: 1, bust: 0.8 }, waist: { waist: 1, belly: 0.5 }, hips: { hips: 1, seat: 0.7 }, shoulders: { shoulders: 1 }, neck: { neck: 1 }, arm: { armLength: 1 }, leg: { legs: 1 }, 
  kg: { weight: 1, muscle: 0.12, chest: 0.15, hips: 0.15, seat: 0.15, thighs: 0.15, calves: 0.15, arms: 0.15 },
};

// ---- the tape ---------------------------------------------------------------------
const maps = new WeakMap();
// Which edges of the body belong to the trunk and the neck, once for each set of assets.
function bodyMap(human) {
  let m = maps.get(human.assets);
  if (m) return m;
  const { body } = human.assets, Q = body.get('quads'), I = body.get('skinIndex'), W = body.get('skinWeight'), n = body.info.bodyVertices;
  const names = body.info.bones.map((b) => b.name), part = (test) => Uint8Array.from({ length: n }, (_, v) => {
    let s = 0;
    for (let k = 0; k < 4; k++) if (test.test(names[I[v * 4 + k]])) s += W[v * 4 + k];
    return s > 150 ? 1 : 0;
  });
  const trunk = part(/^(root|spine|pelvis|clavicle|shoulder|upperleg|neck)/), neck = part(/^(neck|head|spine)/), pairs = new Set(), quads = [];
  for (let q = 0; q < Q.length; q += 4) {
    if (Math.max(Q[q], Q[q + 1], Q[q + 2], Q[q + 3]) >= n) continue;
    quads.push(Q[q], Q[q + 1], Q[q + 2], Q[q + 3]);
    for (let k = 0; k < 4; k++) { const a = Q[q + k], b = Q[q + ((k + 1) % 4)]; pairs.add(a < b ? a * 65536 + b : b * 65536 + a); }
  }
  const edges = (inside) => Int32Array.from([...pairs].flatMap((e) => { const a = Math.floor(e / 65536), b = e % 65536; return inside[a] && inside[b] ? [a, b] : []; }));
  // the lowest points between the legs lie on the middle line of the body
  const middle = Array.from({ length: n }, (_, v) => v).filter((v) => Math.abs(human.base[v * 3]) < 0.004 && trunk[v]);
  m = { n, trunk: edges(trunk), neck: edges(neck), quads: Int32Array.from(quads), middle };
  maps.set(human.assets, m);
  return m;
}

// The length of a tape pulled round the points where a level (or tilted) plane cuts these edges, in centimetres.
function girth(P, edges, o, n) {
  const at = [], u = [1, 0, 0], w = [0, n[2], -n[1]], c = o[1] * n[1] + o[2] * n[2];
  for (let e = 0; e < edges.length; e += 2) {
    const a = edges[e] * 3, b = edges[e + 1] * 3, da = P[a + 1] * n[1] + P[a + 2] * n[2] - c, db = P[b + 1] * n[1] + P[b + 2] * n[2] - c;
    if (da > 0 === db > 0) continue;
    const t = da / (da - db), x = P[a] + (P[b] - P[a]) * t, y = P[a + 1] + (P[b + 1] - P[a + 1]) * t, z = P[a + 2] + (P[b + 2] - P[a + 2]) * t;
    at.push([x * u[0], y * w[1] + z * w[2]]);
  }
  if (at.length < 3) return 0;
  at.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } return h; };
  let long = 0;
  for (const h of [half(at), half([...at].reverse())]) for (let i = 1; i < h.length; i++) long += Math.hypot(h[i][0] - h[i - 1][0], h[i][1] - h[i - 1][1]);
  return long * 10;
}

// Every size of a body with these sliders, in centimetres and kilograms.
export function measure(human, shape = human.shape) {
  const map = bodyMap(human), { body } = human.assets, P = human.shapePoints(shape), S = body.get('jointStart'), J = body.get('jointVerts');
  const joint = (name) => {
    const b = body.info.bones.findIndex((x) => x.name === name), c = [0, 0, 0];
    for (let k = S[b]; k < S[b + 1]; k++) for (let i = 0; i < 3; i++) c[i] += P[J[k] * 3 + i] / (S[b + 1] - S[b]);
    return c;
  };
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 10;
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < map.n * 3; i += 3) { if (P[i] < low) low = P[i]; if (P[i] > high) high = P[i]; }
  const shoulder = joint('upperarm01.L'), elbow = joint('lowerarm01.L'), wrist = joint('wrist.L'), hip = joint('upperleg01.L');
  const point = [shoulder[0] * 1.11, shoulder[1] + 0.27 * shoulder[0] - 0.12, shoulder[2]]; // where the shoulder turns down into the arm
  const level = (t) => girth(P, map.trunk, [0, shoulder[1] + (hip[1] - shoulder[1]) * t, 0], [0, 1, 0]);
  const most = (a, b, n) => { let m = 0; for (let i = 0; i <= n; i++) m = Math.max(m, level(a + (b - a) * i / n)); return m; };
  const base = joint('neck01'), top = joint('head'), d = [0, top[1] - base[1], top[2] - base[2]], l = Math.hypot(d[1], d[2]);
  let neck = Infinity;
  for (let i = 0; i < 6; i++) { const t = 0.35 + i * 0.1; neck = Math.min(neck, girth(P, map.neck, [0, base[1] + d[1] * t, base[2] + d[2] * t], [0, d[1] / l, d[2] / l])); }
  let crotch = Infinity;
  for (const v of map.middle) crotch = Math.min(crotch, P[v * 3 + 1]);
  let volume = 0;
  const Q = map.quads;
  for (let q = 0; q < Q.length; q += 4) for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) {
    const a = Q[q + i] * 3, b = Q[q + j] * 3, c = Q[q + k] * 3;
    volume += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return {
    height: (high - low) * 10, chest: most(0.12, 0.4, 5), waist: level(0.54 + 0.12 * shape.gender), hips: most(0.95, 1.15, 4), shoulders: point[0] * 20, neck,
    arm: far(point, elbow) + far(elbow, wrist), leg: (crotch - low) * 10, kg: Math.abs(volume) / 6 * DM ** 3 * DENSITY,
  };
}

// ---- from a size to the sliders -----------------------------------------------------
// "want" holds sizes in cm (and kg). Every size that is not in it stays as near as it can to what it was.
export function fitSizes(human, shape, want, cm) {
  const free = { height: 1.5 }, targets = { ...want, height: cm };
  for (const k of Object.keys(want)) for (const [s, f] of Object.entries(SLIDERS[k] ?? {})) free[s] = Math.max(free[s] ?? 0, f);
  if (['chest', 'waist', 'hips'].some((k) => want[k])) free.weight ??= 0.22; // more or less fat helps only where a slider alone cannot reach
  const names = Object.keys(free), from = names.map((n) => shape[n] ?? 0), start = measure(human, shape), x = from.slice();
  const limit = (n) => ({ weight: 1, height: 1, muscle: 1, neck: 2.4 }[n] ?? 1.6);
  const residual = (v) => {
    const m = measure(human, { ...shape, ...Object.fromEntries(names.map((n, i) => [n, v[i]])) }), r = [];
    for (const k of Object.keys(SIZES)) r.push(targets[k] ? (m[k] - targets[k]) / 0.15 : (m[k] - start[k]) / 12);
    names.forEach((n, i) => { r.push((v[i] - from[i]) / free[n] * 0.8, n === 'weight' ? 0 : Math.max(0, Math.abs(v[i]) - 1) * 4); });
    return r;
  };
  let r = residual(x), cost = r.reduce((s, v) => s + v * v, 0), damp = 0.01;
  for (let round = 0; round < 10; round++) {
    const J = names.map((n, i) => { const h = x[i] > 0 ? -0.05 : 0.05, y = x.slice(); y[i] += h; return residual(y).map((v, k) => (v - r[k]) / h); });
    let gain = 0;
    for (let tries = 0; tries < 4 && !gain; tries++) {
      const M = J.map((a, i) => [...J.map((b, j) => a.reduce((s, v, k) => s + v * b[k], 0) * (i === j ? 1 + damp : 1)), -a.reduce((s, v, k) => s + v * r[k], 0)]);
      const step = solve(M), y = x.map((v, i) => clamp(v + step[i], -limit(names[i]), limit(names[i]))), ry = residual(y), c = ry.reduce((s, v) => s + v * v, 0);
      if (c < cost) { gain = cost - c; y.forEach((v, i) => { x[i] = v; }); r = ry; cost = c; damp *= 0.3; } else damp = damp * 8 + 0.01;
    }
    if (gain < 0.01 + cost * 0.002) break;
  }
  const out = { ...shape };
  names.forEach((n, i) => { out[n] = Math.round(x[i] * 1000) / 1000; });
  out.height = heightToSlider(human, cm, out);
  return out;
}
function solve(M) {
  const n = M.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = 0; i < n; i++) if (i !== c && M[c][c]) { const f = M[i][c] / M[c][c]; for (let k = c; k <= n; k++) M[i][k] -= f * M[c][k]; }
  }
  return M.map((row, i) => (row[i] ? row[n] / row[i] : 0));
}

// ---- what the app knows about each size ----------------------------------------------
// state.sizes keeps { cm, how } for sizes that were typed in or read from a photo. Older saved twins do not have it.
const NEAR = 0.7; // a size that moved further than this is an estimate again
const HOW = { photo: 'From your photo', typed: 'Typed by you', near: 'Closest to what you typed' };
// A photo from the front shows these. The arms and the weight cannot be read from it.
const SEEN = { chest: 'chest', waist: 'waist', hips: 'hip', shoulders: 'shoulders', neck: 'neck', leg: 'leg' };

// After a body photo: which sizes it settled, and what they are. "trust" comes from the body reader.
export function photoSizes(human, shape, trust = {}) {
  const m = measure(human, shape);
  return Object.fromEntries(Object.entries(SEEN).filter(([, k]) => (trust[k] ?? 1) >= 0.5).map(([key]) => [key, { cm: m[key], how: 'photo' }]));
}

// The group on the Body page. onShape gets the new sliders and the height. Returns { node, refresh }.
export function sizesGroup({ human, state, el, group, say, onShape }) {
  const cells = {};
  let now = {};
  const known = (key) => { const s = state.sizes?.[key]; return s && Math.abs(s.cm - now[key]) < NEAR ? s.how : null; };
  const refresh = () => {
    now = measure(human, state.shape);
    for (const [key, { input, note }] of Object.entries(cells)) {
      if (document.activeElement !== input || !input.dataset.typing) input.value = Math.round(now[key]);
      note.textContent = key === 'height' ? HOW.typed : HOW[known(key)] ?? 'Estimated';
    }
  };
  const typed = (key, input) => {
    delete input.dataset.typing;
    const [name, min, max] = SIZES[key], v = input.valueAsNumber, unit = key === 'kg' ? 'kg' : 'cm';
    if (!Number.isFinite(v) || v < min || v > max) { say(`${name} can be ${min} to ${max} ${unit}.`); refresh(); return; }
    const keep = Object.keys(state.sizes ?? {}).filter((k) => k !== key && SIZES[k] && ['typed', 'near'].includes(known(k)));
    const want = Object.fromEntries(keep.map((k) => [k, state.sizes[k].cm]));
    if (key === 'height') {
      const cm = Math.round(v); // other sizes that were typed in stay
      onShape(keep.length ? fitSizes(human, state.shape, want, cm) : state.shape, cm);
      refresh();
      return;
    }
    const shape = fitSizes(human, state.shape, { ...want, [key]: v }, state.cm), got = measure(human, shape)[key], off = Math.abs(got - v) > NEAR;
    state.sizes = { ...state.sizes, [key]: { cm: off ? got : v, how: off ? 'near' : 'typed' } };
    onShape(shape, state.cm);
    refresh();
    if (off) say(`${name}: ${Math.round(got)} ${unit} is the closest this body can get.`);
  };
  const list = Object.entries(SIZES).map(([key, [name, min, max]]) => {
    const input = el('input', { type: 'number', min, max, step: 1, inputMode: 'numeric' }), note = el('small'), unit = key === 'kg' ? 'kg' : 'cm';
    input.dataset.size = key;
    input.oninput = () => { input.dataset.typing = 1; };
    input.onchange = () => typed(key, input);
    cells[key] = { input, note };
    return el('label', { className: 'size' }, el('span', { textContent: `${name}, ${unit}` }), input, note);
  });
  refresh();
  return { node: group('Measurements', el('p', { textContent: 'Type a size and the body follows.' }), el('div', { className: 'sizes' }, ...list)), refresh };
}
