// Grows hairstyles on the head: every card carries a thin lock of strands that starts on the scalp,
// is combed over the head, falls with gravity and stays outside the skin. Lengths are in decimetres.
import { hairline, beardline, smooth, lerp } from './hairline.js';

const TAU = Math.PI * 2;
export function random(seed) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---------------------------------------------------------------- how far a point is from the body

const CELL = 0.125, NX = 44, NY = 80, NZ = 42;

export function bodyField(points, normals, noEars = false) {
  let top = -99; for (let i = 1; i < points.length; i += 3) top = Math.max(top, points[i]);
  const LOW = [-2.7, top + 1.5 - NY * CELL, -2.3];
  const near = new Int32Array(NX * NY * NZ).fill(-1), n = points.length / 3;
  const at = (x, y, z) => (y * NZ + z) * NX + x;
  const d2 = (c, i) => { const x = LOW[0] + (c % NX) * CELL - points[i * 3], y = LOW[1] + Math.floor(c / (NX * NZ)) * CELL - points[i * 3 + 1], z = LOW[2] + (Math.floor(c / NX) % NZ) * CELL - points[i * 3 + 2]; return x * x + y * y + z * z; };
  const ear = (i) => { const x = Math.abs(points[i * 3]), y = points[i * 3 + 1] - top, z = points[i * 3 + 2]; return y < -0.62 && y > -1.7 && z > -0.2 && z < 0.62 && x > 0.45 && (x > 0.725 || normals[i * 3] * Math.sign(points[i * 3]) < 0.8); };
  for (let i = 0; i < n; i++) {
    if (noEars && ear(i)) continue;
    const x = Math.round((points[i * 3] - LOW[0]) / CELL), y = Math.round((points[i * 3 + 1] - LOW[1]) / CELL), z = Math.round((points[i * 3 + 2] - LOW[2]) / CELL);
    if (x < 0 || y < 0 || z < 0 || x >= NX || y >= NY || z >= NZ) continue;
    const c = at(x, y, z);
    if (near[c] < 0 || d2(c, i) < d2(c, near[c])) near[c] = i;
  }
  // nearest points spread through the grid, forward and back
  const sweep = (s) => {
    const X = s > 0 ? [0, NX, 1] : [NX - 1, -1, -1], Y = s > 0 ? [0, NY, 1] : [NY - 1, -1, -1], Z = s > 0 ? [0, NZ, 1] : [NZ - 1, -1, -1];
    for (let y = Y[0]; y !== Y[1]; y += Y[2]) for (let z = Z[0]; z !== Z[1]; z += Z[2]) for (let x = X[0]; x !== X[1]; x += X[2]) {
      const c = at(x, y, z);
      let best = near[c], bd = best < 0 ? Infinity : d2(c, best);
      const look = (o) => { const i = near[o]; if (i >= 0 && i !== best) { const d = d2(c, i); if (d < bd) { bd = d; best = i; } } };
      const px = x - X[2], py = y - Y[2], pz = z - Z[2], ox = px >= 0 && px < NX, oy = py >= 0 && py < NY, oz = pz >= 0 && pz < NZ;
      if (ox) look(at(px, y, z)); if (oy) look(at(x, py, z)); if (oz) look(at(x, y, pz));
      if (ox && oy) look(at(px, py, z)); if (oy && oz) look(at(x, py, pz)); if (ox && oz) look(at(px, y, pz));
      near[c] = best;
    }
  };
  sweep(1); sweep(-1); sweep(1);
  const F = new Float32Array(near.length * 4);
  for (let c = 0; c < near.length; c++) {
    const i = near[c] * 3; if (i < 0) continue;
    const x = LOW[0] + (c % NX) * CELL - points[i], y = LOW[1] + Math.floor(c / (NX * NZ)) * CELL - points[i + 1], z = LOW[2] + (Math.floor(c / NX) % NZ) * CELL - points[i + 2];
    const s = x * normals[i] + y * normals[i + 1] + z * normals[i + 2], e = Math.hypot(x, y, z);
    F[c * 4 + 3] = e > 0.3 ? Math.sign(s) * lerp(Math.abs(s), e, smooth(e, 0.3, 0.6)) : s;
    // further out, the direction is simply away from the nearest point
    const k = s > 0 ? smooth(e, 0.15, 0.6) : 0;
    F[c * 4] = lerp(normals[i], x / (e || 1), k); F[c * 4 + 1] = lerp(normals[i + 1], y / (e || 1), k); F[c * 4 + 2] = lerp(normals[i + 2], z / (e || 1), k);
  }
  // Long hair lies over the ears in one smooth sweep, so for it they are only a gentle mound.
  if (noEars) for (let c = 0; c < near.length; c++) {
    const y = LOW[1] + Math.floor(c / (NX * NZ)) * CELL - top + 1.1, z = LOW[2] + (Math.floor(c / NX) % NZ) * CELL - 0.28, x = Math.abs(LOW[0] + (c % NX) * CELL);
    if (x > 0.4) F[c * 4 + 3] -= 0.2 * Math.exp(-((y / 0.42) ** 2) - (z / 0.36) ** 2);
  }
  const read = (F) => { const out = [0, 1, 0, 9]; return (x, y, z) => {
    x = (x - LOW[0]) / CELL; y = (y - LOW[1]) / CELL; z = (z - LOW[2]) / CELL;
    x = Math.min(NX - 1.001, Math.max(0, x)); y = Math.min(NY - 1.001, Math.max(0, y)); z = Math.min(NZ - 1.001, Math.max(0, z));
    const i = x | 0, j = y | 0, k = z | 0, u = x - i, v = y - j, w = z - k;
    out[0] = out[1] = out[2] = out[3] = 0;
    for (let q = 0; q < 8; q++) {
      const a = q & 1, b = (q >> 1) & 1, c = q >> 2, t = (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w), o = at(i + a, j + b, k + c) * 4;
      out[0] += F[o] * t; out[1] += F[o + 1] * t; out[2] += F[o + 2] * t; out[3] += F[o + 3] * t;
    }
    const l = Math.hypot(out[0], out[1], out[2]) || 1; out[0] /= l; out[1] /= l; out[2] /= l;
    return out;
  }; };
  return read(F);
}

// The same, exact to a hair's breadth but only close to the skin: between the lips and the nose the grid above is too coarse.
export function closeField(points, normals, far) {
  const C = 0.07, cells = new Map(), key = (x, y, z) => (Math.floor(x / C) + 512) * 1048576 + (Math.floor(y / C) + 512) * 1024 + Math.floor(z / C) + 512;
  for (let i = 0; i < points.length; i += 3) { if (points[i + 1] < 5.4 || points[i + 1] > 7.8 || points[i + 2] < 0.3) continue; const k = key(points[i], points[i + 1], points[i + 2]); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
  const out = [0, 0, 0, 0];
  return (x, y, z) => {
    let sum = 0, d = 0, near = 9; out[0] = out[1] = out[2] = 0;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const i of cells.get(key(x + a * C, y + b * C, z + c * C)) ?? []) {
      const u = x - points[i], v = y - points[i + 1], w = z - points[i + 2], e = u * u + v * v + w * w; near = Math.min(near, e); if (e > C * C) continue;
      const k = Math.exp(-e / 0.0007) + 1e-6; sum += k; d += k * (u * normals[i] + v * normals[i + 1] + w * normals[i + 2]); for (let q = 0; q < 3; q++) out[q] += k * normals[i + q];
    }
    if (near > 0.0036) return far(x, y, z);
    const l = Math.hypot(out[0], out[1], out[2]) || 1; for (let q = 0; q < 3; q++) out[q] /= l; out[3] = d / sum;
    return out;
  };
}

// ---------------------------------------------------------------- places where hair can grow

// Points spread evenly over the head, remembered as places on the base mesh so that they fit any person.
export function rootsOf(base, quads, beard) {
  const list = [], sum = [];
  let total = 0;
  for (let q = 0; q < quads.length; q += 4) {
    let y = 0, z = 0; for (let k = 0; k < 4; k++) { y += base[quads[q + k] * 3 + 1] / 4; z += base[quads[q + k] * 3 + 2] / 4; }
    if (beard ? y < 5.9 || y > 7.4 || z < 0.35 : y < 6.3) continue;
    for (const t of [[0, 1, 2], [0, 2, 3]]) {
      const [a, b, c] = t.map((k) => quads[q + k]), A = [0, 1, 2].map((k) => base[b * 3 + k] - base[a * 3 + k]), B = [0, 1, 2].map((k) => base[c * 3 + k] - base[a * 3 + k]);
      const n = cross(A, B), area = Math.hypot(...n) / 2;
      const mx = (base[a * 3] + base[b * 3] + base[c * 3]) / 3, my = (base[a * 3 + 1] + base[b * 3 + 1] + base[c * 3 + 1]) / 3, mz = (base[a * 3 + 2] + base[b * 3 + 2] + base[c * 3 + 2]) / 3;
      if (beard ? beardline(mx, my, mz).chin < -0.25 && beardline(mx, my, mz).lip < -0.25 : hairline(mx, my, mz) < -0.25) continue;
      if (!beard && n[0] * mx + n[1] * (my - 7.5) + n[2] * (mz - 0.5) < 0) continue; // inside of the ears and mouth
      total += area; list.push([a, b, c]); sum.push(total);
    }
  }
  const N = beard ? 5200 : 9000, rnd = random(77), out = [];
  for (let i = 0; i < N; i++) {
    const s = ((i + rnd()) / N) * total;
    let lo = 0, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < s) lo = m + 1; else hi = m; }
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const t = list[lo], w = [1 - u - v, u, v], p = [0, 0, 0];
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) p[c] += base[t[k] * 3 + c] * w[k];
    out.push({ t, w, c: p, order: rnd(), h: hairline(p[0], p[1], p[2]), b: beard ? beardline(p[0], p[1], p[2]) : null });
  }
  return out.sort((a, b) => a.order - b.order);
}

// ---------------------------------------------------------------- growing

const PART = { left: 0.34, right: -0.34, middle: 0, none: 0 };

