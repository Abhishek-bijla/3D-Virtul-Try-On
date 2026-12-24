// Real head shapes. The average head and the 170 ways in which heads differ come from GNM Head, a model that Google made
// from 3D scans of people (Apache 2.0). tools/gnm/ carried them over to the mesh of the body, so everything that is worn still fits.
const TYPES = { f32: Float32Array, u16: Uint16Array, i8: Int8Array };
const REAL = 10 / 9.6807; // how much larger a real head is than in the units of the base mesh
const PIVOT = [0, 5.95, 0.2]; // where the head turns on the neck
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

let loading;
export const loadRealHead = () => (loading ??= Promise.all(['json', 'bin'].map((e) => fetch(new URL(`assets/gnm_face.${e}`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`Head shapes: ${r.status}`); return e === 'json' ? r.json() : r.arrayBuffer(); })))
  .then(([info, bytes]) => new RealHead(info, bytes)).catch((e) => { loading = null; throw e; }));

export class RealHead {
  constructor(info, bytes) {
    for (const [name, [type, at, count]] of Object.entries(info.arrays)) this[name] = new TYPES[type](bytes, at, count);
    this.count = info.shapes;
    this.faces = this.people; // the numbers of the invented faces
    this.people = info.people;
  }

  // Puts the average real head on the neck of this body. The size is that of real heads on people of this height.
  seat(human, plain, shape = human.shape) {
    const rest = human.base, n = human.assets.body.info.bodyVertices, a = [0, 0, 0], b = [0, 0, 0]; let count = 0, low = Infinity, high = -Infinity;
    for (let i = 0; i < n * 3; i += 3) {
      const y = plain[i + 1]; if (y < low) low = y; if (y > high) high = y;
      if (rest[i + 1] > 6.9) { count++; for (let c = 0; c < 3; c++) { a[c] += rest[i + c]; b[c] += plain[i + c]; } }
    }
    for (let c = 0; c < 3; c++) { a[c] /= count; b[c] /= count; }
    let same = 0, own = 0; for (let i = 0; i < n * 3; i += 3) if (rest[i + 1] > 6.9) for (let c = 0; c < 3; c++) { const d = rest[i + c] - a[c]; own += d * d; same += d * (plain[i + c] - b[c]); }
    const k = same / own, tall = high - low, size = REAL * (tall / (16.2 + 1.3 * shape.gender)) ** 0.35, neck = PIVOT.map((p, c) => b[c] + k * (p - a[c])), { ids, mean } = this;
    const base = Float32Array.from(plain);
    for (let j = 0; j < ids.length; j++) {
      const i = ids[j] * 3, m = smooth(5.45, 6.05, rest[i + 1]);
      for (let c = 0; c < 3; c++) base[i + c] += m * (neck[c] + size * (rest[i + c] + mean[j * 3 + c] - PIVOT[c]) - plain[i + c]);
    }
    return { base, size };
  }

  // The usual shape of a face for this mix of woman and man.
  usual(gender) { return Float64Array.from(this.female, (f, k) => f + (this.male[k] - f) * gender); }

  // The ways in which heads differ, as offsets for all points of the mesh.
  axes(size, length, count = this.count) {
    const { ids, basis, scale } = this, n = ids.length * 3;
    return Array.from({ length: count }, (_, k) => {
      const d = new Float32Array(length), q = scale[k] * size, o = k * n;
      for (let j = 0; j < ids.length; j++) for (let c = 0; c < 3; c++) d[ids[j] * 3 + c] = basis[o + j * 3 + c] * q;
      return { name: `real ${k}`, sd: 1, d };
    });
  }

  // An invented person, or the average one for null, as a woman and as a man, at size one.
  pair(person, length) {
    const own = person === null ? null : this.faces.subarray(person * this.count, (person + 1) * this.count);
    return [this.female, this.male].map((usual) => this.mix(usual.map((u, k) => u + (own ? own[k] * this.people.step : 0)), 1, new Float32Array(length)));
  }

  // Offsets of one head from the average, for a list of 170 numbers.
  mix(coef, size, out) {
    const { ids, basis, scale } = this, n = ids.length * 3;
    for (let k = 0; k < coef.length; k++) { const q = coef[k] * scale[k] * size, o = k * n; if (q) for (let j = 0; j < ids.length; j++) { const i = ids[j] * 3; out[i] += q * basis[o + j * 3]; out[i + 1] += q * basis[o + j * 3 + 1]; out[i + 2] += q * basis[o + j * 3 + 2]; } }
    return out;
  }
}
