// The shoe catalog. A model says how a shoe is built (cobbler.js) and what is drawn on it: seams, caps, holes, stripes.
// A design is a model in certain colors and materials. Nothing here is copied from a brand.
import * as THREE from 'three';
import { Last, measureFoot, spline, smooth, lerp } from './last.js';
import { Cobbler, curve } from './cobbler.js';
import { tiptoe } from './stance.js';

const { min, max, floor, hypot, sin, cos, PI, abs, sqrt } = Math;
const rnd = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- grains: small repeating pictures of a surface
const G = 256, grains = new Map();
const wrap = (d) => d - G * Math.round(d / G);
function cells(count, seed) { // rounded cells with thin furrows, as in leather
  const r = rnd(seed), pts = Array.from({ length: count }, () => [r() * G, r() * G]), n = 16, size = G / n, grid = Array.from({ length: n * n }, () => []), out = new Float32Array(G * G);
  for (const p of pts) grid[floor(p[1] / size) * n + floor(p[0] / size)].push(p);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    let a = 1e9, b = 1e9; const gx = floor(x / size), gy = floor(y / size);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) for (const p of grid[((gy + j + n) % n) * n + ((gx + i + n) % n)]) { const d = hypot(wrap(x - p[0]), wrap(y - p[1])); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    out[y * G + x] = min(1, (b - a) / (size * 0.45));
  }
  return out;
}
function noise(seed, steps) {
  const r = rnd(seed), out = new Float32Array(G * G); let sum = 0;
  for (const [n, w] of steps) { const v = Array.from({ length: n * n }, r); sum += w; for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const u = (x / G) * n, t = (y / G) * n, i = floor(u), j = floor(t), f = u - i, g = t - j, s = f * f * (3 - 2 * f), q = g * g * (3 - 2 * g), at = (a, b) => v[(b % n) * n + (a % n)]; out[y * G + x] += w * lerp(lerp(at(i, j), at(i + 1, j), s), lerp(at(i, j + 1), at(i + 1, j + 1), s), q); } }
  return out.map((x) => x / sum);
}
const each = (f) => { const o = new Float32Array(G * G); for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) o[y * G + x] = f(x, y); return o; };
// height of the surface, how deep it is, how much its hollows darken, roughness
const GRAIN = {
  smooth: { make: () => { const a = cells(520, 3), b = noise(5, [[8, 1], [32, 1]]); return a.map((x, i) => 0.55 + 0.25 * x + 0.2 * b[i]); }, deep: 0.35, shade: 0.12, rough: 0.36 },
  grain: { make: () => { const a = cells(260, 7), b = noise(9, [[8, 1], [64, 0.6]]); return a.map((x, i) => 0.75 * sqrt(x) + 0.25 * b[i]); }, deep: 1.1, shade: 0.28, rough: 0.5 },
  patent: { make: () => noise(4, [[4, 1], [8, 0.5]]), deep: 0.1, shade: 0, rough: 0.08 },
  suede: { make: () => noise(11, [[8, 0.3], [32, 0.45], [128, 1.5]]), deep: 0.7, shade: 0.34, rough: 0.96 },
  mesh: { make: () => each((x, y) => { const k = (2 * PI) / 16, a = sin(x * k) * sin(y * k), h = 0.5 + 0.5 * cos(x * k * 2) * cos(y * k); return a > 0.42 ? 0.05 : 0.45 + 0.5 * h; }), deep: 2, shade: 0.75, rough: 0.85 },
  knit: { make: () => each((x, y) => { const c = 12.8, u = ((x / c) % 1) - 0.5, v = ((y / 10.667 + abs(u) * 1.1) % 1); return sqrt(max(0, 1 - (2 * abs(abs(u) - 0.25) * 2) ** 2)) * (0.45 + 0.55 * sin(PI * v)); }), deep: 1.7, shade: 0.5, rough: 0.92 },
  canvas: { make: () => { const n = noise(21, [[64, 1]]); return each((x, y) => { const a = floor(x / 6.4), b = floor(y / 6.4), over = (a + b) % 2, u = (x / 6.4) % 1, v = (y / 6.4) % 1; return (over ? sin(PI * u) * (0.6 + 0.4 * sin(PI * v)) : sin(PI * v) * (0.6 + 0.4 * sin(PI * u))) * (0.8 + 0.3 * n[y * G + x]); }); }, deep: 1.3, shade: 0.45, rough: 0.93 },
  snake: { make: () => each((x, y) => { const s = 21.333, r = floor(y / s), u = ((x / s + (r % 2) * 0.5) % 1) - 0.5, v = ((y / s) % 1) - 0.5, d = abs(u) + abs(v); return smooth(0.5 - d, 0, 0.18) * (0.7 + 0.3 * v); }), deep: 1.6, shade: 0.55, rough: 0.32 },
  rope: { make: () => each((x, y) => { const v = (y / 16) % 1, u = ((x + y * 0.9) / 10.667) % 1; return sin(PI * v) * (0.5 + 0.5 * sin(PI * ((u + 1) % 1))); }), deep: 3, shade: 0.55, rough: 0.95 },
  cork: { make: () => { const a = cells(420, 31), b = noise(33, [[64, 1], [128, 1]]); return a.map((x, i) => 0.6 * x + 0.4 * b[i]); }, deep: 1, shade: 0.45, rough: 0.9 },
  wood: { make: () => { const n = noise(41, [[4, 1], [128, 0.2]]); return each((x, y) => 0.5 + 0.5 * sin(((y * 9) / G + n[y * G + x] * 1.2) * 2 * PI) * 0.7); }, deep: 0.3, shade: 0.25, rough: 0.5 },
  stack: { make: () => { const n = noise(43, [[128, 1], [16, 0.6]]); return each((x, y) => ((y / 12.8) % 1 < 0.12 ? 0.1 : 0.75) + 0.2 * n[y * G + x]); }, deep: 0.6, shade: 0.4, rough: 0.42 },
  rubber: { make: () => noise(51, [[64, 1], [128, 1]]), deep: 0.35, shade: 0.06, rough: 0.7 },
  tread: { make: () => each((x, y) => (((x + (floor(y / 32) % 2 ? y : -y) + G * 4) / 21.333) % 1 < 0.35 ? 0 : 1)), deep: 3, shade: 0.4, rough: 0.8 },
  ribbed: { make: () => each((x) => 0.5 + 0.5 * sin((x / 10.667) * 2 * PI)), deep: 1.1, shade: 0.24, rough: 0.95 },
};
const grainOf = (name) => { if (!grains.has(name)) grains.set(name, GRAIN[name].make()); return grains.get(name); };
const BYTE = (x) => (x < 0 ? 0 : x > 255 ? 255 : x);

function pictureOf(data, w, h, { color = false, repeat = false } = {}) {
  const t = new THREE.DataTexture(data, w, h); t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
// The same grain as a normal map and a shading map, shared by straps, soles and heels.
const tiles = new Map();
function tile(name) {
  if (tiles.has(name)) return tiles.get(name);
  const h = grainOf(name), { deep, shade } = GRAIN[name], N = new Uint8Array(G * G * 4), C = new Uint8Array(G * G * 4);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const i = y * G + x, a = (h[y * G + ((x + G - 1) % G)] - h[y * G + ((x + 1) % G)]) * deep, b = (h[((y + G - 1) % G) * G + x] - h[((y + 1) % G) * G + x]) * deep, l = 127 / hypot(a, b, 1), s = 255 * (1 - shade * (1 - h[i]) ** 1.3);
    N.set([128 + a * l, 128 + b * l, 128 + l, 255], i * 4); C.set([s, s, s, 255], i * 4);
  }
  const t = { normal: pictureOf(N, G, G, { repeat: true }), shade: pictureOf(C, G, G, { repeat: true, color: true }) };
  tiles.set(name, t); return t;
}

// ---------------------------------------------------------------- drawing on the upper
const SIZE = 1024;
class Paint {
  constructor(last, grain, colors) {
    this.last = last; this.colors = colors; this.kinds = [grain];
    const c = (fill) => { const k = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), g = k.getContext('2d', { willReadFrequently: true }); g.fillStyle = fill; g.fillRect(0, 0, SIZE, SIZE); g.lineJoin = g.lineCap = 'round'; return g; };
    this.color = c(colors.a); this.high = c('#808080'); this.kind = c('#000'); // kind: red picks the grain, green adds shine, blue makes metal
  }
  path(g, pts, closed, n = 90) { g.beginPath(); curve(pts.map(([u, k]) => [u * SIZE, (0.5 - 0.5 * k) * SIZE]), n, closed).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (closed) g.closePath(); }
  grain(name) { let i = this.kinds.indexOf(name); if (i < 0) i = this.kinds.push(name) - 1; return i; }
  // A piece of material. pts: places [u, signed k] around it; sharp keeps the corners.
  area(pts, { color = null, grain = null, up = 0.12, seam = true, shine = 0, metal = 0, sharp = false } = {}) {
    const run = (g, fill) => { if (sharp) { g.beginPath(); pts.forEach(([u, k], i) => g[i ? 'lineTo' : 'moveTo'](u * SIZE, (0.5 - 0.5 * k) * SIZE)); g.closePath(); } else this.path(g, pts, true); g.fillStyle = fill; g.fill(); };
    if (color) run(this.color, color);
    if (seam) { this.high.save(); run(this.high, 'transparent'); this.high.strokeStyle = 'rgba(0,0,0,.35)'; this.high.lineWidth = 7; this.high.stroke(); this.high.restore(); this.color.strokeStyle = 'rgba(0,0,0,.28)'; this.color.lineWidth = 4; run(this.color, 'transparent'); this.color.stroke(); }
    const v = Math.round(128 + 255 * up * 0.5); run(this.high, `rgb(${v},${v},${v})`);
    if (color) run(this.color, color);
    if (grain || shine || metal) run(this.kind, `rgb(${this.grain(grain ?? this.kinds[0]) * 16},${shine * 255},${metal * 255})`);
  }
  line(pts, { color = null, width = 4, up = -0.2, closed = false, dash = null, shine = 0, metal = 0, n = 90 } = {}) {
    for (const [g, s] of [[this.color, color], [this.high, up ? (up > 0 ? `rgba(255,255,255,${up})` : `rgba(0,0,0,${-up})`) : null], [this.kind, metal || shine ? `rgb(0,${shine * 255},${metal * 255})` : null]]) {
      if (!s) continue; this.path(g, pts, closed, n); g.setLineDash(dash ?? []); g.strokeStyle = s; g.lineWidth = width; g.lineCap = dash ? 'butt' : 'round'; g.stroke(); g.setLineDash([]);
    }
  }
  stitch(pts, { color = this.colors.stitch ?? 'rgba(0,0,0,.45)', closed = false, twice = 0 } = {}) {
    this.line(pts, { width: 6, up: -0.22, closed }); this.line(pts, { color, width: 3.4, up: 0.35, closed, dash: [7, 3.5] });
    if (twice) this.stitch(pts.map(([u, k]) => [u + twice, k]), { color, closed });
  }
  dot(u, k, r, { color = 'rgba(0,0,0,.75)', up = -0.7, metal = 0 } = {}) {
    const x = u * SIZE, y = (0.5 - 0.5 * k) * SIZE;
    for (const [g, s] of [[this.color, color], [this.high, up > 0 ? `rgba(255,255,255,${up})` : `rgba(0,0,0,${-up})`], [this.kind, metal ? 'rgb(0,120,255)' : null]]) { if (!s) continue; g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  }
  holes(pts, step, r, opt) { const n = max(2, Math.round(curve(pts, 60).reduce((s, p, i, a) => s + (i ? hypot((p[0] - a[i - 1][0]) * SIZE, (p[1] - a[i - 1][1]) * SIZE / 2) : 0), 0) / step)); for (const [u, k] of curve(pts, n)) this.dot(u, k, r, opt); }

  finish() {
    const { last } = this, D = (g) => g.getImageData(0, 0, SIZE, SIZE).data, C = D(this.color), H = D(this.high), Z = D(this.kind), n = SIZE * SIZE, h = new Float32Array(n), N = new Uint8Array(n * 4), R = new Uint8Array(n * 4), O = new Uint8Array(n * 4);
    const chk = this.check, rgb = chk && [chk.a, chk.b].map((x) => { const q = parseInt(x.slice(1), 16); return [q >> 16, (q >> 8) & 255, q & 255]; }), base = chk && rgb[0].join();
    const g = this.kinds.map((k) => ({ ...GRAIN[k], map: grainOf(k) })), scale = G / 0.35, K = 24;
    for (let x = 0; x < SIZE; x++) {
      const at = (x / (SIZE - 1)) * last.n, i = min(last.n - 1, floor(at)), f = at - i, side = [0, 1].map((e) => lerp(last.girth[i][e], last.girth[i + 1][e], f)), A = [0, 1].map((e) => { const a = last.along[i][e], b = last.along[i + 1][e], o = new Float32Array(K + 1); for (let j = 0; j <= K; j++) o[j] = lerp(a[j], b[j], f); return o; });
      for (let y = 0; y < SIZE; y++) {
        const p = y * SIZE + x, k = 1 - (2 * y) / (SIZE - 1), e = k > 0 ? 0 : 1, m = abs(k) * K, j = min(K - 1, floor(m)), q = m - j, tx = (((lerp(A[e][j], A[e][j + 1], q) * scale) | 0) + G * 8) & 255, ty = (((k * side[e] * scale) | 0) + G * 8) & 255;
        const s = g[min(g.length - 1, (Z[p * 4] + 8) >> 4)], v = s.map[ty * G + tx], met = Z[p * 4 + 2];
        h[p] = (H[p * 4] - 128) / 26 + (met > 100 ? 0 : v * s.deep); const dark = met > 100 ? 1 : 1 - s.shade * (1 - v) ** 1.3;
        if (chk && `${C[p * 4]},${C[p * 4 + 1]},${C[p * 4 + 2]}` === base && (floor(lerp(A[e][j], A[e][j + 1], q) / chk.size) + floor((k * side[e]) / chk.size) + 40) % 2) { C[p * 4] = rgb[1][0]; C[p * 4 + 1] = rgb[1][1]; C[p * 4 + 2] = rgb[1][2]; }
        const t = (SIZE - 1 - y) * SIZE + x; O[t * 4] = C[p * 4] * dark; O[t * 4 + 1] = C[p * 4 + 1] * dark; O[t * 4 + 2] = C[p * 4 + 2] * dark; O[t * 4 + 3] = 255;
        R[t * 4 + 1] = BYTE(255 * (s.rough + 0.1 * (1 - v)) * (1 - 0.75 * Z[p * 4 + 1] / 255)); R[t * 4 + 2] = met; R[t * 4 + 3] = 255;
      }
    }
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const p = y * SIZE + x, a = h[x ? p - 1 : p] - h[x < SIZE - 1 ? p + 1 : p], b = h[y < SIZE - 1 ? p + SIZE : p] - h[y ? p - SIZE : p], l = 127 / hypot(a, b, 1.6), t = ((SIZE - 1 - y) * SIZE + x) * 4;
      N[t] = 128 + a * l; N[t + 1] = 128 + b * l; N[t + 2] = 128 + 1.6 * l; N[t + 3] = 255;
    }
    return { map: pictureOf(O, SIZE, SIZE, { color: true }), normalMap: pictureOf(N, SIZE, SIZE), roughnessMap: pictureOf(R, SIZE, SIZE) };
  }
}

