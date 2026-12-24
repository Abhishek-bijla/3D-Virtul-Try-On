// The form a shoe is built on, as a shoemaker's last: measured from the foot of the body, with room added and a toe of the
// chosen shape. A place on it is given by u (0 at the tip of the toe, over the instep and round the heel, up to the leg) and
// k (0 at the middle on top, 1 at the sole or at the back seam), with side 1 for the outside and -1 for the inside of the foot.
import { footOf } from './stance.js';

const { min, max, PI, sin, cos, hypot, abs } = Math;
export const smooth = (x, a, b) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => min(b, max(a, x));
const PIVOT = [1.45, 0.75], ANGLES = 48, K = 25; // the crease in front of the ankle, above the skin
const SECTIONS = []; // 0 to 1: across the foot, 1 to 2: around the heel, from 2 on: across the leg
for (let i = 0; i <= 20; i++) SECTIONS.push(i / 20);
for (let i = 1; i <= 18; i++) SECTIONS.push(1 + i / 18);
for (let i = 1; i <= 20; i++) SECTIONS.push(2 + i * 0.15);
const ARCH = [[-0.18, 0.33], [0.25, 0.33], [0.6, 0.36], [1.0, 0.44]], HOLLOW = [[-0.18, -0.33], [0.25, -0.3], [0.6, -0.31], [1.0, -0.43]]; // half widths under the arch
const TIP = 1.86; // the sections of the bare foot start here

// Middle and front direction of a section, both as [height, depth].
function frame(t, tipZ, middle) {
  if (t <= 1) return [[middle ?? 0.36, tipZ + (PIVOT[1] - tipZ) * t], [1, 0]];
  if (t <= 2) { const b = (t - 1) * PI / 2, d = t < 1.5 ? lerp(1.09, 1.0, (t - 1) * 2) : lerp(1.0, 0.75, (t - 1.5) * 2); return [[PIVOT[0] - cos(b) * d, PIVOT[1] - sin(b) * d], [cos(b), sin(b)]]; }
  return [[PIVOT[0] + t - 2, 0], [0, 1]];
}

function hull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half([...pts].reverse())];
}

let known = null;
// Sections of the bare foot and leg, drawn tight like a string around them.
export function measureFoot(body, base) {
  if (known) return known;
  const foot = footOf(body, base, 'L'), Q = body.get('quads'), n = body.info.bodyVertices, at = (v) => [base[v * 3], base[v * 3 + 1] - foot.floor, base[v * 3 + 2]], edges = [];
  for (let q = 0; q < Q.length; q += 4) {
    let use = true;
    for (let k = 0; k < 4; k++) { const v = Q[q + k]; if (v >= n || base[v * 3] < 0.3 || base[v * 3 + 1] > foot.floor + 5.2) use = false; }
    if (use) for (let k = 0; k < 4; k++) if (Q[q + k] < Q[q + (k + 1) % 4]) edges.push([at(Q[q + k]), at(Q[q + (k + 1) % 4])]);
  }
  const rows = SECTIONS.map((t) => {
    const [o, N] = frame(t, TIP), D = [-N[1], N[0]], pts = []; // D is square to the section
    for (const [a, b] of edges) {
      const da = (a[1] - o[0]) * D[0] + (a[2] - o[1]) * D[1], db = (b[1] - o[0]) * D[0] + (b[2] - o[1]) * D[1];
      if (da * db > 0 || da === db) continue;
      const f = da / (da - db), y = lerp(a[1], b[1], f), z = lerp(a[2], b[2], f);
      if (t < 2 && (y > 2.2 || (y - PIVOT[0]) * N[0] + (z - PIVOT[1]) * N[1] > 0)) continue; // the leg above the foot
      pts.push([lerp(a[0], b[0], f), (y - o[0]) * N[0] + (z - o[1]) * N[1]]);
    }
    const h = hull(pts), xs = h.map((p) => p[0]), ns = h.map((p) => p[1]), cx = (min(...xs) + max(...xs)) / 2;
    const r = Array.from({ length: ANGLES }, (_, j) => {
      const a = (j / ANGLES) * 2 * PI - PI, dx = sin(a), dy = cos(a); let far = 0;
      for (let i = 0; i < h.length; i++) {
        const p = h[i], q = h[(i + 1) % h.length], ex = q[0] - p[0], ey = q[1] - p[1], det = dx * -ey + dy * ex;
        if (abs(det) < 1e-9) continue;
        const px = p[0] - cx, s = (px * -ey + p[1] * ex) / det, w = (dx * p[1] - dy * px) / det;
        if (w >= -1e-6 && w <= 1 + 1e-6 && s > far) far = s;
      }
      return far;
    });
    return { t, cx, r, out: max(...xs), in: min(...xs), top: max(...ns) + (t <= 1 ? o[0] : 0) };
  });
  for (let pass = 0; pass < 2; pass++) { // evens out toes, sinews and the ankle bones a little
    const was = rows.map((s) => ({ cx: s.cx, r: [...s.r] }));
    rows.forEach((s, i) => {
      const a = was[max(0, i - 1)], b = was[min(rows.length - 1, i + 1)], w = was[i];
      s.cx = (a.cx + 2 * w.cx + b.cx) / 4;
      for (let j = 0; j < ANGLES; j++) s.r[j] = (a.r[j] + b.r[j] + 2 * w.r[j]) / 8 + (w.r[(j + 1) % ANGLES] + w.r[(j + ANGLES - 1) % ANGLES] + 2 * w.r[j]) / 8;
    });
  }
  return (known = { ...foot, rows });
}

