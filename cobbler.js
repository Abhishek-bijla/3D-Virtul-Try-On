// Builds the parts of one shoe on a last (last.js): upper, collar, tongue, laces, straps, buckles, soles and heels.
// Everything is made for the left foot, in decimetres, with the floor at height 0, and mirrored for the right one at the end.
import { tip } from './stance.js';
import { smooth, lerp } from './last.js';

const { min, max, PI, sin, cos, hypot, abs, sign } = Math;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const TILE = 0.35; // one repeat of a grain picture covers this many decimetres

// Evenly spaced points on a smooth curve through the given ones.
export function curve(pts, n, closed = false) {
  const L = pts.length, at = (i) => (closed ? pts[(i + L * 4) % L] : pts[min(L - 1, max(0, i))]), dense = [], m = closed ? L : L - 1;
  for (let i = 0; i < m; i++) for (let s = 0; s < 12; s++) { const t = s / 12, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; dense.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))); }
  dense.push(at(m));
  const sum = [0]; for (let i = 1; i < dense.length; i++) sum.push(sum[i - 1] + hypot(...dense[i].map((x, k) => x - dense[i - 1][k])));
  const out = []; for (let j = 0, i = 1; j < n; j++) { const want = (sum.at(-1) * j) / (closed ? n : n - 1); while (i < dense.length - 1 && sum[i] < want) i++; const w = (want - sum[i - 1]) / (sum[i] - sum[i - 1] || 1); out.push(dense[i].map((x, k) => lerp(dense[i - 1][k], x, w))); }
  return out;
}

export class Cobbler {
  constructor(last, { heel = 0, lift = 0.1, spring = 0 } = {}) {
    const f = last.foot;
    Object.assign(this, { last, heel, lift, spring, hug: 0.035 + 0.1 * heel, parts: [], foot: { a: [f.a[0], f.a[1] - f.floor, f.a[2]], b: [f.b[0], f.b[1] - f.floor, f.b[2]], floor: 0, size: f.size } });
  }