// ---------------------------------------------------------------- models
const cut = (from, list) => (z) => (z > from ? 9 : spline(list, z));
const both = (f) => { f(1); f(-1); };
const LOW = cut(0.5, [[-0.6, 0.9], [-0.38, 0.86], [-0.15, 0.7], [0.08, 0.67], [0.28, 0.84], [0.5, 1.0]]);
const DRESS = cut(0.5, [[-0.6, 0.76], [-0.38, 0.72], [-0.12, 0.58], [0.1, 0.57], [0.3, 0.76], [0.5, 0.98]]);
const LOAFER = cut(0.84, [[-0.6, 0.74], [-0.38, 0.69], [-0.1, 0.54], [0.2, 0.5], [0.5, 0.57], [0.72, 0.72], [0.84, 0.9]]);
const PUMP = cut(1.4, [[-0.6, 0.68], [-0.36, 0.6], [0, 0.42], [0.45, 0.32], [0.85, 0.3], [1.15, 0.31], [1.4, 0.44]]);
const FLAT = cut(1.42, [[-0.6, 0.55], [-0.36, 0.5], [0, 0.37], [0.5, 0.29], [0.9, 0.28], [1.2, 0.3], [1.42, 0.42]]);
const JUTTI = cut(1.06, [[-0.6, 0.55], [-0.36, 0.48], [0, 0.37], [0.45, 0.34], [0.8, 0.42], [0.96, 0.53], [1.06, 0.7]]);

const SNEAK = { long: 0.12, sharp: 2.7, high: 0.4, nose: 6, room: 0.065, ankle: 0.03, wide: 0.015 };
const OX = { long: 0.25, sharp: 2.15, high: 0.34, nose: 5, room: 0.042 };
const BOOT = { long: 0.14, sharp: 2.6, high: 0.42, nose: 6.5, room: 0.06, ankle: 0.05, leg: 0.05 };
const LADY = { long: 0.13, sharp: 2.1, high: 0.26, nose: 4, room: 0.038, toward: 0.03 };
const OPEN = { long: 0.07, sharp: 2.8, high: 0.36, nose: 5, room: 0.012, wide: 0.015 };

// Laced front: slit, tongue, laces.
function laced(c, { from, to, width = 0.1, count = 6, style = 'cross', flat = true, tall = 0, bow = 0.42, holes = 'metal', gap = 0.06, deep = 0.035, soft = 0.05 }) {
  const L = c.last, a = L.z(from), b = to ?? L.u(1.4); c.slit = { from: a, to: tall ? 1.05 : b + 0.06, width, deep };
  return { slit: c.slit, finish: () => {
    const end = tall ? 0.995 : min(0.98, b + 0.13);
    c.slab('tongue', (x, y) => { const u = lerp(tall ? 0.965 : b - 0.05, end, x), w = 1.5 * (width + 0.1) * (1 - 0.35 * smooth(x, 0.75, 1) * (2 * y - 1) ** 2); return [u - 0.012 * smooth(x, 0.6, 1) * (2 * y - 1) ** 2, (2 * y - 1) * w / L.side(u, 1), tall ? 0 : 0.01 + 0.05 * x]; }, { thick: soft, na: 10, nb: 8, off: -0.02, free: true });
    c.laces({ from: a + 0.018, to: tall ? 0.975 : b, count, gap, width: flat ? 0.065 : 0.032, thick: flat ? 0.018 : 0.026, style, bow, holes });
  } };
}
// Common lines of a pattern: across the shoe at a depth z, bent back or forward at the sides.
const across = (L, z, bend, to = 1, n = 9) => Array.from({ length: n }, (_, i) => { const k = -to + (2 * to * i) / (n - 1); return [L.z(z) + bend * abs(k) ** 1.7, k]; });
const capOf = (L, z, bend) => [[-0.02, -1.05], ...across(L, z, bend, 1.05), [-0.02, 1.05]];
const eyestay = (P, c, { wide = 0.13, color, up = 0.14, grain, front = 0.05 } = {}) => { // around the opening for the laces
  const L = P.last, { from, width } = c.slit, to = min(1, c.throat + 0.12), k = (u, w) => (width + w) / L.side(u, 1), us = Array.from({ length: 7 }, (_, i) => lerp(from, to, i / 6));
  const pts = [[from - front, 0], [from - front * 0.7, k(from, wide) * 0.75], ...us.map((u) => [u, k(u, wide)]), ...[...us].reverse().map((u) => [u, -k(u, wide)]), [from - front * 0.7, -k(from, wide) * 0.75]];
  P.area(pts, { color, up, grain }); const inn = pts.map(([u, x]) => [u + (x === 0 || u < from ? 0.009 : 0), x * (1 - 0.018 / max(0.02, abs(x)) * (x ? 1 : 0))]); P.stitch(inn.slice(0, 9)); P.stitch([inn[0], ...inn.slice(-8).reverse()]);
};
const counter = (P, { color, from = 1.3, bow = 0.035, up = 0.12, grain, high = 1 } = {}) => both((s) => { const L = P.last, u = L.u(from); P.area([[u + bow, 0.35 * s], [u, 0.6 * s], [u - 0.01, 1.02 * s], [high, 1.02 * s], [high, 0.35 * s]], { color, up, grain, sharp: false }); P.stitch([[u + bow + 0.008, 0.36 * s], [u + 0.009, 0.6 * s], [u, 0.99 * s]]); });
const slant = (P, s, u, k, w, color, lean = 0.07) => P.area([[u, k[0] * s], [u + w, k[0] * s], [u + w + lean, k[1] * s], [u + lean, k[1] * s]], { color, up: 0.1, sharp: true });