class Mesh {
  constructor() { this.pos = []; this.dir = []; this.nrm = []; this.fib = []; this.uv = []; this.tri = []; this.root = []; this.free = []; this.flex = []; this.tone = []; this.n = 0; }
  // One lock: a ribbon along a path. frame gives the direction away from the head at every step.
  card(path, away, { width, strip, seed, shade, root, taper = 0.55, turn = 0, tMax = 1, t0 = 0, loose = 0, round = 0.4, base = 0.6, soft = 0, rigid = false, flex = 0, tone = null, petal = 0, t1 = 1 }) {
    const m = path.length, T = [0, 0, 0];
    let prevB = null, fixed = null;
    if (rigid) { const a = path[0], b = path[m - 1]; fixed = unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], away[0])); }
    for (let i = 0; i < m; i++) {
      const p = path[i], a = path[Math.max(0, i - 1)], b = path[Math.min(m - 1, i + 1)], t = i / (m - 1);
      for (let k = 0; k < 3; k++) T[k] = b[k] - a[k];
      unit(T);
      const N = away[i];
      let B = fixed ?? unit(cross(T, N));
      if (prevB && dot(prevB, B) < 0) B = B.map((x) => -x);
      if (prevB) B = unit([B[0] * 0.6 + prevB[0] * 0.4, B[1] * 0.6 + prevB[1] * 0.4, B[2] * 0.6 + prevB[2] * 0.4]);
      prevB = B;
      const M = cross(B, T), c = Math.cos(turn), s = Math.sin(turn), W = [0, 1, 2].map((k) => B[k] * c + M[k] * s);
      const w = 0.5 * width * lerp(base, 1, smooth(t, 0, 0.25)) * lerp(1, taper, smooth(t, 0.45, 1));
      for (const e of [-1, 1]) {
        this.pos.push(p[0] + W[0] * w * e, p[1] + W[1] * w * e, p[2] + W[2] * w * e);
        this.dir.push(T[0], T[1], T[2]);
        const n = unit([N[0] + W[0] * e * round, N[1] + W[1] * e * round, N[2] + W[2] * e * round]);
        this.nrm.push(n[0], n[1], n[2]);
        const tt = t0 + t * (t1 - t0);
        this.fib.push(tt, seed, shade.length ? shade[i] : shade, soft); this.tone.push(tone ? lerp(tone[0], tone[1], t) : tt);
        this.uv.push(petal ? 0.75 + petal * 0.5 + e * 0.24 : (strip + 0.5 + e * 0.47) / 8, 1 - (0.004 + tt * tMax * 0.992)); // petals lie beside the strand picture
        this.root.push(root); this.free.push(loose * t ** 1.4); this.flex.push(flex * t ** 1.6);
      }
      if (i) { const q = this.n + i * 2; this.tri.push(q - 2, q - 1, q, q - 1, q + 1, q); }
    }
    this.n += m * 2;
  }
}

// How long the hair is at a place on the average head.
export function lengthOf(S, [x, y, z]) {
  const len = S.len, back = smooth(z, 0.55, 0.05), up = smooth(y - Math.abs(x) * 0.25, (S.topY?.[0] ?? 7.62) - (S.blunt ? 0 : 0.4 * back), (S.topY?.[1] ?? 7.98) + (S.blunt ? 0 : 0.22 * back)), front = smooth(z, 0.85, 1.35);
  const low = smooth(y, S.fade?.[0] ?? 6.7, S.fade?.[1] ?? 7.5);
  const side = lerp(lerp(len.low ?? len.side, len.side, low), lerp(len.low ?? len.back ?? len.side, len.back ?? len.side, low), back);
  // the crown is cut shorter than the front, so it lies in to the head instead of hanging over the nape
  const crown = S.short && !S.free && !S.scalp && !(S.comb === 'back' && len.top >= 1.1) && !S.blunt ? 1 - 0.42 * smooth(z, 0.75, 0.1) : 1;
  const ridge = S.ridge ? 1 - 0.72 * smooth(Math.abs(x), S.ridge, S.ridge + 0.32) : 1;
  const all = lerp(side, lerp(len.top, len.front ?? len.top, front) * crown * ridge, up);
  return S.box ? (up > 0.02 ? Math.max(all, (S.box.top - y) * smooth(up, 0, 0.25)) : all) : S.burst ? all * burst(S, x, y, z) : all;
}

// A fade that opens round the ear like the rays of the sun.
const burst = (S, x, y, z) => lerp(1, smooth(Math.hypot((z - 0.3) * (z > 0.3 ? 1.25 : 0.95), y - 7.2), S.burst[0], S.burst[1]), smooth(Math.abs(x), 0.3, 0.5));

// ---------------------------------------------------------------- sections of the scalp, for braids, locs and cornrows

// Which section a place on the average head belongs to, and how far it is from the parting around it.
export function section(S, [x, y, z]) {
  if (S.plait.rows) { // rows from the forehead to the nape: planes that share one line far below
    const t = Math.atan2(x, (y - 6.5) * 0.732 - (z - 1.3) * 0.681), i = Math.round(t / S.plait.rows - 0.5) + 0.5, d = Math.hypot(x, (y - 6.5) * 0.732 - (z - 1.3) * 0.681);
    return { id: i, edge: (0.5 - Math.abs(t / S.plait.rows - i)) * S.plait.rows * d, t };
  }
  // rings round the crown, each laid like bricks against the next
  const D = S.plait.size, vx = x, vy = y - 7.55, vz = z - 0.4, l = Math.hypot(vx, vy, vz) || 1, up = (vy * 0.98 - vz * 0.2) / l, rho = Math.acos(Math.min(1, Math.max(-1, up)));
  const ring = Math.round(rho / D - 0.5), mid = (ring + 0.5) * D, n = Math.max(3, Math.round(TAU * Math.sin(mid) / D)), a = (Math.atan2(vx, vz * 0.98 + vy * 0.2) / TAU + 1 + (ring % 2) * 0.5 / n) % 1 * n, i = Math.floor(a);
  return { id: ring * 1000 + (i % n), edge: Math.min(D / 2 - Math.abs(rho - mid), (0.5 - Math.abs(a - i - 0.5)) / n * TAU * Math.sin(rho)) * l, ring: rho };
}

const thickOf = (S) => S.scalp ?? 0.9;
// Over how many decimetres the hair becomes full: slowly at the forehead and temples, quickly round the ears and at the nape, where scissors make the edge.
const edgeWide = ([x, y, z]) => lerp(lerp(0.11, 0.24, smooth(z, 0.1, -0.2) * smooth(y, 7.1, 6.8)), lerp(0.27, 0.34, smooth(Math.abs(x), 0.42, 0.6)), smooth(z, 0.55, 0.85) * smooth(y, 7.3, 7.6));

// How dark the scalp looks through the hair, and how much light reaches it.
export function scalpShade(S, c) {
  if (S.beard) { const b = S.beard(beardline(c[0], c[1], c[2])); return [b.d * S.tint, 1 - 0.3 * b.d * smooth(b.len, 0.05, 0.3)]; }
  const h = hairlineShift({ h: hairline(c[0], c[1], c[2]), c }, S.line ?? {}), L = S.ties ? 1 : lengthOf(S, c);
  if (S.plait) { const e = section(S, c).edge; const q = section(S, c).ring ?? 9; return [smooth(h, -0.06, 0.08) * (0.2 + 0.45 * smooth(0.85, 0.35, q) + (0.58 - 0.4 * smooth(0.85, 0.35, q)) * smooth(e, 0.004, 0.03)), 1 - 0.3 * smooth(h, 0, 0.2)]; }
  if (S.burst) return [smooth(h, -0.08, 0.1) * thickOf(S) * (0.04 + 0.96 * smooth(L, 0.0, 0.16)), 1 - 0.55 * smooth(h, -0.02, 0.25) * smooth(L, 0.05, 0.4)];
  // in front of the ear long hair leaves only a few fine hairs
  const beside = S.short || S.free || S.scalp ? 1 : 1 - 0.88 * smooth(c[1], 7.62, 7.38) * smooth(c[2], 0.25, 0.45) * smooth(Math.abs(c[0]), 0.5, 0.65);
  const grows = S.scalp ? smooth(h, -0.07, 0.26) : beside * smooth(h, -0.04, edgeWide(c) * 1.25), thick = S.scalp ?? 0.9;
  return [grows * thick * (S.fade ? 0.6 * smooth(c[1], S.fade[0] - 0.6, S.fade[0] + 0.45 * (S.fade[1] - S.fade[0])) ** 1.2 + 0.4 * smooth(L, 0.0, 0.1) : 0.22 + 0.78 * smooth(L, 0.0, 0.05)), (1 - 0.55 * smooth(h, -0.02, 0.25) * smooth(L, 0.05, 0.4)) * besideHair(S, c, h, L)];
}

// Hair keeps some light off the skin next to it: a soft shade along its edge, and below a fringe as far as that reaches.
function besideHair(S, c, h, L) {
  const edge = 0.5 * smooth(h, -0.3, 0.02) * smooth(L, 0.04, 0.4), F = S.fringe, far = F && Math.min(1.2, Math.round(F.len * 5) / 5);
  const under = F ? 0.62 * smooth(-h, far * 1.08, far * 0.55) * smooth(Math.abs(c[0]), 0.78, 0.5) * smooth(c[2], 0.8, 1.05) : 0;
  return 1 - Math.max(edge, under);
}

