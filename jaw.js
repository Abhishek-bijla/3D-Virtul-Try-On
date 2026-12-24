// The edge of the lower jaw, and what lies under it. The scanned heads that shape the face know little about the skin below
// the chin, so it hung there like a soft slope. Here it follows the jaw again: up behind the edge, then down the neck.
// All places are given on the base mesh, in decimetres.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const EDGE = [[0.2, 6.95], [0.3, 6.72], [0.38, 6.53], [0.48, 6.42], [0.62, 6.345], [0.85, 6.275], [1.1, 6.215], [1.28, 6.185], [1.42, 6.165]]; // depth and height of the edge, from the ear to the chin
const JOINTS = [13606, 14598];

const known = new WeakMap();
function plan(human) {
  const B = human.base; if (known.has(B)) return known.get(B);
  const slope = (i) => (EDGE[i + 1][1] - EDGE[i][1]) / (EDGE[i + 1][0] - EDGE[i][0]);
  // how far a place is above (or, below zero, under) the edge, measured square to it
  const over = (y, z) => { let best = Infinity, sign = 1; for (let i = 0; i < EDGE.length - 1; i++) { const [a, b] = [EDGE[i], EDGE[i + 1]], dz = b[0] - a[0], dy = b[1] - a[1], t = clamp(((z - a[0]) * dz + (y - a[1]) * dy) / (dz * dz + dy * dy)), d = Math.hypot(z - a[0] - t * dz, y - a[1] - t * dy); if (d < best) { best = d; sign = y > a[1] + slope(i) * (z - a[0]) ? 1 : -1; } } return sign * best; };
  const n = human.assets.body.info.bodyVertices, line = [], list = [];
  for (let v = 0; v < B.length / 3; v++) {
    const x = B[v * 3], y = B[v * 3 + 1], z = B[v * 3 + 2]; if (y < 5.4 || y > 7.1 || Math.abs(x) > 1 || z < -0.6 || (v >= JOINTS[0] && v < JOINTS[1])) continue;
    const s = over(y, z); if (v < n && s > -0.005 && s < 0.09 && z > 0.3) line.push(v);
    if (s < 0.2) list.push({ v, s, x, y, z });
  }
  const at = [], own = [], share = [], drop = [], ridge = [];
  for (const { v, s, x, y, z } of list) {
    const near = line.map((l) => [(B[l * 3] - x) ** 2 + (0.5 * (B[l * 3 + 1] - y)) ** 2 + (B[l * 3 + 2] - z) ** 2, l]).sort((a, b) => a[0] - b[0]).slice(0, 16), w = near.map(([d]) => Math.exp(-(d - near[0][0]) / 0.03)), sum = w.reduce((a, b) => a + b, 0);
    at.push(v); near.forEach(([, l], k) => { own.push(l); share.push(w[k] / sum); });
    const front = smooth(-0.05, 0.35, z) * smooth(5.55, 5.9, y); // the back of the neck stays as it is, and what a collar lies on
    drop.push(smooth(0.02, -0.07, s) * front);
    // a firm edge, and a hollow under it that ends on the neck
    const chin = smooth(0.12, 0.3, Math.abs(x)); ridge.push(front * (0.034 * Math.exp(-(((s - 0.05) / 0.065) ** 2)) * chin * (1 + 0.5 * Math.exp(-(((z - 0.5) / 0.14) ** 2))) - (0.085 + 0.045 * smooth(1.0, 0.7, z)) * Math.exp(-(((s + 0.13) / 0.1) ** 2)) * (0.3 + 0.7 * chin)));
  }
  const N = human.normalsOf(B, tris(human), new Float32Array(B.length)), made = { at: Uint32Array.from(at), own: Uint32Array.from(own), share: Float32Array.from(share), drop, ridge, fade: at.map((v) => smooth(5.45, 6.1, B[v * 3 + 1])), N };
  known.set(B, made); return made;
}
function tris(human) { const Q = human.assets.body.get('quads'), t = []; for (let q = 0; q < Q.length; q += 4) t.push(Q[q] * 3, Q[q + 1] * 3, Q[q + 2] * 3, Q[q] * 3, Q[q + 2] * 3, Q[q + 3] * 3); return Uint32Array.from(t); }

// p: the points with the face on, body: the same without it. sharp: -1 soft, 0 as usual, 1 very firm.
export function firmJaw(human, p, body, sharp = 0) {
  const { at, own, share, drop, ridge, fade, N } = plan(human), { gender, weight } = human.shape, moved = new Float32Array(at.length * 3);
  const firm = (sharp < 0 ? 1 + sharp : 1 + 1.3 * sharp) * (0.55 + 0.45 * gender) * (1 - 0.7 * clamp(weight)), follow = sharp < 0 ? 1 + 0.8 * sharp : 1;
  for (let j = 0; j < at.length; j++) {
    const i = at[j] * 3, k = drop[j] * follow, r = ridge[j] * firm;
    for (let c = 0; c < 3; c++) {
      let edge = 0; if (k) for (let q = j * 16; q < j * 16 + 16; q++) { const l = own[q] * 3 + c; edge += share[q] * (p[l] - body[l]); }
      moved[j * 3 + c] = k * (body[i + c] + fade[j] * edge - p[i + c]) + (N[i + c] || 0) * r;
    }
  }
  for (let j = 0; j < at.length; j++) for (let c = 0; c < 3; c++) p[at[j] * 3 + c] += moved[j * 3 + c];
}