const MODELS = {
  court: { last: SNEAK, stance: { heel: 0.08, lift: 0.14, spring: 0.05 }, build(c) {
    const f = laced(c, { from: 0.98, width: 0.095, count: 6 }); c.upper({ cut: LOW, slit: f.slit, wall: 0.055, pad: 0.035 }); f.finish(); c.stand(); c.sole({ wide: 0.035, rise: 0.085, bulge: 0.012, toe: 0.05 });
  }, art(P, c) {
    const L = P.last, { b } = P.colors; counter(P, { color: b }); eyestay(P, c, {}); const w = across(L, 1.28, 0.03, 0.62); P.stitch(w, { twice: 0.01 });
    for (let r = 0; r < 4; r++) for (let i = -3; i <= 3; i++) if (abs(i) <= 3 - (r === 3 ? 1 : 0)) P.dot(L.z(1.5) + r * 0.021 + abs(i) * 0.003, i * 0.085 + (r % 2) * 0.02, 3.6);
    both((s) => { P.stitch([[L.z(1.15), 0.98 * s], [L.z(1.0), 0.6 * s], [L.z(0.85), 0.45 * s]]); });
  } },
  runner: { last: { ...SNEAK, long: 0.16, sharp: 2.5 }, stance: { heel: 0.14, lift: 0.26, spring: 0.1 }, build(c) {
    const f = laced(c, { from: 1.0, width: 0.09, count: 6 }); c.upper({ cut: LOW, slit: f.slit, wall: 0.06, pad: 0.05 }); f.finish(); c.stand(); c.sole({ wide: 0.05, rise: (z) => 0.07 + 0.12 * smooth(z, 0.1, -0.45), bulge: 0.05, taper: 0.05, toe: 0.12, waist: 0.02, rows: 9 });
  }, art(P, c) {
    const L = P.last, { b, d = b } = P.colors; P.area(capOf(L, 1.72, 0.05), { color: b, grain: 'smooth' }); counter(P, { color: b, grain: 'smooth', from: 1.35 }); eyestay(P, c, { color: d, grain: 'smooth', wide: 0.1 });
    both((s) => { P.area([[L.z(1.2), 1.03 * s], [L.z(1.0), 0.86 * s], [L.z(0.76), 0.8 * s], [L.u(1.2), 0.8 * s], [L.u(1.42), 0.86 * s], [L.u(1.45), 1.03 * s]], { color: b, grain: 'smooth' }); for (let i = 0; i < 3; i++) P.line([[L.z(0.98) + i * 0.028, 0.92 * s], [L.z(0.9) + i * 0.03, 0.62 * s], [L.z(0.72) + i * 0.03, 0.36 * s]], { color: d, width: 11, up: 0.5 }); });
  } },
  chunky: { last: { ...SNEAK, room: 0.085, high: 0.46, long: 0.13 }, stance: { heel: 0.16, lift: 0.38, spring: 0.08 }, build(c) {
    const f = laced(c, { from: 1.0, width: 0.1, count: 6, soft: 0.09 }); c.upper({ cut: LOW, slit: f.slit, wall: 0.08, pad: 0.07 }); f.finish(); c.stand(); c.sole({ wide: 0.09, rise: (z) => 0.1 + 0.08 * sin(z * 5) ** 2, bulge: 0.07, taper: 0.03, toe: 0.12, rows: 12 });
  }, art(P, c) {
    const L = P.last, { b, d = b } = P.colors; P.area(capOf(L, 1.5, 0.12), { color: b, up: 0.2 }); P.stitch(across(L, 1.52, 0.12)); P.area([[L.z(1.56), -0.33], [L.z(1.56), 0.33], [L.z(1.75), 0.28], [L.z(1.8), 0], [L.z(1.75), -0.28]], { color: P.colors.a, grain: 'mesh', up: 0 }); counter(P, { color: d, up: 0.2 });
    both((s) => { P.area([[L.z(1.3), 1.03 * s], [L.z(1.02), 0.7 * s], [L.z(0.7), 0.62 * s], [L.u(1.2), 0.45 * s], [L.u(1.34), 0.5 * s], [L.u(1.3), 0.75 * s], [L.u(1.4), 1.03 * s]], { color: b, up: 0.2 }); P.stitch([[L.z(1.26), 0.98 * s], [L.z(1.0), 0.74 * s], [L.z(0.7), 0.66 * s], [L.u(1.2), 0.5 * s]]); P.area([[L.z(0.9), 0.95 * s], [L.z(0.74), 0.78 * s], [L.u(1.2), 0.8 * s], [L.u(1.3), 0.95 * s]], { color: d, up: 0.35 }); }); eyestay(P, c, { color: b, up: 0.25 });
  } },
  skate: { last: { ...SNEAK, high: 0.36, long: 0.1, sharp: 3 }, stance: { heel: 0.03, lift: 0.17, spring: 0.03 }, build(c) {
    const f = laced(c, { from: 1.0, width: 0.1, count: 5, soft: 0.07 }); c.upper({ cut: LOW, slit: f.slit, wall: 0.06, pad: 0.04 }); f.finish(); c.stand(); c.sole({ wide: 0.03, rise: 0.11, bulge: 0, taper: 0, toe: 0.03 });
  }, art(P, c) {
    const L = P.last, { b, d } = P.colors; P.area(capOf(L, 1.32, 0.05), { color: b, grain: 'suede' }); P.stitch(across(L, 1.34, 0.05), { twice: -0.012 }); counter(P, { color: b, grain: 'suede', from: 1.28 }); eyestay(P, c, { color: b, grain: 'suede' });
    if (d) both((s) => P.line([[L.z(1.15), 0.62 * s], [L.z(0.95), 0.8 * s], [L.z(0.78), 0.62 * s], [L.u(1.12), 0.55 * s], [L.u(1.3), 0.72 * s]], { color: d, width: 15, up: 0.35 }));
  } },
  slipon: { last: { ...SNEAK, high: 0.36, long: 0.1, sharp: 3 }, stance: { heel: 0.03, lift: 0.17, spring: 0.03 }, build(c) {
    c.upper({ cut: cut(0.62, [[-0.6, 0.82], [-0.38, 0.77], [-0.12, 0.62], [0.12, 0.6], [0.35, 0.72], [0.62, 0.84]]), wall: 0.06, pad: 0.04 }); c.stand(); c.sole({ wide: 0.03, rise: 0.11, bulge: 0, taper: 0, toe: 0.03 });
  }, art(P) {
    const L = P.last, { a, b, d } = P.colors; if (d) P.check = { size: 0.13, a, b: d };
    P.stitch(across(L, 1.0, 0.05, 1)); counter(P, { color: b, from: 1.3 }); both((s) => { P.area([[L.z(0.95), 0.32 * s], [L.z(0.62), 0.28 * s], [L.u(1.24), 0.42 * s], [L.z(0.72), 0.5 * s], [L.z(0.9), 0.46 * s]], { color: P.colors.e ?? '#17171a', grain: 'ribbed', up: -0.1 }); }); if (!d) P.color.globalAlpha = 1; void a;
  } },
  high: { last: { ...SNEAK, top: 2.2, high: 0.36, long: 0.1, sharp: 3, ankle: 0.05 }, stance: { heel: 0.03, lift: 0.17, spring: 0.03 }, build(c) {
    const f = laced(c, { from: 1.05, width: 0.085, count: 8, tall: 1, bow: 0.4 }); c.upper({ slit: f.slit, wall: 0.05, pad: 0.02 }); f.finish(); c.stand(); c.sole({ wide: 0.03, rise: 0.13, bulge: 0, taper: 0, toe: 0.03 });
  }, art(P, c) {
    const L = P.last, { b, d } = P.colors; c.throat = 0.98; P.area(capOf(L, 1.62, 0.04), { color: b, grain: 'rubber', up: 0.3 }); P.line(across(L, 1.56, 0.04), { color: d, width: 8, up: 0.3 }); eyestay(P, c, { wide: 0.11 }); P.stitch(across(L, 1.1, 0.06), { twice: 0.012 });
    both((s) => { P.line([[1, 0.93 * s], [L.u(1.5), 0.93 * s]], { color: b, width: 26, up: 0.3 }); P.stitch([[L.u(1.25), 0.98 * s], [L.u(1.4), 0.6 * s], [L.u(1.7), 0.4 * s], [0.99, 0.36 * s]]); });
  } },
  oxford: { last: OX, stance: { heel: 0.2, lift: 0.055, spring: 0.05 }, build(c) {
    const f = laced(c, { from: 0.86, width: 0.022, count: 5, style: 'bars', flat: false, gap: 0.065, holes: null, deep: 0.02, bow: 0.34, soft: 0.03 }); c.upper({ cut: DRESS, slit: f.slit, wall: 0.03 }); f.finish(); c.stand(); c.plate({ wide: 0.045, thin: 0.055, heel: { breast: 0.24, foot: [0.95, 0.95] } });
  }, art(P, c) {
    const L = P.last, { b } = P.colors; P.area(capOf(L, 1.45, 0.02), { color: b, up: 0.12 }); P.stitch(across(L, 1.42, 0.02), { twice: 0.009 }); eyestay(P, c, { wide: 0.17, front: 0.012, up: 0.1 }); both((s) => { P.stitch([[c.slit.from - 0.01, 0.16 * s], [L.z(0.86), 0.5 * s], [L.z(0.6), 1 * s]], { twice: 0.008 }); }); counter(P, { from: 1.36, up: 0.08 });
    for (let i = 0; i < 5; i++) both((s) => P.dot(lerp(c.slit.from + 0.018, L.u(1.4), i / 4), s * 0.087 / L.side(c.slit.from, 1), 4.5));
  } },
  brogue: { last: OX, stance: { heel: 0.2, lift: 0.055, spring: 0.05 }, build(c) {
    const f = laced(c, { from: 0.86, width: 0.03, count: 5, style: 'bars', flat: false, gap: 0.065, holes: null, deep: 0.02, bow: 0.34, soft: 0.03 }); c.upper({ cut: DRESS, slit: f.slit, wall: 0.03 }); f.finish(); c.stand(); c.plate({ wide: 0.055, thin: 0.06, heel: { breast: 0.24, foot: [0.95, 0.95] } });
  }, art(P, c) {
    const L = P.last, { b } = P.colors, wing = (o) => [[L.z(1.3) + o, 0], [L.z(1.47) + o, 0.16], [L.z(1.42) + o, 0.42], [L.z(1.1) + o, 0.75], [L.z(0.78) + o, 1.03]], full = (o) => [...wing(o).map(([u, k]) => [u, -k]).reverse(), ...wing(o).slice(1)];
    P.area([[-0.03, -1.05], ...full(0), [-0.03, 1.05]], { color: b, up: 0.16 }); P.stitch(full(-0.005)); P.holes(full(-0.02), 15, 5); P.holes(full(-0.031), 15, 2.6); P.stitch(full(-0.037)); eyestay(P, c, { wide: 0.19, front: 0.02, color: b });
    const m = L.z(1.6); for (const [x, y] of [[0, 0], [0.02, 0], [-0.02, 0], [0.01, 0.05], [0.01, -0.05], [-0.01, 0.05], [-0.01, -0.05], [0.032, 0.03], [0.032, -0.03], [-0.032, 0.03], [-0.032, -0.03]]) P.dot(m + x, y, x || y ? 3.6 : 6);
    counter(P, { color: b, from: 1.3 }); both((s) => P.holes([[L.u(1.3) + 0.055, 0.36 * s], [L.u(1.3) + 0.022, 0.6 * s], [L.u(1.3) + 0.012, 0.97 * s]], 15, 4.6));
  } },
  derby: { last: { ...OX, long: 0.15, high: 0.38, room: 0.05, sharp: 2.7 }, stance: { heel: 0.2, lift: 0.1, spring: 0.05 }, build(c) {
    const f = laced(c, { from: 0.88, width: 0.06, count: 4, style: 'bars', flat: false, gap: 0.07, deep: 0.03, bow: 0.36, soft: 0.035, holes: 'metal' }); c.upper({ cut: DRESS, slit: f.slit, wall: 0.035 }); f.finish(); c.stand(); c.plate({ wide: 0.06, thin: 0.1, heel: { breast: 0.26, foot: [0.97, 0.97] } });
  }, art(P, c) {
    const L = P.last, { b } = P.colors; both((s) => { const e = [[c.slit.from - 0.012, 0.05 * s], [c.slit.from - 0.02, 0.3 * s], [L.z(0.9), 0.55 * s], [L.z(0.7), 0.8 * s], [L.u(1.12), 1.03 * s]]; P.area([...e, [1, 1.03 * s], [1, 0.05 * s]], { color: b, up: 0.2 }); P.stitch(e.map(([u, k]) => [u + 0.009, k]), { twice: 0.009 }); });
  } },
  monk: { last: OX, stance: { heel: 0.2, lift: 0.055, spring: 0.05 }, build(c) {
    c.upper({ cut: DRESS, wall: 0.03 }); const L = c.last, k = (u, w) => w / L.side(u, 1);
    for (const z of [0.86, 0.66]) { const u = L.z(z) + 0.01, v = u + 0.02; c.strap('strap', [[v + 0.03, -k(v, 0.52)], [u + 0.012, -k(u, 0.25)], [u, 0], [u + 0.008, k(u, 0.22)], [u + 0.022, k(u, 0.42)]], 0.17, 0.03, { square: 5 }); c.ring('metal', u + 0.01, k(u, 0.26), 0.2, 0.13, 0.011, 0.045); c.stud('metal', u + 0.02, k(u, 0.37), 0.012, 0.01, 0.034); }
    c.stand(); c.plate({ wide: 0.045, thin: 0.055, heel: { breast: 0.24, foot: [0.95, 0.95] } });
  }, art(P) { const L = P.last; P.area(capOf(L, 1.42, 0.02), { color: P.colors.b, up: 0.12 }); P.stitch(across(L, 1.39, 0.02), { twice: 0.009 }); P.stitch(across(L, 1.0, 0.05), { twice: 0.008 }); counter(P, { from: 1.36, up: 0.08 }); } },
  penny: { last: { ...OX, long: 0.13, sharp: 2.5, high: 0.34 }, stance: { heel: 0.16, lift: 0.055, spring: 0.05 }, build(c) {
    c.upper({ cut: LOAFER, round: 0.3, wall: 0.03 }); const L = c.last, u = L.z(0.93), K = (z, w) => w / L.side(L.z(z), 1);
    c.strap('strap', [[u + 0.05, -0.97], [u + 0.02, -0.6], [u, -0.25], [u, 0], [u, 0.25], [u + 0.02, 0.6], [u + 0.05, 0.97]], 0.2, 0.026, { n: 30, square: 5 }); void K;
    c.stand(); c.plate({ wide: 0.04, thin: 0.055, heel: { breast: 0.24, foot: [0.95, 0.95] } });
  }, art(P) { apron(P); counter(P, { from: 1.36, up: 0.08 }); } },
  tassel: { last: { ...OX, long: 0.14, sharp: 2.4, high: 0.33 }, stance: { heel: 0.16, lift: 0.055, spring: 0.05 }, build(c) {
    c.upper({ cut: LOAFER, round: 0.3, wall: 0.03 }); const L = c.last, u = c.throat;
    for (const s of [1, -1]) { c.stud('strap', u - 0.025, s * 0.06, 0.055, 0.06, 0.04); for (let i = -3; i <= 3; i++) { const a = i / 3; const P0 = [0, 0.35, 0.7, 1].map((t) => { const q = c.on(u - 0.03 - 0.07 * t, s * (0.07 + 0.1 * t) + a * 0.07 * t, 0.055 + 0.03 * sin(PI * t)); return q; }); c.band('strap', P0.map((q) => q.p), P0.map((q) => q.n), 0.036, 0.022, { sides: 6 }); } }
    const top = (u2, s) => c.topAt(u2, s); for (const s of [1, -1]) { const pts = Array.from({ length: 14 }, (_, i) => { const x = lerp(c.throat + 0.004, c.back - 0.01, i / 13), g = L.side(x, s); return c.on(x, s * min(0.98, top(x, s) + 0.075 / g), 0.012); }); c.band('strap', pts.map((q) => q.p), pts.map((q) => q.n), 0.03, 0.02, { sides: 6, square: 2 }); }
    c.stand(); c.plate({ wide: 0.04, thin: 0.055, heel: { breast: 0.24, foot: [0.95, 0.95] } });
  }, art(P) { apron(P); } },
  driver: { last: { ...OX, long: 0.08, sharp: 2.9, high: 0.33, room: 0.035 }, stance: { heel: 0.03, lift: 0.05, spring: 0.03 }, build(c) {
    c.upper({ cut: LOAFER, round: 0.3, wall: 0.025 }); const u = c.last.z(0.93); c.strap('strap', [[u + 0.05, -0.97], [u + 0.02, -0.55], [u, -0.2], [u, 0], [u, 0.2], [u + 0.02, 0.55], [u + 0.05, 0.97]], 0.11, 0.022, { n: 30 }); c.ring('metal', u, 0.0, 0.17, 0.2, 0.012, 0.045, 0.5); c.stand(); c.sole({ wide: 0.0, rise: 0.02, bulge: 0.01, taper: 0.03, toe: 0.05, shelf: 0.03 });
  }, art(P) { apron(P); counter(P, { from: 1.33, up: 0.1 }); } },
  chelsea: { last: { ...BOOT, long: 0.17, sharp: 2.4, high: 0.36, room: 0.045, top: 2.25 }, stance: { heel: 0.22, lift: 0.06, spring: 0.05 }, build(c) { c.upper({ wall: 0.03 }); c.stand(); c.plate({ wide: 0.045, thin: 0.06, heel: { breast: 0.26, foot: [0.95, 0.95] } }); }, art(P) {
    const L = P.last; both((s) => { const k = [0.36, 0.72]; P.area([[L.u(1.52), 0.54 * s], [L.u(1.7), k[0] * s], [1.02, k[0] * s], [1.02, k[1] * s], [L.u(1.7), k[1] * s]], { color: P.colors.e ?? '#141416', grain: 'ribbed', up: -0.12 }); P.stitch([[1, 0.32 * s], [L.u(1.7), 0.33 * s], [L.u(1.48), 0.54 * s], [L.u(1.7), 0.76 * s], [1, 0.76 * s]]); P.stitch([[L.u(1.48), 0.54 * s], [L.u(1.2), 0.7 * s], [L.z(0.76), 1 * s]]); }); creases(P);
  } },
  chukka: { last: { ...BOOT, long: 0.12, sharp: 2.7, high: 0.38, room: 0.05, top: 2.15 }, stance: { heel: 0.1, lift: 0.13, spring: 0.05 }, build(c) {
    const f = laced(c, { from: 0.72, width: 0.05, count: 3, style: 'bars', flat: false, gap: 0.07, tall: 1, bow: 0.36, soft: 0.03 }); c.upper({ slit: f.slit, wall: 0.03 }); f.finish(); c.stand(); c.sole({ wide: 0.05, rise: 0.02, bulge: 0, taper: 0.0, toe: 0.05 });
  }, art(P, c) { const L = P.last; both((s) => { const e = [[c.slit.from - 0.015, 0.04 * s], [L.z(0.8), 0.35 * s], [L.z(0.74), 0.7 * s], [L.u(1.1), 1.03 * s]]; P.area([...e, [1.02, 1.03 * s], [1.02, 0.04 * s]], { color: P.colors.b, up: 0.16 }); P.stitch(e.map(([u, k]) => [u + 0.009, k]), { twice: 0.009 }); }); creases(P, 0.5); } },
  combat: { last: { ...BOOT, top: 2.8, high: 0.44, sharp: 3, long: 0.1 }, stance: { heel: 0.2, lift: 0.2, spring: 0.06 }, build(c) {
    const f = laced(c, { from: 0.98, width: 0.09, count: 9, tall: 1, flat: false, bow: 0.4, soft: 0.03 }); c.upper({ slit: f.slit, wall: 0.035, pad: 0.03 }); f.finish(); c.stand(); c.sole({ wide: 0.06, rise: 0.03, bulge: 0.0, taper: 0, toe: 0.05, rows: 9, waist: 0.05 });
  }, art(P, c) { const L = P.last; c.throat = 0.98; P.area(capOf(L, 1.4, 0.03), { color: P.colors.b, up: 0.14 }); P.stitch(across(L, 1.38, 0.03), { twice: 0.01 }); eyestay(P, c, { wide: 0.16 }); counter(P, { from: 1.3, high: L.u(1.75) }); both((s) => { P.stitch([[0.965, 0.3 * s], [0.965, 1 * s]], { twice: 0.01 }); P.line([[1, 0.95 * s], [L.u(1.7), 0.95 * s]], { width: 30, up: 0.2 }); }); creases(P, 0.7); } },
  work: { last: { ...BOOT, top: 2.55, high: 0.46, sharp: 3, long: 0.1, room: 0.075 }, stance: { heel: 0.12, lift: 0.24, spring: 0.06 }, build(c) {
    const f = laced(c, { from: 0.98, width: 0.1, count: 7, tall: 1, flat: false, bow: 0.42, soft: 0.05 }); c.upper({ slit: f.slit, wall: 0.075, pad: 0.075 }); f.finish(); c.stand(); c.sole({ wide: 0.075, rise: 0.04, bulge: 0, taper: 0, toe: 0.07, rows: 9, waist: 0.03 });
  }, art(P, c) { const L = P.last; c.throat = 0.98; P.stitch(across(L, 1.05, 0.05), { twice: 0.011 }); eyestay(P, c, { wide: 0.15 }); both((s) => { P.area([[L.u(1.2), 1.03 * s], [L.u(1.3), 0.7 * s], [L.u(1.55), 0.5 * s], [L.u(1.8), 0.6 * s], [L.u(1.85), 1.03 * s]], { up: 0.14 }); P.stitch([[L.u(1.22), 1 * s], [L.u(1.32), 0.73 * s], [L.u(1.55), 0.54 * s], [L.u(1.78), 0.63 * s], [L.u(1.82), 1 * s]], { twice: 0.01 }); P.area([[0.93, 0.22 * s], [1.02, 0.22 * s], [1.02, 1.03 * s], [0.93, 1.03 * s]], { color: P.colors.d, grain: 'smooth', up: 0.3, sharp: true }); }); creases(P, 0.6); } },
  ankle: { last: { ...LADY, top: 2.35, high: 0.3, long: 0.15, room: 0.035, ankle: 0.02, leg: 0.02 }, stance: { heel: 0.68, lift: 0.08, spring: 0.03 }, build(c) { c.upper({ wall: 0.025 }); c.stand(); c.plate({ wide: 0.03, thin: 0.05, heel: { breast: 0.16, foot: [0.82, 0.86], bend: 0.8 } }); }, art(P) { const L = P.last; both((s) => { P.line([[L.u(1.3), 0.66 * s], [1, 0.62 * s]], { color: 'rgba(0,0,0,.4)', width: 9, up: -0.3 }); P.stitch([[L.u(1.28), 0.62 * s], [0.995, 0.58 * s]]); }); creases(P, 0.7); } },
  knee: { last: { ...LADY, top: 4.55, high: 0.32, long: 0.14, sharp: 2.3, room: 0.04, ankle: 0.03, leg: 0.05, rows: 100 }, stance: { heel: 0.4, lift: 0.08, spring: 0.03 }, build(c) { c.upper({ wall: 0.025, rows: 74 }); c.stand(); c.plate({ wide: 0.03, thin: 0.05, heel: { breast: 0.2, foot: [0.9, 0.9], bend: 0.8 } }); }, art(P) { const L = P.last; both((s) => P.stitch([[L.u(1.3), 0.62 * s], [0.998, 0.55 * s]])); P.stitch(across(L, 0.95, 0.03), { twice: 0.006 }); creases(P, 1); } },
  pump: { last: { ...LADY, long: 0.24, sharp: 1.8, point: 0.62 }, stance: { heel: 0.78, lift: 0.045, spring: 0.02 }, build(c) { c.upper({ cut: PUMP, round: 0.62, wall: 0.018, inside: 0.36 }); c.stand(); c.plate({ wide: 0.012, thin: 0.03, heel: { breast: 0.0, foot: [0.2, 0.17], bend: 0.42, at: -0.2, hollow: 0.05, cap: 0.05 } }); }, art() {} },
  block: { last: { ...LADY, long: 0.13, sharp: 2.2 }, stance: { heel: 0.52, lift: 0.045, spring: 0.02 }, build(c) { c.upper({ cut: PUMP, round: 0.42, wall: 0.02, inside: 0.36 }); c.stand(); c.plate({ wide: 0.015, thin: 0.035, heel: { breast: 0.12, foot: [0.86, 0.86], bend: 0.7 } }); }, art() {} },
  mary: { last: { ...LADY, long: 0.09, sharp: 2.6, high: 0.3, nose: 5 }, stance: { heel: 0.36, lift: 0.07, spring: 0.02 }, build(c) { c.upper({ cut: PUMP, round: 0.42, wall: 0.022, inside: 0.36 }); const L = c.last, u = L.z(0.72), g = L.side(u, 1); c.strap('strap', [[u + 0.05, -0.8], [u + 0.012, -0.4], [u, 0], [u + 0.012, 0.4], [u + 0.05, 0.8]], 0.1, 0.022, { n: 28 }); c.ring('metal', u + 0.02, 0.3 / g, 0.13, 0.12, 0.01, 0.035); c.stand(); c.plate({ wide: 0.025, thin: 0.05, heel: { breast: 0.16, foot: [0.9, 0.9], bend: 0.8 } }); }, art() {} },
  ballet: { last: { ...LADY, long: 0.08, sharp: 2.5, high: 0.27 }, stance: { heel: 0.05, lift: 0.045, spring: 0.02 }, build(c) {
    c.upper({ cut: FLAT, round: 0.45, wall: 0.02, inside: 0.32 }); const u = c.throat - 0.012, c0 = c.on(u, 0, 0.03), at = (x, z, y = 0) => [c0.p[0] + x, c0.p[1] + y, c0.p[2] + z];
    for (const s of [1, -1]) { const l = curve([at(0, 0), at(0.09 * s, 0.05, 0.02), at(0.2 * s, 0.06, 0.0), at(0.22 * s, -0.02, -0.01), at(0.1 * s, -0.03, 0.02), at(0, 0)], 18); c.band('strap', l, l.map(() => [0, 1, 0.2]), 0.055, 0.012, { sides: 8 }); } c.stud('strap', u, 0, 0.035, 0.045, 0.01);
    c.stand(); c.plate({ wide: 0.012, thin: 0.04, heel: { breast: 0.2, foot: [0.96, 0.96] } });
  }, art() {} },
  strappy: { last: { ...OPEN, long: 0.05 }, stance: { heel: 0.8, lift: 0.045, spring: 0 }, open: true, build(c) { straps(c, [[1.32, 0.05, 0], [1.16, 0.05, 0.03]], 0.02); ankleStrap(c, 0.07); c.stand(); c.plate({ wide: 0.02, thin: 0.035, bed: true, rise: 0, heel: { breast: 0.0, foot: [0.2, 0.17], bend: 0.42, at: -0.2, hollow: 0.05 } }); }, art() {} },
  blocksandal: { last: { ...OPEN, long: 0.05 }, stance: { heel: 0.55, lift: 0.06, spring: 0 }, open: true, build(c) { straps(c, [[1.24, 0.26, 0.02]], 0.025); ankleStrap(c, 0.09); c.stand(); c.plate({ wide: 0.02, thin: 0.045, bed: true, rise: 0, heel: { breast: 0.12, foot: [0.9, 0.9], bend: 0.7 } }); }, art() {} },
  wedge: { last: { ...OPEN, long: 0.06 }, stance: { heel: 0.5, lift: 0.22, spring: 0 }, open: true, build(c) { straps(c, [[1.18, 0.34, 0.03]], 0.03); ankleStrap(c, 0.09); c.stand(); c.sole({ wide: 0.03, rise: 0, bulge: 0.0, taper: 0.03, toe: 0.05, waist: 0.05, rows: 12, bed: true, shelf: 0.06 }); }, art() {} },
  slide: { last: OPEN, stance: { heel: 0.06, lift: 0.2, spring: 0 }, open: true, build(c) { const L = c.last; c.slab('strap', (x, y) => { const k = -0.99 + 1.98 * y; return [L.z(1.28 - 0.52 * x) + 0.03 * abs(k) ** 2 * (1 - x) , k, 0.012]; }, { thick: 0.055, na: 10, nb: 26 }); c.stand(); c.sole({ wide: 0.05, rise: 0.03, bulge: 0.01, taper: 0.03, toe: 0.05, bed: true, shelf: 0.1 }); }, art() {} },
  flip: { last: OPEN, stance: { heel: 0.03, lift: 0.14, spring: 0 }, open: true, build(c) { const L = c.last, t = L.z(1.52); for (const s of [1, -1]) c.strap('strap', [[t, -0.32, -0.02], [t + 0.03, -0.3 + 0.1 * s, 0.05], [L.z(1.12), s * 0.42 - 0.1, 0.02], [L.z(0.85), s * 0.8, 0.005], [L.z(0.66), s * 1, 0]], (x) => 0.06 + 0.07 * sin(PI * min(1, x * 1.1)), 0.045, { n: 24, square: 2.6 }); c.stand(); c.sole({ wide: 0.05, rise: -0.005, bulge: 0, taper: 0.02, toe: 0.03, bed: true }); }, art() {} },
  strapsandal: { last: OPEN, stance: { heel: 0.08, lift: 0.16, spring: 0 }, open: true, build(c) { straps(c, [[1.2, 0.2, 0.02], [0.82, 0.18, 0.02]], 0.035); const L = c.last; for (const z of [1.2, 0.82]) { const u = L.z(z) + 0.004; c.ring('metal', u, 0.42, 0.22, 0.16, 0.013, 0.05); } const u = L.u(1.38); c.strap('strap', [[L.z(0.7), 0.97], [u, 0.72], [L.u(1.62), 0.88], [L.u(1.66), 1]], 0.11, 0.03, { n: 18 }); c.strap('strap', [[L.z(0.7), -0.97], [u, -0.72], [L.u(1.62), -0.88], [L.u(1.66), -1]], 0.11, 0.03, { n: 18 }); c.stand(); c.sole({ wide: 0.05, rise: 0.02, bulge: 0.0, taper: 0.01, toe: 0.04, bed: true }); }, art() {} },
  cork: { last: { ...OPEN, wide: 0.05, sharp: 3.2 }, stance: { heel: 0.04, lift: 0.2, spring: 0 }, open: true, build(c) { straps(c, [[1.2, 0.27, 0.015], [0.82, 0.27, 0.015]], 0.035); const L = c.last; for (const z of [1.2, 0.82]) c.ring('metal', L.z(z) + 0.002, 0.45, 0.3, 0.17, 0.014, 0.055); c.stand(); c.sole({ wide: 0.05, rise: 0.05, bulge: 0.0, taper: 0.01, toe: 0.05, bed: true, shelf: 0.1 }); }, art() {} },
  kolhapuri: { last: { ...OPEN, long: 0.09, sharp: 2.3 }, stance: { heel: 0.05, lift: 0.055, spring: 0 }, open: true, build(c) {
    const L = c.last; for (const s of [1, -1]) c.slab('strap', (x, y) => { const k = s * lerp(0.0, 0.99, y), mid = lerp(1.12, 0.82, y ** 1.2), half = lerp(0.1, 0.2, y); return [L.z(mid + half * (1 - 2 * x)), k, 0.004]; }, { thick: 0.03, na: 8, nb: 14 });
    c.strap('trim', [[L.z(1.3), 0.0, 0.03], [L.z(1.1), 0, 0.04], [L.z(0.88), 0, 0.04]], 0.1, 0.03, { n: 16, square: 2 }); const t = L.z(1.56); c.strap('strap', [[L.z(1.3), 0, 0.02], [L.z(1.42), -0.12, 0.05], [t, -0.34, -0.03]], 0.06, 0.03, { n: 12 }); c.strap('strap', [[t + 0.02, -0.35, -0.04], [t, -0.5, 0.035], [t, -0.72, 0.035], [t + 0.02, -0.98, 0]], 0.09, 0.025, { n: 16 });
    for (const s of [1, -1]) for (let i = 0; i < 5; i++) c.stud('metal', L.z(lerp(1.08, 0.86, i / 4)), s * lerp(0.2, 0.75, i / 4), 0.017, 0.014, 0.034); c.stand(); c.plate({ wide: 0.05, thin: 0.05, bed: true, rise: 0, heel: { breast: 0.2, foot: [0.98, 0.98] } });
  }, art() {} },
  peshawari: { last: { ...OPEN, long: 0.06, sharp: 3 }, stance: { heel: 0.1, lift: 0.12, spring: 0 }, open: true, build(c) {
    const L = c.last; for (const s of [1, -1]) c.slab('strap', (x, y) => { const k = lerp(-0.98, 0.98, y), z = lerp(s > 0 ? 1.34 : 0.78, s > 0 ? 0.78 : 1.34, y); return [L.z(z + 0.17 * (1 - 2 * x)), k, s > 0 ? 0.004 : 0.032]; }, { thick: 0.03, na: 8, nb: 26 });
    const back = [[L.z(0.72), 0.97], [L.u(1.3), 0.7], [L.u(1.55), 0.85], [L.u(1.6), 1]]; for (const s of [1, -1]) c.strap('strap', back.map(([u, k]) => [u, k * s]), 0.2, 0.03, { n: 18, square: 5 }); c.strap('strap', [[L.u(1.52), -0.75, 0.03], [L.u(1.42), -0.3, 0.03], [L.u(1.4), 0, 0.03], [L.u(1.42), 0.3, 0.03], [L.u(1.5), 0.7, 0.03]], 0.09, 0.024, { n: 24 }); c.ring('metal', L.u(1.45), 0.5, 0.13, 0.13, 0.011, 0.06);
    c.stand(); c.sole({ wide: 0.045, rise: 0.01, bulge: 0, taper: 0, toe: 0.03, bed: true });
  }, art() {} },
  jutti: { last: { ...LADY, long: 0.26, sharp: 1.8, point: 0.72, high: 0.3, nose: 3, room: 0.035, toward: 0.04 }, stance: { heel: 0.04, lift: 0.05, spring: 0.05 }, build(c) { c.upper({ cut: JUTTI, round: 0.4, wall: 0.022, inside: 0.32 }); c.stand(); c.plate({ wide: 0.02, thin: 0.045, heel: { breast: 0.18, foot: [0.98, 0.98] } }); }, art: embroidery },
  mojari: { last: { ...OX, long: 0.5, sharp: 1.7, point: 0.95, high: 0.34, nose: 2.6, room: 0.04, toward: 0.06 }, stance: { heel: 0.06, lift: 0.05, spring: 0.04 }, build(c) { c.upper({ cut: JUTTI, round: 0.4, wall: 0.025, inside: 0.32 }); c.curl = { from: 2.08, size: 0.1 }; curl(c); c.stand(); c.plate({ wide: 0.012, thin: 0.045, heel: { breast: 0.2, foot: [0.98, 0.98] } }); }, art: embroidery },
};