  // A sheet of points, given row by row. fn returns [x, y, z, u, v].
  sheet(kind, rows, cols, fn, { wrap = false, out = null } = {}) {
    const p = { kind, pos: [], uv: [], idx: [] }, w = cols + (wrap ? 1 : 0);
    for (let i = 0; i < rows; i++) for (let j = 0; j < w; j++) { const q = fn(i, j % cols, j); p.pos.push(q[0], q[1], q[2]); p.uv.push(q[3] ?? 0, q[4] ?? 0); }
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; p.idx.push(a, c, b, b, c, d); }
    p.seam = wrap ? w : 0; p.out = out; this.face(p); this.parts.push(p); return p;
  }

  // Turns the sides of a part outwards: away from the direction or the middle given, or by its volume if it is closed.
  face(p) {
    let s = 0; const at = (i) => [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]];
    for (let t = 0; t < p.idx.length; t += 3) { const a = at(p.idx[t]), b = at(p.idx[t + 1]), c = at(p.idx[t + 2]), n = cross(sub(b, a), sub(c, a)); const o = typeof p.out === 'function' ? p.out(a) : a; s += n[0] * o[0] + n[1] * o[1] + n[2] * o[2]; }
    if (s < 0) for (let t = 0; t < p.idx.length; t += 3) [p.idx[t + 1], p.idx[t + 2]] = [p.idx[t + 2], p.idx[t + 1]];
  }

  // Signed place: k is positive on the outside of the foot and negative on the inside.
  on(u, k, off = 0) {
    const side = k < 0 ? -1 : 1, a = abs(k), p = this.last.at(u, a, side), n = this.last.normal(u, min(a, 0.98), side);
    return { p: off ? add(p, n, off) : p, n };
  }

  // cut(z): height of the top line. slit: the opening for the laces { from, to, width, deep }, places given as u.
  upper({ cut = null, slit = null, wall = 0.035, pad = 0, drop = 0.26, inside = 0.24, rows = 62, cols = 15, end = 1, round = 0.14 } = {}) {
    this.line = cut; const { last } = this, above = (u, k, s) => { const p = last.at(u, k, s); return p[1] > cut(p[2], s); };
    const plain = (u, s) => { if (!cut || !above(u, 0, s)) return 0; if (above(u, 1, s)) return 1; let lo = 0, hi = 1; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (above(u, m, s)) lo = m; else hi = m; } return hi; };
    let throat = end, back = end, turn = 0; // the line leaves the middle in a round bend
    const top = (u, s) => { const k = plain(u, s); if (!k || !turn) return k; return min(k, 0.015 + 0.985 * min(1, max(0, u - throat) / turn) ** 0.72); };
    if (cut) {
      const N = 240; for (let i = 0; i <= N; i++) if (top(i / N, 1) > 0) { throat = i / N; break; }
      let lo = throat - 1 / N, hi = throat; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (above(m, 0, 1)) hi = m; else lo = m; } throat = hi; { const z = last.at(throat, 0, 1)[2]; turn = max(0.004, last.z(z - round) - throat); }
      for (let i = Math.ceil(throat * N) + 4; i <= N; i++) if (above(i / N, 1, 1)) { back = i / N; break; }
      lo = back - 1 / N; hi = back; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (above(m, 1, 1)) hi = m; else lo = m; } back = hi;
    }
    // rows follow the top line and the sole at even steps
    const spread = (from, to, n) => { const D = 160, us = [], sum = [0]; let was = null; for (let i = 0; i <= D; i++) { const u = lerp(from, to, i / D), q = [last.at(u, 1, 1), last.at(u, top(u, 1), 1), last.at(u, top(u, -1), -1)]; us.push(u); if (was) sum.push(sum[i - 1] + max(...q.map((x, j) => hypot(...sub(x, was[j]))))); was = q; } return Array.from({ length: n + 1 }, (_, r) => { const want = (sum[D] * r) / n; let i = 1; while (i < D && sum[i] < want) i++; return lerp(us[i - 1], us[i], (want - sum[i - 1]) / (sum[i] - sum[i - 1] || 1)); }); };
    const front = Math.round(rows * (cut ? 0.4 : 1)), U = cut ? [...spread(0, throat, front), ...spread(throat, back, rows - front).slice(1)] : spread(0, end, rows);
    Object.assign(this, { throat, back, topAt: top });
    const open = (u) => (slit ? smooth(u, slit.from - 0.012, slit.from + 0.012) * (1 - smooth(u, slit.to, slit.to + 0.02)) : 0), inner = 4, puff = (d) => pad * smooth(d, 0, 0.07) * (1 - smooth(d, 0.12, drop));
    this.slitK = (u, s) => slit.width / last.side(u, s);
    for (const s of [1, -1]) {
      const n = inner + 1 + cols;
      this.sheet('upper', U.length, n, (i, j) => {
        const u = U[i], kt = min(0.9999, top(u, s)), g = last.side(u, s), o = open(u), ks = min(0.999, max(kt + (1 - kt) * 0.05, slit ? this.slitK(u, s) : 0)), into = j <= inner && o > 0 && kt < ks;
        const k = j <= inner ? lerp(kt, ks, j / inner) : lerp(ks, 1, ((j - inner - 1) / (cols - 1)) ** 1.1), d = (k - kt) * g;
        const off = (kt > 0 || !cut ? puff(cut ? d : (end - u) * 5) : 0) - (into ? slit.deep * o : 0), { p } = this.on(u, k * s, off);
        return [...p, u, 0.5 + 0.5 * s * k];
      }, { out: (a) => [a[0] - 2.24, a[1] - 0.3, a[2] - min(max(a[2], -0.1), 1.7)] });
    }
    this.rim({ wall, inside, cut, back: cut ? back : end });
  }

  // The edge of the upper turns over and goes down a little inside.
  rim({ wall, inside, cut, back }) {
    const { last, topAt } = this, loop = [], n = 34;
    if (cut) { const us = Array.from({ length: n + 1 }, (_, i) => lerp(this.throat, back, 1 - (1 - i / n) ** 1)); // back over the outside to the throat, then along the inside
      const eased = us.map((u, i) => lerp(this.throat, back, (0.5 - 0.5 * cos((i / n) * PI)) * 0.6 + (i / n) * 0.4));
      for (let i = n; i >= 0; i--) loop.push([eased[i], topAt(eased[i], 1)]); for (let i = 1; i < n; i++) loop.push([eased[i], -topAt(eased[i], -1)]);
    } else { for (let i = 0; i < n; i++) loop.push([back, 1 - (i / n)]); for (let i = 0; i < n; i++) loop.push([back, -i / n - 1e-6]); }
    const P = loop.map(([u, k]) => this.on(u, k)), L = P.length;
    const F = P.map((q, i) => { const t = unit(sub(P[(i + 1) % L].p, P[(i + L - 1) % L].p)); let up = unit(cross(q.n, t)); if (up[1] < 0 && abs(up[1]) > 0.2) up = up.map((x) => -x); return { ...q, up }; });
    // away from the leather: neighbours agree on the direction
    for (let i = 1; i < L; i++) if (F[i].up[0] * F[i - 1].up[0] + F[i].up[1] * F[i - 1].up[1] + F[i].up[2] * F[i - 1].up[2] < 0) F[i].up = F[i].up.map((x) => -x);
    const place = (i, r) => { const { p, n: m, up } = F[i]; const [a, b] = [[0, 0], [-0.28, 0.42], [-0.72, 0.42], [-1, 0], [-1, -inside / wall / 2], [-1.1, -inside / wall]][r]; return add(add(p, m, a * wall), up, b * wall); };
    this.sheet('upper', 3, L, (r, i) => [...place(i, r), loop[i][0], 0.5 + 0.5 * loop[i][1]], { wrap: true, out: (a) => [a[0] - 2.25, 0.3, a[2]] });
    this.sheet('lining', 4, L, (r, i, j) => [...place(i, r + 2), j * 0.2, r * 0.3], { wrap: true, out: (a) => [2.25 - a[0], 0.3, -a[2]] });
  }

  // A thick piece laid over the form. fn(a, b) gives [u, signed k] for a and b from 0 to 1.
  slab(kind, fn, { na = 12, nb = 12, thick = 0.04, off = 0, bulge = 0, free = false } = {}) {
    const steps = (n) => [0, 0.03, ...Array.from({ length: n - 1 }, (_, i) => lerp(0.03, 0.97, (i + 1) / n)), 0.97, 1], A = steps(na), B = steps(nb), R = A.length, C = B.length;
    const at = (a, b, h) => { const [u, k, up = 0] = fn(a, b), q = this.on(u, k, off + up + h + bulge * sin(PI * a) * sin(PI * b)); return [...q.p, u, k]; };
    const uv = (p) => [p[0], p[1], p[2], p[2] / TILE, (p[0] + p[1]) / TILE];
    const edge = (i, n) => i === 0 || i === n - 1;
    this.sheet(kind, R, C, (i, j) => uv(at(A[i], B[j], edge(i, R) || edge(j, C) ? thick * 0.45 : thick)), { out: (a) => [a[0] - 2.24, a[1] - 0.2, a[2] - min(max(a[2], -0.1), 1.5)] });
    const ring = []; for (let j = 0; j < C; j++) ring.push([0, B[j]]); for (let i = 1; i < R; i++) ring.push([A[i], 1]); for (let j = C - 2; j >= 0; j--) ring.push([1, B[j]]); for (let i = R - 2; i > 0; i--) ring.push([A[i], 0]);
    const mid = at(0.5, 0.5, 0);
    this.sheet(kind, 2, ring.length, (r, i) => uv(at(...ring[i], r ? -0.02 : thick * 0.45)), { wrap: true, out: (a) => [a[0] - mid[0], a[1] - mid[1], a[2] - mid[2]] });
    if (free) this.sheet('lining', R, C, (i, j) => uv(at(A[i], B[j], -0.005)), { out: (a) => [2.24 - a[0], 0, -a[2]] });
  }

  // A band with rounded edges along a line in space. P: points, N: directions away from the foot.
  band(kind, P, N, width, thick, { closed = false, sides = 10, square = 3, caps = true } = {}) {
    const n = P.length, wide = typeof width === 'function' ? width : () => width, len = [0]; for (let i = 1; i < n; i++) len.push(len[i - 1] + hypot(...sub(P[i], P[i - 1])));
    const ring = (i) => { const T = unit(sub(P[closed ? (i + 1) % n : min(n - 1, i + 1)], P[closed ? (i + n - 1) % n : max(0, i - 1)])), A = unit(cross(N[i], T)), B = unit(cross(T, A)), w = wide(i / (n - 1)) / 2; return Array.from({ length: sides }, (_, j) => { const a = ((j + 0.5) / sides) * 2 * PI, c = cos(a), s = sin(a); return add(add(P[i], A, sign(c) * abs(c) ** (2 / square) * w), B, sign(s) * abs(s) ** (2 / square) * thick / 2); }); };
    const R = P.map((_, i) => ring(i)), m = closed ? n + 1 : n, center = R.map((r) => r.reduce((a, b) => add(a, b, 1 / sides), [0, 0, 0]));
    const p = { kind, pos: [], uv: [], idx: [] };
    for (let i = 0; i < m; i++) for (let j = 0; j <= sides; j++) { const q = R[i % n][j % sides]; p.pos.push(...q); p.uv.push((i === n ? len[n - 1] + 0.05 : len[i]) / TILE, (j / sides) * (wide(0) * 2 + thick * 2) / TILE); }
    const w = sides + 1; for (let i = 0; i < m - 1; i++) for (let j = 0; j < sides; j++) { const a = i * w + j; p.idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
    if (!closed && caps) for (const i of [0, n - 1]) { const base = p.pos.length / 3; p.pos.push(...center[i]); p.uv.push(0, 0); for (let j = 0; j < sides; j++) { p.pos.push(...R[i][j]); p.uv.push(0, 0); } for (let j = 0; j < sides; j++) i ? p.idx.push(base, base + 1 + j, base + 1 + ((j + 1) % sides)) : p.idx.push(base, base + 1 + ((j + 1) % sides), base + 1 + j); }
    // the first ring tells which way the sides look
    const a = R[0][0], b = R[1 % n][0], c = R[0][1], q = cross(sub(b, a), sub(c, a)), o = sub(a, center[0]);
    if (q[0] * o[0] + q[1] * o[1] + q[2] * o[2] < 0) for (let t = 0; t < p.idx.length; t += 3) [p.idx[t + 1], p.idx[t + 2]] = [p.idx[t + 2], p.idx[t + 1]];
    p.seam = w; this.parts.push(p); return p;
  }

  // A strap over the form, along places [u, signed k, extra height].
  strap(kind, path, width, thick = 0.03, { n = 26, off = 0, closed = false, square = 4 } = {}) {
    const q = curve(path.map(([u, k, h = 0]) => [u, k, h]), n, closed).map(([u, k, h]) => this.on(u, k, off + h + thick * 0.4));
    return this.band(kind, q.map((x) => x.p), q.map((x) => x.n), width, thick, { closed, square, sides: 12 });
  }

  // Places around the ankle at one height, starting at the back: [u, signed k].
  around(t) {
    const u = this.last.u(t), out = []; for (let i = 0; i < 24; i++) { const a = i / 24; out.push(a < 0.5 ? [u, 1 - 2 * a] : [u, -(2 * a - 1) - 1e-6]); } return out;
  }

  ring(kind, u, k, w, h, wire = 0.012, off = 0.04, round = 0.03, turn = 0) {
    const { p, n } = this.on(u, k, off), T = unit(sub(this.on(min(1, u + 0.01), k).p, this.on(max(0, u - 0.01), k).p)), A = unit(cross(n, T)), pts = [], c = cos(turn), s = sin(turn);
    for (let i = 0; i < 20; i++) { const a = (i / 20) * 2 * PI, e = round >= 1 ? 1 : 0.35, x = sign(cos(a)) * abs(cos(a)) ** e * w / 2, y = sign(sin(a)) * abs(sin(a)) ** e * h / 2; pts.push(add(add(p, T, x * c - y * s), A, x * s + y * c)); }
    return this.band(kind, pts, pts.map(() => n), wire * 2, wire * 2, { closed: true, sides: 7, square: 2 });
  }

  stud(kind, u, k, r, high = 0.02, off = 0) {
    const { p, n } = this.on(u, k, off), a = unit(cross(n, [0, 0, 1])), b = cross(n, a);
    this.sheet(kind, 4, 9, (i, j) => { const s = i / 3, w = r * cos(s * PI / 2), h = high * sin(s * PI / 2), t = (j / 9) * 2 * PI; return [...add(add(add(p, n, h), a, cos(t) * w), b, sin(t) * w), 0, 0]; }, { wrap: true, out: (q) => sub(q, add(p, n, -0.05)) });
  }

  // Laces from side to side through `count` pairs of holes, with a bow. style: 'cross' or 'bars'.
  laces({ from, to, count = 6, gap = 0.05, width = 0.05, thick = 0.018, style = 'cross', bow = 0.42, holes = 'metal', off = 0.02 }) {
    const { last } = this, us = Array.from({ length: count }, (_, i) => lerp(from, to, i / (count - 1))), k = (u, s) => s * (this.slitWidth + gap) / last.side(u, s), flat = width > thick * 1.5 ? 3 : 2;
    const run = (a, b, lift) => { const pts = Array.from({ length: 11 }, (_, i) => { const t = i / 10, u = lerp(a[0], b[0], t), kk = lerp(a[1], b[1], t), q = this.on(u, kk, off + lift * sin(PI * t) + (t === 0 || t === 1 ? -0.03 : 0.008)); return q; }); this.band('lace', pts.map((q) => q.p), pts.map((q) => q.n), width, thick, { sides: 8, square: flat, caps: false }); };
    us.forEach((u, i) => {
      for (const s of [1, -1]) if (holes) this.ring(holes, u, k(u, s), 0.05, 0.05, 0.008, 0.004, 1);
      if (style === 'bars' || i === 0) run([u, k(u, 1)], [u, k(u, -1)], 0.012);
      if (style === 'cross' && i < count - 1) { run([u, k(u, 1)], [us[i + 1], k(us[i + 1], -1)], 0.014); run([u, k(u, -1)], [us[i + 1], k(us[i + 1], 1)], 0.03); }
    });
    if (!bow) return;
    const u = us.at(-1), c = this.on(u, 0, off + 0.03), up = unit(sub(this.on(min(1, u + 0.02), 0).p, this.on(u - 0.02, 0).p)), X = [1, 0, 0], at = (x, y, z) => add(add(add(c.p, X, x * bow), up, y * bow), c.n, z * bow);
    run([u, k(u, 1)], [u, k(u, -1)], 0.02);
    for (const s of [1, -1]) {
      const loop = curve([at(0, 0, 0.02), at(0.24 * s, 0.05, 0.13), at(0.5 * s, -0.1, 0.02), at(0.62 * s, -0.3, -0.16), at(0.5 * s, -0.36, -0.1), at(0.27 * s, -0.17, 0.02), at(0, 0, 0.0)], 22), end = curve([at(0, 0, 0.03), at(0.12 * s, -0.16, 0.12), at(0.24 * s, -0.42, 0.06), at(0.3 * s, -0.66, -0.02)], 12);
      for (const l of [loop, end]) this.band('lace', l, l.map((p) => unit(add(c.n, [s * 0.3, 0.3, 0]))), width, thick, { sides: 8, square: flat });
    }
    const knot = [at(-0.09, 0.02, 0.05), at(0, 0.03, 0.09), at(0.09, 0.02, 0.05)]; this.band('lace', curve(knot, 6), Array.from({ length: 6 }, () => c.n), width * 1.5, thick * 2.6, { sides: 8, square: 2 });
  }

  // ---- after this the foot stands on its heel. Everything below follows the ground.
  stand() {
    const { heel, foot, spring } = this;
    this.lift3 = (p, i) => { p[i + 2] += smooth(-p[i + 2], 0.12, 0.5) * (0.13 * heel * (1 - smooth(p[i + 1], 0, 0.34)) + this.hug * smooth(p[i + 1], 0.32, 0.62) * (1 - smooth(p[i + 1], 1.1, 1.5))); tip(p, i, heel, foot); p[i + 1] += spring * smooth(p[i + 2], 1.3, 2.05) ** 1.5; };
    for (const { pos } of this.parts) for (let i = 0; i < pos.length; i += 3) this.lift3(pos, i);
    // the edge where upper and sole meet: around the outside to the heel and back along the inside
    const { last } = this; let end = 0; for (let i = 0; i <= 300; i++) if (last.at(i / 300, 1, 1)[1] < 0.034) end = i / 300;
    const D = 220, sum = [0], pick = (s) => { const q = []; let was = null; sum.length = 1; for (let i = 0; i <= D; i++) { const p = last.at((end * i) / D, 1, s); if (was) sum.push(sum[i - 1] + hypot(...sub(p, was))); was = p; } for (let j = 0; j <= 40; j++) { const want = (sum[D] * j) / 40; let i = 1; while (i < D && sum[i] < want) i++; const p = last.at((end * lerp(i - 1, i, (want - sum[i - 1]) / (sum[i] - sum[i - 1] || 1))) / D, 1, s); this.also?.(p, 0); this.lift3(p, 0); q.push(p); } return q; };
    this.outer = pick(1); this.inner = pick(-1);
    this.edge = [...this.outer, ...this.inner.slice(1, -1).reverse()]; this.ground = min(...this.edge.map((p) => p[1])) - 0.03 - this.lift;
    const n = this.edge.length; this.away = this.edge.map((_, i) => { const a = this.edge[(i + 2) % n], b = this.edge[(i + n - 2) % n], v = [a[2] - b[2], 0, -(a[0] - b[0])], l = hypot(...v) || 1; return [v[0] / l, 0, v[2] / l]; });
    const w = this.edge.reduce((s, p, i) => s + (p[0] - 2.24) * this.away[i][0], 0); if (w < 0) this.away = this.away.map((v) => v.map((x) => -x));
  }

  // Closes the space between both sides of the edge. y(point) gives its height.
  floor(kind, wide, y, up) {
    const n = this.edge.length, half = this.outer.length, at = (i) => add(this.edge[i], this.away[i], wide);
    this.sheet(kind, half, 7, (i, j) => { const a = at(i), b = at((n - i) % n), p = [0, 1, 2].map((c) => lerp(a[c], b[c], j / 6)); return [p[0], y(p), p[2], p[0] / TILE, p[2] / TILE]; }, { out: () => [0, up ? 1 : -1, 0] });
  }

  // A sole that stands on the ground all along: trainers, wedges, platforms, crepe.
  sole({ wide = 0.05, rise = 0.08, bulge = 0.02, taper = 0.02, toe = 0.05, kind = 'sole', shelf = 0.08, waist = 0, rows = 7, bed = false, under = 'outsole', band = 0 } = {}) {
    const { edge, away, ground } = this, n = edge.length, low = (z) => ground + toe * smooth(z, 1.45, 2.1) ** 1.6, len = [0]; for (let i = 1; i <= n; i++) len.push(len[i - 1] + hypot(...sub(edge[i % n], edge[i - 1])));
    const lip = (p) => p[1] + (typeof rise === 'function' ? rise(p[2]) : rise), pull = (z) => waist * smooth(z, 0.05, 0.4) * (1 - smooth(z, 0.6, 1.0));
    this.sheet(kind, rows + 3, n, (r, i, j) => {
      const p = edge[i], y1 = lip(p), y0 = low(p[2]), v = max(0, (r - 2) / rows);
      if (r === 0) return [...add([p[0], y1, p[2]], away[i], -shelf), len[j] / TILE, (y1 - y0 + shelf + wide) / TILE];
      if (r === 1) return [...add([p[0], y1, p[2]], away[i], wide - 0.016), len[j] / TILE, (y1 - y0) / TILE];
      const w = wide + bulge * sin(PI * min(1, v)) - taper * v - pull(p[2]) * sin(PI * min(1, v));
      return [...add([p[0], lerp(y1 - 0.016, y0, v), p[2]], away[i], w), len[j] / TILE, ((1 - v) * (y1 - y0)) / TILE];
    }, { wrap: true, out: (a) => [a[0] - 2.24, 0, a[2] - min(max(a[2], -0.1), 1.7)] });
    this.floor(under, wide - taper, (p) => low(p[2]), false);
    this.floor(bed ? 'bed' : 'lining', 0.0, (p) => p[1] - 0.012, true);
  }

  // A thin sole under the foot with a separate heel.
  plate({ wide = 0.03, thin = 0.05, front = null, rise = 0.012, kind = 'welt', heel = {}, bed = false, under = 'outsole' } = {}) {
    const { edge, away, lift } = this, n = edge.length, len = [0]; for (let i = 1; i <= n; i++) len.push(len[i - 1] + hypot(...sub(edge[i % n], edge[i - 1])));
    const ball = lift + 0.03, deep = (z) => lerp(thin, front ?? ball, smooth(z, 0.55, 1.0)), bottom = (p) => p[1] - deep(p[2]);
    this.sheet(kind, 5, n, (r, i, j) => { const p = edge[i], y = [p[1] + rise, p[1] + rise, p[1] + rise - 0.012, bottom(p) + 0.008, bottom(p)][r], w = [-0.07, wide - 0.012, wide, wide, wide - 0.012][r]; return [...add([p[0], y, p[2]], away[i], w), len[j] / TILE, r / 4]; }, { wrap: true, out: (a) => [a[0] - 2.24, 0, a[2] - min(max(a[2], -0.1), 1.7)] });
    this.floor(under, wide - 0.012, bottom, false);
    this.floor(bed ? 'bed' : 'lining', 0.0, (p) => p[1] - 0.012, true);
    if (heel) this.block(bottom, wide, heel);
  }

  // breast: where the heel starts in front; foot: [width, depth] left at the ground; curve: how fast it gets there
  block(bottom, wide, { breast = 0.32, foot = [0.92, 0.92], bend = 1, at = null, kind = 'heel', hollow = 0.03, cap = 0.05 } = {}) {
    const { outer, inner, edge, away, ground } = this, n = edge.length, m = outer.length;
    const zs = outer.map((p) => p[2]), from = zs.findIndex((z, i) => i > 8 && z < breast), pick = []; for (let i = from; i <= m - 1; i++) pick.push(i); for (let i = m; i < n; i++) if (edge[i][2] < breast) pick.push(i);
    const side = pick.map((i) => { const q = add(edge[i], away[i], wide - 0.012); return [q[0], bottom(edge[i]) + 0.006, q[2]]; }), a = side.at(-1), b = side[0], face = Array.from({ length: 6 }, (_, i) => { const t = (i + 1) / 7, q = [0, 1, 2].map((c) => lerp(a[c], b[c], t)); q[2] -= hollow * sin(PI * t); return q; });
    const loop = [...side, ...face], L = loop.length, mid = loop.reduce((s, p) => add(s, p, 1 / L), [0, 0, 0]), back = min(...loop.map((p) => p[2])), end = [mid[0], 0, at ?? back + (mid[2] - back) * lerp(foot[1], 1, 0.35)];
    const shape = (r) => { const v = r / 12, s = v ** bend; return loop.map((p) => { const x = lerp(1, foot[0], s), z = lerp(1, foot[1], s); return [lerp(mid[0], end[0], s) + (p[0] - mid[0]) * x, lerp(p[1], ground, v), lerp(mid[2], end[2], s) + (p[2] - mid[2]) * z]; }); }, R = Array.from({ length: 13 }, (_, r) => shape(r));
    const high = mid[1] - ground, split = 12 - max(1, Math.round((cap / high) * 12)), O = (p) => [p[0] - lerp(mid[0], end[0], 0.5), 0, p[2] - lerp(mid[2], end[2], 0.5)];
    this.sheet(kind, split + 1, L, (r, i, j) => [...R[r][i], j / 8, (R[r][i][1] - ground) / TILE], { wrap: true, out: O });
    this.sheet('outsole', 13 - split, L, (r, i, j) => [...R[split + r][i], j / 8, r * 0.1], { wrap: true, out: O });
    this.sheet('outsole', 2, L, (r, i) => [...(r ? [end[0], ground, end[2]] : R[12][i]), 0, 0], { wrap: true, out: () => [0, -1, 0] });
  }

  get slitWidth() { return this.slit?.width ?? 0.05; }
}
