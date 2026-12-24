// Reads body proportions from one full-body front photo and finds the sliders that match them.
// Everything runs on this computer: the photo is never sent anywhere.
const DM = 0.1;
const VENDOR = new URL('vendor/mediapipe/', import.meta.url).href;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const hyp = Math.hypot;

// ---- what is measured -------------------------------------------------------------
// Trunk widths are taken at a share of the way from the shoulder joints (0) to the hip joints (1).
// Limb widths are taken square to the limb, at a share of its length. All are divided by the height.
const TRUNK = { chest: 0.3, ribs: 0.45, waist: 0.6, belly: 0.75, hip: 1.0, seat: 1.12 };
const LIMB = {
  thigh: ['hip', 'knee', 0.4], lowthigh: ['hip', 'knee', 0.7], calf: ['knee', 'ankle', 0.3], shin: ['knee', 'ankle', 0.65],
  upperarm: ['shoulder', 'elbow', 0.55], forearm: ['elbow', 'wrist', 0.25],
};
// How far each measurement can be trusted, as a share of the height (0.003 is about 5 mm).
const SPREAD = {
  shoulders: 0.006, chest: 0.007, ribs: 0.007, waist: 0.006, belly: 0.007, hip: 0.006, seat: 0.007,
  thigh: 0.005, lowthigh: 0.005, calf: 0.004, shin: 0.005, upperarm: 0.004, forearm: 0.004, neck: 0.005, leg: 0.009, torso: 0.009,
};
// Extra width that ordinary clothes add over the body on both sides together, in metres. Tight clothes add
// nothing and loose ones twice this, so a clothed measurement also counts for less.
const CLOTH = { chest: 0.008, ribs: 0.02, waist: 0.02, belly: 0.018, hip: 0.007, seat: 0.004, thigh: 0.005, lowthigh: 0.01, calf: 0.006, shin: 0.02, upperarm: 0.005, forearm: 0.004, neck: 0 };
// Men's shirts usually hang straight from the chest, which hides more of the waist.
const HANG = { ribs: 0.018, waist: 0.022, belly: 0.02, hip: 0.008 };
// Hair above the skull and soles under the feet, in metres.
const HAIR = 0.018, SOLE = 0.018;
// The photo reader puts joints in slightly different places from the 3D skeleton. These corrections (women, men;
// metres down the picture, and a factor for the shoulder width) were found with rendered people.
const JOINT = { shoulderY: [0.015, 0.023], hipY: [0.003, -0.042], shoulders: [1.0, 1.11] };

const SLIDERS = { // how strongly each slider is held at its middle
  height: 1.2, weight: 0.7, muscle: 2.2, shoulders: 0.8, waist: 1.1, belly: 1.8, hips: 1.0, thighs: 1.0, calves: 1.0, arms: 1.1, legs: 0.9, neck: 1.2,
};

// ---- the 3D body ------------------------------------------------------------------
const maps = new WeakMap();
function bodyMap(human) {
  let m = maps.get(human.assets);
  if (m) return m;
  const body = human.assets.body;
  const Q = body.get('quads'), I = body.get('skinIndex'), W = body.get('skinWeight');
  const count = body.info.bodyVertices;
  const names = human.bones.map((b) => b.name);
  const share = (v, test) => { let s = 0; for (let k = 0; k < 4; k++) if (test.test(names[I[v * 4 + k]])) s += W[v * 4 + k]; return s / 255; };
  const edges = new Map();
  for (let q = 0; q < Q.length; q += 4) for (let k = 0; k < 4; k++) {
    const a = Q[q + k], b = Q[q + ((k + 1) % 4)];
    if (a < count && b < count) edges.set(a < b ? a * 65536 + b : b * 65536 + a, 1);
  }
  const parts = {
    trunk: /^(root|spine|pelvis|clavicle|shoulder|upperleg|neck)/, neck: /^(neck|head|spine)/,
    leg: /^(pelvis|upperleg|lowerleg|foot)\S*\.L$/, arm: /^(upperarm|lowerarm|wrist)\S*\.L$/,
  };
  m = {};
  for (const [part, test] of Object.entries(parts)) {
    const inside = Uint8Array.from({ length: count }, (_, v) => (share(v, test) > 0.6 ? 1 : 0));
    m[part] = Int32Array.from([...edges.keys()].flatMap((e) => { const a = Math.floor(e / 65536), b = e % 65536; return inside[a] && inside[b] ? [a, b] : []; }));
  }
  m.count = count;
  maps.set(human.assets, m);
  return m;
}