// The long tip of a mojari turns up and back.
function curl(c) { const { from, size } = c.curl; const bend = (p, i) => { const s = p[i + 2] - from; if (s <= 0) return; const a = s / size, y = p[i + 1] - 0.03; p[i + 2] = from + (size - y) * sin(a); p[i + 1] = 0.03 + size - (size - y) * cos(a); }; for (const { pos } of c.parts) for (let i = 0; i < pos.length; i += 3) bend(pos, i); c.also = bend; }
function straps(c, list, thick) { const L = c.last; for (const [z, w, bend] of list) c.strap('strap', [-1, -0.75, -0.4, 0, 0.4, 0.75, 1].map((k) => [L.z(z) + bend * abs(k) ** 1.6, k * 0.995, 0.004]), w, thick, { n: 32, square: 5 }); }
function ankleStrap(c, w) { // around the ankle, and up from the heel
  const L = c.last, t = 1.93, ring = c.around(t).map(([u, k]) => [u - 0.02 * (1 - abs(k)), k, 0.006]), q = curve(ring.map(([u, k]) => { const x = c.on(u, k, 0.016); return [...x.p, ...x.n]; }), 40, true); c.band('strap', q.map((x) => x.slice(0, 3)), q.map((x) => x.slice(3)), w, 0.022, { closed: true, sides: 10, square: 4 });
  for (const s of [1, -1]) c.strap('strap', [[L.u(1.36), s * 0.99], [L.u(1.5), s * 0.86], [L.u(1.72), s * 0.8], [L.u(t) - 0.01, s * 0.8]], w * 0.9, 0.02, { n: 14 }); const u = L.u(t) - 0.012; c.ring('metal', u, 0.52, w * 1.35, w * 1.35, 0.009, 0.034);
}
function apron(P) { const L = P.last, e = [[L.z(0.84), 0.5], [L.z(1.1), 0.47], [L.z(1.4), 0.44], [L.z(1.62), 0.36], [L.z(1.74), 0.18], [L.z(1.77), 0], [L.z(1.74), -0.18], [L.z(1.62), -0.36], [L.z(1.4), -0.44], [L.z(1.1), -0.47], [L.z(0.84), -0.5]]; P.area([...e, [L.z(0.8), 0]], { color: P.colors.b, up: 0.1, seam: true }); P.line(e, { width: 16, up: 0.5 }); P.line(e, { width: 14, up: -0.3, dash: [3, 9] }); }
function creases(P, w = 1) { const L = P.last, r = rnd(8); for (let i = 0; i < 9; i++) { const u = L.u(1.45 + 0.09 * i), k = 0.12 + r() * 0.2, s = r() < 0.5 ? 1 : -1; P.line([[u + 0.01, s * (k - 0.3)], [u, s * k], [u + 0.012, s * (k + 0.35)]], { width: 16, up: -0.1 * w }); P.line([[u + 0.02, s * (k - 0.28)], [u + 0.01, s * k], [u + 0.022, s * (k + 0.33)]], { width: 16, up: 0.09 * w }); } for (let i = 0; i < 3; i++) P.line(across(L, 1.32 - i * 0.07, 0.015, 0.5), { width: 12, up: -0.08 * w }); }
function embroidery(P) {
  const L = P.last, gold = P.colors.d ?? '#d9b25c', m = P.colors.d ? { metal: 0.8, shine: 0.5 } : {}, T = (pts, o = {}) => P.line(pts, { color: gold, width: 5, up: 0.45, ...m, ...o });
  const petal = (u, k, a, l, w) => { const c = cos(a), s = sin(a), q = (x, y) => [u + (x * c - y * s) * l, k + (x * s + y * c) * l * 2]; return [q(0, 0), q(0.4, w), q(1, 0), q(0.4, -w)]; };
  const flower = (u, k, r, n = 8) => { for (let i = 0; i < n; i++) { T(petal(u, k, (i / n) * 2 * PI, r, 0.22), { closed: true, width: 4 }); } P.dot(u, k, r * 170, { color: P.colors.b ?? '#fff', up: 0.6 }); };
  const mid = L.z(1.42); flower(mid, 0, 0.055, 12); flower(L.z(1.8), 0, 0.028, 8); both((s) => {
    T([[L.z(1.12), 0.12 * s], [L.z(1.3), 0.34 * s], [L.z(1.6), 0.4 * s], [L.z(1.85), 0.2 * s]], { width: 6 }); P.holes([[L.z(1.1), 0.24 * s], [L.z(1.3), 0.45 * s], [L.z(1.62), 0.5 * s], [L.z(1.9), 0.3 * s]], 17, 4.4, { color: gold, up: 0.7, metal: 1 });
    for (let i = 0; i < 6; i++) { const u = lerp(L.z(1.15), L.u(1.5), i / 5); flower(u, 0.8 * s, 0.022, 6); } T([[L.z(1.7), 0.94 * s], [L.z(1.2), 0.95 * s], [L.z(0.8), 0.95 * s], [L.u(1.4), 0.94 * s]], { width: 7 }); P.holes([[L.z(1.7), 0.88 * s], [L.z(1.2), 0.89 * s], [L.z(0.8), 0.89 * s], [L.u(1.4), 0.86 * s]], 20, 3.6, { color: P.colors.b ?? '#fff', up: 0.6 });
  });
}