export function grow(style, roots, points, field, shift) {
  if (!style.short && !style.beard && !style.ties && field.overEars) field = field.overEars();
  const S = style, rnd = random(S.seed ?? 5), M = new Mesh(), gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.15;
  const neat = S.wild ? 1 : 0.4, tidy = S.short && !S.free && !S.scalp && !S.beard && !S.ties && (S.len?.side ?? 1) <= 0.25, stop = S.stop ?? 7.7;
  const px = S.px ?? PART[S.part ?? 'none'], vol = S.vol ?? 0.15, stiff = S.stiff ?? 0.25;
  const place = (r) => { const p = [0, 0, 0]; for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) p[c] += points[r.t[k] * 3 + c] * r.w[k]; return p; };
  const pickStrip = (list) => list[Math.floor(rnd() * list.length)];

  // where the hair is gathered, if it is
  const ties = (S.ties ?? []).map((t) => {
    let best = null, bd = 9; const c = t.at;
    for (let i = 0; i < 2500; i++) { const r = roots[i], d = Math.hypot(r.c[0] - c[0], r.c[1] - c[1], r.c[2] - c[2]); if (d < bd) { bd = d; best = r; } }
    const p = place(best), f = field(...p), n = [f[0], f[1], f[2]];
    return { ...t, root: best, n, p: p.map((x, k) => x + n[k] * (t.out ?? 0.15)) };
  });
  const tieFor = (r) => { if (!ties.length || (S.upTo != null && r.c[1] < S.upTo + 0.35 * smooth(r.c[2], 0.2, 1.2) + (r.order * 97 % 1 - 0.5) * 0.4)) return null; return ties.length === 1 ? ties[0] : ties.find((t) => Math.sign(t.at[0]) === Math.sign(r.c[0] - px)) ?? ties[0]; };

  // Hair without a fringe goes round the forehead and temples, never over them.
  const tidyFace = S.comb === 'back' || (S.comb ?? 'part') === 'part';
  const offFace = (p, r) => {
    const x = p[0] - shift[0], y = p[1] - shift[1], z = p[2] - shift[2]; if (z < 0.5 || y < 7.2 || Math.abs(x) > 0.95) return;
    const low = (0.03 - hairline(x, y, z)) * smooth(y, 7.2, 7.4); if (low <= 0) return;
    const k = Math.min(low, 0.09), side = smooth(Math.abs(x), 0.1, 0.5); p[1] += k * lerp(0.8, 0.25, side); p[2] -= k * lerp(0.3, 0.8, side); p[0] += (Math.sign(r.c[0] - px) || 1) * k * 0.35 * side;
  };

  const lengthAt = (r) => lengthOf(S, r.c);

  // the way the comb went, at a point q (in the frame of the average head)
  const comb = (q, r, tie, fringe, out) => {
    const x = q[0], y = q[1], z = q[2], top = smooth(y, 7.55, 8.3);
    if (tie) { out[0] = tie.q[0] - x; out[1] = tie.q[1] - y; out[2] = tie.q[2] - z; const over = smooth(z, 0.3, 0.9) * smooth(y - tie.q[1], 0.3, 1); if (over) { unit(out); out[0] += ((Math.sign(r.c[0] - px) || 1) * 0.5 * smooth(Math.abs(x), 0.8, 0.4)) * over; out[1] = lerp(out[1], 0, over * smooth(y, 7.5, 7.9)); } return unit(out); } // from the forehead the hair first goes over or round the head
    if (fringe) { out[0] = (Math.sign(x) || 1) * (0.35 + Math.abs(x)) * (S.fringe.open ?? 0) + (S.fringe.sweep ?? 0); out[1] = -1 + top * 0.8; out[2] = 0.3 + top; return unit(out); }
    switch (S.comb) {
      case 'back': out[0] = x * (S.short ? 0.15 : lerp(-0.45, 0.15, smooth(y, 7.0, 7.7))); out[1] = -0.25 - 0.9 * smooth(z, 0.4, -0.3); out[2] = -1.1 * smooth(z, -0.45, 0.3) - 0.15; out[1] -= (S.short ? 0.7 : 1.3) * smooth(y, 7.6, 6.9); break; // past the ears it falls
      case 'forward': out[0] = -x * 0.12 + (S.lean ?? 0); out[1] = -(1 - top) * 1.1; out[2] = lerp(0.12, 1, top); break;
      case 'high': out[0] = r.n[0] * 0.25; out[1] = 1; out[2] = r.n[2] * 0.25; break;
      case 'up': out[0] = r.n[0]; out[1] = r.n[1]; out[2] = r.n[2]; break;
      case 'whorl': { const cx = x - 0.12, cz = z - 0.12; const l = Math.hypot(cx, cz) || 1; out[0] = cx / l * top + -cz / l * 0.35 * top; out[1] = -(1 - top) * 1.1; out[2] = cz / l * top + cx / l * 0.35 * top + (1 - top) * 0.15; break; }
      default: { // away from the parting, then down
        const bk0 = smooth(r.c[2], 0.5, 0.05), s = lerp(Math.sign(r.c[0] - px + (r.order * 37 % 1 - 0.5) * (S.short ? 0.05 + 0.2 * smooth(r.c[2], 0.95, 0.45) : 0.06)) || 1, Math.max(-1, Math.min(1, (r.c[0] - px * (1 - bk0)) / 0.6)), bk0), sweep = S.sweep ?? 0.25;
        const over = smooth(Math.abs(x), 0.95, 0.55);
        out[0] = s * (0.15 + 1.1 * top) * over; out[1] = -1 + 0.85 * top; out[2] = -sweep * smooth(z, -0.2, 0.7) * (0.5 + 0.5 * smooth(y, 6.6, 7.4));
        // hair at the back falls backwards from the crown
        const bk = smooth(r.c[2], 0.55, 0.1); out[2] -= bk * top * 1.1; out[0] *= 1 - 0.6 * bk;
        // and never over the face
        if (z > 0.55 && y < 7.95) { const inn = smooth(Math.abs(x), 0.95, 0.7) * smooth(z, 0.6, 1.0); out[0] += s * inn * 1.2; out[2] -= inn * 0.7; }
      }
    }
    return unit(out);
  };

  const clumps = [], K = S.clump?.[0] ?? 0, hold = S.clump?.[1] ?? 0;
  const cards = [];
  const wide = S.w ?? 0.14, want = (S.n ?? 1600) * (S.curl && S.curl[1] < 0.5 ? 0.75 : 1);
  let made = 0;
  const each = (r, o = {}) => {
    const P = place(r);
    // long hair starts close to the parting, so the skin shows there as a thin line only
    if (!ties.length && !o.fringe && !S.free && !S.beard && !S.scalp && S.comb === 'part' && (S.len?.top ?? 0) > 0.75 && r.c[1] > 7.7 && r.c[2] > (S.short ? 0.35 : -0.6)) {
      const d = r.c[0] - px, a = Math.abs(d);
      if (a < 0.22) { P[0] += Math.sign(d) * (a * a / 0.22 * 1.14 - 0.03 - a); const g = field(P[0], P[1], P[2]); for (let k = 0; k < 3; k++) P[k] -= g[k] * g[3]; }
    }
    const f0 = field(P[0], P[1], P[2]);
    r.n = [f0[0], f0[1], f0[2]];
    const fringe = o.fringe, tie = fringe ? null : tieFor(r);
    let L = fringe ? S.fringe.len * (0.85 + 0.2 * rnd()) : lengthAt(r) * (1 + gauss() * (S.vary ?? 0.12));
    if (!S.short && !S.free && !S.beard && !fringe && S.len?.front) L = Math.max(L, Math.min(S.len.front, r.c[1] - 7.45 + S.len.side * 1.1 + 0.15) * (0.94 + 0.08 * rnd()) * smooth(r.c[2], 0.15, 0.5)); // hair from the temple reaches the same hem as the rest
    if (S.shell && !fringe) L = Math.min(L * 1.4, roundOut(S, r, P, shift) * (0.6 + 0.32 * rnd()));
    if (tie) { tie.q = tie.p.map((x, k) => x - shift[k]); L = Math.hypot(tie.p[0] - P[0], tie.p[1] - P[1], tie.p[2] - P[2]) * 1.45 + 0.05; }
    if (o.baby) L = 0.12 + rnd() * (o.baby); if (o.baby && S.short) L = Math.min(L, Math.max(0.05, lengthAt(r) * 1.1));
    if (S.short && !S.free && (S.len?.side ?? 1) <= 0.25 && r.c[1] < 7.55 && r.c[2] > 0.3 && Math.abs(r.c[0]) > 0.55) L = Math.min(L, 0.07 + 0.05 * rnd()); // sideburns are clipped
    if (S.short && !S.free && !S.scalp && !S.beard && !fringe) L *= lerp(lerp(0.3, 1, smooth(r.h, 0, 0.16)), 1, Math.max(smooth(r.c[2], 0.6, 0.85), smooth(L, 0.3, 0.5))); // cut close round the ears and at the nape
    if (S.short && !S.free && !S.scalp && !S.beard && !fringe && (S.stand || S.comb !== 'forward')) L *= lerp(1, lerp(0.35 + 0.3 * rnd(), 1, smooth(r.h, 0.0, 0.34)), smooth(r.c[2], 0.5, 0.8) * smooth(L, 0.5, 0.3)); // a very short cut rises from the forehead instead of starting as a step
    if (S.short && S.comb === 'forward' && !fringe && !S.free) L *= lerp(1, lerp(0.6, 1, smooth(r.h, 0.0, 0.2)), smooth(Math.abs(r.c[0]), 0.38, 0.5) * smooth(r.c[1], 7.45, 7.6) * smooth(r.c[2], 0.4, 0.6)); // no tuft stands out at the corner of the forehead
    if (L < (S.fine ?? (S.beard ? 0.035 : 0.018 + 0.05 * rnd())) || (S.fine && !fringe && rnd() > 0.06 + 1.1 * smooth(L, 0.008, 0.08))) return null;
    if (S.stand && S.short && !S.scalp && !S.beard && !fringe && r.c[2] > 0.6 && L < 0.3 && rnd() > 0.35 + 0.65 * smooth(r.h, 0.0, 0.1)) return null; // few hairs lie loose on the forehead
    const layer = o.layer ?? rnd() ** 0.8, lift = (S.comb === 'part' && !fringe && Math.abs(r.c[0] - px) < 0.1 ? 0.3 : 1) * (tie ? 0.05 : o.baby ? 0.25 : fringe ? S.fringe.lift ?? 0.15 : (S.lift ?? 0.3) * (S.short && !S.free ? lerp(0.3, 1, smooth(r.n[1], 0.3, 0.8)) : 1)); // at the sides hair lies down
    const seg = o.seg ?? Math.max(3, S.curl && !tie && !fringe && S.curl[1] < 0.8 ? Math.min(44, Math.ceil(L / Math.min(0.09, S.curl[1] / 9))) : Math.min(S.short || tie ? S.seg ?? 12 : Math.max(S.seg ?? 12, Math.min(36, Math.ceil(L / 0.155))), Math.ceil(L / 0.09)));
    const deep = S.short || tie ? 0.015 : -0.004, p = P.map((x, k) => x - r.n[k] * deep), q = [0, 0, 0], c = [0, 0, 0], path = [p.slice()], away = [r.n.slice()], s = L / seg;
    for (let k = 0; k < 3; k++) q[k] = p[k] - shift[k];
    comb(q, r, tie, fringe, c);
    const mess = neat * (S.mess ?? 0.12) * (0.3 + 0.7 * smooth(L, 0.1, 0.4)), d = unit([0, 1, 2].map((k) => r.n[k] * lift + c[k] * (1 - lift) + gauss() * mess));
    const wander = [gauss() * mess, gauss() * mess, gauss() * mess];
    const volume = tie ? 0.10 * (S.tieVol ?? 1) : fringe ? S.fringe.vol ?? 0.1 : vol;
    let done = false;
    const partLow = S.comb === 'part' && !fringe ? (0.3 + 0.7 * smooth(Math.abs(r.c[0] - px), 0, S.short ? 0.4 : 0.55)) * smooth(r.c[1], 7.7, 8.2) + 1 - smooth(r.c[1], 7.7, 8.2) : 1;
    for (let i = 1; i <= seg && !done; i++) {
      const t = i / seg;
      for (let k = 0; k < 3; k++) q[k] = p[k] - shift[k];
      comb(q, r, tie, fringe, c);
      const f = field(p[0], p[1], p[2]), fx = f[0], fy = f[1], fz = f[2], sd = f[3];
      // resting on the shoulders: slide off, forwards or backwards
      if (q[1] < 6.3 && sd < volume + 0.25) {
        const go = (S.fall ?? 0) + (r.c[2] > 0.72 ? 1 : -1) * (S.fall ? 0.2 : 1);
        c[2] += Math.sign(go) * Math.max(0, fy) * 0.7; c[0] *= 0.4;
        const a = c[0] * fx + c[1] * fy + c[2] * fz; if (a < 0) { c[0] -= fx * a; c[1] -= fy * a; c[2] -= fz * a; unit(c); }
      }
      if (S.stand && !tie && !fringe) { const st = S.stand * (1 - t * 0.4) * smooth(r.c[1], 7.4, 8.1); c[0] += r.n[0] * st; c[1] += r.n[1] * st; c[2] += r.n[2] * st; unit(c); }
      const k1 = 1 - Math.exp(-s / (tie ? 0.05 : fringe ? 0.13 : stiff));
      for (let k = 0; k < 3; k++) d[k] += (c[k] + wander[k] - d[k]) * k1;
      unit(d);
      for (let k = 0; k < 3; k++) p[k] += d[k] * s;
      const g = field(p[0], p[1], p[2]);
      const corner = 1 - 0.45 * smooth(Math.abs(q[0]), 0.4, 0.6) * smooth(q[1], 7.7, 7.95), rise = corner * smooth(t * L, 0, 0.35) * lerp(partLow, 1, smooth(t * L, 0.1, 0.9)), body = smooth(p[1] - shift[1], 6.0, 6.9);
      const off = (S.short ? 0.012 : 0.03) + (0.02 + layer * volume * (tidy ? lerp(0.08, 1, smooth(q[1], stop - 0.02, stop + 0.55)) : S.short && !S.free && !tie ? lerp(0.3, 1, smooth(q[1], 6.9, 7.95)) : 1)) * (tie ? Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.8 + 0.2 : rise) * lerp(0.4, 1, body) + (1 - body) * 0.13;
      if (g[3] < off) for (let k = 0; k < 3; k++) { p[k] += g[k] * (off - g[3]); }
      else if (!S.free || tie) { const h = (tie ? 0.7 : fringe ? 0.6 : Math.max(S.hug ?? 0.35, tidy ? 0.85 * smooth(q[1], stop + 0.4, stop) : 0) * (S.short ? lerp(0.6, 1, smooth(q[1], 6.9, 7.6)) : smooth(q[1], 6.9, 7.6))) * (tie ? 1 : body); for (let k = 0; k < 3; k++) p[k] -= g[k] * (g[3] - off) * h; }
      if (tidyFace && !fringe && !tie) offFace(p, r);
      path.push(p.slice()); away.push([g[0], g[1], g[2]]);
      // long hair on top ends where the clipped sides begin, instead of standing out over the ears
      if (tidy && !fringe && !o.baby && r.c[1] > stop && i > 1 && p[1] - shift[1] < stop + (r.order * 61 % 1 - 0.5) * 0.16 && !(q[2] > 0.95 && Math.abs(q[0]) < 0.6)) done = true;
      if (tie && Math.hypot(p[0] - tie.p[0], p[1] - tie.p[1], p[2] - tie.p[2]) < s * 1.1) { path.push(tie.p.map((x, k) => x + gauss() * 0.03 + 0 * k)); away.push([g[0], g[1], g[2]]); done = true; }
    }
    return { r, path, away, L, layer, tie, fringe, baby: o.baby };
  };

  const ease = (path) => { for (let n = 0; n < (S.short ? 2 : 5); n++) for (let i = path.length - 2; i > (S.short ? 1 : 0); i--) for (let k = 0; k < 3; k++) path[i][k] = path[i][k] * 0.5 + (path[i - 1][k] + path[i + 1][k]) * 0.25; };
  // nothing hangs across the throat
  const crosses = (path) => !S.short && path.findIndex((p) => { const y = p[1] - shift[1]; return y < 7.3 && y > 5.2 && p[2] - shift[2] > (y < 6.5 ? 0.08 : 0.4) && Math.abs(p[0] - shift[0]) < (y < 6.5 ? 0.72 : 0.45); }) + 1;
  const reach = Math.max(0.2, S.short ? (S.len?.top ?? 1) * 0.75 : (S.len?.side ?? 1) + 0.3); // shorter hair has less of the second colour at its tips
  const strips = S.strips ?? [0, 0, 1, 1, 2, 3], finish = (g) => {
    if (!g) return;
    const { path, away, L, layer, r } = g; let m = path.length;
    if (m > 5) ease(path);
    let lead = null;
    if (K && !g.tie && !g.baby && !g.fringe) { let bd = 9; for (const c of clumps) { const d = (c.r.c[0] - r.c[0]) ** 2 + (c.r.c[1] - r.c[1]) ** 2 + (c.r.c[2] - r.c[2]) ** 2; if (d < bd) { bd = d; lead = c; } } }
    if (lead && lead !== g) for (let i = 1; i < m; i++) { const t = i / (m - 1), u = Math.min(1, (t * L) / lead.L) * (lead.path.length - 1), j = Math.min(lead.path.length - 2, Math.floor(u)), e = u - j, k = hold * smooth(t, 0.1, 1) * (S.short && S.comb === 'forward' && !S.stand ? 1 - 0.6 * smooth(t, 0.55, 1) : 1) * smooth(L / lead.L, 1.6, 1.1) * smooth(L, 0.12, 0.4); for (let c = 0; c < 3; c++) path[i][c] += (lerp(lead.path[j][c], lead.path[j + 1][c], e) - path[i][c]) * k; }
    if (!g.tie && !g.fringe) { const at = crosses(path); if (at) { m = path.length = away.length = at - 2; if (m < 4 || r.c[2] > 0.55) return; } } // it ends among the hair beside the face
    const curl = g.tie || g.baby ? null : S.curl;
    if (curl) {
      const ph = (lead?.phase ?? 0) + gauss() * (curl[2] ?? 0.5), spin = (lead?.spin ?? 1), done = [];
      for (let i = 0; i < m; i++) {
        const t = i / (m - 1), a = path[Math.max(0, i - 1)], b = path[Math.min(m - 1, i + 1)], T = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), B = unit(cross(T, away[i]));
        const amp = curl[0] * smooth(t * L, 0.1, 0.9 * (curl[3] ?? 1)), w = (t * L / curl[1]) * TAU + ph;
        done.push(path[i].map((x, k) => x + amp * (Math.cos(w) * B[k] + (0.6 + 0.6 * Math.sin(w) * spin) * away[i][k])));
      }
      for (let i = 0; i < m; i++) path[i] = done[i];
      if (tidyFace && !g.fringe) for (let i = 1; i < m; i++) offFace(path[i], r);
      if (S.shell && !g.fringe) { const P = place(r); for (let i = 1; i < m; i++) keepRound(S, r, P, path[i]); }
    }
    if (m > 5) for (let i = 2; i < m; i++) { const f = field(path[i][0], path[i][1], path[i][2]), lack = 0.045 - f[3]; if (lack > 0) for (let k = 0; k < 3; k++) path[i][k] += f[k] * lack; }
    // hair begins thinly at its edge and is full a good centimetre further in
    const clipped = S.short && !S.fine && !S.free && !g.fringe && !g.tie ? 0.9 * smooth(L, 0.1, 0.02) : 0; // the shortest hairs of a fade stand alone too
    const near = g.fringe || g.tie ? 1 : inside(r) + (rnd() - 0.5) * 0.07, airy = Math.max(clipped, (1 - smooth(near, -0.06, edgeWide(r.c)) ** (S.comb === 'forward' ? 1.1 : 1.6)) * (S.comb === 'forward' && L > 0.3 ? 0.55 : S.comb === 'part' ? lerp(0.5, 1, smooth(Math.abs(r.c[0] - px), 0, 0.25)) : 1));
    const thin = g.baby || r.h < 0.05 + rnd() * 0.13 || (S.short && !S.scalp && !S.beard && Math.abs(r.c[0]) > 0.5 && r.c[2] > 0.1 && r.h < 0.1 + rnd() * 0.2);
    M.card(path, away, {
      width: (S.fine && L < 0.16 ? lerp(0.13, wide, smooth(L, 0.08, 0.16)) : Math.min(wide, 0.035 + L * 0.75)) * (g.baby ? 0.6 : 0.75 + rnd() * 0.5) * (thin ? 0.8 : 1), strip: g.baby || L < 0.09 ? 5 : thin || L < 0.16 ? pickStrip(S.edge ?? [1, 3, 3, 4]) : pickStrip(strips), seed: rnd(),
      shade: (0.5 + 0.5 * layer) * (g.tie ? 1 : 1), root: r, taper: S.short && S.comb === 'forward' && !S.stand && L > 0.3 ? 0.95 : S.taper ?? 0.6, turn: gauss() * (S.turn ?? 0.35), loose: g.tie ? 0 : Math.min(1, L / 2.2) * smooth(L, 1.7, 2.4), flex: g.tie ? 0 : Math.min(1, L / 1.3) ** 1.3 * (1 - 0.6 * smooth(L, 1.8, 2.8)), // long hair is moved by cloth.js as well
      rigid: L < 0.2 && !g.tie, tMax: g.tie ? 0.55 : 1, tone: [0, g.tie ? 0.3 : g.baby ? 0.1 : S.beard || S.shell ? 1 : Math.min(1, L / reach)],  base: thin ? 0.5 : L < 0.5 ? 0.9 : 0.65, soft: g.baby ? 0.94 : airy > 0.02 ? 0.805 + 0.195 * airy : S.soft ?? (L < 0.14 ? (S.fine ? 0.75 : 0.45) : thin ? 0.15 : 0),
    });
  };

  if (S.beard) return beardGrow(S, roots, place, field, M, rnd, gauss);

  // the leading locks first, then the rest follow them
  if (K) for (const r of roots) { if (clumps.length >= K) break; if (r.h > 0.02) { const g = each(r, { layer: 0.6 + rnd() * 0.4 }); if (g && (g.tie || !crosses(g.path))) { g.phase = rnd() * TAU; g.spin = rnd() < 0.5 ? -1 : 1; clumps.push(g); } } }
  const line = S.line ?? {}, inside = (r) => hairlineShift(r, line);
  if (S.plait) { plaits(S, roots, { place, field, M, rnd, gauss, inside, each, ease, crosses, shift }); return M; }
  for (const r of roots) {
    const more = made >= want;
    if (more && !S.fine) break;
    const temple = S.short && !S.scalp ? smooth(0.42, 0.6, Math.abs(r.c[0])) * smooth(0.0, 0.3, r.c[2]) : 0; // beside the face the hair starts thinly, one hair at a time
    const h = inside(r) + (rnd() - 0.5) * lerp(0.06, 0.12, temple); if (h < 0) continue;
    if (rnd() > lerp(0.55, 0.22, temple) + smooth(h, 0, lerp(0.14, 0.2, temple)) * lerp(0.45, 0.78, temple)) continue;
    if ((ties.length || (!S.short && !S.free)) && r.c[2] > 0.5 && r.c[1] < 7.5 && Math.abs(r.c[0]) > 0.6) { if (rnd() < 0.5) finish(each(r, { baby: 0.16, layer: 0.05, seg: 3 })); continue; } // the hair in front of the ear stays short
    if (S.comb === 'back' && !S.free && r.c[2] > 0.25 && r.c[1] < 7.36 && Math.abs(r.c[0]) > 0.6 && lengthAt(r) > 0.3) { finish(each(r, { baby: 0.12, layer: 0.05, seg: 3 })); continue; } // nothing is combed across the ear
    if (S.keep && !S.keep(r)) continue;
    if (more && lengthAt(r) > 0.2) continue; // clipped hair needs every root to cover the skin
    finish(each(r)); made++;
  }
  if (S.comb === 'part' && !S.ties) { let n = 0; for (let i = roots.length - 1; i >= 0 && n < (S.short ? 460 : 620); i--) { const r = roots[i]; if (Math.abs(r.c[0] - px) < (S.short ? lerp(0.07, 0.2, smooth(r.c[2], 0.7, 0.2)) : 0.15) && r.c[1] > 7.7 && r.c[2] > -0.6 && inside(r) > 0) { finish(each(r, { layer: 0.05 + 0.3 * rnd() })); n++; } } }
  if (S.comb === 'whorl' && !S.scalp) { let n = 0; for (let i = roots.length - 1; i >= 0 && n < 260; i--) { const r = roots[i]; if (Math.hypot(r.c[0] - 0.12, r.c[2] + 0.02) < 0.5 && r.c[1] > 7.9) { finish(each(r, { layer: rnd() * 0.5 })); n++; } } }
  // where long hair on top meets clipped hair at the back, the long locks lift away and the skin would show
  if (S.short && S.comb !== 'forward' && !S.scalp && !S.free && !S.curl && (S.len?.top ?? 0) > 0.45 && (S.len?.back ?? 1) < 0.4) { let n = 0; for (let i = roots.length - 1; i >= 0 && n < 520; i--) { const r = roots[i]; if (Math.abs(r.c[0]) < 0.75 && r.c[1] > 7.35 && r.c[2] < 0.3) { finish(each(r, { layer: rnd() * 0.35 })); n++; } } }
  // the turn at the crown, where hair falls to all sides and parts the most
  if (S.short && S.comb === 'part' && !S.scalp && !S.free) { let n = 0; for (let i = roots.length - 1; i >= 0 && n < 360; i--) { const r = roots[i]; if (Math.abs(r.c[0]) < 0.45 && r.c[1] > 7.65 && r.c[2] < 0.12) { const g = each(r, { layer: 0.05 + 0.3 * rnd() }); if (g) { finish(g); n++; } } } }
  // short hair combed forwards leans away from the rows behind the front edge, so more of it grows there, close to the skin
  if (S.short && S.comb === 'forward' && !S.scalp && !S.free && (S.len?.top ?? 1) < 0.6) { let n = 0; for (let i = roots.length - 1; i >= 0 && n < 900; i--) { const r = roots[i]; if (Math.abs(r.c[0]) < 0.8 && r.c[1] > 7.65 && r.c[2] > 0.2 && inside(r) > 0.02) { finish(each(r, { layer: rnd() * 0.3 })); n++; } } }
  if (S.comb === 'forward' && !S.scalp && !S.stand) { let n = 0; for (let i = roots.length - 1; i >= 0 && n < 420; i--) { const r = roots[i]; if (Math.abs(r.c[0]) < 0.6 && r.c[1] > 7.55 && r.c[2] > -0.4 && r.c[2] < 0.25) { finish(each(r, { layer: rnd() * 0.6 })); n++; } } } // where the hair turns from forwards to down
  if (!S.scalp) { // the first rows stand closer together
    let n = 0; for (let i = roots.length - 1; i >= 0 && n < (S.rows ?? (S.short ? 260 : 420)); i--) { const r = roots[i], h = inside(r); if (Math.abs(r.c[0]) > 0.22 && r.order < 0.55) continue; if (h > 0.09 && h < 0.26 && r.c[2] > 0.55 && r.c[1] > 7.5) { finish(each(r, { layer: 0.03 + 0.25 * rnd(), front: true })); n++; } }
  }
  // fine short hairs along the edge, so it never ends in a hard line
  let baby = 0; const babies = S.baby ?? (S.short ? 420 : 300);
  for (let i = roots.length - 1; i >= 0 && baby < babies; i--) { const h = inside(roots[i]); if (h > -0.085 && h < 0.10 && (h > 0 || roots[i].order * 53 % 1 > -h / 0.095) && roots[i].c[2] > -0.1 && (S.short || (roots[i].c[1] > 7.62 && (ties.length || Math.abs(roots[i].c[0]) < 0.66))) && (ties.length || lengthAt(roots[i]) > 0.06)) { finish(each(roots[i], { baby: h < -0.02 ? 0.06 : S.babyLen ?? (Math.abs(roots[i].c[0]) > 0.3 ? 0.08 : 0.22), layer: 0.05, seg: 3 })); baby++; } }
  if (S.fringe) {
    let n = 0; for (const r of roots) { if (n >= S.fringe.n) break; const w = S.fringe.wide ?? 0.62, z = S.fringe.from ?? 1.0; if (inside(r) > 0 && r.c[2] > z && Math.abs(r.c[0]) < w && r.c[1] > 7.8) { finish(each(r, { fringe: true })); n++; } }
  }
  if (S.shell) shell(S, roots, place, field, M, rnd, gauss, inside);
  for (const t of ties) gather(S, t, M, rnd, gauss, field, shift);
  if ((ties.length && !S.short && S.part && S.part !== 'none') || (S.wished && !ties.length && S.comb === 'part')) { let n = 0; for (let i = roots.length - 1; i >= 0 && n < 260; i--) { const r = roots[i]; if (Math.abs(r.c[0] - px) < 0.26 && Math.abs(r.c[0] - px) > 0.012 && r.c[2] > 0.55 && inside(r) > 0 && (tieFor(r) || !ties.length)) { finish(each(r, { layer: 0.02 + 0.2 * rnd() })); n++; } } } // the parting itself stays a thin line
  if (S.flowers) for (const f of S.flowers) { let best = roots[0], bd = 9; for (const r of roots) { const d = Math.hypot(r.c[0] - f[0], r.c[1] - f[1], r.c[2] - f[2]); if (d < bd) { bd = d; best = r; } } const P = place(best), g = field(...P), n = [g[0], g[1], g[2]]; flower(M, P.map((x, k) => x + n[k] * (f[5] ?? 0.2)), n, f[3], f[4], best, rnd); }
  return M;
}