function heightOf(points, count) {
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < count * 3; i += 3) { if (points[i] < low) low = points[i]; if (points[i] > high) high = points[i]; }
  return { low: low * DM, high: high * DM, height: (high - low) * DM };
}

// Finds the height slider that gives this many centimetres, keeping every other slider as it is.
export function heightToSlider(human, cm, shape = human.shape) {
  const count = human.assets.body.info.bodyVertices;
  const want = clamp(cm, 135, 215) / 100;
  const over = (height) => heightOf(human.whole({ ...shape, height }), count).height - want;
  // The height grows almost evenly along the slider, so a line through the two nearest tries finds it in a few steps.
  let lo = -1, hi = 1, a = over(lo), b = over(hi), at = 0;
  if (a >= 0) return -1; if (b <= 0) return 1;
  for (let i = 0; i < 12; i++) {
    at = lo - a * (hi - lo) / (b - a);
    const e = over(at); if (Math.abs(e) < 2e-5) break;
    if (e < 0) { lo = at; a = e; b *= 0.6; } else { hi = at; b = e; a *= 0.6; }
  }
  return Math.round(at * 1e4) / 1e4;
}

// The same measurements as in the photo, in metres, taken from the 3D body.
export function measureBody(human, shape = human.shape) {
  const map = bodyMap(human), body = human.assets.body;
  const P = human.whole(shape);
  const S = body.get('jointStart'), J = body.get('jointVerts');
  const joint = (name) => {
    const b = body.info.bones.findIndex((x) => x.name === name);
    let x = 0, y = 0;
    for (let k = S[b]; k < S[b + 1]; k++) { x += P[J[k] * 3]; y += P[J[k] * 3 + 1]; }
    const n = (S[b + 1] - S[b]) / DM;
    return [x / n, y / n];
  };
  const at = { shoulder: joint('upperarm01.L'), elbow: joint('lowerarm01.L'), wrist: joint('wrist.L'), hip: joint('upperleg01.L'), knee: joint('lowerleg01.L'), ankle: joint('foot.L') };
  const { low, high, height } = heightOf(P, map.count);
  // The width of one part where a line crosses it: o is a point on the line and n its normal.
  const slice = (edges, o, n) => {
    let min = Infinity, max = -Infinity;
    const c = o[0] * n[0] + o[1] * n[1];
    for (let e = 0; e < edges.length; e += 2) {
      const a = edges[e] * 3, b = edges[e + 1] * 3;
      const da = (P[a] * n[0] + P[a + 1] * n[1]) * DM - c, db = (P[b] * n[0] + P[b + 1] * n[1]) * DM - c;
      if (da > 0 === db > 0) continue;
      const t = da / (da - db);
      const x = (P[a] + (P[b] - P[a]) * t) * DM, y = (P[a + 1] + (P[b + 1] - P[a + 1]) * t) * DM;
      const s = (x - o[0]) * n[1] - (y - o[1]) * n[0];
      if (s < min) min = s;
      if (s > max) max = s;
    }
    return max - min;
  };
  const m = { height, shoulders: at.shoulder[0] * 2, leg: at.hip[1] - low, torso: at.shoulder[1] - at.hip[1] };
  for (const [k, t] of Object.entries(TRUNK)) m[k] = slice(map.trunk, [0, at.shoulder[1] + (at.hip[1] - at.shoulder[1]) * t], [0, 1]);
  for (const [k, [a, b, t]] of Object.entries(LIMB)) {
    const d = [at[b][0] - at[a][0], at[b][1] - at[a][1]], l = hyp(...d);
    m[k] = slice(/arm/.test(k) ? map.arm : map.leg, [at[a][0] + d[0] * t, at[a][1] + d[1] * t], [d[0] / l, d[1] / l]);
  }
  m.neck = Infinity;
  for (let i = 0; i <= 8; i++) m.neck = Math.min(m.neck, slice(map.neck, [0, at.shoulder[1] + (high - at.shoulder[1]) * (0.3 + 0.025 * i)], [0, 1]));
  return m;
}