const row = (rows, t) => { const x = t <= 1 ? t * 20 : t <= 2 ? 20 + (t - 1) * 18 : 38 + (t - 2) / 0.15, i = clamp(Math.floor(x), 0, rows.length - 2); return [rows[i], rows[i + 1], clamp(x - i, 0, 1)]; };
const spline = (list, x) => { let i = 1; while (i < list.length - 1 && list[i][0] < x) i++; const [a, b] = [list[i - 1], list[i]], t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1), m = (j) => { const p = list[max(0, j - 1)], q = list[min(list.length - 1, j + 1)]; return (q[1] - p[1]) / (q[0] - p[0]) * (b[0] - a[0]); }, u = 1 - t; return u * u * (1 + 2 * t) * a[1] + t * t * (3 - 2 * t) * b[1] + t * u * u * m(i - 1) - t * t * u * m(i); };

// shape: toe { long, sharp, side, high, nose } | room: added all round | ankle, leg: extra room there | top: how high the form goes (t)
export class Last {
  constructor(foot, { long = 0.12, sharp = 2.6, point = 0.5, high = 0.36, nose = 6, toward = 0, room = 0.045, ankle = 0, leg = 0, top = 2, wide = 0, rows = 84 } = {}) {
    Object.assign(this, { foot, point, long, sharp, high, nose, toward, room, ankle, leg, top, wide });
    this.tipZ = 1.91 + long;
    const dense = 240, was = [], ts = [];
    for (let i = 0; i <= dense; i++) { const t = (i / dense) * top; ts.push(t); was.push(this.section(t)); }
    // rows follow each other at even steps, measured where the form moves most
    const sum = [0], d = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (let i = 1; i <= dense; i++) { let s = 0; for (const j of [0, 12, 24]) for (const e of [0, 1]) s = max(s, d(was[i][e][j], was[i - 1][e][j])); sum.push(sum[i - 1] + s); }
    this.T = []; this.S = []; this.long3 = sum[dense];
    for (let r = 0, i = 1; r <= rows; r++) {
      const want = (sum[dense] * r) / rows; while (i < dense && sum[i] < want) i++;
      const t = lerp(ts[i - 1], ts[i], (want - sum[i - 1]) / (sum[i] - sum[i - 1] || 1)); this.T.push(t); this.S.push(this.section(t));
    }
    this.n = rows;
    // lengths along the surface, for patterns drawn at their real size
    this.along = this.S.map(() => [new Float32Array(K), new Float32Array(K)]); this.girth = this.S.map((s) => [0, 1].map((e) => { let g = 0; for (let j = 1; j < K; j++) g += d(s[e][j], s[e][j - 1]); return g; }));
    for (let i = 1; i <= rows; i++) for (const e of [0, 1]) for (let j = 0; j < K; j++) this.along[i][e][j] = this.along[i - 1][e][j] + d(this.S[i][e][j], this.S[i - 1][e][j]);
  }