const hairlineShift = (r, line) => {
  const front = smooth(r.c[2], 0.75, 1.05), temple = front * smooth(Math.abs(r.c[0]), 0.25, 0.5);
  return r.h - (line.up ?? 0) * front - (line.recede ?? 0) * temple + (line.peak ?? 0) * front * smooth(Math.abs(r.c[0]), 0.16, 0);
};

// How far big hair stands off here, so that its outline becomes round.
function roundOut(S, r, P, shift) {
  if (S.box) return Math.max(0.05, (S.box.top - r.c[1]) * smooth(r.c[1], 7.78, 8.0));
  const q = [r.c[0], r.c[1] - 7.78, r.c[2] - 0.42], d = Math.hypot(...q), R = 0.92 + S.shell.out;
  return Math.max(S.shell.out * 0.45, lerp(S.shell.out, R - d, 0.75)) * (1 - 0.35 * smooth(r.c[1], 7.2, 6.6));
}

// Nothing sticks out of the round shape.
function keepRound(S, r, P, x) {
  if (S.box) { // a block with soft corners, flat on top
    const B = S.box, c = [0, (B.top + 7.6) / 2, 0.42], h = [B.wide, (B.top - 7.6) / 2, B.deep], v = [0, 1, 2].map((k) => (x[k] - (P[k] - r.c[k]) - c[k]) / h[k]), m = Math.hypot(...v.map((a) => Math.abs(a) ** 3.5)) ** (1 / 3.5) / (0.985 + 0.05 * r.order % 0.05);
    if (m > 1) for (let k = 0; k < 3; k++) x[k] -= v[k] * h[k] * (1 - 1 / m);
    return;
  }
  const v = [0, 1, 2].map((k) => x[k] - (P[k] - r.c[k]) - [0, 7.78, 0.42][k]), d = Math.hypot(...v), R = (0.92 + S.shell.out) * (0.985 + 0.05 * r.order % 0.05);
  if (d > R) for (let k = 0; k < 3; k++) x[k] -= v[k] * (1 - R / d);
}

