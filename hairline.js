// Where hair grows on the average head (in decimetres). Every person has the same points in the same places.
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Height of the lowest hair, by the angle from the front (0) round to the back (180).
const LINE = [[0, 8.03], [14, 8.05], [28, 8.04], [40, 7.99], [50, 7.86], [57, 7.62], [61, 7.4], [65, 7.18], [72, 7.12], [80, 7.3], [88, 7.44], [98, 7.42], [108, 7.24], [118, 6.98], [132, 6.76], [150, 6.62], [168, 6.55], [180, 6.57]];

// Distance above the hairline; below zero there is no hair.
export function hairline(x, y, z) {
  const a = (Math.atan2(Math.abs(x), z - 0.5) * 180) / Math.PI;
  let i = 0; while (i < LINE.length - 2 && LINE[i + 1][0] < a) i++;
  const [a0, y0] = LINE[i], [a1, y1] = LINE[i + 1], line = lerp(y0, y1, smooth(a, a0, a1));
  const uneven = 0.02 * Math.sin(a * 0.35 + 1) + 0.014 * Math.sin(a * 1.1) + 0.012 * Math.sin((x > 0 ? 1 : 1.3) * a * 0.6);
  // the forehead slopes away, so height alone would count too little there
  return (y - line) * (1 + 1.3 * smooth(z, 0.95, 1.25)) + uneven;
}

const table = (T, x) => { let i = 0; while (i < T.length - 2 && T[i + 1][0] < x) i++; return lerp(T[i][1], T[i + 1][1], smooth(x, T[i][0], T[i + 1][0])); };
const CHEEK = [[0, 6.44], [0.16, 6.46], [0.27, 6.58], [0.4, 6.66], [0.52, 6.74], [0.62, 6.9], [0.7, 7.24], [0.9, 7.3]];
const JAW = [[0, 6.1], [0.24, 6.13], [0.39, 6.24], [0.54, 6.42], [0.67, 6.64], [0.9, 6.7]];

// How far a point lies inside the beard, below the cheek line and above the jaw, and inside the moustache.
export function beardline(x, y, z) {
  const ax = Math.abs(x);
  const cheek = Math.min(table(CHEEK, ax) - y, ax > 0.55 ? 0.98 - z + 0.25 * smooth(y, 6.95, 6.7) : 1), low = y - table(JAW, ax) + 0.06;
  const lipTop = 6.705 - 0.1 * Math.min(1, ax / 0.26) ** 2, nose = 6.8 - 0.1 * smooth(ax, 0.1, 0.3);
  return { chin: Math.min(cheek, low, z - 0.6), lip: z > 1.25 ? Math.min(y - lipTop, nose - y, 0.265 - ax) : -1, ax, y, z };
}
