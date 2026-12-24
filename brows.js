// Eyebrows of the person in the photo. A small or soft photo leaves them as a smear in the skin picture: this finds
// their line, width and color there, thins the smear out and draws single hairs along it.
const MID = 0.5168; // the middle of the face in the skin map, from the top. The face lies on its side: x runs down it.
const D0 = 0.010, D1 = 0.070, COLS = 61, X0 = 0.784, X1 = 0.850, ROWS = 133, FROM = 0.804, TO = 0.8305;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mid = (list, q = 0.5) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * q)];
const xAt = (i) => X0 + (X1 - X0) * i / (ROWS - 1), dAt = (j) => D0 + (D1 - D0) * j / (COLS - 1);
const runny = (a, r) => a.map((_, i) => { let s = 0, n = 0; for (let k = -r; k <= r; k++) if (a[i + k] !== undefined) { const w = r + 1 - Math.abs(k); s += a[i + k] * w; n += w; } return s / n; });

function read(px, W, box, S, side) {
  const lum = Array.from({ length: COLS }, () => new Float32Array(ROWS)), r = Math.max(1, Math.round(S / 2800));
  for (let j = 0; j < COLS; j++) for (let i = 0; i < ROWS; i++) {
    const x = Math.round(xAt(i) * S - box[0]), y = Math.round((MID + side * dAt(j)) * S - box[1]); let s = 0, n = 0;
    for (let b = -2; b <= 2; b++) for (let a = -r; a <= r; a++) { const o = ((y + b * r) * W + x + a) * 4; s += 0.3 * px[o] + 0.59 * px[o + 1] + 0.11 * px[o + 2]; n++; }
    lum[j][i] = Math.log(Math.max(6, s / n));
  }
  const step = (X1 - X0) / (ROWS - 1), up = Math.round(0.0115 / step), dn = Math.round(0.0085 / step), skin = mid(lum.flatMap((c) => [...c.slice(0, 30)]));
  // how much darker a place is than the skin above it and below it: shadows and folds are dark on one side only
  const dark = lum.map((c) => c.map((v, i) => { const a = c[Math.max(0, i - up)], b = Math.max(c[Math.min(ROWS - 1, i + dn)], skin - 0.45); return Math.max(0, Math.min(a, b) - v); }));
  const lo = Math.round((FROM - X0) / step), hi = Math.round((TO - X0) / step);
  // the best line from the nose to the temple
  const best = [], back = [];
  for (let j = 0; j < COLS; j++) {
    best.push(new Float32Array(ROWS).fill(-1e9)); back.push(new Int16Array(ROWS));
    for (let i = lo; i <= hi; i++) {
      let b = j ? -1e9 : 0;
      if (j) for (let k = -3; k <= 3; k++) { const v = (best[j - 1][i + k] ?? -1e9) - k * k * 0.012; if (v > b) { b = v; back[j][i] = i + k; } }
      best[j][i] = b + Math.min(dark[j][i], 0.6) * smooth(0.0315, 0.0255, xAt(i) - 0.8 - 0.0025 * smooth(0.03, 0.016, dAt(j))); // lower down are the lids
    }
  }
  let i = lo; for (let k = lo; k <= hi; k++) if (best[COLS - 1][k] > best[COLS - 1][i]) i = k;
  const line = []; for (let j = COLS - 1; j >= 0; j--) { line[j] = i; i = back[j][i]; }
  const force = runny(line.map((k, j) => dark[j][k]), 2), peak = mid(force, 0.8);
  if (peak < 0.13) return null;
  let a = force.findIndex((f, j) => f > Math.min(0.16, peak * 0.36)), b = COLS - 1; while (b > a && force[b] < Math.min(0.12, peak * 0.3)) b--;
  if (dAt(a) > 0.03 || dAt(b) - dAt(a) < 0.02) return null;
  const wide = line.map((k, j) => { let u = k, v = k; const t = dark[j][k] * 0.42; while (u > lo - 6 && dark[j][u - 1] > t) u--; while (v < hi + 4 && dark[j][v + 1] > t) v++; return [(u + v) / 2, (v - u) / 2 + 0.5]; });
  return { x: runny(wide.map((w) => X0 + w[0] * step), 5), half: runny(wide.map((w) => clamp(w[1] * step, 0.0014, 0.0062)), 5), force: force.slice(), peak, from: dAt(a), to: Math.min(dAt(b), 0.064) };
}