// Locks that lie on the outside of big curly hair, in every direction.
function shell(S, roots, place, field, M, rnd, gauss, inside) {
  let n = 0;
  for (let i = roots.length - 1; i >= 0 && n < S.shell.n; i--) {
    const r = roots[i]; if (inside(r) < 0.04 || (S.box && r.c[1] < 7.95)) continue;
    const P = place(r), f = field(...P), N = [f[0], f[1], f[2]], edge = smooth(inside(r), 0, 0.5), out = roundOut(S, r, P) * (0.45 + 0.55 * edge) * (0.74 + 0.3 * rnd());
    const T = unit([gauss() + (S.shell.down ? 0 : 0), gauss() - (S.shell.down ?? 0), gauss()]), p = P.map((x, k) => x + N[k] * out), path = [], away = [], L = S.shell.len * (0.7 + 0.6 * rnd()), seg = S.shell.seg ?? 5;
    for (let j = 0; j <= seg; j++) {
      const g = field(p[0], p[1], p[2]), a = T[0] * g[0] + T[1] * g[1] + T[2] * g[2];
      for (let k = 0; k < 3; k++) T[k] -= g[k] * a; unit(T);
      for (let k = 0; k < 3; k++) p[k] += g[k] * (out - g[3]) * 0.6;
      path.push(p.map((x, k) => x + g[k] * (Math.sin(j * 2.1 + r.order * 9) * 0.05))); away.push([g[0], g[1], g[2]]);
      for (let k = 0; k < 3; k++) p[k] += T[k] * L / seg + gauss() * 0.02;
    }
    path.forEach((x) => keepRound(S, r, P, x));
    M.card(path, away, { width: S.shell.w ?? 0.3, strip: rnd() < 0.7 ? 6 : 7, seed: rnd(), shade: 0.62 + 0.38 * rnd(), root: r, taper: 0.8, turn: gauss() * 0.7, loose: 0.25, t0: 0.25, round: 0.7 });
    n++;
  }
}

