// Finds the hairstyles that look most like the hair in the photos: the outline of the hair is compared with
// outlines of every style, drawn beforehand from the front and from both sides (tools/hair_match.mjs).
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// The cells lie in face units. Across: half widths of the face from its middle. Up: face heights from the chin.
export const GRID = { w: 40, h: 56, x0: -2.4, x1: 2.4, y0: -1.0, y1: 1.8 };
const { w: GW, h: GH } = GRID, N = GW * GH;

// How much of each cell is hair, from a picture of hair (0..1). points are landmarks in a picture of size W x H.
export function gridOf(mask, w, h, points, W, H) {
  const top = points[10], chin = points[152], F = Math.hypot(chin[0] - top[0], chin[1] - top[1]), up = [(top[0] - chin[0]) / F, (top[1] - chin[1]) / F], right = [-up[1], up[0]];
  const half = Math.hypot(points[234][0] - points[454][0], points[234][1] - points[454][1]) / 2, cells = new Float32Array(N), seen = new Float32Array(N), S = 3;
  const mid = [(points[234][0] + points[454][0]) / 2 - chin[0], (points[234][1] + points[454][1]) / 2 - chin[1]], shift = mid[0] * right[0] + mid[1] * right[1];
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    let sum = 0, n = 0;
    for (let q = 0; q < S; q++) for (let r = 0; r < S; r++) {
      const a = (GRID.x0 + (GRID.x1 - GRID.x0) * (i + (r + 0.5) / S) / GW) * half + shift, b = (GRID.y0 + (GRID.y1 - GRID.y0) * (j + (q + 0.5) / S) / GH) * F;
      const x = Math.floor((chin[0] + right[0] * a + up[0] * b) / W * w), y = Math.floor((chin[1] + right[1] * a + up[1] * b) / H * h);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      n++; sum += mask[y * w + x];
    }
    const k = j * GW + i; seen[k] = n / (S * S); cells[k] = n ? sum / n : 0;
  }
  return { cells, seen, half, F };
}

// Cells in 16 steps, as runs: four bits for the value and four for how often it comes.
export function pack(cells) {
  let s = '';
  for (let i = 0; i < N;) { const v = Math.round(clamp(cells[i]) * 15); let n = 1; while (n < 16 && i + n < N && Math.round(clamp(cells[i + n]) * 15) === v) n++; s += String.fromCharCode(v << 4 | n - 1); i += n; }
  return btoa(s);
}
export function unpack(text) {
  const s = atob(text), out = new Float32Array(N); let k = 0;
  for (let i = 0; i < s.length; i++) { const v = s.charCodeAt(i); for (let n = v & 15; n >= 0; n--) out[k++] = (v >> 4) / 15; }
  return out;
}

let table = null;
export function loadHairTable() {
  table ??= fetch(new URL('assets/hair_match.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error('The hair outlines could not be loaded.'); return r.json(); })
    .then(({ styles }) => styles.map((s) => ({ ...s, grids: s.g.map(unpack) })));
  table.catch(() => { table = null; });
  return table;
}

// Which way the hairs run, and how much that changes from place to place: 0 straight, 1 tight curls. sure tells how clear the picture was.
export function wavesOf(v) {
  const p = v.points, F = Math.hypot(p[152][0] - p[10][0], p[152][1] - p[10][1]), k = Math.min(1, 200 / F), W = Math.round(v.image.width * k), H = Math.round(v.image.height * k);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(v.image, 0, 0, W, H);
  const D = g.getImageData(0, 0, W, H).data, { w, h, cls } = v.mask, n = W * H, L = new Float32Array(n), on = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = Math.log(4 + 0.3 * D[i * 4] + 0.59 * D[i * 4 + 1] + 0.11 * D[i * 4 + 2]); on[i] = cls[1][Math.min(h - 1, (i / W | 0) / H * h | 0) * w + Math.min(w - 1, i % W / W * w | 0)] > 0.8 ? 1 : 0; }
  const blur = (a, r) => { for (const [m, q, s, t] of [[W, H, 1, W], [H, W, W, 1]]) { const o = new Float32Array(n); for (let j = 0; j < q; j++) { let sum = 0; const at = (i) => a[j * t + Math.min(m - 1, Math.max(0, i)) * s]; for (let i = -r; i <= r; i++) sum += at(i); for (let i = 0; i < m; i++) { o[j * t + i * s] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); } } a = o; } return a; };
  const fine = blur(L, 1), xx = new Float32Array(n), xy = new Float32Array(n), yy = new Float32Array(n), deep = blur(blur(on, 3), 3);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (deep[i] < 0.97) continue; const a = fine[i + 1] - fine[i - 1], b = fine[i + W] - fine[i - W]; xx[i] = a * a; xy[i] = a * b; yy[i] = b * b; }
  const [A, B, C] = [xx, xy, yy].map((a) => blur(blur(a, 3), 3)), cos = new Float32Array(n), sin = new Float32Array(n), S = new Float32Array(n); let sure = 0, area = 0;
  for (let i = 0; i < n; i++) { if (deep[i] < 0.97) continue; const e = A[i] + C[i] + 2e-5, q = Math.hypot(A[i] - C[i], 2 * B[i]); cos[i] = (A[i] - C[i]) / e; sin[i] = 2 * B[i] / e; S[i] = q / e; sure += q / e; area++; }
  if (area < 400) return { waves: 0, sure: 0 };
  const far = blur(blur(cos, 9), 9), side = blur(blur(sin, 9), 9), all = blur(blur(S, 9), 9); let bend = 0, sum = 0;
  for (let i = 0; i < n; i++) if (S[i] > 0) { bend += (all[i] - Math.hypot(far[i], side[i])); sum += all[i]; }
  return { waves: bend / Math.max(sum, 1e-6), sure: sure / area };
}

