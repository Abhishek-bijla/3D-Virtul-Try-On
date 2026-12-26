// Real body shapes. GNM Body, a model that Google made from 3D scans of people (Apache 2.0), was matched to a dozen builds of the body of this app.
// What real bodies have different is added here: the line of the shoulders, back, belly, hips and limbs. tools/gnmbody/ made the numbers.
// Head, hands and feet keep their own shape.
import { loadBytes, loadJson } from './net.js';

const TYPES = { f32: Float32Array, u16: Uint16Array, i8: Int8Array };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export async function loadRealBody() {
  const [info, bytes] = await Promise.all([loadJson(new URL('assets/gnm_body.json', import.meta.url)), loadBytes(new URL('assets/gnm_body.bin', import.meta.url))]);
  return new RealBody(info, bytes);
}

export class RealBody {
  constructor(info, bytes) {
    for (const [name, [type, at, count]] of Object.entries(info.arrays)) this[name] = new TYPES[type](bytes, at, count);
    Object.assign(this, { kinds: info.builds, count: info.shapes, persons: info.people });
  }

  // How much of each build is in this shape. The usual one always counts in full, the others hold differences from it.
  shares({ muscle, weight, age }) {
    return { usual: 1, thin: clamp(-weight), heavy: clamp(weight), strong: clamp(muscle), slight: clamp(-muscle), old: clamp((age - 25) / 65) };
  }

  apply(p, shape) {
    const share = this.shares(shape), n = this.kinds.length;
    this.kinds.forEach((kind, k) => {
      this.add(p, this.builds, this.buildsScale, k, share[kind] * (1 - shape.gender));
      this.add(p, this.builds, this.buildsScale, n + k, share[kind] * shape.gender);
    });
    if (shape.build) for (let k = 0; k < this.count; k++) this.add(p, this.modes, this.modesScale, k, this.people[(shape.build - 1) * this.count + k]);
  }

  add(p, table, scale, row, amount) {
    if (Math.abs(amount) < 1e-3) return;
    const { ids } = this, s = scale[row] * amount;
    for (let j = 0, o = row * ids.length * 3; j < ids.length; j++, o += 3) {
      const i = ids[j] * 3;
      p[i] += table[o] * s; p[i + 1] += table[o + 1] * s; p[i + 2] += table[o + 2] * s;
    }
  }
}
