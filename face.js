// Turns one to three photos of a face into a head shape, colours and a skin layer.
// Everything runs in the browser. The photos are never stored or sent anywhere.
import { FaceLandmarker, ImageSegmenter } from './vendor/mediapipe/vision_bundle.mjs';

import { matchHair, loadHairTable } from './hairmatch.js';
import { loadRealHead } from './gnm.js';
import { createFaceReader } from './facereader.js';
import { loadJson } from './net.js';

const MP = new URL('vendor/mediapipe/', import.meta.url).href;
const LANDMARKS = 468;
const DEG = 180 / Math.PI;
const HEAD_WIDE = 3.6; // decimetres of the model shown in the square the face reader looks at
const FACE_GROUPS = new Set(['cheek', 'chin', 'eyes', 'forehead', 'mouth', 'nose', 'eyebrows', 'head']);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const LOWER_LIP = [95, 88, 178, 87, 14, 317, 402, 318, 324], UPPER_LIP = [191, 80, 81, 82, 13, 312, 311, 310, 415];
const SEAM = [78, 80, 82, 13, 312, 310, 308];
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), toDisplay = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const luminance = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const lerp = (a, b, t) => a + (b - a) * t;
const pause = () => new Promise((r) => setTimeout(r));

export async function createFaceScanner() {
  const files = { wasmLoaderPath: `${MP}vision_wasm_internal.js`, wasmBinaryPath: `${MP}vision_wasm_internal.wasm` };
  const [landmarker, segmenter, map, real] = await Promise.all([
    FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${MP}face_landmarker.task` },
      runningMode: 'IMAGE', numFaces: 2, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
    }),
    ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${MP}selfie_multiclass_256x256.tflite` },
      runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
    }),
    loadJson(new URL('assets/face_map.json', import.meta.url)),
    loadRealHead().catch((e) => (console.warn('Real head shapes', e), null)),
  ]);
  return Object.assign(new FaceScanner(landmarker, segmenter, map), { real });
}

const sizeOf = (s) => [s.videoWidth || s.naturalWidth || s.width, s.videoHeight || s.naturalHeight || s.height];

// A small face, as from a laptop camera, is enlarged, freed of colour specks and drawn a little sharper.
function clearer(image, face) {
  const want = 760, k = Math.min(3, want / face);
  if (k < 1.15) return image;
  const layer = (blur, from = image) => {
    const c = document.createElement('canvas'); c.width = Math.round(image.width * k); c.height = Math.round(image.height * k);
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    if (blur) g.filter = `blur(${blur}px)`;
    g.drawImage(from, 0, 0, c.width, c.height); g.filter = 'none';
    return [c, g, g.getImageData(0, 0, c.width, c.height)];
  };
  const [c, g, out] = layer(k * 0.45), a = out.data, wide = layer(k * 1.7)[2].data, tint = layer(want * 0.012)[2].data;
  const grey = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], much = Math.min(1, (k - 1.15) / 0.8);
  for (let i = 0; i < a.length; i += 4) {
    const l = grey(a, i), edge = l - grey(wide, i), up = Math.sign(edge) * Math.max(0, Math.abs(edge) - 2.5) * (edge > 0 ? 0.2 : 0.5) * much; // noise stays as it is, edges grow
    const t = grey(tint, i), near = Math.exp(-(((l - t) / 26) ** 2)) * 0.85 * much; // not across lips and brows
    for (let q = 0; q < 3; q++) a[i + q] = (a[i + q] - l) * (1 - near) + (tint[i + q] - t) * near + l + up;
  }
  g.putImageData(out, 0, 0);
  return c;
}

// Takes the thin lines and glints of glasses off the skin around the eyes, leaving eyes, brows and nostrils alone.
function wipeFrames({ image, points: p, pixels: s }) {
  const x0 = Math.max(0, Math.min(p[127][0], p[356][0]) | 0), x1 = Math.min(image.width, Math.max(p[127][0], p[356][0]) | 0);
  const y0 = Math.max(0, Math.min(p[105][1], p[334][1]) - s * 0.06 | 0), y1 = Math.min(image.height, p[2][1] | 0), w = x1 - x0, h = y1 - y0;
  if (w < 20 || h < 20) return;
  const shape = document.createElement('canvas'); shape.width = w; shape.height = h;
  const q = shape.getContext('2d', { willReadFrequently: true });
  const area = (list, grow, colour) => { q.beginPath(); list.forEach((i, n) => q[n ? 'lineTo' : 'moveTo'](p[i][0] - x0, p[i][1] - y0)); q.closePath(); q.fillStyle = q.strokeStyle = colour; q.lineJoin = 'round'; q.lineWidth = grow * 2; q.fill(); q.stroke(); };
  q.fillStyle = '#000'; q.fillRect(0, 0, w, h); q.filter = `blur(${s * 0.008}px)`;
  area([127, 70, 63, 105, 66, 107, 9, 336, 296, 334, 293, 300, 356, 323, 361, 425, 326, 2, 97, 205, 132, 93], 0, '#fff');
  for (const e of [[33, 160, 159, 158, 133, 153, 145, 144], [263, 387, 386, 385, 362, 380, 374, 373]]) area(e, s * 0.012, '#000');
  for (const e of [[70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]]) area(e, s * 0.008, '#000');
  for (const e of [[98, 64, 240, 97], [327, 294, 460, 326]]) area(e, s * 0.02, '#000');
  const on = q.getImageData(0, 0, w, h).data, g = image.getContext('2d', { willReadFrequently: true }), out = g.getImageData(x0, y0, w, h), d = out.data;
  // Closing fills dark lines and opening takes off bright ones; both keep anything wider than a frame.
  const r = Math.max(2, Math.round(s * 0.017)), line = (a, sign) => {
    const run = (src, n, m, dn, dm) => { const o = new Float32Array(src.length); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { let best = -1e9; for (let t = Math.max(0, i - r); t <= Math.min(n - 1, i + r); t++) best = Math.max(best, sign * src[j * dm + t * dn]); o[j * dm + i * dn] = sign * best; } return o; };
    return run(run(a, w, h, 1, w), h, w, w, 1);
  };
  const soft = (a) => { let o = a; for (let k = 0; k < 2; k++) for (const [n, m, dn, dm] of [[w, h, 1, w], [h, w, w, 1]]) { const b = new Float32Array(a.length), e = Math.max(1, r >> 1); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { let t = 0, c = 0; for (let z = Math.max(0, i - e); z <= Math.min(n - 1, i + e); z++) { t += o[j * dm + z * dn]; c++; } b[j * dm + i * dn] = t / c; } o = b; } return o; };
  for (let k = 0; k < 3; k++) {
    const a = Float32Array.from({ length: w * h }, (_, i) => d[i * 4 + k]);
    const full = line(line(a, 1), -1), flat = soft(line(line(full, -1), 1));
    for (let i = 0; i < a.length; i++) { const m = on[i * 4] / 255 * smooth(2, 9, Math.abs(flat[i] - a[i])); d[i * 4 + k] = a[i] * (1 - m) + flat[i] * m; }
  }
  g.putImageData(out, x0, y0);
}