// What becomes of gathered hair: a tail, a bun or a plait.
function gather(S, t, M, rnd, gauss, field, shift) {
  const X = [1, 0, 0], out = t.n, R = t.r ?? 0.24;
  if (t.puff) { // a ball of coils
    const c = t.p.map((x, k) => x + out[k] * t.puff * 0.75), n = Math.round(2600 * t.puff);
    for (let i = 0; i < n; i++) {
      const e = unit([gauss(), gauss(), gauss()]), radial = i < n * 0.45, T = unit(cross(e, [gauss(), gauss(), gauss()])), path = [], away = [], r0 = t.puff * (radial ? 0.35 : 0.88 + 0.14 * rnd());
      const q = e.map((x, k) => c[k] + x * r0), L = radial ? t.puff * 0.7 : 0.3, wob = rnd() * 6;
      for (let j = 0; j <= 5; j++) { const a = radial ? e : unit(q.map((x, k) => x - c[k])); path.push(q.map((x, k) => x + T[k] * (radial ? 0.05 * Math.sin(j * 1.7 + wob) : 0) + a[k] * (radial ? 0 : 0.04 * Math.sin(j * 2 + wob)))); away.push(radial ? unit([e[0] * 0.3 + T[0], e[1] * 0.3 + T[1], e[2] * 0.3 + T[2]]) : a); for (let k = 0; k < 3; k++) q[k] += (radial ? e[k] : T[k]) * L / 5; if (!radial) { const l = Math.hypot(...q.map((x, k) => x - c[k])); for (let k = 0; k < 3; k++) q[k] = c[k] + (q[k] - c[k]) * r0 / l; } }
      M.card(path, away, { width: 0.21, strip: rnd() < 0.7 ? 6 : 7, seed: rnd(), shade: radial ? 0.6 : 0.65 + 0.35 * rnd(), root: t.root, taper: 0.85, turn: gauss() * 0.7, t0: 0.2, loose: 0.3, round: 0.6 });
    }
    return;
  }
  if (t.kind === 'bun') {
    // locks wound round a ball
    const c = t.p.map((x, k) => x + out[k] * R * 0.75), sq = t.flat ?? 0.8, n = t.n2 ?? 260;
    const A = out, B = unit(cross(A, Math.abs(A[1]) > 0.9 ? X : [0, 1, 0])), C = cross(A, B);
    for (let i = 0; i < n; i++) {
      const lat0 = Math.asin(rnd() * 2 - 1) * 0.86, a0 = rnd() * TAU, turn = 1.3 + rnd() * 1.4, r = R * (0.78 + 0.26 * Math.sqrt(rnd())), path = [], away = [], tilt = gauss() * 0.5, m = 9;
      for (let j = 0; j <= m; j++) {
        const a = a0 + (j / m) * turn, lat = lat0 + Math.sin((j / m) * Math.PI) * tilt * 0.4, ca = Math.cos(lat), e = [0, 1, 2].map((k) => (Math.cos(a) * B[k] + Math.sin(a) * C[k]) * ca + A[k] * Math.sin(lat) * sq);
        const wob = 1 + 0.05 * Math.sin(a * 3 + lat0 * 5); path.push(c.map((x, k) => x + e[k] * r * wob)); away.push(unit(e.slice()));
      }
      M.card(path, away, { width: 0.15, strip: rnd() < 0.8 ? 0 : 1, seed: rnd(), shade: 0.45 + 0.55 * ((r / R - 0.78) / 0.26), root: t.root, taper: 0.8, turn: gauss() * 0.15, tMax: 0.75, t0: 0.15, base: 0.8, round: 0.5, tone: [0.3, 0.95] });
    }
    for (let i = 0; i < (t.stray ?? 9); i++) { // a few loose ends
      const a = rnd() * TAU, d = unit([0, 1, 2].map((k) => Math.cos(a) * B[k] + Math.sin(a) * C[k] + A[k] * rnd())), path = [], away = []; let p = c.map((x, k) => x + d[k] * R * 0.85); const v = d.map((x) => x + gauss() * 0.6); unit(v);
      for (let j = 0; j < 5; j++) { path.push(p.slice()); away.push(d); v[1] -= 0.16; for (let k = 0; k < 3; k++) p[k] += v[k] * 0.07; }
      M.card(path, away, { width: 0.08, strip: 5, seed: rnd(), shade: 0.9, root: t.root, loose: 0.3 });
    }
    if (t.garland) for (let q = 0; q < t.garland; q++) { // jasmine round the bun
      const a = (q / t.garland) * TAU, e = [0, 1, 2].map((k) => (Math.cos(a) * B[k] + Math.sin(a) * C[k]) * (1.03 + 0.05 * (q % 2)) + A[k] * (q % 2 ? 0.0 : -0.24)), n = unit(e.map((x, k) => x + A[k] * 0.35));
      flower(M, c.map((x, k) => x + e[k] * R * 1.03), n, 0.098 + 0.016 * rnd(), 1, t.root, rnd);
    }
    for (const [a, l, size, kind] of t.blooms ?? []) { const e = unit([0, 1, 2].map((k) => (Math.cos(a) * B[k] + Math.sin(a) * C[k]) * Math.cos(l) + A[k] * Math.sin(l) * sq)); flower(M, c.map((x, k) => x + e[k] * R * 1.06), e, size, kind, t.root, rnd); }
    return;
  }
  // the middle line of the tail or plait falls and stays off the back
  const steps = 26, s = t.len / steps, mid = [t.p.slice()], frames = [], d = unit([out[0] + (t.push?.[0] ?? 0), out[1] + (t.lift ?? 0.1), out[2] + (t.push?.[2] ?? 0)]), p = t.p.slice();
  const thick = (u) => R * (t.kind === 'braid' ? lerp(1, 0.45, u ** 1.3) : lerp(0.5, 1, smooth(u, 0, 0.18)) * lerp(1, 0.55, smooth(u, 0.45, 1)));
  for (let i = 1; i <= steps; i++) {
    d[1] -= s * (t.weight ?? 5.5) * 0.55; unit(d);
    for (let k = 0; k < 3; k++) p[k] += d[k] * s;
    const g = field(p[0], p[1], p[2]), keep = thick(i / steps) * 0.8 + 0.06;
    if (g[3] < keep) { for (let k = 0; k < 3; k++) p[k] += g[k] * (keep - g[3]); const a = d[0] * g[0] + d[1] * g[1] + d[2] * g[2]; if (a < 0) { for (let k = 0; k < 3; k++) d[k] -= g[k] * a; d[2] += Math.max(0, g[1]) * (t.front ? 0.8 : -0.8); unit(d); } }
    mid.push(p.slice());
  }
  let U = null;
  for (let i = 0; i <= steps; i++) {
    const a = mid[Math.max(0, i - 1)], b = mid[Math.min(steps, i + 1)], T = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    U = U ?? unit(cross(T, [0, 0, 1]).map((x, k) => x + (Math.abs(T[2]) > 0.95 ? X[k] : 0)));
    const e = dot(U, T); U = unit([U[0] - T[0] * e, U[1] - T[1] * e, U[2] - T[2] * e]);
    frames.push([T, U, cross(T, U)]);
  }
  const along = (u) => { const f = Math.min(0.9999, Math.max(0, u)) * steps, i = f | 0, e = f - i, A = frames[i], B = frames[Math.min(steps, i + 1)]; return { p: mid[i].map((x, k) => lerp(x, mid[Math.min(steps, i + 1)][k], e)), T: A[0].map((x, k) => lerp(x, B[0][k], e)), U: A[1].map((x, k) => lerp(x, B[1][k], e)), V: A[2].map((x, k) => lerp(x, B[2][k], e)) }; };
  if (t.kind === 'braid') {
    const turns = t.turns ?? Math.round(t.len * 1.9 / (R / 0.24)), end = 0.9;
    const strand = (k, u) => { const w = u * turns * TAU + (k * TAU) / 3, a = along(u * end), r = thick(u); return a.p.map((x, c) => x + a.U[c] * Math.sin(w) * r * 0.62 + a.V[c] * Math.sin(2 * w) * r * 0.36); };
    for (let k = 0; k < 3; k++) for (let lap = 0; lap < turns * 2; lap++) for (let i = 0; i < (t.n2 ?? 11); i++) {
      // short locks laid over each strand, following it for a little more than one crossing
      const u0 = (lap + rnd() * 0.3) / (turns * 2), u1 = Math.min(1, u0 + 1.05 / (turns * 2)), a0 = (i / (t.n2 ?? 11)) * TAU + rnd() * 0.3, path = [], away = [], m = 6;
      if (u1 - u0 < 0.004) continue;
      for (let j = 0; j <= m; j++) {
        const u = lerp(u0, u1, j / m), c = strand(k, u), e = strand(k, Math.min(1, u + 0.004)), b = strand(k, Math.max(0, u - 0.004)), T = unit([e[0] - b[0], e[1] - b[1], e[2] - b[2]]), fr = along(u * end);
        const N1 = unit(cross(T, fr.U)), N2 = cross(T, N1), a = a0 + j * 0.06, n = [0, 1, 2].map((q) => N1[q] * Math.cos(a) + N2[q] * Math.sin(a)), r = thick(u) * 0.36;
        path.push(c.map((x, q) => x + n[q] * r)); away.push(n);
      }
      const inner = along((u0 + u1) / 2 * end), md = path[3], o = Math.hypot(md[0] - inner.p[0], md[1] - inner.p[1], md[2] - inner.p[2]) / thick(u0);
      M.card(path, away, { width: thick(u0) * 0.46, strip: rnd() < 0.75 ? 0 : 1, seed: rnd(), shade: 0.35 + 0.65 * smooth(o, 0.35, 0.95), root: t.root, taper: 0.9, base: 0.9, tMax: 0.4, t0: 0.3, turn: gauss() * 0.1, loose: 0.6 * u0, tone: [0.3 + 0.6 * u0, 0.3 + 0.6 * u1] });
    }
    tail(t, M, rnd, gauss, along, thick, end, 46);
    band(t, M, along(end), thick(1) * 0.55, rnd);
  } else {
    tail(t, M, rnd, gauss, along, thick, 0, t.n2 ?? 260, S.curl ?? t.curl);
    band(t, M, along(0.012), R * 0.52, rnd);
  }
}