// ---- finding the sliders ----------------------------------------------------------
// "target" holds measurements as shares of the height. Missing ones are skipped.
export function solveShape(human, target, { heightCm, trust = {}, covered = {} } = {}) {
  const names = Object.keys(SLIDERS);
  const keys = Object.keys(target).filter((k) => SPREAD[k] && Number.isFinite(target[k]));
  const base = { ...human.shape };
  for (const n of names) base[n] = 0;
  const x = new Float64Array(names.length);
  const residual = (v) => {
    const shape = { ...base };
    names.forEach((n, i) => { shape[n] = v[i]; });
    const m = measureBody(human, shape);
    const r = keys.map((k) => {
      const d = (m[k] / m.height - target[k]) / SPREAD[k];
      // Clothes can hang wider than the body but never narrower.
      return d * (trust[k] ?? 1) * (covered[k] && d < 0 ? 0.4 : 1);
    });
    names.forEach((n, i) => r.push(v[i] * SLIDERS[n] * (n === 'height' && heightCm ? 0.05 : 1)));
    if (heightCm) r.push((m.height - heightCm / 100) / 0.004);
    return r;
  };
  let r = residual(x), cost = r.reduce((s, v) => s + v * v, 0), damp = 0.05;
  for (let round = 0; round < 14; round++) {
    const J = names.map((_, i) => {
      const h = x[i] > 0.5 ? -0.06 : 0.06, y = x.slice();
      y[i] += h;
      return residual(y).map((v, k) => (v - r[k]) / h);
    });
    let better = false;
    for (let tries = 0; tries < 5 && !better; tries++) {
      const A = J.map((a, i) => J.map((b, j) => a.reduce((s, v, k) => s + v * b[k], 0) * (i === j ? 1 + damp : 1)));
      const step = solve(A, J.map((a) => -a.reduce((s, v, k) => s + v * r[k], 0)));
      const y = x.map((v, i) => clamp(v + step[i], -1, 1));
      const ry = residual(y), c = ry.reduce((s, v) => s + v * v, 0);
      if (c < cost) { better = cost - c > 1e-4 * cost; x.set(y); r = ry; cost = c; damp *= 0.4; if (!better) round = 99; break; }
      damp *= 5;
      if (tries === 4) round = 99;
    }
  }
  const shape = Object.fromEntries(names.map((n, i) => [n, Math.round(x[i] * 1000) / 1000]));
  if (heightCm) shape.height = heightToSlider(human, heightCm, { ...base, ...shape });
  return shape;
}
function solve(A, b) {
  const n = b.length;
  A = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    [A[c], A[p]] = [A[p], A[c]];
    for (let i = 0; i < n; i++) if (i !== c && A[c][c]) { const f = A[i][c] / A[c][c]; for (let k = c; k <= n; k++) A[i][k] -= f * A[c][k]; }
  }
  return A.map((row, i) => (row[i] ? row[n] / row[i] : 0));
}

// ---- the photo --------------------------------------------------------------------
const MARK = { nose: 0, ear: [7, 8], shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28], heel: [29, 30], toe: [31, 32] };

