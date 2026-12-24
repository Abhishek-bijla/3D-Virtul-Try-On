// Stands a person on the heels of their shoes: the foot tips forward around the ankle, and the toes stay flat on the sole.
// All measures are in decimetres, as in the body itself.
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SKIRT = [18002, 18722]; // helper points around a long skirt; they hang from the hips and stay where they are

// The ankle and the ball of one foot, and the height of the floor.
export function footOf(body, p, side) {
  const S = body.get('jointStart'), J = body.get('jointVerts');
  const joint = (name) => {
    const b = body.info.bones.findIndex((x) => x.name === name), c = [0, 0, 0];
    for (let k = S[b]; k < S[b + 1]; k++) for (let i = 0; i < 3; i++) c[i] += p[J[k] * 3 + i] / (S[b + 1] - S[b]);
    return c;
  };
  const a = joint(`foot.${side}`), b = joint(`toe1-1.${side}`);
  let floor = Infinity;
  for (let i = 1; i < body.info.bodyVertices * 3; i += 3) if (p[i] < floor) floor = p[i];
  return { a, b, floor, size: (b[2] - a[2]) / 1.365 };
}

// Moves one point, given as an array and the place in it.
export function tip(p, i, heel, { a, b, floor, size }) {
  const y = (p[i + 1] - floor) / size, z = (p[i + 2] - a[2]) / size;
  const foot = 1 - smooth(y - 0.35 * Math.max(0, z - 0.1), 0.8, 1.4);
  if (foot <= 0) return;
  const angle = Math.asin(Math.min(0.75, heel / (1.6 * size)));
  const toe = angle * smooth(z, 1.12, 1.46);
  if (toe > 0) {
    const c = Math.cos(toe), s = Math.sin(toe), u = p[i + 1] - b[1], v = p[i + 2] - b[2];
    p[i + 1] = b[1] + u * c + v * s; p[i + 2] = b[2] - u * s + v * c;
  }
  const c = Math.cos(angle * foot), s = Math.sin(angle * foot), u = p[i + 1] - a[1], v = p[i + 2] - a[2];
  p[i + 1] = a[1] + u * c - v * s; p[i + 2] = a[2] + u * s + v * c;
}

export function tiptoe(body, p, heel) {
  if (!heel) return p;
  const feet = { L: footOf(body, p, 'L'), R: footOf(body, p, 'R') }, top = feet.L.floor + 2.6 * feet.L.size;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 1] > top || (i >= SKIRT[0] * 3 && i < SKIRT[1] * 3)) continue;
    tip(p, i, heel, feet[p[i] > 0 ? 'L' : 'R']);
  }
  return p;
}