// ---------------------------------------------------------------- designs: [id, name, group, for whom, model, material, colors, sole]
const RUB = { sole: '#f1efe9', out: '#d8d4ca' }, BLK = { sole: '#1b1b1d', out: '#141416' }, GUM = { sole: '#a8743d', out: '#96632f' };
const T = 'Sneakers', F = 'Formal', B = 'Boots', N = 'Sandals', I = 'Indian', H = 'Heels and flats';
const list = [
  ['court_white', 'White court sneakers', T, 'any', 'court', 'smooth', { a: '#f3f2ee', b: '#f3f2ee', lace: '#f6f5f2', lining: '#e6e3dc', stitch: '#d8d6d0', ...RUB }],
  ['court_green', 'White sneakers, green heel', T, 'any', 'court', 'smooth', { a: '#f2f1ec', b: '#1d5c3f', lace: '#f6f5f2', lining: '#e6e3dc', stitch: '#d8d6d0', ...RUB }],
  ['court_navy', 'Navy leather sneakers', T, 'any', 'court', 'grain', { a: '#1c2740', b: '#1c2740', lace: '#f0eee8', lining: '#3a3f4b', stitch: '#5b6785', ...RUB }],
  ['court_tan', 'Tan leather sneakers', T, 'any', 'court', 'smooth', { a: '#9a6236', b: '#824f29', lace: '#e8dcc8', lining: '#c9a578', stitch: '#d9b88c', ...RUB }],
  ['court_black', 'All black sneakers', T, 'any', 'court', 'smooth', { a: '#1a1a1c', b: '#1a1a1c', lace: '#1c1c1e', lining: '#232326', stitch: '#38383c', ...BLK }],
  ['run_grey', 'Grey running shoes', T, 'any', 'runner', 'mesh', { a: '#9aa0a6', b: '#5c6269', d: '#f2f3f4', lace: '#eceeef', lining: '#6d7379', tongue: '#8a9096', ...RUB }],
  ['run_black', 'Black running shoes', T, 'any', 'runner', 'mesh', { a: '#232427', b: '#141416', d: '#f0f0f0', lace: '#202023', lining: '#2c2d31', tongue: '#26272b', sole: '#f2f1ee', out: '#1a1a1c' }],
  ['run_blue', 'Blue and lime running shoes', T, 'masculine', 'runner', 'knit', { a: '#1d4f9c', b: '#143a78', d: '#c8ee3c', lace: '#c8ee3c', lining: '#1a3f7c', tongue: '#1d4f9c', sole: '#f4f4f1', out: '#c8ee3c' }],
  ['run_pink', 'Rose running shoes', T, 'feminine', 'runner', 'knit', { a: '#e3a3ae', b: '#cf7f8e', d: '#ffffff', lace: '#fff6f4', lining: '#eec1c8', tongue: '#e3a3ae', ...RUB }],
  ['run_red', 'Red running shoes', T, 'masculine', 'runner', 'mesh', { a: '#b5202a', b: '#7e141c', d: '#ffffff', lace: '#f4f2f0', lining: '#8d1a22', tongue: '#a81e27', ...RUB }],
  ['chunky_white', 'Chunky white sneakers', T, 'any', 'chunky', 'mesh', { a: '#efeeea', b: '#f5f4f1', d: '#d9d7d1', lace: '#f7f6f4', lining: '#e2dfd9', tongue: '#f0efec', ...RUB }],
  ['chunky_beige', 'Chunky beige and brown', T, 'any', 'chunky', 'mesh', { a: '#d8c9ae', b: '#b99b73', d: '#6d4a2f', lace: '#efe6d6', lining: '#cbb898', tongue: '#d8c9ae', sole: '#efe7d8', out: '#8c6a45' }],
  ['chunky_black', 'Chunky black sneakers', T, 'any', 'chunky', 'mesh', { a: '#26262a', b: '#17171a', d: '#4b4c52', lace: '#1c1c1f', lining: '#2a2a2e', tongue: '#202024', ...BLK }],
  ['skate_black', 'Black suede skate shoes', T, 'any', 'skate', 'canvas', { a: '#1f1f22', b: '#19191b', d: '#f1efe9', lace: '#f3f1ec', lining: '#e9e5da', stitch: '#efece4', tongue: '#1f1f22', sole: '#f1eee6', out: '#a8743d' }],
  ['skate_olive', 'Olive skate shoes', T, 'any', 'skate', 'canvas', { a: '#5d6240', b: '#4b5034', d: '#efe8d5', lace: '#efe8d5', lining: '#d9d0b8', stitch: '#e3dcc4', tongue: '#5d6240', ...GUM }],
  ['skate_wine', 'Wine skate shoes', T, 'any', 'skate', 'canvas', { a: '#6d1f30', b: '#5a1827', d: '#f1ece4', lace: '#f4f0ea', lining: '#e9e0d6', stitch: '#ecdcd6', tongue: '#6d1f30', sole: '#f1eee6', out: '#a8743d' }],
  ['slip_check', 'Checked slip-ons', T, 'any', 'slipon', 'canvas', { a: '#f0ece2', b: '#1b1b1d', d: '#1b1b1d', lining: '#e9e5da', sole: '#f1eee6', out: '#a8743d' }],
  ['slip_cream', 'Cream canvas slip-ons', T, 'any', 'slipon', 'canvas', { a: '#e9dfc9', b: '#dccfb3', e: '#b9ab8d', lining: '#efe8d8', stitch: '#b7a684', ...GUM }],
  ['high_black', 'Black canvas high-tops', T, 'any', 'high', 'canvas', { a: '#1c1c1f', b: '#f0ede5', d: '#b3202b', lace: '#f3f1ec', lining: '#ece7da', stitch: '#eceae4', tongue: '#1c1c1f', sole: '#f2efe7', out: '#9b7248' }],
  ['high_red', 'Red canvas high-tops', T, 'any', 'high', 'canvas', { a: '#a81d2a', b: '#f0ede5', d: '#1d2c5a', lace: '#f3f1ec', lining: '#ece7da', stitch: '#f0dcd8', tongue: '#a81d2a', sole: '#f2efe7', out: '#9b7248' }],
  ['high_white', 'White leather high-tops', T, 'any', 'high', 'grain', { a: '#f0eeea', b: '#f3f1ec', d: '#c9c4ba', lace: '#f5f4f1', lining: '#e6e2d9', stitch: '#cfcac0', tongue: '#f0eeea', ...RUB }],

  ['oxford_black', 'Black Oxfords', F, 'any', 'oxford', 'smooth', { a: '#141315', lace: '#101012', lining: '#b08a5c', stitch: '#2b2a2d', welt: '#1a1719', heel: '#1a1719', out: '#6f5236' }],
  ['oxford_patent', 'Patent Oxfords', F, 'any', 'oxford', 'patent', { a: '#0d0d0f', lace: '#0c0c0e', lining: '#1c1c1f', stitch: '#19191b', welt: '#0f0f11', heel: '#0f0f11', out: '#2a2422' }],
  ['oxford_cognac', 'Cognac Oxfords', F, 'masculine', 'oxford', 'smooth', { a: '#8a4b22', b: '#743c19', lace: '#4b2a14', lining: '#c79c69', stitch: '#5a2f13', welt: '#6b4325', heel: '#4b2d18', out: '#9b7248' }],
  ['brogue_tan', 'Tan brogues', F, 'any', 'brogue', 'smooth', { a: '#a5652f', b: '#97581f', lace: '#5c3416', lining: '#cfa674', stitch: '#6d3d16', welt: '#7c4f29', heel: '#54321a', out: '#9b7248' }],
  ['brogue_oxblood', 'Oxblood brogues', F, 'any', 'brogue', 'smooth', { a: '#571a1e', b: '#4a1418', lace: '#2f1012', lining: '#b88c61', stitch: '#2d0c0f', welt: '#3a1d18', heel: '#2c1614', out: '#8a6440' }],
  ['brogue_two', 'Two-tone brogues', F, 'any', 'brogue', 'smooth', { a: '#efe8da', b: '#5a3218', lace: '#5a3218', lining: '#d4b184', stitch: '#7c5a38', welt: '#5a3b22', heel: '#4b2d18', out: '#9b7248' }],
  ['derby_brown', 'Dark brown Derbys', F, 'masculine', 'derby', 'grain', { a: '#3f2718', b: '#3f2718', lace: '#2a1a10', lining: '#b88c61', stitch: '#8a6440', welt: '#33211a', heel: '#2a1b14', out: '#1b1614' }],
  ['derby_navy', 'Navy suede Derbys', F, 'masculine', 'derby', 'suede', { a: '#26324c', b: '#26324c', lace: '#1b2438', lining: '#c2a47c', stitch: '#4c5a78', welt: '#8a6440', heel: '#6b4c30', out: '#b5835a' }],
  ['monk_brown', 'Double monk straps', F, 'masculine', 'monk', 'smooth', { a: '#6a3a1c', lining: '#c79c69', stitch: '#432310', welt: '#4f311d', heel: '#3d2415', out: '#9b7248', metal: '#d8b25a' }],
  ['monk_black', 'Black monk straps', F, 'masculine', 'monk', 'smooth', { a: '#151416', lining: '#a98458', stitch: '#2c2b2e', welt: '#1b191b', heel: '#1b191b', out: '#5c452e', metal: '#d4d4d8' }],
  ['penny_burgundy', 'Burgundy penny loafers', F, 'any', 'penny', 'smooth', { a: '#5c1a20', lining: '#c49a6a', stitch: '#350c10', welt: '#3b1a18', heel: '#2c1614', out: '#8a6440' }],
  ['penny_black', 'Black penny loafers', F, 'any', 'penny', 'smooth', { a: '#161517', lining: '#b08a5c', stitch: '#2c2b2e', welt: '#1a1819', heel: '#1a1819', out: '#6f5236' }],
  ['tassel_tan', 'Tan suede tassel loafers', F, 'any', 'tassel', 'suede', { a: '#a87442', lining: '#d3ae7e', stitch: '#7a4f28', welt: '#7c5533', heel: '#5b3a20', out: '#9b7248' }],
  ['tassel_brown', 'Brown tassel loafers', F, 'masculine', 'tassel', 'smooth', { a: '#4b2a17', lining: '#c49a6a', stitch: '#2a170b', welt: '#38211a', heel: '#2c1a12', out: '#8a6440' }],
  ['driver_navy', 'Navy driving shoes', F, 'any', 'driver', 'suede', { a: '#223055', lining: '#d3ae7e', stitch: '#8794b8', sole: '#7a5230', out: '#6b4527', metal: '#d8d8dc' }],
  ['driver_tan', 'Tan driving shoes', F, 'any', 'driver', 'grain', { a: '#b27a45', lining: '#e0c59d', stitch: '#efe0c4', sole: '#5e3d22', out: '#4c3019', metal: '#d8b25a' }],

  ['chelsea_black', 'Black Chelsea boots', B, 'any', 'chelsea', 'smooth', { a: '#161517', lining: '#8a6a48', stitch: '#2c2b2e', welt: '#1a1819', heel: '#1a1819', out: '#1d1a18' }],
  ['chelsea_suede', 'Sand suede Chelsea boots', B, 'any', 'chelsea', 'suede', { a: '#b08d62', e: '#8d6f4b', lining: '#d9bd93', stitch: '#86673f', welt: '#8a6440', heel: '#6b4c30', out: '#a97a4c' }],
  ['chelsea_brown', 'Brown Chelsea boots', B, 'any', 'chelsea', 'smooth', { a: '#5b321a', e: '#2b1a10', lining: '#b88c61', stitch: '#361c0d', welt: '#46291a', heel: '#352015', out: '#7a5636' }],
  ['chukka_sand', 'Desert boots', B, 'any', 'chukka', 'suede', { a: '#c29f6e', lace: '#a8834f', lining: '#e0c69c', stitch: '#e8d6b4', tongue: '#b8945f', sole: '#c9a773', out: '#b28d58' }],
  ['chukka_brown', 'Dark brown chukkas', B, 'masculine', 'chukka', 'suede', { a: '#4c3021', lace: '#2e1c12', lining: '#b88c61', stitch: '#7c5a40', tongue: '#432a1c', sole: '#2a1d17', out: '#1d1511' }],
  ['combat_black', 'Black combat boots', B, 'any', 'combat', 'smooth', { a: '#141416', lace: '#111113', lining: '#26262a', stitch: '#d9b44c', tongue: '#18181a', ...BLK }],
  ['combat_cherry', 'Cherry combat boots', B, 'any', 'combat', 'smooth', { a: '#5a1219', lace: '#141214', lining: '#2a1a1c', stitch: '#d9b44c', tongue: '#4b0f15', ...BLK }],
  ['work_wheat', 'Wheat work boots', B, 'any', 'work', 'suede', { a: '#c08a45', d: '#4a2c18', lace: '#7a4e24', lining: '#4a2c18', stitch: '#f0dfb8', tongue: '#b07d3d', sole: '#c89d63', out: '#a87b45' }],
  ['work_brown', 'Brown hiking boots', B, 'any', 'work', 'grain', { a: '#5d3a22', d: '#2b1c13', lace: '#b03a2a', lining: '#2b1c13', stitch: '#c99c62', tongue: '#54341f', sole: '#2b2521', out: '#1c1816' }],
  ['ankle_black', 'Black heeled ankle boots', B, 'feminine', 'ankle', 'smooth', { a: '#161517', lining: '#5b4632', stitch: '#2c2b2e', welt: '#161517', heel: '#161517', out: '#1d1a18' }],
  ['ankle_wine', 'Wine velvet-look ankle boots', B, 'feminine', 'ankle', 'suede', { a: '#5e1a2c', lining: '#c49a86', stitch: '#3d0e1b', welt: '#4b1422', heel: '#4b1422', out: '#2a1416' }],
  ['ankle_tan', 'Tan ankle boots', B, 'feminine', 'ankle', 'smooth', { a: '#a56a3c', lining: '#dcb88c', stitch: '#6d4120', welt: '#6b4325', heel: '#7d5030', stack: 1, out: '#8a6440' }],
  ['knee_black', 'Black knee boots', B, 'feminine', 'knee', 'smooth', { a: '#151416', lining: '#5b4632', stitch: '#2c2b2e', welt: '#151416', heel: '#151416', out: '#1d1a18' }],
  ['knee_brown', 'Brown knee boots', B, 'feminine', 'knee', 'smooth', { a: '#6b3d20', lining: '#cfa67a', stitch: '#42230f', welt: '#4b2d18', heel: '#5b3a20', stack: 1, out: '#7a5636' }],

  ['pump_black', 'Black stilettos', H, 'feminine', 'pump', 'smooth', { a: '#121114', lining: '#d8bfa2', welt: '#121114', heel: '#121114', out: '#1a1719' }],
  ['pump_red', 'Red patent stilettos', H, 'feminine', 'pump', 'patent', { a: '#b01020', lining: '#e6cbb0', welt: '#b01020', heel: '#b01020', out: '#2a1416' }],
  ['pump_nude', 'Nude stilettos', H, 'feminine', 'pump', 'patent', { a: '#cf9f82', lining: '#ecd6c2', welt: '#cf9f82', heel: '#cf9f82', out: '#b48a6d' }],
  ['pump_snake', 'Snake-print stilettos', H, 'feminine', 'pump', 'snake', { a: '#b9ac96', lining: '#e3d3bd', welt: '#3b342c', heel: '#3b342c', out: '#2a2420' }],
  ['block_navy', 'Navy suede block heels', H, 'feminine', 'block', 'suede', { a: '#1f2b4d', lining: '#dcc3a4', welt: '#1f2b4d', heel: '#1f2b4d', out: '#2b2420' }],
  ['block_emerald', 'Emerald block heels', H, 'feminine', 'block', 'suede', { a: '#0f5a45', lining: '#dcc3a4', welt: '#0f5a45', heel: '#0f5a45', out: '#2b2420' }],
  ['mary_black', 'Black Mary Janes', H, 'feminine', 'mary', 'patent', { a: '#121114', lining: '#caa984', welt: '#121114', heel: '#121114', out: '#1a1719', metal: '#d8d8dc' }],
  ['mary_red', 'Cherry Mary Janes', H, 'feminine', 'mary', 'smooth', { a: '#7a1622', lining: '#d9b99a', welt: '#4b0f15', heel: '#4b0f15', out: '#2a1416', metal: '#d8b25a' }],
  ['ballet_nude', 'Nude ballet flats', H, 'feminine', 'ballet', 'smooth', { a: '#d3a68c', lining: '#efdcca', welt: '#b78a70', heel: '#a57a61', out: '#a57a61' }],
  ['ballet_black', 'Black ballet flats', H, 'feminine', 'ballet', 'smooth', { a: '#151417', lining: '#d8bfa2', welt: '#151417', heel: '#151417', out: '#2a2422' }],
  ['ballet_gold', 'Gold ballet flats', H, 'feminine', 'ballet', 'grain', { a: '#c9a35a', lining: '#efdcc0', welt: '#8f6f36', heel: '#8f6f36', out: '#8a6a40', shimmer: 1 }],
  ['strappy_gold', 'Gold strappy heels', H, 'feminine', 'strappy', 'smooth', { a: '#d0a852', bed: '#e2c48c', welt: '#c29a48', heel: '#c29a48', out: '#8a6a40', metal: '#e2bd62', shimmer: 1 }],
  ['strappy_black', 'Black strappy heels', H, 'feminine', 'strappy', 'smooth', { a: '#131215', bed: '#2a2628', welt: '#131215', heel: '#131215', out: '#1a1719', metal: '#d8d8dc' }],
  ['strappy_silver', 'Silver strappy heels', H, 'feminine', 'strappy', 'smooth', { a: '#c3c6cc', bed: '#dcdde0', welt: '#b2b5bb', heel: '#b2b5bb', out: '#7c7e83', metal: '#e0e0e4', shimmer: 1 }],
  ['sandal_blush', 'Blush block sandals', H, 'feminine', 'blocksandal', 'suede', { a: '#d79a94', bed: '#e8c9b8', welt: '#c98882', heel: '#d79a94', out: '#a57a61', metal: '#e2bd62' }],
  ['sandal_white', 'White block sandals', H, 'feminine', 'blocksandal', 'smooth', { a: '#f0ede7', bed: '#e3d3bd', welt: '#e6e1d8', heel: '#f0ede7', out: '#a57a61', metal: '#e2bd62' }],
  ['wedge_rope', 'Rope wedges', H, 'feminine', 'wedge', 'canvas', { a: '#23304f', bed: '#d8bd92', sole: '#cda874', soleGrain: 'rope', out: '#8a6440', metal: '#d8b25a' }],
  ['wedge_tan', 'Tan cork wedges', H, 'feminine', 'wedge', 'smooth', { a: '#a5683a', bed: '#d3ae7e', sole: '#c99c66', soleGrain: 'cork', out: '#5c3c24', metal: '#d8b25a' }],

  ['slide_black', 'Black slides', N, 'any', 'slide', 'rubber', { a: '#1a1a1c', bed: '#1c1c1f', ...BLK }],
  ['slide_white', 'White leather slides', N, 'any', 'slide', 'grain', { a: '#efede8', bed: '#e9e6df', ...RUB }],
  ['flip_blue', 'Blue flip-flops', N, 'any', 'flip', 'rubber', { a: '#1d3f8c', bed: '#f1efe9', sole: '#1d3f8c', out: '#17336f' }],
  ['flip_brown', 'Leather flip-flops', N, 'any', 'flip', 'grain', { a: '#5a351d', bed: '#8a5a34', sole: '#2b1c13', out: '#1f1510' }],
  ['cork_brown', 'Cork sandals, two straps', N, 'any', 'cork', 'suede', { a: '#6d4a30', bed: '#d3b58c', sole: '#c49a66', soleGrain: 'cork', out: '#3a2a1e', metal: '#c9a24e' }],
  ['cork_black', 'Black cork sandals', N, 'any', 'cork', 'grain', { a: '#19191b', bed: '#cdb087', sole: '#bd935f', soleGrain: 'cork', out: '#1c1a19', metal: '#d4d4d8' }],
  ['strap_brown', 'Brown leather sandals', N, 'masculine', 'strapsandal', 'grain', { a: '#5b361e', bed: '#8a5f3a', sole: '#2a1d15', out: '#1c1410', metal: '#c9a24e' }],
  ['strap_black', 'Black trekking sandals', N, 'masculine', 'strapsandal', 'canvas', { a: '#202124', bed: '#3a3b40', ...BLK, metal: '#4a4b50' }],

  ['kolha_tan', 'Tan Kolhapuri chappals', I, 'any', 'kolhapuri', 'grain', { a: '#a8652f', trim: '#6b2f18', bed: '#b87a42', welt: '#8a5228', heel: '#6b3f1e', stack: 1, out: '#6b4527', metal: '#d8b25a' }],
  ['kolha_red', 'Maroon Kolhapuri chappals', I, 'any', 'kolhapuri', 'grain', { a: '#6e1f1c', trim: '#c79a3e', bed: '#a8703e', welt: '#7a4a26', heel: '#5b361e', stack: 1, out: '#5b3a22', metal: '#d8b25a' }],
  ['pesh_brown', 'Brown Peshawari sandals', I, 'masculine', 'peshawari', 'smooth', { a: '#5a3119', bed: '#9a6a3f', sole: '#2a1b12', out: '#1c1410', metal: '#d8b25a' }],
  ['pesh_black', 'Black Peshawari sandals', I, 'masculine', 'peshawari', 'smooth', { a: '#17161a', bed: '#5c452e', ...BLK, metal: '#d4d4d8' }],
  ['jutti_red', 'Red bridal juttis', I, 'feminine', 'jutti', 'suede', { a: '#9c1626', b: '#f3e7cf', d: '#d9b25c', lining: '#d9b98c', welt: '#7a5a34', heel: '#6b4c2c', out: '#8a6440' }],
  ['jutti_pink', 'Pink embroidered juttis', I, 'feminine', 'jutti', 'canvas', { a: '#d6568a', b: '#ffffff', d: '#e8c46a', lining: '#efd2b0', welt: '#8a6440', heel: '#7a5a34', out: '#8a6440' }],
  ['jutti_mint', 'Mint and gold juttis', I, 'feminine', 'jutti', 'canvas', { a: '#8fc9b2', b: '#ffffff', d: '#d9b25c', lining: '#efe0c4', welt: '#8a6440', heel: '#7a5a34', out: '#8a6440' }],
  ['mojari_gold', 'Gold mojaris', I, 'masculine', 'mojari', 'canvas', { a: '#c4a056', b: '#7a1c22', d: '#ead08e', lining: '#d9b98c', welt: '#7a5a34', heel: '#6b4c2c', out: '#8a6440', shimmer: 0.5 }],
  ['mojari_maroon', 'Maroon velvet mojaris', I, 'masculine', 'mojari', 'suede', { a: '#5a1220', b: '#f3e7cf', d: '#d9b25c', lining: '#c9a578', welt: '#6b4c2c', heel: '#5b3e24', out: '#7a5636' }],
  ['mojari_cream', 'Ivory wedding mojaris', I, 'masculine', 'mojari', 'canvas', { a: '#ebe0c8', b: '#a5202c', d: '#cfa550', lining: '#d9b98c', welt: '#8a6440', heel: '#7a5a34', out: '#8a6440' }],
];
export const SHOE_GROUPS = [T, F, B, H, N, I];
export const SHOES = list.map(([key, name, group, style, model, grain, colors]) => ({ id: `sh_${key}`, name, group, style, model, grain, colors, category: 'Shoes', wear: { shoes: { item: `sh_${key}`, own: true, made: true } }, thumb: `thumbs/shoes/${key}.webp` }));
const byId = new Map(SHOES.map((s) => [s.id, s]));

