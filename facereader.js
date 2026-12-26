// Reads 624 exact points of the skin of the head from a photo, with how sure it is of each one.
// The points belong to Google's GNM head (GNM Landmarks Regressor, Apache 2.0), so they need no guess about where they lie on the 3D head.
// Runs in the browser, like everything else. The photo stays here.
import { loadBytes, loadJson } from './net.js';

const HERE = new URL('vendor/litert/', import.meta.url).href;
const S = 448;

export async function createFaceReader() {
  const [lite, one, two, map] = await Promise.all([
    import('./vendor/litert/litert.js'),
    loadBytes(`${HERE}face_points.0.bin`), loadBytes(`${HERE}face_points.1.bin`), // in two parts, since many web hosts take files up to 25 MB
    loadJson(new URL('assets/face_points.json', import.meta.url)),
  ]);
  await lite.loadLiteRt(`${HERE}litert_wasm_compat_internal.js`);
  const bytes = new Uint8Array(one.byteLength + two.byteLength); bytes.set(new Uint8Array(one)); bytes.set(new Uint8Array(two), one.byteLength);
  const model = await lite.loadAndCompile(bytes, { accelerator: 'wasm' });
  return new FaceReader(lite, model, map);
}

class FaceReader {
  constructor(lite, model, map) { Object.assign(this, { lite, model, map }); }

  close() { this.model.delete(); }

  // The part of the photo around (x, y), `size` pixels wide, seen by the reader. Gives points in pixels of the photo.
  async look(photo, W, H, { x, y, size, tilt = 0, flip = 1 }) {
    this.canvas ||= Object.assign(document.createElement('canvas'), { width: S, height: S });
    const g = this.canvas.getContext('2d', { willReadFrequently: true }), k = S / size, a = Math.cos(tilt) * k, b = Math.sin(tilt) * k;
    g.imageSmoothingQuality = 'high';
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    g.setTransform(a * flip, b, -b * flip, a, S / 2, S / 2);
    g.drawImage(photo, -x, -y, W, H);
    const rgba = g.getImageData(0, 0, S, S).data, rgb = new Uint8Array(S * S * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4) { rgb[j++] = rgba[i]; rgb[j++] = rgba[i + 1]; rgb[j++] = rgba[i + 2]; }
    const input = new this.lite.Tensor(rgb, [1, S, S, 3]);
    const out = await this.model.run({ image: input });
    const at = out.landmarks_pixel.toTypedArray().slice(), spread = out.landmarks_variances.toTypedArray().slice();
    input.delete(); for (const t of Object.values(out)) t.delete();
    const points = [];
    for (let i = 0; i < spread.length; i++) {
      const from = flip < 0 ? this.map.pair[i] : i;
      if (from < 0) { points.push(null); continue; }
      const u = (at[from * 2] - S / 2) * flip, v = at[from * 2 + 1] - S / 2;
      points.push([(u * a + v * b) / (k * k) + x, (-u * b + v * a) / (k * k) + y, Math.sqrt(spread[from]) / k]);
    }
    return points;
  }

  // Looks twice to centre the head, then on tilted, resized and mirrored copies, and averages what it saw.
  async read(photo, W, H, box) {
    let x = (box.x0 + box.x1) / 2 * W, y = (box.y0 + box.y1) / 2 * H, size = Math.max((box.x1 - box.x0) * W, (box.y1 - box.y0) * H) * 1.9;
    for (let i = 0; i < 2; i++) {
      const p = (await this.look(photo, W, H, { x, y, size })).filter(Boolean), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      x = (x0 + x1) / 2; y = (y0 + y1) / 2; size = Math.max(x1 - x0, y1 - y0) * this.map.roi;
    }
    const sum = this.map.points.map(() => [0, 0, 0, 0]);
    for (const [tilt, zoom, flip] of [[0, 1, 1], [0, 1, -1], [0.1, 1.06, 1], [-0.1, 1.06, -1], [-0.1, 0.96, 1], [0.1, 0.96, -1]]) {
      const all = await this.look(photo, W, H, { x, y, size: size * zoom, tilt, flip });
      this.map.points.forEach(([i], n) => { const p = all[i], s = sum[n]; if (p) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; } });
    }
    return { size, points: sum.map(([a, b, c, n]) => [a / n, b / n, c / n]) };
  }
}