// What hangs from a style's outline: compares two pictures of hair, counting most where one shows hair and the other the forehead or the wall.
function gap(P, seen, Q, stretch) {
  let miss = 0, both = 0;
  for (let j = 0; j < GH; j++) {
    const b = GRID.y0 + (GRID.y1 - GRID.y0) * (j + 0.5) / GH, from = b > 0.85 ? 0.85 + (b - 0.85) / stretch : b, y = (from - GRID.y0) / (GRID.y1 - GRID.y0) * GH - 0.5, j0 = Math.max(0, Math.min(GH - 1, Math.floor(y))), j1 = Math.min(GH - 1, j0 + 1), e = clamp(y - j0);
    const heavy = b > 0.6 ? 1.6 : b > 0 ? 1.1 : 0.7;
    for (let i = 0; i < GW; i++) {
      const k = j * GW + i; if (seen[k] < 0.5) continue;
      const q = Q[j0 * GW + i] * (1 - e) + Q[j1 * GW + i] * e, p = P[k]; if (p < 0.02 && q < 0.02) continue;
      const a = Math.abs(GRID.x0 + (GRID.x1 - GRID.x0) * (i + 0.5) / GW), w = heavy * (a < 0.8 && b > 0.55 && b < 1.02 ? 1.7 : 1);
      // hair that stands out where the photo shows none looks like a wig
      miss += w * Math.abs(p - q) * (q > p && a > 0.95 && b > 0.2 ? 1.7 : 1); both += w * Math.max(p, q);
    }
  }
  return miss / Math.max(both, 6);
}

const STRETCH = [0.86, 0.93, 1, 1.08, 1.17, 1.27];
const VIEW = { front: 0, left: 1, right: 2 };