// ---------------------------------------------------------------- from parts to something the body can wear
const lasts = new Map(), built = new Map();

function build(assets, name) {
  if (built.has(name)) return built.get(name);
  const { body } = assets, model = MODELS[name], base = body.get('base'), foot = measureFoot(body, base);
  if (!lasts.has(name)) lasts.set(name, new Last(foot, model.last));
  const c = new Cobbler(lasts.get(name), model.stance); model.build(c);
  // joined by material, so that each is drawn once
  const kinds = [...new Set(c.parts.map((p) => p.kind))], pos = [], uv = [], idx = [], weld = [], cuts = [];
  for (const kind of kinds) { const from = idx.length; for (const p of c.parts) if (p.kind === kind) { const at = pos.length / 3; for (const x of p.pos) pos.push(x); for (const x of p.uv) uv.push(x); for (const x of p.idx) idx.push(x + at); weld.push([at, p]); } cuts.push([from, idx.length - from, kind]); }
  const n = pos.length / 3, stood = tiptoe(body, base.slice(), model.stance.heel), Q = body.get('quads'), limit = body.info.bodyVertices;
  // every point rides on the nearest bit of skin
  const out = { ref: new Uint16Array(n * 6), bary: new Float32Array(n * 6), offset: new Float32Array(n * 6), skinIndex: new Uint8Array(n * 8), skinWeight: new Uint8Array(n * 8), uv: new Float32Array(n * 4), vertex: new Uint32Array(n * 2), tri: new Uint32Array(idx.length * 2), hide: new Uint8Array(Math.ceil(limit / 8)), cuts: [] };
  const top = max(...c.last.S.at(-1)[0].map((p) => p[1])) + 0.6;
  const forms = [];
  for (const [half, side] of [[0, 1], [1, -1]]) {
    const near = new Map(), spots = [];
    for (let q = 0; q < Q.length; q += 4) { let use = true; for (let k = 0; k < 4; k++) { const v = Q[q + k]; if (v >= limit || stood[v * 3] * side < 0.3 || base[v * 3 + 1] > foot.floor + top) use = false; } if (use) for (let k = 0; k < 4; k++) { const v = Q[q + k]; if (!near.has(v)) { near.set(v, []); spots.push(v); } near.get(v).push([Q[q], Q[q + 1], Q[q + 2]], [Q[q], Q[q + 2], Q[q + 3]]); } }
    const X = spots.map((v) => [stood[v * 3], stood[v * 3 + 1], stood[v * 3 + 2]]);
    for (let i = 0; i < n; i++) {
      const p = [pos[i * 3] * side, pos[i * 3 + 1] + foot.floor, pos[i * 3 + 2]], o = n * half + i; let best = 0, d = 1e9;
      for (let s = 0; s < X.length; s++) { const x = X[s], e = (x[0] - p[0]) ** 2 + (x[1] - p[1]) ** 2 + (x[2] - p[2]) ** 2; if (e < d) { d = e; best = s; } }
      const v = spots[best], t = near.get(v)[0]; // only a rough place: the shape itself comes from the form below
      for (let k = 0; k < 3; k++) { out.ref[o * 3 + k] = t[k]; out.bary[o * 3 + k] = t[k] === v ? 1 : 0; out.offset[o * 3 + k] = p[k] - stood[v * 3 + k]; }
      const y = p[1] - foot.floor, toe = smooth(p[2], 1.05, 1.5) * (1 - smooth(y, 1, 1.4)), leg = smooth(y, 0.75, 1.5), knee = 0.15 + 0.8 * smooth(y, 2, 3.8), top = smooth(y, 3.9, 5), w = [toe * (1 - leg), (1 - toe) * (1 - leg), leg * (1 - knee), leg * knee * (1 - top), leg * knee * top], ids = [39, 38, 37, 36, 35].map((q) => q + 30 * half);
      const four = w.map((x, j) => [x, ids[j]]).sort((q, r) => r[0] - q[0]).slice(0, 4), sum = four.reduce((q, r) => q + r[0], 0); let left = 255; four.forEach(([x, id], j) => { const q = j === 3 ? left : min(left, Math.round((x / sum) * 255)); left -= q; out.skinIndex[o * 4 + j] = id; out.skinWeight[o * 4 + j] = q; });
      out.uv[o * 2] = uv[i * 2]; out.uv[o * 2 + 1] = uv[i * 2 + 1]; out.vertex[o] = o;
    }
    forms.push(form(X, spots, pos, n, side, foot.floor));
    // the points along the seam of a closed part are one point
    for (const [at, p] of weld) if (p.seam) for (let i = 0; i < p.pos.length / 3; i += p.seam) if (i + p.seam - 1 < p.pos.length / 3) out.vertex[n * half + at + i + p.seam - 1] = n * half + at + i;
  }
  let at = 0; for (const [from, count, kind] of cuts) { const start = at; for (const half of [0, 1]) for (let t = from; t < from + count; t += 3) { const [a, b, d] = [idx[t], idx[t + 1], idx[t + 2]]; out.tri.set(half ? [n + a, n + d, n + b] : [a, b, d], at); at += 3; } out.cuts.push([start, at - start, kind]); }
  if (!model.open) { // skin inside the shoe gives way a little, and what lies deep is left out
    const { last } = c, tall = !c.line, rim = tall ? last.S.at(-1)[0][0][1] : 0, line = c.line ?? (() => rim); out.tuck = new Float32Array(limit);
    for (let v = 0; v < limit; v++) { const y = base[v * 3 + 1] - foot.floor, z = base[v * 3 + 2]; if (y > (tall ? rim : 1.1) || abs(base[v * 3]) < 0.3 || abs(base[v * 3]) > 4) continue; const under = line(z) - y; out.tuck[v] = 0.075 * smooth(under, -0.05, 0.08); if (under > (tall ? 0.2 : 0.42)) out.hide[v >> 3] |= 1 << (v & 7); }
  }
  out.place = (points) => { const r = new Float32Array(n * 6); forms.forEach((f, half) => f(points, r, n * 3 * half)); return r; };
  out.model = model; out.last = c.last; out.maker = c; built.set(name, out); return out;
}