export async function createBodyScanner({ onProgress } = {}) {
  onProgress?.('Loading the body reader');
  const vision = await import(`${VENDOR}vision_bundle.mjs`);
  const files = { wasmLoaderPath: `${VENDOR}vision_wasm_internal.js`, wasmBinaryPath: `${VENDOR}vision_wasm_internal.wasm` };
  const pose = await vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${VENDOR}pose_landmarker_full.task`, delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 2, outputSegmentationMasks: true,
  });
  const segmenter = await vision.ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${VENDOR}selfie_multiclass_256x256.tflite`, delegate: 'CPU' }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true,
  });

  // Finds the person and says whether the photo can be used.
  function look(source) {
    const w = source.videoWidth || source.naturalWidth || source.width, h = source.videoHeight || source.naturalHeight || source.height;
    const k = Math.min(1, 1280 / Math.max(w, h));
    // the pose reader stops working on a width that is not a multiple of four
    const c = canvas(Math.max(4, Math.round(w * k / 4) * 4), Math.max(4, Math.round(h * k / 4) * 4));
    c.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, c.width, c.height);
    const no = (message) => ({ ok: false, message, warnings: [] });
    if (Math.max(w, h) < 400) return no('This photo is too small. Use a larger one.');
    const seen = pose.detect(c);
    const masks = seen.segmentationMasks ?? [];
    const personMask = masks[0] && { data: masks[0].getAsFloat32Array().slice(), width: masks[0].width, height: masks[0].height };
    const people = seen.landmarks.length;
    const lm = seen.landmarks[0], world = seen.worldLandmarks[0];
    seen.close?.();
    if (!people) return no('No person was found in this photo. Stand in front of a plain wall and try again.');
    if (people > 1) {
      const size = (l) => Math.abs(l[11].y - (l[27].y + l[28].y) / 2);
      if (size(seen.landmarks[1]) > 0.5 * size(lm)) return no('There is more than one person in this photo. Use one with only you in it.');
    }
    const p = lm.map((q) => ({ x: q.x * c.width, y: q.y * c.height, v: q.visibility }));
    const inside = (i, edge = 0.004) => lm[i].x > edge && lm[i].x < 1 - edge && lm[i].y > edge && lm[i].y < 1 - edge;
    const visible = (list) => list.every((i) => inside(i) && lm[i].visibility > 0.4);
    if (!visible([0, 11, 12])) return no('Your head and shoulders must be in the photo.');
    if (!visible([23, 24, 25, 26])) return no('Your legs are cut off. Step back so your whole body is in the photo.');
    if (![27, 28, 29, 30, 31, 32].every((i) => inside(i)) || !visible([27, 28])) return no('Your feet are cut off. Step back so your whole body is in the photo.');
    if (p[11].x < p[12].x) return no('Face the camera. This photo seems to show your back.');
    const turn = Math.abs(Math.atan2(world[11].z - world[12].z, world[11].x - world[12].x)) * 180 / Math.PI;
    const hipTurn = Math.abs(Math.atan2(world[23].z - world[24].z, world[23].x - world[24].x)) * 180 / Math.PI;
    const torso = mid(p[23], p[24]).y - mid(p[11], p[12]).y;
    const wide = (p[11].x - p[12].x) / torso;
    if (turn > 38 || wide < 0.38) return no('You are turned to the side. Face the camera straight on.');
    const legs = mid(p[27], p[28]).y - mid(p[23], p[24]).y;
    if (torso <= 0 || legs < torso * 1.05) return no('Stand up straight, with your legs and arms in view.');
    const warnings = [];
    if (turn > 20 || hipTurn > 25) warnings.push('You are turned a little, so the widths are less certain.');
    if (torso + legs < c.height * 0.4) warnings.push('You are small in the photo. Stand closer for a better match.');
    return { ok: true, message: 'Your whole body is in view.', warnings, canvas: c, p, personMask };
  }

  // One value per pixel: 0 for background, 1 for skin, 2 for clothes, 3 for hair.
  function cutOut({ canvas: c, p, personMask }) {
    const W = c.width, H = c.height;
    const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
    const head = Math.abs(mid(p[11], p[12]).y - p[0].y);
    const top = Math.min(...ys) - head * 1.3, bottom = Math.max(...ys) + head * 0.5;
    const x0 = Math.min(...xs) - head * 0.6, x1 = Math.max(...xs) + head * 0.6;
    const size = Math.max(x1 - x0, (bottom - top) * 0.62);
    const sum = new Float32Array(W * H * 2), kinds = new Float32Array(W * H * 3);
    for (const y0 of [top, bottom - size]) {
      const left = (x0 + x1 - size) / 2;
      const tile = canvas(512, 512), g = tile.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#c8c8c8';
      g.fillRect(0, 0, 512, 512);
      g.drawImage(c, left, y0, size, size, 0, 0, 512, 512);
      const out = segmenter.segment(tile);
      const maps = out.confidenceMasks.map((m) => ({ d: m.getAsFloat32Array().slice(), w: m.width, h: m.height }));
      out.close();
      for (let y = Math.max(0, Math.ceil(y0)); y < Math.min(H, y0 + size); y++) {
        const v = (y - y0) / size, weight = Math.min(v, 1 - v) + 0.02;
        for (let x = Math.max(0, Math.ceil(left)); x < Math.min(W, left + size); x++) {
          const u = (x - left) / size, i = y * W + x;
          sum[i * 2] += weight * (1 - sample(maps[0], u, v));
          sum[i * 2 + 1] += weight;
          const { w, h } = maps[0], j = Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w));
          kinds[i * 3] += weight * (maps[2].d[j] + maps[3].d[j]);
          kinds[i * 3 + 1] += weight * (maps[4].d[j] + maps[5].d[j]);
          kinds[i * 3 + 2] += weight * maps[1].d[j];
        }
      }
    }
    const kind = new Uint8Array(W * H);
    const pm = personMask && { d: personMask.data, w: personMask.width, h: personMask.height };
    for (let i = 0; i < kind.length; i++) {
      if (!sum[i * 2 + 1]) continue;
      let a = sum[i * 2] / sum[i * 2 + 1];
      // The pose reader's own cut-out is softer. It only settles places the first one is unsure of.
      if (pm && a > 0.2 && a < 0.8) a = 0.7 * a + 0.3 * sample(pm, ((i % W) + 0.5) / W, (Math.floor(i / W) + 0.5) / H);
      if (a < 0.5) continue;
      const [s, t, u] = [kinds[i * 3], kinds[i * 3 + 1], kinds[i * 3 + 2]];
      kind[i] = u > s && u > t ? 3 : s > t ? 1 : 2;
    }
    return { kind, width: W, height: H, rgba: c.getContext('2d').getImageData(0, 0, W, H).data };
  }

  return {
    // { ok, message, warnings }
    async check(source) { const { ok, message, warnings } = look(source); return { ok, message, warnings }; },
    // { ok, message, warnings, shape, measurements }. "shape" holds sliders for Object.assign(human.shape, shape).
    async scan(source, human, { heightCm } = {}) {
      onProgress?.('Finding your outline');
      const seen = look(source);
      if (!seen.ok) return { ok: false, message: seen.message, warnings: [], shape: null };
      const photo = measurePhoto(cutOut(seen), seen.p, heightCm, human.shape.gender);
      onProgress?.('Matching the 3D body');
      const shape = solveShape(human, photo.target, { heightCm, trust: photo.trust, covered: photo.covered });
      const warnings = [...seen.warnings, ...photo.warnings];
      const fitted = measureBody(human, { ...human.shape, ...shape });
      const loose = ['chest', 'ribs', 'waist', 'belly', 'hip'].filter((k) => photo.covered[k] && photo.target[k] - fitted[k] / fitted.height > 0.012);
      if (loose.length > 1) warnings.push('Your clothes look loose, so your waist is a guess. Fitted clothes give a better match.');
      if (!heightCm) warnings.push('Type your height to get the right size. A photo alone cannot show it.');
      return { ok: true, message: 'Your body shape is ready.', warnings, shape, measurements: photo.target, trust: photo.trust, joints: seen.p };
    },
    close() { pose.close(); segmenter.close(); },
  };
}

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function sample({ d, w, h }, u, v) {
  const x = clamp(u * w - 0.5, 0, w - 1.001), y = clamp(v * h - 0.5, 0, h - 1.001);
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, a = j * w + i;
  return (d[a] * (1 - fx) + d[a + 1] * fx) * (1 - fy) + (d[a + w] * (1 - fx) + d[a + w + 1] * fx) * fy;
}