function crop(source, x, y, w, h, limit) {
  const k = Math.min(1, limit / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

const LIPS = new Set([61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 185, 40, 39, 37, 0, 267, 269, 270, 409, 78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 191, 80, 81, 82, 13, 312, 311, 310, 415, 62, 76, 292, 306]);
const LIDS = new Set([33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246, 362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398]);

class FaceScanner {
  constructor(landmarker, segmenter, map) { Object.assign(this, { landmarker, segmenter, map }); }

  close() { this.landmarker.close(); this.segmenter.close(); this.reader?.close(); this.reader = null; }

  // Yaw is positive when the person's own left side faces the camera.
  detect(source, limit = 1280) {
    const [W, H] = sizeOf(source);
    if (!W || !H) return { faces: 0 };
    const small = crop(source, 0, 0, W, H, limit);
    const r = this.landmarker.detect(small);
    if (!r.faceLandmarks.length) return { faces: 0 };
    const box = (L) => {
      let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
      for (const p of L) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      return { x0, y0, x1, y1, size: Math.max((x1 - x0) * W, (y1 - y0) * H) };
    };
    const boxes = r.faceLandmarks.map(box);
    const best = boxes.reduce((a, b, i) => (b.size > boxes[a].size ? i : a), 0);
    const m = r.facialTransformationMatrixes[best].data;
    const blend = Object.fromEntries((r.faceBlendshapes[best]?.categories || []).map((c) => [c.categoryName, c.score]));
    return {
      faces: boxes.filter((b) => b.size > boxes[best].size * 0.4).length,
      W, H, box: boxes[best], blend,
      points: r.faceLandmarks[best].map((p) => [p.x * W, p.y * H, p.z * W]),
      yaw: -Math.atan2(m[8], m[10]) * DEG,
      pitch: Math.asin(clamp(m[9], -1, 1)) * DEG,
    };
  }

  // Reads the landmarks again on tilted, resized and mirrored copies and averages them, which removes most of the jitter.
  steady(photo, d) {
    const { W, H, box } = d, S = 512;
    const cx = (box.x0 + box.x1) / 2 * W, cy = (box.y0 + box.y1) / 2 * H;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    const sum = d.points.map((p) => [...p]); let count = 1;
    for (const [tilt, zoom, flip] of this.copies ?? [[0, 1.5, 1], [0, 1.5, -1], [0.14, 1.7, 1], [-0.14, 1.7, -1], [-0.14, 1.9, 1], [0.14, 1.9, -1], [0.05, 2.3, 1], [-0.05, 2.3, -1]]) {
      const k = S / (box.size * zoom), a = Math.cos(tilt) * k, b = Math.sin(tilt) * k;
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#888'; g.fillRect(0, 0, S, S);
      g.setTransform(a * flip, b, -b * flip, a, S / 2, S / 2);
      g.drawImage(photo, -cx, -cy, W, H);
      const r = this.landmarker.detect(c);
      if (r.faceLandmarks.length !== 1) continue;
      const L = r.faceLandmarks[0];
      const read = (p) => {
        const x = (p.x * S - S / 2) * flip, y = p.y * S - S / 2;
        return [(x * a + y * b) / (k * k) + cx, (-x * b + y * a) / (k * k) + cy, p.z * S / k];
      };
      if (Math.abs(read(L[1])[0] - d.points[1][0]) > box.size * 0.2) continue;
      for (let i = 0; i < sum.length; i++) {
        const from = flip < 0 ? (i < LANDMARKS ? this.map.pair[i] : i === 468 ? 473 : i === 473 ? 468 : -1) : i;
        const p = from < 0 ? d.points[i] : read(L[from]);
        sum[i][0] += p[0]; sum[i][1] += p[1]; sum[i][2] += p[2];
      }
      count++;
    }
    d.points = sum.map((p) => p.map((v) => v / count));
  }

  // The second reader knows the whole head. Without it the face is still made, a little less exact.
  async readMore(photo, d) {
    if (this.none) return;
    try {
      this.reader ||= await createFaceReader();
      d.more = await this.reader.read(photo, d.W, d.H, d.box);
    } catch (e) { console.warn('Face reader', e); this.none = true; }
  }

  // Quick advice while the camera is running. side is "front", "left" or "right".
  check(source, side = 'front') {
    if (side === 'back') return this.checkBack(source);
    const d = this.detect(source, 640);
    const no = (message) => ({ ok: false, yaw: d.yaw ?? 0, message });
    if (!d.faces) return no('No face found. Look at the camera in good light.');
    if (d.faces > 1) return no('Only one person can be in the photo.');
    const b = d.box;
    const over = side === 'close' ? 0.04 : 0;
    if (b.x0 < -over || b.y0 < -over || b.x1 > 1 + over || b.y1 > 1 + over) return no('Move so that your whole face is in the picture.');
    if (Math.min(d.W, d.H) < 400 || b.size < Math.min(d.W, d.H) * (side === 'close' ? 0.62 : 0.28)) return no('Move closer to the camera.');
    if (Math.abs(d.pitch) > 22) return no('Hold the camera at the height of your eyes.');
    if ((d.blend.jawOpen || 0) > 0.3) return no('Close your mouth and relax your face.');
    if (Math.hypot(d.points[13][0] - d.points[14][0], d.points[13][1] - d.points[14][1]) > b.size * 0.018) return no('Close your lips. Teeth cannot be copied.');
    if (side === 'front' || side === 'close') {
      if (Math.abs(d.yaw) > 12) return no('Look straight at the camera.');
    } else {
      const turn = side === 'left' ? d.yaw : -d.yaw;
      const way = side === 'left' ? 'right' : 'left'; // turning right shows the left cheek
      if (turn < 24) return no(`Turn your head to your ${way}, so your ${side} cheek faces the camera.`);
      if (turn > 62) return no('Turn back a little, so both eyes can be seen.');
    }
    const advice = this.advise(source, d);
    if (advice) return no(advice);
    return { ok: true, yaw: d.yaw, message: 'Good. Hold still.' };
  }

  // One picture of a head video: how far the head is turned, whether it can be used, and how sharp it is.
  sample(source, careful = false) {
    const d = this.detect(source, 640);
    if (!d.faces) return { ok: false, message: 'No face found. Look at the camera in good light.' };
    const b = d.box, no = (message) => ({ ok: false, yaw: d.yaw, message });
    if (d.faces > 1) return no('Only one person can be in the video.');
    if (b.x0 < 0 || b.y0 < 0 || b.x1 > 1 || b.y1 > 1) return no('Move so that your whole face is in the picture.');
    if (b.size < Math.min(d.W, d.H) * 0.28) return no('Move closer to the camera.');
    if (Math.abs(d.pitch) > 22) return no('Hold the camera at the height of your eyes.');
    if (Math.hypot(d.points[13][0] - d.points[14][0], d.points[13][1] - d.points[14][1]) > b.size * 0.022) return no('Close your lips and relax your face.');
    if (careful) { const advice = this.advise(source, d); if (advice) return no(advice); }
    const S = 128, c = crop(source, b.x0 * d.W, b.y0 * d.H, (b.x1 - b.x0) * d.W, (b.y1 - b.y0) * d.H, S), w = c.width, D = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, c.height).data;
    let sharp = 0, n = 0;
    for (let y = 1; y < c.height - 1; y++) for (let x = 1; x < w - 1; x++) { const i = (y * w + x) * 4 + 1; sharp += Math.abs(4 * D[i] - D[i - 4] - D[i + 4] - D[i - w * 4] - D[i + w * 4]); n++; }
    const smile = ((d.blend.mouthSmileLeft || 0) + (d.blend.mouthSmileRight || 0)) / 2, blink = Math.max(d.blend.eyeBlinkLeft || 0, d.blend.eyeBlinkRight || 0);
    return { ok: true, yaw: d.yaw, score: sharp / Math.max(n, 1) * (1 - 0.5 * smile) * (blink > 0.45 ? 0.2 : 1) };
  }

  // Things that spoil the skin: glasses, and light from behind.
  advise(source, d) {
    const v = this.prepare(source, d, 'front', 512);
    if (this.glasses(v)) return 'Take off your glasses. You can add glasses to your twin later.';
    const { width: W, height: H } = v.image, D = v.image.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, { w, h, cls } = v.mask, skin = [], back = [];
    for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) {
      const m = Math.min(h - 1, y / H * h | 0) * w + Math.min(w - 1, x / W * w | 0), i = (y * W + x) * 4, l = luminance([0, 1, 2].map((k) => toLinear(D[i + k] / 255)));
      if (cls[3][m] > 0.85) skin.push(l); else if (cls[0][m] > 0.85) back.push(l);
    }
    const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1] ?? 0;
    const face = mid(skin), wall = mid(back);
    if (face < 0.035 || (back.length > 200 && face < 0.16 && wall > face * 4)) return 'Your face is dark. Turn to face a window or a lamp.';
    return null;
  }

  // The back of a head: there is hair in the middle of the picture and no face.
  checkBack(source) {
    const b = this.backOf(source), no = (message) => ({ ok: false, yaw: 0, message });
    if (this.detect(source, 640).faces) return no('Turn around, so the camera sees the back of your head.');
    if (!b) return no('No hair was found. Show the back of your head in good light. If your head is shaved, skip this photo.');
    if (b.cut) return no('Move back, so that all of your hair is in the picture.');
    return { ok: true, yaw: 180, message: 'Good. Hold still.' };
  }

  behind(photo) { const b = photo && this.backOf(photo); return b && !b.cut ? b.long : undefined; }

  // How far the hair hangs down at the back, counted in widths of the hair at the top of the head.
  backOf(source) {
    const [W, H] = sizeOf(source), image = crop(source, 0, 0, W, H, 512), seg = this.segmenter.segment(image), m = seg.confidenceMasks[1], w = m.width, h = m.height, hair = m.getAsFloat32Array().slice();
    seg.close?.();
    const rows = Array.from({ length: h }, (_, y) => { let n = 0; for (let x = 0; x < w; x++) if (hair[y * w + x] > 0.5) n++; return n / w * W; });
    const wide = Math.max(...rows); if (wide < W * 0.1) return null;
    const top = rows.findIndex((n) => n > wide * 0.15); let low = top; while (low < h - 1 && rows[low + 1] > wide * 0.2) low++;
    const head = Math.max(...rows.slice(top, top + Math.max(2, Math.round(wide * 0.8 / H * h)))), long = (low - top) / h * H / head;
    return long < 0.35 ? null : { long, cut: top < 2 || low > h - 3 };
  }

  async scan(photos, human, onProgress = () => {}) {
    const warnings = [];
    const views = [];
    let step = 0;
    const given = ['front', 'left', 'right'].filter((s) => photos[s]);
    for (const side of given) {
      onProgress(step++ / (given.length + 3), `Reading the ${side} photo`);
      await pause();
      const d = this.detect(photos[side]);
      if (!d.faces) {
        if (side === 'front') throw new Error('No face was found in the front photo.');
        warnings.push(`No face was found in the ${side} photo, so it was not used.`);
        continue;
      }
      this.steady(photos[side], d);
      await this.readMore(photos[side], d);
      if (d.faces > 1) warnings.push(`There is more than one face in the ${side} photo. The largest one was used.`);
      if (side === 'front' && Math.abs(d.yaw) > 20) warnings.push('The front photo is turned to one side.');
      if (side !== 'front' && Math.abs(d.yaw) < 12) warnings.push(`The ${side} photo looks almost straight ahead, so it adds little depth.`);
      if (d.box.size < 220) warnings.push(`The face in the ${side} photo is small, so skin detail will be soft.`);
      if ((d.blend.jawOpen || 0) > 0.25) warnings.push(`The mouth is open in the ${side} photo. A closed mouth gives a better result.`);
      const v = this.prepare(photos[side], d, side);
      if (this.glasses(v)) { v.glasses = true; wipeFrames(v); }
      views.push(v);
    }
    // A close-up brings the pores. It must show the same view as the front photo, only larger.
    if (photos.close) {
      await pause();
      const d = this.detect(photos.close), front = views[0];
      if (!d.faces || Math.abs(d.yaw - front.yaw) > 14) warnings.push('The close-up does not show the face from the front, so it was not used.');
      else if (d.box.size > front.seen * 1.1 || d.box.size > 900) {
        this.steady(photos.close, d);
        await this.readMore(photos.close, d);
        const v = this.prepare(photos.close, d, 'close', 2304);
        if (this.glasses(v)) warnings.push('The close-up shows glasses, so it was not used.'); else views.push(v);
      }
    }
    // Pictures from a head video at angles in between. They shape the face; the skin comes from the main three.
    const main = views.length;
    for (const [i, extra] of (photos.more ?? []).entries()) {
      onProgress(step / (given.length + 3), `Reading the video, picture ${i + 1} of ${photos.more.length}`);
      await pause();
      const d = this.detect(extra);
      if (!d.faces || Math.abs(d.yaw) > 65) continue;
      this.steady(extra, d);
      await this.readMore(extra, d);
      views.push(this.prepare(extra, d, 'extra'));
    }
    const l = views.find((v) => v.side === 'left'), r = views.find((v) => v.side === 'right');
    if ((l && l.yaw < -12) || (r && r.yaw > 12)) {
      if (l) l.side = 'right';
      if (r) r.side = 'left';
      warnings.push('The left and right photos were swapped, so they were put in the right order.');
    }
    if (l && r && Math.sign(l.yaw) === Math.sign(r.yaw)) warnings.push('Both side photos show the same side of the face.');
    if (views.length < 2) warnings.push('Only the front photo was used, so the depth of the nose, chin and cheeks is a guess.');

    if (views.some((v) => v.glasses)) warnings.push('Glasses were seen in a photo and wiped off as well as possible. Photos without glasses give a better face.');
    if (this.develop(views)) warnings.push('The light was behind you, so the face was brightened. Face a window or a lamp for better skin.');

    onProgress(step++ / (given.length + 3), 'Shaping the head');
    await pause();
    const fit = this.fit(views, human);
    if (this.compare !== 0) {
      onProgress((step - 0.5) / (given.length + 3), 'Comparing the face with your photo');
      await pause();
      try { await this.liken(views, fit, human); } catch (e) { console.warn('Likeness', e); }
    }
    onProgress(step++ / (given.length + 3), 'Reading the skin');
    await pause();
    // Three pictures can be laid on. The close-up goes first, and the front photo stays only where there is room.
    const near = views.find((v) => v.side === 'close'), skins = near ? [near, ...views.slice(0, main)].filter((v, i, all) => all.length < 4 || v.side !== 'front') : views.slice(0, main);
    const layer = this.makeLayer(skins, fit, human);
    if (near && skins[1]?.side === 'front') { const [a, b] = layer.views; b.weight.forEach((w, i) => { b.weight[i] = w * (1 - smooth(0.2, 0.6, a.weight[i])); }); }
    const front = layer.views[0], lit = [];
    front.weight.forEach((w, i) => { if (w > 0.7) lit.push(front.light[i]); });
    lit.sort((a, b) => a - b);
    if (lit.length && lit[lit.length * 0.95 | 0] > 3 * lit[lit.length * 0.05 | 0]) warnings.push('The light comes strongly from one side. Face a window for a more even skin.');
    if (views[0].blend.mouthSmileLeft > 0.6) warnings.push('A relaxed face gives a better match than a smile.');
    const { tone, ...colours } = this.colours(views);
    layer.tone = tone;
    layer.soft = clamp(1.3 - (near ?? views[0]).seen / 1100, 0.3, 1); // how much fine detail the photo leaves out
    onProgress(1, 'Done');
    if (views[0].jaw > 0.03 || views[0].blend.mouthSmileLeft > 0.5) this.expression(human, fit.base, fit.face, { smile: -(this.relax ?? 0.6) * clamp(views[0].smile), jaw: 0 }); // a wide smile relaxes to a friendly closed mouth
    this.closeMouth(human, fit.base, fit.face, views[0]); // the picture was laid on first, so the lips keep their place in it
    const male = human.shape.gender > 0.5;
    let hair = this.hairShape(views[0], male);
    try { hair = matchHair(views.slice(0, main), male, await loadHairTable(), this.behind(photos.back)); } catch (e) { console.warn('Hair', e); }
    return { face: this.over(fit, fit.face), ...colours, hair, hairLine: this.hairLine(views[0], fit, human), headLift: clamp(-Math.asin(clamp(views[0].camera.R[7], -1, 1)) * DEG + 5, 0, 18), layer, warnings, views, error: fit.error, like: fit.like };
  }

  // Fits the same face again after the body, age or gender sliders change. Takes well under a second.
  refit(result, human) {
    const fit = this.fit(result.views, human);
    this.closeMouth(human, fit.base, fit.face, result.views[0]);
    return (result.face = this.over(fit, fit.face));
  }

  // ---- one photo
  prepare(photo, d, side, limit = 1536) {
    const { W, H, box } = d;
    const cx = (box.x0 + box.x1) / 2 * W, cy = (box.y0 + box.y1) / 2 * H;
    const half = Math.max(box.x1 - box.x0, (box.y1 - box.y0) * H / W) * W * 0.8;
    const x = Math.max(0, cx - half), y = Math.max(0, cy - half * 1.1);
    const w = Math.min(W, cx + half) - x, h = Math.min(H, cy + half) - y;
    const small = crop(photo, x, y, w, h, limit), image = limit < 1000 ? small : clearer(small, box.size);
    const seg = this.segmenter.segment(image);
    const mw = seg.confidenceMasks[0].width, mh = seg.confidenceMasks[0].height;
    const cls = seg.confidenceMasks.map((m) => m.getAsFloat32Array().slice());
    seg.close?.();
    const long = Math.max(W, H);
    // Camera space: x right, y up, in units of the long side of the photo.
    const obs = new Float64Array(LANDMARKS * 3);
    for (let i = 0; i < LANDMARKS; i++) {
      obs[i * 3] = (d.points[i][0] - W / 2) / long;
      obs[i * 3 + 1] = -(d.points[i][1] - H / 2) / long;
      obs[i * 3 + 2] = d.points[i][2] / long;
    }
    const more = d.more && { points: d.more.points.map(([px, py, sd]) => [(px - W / 2) / long, -(py - H / 2) / long, 0, sd / d.more.size]) };
    return {
      side, more, yaw: d.yaw, blend: d.blend, obs, image, mask: { w: mw, h: mh, cls },
      toImage: (u, v) => [((u * long + W / 2) - x) / w, ((-v * long + H / 2) - y) / h], // 0..1 from the top left
      points: d.points.map((p) => [(p[0] - x) / w * image.width, (p[1] - y) / h * image.height]),
      seen: d.box.size,
      pixels: d.box.size * image.width / w,
    };
  }

  // Do they wear glasses? The segmenter marks frames as something worn, right around the eyes.
  glasses({ mask: { w, h, cls }, points: p, image }) {
    const kx = w / image.width, ky = h / image.height; let n = 0, all = 0;
    const [a, b] = [p[33][0], p[263][0]].sort((x, y) => x - y);
    for (let y = p[159][1] * ky | 0; y < p[50][1] * ky; y++) for (let x = a * kx | 0; x < b * kx; x++) { all++; if (cls[5][y * w + x] > 0.4) n++; }
    return n > Math.max(6, all * 0.02);
  }

  // Clears a photo before it is read: a veil of stray light, a green or violet camera tint, and a face darkened by light from behind.
  // All photos get the same treatment, because they show the same skin.
  develop(views) {
    const reads = views.map((v) => {
      const { width: W, height: H } = v.image, D = v.image.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, { w, h, cls } = v.mask, p = v.points;
      const dark = [[], [], []], hair = [[], [], []], back = [], skin = [[], [], []], white = [], step = Math.max(1, Math.max(W, H) / 260 | 0), lin = (i) => [0, 1, 2].map((k) => toLinear(D[i + k] / 255));
      for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
        const m = Math.min(h - 1, y / H * h | 0) * w + Math.min(w - 1, x / W * w | 0), i = (y * W + x) * 4;
        lin(i).forEach((c, k) => dark[k].push(c));
        if (cls[1][m] > 0.8) lin(i).forEach((c, k) => hair[k].push(c)); else if (cls[0][m] > 0.85) back.push(luminance(lin(i)));
        else if (cls[3][m] > 0.85) lin(i).forEach((c, k) => skin[k].push(c));
      }
      for (const [c, up, down, e1, e2] of [[468, 159, 145, 33, 133], [473, 386, 374, 263, 362]]) {
        if (!p[c] || Math.abs(p[up][1] - p[down][1]) < v.pixels * 0.02) continue;
        for (const e of [e1, e2]) for (const t of [0.55, 0.65, 0.75]) { const x = Math.round(p[c][0] + (p[e][0] - p[c][0]) * t), y = Math.round(p[c][1] + (p[e][1] - p[c][1]) * t); if (x >= 0 && y >= 0 && x < W && y < H) white.push(luminance(lin((y * W + x) * 4))); }
      }
      // Pupils, lashes and nostrils are nearly black on everyone, also where the hair is fair, grey or shaved.
      const deepest = [[], [], []], near = v.pixels * 0.022, put = Math.max(1, near / 6 | 0);
      for (const i of [468, 473, 159, 386, 145, 374, 98, 327, 240, 460]) if (p[i]) for (let y = p[i][1] - near | 0; y < p[i][1] + near; y += put) for (let x = p[i][0] - near | 0; x < p[i][0] + near; x += put) if (x >= 0 && y >= 0 && x < W && y < H) lin((y * W + x) * 4).forEach((c, k) => deepest[k].push(c));
      return { dark, hair, back, skin, white, deepest };
    });
    const at = (list, q) => (list.length ? list.slice().sort((a, b) => a - b)[Math.floor((list.length - 1) * q)] : 0), all = (key, k) => reads.flatMap((r) => (k === undefined ? r[key] : r[key][k]));
    if (all('skin', 0).length < 300) return false;
    // The darkest hair would be nearly black; what it shows above that is stray light, spread over the whole photo.
    const veil = [0, 1, 2].map((k) => (all('hair', 0).length > 300 ? clamp(Math.min(at(all('hair', k), 0.03), at(all('dark', k), 0.004) * 1.5, at(all('deepest', k), 0.015) * 1.2) - 0.006, 0, 0.35 * at(all('skin', k), 0.5)) * 0.9 : 0));
    // Stray light is nearly grey. With closed eyes there are no pupils to compare with, so little is taken away.
    { const low = Math.min(...veil), much = all('white').length ? 1 : 0.3; for (let k = 0; k < 3; k++) veil[k] = Math.min(veil[k], low * 1.6) * much; }
    const seen = luminance([0, 1, 2].map((k) => at(all('skin', k), 0.45))), skin = [0, 1, 2].map((k) => at(all('skin', k), 0.45) - veil[k]), L = luminance(skin);
    // Skin of every depth is clearly redder than green and greener than blue, dark skin more so.
    const deep = smooth(0.42, 0.14, L), gain = [1, 1, 1], red = Math.log(skin[0] / skin[1]), blue = Math.log(skin[2] / skin[1]);
    const wantRed = Math.max(red, 0.40 + 0.32 * deep), wantBlue = clamp(blue, -0.95, -0.16 - 0.2 * deep);
    gain[0] = Math.exp((wantRed - red) * 0.9); gain[2] = Math.exp((wantBlue - blue) * 0.9);
    const even = seen / luminance(skin.map((c, k) => c * gain[k]));
    // The whites of the eyes and the wall behind both have to say that the face is in the shade.
    const white = at(all('white'), 0.6) - luminance(veil), back = at(all('back'), 0.6), shade = white > 0 && all('back').length > 300 ? Math.min(0.34 / white, back / (3.0 * seen)) : 1, lift = clamp(shade ** 0.5, 1, 1.3);
    const deepen = 0.55 * clamp(Math.max(...veil) / 0.02 + lift - 1); // hair and shadows go back to dark, skin keeps its brightness
    for (const v of views) v.developed = true;
    this.light = { veil, gain, lift, L, white, back };
    if (Math.max(...veil) < 0.004 && lift < 1.04 && gain[0] < 1.03 && gain[2] > 0.97) return false;
    const table = [0, 1, 2].map((k) => Uint8ClampedArray.from({ length: 256 }, (_, i) => {
      const own = Math.max(toLinear(i / 255) - veil[k], 0.0008 * i / 40), c = own * Math.min(1, own / skin[k]) ** deepen * gain[k] * even * lift;
      return 255 * toDisplay(c < 0.7 ? c : 0.7 + 0.3 * (1 - Math.exp(-(c - 0.7) / 0.3)));
    }));
    for (const v of views) {
      const g = v.image.getContext('2d', { willReadFrequently: true }), all = g.getImageData(0, 0, v.image.width, v.image.height), d = all.data;
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = table[k][d[i + k]];
      const S = [0, 1, 2].map((k) => 255 * toDisplay(skin[k] * gain[k] * even * lift)), redder = S[0] / S[1] - 1, bluer = 1 - S[2] / S[1];
      // in the shadows a camera turns skin and hair green or grey; neither ever is
      const { w, h, cls } = v.mask, W = v.image.width, H = v.image.height;
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
        const m = Math.min(h - 1, y / H * h | 0) * w + Math.min(w - 1, x / W * w | 0), on = Math.min(1, cls[3][m] + cls[1][m] + cls[5][m]); if (on < 0.3) continue;
        const R = d[i], G = d[i + 1], B = d[i + 2], l = 0.3 * R + 0.59 * G + 0.11 * B, hairy = cls[1][m] > 0.6, need = 1 + redder * (hairy ? 0.45 : 0.85), top = 1 - bluer * (hairy ? 0.4 : 0.6); if (R >= G * need && B <= G * top) continue;
        const b = Math.min(B, G * top), q = Math.max(R / G, need), t = l / (0.3 * q + 0.59 + 0.11 * b / G); // same brightness, natural hue
        d[i] += (t * q - R) * on * 0.9; d[i + 1] += (t - G) * on * 0.9; d[i + 2] += (t * b / G - B) * on * 0.9;
      }
      g.putImageData(all, 0, 0);
    }
    return lift > 1.25;
  }

  // ---- shape
  axes(human) {
    // Each axis is a sparse set of offsets that may be used forwards or backwards.
    const list = [];
    const n = human.base.length;
    const names = [];
    for (const [name, t] of human.targets) if (FACE_GROUPS.has(t.group) || name.startsWith('neck-double')) names.push(name);
    for (const name of names) list.push({ name, sd: name.startsWith('neck') ? 0.25 : /^head-/.test(name) ? 0.35 : 0.4, parts: [[name, 1]] });
    // Broad head shapes from the body mixer, held to the head. They are only numbers for the fit and are never reported.
    const s = human.shape, g = s.gender > 0.5 ? 'male' : 'female', o = s.age > 57 ? 'old' : 'young';
    list.push({ name: 'a', sd: 0.5, head: true, parts: [[`african-${g}-${o}`, 1], [`caucasian-${g}-${o}`, -1]] });
    list.push({ name: 'b', sd: 0.5, head: true, parts: [[`asian-${g}-${o}`, 1], [`caucasian-${g}-${o}`, -1]] });
    return list.map((a) => {
      const d = new Float32Array(n);
      for (const [name, k] of a.parts) human.add(d, name, k);
      if (a.head) for (let i = 0; i < n; i += 3) { const m = this.headMask(human.base, i); d[i] *= m; d[i + 1] *= m; d[i + 2] *= m; }
      return { ...a, d };
    });
  }

  // How far the points of the face are from the photo on average, in decimetres.
  miss(V, coef, logf) {
    const f = Math.exp(logf); let sum = 0, count = 0;
    for (const v of V) {
      const { R, t } = v; let D = 0; const at = [];
      for (let i = 0; i < v.n; i++) {
        let x = v.P[i * 3] + v.smile * v.S[i * 3] + v.jaw * v.J[i * 3], y = v.P[i * 3 + 1] + v.smile * v.S[i * 3 + 1] + v.jaw * v.J[i * 3 + 1], z = v.P[i * 3 + 2] + v.smile * v.S[i * 3 + 2] + v.jaw * v.J[i * 3 + 2];
        for (let k = 0; k < coef.length; k++) { const c = coef[k], B = v.B[k]; if (c) { x += c * B[i * 3]; y += c * B[i * 3 + 1]; z += c * B[i * 3 + 2]; } }
        const d = -(R[6] * x + R[7] * y + R[8] * z + t[2]); if (d < 0.5) return Infinity;
        D += d / v.n; at.push(f * (R[0] * x + R[1] * y + R[2] * z + t[0]) / d - v.u[i * 2], f * (R[3] * x + R[4] * y + R[5] * z + t[1]) / d - v.u[i * 2 + 1]);
      }
      for (let i = 0; i < v.n; i++) { sum += v.w[i] * Math.hypot(at[i * 2], at[i * 2 + 1]) * D / f; count += v.w[i]; }
    }
    return sum / count;
  }

  headMask(P, i) { return smooth(6.45, 6.85, P[i + 1] + 0.35 * clamp(P[i + 2] - 0.5)); }

  fit(views, human) {
    // The head starts as the average real head of its kind and changes in the ways real heads differ.
    const plain = human.shapePoints(human.shape), real = this.real, seat = real?.seat(human, plain), base = seat?.base ?? plain;
    const axes = real ? real.axes(seat.size, base.length, this.kinds) : (this.cache?.key === `${human.shape.gender > 0.5}${human.shape.age > 57}` ? this.cache : (this.cache = { key: `${human.shape.gender > 0.5}${human.shape.age > 57}`, axes: this.axes(human) })).axes;
    const nS = axes.length;
    const mid = [0, 0, 0]; // the fit works around the middle of the face
    for (const m of this.map.front) for (let k = 0; k < 3; k++) mid[k] += (m[3] * base[m[0] * 3 + k] + m[4] * base[m[1] * 3 + k] + m[5] * base[m[2] * 3 + k]) / LANDMARKS;
    mid[0] = 0;
    const V = views.map((v) => this.anchors(v, base, axes, mid, human, true));
    const nV = V.length;
    const frontOnly = nV === 1;

    // Unknowns: shape axes, then the camera's focal length, then rotation, position, smile and jaw for each view.
    const N = nS + 1 + nV * 8;
    const usual = real ? real.usual(human.shape.gender).slice(0, nS) : new Float64Array(nS), coef = usual.slice(), reach = real ? 3.5 : 1.6;
    const logf0 = Math.log(1.05);
    let logf = logf0;
    for (const v of V) startCamera(v, Math.exp(logf));
    const A = new Float64Array(N * N), b = new Float64Array(N), J = new Float64Array(N);
    const near = this.near ?? 40; // neighbouring landmarks share their errors, so they count for less
    let error = 0;
    const head = this.headShape(human, base, mid);
    for (let it = 0; it < (this.rounds ?? 10); it++) {
      A.fill(0); b.fill(0); error = 0; let count = 0;
      if (it >= 3) head.pose(axes, coef);
      const f = Math.exp(logf);
      V.forEach((v, vi) => {
        const { R, t } = v, o = nS + 1 + vi * 8;
        const X = v.X, touched = [];
        for (let k = 0; k < nS; k++) touched.push(k);
        touched.push(nS); for (let k = 0; k < 8; k++) touched.push(o + k);
        // current points
        let meanZ = 0, zw = 0;
        for (let i = 0; i < v.n; i++) {
          let x = v.P[i * 3], y = v.P[i * 3 + 1], z = v.P[i * 3 + 2];
          for (let k = 0; k < nS; k++) { const c = coef[k]; if (c) { const B = v.B[k]; x += c * B[i * 3]; y += c * B[i * 3 + 1]; z += c * B[i * 3 + 2]; } }
          x += v.smile * v.S[i * 3] + v.jaw * v.J[i * 3]; y += v.smile * v.S[i * 3 + 1] + v.jaw * v.J[i * 3 + 1]; z += v.smile * v.S[i * 3 + 2] + v.jaw * v.J[i * 3 + 2];
          X[i * 3] = x; X[i * 3 + 1] = y; X[i * 3 + 2] = z;
          const cz = R[6] * x + R[7] * y + R[8] * z + t[2];
          if (i < v.seen) { meanZ += cz; zw++; } // only these have a depth to compare with
        }
        meanZ /= zw; const D = -meanZ;
        let zo = 0; for (let i = 0; i < v.seen; i++) zo += v.zObs[i]; zo /= v.seen;
        const rowTo = (w, r) => {
          for (const a of touched) { const ja = J[a] * w; if (!ja) continue; b[a] += ja * r; const row = a * N; for (const c of touched) if (c <= a) A[row + c] += ja * J[c]; }
        };
        for (let i = 0; i < v.n; i++) {
          const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2];
          const rx = R[0] * x + R[1] * y + R[2] * z, ry = R[3] * x + R[4] * y + R[5] * z, rz = R[6] * x + R[7] * y + R[8] * z;
          const cx = rx + t[0], cy = ry + t[1], d = -(rz + t[2]);
          const u = f * cx / d, w = f * cy / d, s = D / f; // s turns picture units into decimetres
          const e = [(v.u[i * 2] - u) * s, (v.u[i * 2 + 1] - w) * s];
          const len = Math.hypot(e[0], e[1]); const huber = len > 0.05 ? 0.05 / len : 1;
          const W = v.w[i] * huber / near;
          error += v.w[i] * len; count += v.w[i];
          for (let q = 0; q < 2; q++) {
            const g = f / d * s, h = (q ? w : u) / d * s; // de = g*dC_q + h*dC_z
            const set = (a, vx, vy, vz) => { // derivative of a world-space offset
              const c = q ? R[3] * vx + R[4] * vy + R[5] * vz : R[0] * vx + R[1] * vy + R[2] * vz;
              J[a] = g * c + h * (R[6] * vx + R[7] * vy + R[8] * vz);
            };
            for (let k = 0; k < nS; k++) { const B = v.B[k]; set(k, B[i * 3], B[i * 3 + 1], B[i * 3 + 2]); }
            J[nS] = (q ? w : u) * s;
            // rotation about the camera axes
            const rot = [[0, -rz, ry], [rz, 0, -rx], [-ry, rx, 0]];
            for (let k = 0; k < 3; k++) J[o + k] = g * rot[k][q] + h * rot[k][2];
            J[o + 3] = q ? 0 : g; J[o + 4] = q ? g : 0; J[o + 5] = h;
            set(o + 6, v.S[i * 3], v.S[i * 3 + 1], v.S[i * 3 + 2]);
            set(o + 7, v.J[i * 3], v.J[i * 3 + 1], v.J[i * 3 + 2]);
            rowTo(W, e[q]);
          }
          // The landmarker's own depth is a weak hint, stronger when there is no side photo.
          if (v.front && v.zUse[i]) {
            const target = (v.zObs[i] - zo) * this.map.depth.scale * D / f + v.zBias[i];
            const r = target - (d - D);
            const sd = frontOnly ? 0.045 : 0.12;
            for (let k = 0; k < nS; k++) { const B = v.B[k]; J[k] = -(R[6] * (B[i * 3] - v.Bm[k][0]) + R[7] * (B[i * 3 + 1] - v.Bm[k][1]) + R[8] * (B[i * 3 + 2] - v.Bm[k][2])); }
            J[nS] = 0; for (let k = 0; k < 8; k++) J[o + k] = 0;
            J[o] = -ry; J[o + 1] = rx;
            rowTo(1 / (sd * sd) / near * (Math.abs(r) > 0.15 ? 0.15 / Math.abs(r) : 1), r);
          }
        }
        const pin = (a, value, want, sd) => { A[a * N + a] += 1 / (sd * sd); b[a] += (want - value) / (sd * sd); };
        pin(o + 6, v.smile, v.smile0, 0.12); pin(o + 7, v.jaw, v.jaw0, this.jawPin ?? 0.015);
        // The outline of the face against the background, which the landmarks know little about.
        if (it < 3) return;
        for (const q of this.outline(v, views[vi], head, f)) {
          const { a, b: c, k: m, n2, e, x, y, z } = q, len = Math.abs(e);
          const rx = R[0] * x + R[1] * y + R[2] * z, ry = R[3] * x + R[4] * y + R[5] * z, rz = R[6] * x + R[7] * y + R[8] * z;
          const d = -(rz + t[2]), u = f * (rx + t[0]) / d, w = f * (ry + t[1]) / d, s = D / f, g = f / d * s, h = (u * n2[0] + w * n2[1]) / d * s;
          const set = (at, vx, vy, vz) => { J[at] = g * (n2[0] * (R[0] * vx + R[1] * vy + R[2] * vz) + n2[1] * (R[3] * vx + R[4] * vy + R[5] * vz)) + h * (R[6] * vx + R[7] * vy + R[8] * vz); };
          for (let k = 0; k < nS; k++) { const B = axes[k].d; set(k, B[a] * (1 - m) + B[c] * m, B[a + 1] * (1 - m) + B[c + 1] * m, B[a + 2] * (1 - m) + B[c + 2] * m); }
          J[nS] = (u * n2[0] + w * n2[1]) * s;
          J[o] = g * -rz * n2[1] + h * ry; J[o + 1] = g * rz * n2[0] - h * rx; J[o + 2] = g * (-ry * n2[0] + rx * n2[1]);
          J[o + 3] = g * n2[0]; J[o + 4] = g * n2[1]; J[o + 5] = h; J[o + 6] = J[o + 7] = 0;
          rowTo((this.edge ?? 15) * Math.min(1, 0.05 / Math.max(len, 1e-6)), e);
        }
      });
      if (real) for (let k = 0; k < nS; k++) for (let l = 0, row = k * real.count; l < nS; l++) { const p = real.precision[row + l] * (this.trust ?? 1); if (l <= k) A[k * N + l] += p; b[k] -= (coef[l] - usual[l]) * p; }
      else for (let k = 0; k < nS; k++) { const p = 1 / (axes[k].sd * axes[k].sd); A[k * N + k] += p; b[k] -= coef[k] * p; }
      A[nS * N + nS] += 1 / 0.16; b[nS] += (logf0 - logf) / 0.16;
      for (let k = 0; k < N; k++) A[k * N + k] += 1e-6;
      const dx = solve(A, b, N);
      // A full step can jump past the answer, mostly with a small or noisy photo, so it is shortened until the points fit.
      const from = { coef: coef.slice(), logf, views: V.map((v) => ({ R: v.R, t: v.t.slice(), smile: v.smile, jaw: v.jaw })) }, before = this.miss(V, coef, logf);
      for (let step = 1; ; step *= 0.5) {
        for (let k = 0; k < nS; k++) coef[k] = clamp(from.coef[k] + step * dx[k], usual[k] - reach, usual[k] + reach);
        logf = clamp(from.logf + clamp(step * dx[nS], -0.3, 0.3), -0.5, 1.6);
        V.forEach((v, vi) => {
          const o = nS + 1 + vi * 8, w = from.views[vi];
          v.R = turn([step * dx[o], step * dx[o + 1], step * dx[o + 2]], w.R);
          v.t = w.t.map((x, k) => x + step * dx[o + 3 + k]);
          v.smile = clamp(w.smile + step * dx[o + 6], -0.4, 1.4); v.jaw = clamp(w.jaw + step * dx[o + 7], -0.03, 0.5);
        });
        if (step < 0.05 || this.miss(V, coef, logf) < before * 1.12 + 0.004) break;
      }
      error = error / count * 100;
    }
    const f = Math.exp(logf);

    // What the shapes cannot express: a smooth offset field that explains the rest of the landmark error.
    const front = this.map.front;
    head.pose(axes, coef);
    const edges = V.map((v, i) => this.outline(v, views[i], head, f).filter((_, k, all) => k % Math.ceil(all.length / 90) === 0));
    const total = LANDMARKS + edges.reduce((s, e) => s + e.length, 0);
    const C = new Float64Array(total * 3);
    const shaped = Float32Array.from(base);
    for (let k = 0; k < nS; k++) { const d = axes[k].d, c = coef[k]; if (c) for (let i = 0; i < shaped.length; i++) shaped[i] += c * d[i]; }
    for (let i = 0; i < LANDMARKS; i++) for (let c = 0; c < 3; c++) {
      const m = front[i]; let a = 0;
      for (let k = 0; k < 3; k++) a += m[3 + k] * base[m[k] * 3 + c];
      C[i * 3 + c] = a;
    }
    const M = new Float64Array(total * 6), g = new Float64Array(total * 3);
    let next = LANDMARKS;
    V.forEach((v, vi) => {
      const { R, t, X } = v;
      let D = 0; for (let i = 0; i < v.seen; i++) D -= R[6] * X[i * 3] + R[7] * X[i * 3 + 1] + R[8] * X[i * 3 + 2] + t[2]; D /= v.seen;
      let zo = 0; for (let i = 0; i < v.seen; i++) zo += v.zObs[i]; zo /= v.seen;
      for (let i = 0; i < v.n; i++) {
        const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2], id = v.id[i]; if (id >= LANDMARKS) break;
        const cx = R[0] * x + R[1] * y + R[2] * z + t[0], cy = R[3] * x + R[4] * y + R[5] * z + t[1], d = -(R[6] * x + R[7] * y + R[8] * z + t[2]);
        const s = D / f, u = f * cx / d, w = f * cy / d;
        const put = (jx, jy, jz, r, W) => {
          const k = id * 6; M[k] += W * jx * jx; M[k + 1] += W * jx * jy; M[k + 2] += W * jx * jz; M[k + 3] += W * jy * jy; M[k + 4] += W * jy * jz; M[k + 5] += W * jz * jz;
          g[id * 3] += W * jx * r; g[id * 3 + 1] += W * jy * r; g[id * 3 + 2] += W * jz * r;
        };
        for (let q = 0; q < 2; q++) {
          const e = (v.u[i * 2 + q] - (q ? w : u)) * s, a = f / d * s, h = (q ? w : u) / d * s, r = q * 3;
          put(a * R[r] + h * R[6], a * R[r + 1] + h * R[7], a * R[r + 2] + h * R[8], clamp(e, -0.12, 0.12), v.w[i]);
        }
        if (v.front && v.zUse[i]) {
          const r = (v.zObs[i] - zo) * this.map.depth.scale * D / f + v.zBias[i] - (d - D);
          put(-R[6], -R[7], -R[8], clamp(r, -0.15, 0.15), 1 / (frontOnly ? 0.003 : 0.015));
        }
      }
      for (const { a, b, k: m, n2, e, x, y, z } of edges[vi]) {
        for (let c = 0; c < 3; c++) C[next * 3 + c] = base[a + c] * (1 - m) + base[b + c] * m;
        const cx = R[0] * x + R[1] * y + R[2] * z + t[0], cy = R[3] * x + R[4] * y + R[5] * z + t[1], d = -(R[6] * x + R[7] * y + R[8] * z + t[2]), s = D / f;
        const q = f / d * s, h = (f * cx / d * n2[0] + f * cy / d * n2[1]) / d * s, j = [0, 1, 2].map((c) => q * (n2[0] * R[c] + n2[1] * R[3 + c]) + h * R[6 + c]);
        const k = next * 6, W = (this.ew ?? 100) * Math.min(1, 0.06 / Math.max(Math.abs(e), 1e-6)); M[k] = W * j[0] * j[0]; M[k + 1] = W * j[0] * j[1]; M[k + 2] = W * j[0] * j[2]; M[k + 3] = W * j[1] * j[1]; M[k + 4] = W * j[1] * j[2]; M[k + 5] = W * j[2] * j[2];
        for (let c = 0; c < 3; c++) g[next * 3 + c] = W * j[c] * e;
        next++;
      }
    });
    const alpha = field(C, M, g, this.q ?? 0.15);
    const face = new Float32Array(base.length);
    for (let i = 0; i < base.length; i += 3) {
      const x = base[i], y = base[i + 1], z = base[i + 2];
      face[i] = shaped[i] - x; face[i + 1] = shaped[i + 1] - y; face[i + 2] = shaped[i + 2] - z;
      if (human.base[i + 1] < 5.9) continue;
      const m = this.headMask(human.base, i) * smooth(-0.35, 0.35, human.base[i + 2]);
      if (!m) continue;
      let ax = 0, ay = 0, az = 0;
      for (let k = 0; k < C.length; k += 3) {
        const q = kernel((x - C[k]) ** 2 + (y - C[k + 1]) ** 2 + (z - C[k + 2]) ** 2);
        if (q > 1e-6) { ax += q * alpha[k]; ay += q * alpha[k + 1]; az += q * alpha[k + 2]; }
      }
      face[i] += ax * m; face[i + 1] += ay * m; face[i + 2] += az * m;
    }
    // The look on the face stays as in the front photo: a smile belongs to the person, and wiping it off distorts the mouth.
    this.expression(human, base, face, V.find((v) => v.front) ?? V[0]);
    // Real foreheads stand fuller than the base head, and the landmarks do not show it.
    const top = [0, 1, 2].map((c) => C[151 * 3 + c]);
    if (!real) for (const i of head.used) {
      const x = base[i * 3], y = base[i * 3 + 1] - top[1], z = base[i * 3 + 2] - top[2];
      if (z > -0.9) face[i * 3 + 2] += 0.045 * Math.exp(-((x / 0.5) ** 2) - (y > 0 ? (y / 0.55) ** 2 : (y / 0.28) ** 2)) * smooth(-0.9, -0.3, z);
    }
    this.seatEyes(human, base, face);
    V.forEach((v, i) => { views[i].camera = { R: v.R, t: v.t.slice(), f, mid }; views[i].smile = v.smile; views[i].jaw = v.jaw; views[i].spots = v.spots; });
    return { face, base, plain, error, coef };
  }

  // The offsets from the head that the body sliders make, which is what a twin keeps.
  over({ base, plain }, face) { return base === plain ? face : face.map((x, i) => x + base[i] - plain[i]); }

  // Looks at the head through the camera of each photo and moves the features until they lie where the photo has them.
  async liken(views, fit, human) {
    const { FaceMirror } = await import('./likeness.js');
    const before = human.face, result = { face: fit.face, base: fit.base }, use = views.filter((v) => v.side !== 'extra');
    const show = (face) => { human.face = this.over(fit, face); human.update(); };
    const mirror = new FaceMirror(human), gap = (e) => e.reduce((s, x) => s + (x.faces ? x.mean : 9) * (Math.abs(x.view.yaw) < 20 ? 1 : 0.5), 0);
    try {
      show(fit.face); await mirror.load();
      let errors = mirror.errors(this, use), best = gap(errors); fit.like = [best];
      for (let round = 0; round < (this.compare ?? 1); round++) {
        const face = this.match(result, human, this.compareAll ? errors : errors.filter((e) => Math.abs(e.view.yaw) < 20)); show(face);
        errors = mirror.errors(this, use); const now = gap(errors); fit.like.push(now);
        if (now > best) break;
        best = now; fit.face = face;
      }
    } finally { mirror.dispose(); human.face = before; human.update(); }
  }

  // Moves the features by what a look at the finished head still showed (see likeness.js), in the directions the photos can tell.
  match(result, human, errors) {
    const base = result.base, front = this.map.front, C = new Float64Array(LANDMARKS * 3), M = new Float64Array(LANDMARKS * 6), g = new Float64Array(LANDMARKS * 3), face = Float32Array.from(result.face);
    for (let i = 0; i < LANDMARKS; i++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) C[i * 3 + c] += front[i][3 + k] * base[front[i][k] * 3 + c];
    for (const { view, faces, du, ring } of errors) {
      if (!faces) continue;
      const { R, t, f, mid } = view.camera, { id, mix, w } = view.spots, ahead = Math.abs(view.yaw) < 20, open = view.jaw > 0.045 || (view.blend.jawOpen || 0) > 0.12, shut = Math.max(view.blend.eyeBlinkLeft || 0, view.blend.eyeBlinkRight || 0) > 0.45;
      id.forEach((i, n) => {
        if (this.inner && Math.hypot(C[i * 3] / 0.62, (C[i * 3 + 1] - C[4]) / 0.72) > 1) return;
        if (open && LIPS.has(i) || shut && LIDS.has(i)) return;
        const p = [0, 1, 2].map((c) => mix[n].reduce((s, [m, u]) => s + u * [0, 1, 2].reduce((a, k) => a + m[3 + k] * (base[m[k] * 3 + c] + face[m[k] * 3 + c]), 0), 0) - mid[c]);
        const x = R[0] * p[0] + R[1] * p[1] + R[2] * p[2] + t[0], y = R[3] * p[0] + R[4] * p[1] + R[5] * p[2] + t[1], d = -(R[6] * p[0] + R[7] * p[1] + R[8] * p[2] + t[2]);
        const W = Math.min(w[n], 2500) * (ahead ? 1 : 0.5) * (ring.has(i) ? (ahead ? 0.25 : 0) : 1); if (!W) return;
        for (let q = 0; q < 2; q++) {
          const s = d / f, e = clamp(du[i * 2 + q] * s, -0.07, 0.07), h = (q ? y : x) / d, j = [0, 1, 2].map((c) => R[q * 3 + c] + h * R[6 + c]), k = i * 6, V = W * Math.min(1, 0.05 / Math.max(Math.abs(e), 1e-6));
          M[k] += V * j[0] * j[0]; M[k + 1] += V * j[0] * j[1]; M[k + 2] += V * j[0] * j[2]; M[k + 3] += V * j[1] * j[1]; M[k + 4] += V * j[1] * j[2]; M[k + 5] += V * j[2] * j[2];
          for (let c = 0; c < 3; c++) g[i * 3 + c] += V * j[c] * e;
        }
      });
    }
    const alpha = field(C, M, g, this.mq ?? 0.5).map((a) => a * (this.mg ?? 0.5));
    for (let i = 0; i < base.length; i += 3) {
      if (human.base[i + 1] < 5.9) continue;
      const m = this.headMask(human.base, i) * smooth(-0.35, 0.35, human.base[i + 2]); if (!m) continue;
      for (let k = 0; k < C.length; k += 3) { const q = m * kernel((base[i] - C[k]) ** 2 + (base[i + 1] - C[k + 1]) ** 2 + (base[i + 2] - C[k + 2]) ** 2); if (q > 1e-6) { face[i] += q * alpha[k]; face[i + 1] += q * alpha[k + 1]; face[i + 2] += q * alpha[k + 2]; } }
    }
    this.seatEyes(human, base, face);
    return (result.face = face);
  }

  // The skin of the head as it now stands, with the way each point faces.
  headShape(human, base, mid) {
    const Q = human.assets.body.get('quads'), quads = this.headQuads ||= (() => { const o = []; for (let i = 0; i < Q.length; i += 4) if ([0, 1, 2, 3].every((k) => human.base[Q[i + k] * 3 + 1] > 6.35)) o.push(Q[i], Q[i + 1], Q[i + 2], Q[i + 3]); return Uint16Array.from(o); })();
    const used = this.headUsed ||= Uint16Array.from(new Set(quads));
    const P = new Float32Array(base.length), N = new Float32Array(base.length);
    return { P, N, used, quads, pose(axes, coef) {
      for (const i of used) for (let c = 0; c < 3; c++) P[i * 3 + c] = base[i * 3 + c] - mid[c];
      axes.forEach(({ d }, k) => { const q = coef[k]; if (q) for (const i of used) { const j = i * 3; P[j] += q * d[j]; P[j + 1] += q * d[j + 1]; P[j + 2] += q * d[j + 2]; } });
      N.fill(0);
      for (let i = 0; i < quads.length; i += 4) {
        const a = quads[i] * 3, b = quads[i + 1] * 3, c = quads[i + 2] * 3, d = quads[i + 3] * 3;
        const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[b], vy = P[d + 1] - P[b + 1], vz = P[d + 2] - P[b + 2];
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        for (const j of [a, b, c, d]) { N[j] += x; N[j + 1] += y; N[j + 2] += z; }
      }
      for (const i of used) { const j = i * 3, l = Math.hypot(N[j], N[j + 1], N[j + 2]) || 1; N[j] /= l; N[j + 1] /= l; N[j + 2] /= l; }
    } };
  }

  // Where the outline of the head meets the edge between skin and background in the photo.
  // Hair and clothes hide the true outline, so those stretches are skipped.
  outline(v, view, { P, N, used, quads }, f) {
    const { R, t } = v, face = this.facing ||= new Float32Array(P.length / 3), { w, h, cls } = view.mask, out = [];
    let D = 0;
    for (const i of used) {
      const j = i * 3, x = P[j], y = P[j + 1], z = P[j + 2];
      const c = [R[0] * x + R[1] * y + R[2] * z + t[0], R[3] * x + R[4] * y + R[5] * z + t[1], R[6] * x + R[7] * y + R[8] * z + t[2]];
      const nx = R[0] * N[j] + R[1] * N[j + 1] + R[2] * N[j + 2], ny = R[3] * N[j] + R[4] * N[j + 1] + R[5] * N[j + 2], nz = R[6] * N[j] + R[7] * N[j + 1] + R[8] * N[j + 2];
      face[i] = -(nx * c[0] + ny * c[1] + nz * c[2]) / Math.hypot(...c); D -= c[2] / used.length;
    }
    const read = (k, u, y) => { // smooth reading of one class
      const [a, b] = view.toImage(u, y), px = a * w - 0.5, py = b * h - 0.5, x0 = Math.floor(px), y0 = Math.floor(py);
      if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) return -1;
      const m = cls[k], i = y0 * w + x0, p = px - x0, q = py - y0;
      return (m[i] * (1 - p) + m[i + 1] * p) * (1 - q) + (m[i + w] * (1 - p) + m[i + w + 1] * p) * q;
    };
    const lip = v.jaw > 0.08 || v.smile > 0.7 ? this.map.front[14] : null, low = lip ? P[lip[0] * 3 + 1] : -99;
    for (let i = 0; i < quads.length; i += 4) for (let k = 0; k < 2; k++) { // two edges of each quad cover the mesh once
      const p = quads[i + k], q = quads[i + k + 1], fp = face[p], fq = face[q];
      if (fp > 0 === fq > 0) continue;
      const m = fp / (fp - fq), a = p * 3, b = q * 3, at = (S, c) => S[a + c] * (1 - m) + S[b + c] * m;
      const x = at(P, 0), y = at(P, 1), z = at(P, 2);
      if (y < low) continue;
      const nx = at(N, 0), ny = at(N, 1), nz = at(N, 2);
      let ax = R[0] * nx + R[1] * ny + R[2] * nz, ay = R[3] * nx + R[4] * ny + R[5] * nz; const l = Math.hypot(ax, ay); if (l < 0.5) continue; ax /= l; ay /= l;
      const d = -(R[6] * x + R[7] * y + R[8] * z + t[2]), u = f * (R[0] * x + R[1] * y + R[2] * z + t[0]) / d, g = f * (R[3] * x + R[4] * y + R[5] * z + t[1]) / d;
      const unit = f / D, step = 0.012; let hit = null, was = read(0, u - ax * 0.24 * unit, g - ay * 0.24 * unit);
      for (let s = -0.24 + step; s <= 0.24; s += step) {
        const now = read(0, u + ax * s * unit, g + ay * s * unit); if (now < 0) break;
        if (was >= 0 && was < 0.5 && now >= 0.5) { const e = s - step * (now - 0.5) / (now - was); if (hit === null || Math.abs(e) < Math.abs(hit)) hit = e; }
        was = now;
      }
      if (hit === null) continue;
      const near = (s, c) => read(c, u + ax * (hit + s) * unit, g + ay * (hit + s) * unit);
      if (near(-0.08, 3) + near(-0.08, 2) < 0.8 || near(0.08, 0) < 0.8) continue;
      if (near(-0.03, 1) + near(-0.03, 4) + near(0, 1) + near(0, 4) + near(0.04, 1) > 0.15) continue;
      out.push({ a, b, k: m, n2: [ax, ay], e: hit, x, y, z });
    }
    return out;
  }

  // The points of the base mesh that this view's landmarks sit on, for the angle of the view.
  anchors(view, base, axes, mid, human, all = false) {
    const { yaw: bins, views: rows, pair, front, depth } = this.map;
    const a = Math.min(Math.abs(view.yaw), bins[bins.length - 1]), flip = view.yaw < 0;
    let hi = bins.findIndex((b) => b >= a); if (hi < 1) hi = 1;
    const lo = hi - 1, k = (a - bins[lo]) / (bins[hi] - bins[lo]);
    const mirror = this.mirror(human);
    const pick = (row, i) => {
      const m = rows[row][flip ? pair[i] : i];
      return m && (flip ? [mirror[m[0]], mirror[m[1]], mirror[m[2]], m[3], m[4], m[5], m[6]] : m);
    };
    const id = [], mix = [], w = [];
    for (let i = 0; i < LANDMARKS; i++) {
      const p = pick(lo, i), q = pick(hi, i);
      if (!(k < 0.5 ? p : q)) continue;
      const parts = [];
      if (p) parts.push([p, q ? 1 - k : 1]);
      if (q) parts.push([q, p ? k : 1]);
      const sd = parts.reduce((s, [m, u]) => s + m[6] * u, 0) / 100;
      id.push(i); mix.push(parts); w.push(1 / (sd * sd + 0.012 * 0.012));
    }
    // The points of the face reader sit on known places of the skin, whichever way the head is turned.
    const seen = id.length, more = all ? view.more : null, lip = [];
    if (more) {
      const own = this.own ?? 0.4, lips = front[14][0]; for (let i = 0; i < seen; i++) w[i] *= own;
      more.points.forEach((p, n) => {
        const m = this.reader.map.points[n].slice(1), y = base[m[0] * 3 + 1], z = base[m[0] * 3 + 2]; if (y < 6.35 || m[6] >= 0 || Math.hypot(base[m[0] * 3] / 0.5, (y - base[lips * 3 + 1]) / (this.lipsToo ?? 0.3)) < 1) return; // the neck moves on its own, and the mouth is read better by the other marks
        const sd = p[3] * HEAD_WIDE + 0.012 + 0.05 * smooth(0.4, -0.4, z);
        lip[id.length] = m[6]; id.push(LANDMARKS + n); mix.push([[m, 1]]); w.push((this.extra ?? 1) / (sd * sd));
      });
    }
    const at = (src, i, c, centre) => { let s = 0; for (const [m, u] of mix[i]) s += u * (m[3] * src[m[0] * 3 + c] + m[4] * src[m[1] * 3 + c] + m[5] * src[m[2] * 3 + c]); return s - (centre ? mid[c] : 0); };
    const take = (src, centre) => { const o = new Float64Array(id.length * 3); for (let i = 0; i < id.length; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = at(src, i, c, centre); return o; };
    const smileD = this.smileD ||= (() => { const d = new Float32Array(base.length); human.add(d, 'units/caucasian/mouth-corner-puller', 1); return d; })();
    const P = take(base, true), n = id.length;
    // An opening jaw turns the chin and lower lip about a hinge near the ears.
    const lipY = P[id.indexOf(14) * 3 + 1], hinge = lipY + 0.75, lower = new Set([95, 88, 178, 87, 14, 317, 402, 318, 324, 146, 91, 181, 84, 17, 314, 405, 321, 375]);
    const upper = new Set([191, 80, 81, 82, 13, 312, 311, 310, 415, 185, 40, 39, 37, 0, 267, 269, 270, 409]);
    const Jw = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      const m = lower.has(id[i]) || lip[i] === 1 ? 1 : upper.has(id[i]) || lip[i] === 0 ? 0 : smooth(lipY + 0.05, lipY - 0.25, P[i * 3 + 1]);
      Jw[i * 3 + 1] = -m * (P[i * 3 + 2] + 0.75); Jw[i * 3 + 2] = m * (P[i * 3 + 1] - hinge);
    }
    const u = new Float64Array(n * 2), zObs = new Float64Array(n), zBias = new Float64Array(n), zUse = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (i >= seen) { const p = more.points[id[i] - LANDMARKS]; u[i * 2] = p[0]; u[i * 2 + 1] = p[1]; continue; } // no depth from these
      const j = id[i] * 3; u[i * 2] = view.obs[j]; u[i * 2 + 1] = view.obs[j + 1]; zObs[i] = view.obs[j + 2];
      zBias[i] = depth.bias[id[i]] || 0; zUse[i] = depth.bias[id[i]] !== null ? 1 : 0;
    }
    const B = axes.map((x) => take(x.d));
    const Bm = B.map((x) => { const m = [0, 0, 0]; for (let i = 0; i < seen * 3; i++) m[i % 3] += x[i] / seen; return m; });
    const smile0 = ((view.blend.mouthSmileLeft || 0) + (view.blend.mouthSmileRight || 0)) / 2 * 0.8, jaw0 = (view.blend.jawOpen || 0) * 0.35;
    return { spots: { id: id.slice(0, seen), mix: mix.slice(0, seen), w: w.slice(0, seen) }, id, mix, n, seen, P, B, Bm, S: take(smileD), J: Jw, u, zObs, zBias, zUse, w: w.map((x) => x), X: new Float64Array(n * 3), front: Math.abs(view.yaw) < 20, smile: smile0, smile0, jaw: jaw0, jaw0 };
  }

  // The matching point on the other half of the face.
  mirror(human) {
    if (this.mirrorOf) return this.mirrorOf;
    const P = human.base, grid = new Map(), key = (x, y, z) => `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 50)}`;
    for (let i = 0; i < P.length / 3; i++) { if (P[i * 3 + 1] < 5) continue; const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
    const out = new Int32Array(P.length / 3).map((_, i) => i);
    const need = new Set(this.map.views.flat().filter(Boolean).flatMap((m) => m.slice(0, 3)));
    for (const i of need) {
      const x = -P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let best = 1e9;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of grid.get(key(x + a * 0.02, y + b * 0.02, z + c * 0.02)) || []) {
        const d = (P[j * 3] - x) ** 2 + (P[j * 3 + 1] - y) ** 2 + (P[j * 3 + 2] - z) ** 2;
        if (d < best) { best = d; out[i] = j; }
      }
    }
    return (this.mirrorOf = out);
  }

  expression(human, base, face, { smile, jaw }) {
    smile = clamp(smile, -0.7, 1.2); jaw = clamp(jaw, 0, 0.4);
    if (jaw < 0.012) jaw = 0;
    const line = this.lipLine(human), P = human.base, S = this.smileD, sides = this.lipSides(human);
    let lipY = 0; { const m = this.map.front[14]; for (let k = 0; k < 3; k++) lipY += m[3 + k] * base[m[k] * 3 + 1]; }
    const lift = lipY - line.at(0), hinge = lipY + 0.75; let mz = 0; for (const m of this.map.front) for (let k = 0; k < 3; k++) mz += m[3 + k] * base[m[k] * 3 + 2] / LANDMARKS;
    for (let i = 0; i < face.length; i += 3) {
      if (P[i + 1] < 5.9) continue;
      const hold = this.headMask(P, i); if (!hold) continue;
      for (let c = 0; c < 3; c++) face[i + c] += smile * S[i + c];
      if (!jaw) continue;
      const y = base[i + 1], z = base[i + 2] - mz, wide = Math.max(0, Math.abs(P[i]) - line.half), away = smooth(lipY + 0.05, lipY - 0.25, y);
      const split = (sides[i / 3] || P[i + 1] - line.at(P[i])) < 0 ? 1 : 0, m = (split + (away - split) * smooth(0, 0.06, wide)) * hold * smooth(-0.9, -0.5, z);
      face[i + 1] -= jaw * m * (z + 0.75); face[i + 2] += jaw * m * (y - hinge);
    }
  }

  // How much too thick the lips came out, against the front photo. Only an open mouth is looked at.
  lipHeights(base, face, view) {
    const none = { up: 0, low: 0 };
    if (!view?.camera || !(view.jaw > 0.03 || view.blend.mouthSmileLeft > 0.5)) return none;
    const { R, t, f, mid } = view.camera, o = view.obs, at = (id) => {
      const m = this.map.front[id], p = [0, 1, 2].map((c) => [0, 1, 2].reduce((a, k) => a + m[3 + k] * (base[m[k] * 3 + c] + face[m[k] * 3 + c]), 0)), q = p.map((x, c) => x - mid[c]);
      return { y: p[1], u: (f * (R[3] * q[0] + R[4] * q[1] + R[5] * q[2] + t[1])) / -(R[6] * q[0] + R[7] * q[1] + R[8] * q[2] + t[2]) };
    };
    const over = (a, b) => { const A = at(a), B = at(b), is = Math.abs(A.u - B.u), was = Math.abs(o[a * 3 + 1] - o[b * 3 + 1]); return Math.abs(A.y - B.y) * (1 - clamp(was / Math.max(is, 1e-6), 0.5, 1)); };
    return { up: over(0, 13), low: over(17, 14) };
  }

  // Brings parted lips together. Teeth in a photo cannot be copied, and a closed, friendly mouth looks far more real.
  closeMouth(human, base, face, view) {
    const thin = this.lipHeights(base, face, view);
    const line = this.lipLine(human), rest = human.base, side = this.lipSides(human), end = line.half / 0.94, bins = 15;
    // the space between the lips, seen from the front, in strips from corner to corner
    const opening = (add) => {
      const up = new Float32Array(bins).fill(9), low = new Float32Array(bins).fill(-9), out = [];
      for (let i = 0; i < rest.length; i += 3) {
        if (!side[i / 3] || Math.abs(rest[i]) > end || rest[i + 2] < 1.42 - 0.9 * rest[i] ** 2 * 2 || Math.abs(rest[i + 1] - line.at(rest[i])) > 0.16) continue;
        const y = base[i + 1] + (add ? face[i + 1] : 0), k = Math.round((rest[i] / end + 1) / 2 * (bins - 1));
        for (let q = Math.max(0, k - 1); q <= Math.min(bins - 1, k + 1); q++) if (side[i / 3] > 0) up[q] = Math.min(up[q], y); else low[q] = Math.max(low[q], y);
      }
      for (let k = 0; k < bins; k++) out.push(up[k] < 9 && low[k] > -9 ? up[k] - low[k] : 0);
      return out;
    };
    const was = opening(false);
    if (Math.max(...opening(true).map((g, k) => (k && k < bins - 1 ? g - was[k] : 0))) < -0.02) return;
    for (let round = 0; round < 6; round++) {
      let gaps = opening(true).map((g, k) => (k && k < bins - 1 ? Math.max(0, g - was[k] + 0.034 * Math.min(1, k / 1.5, (bins - 1 - k) / 1.5)) : 0)); // pressed together a little
      for (let n = 0; n < 2; n++) gaps = gaps.map((g, k) => (k && k < bins - 1 ? Math.max(g, (gaps[k - 1] + 2 * g + gaps[k + 1]) / 4) : 0));
      const gap = (x) => { const u = (x / end + 1) / 2 * (bins - 1); if (u <= 0 || u >= bins - 1) return 0; const k = Math.floor(u); return gaps[k] + (gaps[k + 1] - gaps[k]) * (u - k); };
      for (let i = 0; i < face.length; i += 3) {
        const y = rest[i + 1]; if (y < 5.9 || y > 7.2 || rest[i + 2] < 0.5) continue;
        const g = gap(rest[i]); if (!g) continue;
        const d = y - line.at(rest[i]), s = side[i / 3] || Math.sign(d);
        face[i + 1] += s < 0 ? 0.68 * g * smooth(-0.62, -0.1, d) : -0.36 * g * smooth(0.3, 0.06, d);
      }
    }
    // Lips that were stretched over the teeth are as thin as in the photo.
    for (let i = 0; i < face.length; i += 3) {
      const y = rest[i + 1]; if (y < 5.9 || y > 7.2 || rest[i + 2] < 0.9 || Math.abs(rest[i]) > end) continue;
      const d = y - line.at(rest[i]), up = (side[i / 3] || Math.sign(d)) > 0, h = up ? 0.1 : 0.12, a = Math.abs(d) / h;
      face[i + 1] += (up ? -thin.up : thin.low) * (a < 1 ? a : smooth(3.6, 1, a)) * Math.sqrt(Math.max(0, 1 - (rest[i] / end) ** 2));
    }
  }

  // Which lip each point near the mouth belongs to: 1 upper, -1 lower. The way over the skin decides, because the lips overlap in height.
  lipSides(human) {
    if (this.sides) return this.sides;
    const Q = human.assets.body.get('quads'), pairs = [];
    for (let i = 0; i < Q.length; i += 4) for (let k = 0; k < 4; k++) pairs.push(Q[i + k], Q[i + (k + 1) % 4]);
    return (this.sides = this.sideOf(human, human.base, pairs));
  }

  sideOf(human, P, pairs) {
    const n = P.length / 3, near = (i) => P[i * 3 + 1] > 6.2 && P[i * 3 + 1] < 6.95 && P[i * 3 + 2] > 0.6 && Math.abs(P[i * 3]) < 0.45, next = new Map();
    for (let i = 0; i < pairs.length; i += 2) { const a = pairs[i], b = pairs[i + 1]; if (!near(a) || !near(b)) continue; const d = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); for (const [x, y] of [[a, b], [b, a]]) (next.get(x) ?? next.set(x, []).get(x)).push(y, d); }
    const reach = (ids) => {
      const far = new Float32Array(n).fill(9); let edge = [];
      for (const id of ids) { const m = this.map.front[id], at = [0, 1, 2].map((c) => m[3] * human.base[m[0] * 3 + c] + m[4] * human.base[m[1] * 3 + c] + m[5] * human.base[m[2] * 3 + c]); let best = -1, bd = 9; for (const i of next.keys()) { const d = Math.hypot(P[i * 3] - at[0], P[i * 3 + 1] - at[1], P[i * 3 + 2] - at[2]); if (d < bd) { bd = d; best = i; } } far[best] = 0; edge.push(best); }
      while (edge.length) { const more = []; for (const a of edge) { const L = next.get(a); for (let k = 0; k < L.length; k += 2) if (far[a] + L[k + 1] < far[L[k]] - 1e-5) { far[L[k]] = far[a] + L[k + 1]; more.push(L[k]); } } edge = more; }
      return far;
    };
    const up = reach([185, 40, 39, 37, 0, 267, 269, 270, 409]), low = reach([146, 91, 181, 84, 17, 314, 405, 321, 375]), out = new Int8Array(n);
    for (const i of next.keys()) if (Math.min(up[i], low[i]) < 8) out[i] = up[i] < low[i] ? 1 : -1;
    return out;
  }

  // The line where the lips meet on the plain head.
  lipLine(human) {
    const line = SEAM.map((i) => { const m = this.map.front[i]; return [0, 1].map((k) => m[3] * human.base[m[0] * 3 + k] + m[4] * human.base[m[1] * 3 + k] + m[5] * human.base[m[2] * 3 + k]); }).sort((a, b) => a[0] - b[0]);
    return { half: line[line.length - 1][0] * 0.96, at: (x) => { let k = 1; while (k < line.length - 1 && line[k][0] < x) k++; const [a, b] = [line[k - 1], line[k]]; return a[1] + (b[1] - a[1]) * clamp((x - a[0]) / (b[0] - a[0])); } };
  }

  // Moves each eyeball as one piece with its lids, then lays the lids back on the ball.
  seatEyes(human, base, face) {
    const ref = human.assets.items.get('HighPolyEyes.ref');
    const helpers = [...new Set(ref)];
    const ball = human.project('HighPolyEyes', base, true);
    const lids = { 1: [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398], [-1]: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246] };
    const bodyN = human.assets.body.info.bodyVertices;
    for (const side of [1, -1]) {
      const { c, r } = sphere(ball, side);
      const L = lids[side].map((i) => this.map.front[i]);
      const at = (src, m, k) => m[3] * src[m[0] * 3 + k] + m[4] * src[m[1] * 3 + k] + m[5] * src[m[2] * 3 + k];
      const n = L.length, a = [0, 0, 0], d = [0, 0, 0];
      for (const m of L) for (let k = 0; k < 3; k++) { a[k] += at(base, m, k) / n; d[k] += at(face, m, k) / n; }
      let num = 0, den = 0;
      for (const m of L) for (let k = 0; k < 2; k++) { const p = at(base, m, k) - a[k]; num += p * (p + at(face, m, k) - d[k]); den += p * p; }
      const s = clamp(1 + (num / den - 1) * 0.7, 0.88, 1.14); // eyeballs differ less in size than eye openings
      // keep the same gap between the lids and the ball as on the base head
      const q = [0, 1, 2].map((k) => a[k] + d[k] + s * (c[k] - a[k]));
      for (const i of helpers) if (base[i * 3] * side > 0) for (let k = 0; k < 3; k++) face[i * 3 + k] = q[k] + s * (base[i * 3 + k] - c[k]) - base[i * 3 + k];
      const own = new Set(helpers);
      for (let i = 0; i < base.length / 3; i++) {
        if (own.has(i)) continue;
        const dx = base[i * 3] - c[0], dy = base[i * 3 + 1] - c[1], dz = base[i * 3 + 2] - c[2];
        const was = Math.hypot(dx, dy, dz);
        if (was > r * 1.75 || (i >= bodyN && was > r * 1.4) || dz < -r * 0.2) continue;
        const hold = 1 - smooth(r * 1.12, r * 1.75, was);
        const x = base[i * 3] + face[i * 3] - q[0], y = base[i * 3 + 1] + face[i * 3 + 1] - q[1], z = base[i * 3 + 2] + face[i * 3 + 2] - q[2];
        const now = Math.hypot(x, y, z) || 1, to = now + (was * s - now) * hold, k = to / now - 1;
        face[i * 3] += x * k; face[i * 3 + 1] += y * k; face[i * 3 + 2] += z * k;
      }
    }
  }

  // How much higher or lower than on the average head the hair begins above the forehead, in decimetres.
  // The skin of the forehead is laid on the photo, and the place where hair takes over is looked up. Null when it cannot be seen.
  hairLine(v, fit, human) {
    const { R, t, f, mid } = v.camera, { w, h, cls } = v.mask, B = human.base, found = [];
    const rows = Array.from({ length: 26 }, () => [0, 0]);
    for (let i = 0; i < Math.min(B.length, fit.face.length) / 3; i++) {
      const y0 = B[i * 3 + 1]; if (y0 < 7.45 || y0 > 8.7 || B[i * 3 + 2] < 0.75 || Math.abs(B[i * 3]) > 0.34) continue;
      const [x, y, z] = [0, 1, 2].map((k) => fit.base[i * 3 + k] + fit.face[i * 3 + k] - mid[k]), d = -(R[6] * x + R[7] * y + R[8] * z + t[2]);
      const [a, b] = v.toImage(f * (R[0] * x + R[1] * y + R[2] * z + t[0]) / d, f * (R[3] * x + R[4] * y + R[5] * z + t[1]) / d), px = a * w | 0, py = b * h | 0;
      if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const row = Math.min(25, (y0 - 7.45) / 0.05 | 0); rows[row][0]++; rows[row][1] += cls[1][py * w + px]; found.push(y0);
    }
    if (found.length < 12) return null;
    let last = null; // from the brows up: the first row that is hair, between it and the last one of skin
    for (let k = 0; k < rows.length; k++) {
      if (!rows[k][0]) continue;
      const now = { y: 7.475 + k * 0.05, hair: rows[k][1] / rows[k][0] };
      if (now.hair > 0.5) return last ? { y: lerp(last.y, now.y, (0.5 - last.hair) / Math.max(1e-3, now.hair - last.hair)) } : { y: now.y };
      last = now;
    }
    return null;
  }

  // ---- the hairstyle of the list that comes nearest to the hair in the front photo
  hairShape(v, male) {
    const { width: W, height: H } = v.image, { w, h, cls } = v.mask, p = v.points, sx = w / W, sy = h / H;
    const top = p[10], chin = p[152], F = Math.hypot(chin[0] - top[0], chin[1] - top[1]), up = [(top[0] - chin[0]) / F, (top[1] - chin[1]) / F], right = [-up[1], up[0]];
    // a and b are in face heights: across from the middle of the face, and up from the chin
    const hair = (a, b) => {
      const x = (chin[0] + right[0] * a * F + up[0] * b * F) * sx | 0, y = (chin[1] + right[1] * a * F + up[1] * b * F) * sy | 0;
      return x < 0 || y < 0 || x >= w || y >= h ? 0 : cls[1][y * w + x];
    };
    const wide = Math.hypot(p[234][0] - p[454][0], p[234][1] - p[454][1]) / F / 2;
    const run = (at, from, to, step, enough) => { let last = from; for (let s = from; step > 0 ? s <= to : s >= to; s += step) if (at(s) > enough) last = s; return last; };
    const mean = (list) => list.reduce((s, x) => s + x, 0) / list.length, range = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
    const crown = run((b) => mean(range(-0.12, 0.12, 7).map((a) => hair(a, b))), 0.9, 1.9, 0.01, 0.45) - 1;
    const side = (s) => run((b) => mean(range(wide * 0.85, wide * 1.35, 9).map((a) => hair(a * s, b))), 0.8, -1.2, -0.02, 0.35);
    const low = Math.min(side(1), side(-1)); // how far the hair hangs beside the face; 0 is the chin
    const thick = mean([-1, 1].map((s) => mean(range(0.55, 0.85, 7).map((b) => run((a) => hair(a * s, b), wide, wide * 2.2, 0.01, 0.5) - wide))));
    const brow = Math.max(0.6, 1 - Math.hypot((p[105][0] + p[334][0]) / 2 - top[0], (p[105][1] + p[334][1]) / 2 - top[1]) / F);
    const fringe = mean(range(brow + 0.05, 0.97, 6).flatMap((b) => range(-wide * 0.55, wide * 0.55, 9).map((a) => hair(a, b))));
    const bald = crown < 0 && low > 0.4;
    let id;
    if (male) {
      if (bald) id = 'induction';
      else if (low < -0.15) id = 'long_m';
      else if (low < 0.3) id = fringe > 0.35 ? 'curtains_m' : 'wavy_m';
      else if (fringe > 0.5) id = crown > 0.36 ? 'fringe_m' : 'french';
      else id = crown < 0.27 ? 'buzz' : crown < 0.335 ? 'crew' : crown < 0.38 ? 'ivy' : crown < 0.46 ? 'side_part' : 'quiff';
    } else if (low > 0.45) id = bald ? 'induction' : fringe > 0.45 ? 'pony_fringe' : 'pony_low';
    else if (low > 0.02) id = fringe > 0.45 ? 'bob_fringe' : 'bob_chin';
    else if (low > -0.3) id = thick > 0.22 ? 'lob_wavy' : 'lob';
    else id = fringe > 0.45 ? 'fringe_long' : thick > 0.22 ? 'wavy_long' : 'straight';
    return { id: `hair_${id}`, crown, low, thick, fringe };
  }

  // ---- colours, read straight from the photo
  colours(views) {
    const v = views[0], g = v.image.getContext('2d', { willReadFrequently: true });
    const { width: W, height: H } = v.image, D = g.getImageData(0, 0, W, H).data, { w, h, cls } = v.mask;
    const classAt = (c, x, y) => cls[c][Math.min(h - 1, y / H * h | 0) * w + Math.min(w - 1, x / W * w | 0)];
    const hex = (c) => `#${c.map((x) => Math.round(clamp(x, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
    const middle = (list, lo, hi) => {
      const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
      list.sort((a, b) => lum(a) - lum(b));
      const part = list.slice(list.length * lo | 0, Math.max(list.length * lo + 1, list.length * hi) | 0);
      return [0, 1, 2].map((k) => part.reduce((s, c) => s + c[k], 0) / part.length);
    };
    const pick = (test, x0, y0, x1, y1, step) => {
      const out = [];
      for (let y = Math.max(0, y0 | 0); y < Math.min(H, y1); y += step) for (let x = Math.max(0, x0 | 0); x < Math.min(W, x1); x += step) {
        if (test(x, y)) { const i = (y * W + x) * 4; out.push([D[i], D[i + 1], D[i + 2]]); }
      }
      return out;
    };
    const p = v.points, size = v.pixels, step = Math.max(1, size / 200 | 0);
    // Both cheeks and the forehead, each with the same say, so a lamp on one side does not decide.
    const spots = [50, 280, 151, 101, 330, 205, 425].map((i) => pick((x, y) => classAt(3, x, y) > 0.7, p[i][0] - size * 0.05, p[i][1] - size * 0.05, p[i][0] + size * 0.05, p[i][1] + size * 0.05, step)).filter((s) => s.length);
    const patches = spots.map((s) => middle(s, 0.25, 0.75));
    const skin = patches.length ? middle(patches, 0.1, 0.6) : [190, 145, 120];
    // A light that burns the skin out also lays a pale veil over the rest of it. Then the color comes from the places the camera
    // could still measure, less as much white as it takes to give them the least color that skin has.
    const burnt = spots.reduce((s, list) => s + list.filter((c) => c[0] > 243 && c[1] > 190).length / list.length, 0) / Math.max(1, spots.length);
    let real = skin;
    if (burnt > 0.04) {
      const [r, g, b] = middle(spots.flat(), 0.12, 0.42).map((x) => toLinear(x / 255)), veil = clamp((1.9 * g - r) / 0.9, 0, Math.min(g * 0.3, b * 0.4));
      real = [r, g, b].map((x, k) => lerp(skin[k], 255 * toDisplay(x - veil), smooth(0.04, 0.2, burnt)));
    }
    const hair = pick((x, y) => classAt(1, x, y) > 0.85 && y < p[1][1], 0, 0, W, H, step * 2);
    const brow = [70, 63, 105, 66, 107, 336, 296, 334, 293, 300].flatMap((i) => pick(() => true, p[i][0] - size * 0.02, p[i][1], p[i][0] + size * 0.02, p[i][1] + size * 0.05, step));
    const iris = [];
    for (const [c, rim, top, bottom] of [[468, [469, 470, 471, 472], 159, 145], [473, [474, 475, 476, 477], 386, 374]]) {
      const o = p[c]; if (!o) continue;
      const r = rim.reduce((s, i) => s + Math.hypot(p[i][0] - o[0], p[i][1] - o[1]), 0) / 4;
      iris.push(...pick((x, y) => { const q = Math.hypot(x - o[0], y - o[1]) / r; return q > 0.45 && q < 0.85 && y > p[top][1] + r * 0.25 && y < p[bottom][1] - r * 0.1; }, o[0] - r, o[1] - r, o[0] + r, o[1] + r, 1));
    }
    const cast = this.lightColour({ D, W, H, p, size, classAt, step }).map((v) => v ** 0.25); // a twin is held against the photo, so nearly all of its tint stays
    { // redder or yellower than skin ever is: that part can only be the lamp
      const s = skin.map((x, k) => Math.log(Math.max(0.003, toLinear(x / 255)) / cast[k])), r = s[0] - s[1], b = s[2] - s[1];
      if (r > 0.74) cast[0] *= Math.exp((r - 0.74) * 0.35);
      if (b < -0.8) cast[2] *= Math.exp((b + 0.8) * 0.35);
    }
    // a photo taken in poor light is lifted to a normal exposure, by the brightest things in it
    const bright = []; for (let i = 0; i < D.length; i += 4 * 97) bright.push(Math.max(D[i], D[i + 1], D[i + 2])); bright.sort((a, b) => a - b);
    const lift = v.developed && this.light?.lift > 1.04 ? 1 : clamp(0.72 / toLinear(bright[bright.length * 0.985 | 0] / 255), 1, 1.6);
    const fix = (c) => c.map((x, k) => 255 * toDisplay(Math.min(1, toLinear(x / 255) * lift / cast[k])));
    // Hair runs from black over brown and red to white; violet and green in a dark photo come from the camera.
    const natural = ([r, g, b]) => { const l = r * 0.3 + g * 0.59 + b * 0.11, R = clamp(r, l * 1.02, l * 1.9), B = clamp(b, l * 0.35, l * 0.97); const G = clamp((l - R * 0.3 - B * 0.11) / 0.59, B, R * 0.92); return [R, G, Math.min(B, G * 0.94)]; };
    // Black hair shines grey under a lamp, so hair without a color of its own is taken as darker than it looks beside the skin.
    const black = (c) => { const l = luminance(c.map((x) => toLinear(x / 255))), s = luminance(fix(skin).map((x) => toLinear(x / 255))), k = lerp(0.2, 1, smooth(0.4, 1, l / s)), own = smooth(1.5, 2.1, c[0] / Math.max(c[2], 1)), deep = lerp(Math.min(1, 0.010 / Math.max(l * k, 1e-4)), 1, smooth(0.45, 0.75, l / s)), to = lerp(k * deep, 1, own); return c.map((x) => 255 * toDisplay(toLinear(x / 255) * to)); }; // haze and a bright wall lift black to grey
    return {
      tone: skin.map((x) => toLinear(x / 255)), // as it is in the photo
      skinColor: hex(fix(real)),
      hairColor: hair.length > 60 ? hex(black(natural(fix(middle(hair, 0.05, 0.38))))) : null,
      browColor: hex(natural(fix(middle(brow, 0.05, 0.35))).map((x) => x * 0.6)),
      irisColor: iris.length > 12 ? hex(this.irisOf(fix(middle(iris, 0.2, 0.7)), fix(skin), v)) : null,
      cast,
    };
  }

  // Dark eyes mirror the room, so in a small, dark or spectacled photo they look grey or green. Only clear color counts as light eyes.
  irisOf(c, skin, v) {
    const l = luminance(c.map((x) => toLinear(x / 255))), s = luminance(skin.map((x) => toLinear(x / 255)));
    const light = smooth(0.22, 0.5, l / s) * smooth(220, 420, v.seen) * smooth(0.12, 0.3, s) * (v.glasses ? 0.2 : 1);
    const depth = clamp(l / 0.06, 0.6, 1.1), brown = [58, 35, 22].map((x) => 255 * toDisplay(toLinear(x / 255) * depth));
    const warm = c[0] > c[1] * 1.08 && c[1] > c[2] * 1.05; // already brown
    const k = warm ? Math.max(light, 0.35) : light;
    return c.map((x, i) => x * k + brown[i] * (1 - k));
  }

  // The colour of the light in the photo, as red, green and blue factors around one. Phones correct most of it
  // themselves, so only clear evidence moves this far from white: the whites of the eyes, then grey things behind.
  lightColour({ D, W, H, p, size, classAt, step }) {
    const est = [0, 0], trust = [1 / 0.11 ** 2, 1 / 0.11 ** 2]; // log red/green and log blue/green
    const add = (list, centre, sd) => {
      if (list.length < 25) return;
      const mid = [0, 1].map((k) => { const v = list.map((c) => c[k]).sort((a, b) => a - b); return v[v.length >> 1]; });
      const wide = Math.abs(mid[0] - centre[0]) > 0.9 || Math.abs(mid[1] - centre[1]) > 1.5 ? 2.5 : 1;
      mid.forEach((m, k) => { const w = 1 / (sd * wide) ** 2; est[k] += w * (m - centre[k]); trust[k] += w; });
    };
    const chroma = (x, y) => { const i = (Math.round(y) * W + Math.round(x)) * 4, c = [0, 1, 2].map((k) => Math.max(0.002, toLinear(D[i + k] / 255))); return [Math.log(c[0] / c[1]), Math.log(c[2] / c[1]), 0.21 * c[0] + 0.72 * c[1] + 0.07 * c[2], Math.max(D[i], D[i + 1], D[i + 2])]; };
    const white = [];
    for (const [c, ring, a, b, up, down] of [[468, 469, 33, 133, 159, 145], [473, 474, 263, 362, 386, 374]]) {
      const o = p[c]; if (!o || Math.abs(p[up][1] - p[down][1]) < size * 0.025) continue;
      const r = Math.hypot(p[ring][0] - o[0], p[ring][1] - o[1]), all = [];
      for (const end of [a, b]) for (let t = 0; t <= 1; t += 0.04) for (let v = -0.35; v <= 0.36; v += 0.1) {
        const x = o[0] + (p[end][0] - o[0]) * t, y = o[1] + (p[end][1] - o[1]) * t + v * r, far = Math.hypot(x - o[0], y - o[1]);
        if (far < r * 1.25 || t > 0.82 || x < 0 || y < 0 || x >= W || y >= H) continue;
        all.push(chroma(x, y));
      }
      all.sort((m, n) => n[2] - m[2]); // the bright part is the white, the dark part is lashes and lid
      white.push(...all.slice(all.length * 0.05 | 0, all.length * 0.45 | 0).filter((q) => q[3] < 252));
    }
    if (size > 160) add(white, [0.21, -0.17], 0.12);
    // Skin of any depth is redder than green and greener than blue, within wide limits.
    const cheek = []; for (const i of [50, 280, 101, 330]) for (let k = 0; k < 9; k++) { const x = p[i][0] + (k % 3 - 1) * size * 0.02, y = p[i][1] + ((k / 3 | 0) - 1) * size * 0.02; if (x >= 0 && y >= 0 && x < W && y < H) cheek.push(chroma(x, y)); }
    add(cheek, [0.68, -0.5], 0.27);
    const grey = [];
    for (let y = 0; y < H; y += step * 3) for (let x = 0; x < W; x += step * 3) if (classAt(0, x, y) > 0.85) { const c = chroma(x, y); if (c[2] > 0.08 && c[3] < 250) grey.push(c); }
    if (grey.length > 200) { const spread = Math.sqrt(grey.reduce((s, c) => s + c[0] ** 2 + c[1] ** 2, 0) / grey.length); if (spread < 0.55) add(grey, [0, 0], 0.16 + spread * 0.4); }
    const [r, b] = [clamp(est[0] / trust[0], -0.45, 0.45), clamp(est[1] / trust[1], -0.7, 0.7)], c = [Math.exp(r), 1, Math.exp(b)];
    const lum = 0.21 * c[0] + 0.72 + 0.07 * c[2];
    return c.map((v) => v / lum);
  }

  // ---- where every point of the skin falls in every photo
  makeLayer(views, fit, human) {
    const points = Float32Array.from(fit.base); for (let i = 0; i < points.length; i++) points[i] += fit.face[i];
    const fine = human.refine(points, new Float32Array(human.fine.length));
    const tri = human.skinTri, vertex = human.skinVertex, nF = fine.length / 3;
    const nrm = faceNormals(fine, tri, vertex);
    const rest = human.refine(human.base, new Float32Array(fine.length)), headTri = [];
    for (let t = 0; t < tri.length; t += 3) if (rest[vertex[tri[t]] * 3 + 1] > 6.2) headTri.push(vertex[tri[t]], vertex[tri[t + 1]], vertex[tri[t + 2]]);
    const used = [...new Set(headTri)];
    const seam = this.lipLine(human);
    const pairs = []; for (let i = 0; i < headTri.length; i += 3) pairs.push(headTri[i], headTri[i + 1], headTri[i + 1], headTri[i + 2], headTri[i + 2], headTri[i]);
    const side = this.sideOf(human, rest, pairs);
    const out = [];
    for (const v of views) {
      const { R, t, f, mid } = v.camera;
      const proj = (x, y, z) => {
        x -= mid[0]; y -= mid[1]; z -= mid[2];
        const d = -(R[6] * x + R[7] * y + R[8] * z + t[2]);
        return [f * (R[0] * x + R[1] * y + R[2] * z + t[0]) / d, f * (R[3] * x + R[4] * y + R[5] * z + t[1]) / d, d];
      };
      // Bend the picture so that every seen landmark lands exactly on its place on the head.
      const row = this.anchors(v, points, [], mid, human);
      const n = row.n, src = new Float64Array(n * 2), off = new Float64Array(n * 2), sd = new Float64Array(n);
      let unit = 0;
      for (let i = 0; i < n; i++) {
        const q = proj(row.P[i * 3] + mid[0], row.P[i * 3 + 1] + mid[1], row.P[i * 3 + 2] + mid[2]);
        src[i * 2] = q[0]; src[i * 2 + 1] = q[1]; off[i * 2] = row.u[i * 2] - q[0]; off[i * 2 + 1] = row.u[i * 2 + 1] - q[1]; unit += f / q[2] / n; sd[i] = 1 / row.w[i];
      }
      // The two lips bend apart, so that teeth in an open mouth are left out.
      const without = (set) => { const keep = row.id.map((id, i) => (set.includes(id) ? -1 : i)).filter((i) => i >= 0); return bend(Float64Array.from(keep.flatMap((i) => [src[i * 2], src[i * 2 + 1]])), Float64Array.from(keep.flatMap((i) => [off[i * 2], off[i * 2 + 1]])), Float64Array.from(keep, (i) => sd[i]), unit); };
      const warpUp = without(LOWER_LIP), warpDown = without(UPPER_LIP);
      const warp = (i, x, y) => {
        const px = rest[i * 3], py = rest[i * 3 + 1];
        const out = Math.max(0, Math.abs(px) - seam.half), wide = 0.004 + out * 1.2;
        const k = side[i] && !out ? (side[i] > 0 ? 1 : 0) : smooth(-wide, wide, py - seam.at(px));
        if (k >= 1) return warpUp(x, y); if (k <= 0) return warpDown(x, y);
        const a = warpUp(x, y), b = warpDown(x, y); return [a[0] * k + b[0] * (1 - k), a[1] * k + b[1] * (1 - k)];
      };
      // Neither lip takes its color from between the lips.
      const inner = (ids) => ids.map((i) => [v.obs[i * 3], v.obs[i * 3 + 1]]).sort((a, b) => a[0] - b[0]);
      const rims = [inner([78, ...UPPER_LIP, 308]), inner([78, ...LOWER_LIP, 308])];
      const rim = (L, x) => { if (x <= L[0][0] || x >= L[L.length - 1][0]) return null; let k = 1; while (L[k][0] < x) k++; const [a, b] = [L[k - 1], L[k]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0] || 1); };
      const keepOut = (i, x, y) => {
        const d = rest[i * 3 + 1] - seam.at(rest[i * 3]); if (Math.abs(d) > 0.2 || Math.abs(rest[i * 3]) > seam.half) return y;
        const a = rim(rims[0], x), b = rim(rims[1], x); if (a === null || b === null || (a - b) / unit < 0.012) return y;
        const edge = 0.036 * unit * Math.min(1, (a - b) / unit / 0.05);
        return (side[i] || d) > 0 ? Math.max(y, a + edge) : Math.min(y, b - edge);
      };
      const seen = visible(fine, headTri, proj, used, nF);
      const eye = [-R[6] * t[2] - R[0] * t[0] - R[3] * t[1] + mid[0], -R[7] * t[2] - R[1] * t[0] - R[4] * t[1] + mid[1], -R[8] * t[2] - R[2] * t[0] - R[5] * t[1] + mid[2]];
      const uv = new Float32Array(nF * 2).fill(-1), weight = new Float32Array(nF);
      for (const i of used) {
        const x = fine[i * 3], y = fine[i * 3 + 1], z = fine[i * 3 + 2];
        const q = proj(x, y, z), b = warp(i, q[0], q[1]);
        const p = v.toImage(q[0] + b[0], keepOut(i, q[0] + b[0], q[1] + b[1])); uv[i * 2] = p[0]; uv[i * 2 + 1] = p[1];
        const ex = eye[0] - x, ey = eye[1] - y, ez = eye[2] - z;
        const facing = (nrm[i * 3] * ex + nrm[i * 3 + 1] * ey + nrm[i * 3 + 2] * ez) / Math.hypot(ex, ey, ez);
        weight[i] = seen[i] * smooth(0.12, 0.75, facing);
      }
      relax(weight, headTri, 3);
      const mask = this.skinMask(v);
      out.push({ image: v.image, mask, uv, weight, light: lightOn(v.image, mask, uv, weight, nrm, used), yaw: v.yaw });
    }
    return { views: out, vertices: nF };
  }

  // Face skin, plus the beard, without hair, glasses or background. 0..1 in a small grid.
  skinMask(v) {
    const { w, h, cls } = v.mask, W = v.image.width, H = v.image.height;
    const p = v.points, k = [w / W, h / H];
    const oval = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
    const beard = document.createElement('canvas'); beard.width = w; beard.height = h;
    const g = beard.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.beginPath(); oval.forEach((i, n) => g[n ? 'lineTo' : 'moveTo'](p[i][0] * k[0], p[i][1] * k[1])); g.fill();
    const inside = g.getImageData(0, 0, w, h).data;
    const from = (p[1][1] * 0.6 + p[2][1] * 0.4) * k[1];
    const brow = Math.min(p[105][1], p[334][1]) * k[1] - h * 0.02, eyes = p[168][1] * k[1];
    const out = new Float32Array(w * h);
    for (let i = 0; i < out.length; i++) {
      const y = i / w | 0;
      let m = cls[3][i];
      if (inside[i * 4 + 3] > 128 && (y > from || (y > brow && y < eyes))) m = Math.max(m, cls[1][i] * 0.98); // beard and thick eyebrows
      out[i] = smooth(0.45, 0.85, m);
    }
    return { w, h, data: shrink(out, w, h, 2) };
  }
}

// ---------------------------------------------------------------- maths

const kernel = (d2) => 0.0016 * Math.exp(-d2 / 0.18) + 0.0004 * Math.exp(-d2 / 0.02);

// Solves for the offset field by conjugate gradients: (K + M^-1) a = M^-1 g for each landmark's 3x3 information M.
function field(C, M, g, q) {
  const n = C.length / 3, K = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) K[i * n + j] = K[j * n + i] = kernel((C[i * 3] - C[j * 3]) ** 2 + (C[i * 3 + 1] - C[j * 3 + 1]) ** 2 + (C[i * 3 + 2] - C[j * 3 + 2]) ** 2);
  const inv = new Float64Array(n * 9), b = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    let [a, c, d, e, h, k] = M.subarray(i * 6, i * 6 + 6); a = a * q + 4; e = e * q + 4; k = k * q + 4; c *= q; d *= q; h *= q;
    const A = e * k - h * h, B = d * h - c * k, D = c * h - d * e, det = a * A + c * B + d * D;
    const m = [A, B, D, B, a * k - d * d, c * d - a * h, D, c * d - a * h, a * e - c * c].map((x) => x / det);
    inv.set(m, i * 9);
    for (let r = 0; r < 3; r++) b[i * 3 + r] = q * (m[r * 3] * g[i * 3] + m[r * 3 + 1] * g[i * 3 + 1] + m[r * 3 + 2] * g[i * 3 + 2]);
  }
  const apply = (x) => {
    const y = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      let a = 0, c = 0, d = 0;
      for (let j = 0, o = i * n; j < n; j++) { const k = K[o + j]; a += k * x[j * 3]; c += k * x[j * 3 + 1]; d += k * x[j * 3 + 2]; }
      const m = i * 9, p = x[i * 3], q = x[i * 3 + 1], r = x[i * 3 + 2];
      y[i * 3] = a + inv[m] * p + inv[m + 1] * q + inv[m + 2] * r;
      y[i * 3 + 1] = c + inv[m + 3] * p + inv[m + 4] * q + inv[m + 5] * r;
      y[i * 3 + 2] = d + inv[m + 6] * p + inv[m + 7] * q + inv[m + 8] * r;
    }
    return y;
  };
  const pre = b.map((_, i) => 1 / (K[0] + inv[(i / 3 | 0) * 9 + (i % 3) * 4]));
  const x = new Float64Array(n * 3), r = b.slice(), z = r.map((v, i) => v * pre[i]), p = z.slice();
  let rz = r.reduce((s, v, i) => s + v * z[i], 0); const stop = rz * 1e-8;
  for (let it = 0; it < 150 && rz > stop; it++) {
    const Ap = apply(p); let pAp = 0; for (let i = 0; i < p.length; i++) pAp += p[i] * Ap[i];
    const a = rz / pAp; let next = 0;
    for (let i = 0; i < x.length; i++) { x[i] += a * p[i]; r[i] -= a * Ap[i]; z[i] = r[i] * pre[i]; next += r[i] * z[i]; }
    for (let i = 0; i < p.length; i++) p[i] = z[i] + next / rz * p[i];
    rz = next;
  }
  return x;
}

// A smooth 2D bend through the landmark offsets.
function bend(src, off, sd, unit) {
  const n = sd.length, k = (d2) => Math.exp(-d2 / (0.02 * unit * unit)) * 0.4 + Math.exp(-d2 / (0.2 * unit * unit));
  const A = new Float64Array(n * n);
  for (let i = 0; i < n; i++) { for (let j = 0; j <= i; j++) A[i * n + j] = k((src[i * 2] - src[j * 2]) ** 2 + (src[i * 2 + 1] - src[j * 2 + 1]) ** 2); A[i * n + i] += 0.02 + sd[i] * 60; }
  const L = factor(A, n);
  const ax = back(L, Float64Array.from({ length: n }, (_, i) => off[i * 2]), n), ay = back(L, Float64Array.from({ length: n }, (_, i) => off[i * 2 + 1]), n);
  return (x, y) => { let a = 0, b = 0; for (let i = 0; i < n; i++) { const q = k((x - src[i * 2]) ** 2 + (y - src[i * 2 + 1]) ** 2); a += q * ax[i]; b += q * ay[i]; } return [a, b]; };
}

function factor(A, n) {
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i * n + j]; const a = i * n, b = j * n;
    for (let k = 0; k < j; k++) s -= A[a + k] * A[b + k];
    A[a + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / A[b + j];
  }
  return A;
}
function back(L, b, n) {
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * b[k]; b[i] = s / L[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * b[k]; b[i] = s / L[i * n + i]; }
  return b;
}
const solve = (A, b, n) => back(factor(A, n), b, n);

function turn(w, R) {
  const a = Math.hypot(...w); if (a < 1e-12) return R;
  const [x, y, z] = w.map((v) => v / a), c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  const Q = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
  const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(Q[i * 3] * R[j] + Q[i * 3 + 1] * R[3 + j] + Q[i * 3 + 2] * R[6 + j]);
  return o;
}

// First guess of the camera: the best straight-line map from the average head to the picture.
function startCamera(v, f) {
  const A = new Float64Array(16), bx = new Float64Array(4), by = new Float64Array(4);
  for (let i = 0; i < v.n; i++) {
    const p = [v.P[i * 3], v.P[i * 3 + 1], v.P[i * 3 + 2], 1];
    for (let r = 0; r < 4; r++) { for (let c = 0; c < 4; c++) A[r * 4 + c] += p[r] * p[c]; bx[r] += p[r] * v.u[i * 2]; by[r] += p[r] * v.u[i * 2 + 1]; }
  }
  const L = factor(A, 4), x = back(L, bx, 4), y = back(L, by, 4);
  const s1 = Math.hypot(x[0], x[1], x[2]), s2 = Math.hypot(y[0], y[1], y[2]), s = (s1 + s2) / 2;
  const a = [x[0] / s1, x[1] / s1, x[2] / s1]; let b = [y[0] / s2, y[1] / s2, y[2] / s2];
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; b = b.map((q, i) => q - dot * a[i]); const l = Math.hypot(...b); b = b.map((q) => q / l);
  v.R = [...a, ...b, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  v.t = [x[3] / s, y[3] / s, -f / s];
}

function sphere(points, side) {
  // Uses the back and sides of the ball, because the front bulges.
  let P = []; for (let i = 0; i < points.length; i += 3) if (points[i] * side > 0) P.push([points[i], points[i + 1], points[i + 2]]);
  const z0 = Math.min(...P.map((p) => p[2])), z1 = Math.max(...P.map((p) => p[2]));
  P = P.filter((p) => p[2] < z0 + (z1 - z0) * 0.75);
  const o = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length);
  const A = new Float64Array(16), b = new Float64Array(4);
  for (const p of P) { const q = [p[0] - o[0], p[1] - o[1], p[2] - o[2], 1], d = q[0] ** 2 + q[1] ** 2 + q[2] ** 2; for (let r = 0; r < 4; r++) { for (let c = 0; c < 4; c++) A[r * 4 + c] += q[r] * q[c]; b[r] += q[r] * d; } }
  const x = solve(A, b, 4), c = [x[0] / 2, x[1] / 2, x[2] / 2];
  return { r: Math.sqrt(x[3] + c[0] ** 2 + c[1] ** 2 + c[2] ** 2), c: c.map((v, k) => v + o[k]) };
}

function faceNormals(P, tri, vertex) {
  const n = new Float32Array(P.length);
  for (let t = 0; t < tri.length; t += 3) {
    const a = vertex[tri[t]] * 3, b = vertex[tri[t + 1]] * 3, c = vertex[tri[t + 2]] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i] += x; n[i + 1] += y; n[i + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

// Which points the camera can see, from a small depth picture of the head.
function visible(P, tri, proj, used, count) {
  const S = 256, depth = new Float32Array(S * S).fill(1e9), q = new Float32Array(count * 3);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const i of used) { const p = proj(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); q.set(p, i * 3); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const k = (S - 4) / Math.max(x1 - x0, y1 - y0);
  for (const i of used) { q[i * 3] = (q[i * 3] - x0) * k + 2; q[i * 3 + 1] = (q[i * 3 + 1] - y0) * k + 2; }
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
    const area = (q[b] - q[a]) * (q[c + 1] - q[a + 1]) - (q[c] - q[a]) * (q[b + 1] - q[a + 1]); if (Math.abs(area) < 1e-9) continue;
    const X0 = Math.floor(Math.min(q[a], q[b], q[c])), X1 = Math.ceil(Math.max(q[a], q[b], q[c])), Y0 = Math.floor(Math.min(q[a + 1], q[b + 1], q[c + 1])), Y1 = Math.ceil(Math.max(q[a + 1], q[b + 1], q[c + 1]));
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      const u = ((q[b] - x) * (q[c + 1] - y) - (q[c] - x) * (q[b + 1] - y)) / area, v = ((q[c] - x) * (q[a + 1] - y) - (q[a] - x) * (q[c + 1] - y)) / area, w = 1 - u - v;
      if (u < -0.01 || v < -0.01 || w < -0.01) continue;
      const d = u * q[a + 2] + v * q[b + 2] + w * q[c + 2]; if (d < depth[y * S + x]) depth[y * S + x] = d;
    }
  }
  const out = new Float32Array(count);
  for (const i of used) {
    const x = Math.round(q[i * 3]), y = Math.round(q[i * 3 + 1]);
    out[i] = 1 - smooth(0.06, 0.16, q[i * 3 + 2] - depth[y * S + x]);
  }
  return out;
}

function relax(w, tri, times) {
  for (let k = 0; k < times; k++) {
    const s = new Float32Array(w.length), n = new Float32Array(w.length);
    for (let t = 0; t < tri.length; t += 3) { const m = (w[tri[t]] + w[tri[t + 1]] + w[tri[t + 2]]) / 3; for (let c = 0; c < 3; c++) { s[tri[t + c]] += m; n[tri[t + c]]++; } }
    for (let i = 0; i < w.length; i++) if (n[i]) w[i] = Math.min(w[i], s[i] / n[i]);
  }
}

function shrink(m, w, h, r) {
  let a = m;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(a.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 1; for (let k = -r; k <= r; k++) v = Math.min(v, a[clamp(y + dy * k, 0, h - 1) * w + clamp(x + dx * k, 0, w - 1)]); b[y * w + x] = v; }
    a = b;
  }
  return a;
}

// How brightly each point is lit, from the way brightness changes with the direction the skin faces.
function lightOn(image, mask, uv, weight, nrm, used) {
  const { width: W, height: H } = image, S = 160, c = document.createElement('canvas'); c.width = S; c.height = Math.round(S * H / W);
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, c.width, c.height);
  const D = g.getImageData(0, 0, c.width, c.height).data, lin = (v) => ((v / 255 + 0.055) / 1.055) ** 2.4;
  const terms = (i) => { const x = nrm[i * 3], y = nrm[i * 3 + 1], z = nrm[i * 3 + 2]; return [1, x, y, z, x * y, y * z, x * z, x * x - y * y, 3 * z * z - 1]; };
  const rows = [];
  for (const i of used) {
    const u = uv[i * 2], v = uv[i * 2 + 1]; if (!(u > 0 && u < 1 && v > 0 && v < 1)) continue;
    const w = weight[i] * mask.data[Math.min(mask.h - 1, v * mask.h | 0) * mask.w + Math.min(mask.w - 1, u * mask.w | 0)]; if (w < 0.1) continue;
    const p = (Math.min(c.height - 1, v * c.height | 0) * S + Math.min(S - 1, u * S | 0)) * 4;
    rows.push([terms(i), 0.21 * lin(D[p]) + 0.72 * lin(D[p + 1]) + 0.07 * lin(D[p + 2]), w]);
  }
  const out = new Float32Array(weight.length).fill(1);
  if (rows.length < 200) return out;
  const mean = rows.reduce((s, r) => s + r[1] * r[2], 0) / rows.reduce((s, r) => s + r[2], 0), n = 9;
  const x = new Float64Array(n); x[0] = mean;
  for (let it = 0; it < 12; it++) { // darker spots such as brows, lips and beard are left out step by step
    const A = new Float64Array(n * n), b = new Float64Array(n);
    for (const [t, y, w] of rows) {
      const e = (y - t.reduce((s, q, k) => s + q * x[k], 0)) / mean, q = w / (1 + (e / (e < 0 ? 0.12 : 0.25)) ** 2);
      for (let a = 0; a < n; a++) { b[a] += q * t[a] * y; for (let d = 0; d < n; d++) A[a * n + d] += q * t[a] * t[d]; }
    }
    for (let a = 1; a < n; a++) A[a * n + a] += rows.length * (a < 4 ? 0.002 : 0.01);
    x.set(solve(A, b, n));
  }
  for (const i of used) out[i] = clamp(terms(i).reduce((s, q, k) => s + q * x[k], 0) / mean, 0.22, 2.5);
  return out;
}