// A shoe keeps its smooth form on every foot. A coarse grid around it follows the skin nearby, each knot by the best
// straight mapping of its surroundings, and the shoe follows the grid.
function form(X, spots, pos, n, side, floorAt) {
  const step = 0.38, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], at = (i, k) => (k === 0 ? pos[i * 3] * side : pos[i * 3 + k] + (k === 1 ? floorAt : 0));
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const x = at(i, k); if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
  const N = lo.map((l, k) => floor((hi[k] - l) / step) + 2), few = max(1, floor(X.length / 340)), use = X.map((_, i) => i).filter((i) => i % few === 0), m = use.length, knots = N[0] * N[1] * N[2], share = new Float32Array(knots * m);
  for (let a = 0, g = 0; a < N[0]; a++) for (let b = 0; b < N[1]; b++) for (let c = 0; c < N[2]; c++, g++) {
    const o = [lo[0] + a * step, lo[1] + b * step, lo[2] + c * step], d = use.map((i) => (X[i][0] - o[0]) ** 2 + (X[i][1] - o[1]) ** 2 + (X[i][2] - o[2]) ** 2), least = min(...d), w = d.map((x) => Math.exp(-(x - least) / 0.2)), M = Array.from({ length: 4 }, () => new Float64Array(5));
    use.forEach((i, j) => { const q = [1, X[i][0] - o[0], X[i][1] - o[1], X[i][2] - o[2]]; for (let r = 0; r < 4; r++) for (let e = 0; e < 4; e++) M[r][e] += w[j] * q[r] * q[e]; });
    const all = M[0][0]; for (let r = 1; r < 4; r++) M[r][r] += all * 0.012; M[0][4] = 1;
    for (let r = 0; r < 4; r++) { const v = M[r][r] || 1e-9; for (let e = r; e < 5; e++) M[r][e] /= v; for (let q = 0; q < 4; q++) if (q !== r) { const f = M[q][r]; for (let e = r; e < 5; e++) M[q][e] -= f * M[r][e]; } }
    use.forEach((i, j) => { share[g * m + j] = w[j] * (M[0][4] + M[1][4] * (X[i][0] - o[0]) + M[2][4] * (X[i][1] - o[1]) + M[3][4] * (X[i][2] - o[2])); });
  }
  const spot = new Uint32Array(n), part = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const c = [0, 1, 2].map((k) => { const x = (at(i, k) - lo[k]) / step, f = min(N[k] - 2, floor(x)); part[i * 3 + k] = x - f; return f; }); spot[i] = (c[0] * N[1] + c[1]) * N[2] + c[2]; }
  const move = new Float32Array(knots * 3), J = [N[1] * N[2], N[2], 1];
  return (points, r, from) => {
    const D = new Float32Array(m * 3); use.forEach((i, j) => { for (let k = 0; k < 3; k++) D[j * 3 + k] = points[spots[i] * 3 + k] - X[i][k]; });
    for (let g = 0; g < knots; g++) { let x = 0, y = 0, z = 0; for (let j = 0, q = g * m; j < m; j++, q++) { const w = share[q]; x += w * D[j * 3]; y += w * D[j * 3 + 1]; z += w * D[j * 3 + 2]; } move[g * 3] = x; move[g * 3 + 1] = y; move[g * 3 + 2] = z; }
    for (let i = 0; i < n; i++) { const g = spot[i], a = part[i * 3], b = part[i * 3 + 1], c = part[i * 3 + 2]; for (let k = 0; k < 3; k++) { let v = 0; for (let e = 0; e < 8; e++) v += (e & 4 ? a : 1 - a) * (e & 2 ? b : 1 - b) * (e & 1 ? c : 1 - c) * move[(g + (e & 4 ? J[0] : 0) + (e & 2 ? J[1] : 0) + (e & 1)) * 3 + k]; r[from + i * 3 + k] = at(i, k) + v; } }
  };
}