// Measures the outline. "p" holds the 33 pose points in pixels.
export function measurePhoto({ kind, width, height, rgba }, p, heightCm, gender = 0.5, joint = JOINT) {
  const fix = (k) => joint[k][0] + (joint[k][1] - joint[k][0]) * gender;
  p = p.map((q) => ({ ...q }));
  const at = (x, y) => (x >= 0 && y >= 0 && x < width && y < height ? kind[Math.floor(y) * width + Math.floor(x)] : 0);
  const warnings = [], trust = {}, raw = {}, covered = {};
  const pair = (k) => MARK[k].map((i) => p[i]);
  const S = mid(...pair('shoulder')), H = mid(...pair('hip'));
  const cx = (y) => S.x + ((H.x - S.x) * (y - S.y)) / (H.y - S.y);

  // Top of the head and the soles, from the outline near the head and the feet.
  const reach = Math.abs(p[11].x - p[12].x);
  let top = p[0].y;
  const faceX = mid(p[7], p[8]).x;
  for (let y = Math.floor(p[0].y); y >= 0; y--) {
    let n = 0;
    for (let x = faceX - reach * 0.2; x < faceX + reach * 0.2; x++) if (at(x, y)) n++;
    if (n < reach * 0.06) break;
    top = y;
  }
  const hairy = at(faceX, top + 3) === 3;
  const soles = [[27, 29, 31], [28, 30, 32]].map((foot) => {
    const ankle = p[foot[0]];
    let low = ankle.y;
    for (let y = Math.floor(ankle.y); y < Math.min(height, ankle.y + reach * 0.6); y++) {
      let n = 0;
      for (let x = ankle.x - reach * 0.4; x < ankle.x + reach * 0.4; x++) if (at(x, y)) n++;
      if (n < 3) break;
      low = y + 1;
    }
    return low;
  });
  const sole = (soles[0] + soles[1]) / 2;
  const metres = heightCm ? heightCm / 100 : 1.68;
  const pixel = (metres + (hairy ? HAIR : 0) + SOLE) / (sole - top); // metres in one pixel
  const floor = sole - SOLE / pixel;
  for (const i of MARK.shoulder) p[i].y += fix('shoulderY') / pixel;
  for (const i of MARK.hip) p[i].y += fix('hipY') / pixel;
  const yS = mid(p[11], p[12]).y, yH = mid(p[23], p[24]).y;

  // Walks out from a point until the outline ends, across small holes.
  const edge = (x, y, dx, dy, limit) => {
    let last = 0, gap = 0;
    for (let s = 0; s < limit; s += 0.5) { if (at(x + dx * s, y + dy * s)) { last = s; gap = 0; } else if ((gap += 0.5) > 2.5) break; }
    return snap(x, y, dx, dy, last + 0.25);
  };
  // The cut-out is a little coarse, so the end moves to the sharpest change of colour close by.
  const colour = (x, y, k) => rgba[(clamp(Math.round(y), 0, height - 1) * width + clamp(Math.round(x), 0, width - 1)) * 4 + k];
  const snap = (x, y, dx, dy, s) => {
    if (!rgba || s < 3) return s;
    const reach2 = 0.016 / pixel;
    let best = 0, where = s;
    for (let t = s - reach2 * 0.6; t <= s + reach2; t += 0.5) {
      let d = 0;
      for (let k = 0; k < 3; k++) d += Math.abs(colour(x + dx * (t + 1), y + dy * (t + 1), k) - colour(x + dx * (t - 1), y + dy * (t - 1), k));
      if (d < 30) continue;
      d *= Math.exp(-(((t - s) / reach2) ** 2));
      if (d > best) { best = d; where = t; }
    }
    return where;
  };
  const cloth = (x, y, dx, dy, r) => at(x + dx * r * 0.8, y + dy * r * 0.8) === 2;
  const median = (list) => { const s = list.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
  const arm = [[11, 13, 15], [12, 14, 16]].map((ids) => ids.map((i) => p[i]));
  // Half-width of an arm, used where it touches the body.
  const armWide = arm.map(([a, b]) => {
    const l = hyp(b.x - a.x, b.y - a.y), n = [-(b.y - a.y) / l, (b.x - a.x) / l];
    return Math.min(...[1, -1].map((k) => median([0.55, 0.65, 0.75].map((t) => edge(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, n[0] * k, n[1] * k, reach)))));
  });

  let touching = 0;
  for (const [k, t] of Object.entries(TRUNK)) {
    const widths = [], cloths = [];
    let blocked = 0;
    for (const j of [-2, -1, 0, 1, 2]) {
      const y = yS + (yH - yS) * t + (j * reach) / 60, c = cx(y);
      let total = 0;
      [1, -1].forEach((side, s) => {
        let r = edge(c, y, side, 0, reach * 2.5);
        const points = arm[s]; // the person's left arm is on the right of the picture
        for (const [a, b] of [[points[0], points[1]], [points[1], points[2]]]) {
          if (y < Math.min(a.y, b.y) || y > Math.max(a.y, b.y)) continue;
          const f = (y - a.y) / (b.y - a.y), centre = (a.x + (b.x - a.x) * f - c) * side;
          const slope = hyp(b.x - a.x, b.y - a.y) / Math.abs(b.y - a.y);
          if (r > centre) { r = Math.min(r, Math.max(centre - armWide[s] * slope * 0.95, 0)); blocked++; }
        }
        total += r;
        cloths.push(cloth(c, y, side, 0, r));
      });
      widths.push(total);
    }
    raw[k] = median(widths);
    covered[k] = cloths.filter(Boolean).length > cloths.length / 2;
    trust[k] = blocked > 4 ? 0.3 : 1;
    if (blocked > 4 && t < 0.9 && t > 0.35) touching++;
  }
  if (touching > 1) warnings.push('Your arms touch your body. Hold them a little away from your sides for a better match.');

  for (const [k, [from, to, t]] of Object.entries(LIMB)) {
    const found = [];
    for (const s of [0, 1]) {
      const a = pair(from)[s], b = pair(to)[s];
      if (Math.min(a.v, b.v) < 0.5) continue;
      const l = hyp(b.x - a.x, b.y - a.y);
      if (/arm/.test(k) && l < reach * 0.5) continue; // the arm points at the camera
      const n = [-(b.y - a.y) / l, (b.x - a.x) / l];
      const list = [], cover = [];
      let half = 1;
      for (const j of [-0.03, 0, 0.03]) {
        const x = a.x + (b.x - a.x) * (t + j), y = a.y + (b.y - a.y) * (t + j);
        if (!at(x, y)) continue;
        const e = [edge(x, y, n[0], n[1], reach), edge(x, y, -n[0], -n[1], reach)];
        // Legs or an arm that touch something: trust only the free side.
        const small = Math.min(...e), big = Math.max(...e);
        if (big > small * (from === 'knee' ? 3 : 1.7) + 2) { list.push(small * 2); half = 0.5; } else list.push(e[0] + e[1]);
        cover.push(cloth(x, y, n[0], n[1], e[0]));
      }
      const w = median(list);
      if (Number.isFinite(w)) found.push({ w, half, c: cover.filter(Boolean).length * 2 > cover.length });
    }
    if (!found.length) continue;
    raw[k] = found.reduce((sum, f) => sum + f.w, 0) / found.length;
    covered[k] = found.some((f) => f.c);
    trust[k] = (found.length === 2 ? 1 : 0.7) * Math.min(...found.map((f) => f.half));
  }

  raw.neck = Infinity;
  for (let i = 0; i <= 8; i++) {
    const y = yS + (top + (hairy ? HAIR / pixel : 0) - yS) * (0.3 + 0.025 * i), x = cx(y) * 0.5 + faceX * 0.5;
    raw.neck = Math.min(raw.neck, edge(x, y, 1, 0, reach) + edge(x, y, -1, 0, reach));
    if (at(x + reach * 0.24, y) === 3 || at(x - reach * 0.24, y) === 3) trust.neck = 0; // long hair hides it
  }

  const target = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!Number.isFinite(v)) continue;
    let m = v * pixel;
    if (covered[k]) { m -= (CLOTH[k] ?? 0) + (HANG[k] ?? 0) * gender; trust[k] = (trust[k] ?? 1) * 0.75; }
    target[k] = m / metres;
  }
  const px = (v) => (v * pixel) / metres;
  target.shoulders = px(hyp(p[11].x - p[12].x, p[11].y - p[12].y)) * fix('shoulders');
  target.torso = px(yH - yS);
  target.leg = px(floor - yH);
  return { target, trust, covered, warnings, pixel };
}