  // The outline of the sole under the middle and the heel of the foot, where the arch does not touch the ground.
  sole(z) {
    const { room } = this, h = (0.33 + room) * max(0, 1 - (max(0, -0.18 - z) / (0.31 + room)) ** 2.3) ** 0.5, mid = 2.255;
    return z < -0.18 ? [mid + h, mid - h] : [mid + room + spline(ARCH, z), mid - room + spline(HOLLOW, z)];
  }

  // The plan of the shoe at a depth z: its outer and inner edge, and its height.
  plan(z) {
    const { foot, room, tipZ, sharp, high, nose } = this, t = clamp((z - TIP) / (PIVOT[1] - TIP), 0, 1), [a, b, f] = row(foot.rows, t), g = (key) => lerp(a[key], b[key], f);
    const from = 1.18, u = clamp((z - from) / (tipZ - from), 0, 1), [p, q, h] = row(foot.rows, (from - TIP) / (PIVOT[1] - TIP)), edge = (key) => lerp(p[key], q[key], h), tipX = 2.0 + this.toward;
    const f1 = max(0, 1 - u ** sharp) ** this.point, out = z < from ? g('out') + room + this.wide : tipX + (edge('out') + room + this.wide - tipX) * f1, inn = z < from ? g('in') - room - this.wide * 0.5 : tipX + (edge('in') - room - this.wide * 0.5 - tipX) * max(0, 1 - u ** (sharp + 1.2)) ** this.point;
    const lid = lerp(g('top') + room, high, smooth(z, 0.95, tipZ - 0.25)), top = 0.1 + (lid - 0.1) * max(0, 1 - u ** nose) ** 0.5;
    return { out, inn, top };
  }