function tail(t, M, rnd, gauss, along, thick, from, n, curl) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, q = Math.sqrt(rnd()), path = [], away = [], stop = from ? 1 : lerp(0.66, 1, rnd() ** 0.6), m = from ? 5 : curl ? 22 : 15, ph = Math.floor(rnd() * 14) * 1.7;
    for (let j = 0; j <= m; j++) {
      const u = lerp(from, stop, j / m), f = along(u), r = (from ? thick(1) * lerp(0.5, 0.9, smooth(j / m, 0, 0.4)) : thick(u)) * q, e = [0, 1, 2].map((k) => f.U[k] * Math.cos(a) + f.V[k] * Math.sin(a) * 0.75);
      const w = curl ? (u * t.len / curl[1]) * TAU + ph : 0, c = curl ? curl[0] * smooth(u, 0.03, 0.25) : 0;
      path.push(f.p.map((x, k) => x + e[k] * (r + c * Math.cos(w)) + f.U[k] * c * Math.sin(w) * 0.7)); away.push(e);
    }
    M.card(path, away, { width: 0.16, strip: [0, 1, 1, 2, 3][Math.floor(rnd() * 5)], seed: rnd(), shade: 0.4 + 0.6 * q, root: t.root, taper: 0.45, turn: gauss() * 0.3, loose: from ? 0.8 : 1, t0: from ? 0.45 : 0.12, tone: from ? [0.9, 1] : [0.3, 1] });
  }
}

// One flower: petals that open away from the hair. kind 1 is white jasmine, 2 a red rose.
function flower(M, p, n, size, kind, root, rnd) {
  const B = unit(cross(n, Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), C = cross(n, B), rings = kind === 2 ? [[7, 1, 0.25], [6, 0.78, 0.6], [5, 0.52, 1.0], [3, 0.3, 1.5]] : [[6, 1, 0.45], [3, 0.5, 1.2]], spin = rnd() * 6;
  rings.forEach(([many, long, rise], q) => {
    for (let i = 0; i < many; i++) {
      const a = spin + q * 0.7 + (i / many) * TAU, e = [0, 1, 2].map((k) => Math.cos(a) * B[k] + Math.sin(a) * C[k]), path = [], away = [], L = size * long * (0.92 + 0.16 * rnd());
      for (let j = 0; j <= 4; j++) { const u = j / 4, up = rise * (kind === 2 ? Math.sin(u * 1.9) : u * (1 - 0.35 * u)) * 0.8; path.push(p.map((x, k) => x + (e[k] * u * (kind === 2 ? 1 - 0.25 * rise * u : 1) + n[k] * up) * L)); away.push(unit(n.map((x, k) => x + e[k] * (0.5 - rise * 0.6)))); }
      M.card(path, away, { width: L * (kind === 2 ? 1.25 : 0.72), strip: 0, seed: rnd(), shade: kind === 2 ? 0.62 + 0.38 * long : 0.95, root, taper: 1, base: 1, round: 0.25, petal: kind });
    }
  });
}

// ---------------------------------------------------------------- braids, twists, locs and cornrows

// One plaited, twisted or matted rope of hair along a path. All its parts share one seed, so they move and are coloured as one.
function rope(M, path, away, { kind, r, root, seed, rnd, flex = 0, start = 0.6, end = 0.6, tone = [0, 1] }) {
  const at = [0]; for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]));
  const L = at.at(-1); if (L < r * 2) return;
  const lap = r * (kind === 'braid' ? 5.6 : kind === 'loc' ? 7 : 6.4), each = lap / (kind === 'loc' ? 8 : 6.5), m = Math.max(4, Math.min(120, Math.ceil(L / each))), F = [];
  for (let j = 0, i = 0; j <= m; j++) {
    const s = (j / m) * L; while (i < path.length - 2 && at[i + 1] < s) i++;
    const e = Math.min(1, (s - at[i]) / (at[i + 1] - at[i] || 1)), T = unit([0, 1, 2].map((k) => path[Math.min(path.length - 1, i + 1)][k] - path[i][k]));
    F.push({ s, p: path[i].map((x, k) => lerp(x, path[i + 1][k], e)), T, N: away[i].map((x, k) => lerp(x, away[i + 1][k], e)) });
  }
  for (let j = 1; j < m; j++) F[j].T = unit([0, 1, 2].map((k) => F[j + 1].p[k] - F[j - 1].p[k]));
  for (const f of F) { const a = dot(f.N, f.T); f.N = unit(f.N.map((x, k) => x - f.T[k] * a)); f.B = cross(f.T, f.N); f.r = r * lerp(start, 1, smooth(f.s, 0, 0.3)) * lerp(1, end, smooth(f.s, L - 0.5, L)); }
  const strands = kind === 'braid' ? 3 : 2, sides = 3, ph = rnd() * TAU, lump = [rnd() * 9, rnd() * 9], dark = 0.75 + 0.35 * rnd();
  for (let k = 0; k < strands; k++) for (let q = 0; q < sides; q++) {
    const line = [], out = [], shade = [];
    for (let j = 0; j <= m; j++) {
      const { s, p, N, B, r: R } = F[j], w = (s / lap) * TAU + (k * TAU) / strands + ph * (kind === 'braid' ? 0 : 1);
      let u = 0, v = 0, thick = R, spin = 0;
      if (kind === 'braid') { u = Math.sin(w) * R * 0.56; v = Math.sin(2 * w) * R * 0.3; thick = R * 0.5; }
      else if (kind === 'twist') { u = Math.cos(w) * R * 0.46; v = Math.sin(w) * R * 0.46; thick = R * 0.6; }
      else { const lumpy = 1 + 0.13 * Math.sin(s * 11 + lump[0]) + 0.1 * Math.sin(s * 27 + lump[1]); u = Math.cos(w) * R * 0.26 + Math.sin(s * 5 + lump[1]) * R * 0.2; v = Math.sin(w) * R * 0.26 + Math.sin(s * 4 + lump[0]) * R * 0.2; thick = R * 0.76 * lumpy; spin = w * 0.6; } // hair matted round itself
      const a = (q / sides) * TAU + spin, c = Math.cos(a), d = Math.sin(a), n = [0, 1, 2].map((x) => N[x] * c + B[x] * d), o = smooth((u * d + v * c) / (R * (kind === 'loc' ? 0.26 : 0.5)), -1.1, 0.7);
      line.push(p.map((x, i) => x + B[i] * u + N[i] * v + n[i] * thick)); out.push(n); shade.push(kind === 'loc' ? (0.66 + 0.34 * o) * dark : 0.3 + 0.7 * o);
    }
    M.card(line, out, { width: r * (kind === 'loc' ? 1.45 : kind === 'twist' ? 1.25 : 1.02), strip: kind === 'loc' ? 1 : 0, seed, shade, root, taper: 0.85, base: 0.9, round: 0.45, flex, tMax: 1, tone, soft: 0, t1: 0.62 }); // most hairs reach the end, so it stays a tight rope
  }
}

