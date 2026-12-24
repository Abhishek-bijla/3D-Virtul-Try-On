// Looks at the 3D head the way the camera saw the person, and reads the same landmarks from it as from the photo.
// What still differs is how far the features are from their true place.
import * as THREE from 'three';

const SIZE = 640;
export const PARTS = { eyes: [33, 133, 159, 145, 263, 362, 386, 374], brows: [70, 105, 107, 300, 334, 336], nose: [1, 4, 5, 48, 278, 2, 168, 98, 327], lips: [61, 291, 0, 17, 40, 270], jaw: [152, 172, 397, 148, 377, 234, 454] };

const GROUND = { male: 'male-young-asian', female: 'female-young-asian' };
const RING = new Set([10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]);

export class FaceMirror {
  // The head is drawn with plain skin: with the photo on it, the photo would only be compared with itself.
  constructor(human) {
    this.human = human;
    this.canvas = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setSize(SIZE, SIZE, false);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x8a8a8a);
    this.camera = new THREE.PerspectiveCamera(); this.camera.matrixAutoUpdate = false;
    const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(0.5, 1, 2);
    this.camera.add(key, key.target); this.scene.add(this.camera, new THREE.HemisphereLight(0xffffff, 0x9a8a80, 1.9));
    this.parts = new THREE.Group(); this.parts.scale.setScalar(10); this.scene.add(this.parts); // decimetres, as in the fit
  }

  async load() {
    const h = this.human, male = h.shape.gender > 0.5, tex = async (path) => { const t = await new THREE.TextureLoader().loadAsync(new URL(`assets/${path}`, import.meta.url).href); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const add = async (geometry, path, more = {}) => { const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: await tex(path), roughness: 0.7, ...more })); m.frustumCulled = false; this.parts.add(m); };
    await add(h.skin.geometry, h.assets.skins[GROUND[male ? 'male' : 'female']]);
    const hair = { transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, color: 0x15100e };
    for (const [slot, id, more] of [['m_eyes', 'HighPolyEyes', { roughness: 0.3, map: await tex('tex/brown_eye.webp') }], ['m_brows', male ? 'eyebrow009' : 'eyebrow001', hair], ['m_lashes', 'Eyelashes01', hair]]) {
      const worn = h.wear(slot, id, new THREE.MeshBasicMaterial());
      await add(worn.mesh.geometry, h.item(id).map ?? 'tex/brown_eye.webp', more);
    }
    h.update();
    return this;
  }

  dispose() {
    for (const m of this.parts.children) { m.material.map?.dispose(); m.material.dispose(); }
    for (const slot of ['m_eyes', 'm_brows', 'm_lashes']) this.human.wear(slot, null);
    this.renderer.dispose(); this.renderer.forceContextLoss();
  }

  // The head as this photo's camera saw it, in a square around the face.
  draw(view) {
    const { R, t, f, mid } = view.camera, o = view.obs; let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let i = 0; i < o.length; i += 3) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); y0 = Math.min(y0, o[i + 1]); y1 = Math.max(y1, o[i + 1]); }
    const half = Math.max(x1 - x0, y1 - y0) * 0.8, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, near = 0.5, k = near / f, c = this.camera;
    c.projectionMatrix.makePerspective((cx - half) * k, (cx + half) * k, (cy + half) * k, (cy - half) * k, near, 200); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const T = [0, 1, 2].map((r) => t[r] - R[r * 3] * mid[0] - R[r * 3 + 1] * mid[1] - R[r * 3 + 2] * mid[2]);
    c.matrix.set(R[0], R[1], R[2], T[0], R[3], R[4], R[5], T[1], R[6], R[7], R[8], T[2], 0, 0, 0, 1).invert(); c.updateMatrixWorld(true);
    this.renderer.render(this.scene, c);
    return { half, cx, cy };
  }

  // For every photo: where the landmarks should be and where they are on the 3D head, in units of the photo's long side.
  errors(scanner, views) {
    return views.map((view) => {
      const { half, cx, cy } = this.draw(view), d = scanner.detect(this.canvas, SIZE);
      if (d.faces !== 1) return { side: view.side, view, faces: 0, mean: NaN, worst: NaN, parts: {} };
      scanner.steady(this.canvas, d);
      const n = view.obs.length / 3, du = new Float64Array(n * 2), want = [], got = []; let size = 0, sum = 0; const all = [];
      size = Math.hypot(view.obs[30] - view.obs[456], view.obs[31] - view.obs[457]); // forehead to chin
      for (let i = 0; i < n; i++) {
        const x = cx + (d.points[i][0] / SIZE * 2 - 1) * half, y = cy - (d.points[i][1] / SIZE * 2 - 1) * half;
        du[i * 2] = view.obs[i * 3] - x; du[i * 2 + 1] = view.obs[i * 3 + 1] - y;
        want.push([(view.obs[i * 3] - cx) / half / 2 + 0.5, 0.5 - (view.obs[i * 3 + 1] - cy) / half / 2]); got.push([d.points[i][0] / SIZE, d.points[i][1] / SIZE]);
        const e = Math.hypot(du[i * 2], du[i * 2 + 1]) / size * 185; all.push(e); sum += e; // about millimetres on a real face
      }
      const parts = Object.fromEntries(Object.entries(PARTS).map(([k, ids]) => [k, [0, 1].map((q) => ids.reduce((s, i) => s + Math.abs(du[i * 2 + q]), 0) / ids.length / size * 185)]));
      return { side: view.side, view, faces: 1, du, ring: RING, mean: sum / n, worst: Math.max(...all), parts, want, got };
    });
  }
}