// views come from the face scanner, the front one first. styles come from loadHairTable().
// back is the length of the hair in a photo of the back of the head, in widths of the head, if there is one.
export function matchHair(views, male, styles, back) {
  const front = views.find((v) => v.side === 'front') ?? views[0], used = [];
  for (const v of views) {
    const at = v === front ? 0 : VIEW[v.side]; if (at === undefined || (at && (Math.abs(v.yaw) < 20 || Math.abs(v.yaw) > 52))) continue;
    const { w, h, cls } = v.mask, hair = cls[1].map((x) => clamp((x - 0.3) / 0.4)), g = gridOf(hair, w, h, v.points, v.image.width, v.image.height);
    used.push({ at, ...g, k: at ? 0.5 : 1 });
  }
  const f = used[0], cell = (a, b) => f.cells[clamp(Math.floor((b - GRID.y0) / (GRID.y1 - GRID.y0) * GH), 0, GH - 1) * GW + clamp(Math.floor((a - GRID.x0) / (GRID.x1 - GRID.x0) * GW), 0, GW - 1)];
  const range = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1)), mean = (l) => l.reduce((s, x) => s + x, 0) / l.length;
  let crown = -0.1, low = 0.8; for (let b = 0.9; b < 1.8; b += 0.025) if (mean(range(-0.25, 0.25, 5).map((a) => cell(a, b))) > 0.45) crown = b - 1;
  const falls = [-1, 1].map((s) => { let l = 0.85; for (let b = 0.8; b > -1; b -= 0.05) if (mean(range(0.95, 1.45, 5).map((a) => cell(a * s, b))) > 0.35) l = b; return l; }); low = Math.min(...falls);
  const thick = mean([-1, 1].flatMap((s) => range(0.6, 0.85, 4).map((b) => { let a = 0.9; while (a < 2.3 && cell((a + 0.06) * s, b) > 0.5) a += 0.06; return Math.max(0, a - 1); })));
  const fringe = mean(range(0.8, 0.97, 5).flatMap((b) => range(-0.6, 0.6, 7).map((a) => cell(a, b))));
  // a cap or a headscarf shows as clothes above the forehead, so the hair under it cannot be read
  const { w, h, cls } = front.mask, p = front.points, F = f.F; let worn = 0, total = 0;
  for (const a of range(-0.5, 0.5, 7)) for (const b of [0.08, 0.16, 0.24]) { const x = (p[10][0] + a * f.half) / front.image.width * w | 0, y = (p[10][1] - b * F) / front.image.height * h | 0; if (x >= 0 && y >= 0 && x < w && y < h) { total++; if (cls[4][y * w + x] + cls[5][y * w + x] > 0.6) worn++; } }
  const hat = total > 6 && worn / total > 0.6;
  let amount = 0; for (let i = 0; i < N; i++) amount += f.cells[i];
  const texture = wavesOf(front), { waves, sure } = texture, long = clamp((0.65 - low) / 0.5), from = 0.2 - 0.135 * long, curl = clamp((waves - from) / (0.3 - 0.14 * long)), trust = clamp((sure - 0.25) / 0.25) * (0.5 + 0.5 * long); // long locks show their run far more clearly
  const behind = back ? 1 + Math.max(0.08, crown) - back * 2 * f.half * (1 + Math.min(thick, 0.4)) / f.F : null; // where it ends, in face heights from the chin
  // close to the head and without a run that the eye can follow: cut with clippers, not combed
  const clipped = !long && thick < 0.08 && crown < 0.37 ? clamp((waves - 0.24) / 0.1) * clamp((sure - 0.2) / 0.1) : 0;
  const list = styles.map((s) => {
    let sum = 0, all = 0, best = 1;
    for (const u of used) {
      const tries = u.at ? [best] : STRETCH, q = s.grids[u.at]; let low = 9;
      for (const t of tries) { const d = gap(u.cells, u.seen, q, t) + 0.12 * Math.abs(Math.log(t)) * 2; if (d < low) { low = d; if (!u.at) best = t; } }
      sum += low * u.k; all += u.k;
    }
    const suits = s.s === 'a' || s.s === (male ? 'm' : 'f');
    const rear = behind === null ? 0 : 0.16 * clamp(Math.abs(clamp(endOf(s), -0.9, 0.5) - clamp(behind, -0.9, 0.5)) - 0.12);
    const comb = clipped * clamp((s.l - 0.25) / 0.15) * 0.055;
    const flat = !long && crown < 0.35 && s.l > 0.75 ? 0.07 : 0, rare = SPECIAL.test(s.id) ? 0.3 : RARE.has(s.id) ? 0.05 : 0; // short hair is far more often cut short than combed flat
    const plain = /hair_(culturalibre|french_braid|blunt|curled|inverted)/.test(s.id) ? 0.03 : 0;
    return { id: s.id, d: sum / all + TEXTURE * trust * Math.abs(curl - s.c) + (suits ? 0 : 0.16) + plain + flat + rare + rear + comb, stretch: best };
  }).sort((a, b) => a.d - b.d);
  const out = { crown, low, thick, fringe, curl, waves, sure, hat, texture: trust, distance: list[0].d, list: list.slice(0, 8).map((x) => x.id), scores: list.slice(0, 8).map((x) => +x.d.toFixed(3)), volume: list[0].stretch, id: list[0].id };
  if (hat) { out.id = male ? 'hair_crew' : 'hair_pony_low'; out.list = [out.id, ...out.list.filter((x) => x !== out.id)].slice(0, 8); out.volume = 1; }
  else if (amount < 5 && crown < 0.05 && low > 0.4) { out.id = 'hair_induction'; out.list = ['hair_induction', 'hair_buzz_fade', 'hair_buzz', ...out.list.filter((x) => !/induction|buzz/.test(x))].slice(0, 8); out.volume = 1; }
  return out;
}

const RARE = new Set(['mohawk', 'hard_part', 'slick', 'slick_fade', 'pompadour', 'vol_pomp', 'flat_top', 'bun_m', 'top_knot', 'pony_m', 'faux_hawk', 'waves', 'bowl', 'long_under', 'space_puffs', 'space_buns', 'afro_puff', 'braids_two', 'choti_side', 'c_fade_bun', 'c_braid_under', 'c_fade_pony'].map((x) => `hair_${x}`));
// An outline alone cannot tell braids, locs or a bridal style, so these are never guessed.
const SPECIAL = /cornrows|box_braids|twists|locs|high_top|burst_fade|bridal/;
const TEXTURE = 0.12;

// Where a style ends behind the neck, seen from both sides.
function endOf(s) {
  return (s.end ??= (() => { for (let j = 0; j < GH; j++) { let n = 0; for (const g of [s.grids[1], s.grids[2]]) for (let i = 0; i < GW; i++) n += g[j * GW + i]; if (n > 5) return GRID.y0 + (GRID.y1 - GRID.y0) * j / GH; } return 0.5; })());
}