  // One section: for the outside and the inside, points from the middle on top to the sole or the back, at even steps.
  section(t) {
    const { foot, tipZ, room } = this, own = t <= 1 ? this.plan(tipZ + (PIVOT[1] - tipZ) * t) : null;
    const [o, N] = frame(t, tipZ, own ? lerp(own.top * 0.5, 0.36, smooth(t, 0.8, 1)) : null), z = o[1];
    const [a, b, f] = row(foot.rows, t <= 1 ? clamp((z - TIP) / (PIVOT[1] - TIP), 0, 1) : t), dome = t <= 1 ? smooth(z, 0.8, 1.05) : 0, cx = lerp(lerp(a.cx, b.cx, f), own ? (own.out + own.inn) / 2 : 0, dome);
    const more = room + 0.035 * smooth(t, 1.25, 1.6) + (t > 1 ? this.ankle * smooth(t, 1.2, 1.8) : 0) + (t > 2 ? this.leg * smooth(t, 2, 3) : 0);
    const inside = (x, y) => { const w = x > 0 ? own.out - cx : cx - own.inn, yb = 0.1; if (y < 0) return false; return y > yb ? (abs(x) / w) ** 2.5 + ((y - yb) / max(1e-4, own.top - yb)) ** 2.2 < 1 : abs(x) < w * (1 - 0.1 * ((yb - y) / yb) ** 2); };
    const reach = (psi) => {
      const j = ((psi + PI) / (2 * PI)) * ANGLES, i = Math.floor(j), w = j - i, R = (s) => lerp(s.r[i % ANGLES], s.r[(i + 1) % ANGLES], w);
      let r = lerp(R(a), R(b), f) + more;
      const dn = cos(psi), dx = sin(psi);
      if (t < 1.75 && dn < 0.6 && dome < 1) { // the edge of the sole stands out below the foot
        const flat = (m) => { const y = o[0] + m * dn * N[0], x = cx + m * dx; if (y < 0 || y > 0.13) return false; const [p, q] = this.sole(o[1] + m * dn * N[1]); return x < p && x > q; };
        const near = dn * N[0] < 0 ? (o[0] - 0.13) / -(dn * N[0]) : 9;
        if (near < 1.6 && near > 0) { let lo = -1, hi = (o[0]) / -(dn * N[0]); for (let s = 0; s <= 4 && lo < 0; s++) { const m = lerp(hi - 1e-4, near + 1e-4, s / 4); if (flat(m)) lo = m; } if (lo > 0) { if (!flat(hi - 1e-4)) for (let s = 0; s < 12; s++) { const m = (lo + hi) / 2; if (flat(m)) lo = m; else hi = m; } else lo = hi; r = max(r, lo); } }
      }
      if (dome > 0) { let lo = 0, hi = 1.2; for (let s = 0; s < 18; s++) { const m = (lo + hi) / 2; if (inside(sin(psi) * m, o[0] + cos(psi) * m)) lo = m; else hi = m; } r = lerp(r, lo, dome); }
      return r;
    };
    const point = (psi) => { const r = reach(psi), n = cos(psi) * r; return [cx + sin(psi) * r, o[0] + n * N[0], o[1] + n * N[1]]; };
    return [1, -1].map((e) => {
      // down to the edge of the sole, or to the middle of the back
      let end = PI; const low = 0.03, last = point(e * PI);
      if (last[1] < low) { let lo = 0.6, hi = PI; for (let s = 0; s < 20; s++) { const m = (lo + hi) / 2; if (point(e * m)[1] > low) lo = m; else hi = m; } end = lo; }
      const pts = Array.from({ length: 33 }, (_, j) => point((e * end * j) / 32)), sum = [0];
      for (let j = 1; j < pts.length; j++) sum.push(sum[j - 1] + hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1], pts[j][2] - pts[j - 1][2]));
      const out = []; for (let j = 0, i = 1; j < K; j++) { const want = (sum[32] * j) / (K - 1); while (i < 32 && sum[i] < want) i++; const w = (want - sum[i - 1]) / (sum[i] - sum[i - 1] || 1); out.push([0, 1, 2].map((c) => lerp(pts[i - 1][c], pts[i][c], w))); }
      return out;
    });
  }

  at(u, k, side) {
    const x = clamp(u, 0, 1) * this.n, i = min(this.n - 1, Math.floor(x)), f = x - i, e = side > 0 ? 0 : 1, y = clamp(k, 0, 1) * (K - 1), j = min(K - 2, Math.floor(y)), g = y - j;
    const A = this.S[i][e], B = this.S[i + 1][e];
    return [0, 1, 2].map((c) => (A[j][c] * (1 - g) + A[j + 1][c] * g) * (1 - f) + (B[j][c] * (1 - g) + B[j + 1][c] * g) * f);
  }

  // The direction away from the foot.
  normal(u, k, side) {
    const h = 0.006, s = side > 0 ? 1 : -1, w = (a) => (a < 0 ? this.at(u, -a, -s) : this.at(u, a, s));
    const a = this.at(min(1, u + h), k, s), b = this.at(max(0, u - h), k, s), c = k + 0.02 > 1 ? this.at(u, 1 - (k + 0.02 - 1), -s) : w(k + 0.02), d = w(k - 0.02);
    const x = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], y = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
    const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = -(hypot(...n) || 1) * s;
    return n.map((v) => v / l);
  }

  // Where a place given as t (see SECTIONS) lies along u, and how much one side measures there.
  u(t) { let i = 1; while (i < this.n && this.T[i] < t) i++; return clamp((i - 1 + (t - this.T[i - 1]) / (this.T[i] - this.T[i - 1] || 1)) / this.n, 0, 1); }
  z(z) { return this.u((z - this.tipZ) / (PIVOT[1] - this.tipZ)); }
  side(u, side) { const x = clamp(u, 0, 1) * this.n, i = min(this.n - 1, Math.floor(x)), e = side > 0 ? 0 : 1; return lerp(this.girth[i][e], this.girth[i + 1][e], x - i); }
}

export { spline };