// Draws the eyebrows into the finished skin picture. Gives true when it found them there.
export function ownBrows(canvas, soft) {
  if (soft < 0.5) return false; // a sharp photo shows every hair already
  const S = canvas.width, g = canvas.getContext('2d', { willReadFrequently: true }), box = [Math.floor(0.775 * S), Math.floor((MID - 0.078) * S)], W = Math.ceil(0.085 * S), H = Math.ceil(0.156 * S);
  const img = g.getImageData(box[0], box[1], W, H), px = img.data, found = [-1, 1].map((s) => read(px, W, box, S, s));
  if (!found[0] && !found[1]) return false;
  const two = found.map((f, k) => f ?? found[1 - k]), much = smooth(0.5, 0.8, soft);
  // the two sides of a face are alike, but not the same
  const mix = two.map((f, k) => { const o = two[1 - k], m = (a, b) => a * 0.7 + b * 0.3; return { x: f.x.map((v, j) => m(v, o.x[j])), half: f.half.map((v, j) => m(v, o.half[j])), from: m(f.from, o.from), to: m(f.to, o.to), peak: m(f.peak, o.peak) }; });
  const at = (list, d) => { const u = clamp((d - D0) / (D1 - D0) * (COLS - 1), 0, COLS - 1.001), j = u | 0; return list[j] + (list[j + 1] - list[j]) * (u - j); };
  const shape = (f, t) => smooth(-0.02, 0.12, t) * smooth(1.04, 0.72, t) * 0.55 + 0.45; // narrower at both ends
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // the color of the hairs, from the darkest places
  const pick = []; for (const [k, f] of mix.entries()) for (let n = 0; n < 700; n++) {
    const t = 0.15 + rnd() * 0.6, d = f.from + (f.to - f.from) * t, x = Math.round((at(f.x, d) + (rnd() - 0.5) * at(f.half, d)) * S - box[0]), y = Math.round((MID + (k ? 1 : -1) * d) * S - box[1]), o = (y * W + x) * 4;
    pick.push([px[o], px[o + 1], px[o + 2], 0.3 * px[o] + 0.59 * px[o + 1] + 0.11 * px[o + 2]]);
  }
  pick.sort((a, b) => a[3] - b[3]); const deep = pick[Math.floor(pick.length * 0.12)], ink = [0, 1, 2].map((c) => Math.round(deep[c] * (0.86 - 0.2 * smooth(0.55, 0.95, soft))));
  // thin the smear out to a soft shade
  for (const [k, f] of mix.entries()) for (let y = 0; y < H; y++) {
    const d = ((y + box[1]) / S - MID) * (k ? 1 : -1); if (d < f.from - 0.006 || d > f.to + 0.008) continue;
    const cx = at(f.x, d), hw = at(f.half, d) + 0.0022, ends = smooth(f.from - 0.006, f.from + 0.004, d) * smooth(f.to + 0.008, f.to - 0.002, d);
    const L = Math.round((cx - hw - 0.0035) * S - box[0]), R = Math.round((cx + hw + 0.002) * S - box[0]); if (L < 1 || R >= W - 1) continue;
    const A = [0, 1, 2].map((c) => px[(y * W + L) * 4 + c]), B = [0, 1, 2].map((c) => Math.max(px[(y * W + R) * 4 + c], px[(y * W + L) * 4 + c] * 0.82));
    for (let x = L; x <= R; x++) {
      const e = Math.abs((x + box[0]) / S - cx) / hw, u = (x - L) / (R - L), w = smooth(1.25, 0.7, e) * ends * much * 0.5, o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) px[o + c] += (Math.max(px[o + c], A[c] + (B[c] - A[c]) * u) - px[o + c]) * w;
    }
  }
  g.putImageData(img, box[0], box[1]);
  g.save(); g.lineCap = 'round'; const unit = S / 4096;
  for (const [k, f] of mix.entries()) {
    const side = k ? 1 : -1, span = f.to - f.from, thick = mid(f.half), count = Math.round(clamp(thick / 0.0035, 0.5, 1.5) * clamp(f.peak / 0.45, 0.6, 1.1) * 560 * span / 0.042);
    for (let n = 0; n < count; n++) {
      const t = (n + rnd()) / count, d = f.from + span * t, u = clamp((rnd() + rnd() + rnd()) / 1.5 - 1, -1, 1) * 1.05, hw = at(f.half, d) * shape(f, t), cx = at(f.x, d);
      const slope = (at(f.x, d + 0.004) - at(f.x, d - 0.004)) / 0.008; // how the line falls toward the temple
      const lean = (t < 0.3 ? 78 - 130 * t : 39 - 46 * (t - 0.3)) + u * 16 + (rnd() - 0.5) * 20, a = lean * Math.PI / 180, q = Math.hypot(1, slope);
      // along the line, and up from it. Low hairs (u above 0) stand up more, high ones lie down.
      const dir = (r) => [(slope * Math.cos(r) - Math.sin(r)) / q, (Math.cos(r) + slope * Math.sin(r)) / q];
      const len = (0.0046 + 0.0034 * Math.sin(Math.PI * clamp(t * 0.9 + 0.12))) * (0.7 + rnd() * 0.5) * clamp(thick / 0.0035, 0.75, 1.15);
      const [ax, ad] = dir(a), [bx, bd] = dir(a - 0.3), x0 = cx + u * hw - ax * len * 0.35, d0 = d - ad * len * 0.35;
      const p = [[x0, d0], [x0 + ax * len * 0.5, d0 + ad * len * 0.5], [x0 + ax * len * 0.5 + bx * len * 0.5, d0 + ad * len * 0.5 + bd * len * 0.5]].map(([x, dd]) => [x * S, (MID + side * dd) * S]);
      const alpha = (0.3 + 0.38 * rnd()) * smooth(-0.03, 0.14, t) * smooth(1.05, 0.8, t) * (0.55 + 0.45 * much), tint = 0.8 + rnd() * 0.5;
      g.strokeStyle = `rgba(${ink.map((c) => Math.round(clamp(c * tint, 0, 255))).join(',')},${alpha.toFixed(3)})`;
      g.lineWidth = (1.0 + 0.45 * rnd()) * unit; g.beginPath(); g.moveTo(...p[0]); g.lineTo(...p[1]); g.stroke();
      g.lineWidth *= 0.62; g.beginPath(); g.moveTo(...p[1]); g.lineTo(...p[2]); g.stroke();
    }
  }
  g.restore();
  return true;
}