function plaits(S, roots, { place, field, M, rnd, gauss, inside, each, ease, crosses, shift }) {
  const A = S.plait, cells = new Map(), used = [];
  const face = (r) => r.c[2] > 0.5 && r.c[1] < 7.5 && Math.abs(r.c[0]) > 0.6; // the hair in front of the ear stays short
  for (const r of roots) { const h = inside(r); if (h < 0.01) continue; const c = section(S, r.c); used.push([r, c]); if (h < 0.03 || face(r)) continue; if (!cells.has(c.id)) cells.set(c.id, []); cells.get(c.id).push(r); }
  const goal = new Map(), ends = [];
  if (A.rows) for (const [id, list] of cells) {
    // the middle of the row, from the forehead over the head to the nape
    const bins = Array.from({ length: 30 }, () => []);
    for (const r of list) { const c = section(S, r.c); if (Math.abs(c.t / A.rows - id) > 0.16) continue; const a = Math.atan2(r.c[1] - 7.2, r.c[2] - 0.45); const u = ((a > -Math.PI / 2 ? a : a + TAU) + 0.5) / 4.6; bins[Math.min(29, Math.max(0, Math.floor(u * 30)))].push(r); }
    const path = [], away = [], own = [];
    for (const b of bins) { if (!b.length) continue; const p = [0, 0, 0]; for (const r of b) place(r).forEach((x, k) => { p[k] += x / b.length; }); path.push(p); own.push(b[0]); }
    if (path.length < 7) continue;
    for (let n = 0; n < 2; n++) for (let i = 1; i < path.length - 1; i++) for (let k = 0; k < 3; k++) path[i][k] = path[i][k] * 0.5 + (path[i - 1][k] + path[i + 1][k]) * 0.25;
    const lay = (p) => { const f = field(...p), n = [f[0], f[1], f[2]], up = A.r * 0.5 - f[3]; for (let k = 0; k < 3; k++) p[k] += n[k] * up; return n; };
    for (const p of path) away.push(lay(p));
    goal.set(id, { path: path.map((p) => p.slice()) });
    const d = unit([0, 1, 2].map((k) => path.at(-1)[k] - path.at(-3)[k])), p = path.at(-1).slice(), s = 0.09; d[2] -= 0.25;
    const loose = own.at(-1).c[2] < -0.05; // the rows over the ears end there
    for (let i = 0; loose && i < Math.round((A.tail * (0.92 + 0.16 * rnd())) / s); i++) { // past the nape the braids hang free
      d[1] -= s * 3; unit(d); for (let k = 0; k < 3; k++) p[k] += d[k] * s;
      const g = field(...p), keep = A.r * 0.9 + 0.03 + 0.1 * smooth(p[1] - shift[1], 6.4, 5.9); if (g[3] < keep) for (let k = 0; k < 3; k++) p[k] += g[k] * (keep - g[3]);
      path.push(p.slice()); away.push([g[0], g[1], g[2]]);
    }
    rope(M, path, away, { kind: 'braid', r: A.r, root: own[own.length >> 1], seed: rnd(), rnd, start: 0.45, end: 0.6, flex: 0 }); ends.push([own[own.length >> 1], id]);
  } else {
    const all = [...cells].filter(([, list]) => list.length > 9).map(([id, list]) => {
      const c = [0, 1, 2].map((k) => list.reduce((s, r) => s + r.c[k], 0) / list.length); let best = list[0], bd = 9;
      for (const r of list) { const d = Math.hypot(...r.c.map((x, k) => x - c[k])); if (d < bd) { bd = d; best = r; } }
      return [id, best, section(S, best.c).ring];
    });
    for (const [id, r, ring] of all) {
      goal.set(id, { path: [place(r)] }); ends.push([r, id]);
      const g = each(r, { layer: Math.min(1, Math.max(0, 1.05 - ring / 1.9 + gauss() * 0.12)) }); if (!g) continue;
      ease(g.path); const at = crosses(g.path); if (at) { g.path.length = g.away.length = Math.max(0, at - 2); if (g.path.length < 5) continue; }
      for (let i = 0; i < g.path.length; i++) { const f = field(...g.path[i]), lack = A.r * lerp(0.35, 1.15, smooth(i, 0, 3)) - f[3]; if (lack > 0) for (let k = 0; k < 3; k++) g.path[i][k] += f[k] * lack; }
      rope(M, g.path, g.away, { kind: A.kind, r: A.r * (0.92 + 0.16 * rnd()), root: r, seed: rnd(), rnd, start: 0.7, end: A.kind === 'loc' ? 0.75 : 0.55, flex: Math.min(1, g.L / 1.3) ** 1.3 * (1 - 0.6 * smooth(g.L, 1.8, 2.8)) });
    }
  }
  // the hair of each section lies flat and runs to its braid; between the sections the partings stay free
  const nearest = (r) => { let best = null, bd = 9; for (const [e, id] of ends) { const d = Math.hypot(e.c[0] - r.c[0], e.c[1] - r.c[1], e.c[2] - r.c[2]); if (d < bd) { bd = d; best = id; } } return bd < 0.45 || A.rows ? goal.get(best) : null; };
  let n = 0;
  for (const [r, c] of used) {
    if (n >= (S.n ?? 3000)) break;
    const cheek = face(r), g = cheek ? null : goal.get(c.id) ?? nearest(r), edge = c.edge; if (edge < (c.ring < 0.8 ? 0.003 : 0.012) && !cheek) continue;
    if (cheek && rnd() < 0.5) continue;
    const P = place(r), f = field(...P), N = [f[0], f[1], f[2]], path = [], away = [];
    let to;
    if (!g) { to = P.map((x, k) => x + [0, -0.07, -0.03][k]); }
    else { let bd = 9; g.path.forEach((p, i) => { const d = Math.hypot(...p.map((x, k) => x - P[k])); if (d < bd) { bd = d; to = g.path[Math.min(g.path.length - 1, i + 2)]; } }); if (bd < 0.03) continue; }
    const m = 4; for (let j = 0; j <= m; j++) { const q = P.map((x, k) => lerp(x, to[k], j / m)), e = field(...q), off = 0.012 + (g ? A.r * 0.45 * smooth(j / m, 0.3, 1) : 0) - e[3]; for (let k = 0; k < 3; k++) q[k] += e[k] * off; path.push(q); away.push([e[0], e[1], e[2]]); }
    M.card(path, away, { width: g ? Math.min(0.075, edge * 1.3 + 0.012) : 0.05, strip: g ? 1 : 5, seed: rnd(), shade: 0.6 + 0.3 * rnd(), root: r, taper: 0.6, base: 0.8, tMax: 0.35, tone: [0, 0.05], soft: g ? 0.12 : 0.5 }); n++;
  }
}

// A hair band, as dark as the hair roots.
function band(t, M, f, r, rnd) {
  for (let k = 0; k < 3; k++) {
    const path = [], away = [];
    for (let j = 0; j <= 10; j++) { const a = (j / 10) * TAU, e = [0, 1, 2].map((c) => f.U[c] * Math.cos(a) + f.V[c] * Math.sin(a)); path.push(f.p.map((x, c) => x + e[c] * r + f.T[c] * (k - 1) * 0.022)); away.push(e); }
    M.card(path, away, { width: 0.045, strip: 0, seed: rnd(), shade: 0.3, root: t.root, taper: 1, base: 1, t0: 0.4, tMax: 0.5 });
  }
}

function beardGrow(S, roots, place, field, M, rnd, gauss) {
  if (S.crisp && field.close) field = field.close();
  let made = 0;
  const times = S.rep ?? 1, whole = Math.ceil(times);
  for (let pass = 0; pass < whole; pass++) for (const r of roots) {
    if (made >= S.n * (S.len0 < 0.15 ? 1.5 : 1) * Math.max(1, times)) break;
    if (whole !== times && r.order * 31 % 1 > times / whole) continue;
    const jig = S.crisp && pass ? [(rnd() - 0.5) * 0.07, (rnd() - 0.5) * 0.05] : null, at = jig ? beardline(r.c[0] + jig[0], r.c[1] + jig[1], r.c[2]) : r.b; // a narrow shape needs more places than there are roots
    const g = S.beard(at, r.c); if (g.d <= 0.22 || rnd() > (g.thin ?? g.d) * 1.15) continue; // no lonely tufts beyond the edge
    const P = place(r); if (S.crisp) { if (jig) { P[0] += jig[0]; P[1] += jig[1]; } for (let n = 0; n < 2; n++) { const q = field(...P); for (let k = 0; k < 3; k++) P[k] -= q[k] * q[3]; } }
    const f = field(...P), N = [f[0], f[1], f[2]], L = g.len * (S.even ? 0.88 + 0.24 * rnd() : 0.75 + 0.5 * rnd()), seg = g.flow ? 8 : L > 0.3 ? 6 : L > 0.1 ? 3 : 2, p = P.map((x, k) => x - N[k] * 0.01), path = [p.slice()], away = [N], lay = rnd();
    const side = Math.sign(r.c[0]) || 1, first = g.flow?.(0, side), want = first ? unit(first) : r.b.lip > -0.02 && r.b.chin < 0.05 ? unit([side * (0.15 + 3.2 * Math.abs(r.c[0])), -0.7, 0.05]) : unit([-r.c[0] * (S.gather ?? 0.35), -1, 0.12]);
    const d = unit([0, 1, 2].map((k) => N[k] * (g.fine ? 0.12 : S.lift ?? 0.28) + want[k] + gauss() * (g.fine ? 0.07 : 0.12)));
    for (let j = 0; j < seg; j++) {
      const to = g.flow ? unit(g.flow(j / (seg - 1), side)) : want; for (let k = 0; k < 3; k++) { d[k] += (to[k] - d[k]) * (g.flow ? 0.6 : 0.3); } unit(d);
      for (let k = 0; k < 3; k++) p[k] += d[k] * L / seg;
      const h = field(p[0], p[1], p[2]), off = 0.012 + (g.lift ?? 0) + lay * (g.vol ?? (g.fine ? 0.03 : S.vol ?? 0.06)) * Math.min(1, (j + 1) / 2);
      if (h[3] < off) for (let k = 0; k < 3; k++) p[k] += h[k] * (off - h[3]);
      const c = S.curl ? S.curl[0] * Math.sin(j * 2 + r.order * 40) : 0;
      path.push(p.map((x, k) => x + h[k] * c)); away.push([h[0], h[1], h[2]]);
    }
    M.card(path, away, { width: Math.min(g.fine && !S.crisp ? 0.04 : S.w ?? 0.085, L * 0.6 + (S.crisp ? 0.03 : 0.008)), strip: L < 0.06 || g.d < 0.7 ? 5 : rnd() < 0.6 ? 4 : 3, seed: rnd(), shade: 0.6 + 0.4 * lay, root: r, turn: gauss() * (g.fine ? 0.15 : 0.4), taper: 0.5, base: 0.6, soft: S.soft ?? 0.2, loose: 0 });
    made++;
  }
  return M;
}