// Adds the catalog to the things a person can wear. The shapes are made when they are first asked for.
export function addShoes(assets) {
  const { items } = assets; if (items.shoes) return; items.shoes = true;
  for (const s of SHOES) items.info.items.push({ id: s.id, kind: 'shoes', made: true, model: s.model, stance: MODELS[s.model].stance, metres: 0.4, lum: 0.2, alpha: false, license: 'Made for this app' });
  const get = items.get; items.get = (name) => { const s = byId.get(name.slice(0, name.lastIndexOf('.'))); return s ? build(assets, s.model)[name.slice(name.lastIndexOf('.') + 1)] : get(name); };
}

const SURE = { sole: 'rubber', outsole: 'tread', welt: 'stack', heel: 'smooth', bed: 'smooth', lace: 'ribbed', lining: 'canvas' };
// Puts a pair on. colors: chosen by hand for the shoe, its second color and its sole.
export function wearShoes(human, id, colors = []) {
  const item = human.wear('shoes', id, new THREE.MeshStandardMaterial()), geo = item.mesh.geometry, { cuts } = build(human.assets, byId.get(id).model);
  geo.clearGroups(); cuts.forEach(([from, count], i) => geo.addGroup(from, count, i)); item.mesh.material.dispose(); item.mesh.material = shoeMaterials(human.assets, id, colors); return item;
}

export function shoeMaterials(assets, id, picked = []) {
  const design = byId.get(id), { cuts, model, last, maker } = build(assets, design.model), c = { ...design.colors }, was = c.a;
  c.b ??= c.a; if (picked[0]) { for (const k of ['a', 'b', 'tongue', 'welt', 'heel']) if (c[k] === was) c[k] = picked[0]; c.a = picked[0]; } if (picked[1]) c.b = picked[1]; if (picked[2]) { c.sole = picked[2]; if (c.heel) c.heel = c.welt = picked[2]; }
  const plain = (kind, color, grain, more = {}) => { const g = tile(grain), m = new THREE.MeshStandardMaterial({ color, map: g.shade, normalMap: g.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: GRAIN[grain].rough, ...more }); m.name = kind; m.userData.shoe = true; return m; };
  const shine = c.shimmer ? { metalness: 0.75 * c.shimmer, roughness: 0.34 } : {};
  return cuts.map(([, , kind]) => {
    if (kind === 'upper') { const P = new Paint(last, design.grain, c); model.art(P, maker); const m = new THREE.MeshStandardMaterial({ ...P.finish(), roughness: 1, metalness: 1 }); if (c.shimmer) { m.metalnessMap = null; m.metalness = shine.metalness; m.roughnessMap = null; m.roughness = shine.roughness; } else m.metalnessMap = m.roughnessMap; m.name = 'upper'; m.userData.shoe = true; m.addEventListener('dispose', () => { m.map.dispose(); m.normalMap.dispose(); m.roughnessMap?.dispose(); }); return m; }
    if (kind === 'metal') return Object.assign(new THREE.MeshStandardMaterial({ color: c.metal ?? '#cfcfd4', metalness: 1, roughness: 0.26 }), { name: kind });
    if (kind === 'strap') return plain(kind, c.a, design.grain, shine);
    if (kind === 'trim') return plain(kind, c.trim ?? c.b, 'rope');
    if (kind === 'tongue') return plain(kind, c.tongue ?? c.a, design.grain);
    if (kind === 'sole') return plain(kind, c.sole, c.soleGrain ?? 'rubber');
    if (kind === 'heel') return plain(kind, c.heel ?? c.a, c.stack ? 'stack' : design.group === H ? design.grain : 'smooth', shine);
    if (kind === 'welt') return plain(kind, c.welt ?? c.a, 'smooth', { roughness: 0.62, ...shine });
    if (kind === 'outsole') return plain(kind, c.out ?? c.sole, c.welt && design.group !== B ? 'smooth' : 'tread');
    return plain(kind, c[kind] ?? c.lining ?? '#d8c4a6', SURE[kind] ?? 'smooth');
  });
}

// The same material with its pictures as canvases, which other programs' file writers can read.
const drawn = new WeakMap();
export function savedShoe(material) {
  const m = material.clone(); m.userData = {};
  const canvas = (t) => {
    if (!t?.image?.data) return t; if (drawn.has(t)) return drawn.get(t);
    const { width, height, data } = t.image, c = Object.assign(document.createElement('canvas'), { width, height }); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    const n = new THREE.CanvasTexture(c); n.flipY = false; n.colorSpace = t.colorSpace; n.wrapS = t.wrapS; n.wrapT = t.wrapT; n.userData.mimeType = 'image/jpeg'; drawn.set(t, n); return n;
  };
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) m[k] = canvas(m[k]);
  return m;
}
