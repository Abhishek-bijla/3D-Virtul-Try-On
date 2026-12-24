// Eyelashes hair by hair, the wet line along the lower lid and the pink inner corner of the eye.
// Every part rides on the rim of the lids, so it fits any face and follows blinks and expressions.
import * as THREE from 'three';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180;
// soft edges through the samples of each pixel, so nothing has to be sorted
const COVERAGE = { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// Points of the base mesh along the lids of the left eye, from the nose outwards: the front edge of the rim, the skin
// just beyond it, and the edge that touches the eyeball.
const UPPER = { edge: [6844, 6841, 6838, 6785, 6784, 6790, 6793, 6796, 6799, 6802], skin: [6845, 6842, 6839, 6787, 6786, 6791, 6794, 6797, 6800, 6803] };
const LOWER = { edge: [6837, 6834, 6831, 6828, 6825, 6820, 6817, 6814], skin: [6836, 6833, 6830, 6827, 6824, 6821, 6818, 6815], eye: [13362, 13367, 6831, 13370, 13372, 13373, 13374, 13366] };
const CORNER = [13363, 13360, 6853];

// Lengths and widths in decimetres, angles in degrees: up from the level at the root and at the tip.
const KINDS = {
  lashes_m: { upper: { n: 92, long: 0.076, from: -18, to: 36, wide: 0.00086 }, lower: { n: 46, long: 0.037, from: -52, to: -16, wide: 0.00050 } },
  lashes_f: { upper: { n: 112, long: 0.102, from: -12, to: 60, wide: 0.00098 }, lower: { n: 54, long: 0.044, from: -50, to: -8, wide: 0.00054 } },
};
const RINGS = [0, 0.22, 0.45, 0.7, 1];
const installed = new WeakMap();

function dice(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

class Part {
  constructor() { this.ref = []; this.bary = []; this.offset = []; this.uv = []; this.tri = []; }
  // A point that hangs on three points of the body, a little beside them.
  add(ids, w, off, u, v) { this.ref.push(...ids); this.bary.push(...w); this.offset.push(...off); this.uv.push(u, v); return this.ref.length / 3 - 1; }
  done(head) {
    const n = this.ref.length / 3, skinIndex = new Uint8Array(n * 4), skinWeight = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { skinIndex[i * 4] = head; skinWeight[i * 4] = 255; }
    return { ref: Uint16Array.from(this.ref), bary: Float32Array.from(this.bary), offset: Float32Array.from(this.offset), uv: Float32Array.from(this.uv), tri: Uint32Array.from(this.tri), vertex: Uint32Array.from({ length: n }, (_, i) => i), skinIndex, skinWeight };
  }
}

// The same point on the other half of the body.
function mirror(base) {
  const known = new Map();
  return (i) => {
    if (known.has(i)) return known.get(i);
    const x = -base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2]; let best = i, near = 1e9;
    for (let j = 0; j < base.length / 3; j++) { const d = (base[j * 3] - x) ** 2 + (base[j * 3 + 1] - y) ** 2 + (base[j * 3 + 2] - z) ** 2; if (d < near) { near = d; best = j; } }
    known.set(i, best); return best;
  };
}

// Where a point at share u of a line of points lies: the pair around it and how far between them.
function walk(base, line) {
  const at = [0]; for (let k = 1; k < line.length; k++) at.push(at[k - 1] + Math.hypot(...[0, 1, 2].map((c) => base[line[k] * 3 + c] - base[line[k - 1] * 3 + c])));
  return (u) => { const x = clamp(u) * at.at(-1); let k = 0; while (k < line.length - 2 && at[k + 1] < x) k++; return [k, clamp((x - at[k]) / (at[k + 1] - at[k]))]; };
}

function lashes(base, kind, other) {
  const part = new Part();
  for (const side of [1, -1]) for (const [lid, line, spec] of [['upper', UPPER, kind.upper], ['lower', LOWER, kind.lower]]) {
    const roll = dice(lid === 'upper' ? 11 : 23), find = walk(base, line.edge), own = (i) => (side > 0 ? i : other(i));
    for (let h = 0, left = 0, lean = 0, middle = 0; h < spec.n; h++) {
      if (left-- <= 0) { left = 1 + Math.floor(roll() * 3); middle = (h + left / 2) / spec.n; lean = 0.35 + 0.5 * roll(); } // lashes lean together in twos and threes
      const u = clamp((h + 0.9 * (roll() - 0.5)) / (spec.n - 1)), [k, f] = find(u), up = 0.1 + 0.32 * roll();
      const ids = [own(line.edge[k]), own(line.edge[k + 1]), own(line.skin[k])], w = [(1 - f) * (1 - up), f * (1 - up), up];
      const grow = lid === 'upper' ? (0.42 + 0.58 * smooth(-0.05, 0.62, u)) * (1 - 0.22 * smooth(0.86, 1, u)) : (0.55 + 0.45 * smooth(0, 0.7, u)) * (1 - 0.2 * smooth(0.88, 1, u));
      const long = spec.long * grow * (0.74 + 0.34 * roll()), turn = lerp(-24, 52, u) + 9 * (roll() - 0.5), from = spec.from + 10 * (roll() - 0.5), to = spec.to + 16 * (roll() - 0.5), sway = (middle - u) * 0.27 * lean;
      const p = [0, 0, 0], step = 1 / 12, ring = []; let next = 0;
      for (let q = 0; q <= 12; q++) {
        const t = q * step, a = lerp(from, to, t ** 0.85) * RAD, b = turn * RAD, dir = [Math.sin(b) * Math.cos(a), Math.sin(a), Math.cos(b) * Math.cos(a)];
        while (next < RINGS.length && RINGS[next] <= t + 1e-6) { ring.push([[...p], dir, RINGS[next]]); next++; }
        for (let c = 0; c < 3; c++) p[c] += dir[c] * long * step; p[0] += sway * 2 * t * step;
      }
      let was = -1;
      for (const [q, dir, t] of ring) { // three-sided, so it has the same width from everywhere
        const r = spec.wide * (0.85 + 0.3 * roll() * (t ? 0 : 1)) * (1 - 0.12 * t - 0.8 * t ** 2.6), flat = Math.hypot(dir[0], dir[2]) || 1, ex = [dir[2] / flat, 0, -dir[0] / flat], ey = [dir[1] * ex[2], dir[2] * ex[0] - dir[0] * ex[2], -dir[1] * ex[0]];
        const first = part.ref.length / 3;
        for (let s = 0; s < 3; s++) { const a = s * 120 * RAD, x = Math.cos(a) * r, y = Math.sin(a) * r; part.add(ids, w, [0, 1, 2].map((c) => (q[c] + ex[c] * x + ey[c] * y) * (c ? 1 : side)), r / 0.001, t); }
        if (was >= 0) for (let s = 0; s < 3; s++) { const a = was + s, b = was + (s + 1) % 3, c = first + s, d = first + (s + 1) % 3; part.tri.push(...(side > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c])); }
        was = first;
      }
    }
  }
  return part;
}

// Tears stand along the lower lid as a thin curved edge of water that always finds a lamp to mirror.
function wetLine(base, other) {
  const part = new Part(), N = 30, ROWS = [[0.4, 0.0004, 0.0008], [0.1, 0.0010, 0.0018], [0, 0.0024, 0.0020], [0, 0.0050, 0.0014]]; // towards the front edge, up, forward
  for (const side of [1, -1]) {
    const own = (i) => (side > 0 ? i : other(i)), find = walk(base, LOWER.eye), first = part.ref.length / 3;
    for (let i = 0; i <= N; i++) {
      const [k, f] = find(0.03 + 0.94 * i / N), thin = smooth(0, 0.12, i / N) * smooth(1, 0.9, i / N);
      for (const [j, [front, up, out]] of ROWS.entries()) {
        const a = LOWER.eye[k], b = LOWER.eye[k + 1], c = LOWER.edge[k];
        part.add([own(a), own(b), own(c)], [(1 - f) * (1 - front), f * (1 - front), front], [0, up * lerp(0.35, 1, thin), out], i / N, j / (ROWS.length - 1));
      }
      if (i) for (let j = 0; j < ROWS.length - 1; j++) { const a = first + (i - 1) * 4 + j, b = a + 1, c = a + 4, d = c + 1; part.tri.push(...(side > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c])); }
    }
  }
  return part;
}

// The small pink cushion where the lids meet beside the nose.
function corner(base, other) {
  const part = new Part(), A = 9, B = 7, SIZE = [0.021, 0.0125, 0.0085];
  for (const side of [1, -1]) {
    const ids = CORNER.map((i) => (side > 0 ? i : other(i))), first = part.ref.length / 3;
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
      const a = i / A * Math.PI, b = j / B * Math.PI, x = Math.cos(a), y = Math.sin(a) * Math.cos(b), z = Math.sin(a) * Math.sin(b), taper = 0.75 - 0.25 * x; // slimmer towards the nose
      part.add(ids, [0.42, 0.42, 0.16], [side * (0.0035 + x * SIZE[0]), 0.0005 + y * SIZE[1] * taper, -0.0075 + z * SIZE[2] * taper], i / A, j / B);
      if (i && j) { const d = first + i * (B + 1) + j, c = d - 1, q = d - B - 1, p = q - 1; part.tri.push(...(side > 0 ? [p, c, q, q, c, d] : [p, q, c, q, d, c])); }
    }
  }
  return part;
}

function install(assets) {
  if (installed.has(assets)) return installed.get(assets);
  const { body, items } = assets, base = body.get('base'), head = body.info.bones.findIndex((b) => b.name === 'head'), made = new Map(), other = mirror(base), lookup = items.get;
  const make = { lashes_m: () => lashes(base, KINDS.lashes_m, other), lashes_f: () => lashes(base, KINDS.lashes_f, other), eye_tears: () => wetLine(base, other), eye_corner: () => corner(base, other) };
  for (const id of Object.keys(make)) items.info.items.push({ id, kind: id.split('_')[0], license: 'Made for this app' });
  items.get = (name) => {
    const dot = name.lastIndexOf('.'), id = name.slice(0, dot);
    if (!make[id]) return lookup(name);
    if (!made.has(id)) made.set(id, make[id]().done(head));
    return made.get(id)[name.slice(dot + 1)];
  };
  installed.set(assets, made);
  return made;
}

// One lash is thinner than a pixel at most distances. It is drawn a pixel wide then, and as much paler.
function lashMaterial(hex) {
  const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.75, envMapIntensity: 0.15, side: THREE.DoubleSide, ...COVERAGE });
  m.name = 'Lashes';
  const dot = { value: 0.0005 }, size = new THREE.Vector2();
  m.onBeforeRender = (renderer, scene, camera) => { renderer.getDrawingBufferSize(size); const target = renderer.getRenderTarget(); dot.value = 2 / (camera.projectionMatrix.elements[5] * (target ? target.height : size.y)); };
  m.onBeforeCompile = (s) => {
    s.uniforms.dot1 = dot;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float dot1; varying float vKept;').replace('#include <project_vertex>', `
      { float far = - ( modelViewMatrix * vec4( transformed, 1.0 ) ).z, real = uv.x * 0.0001, least = 0.42 * dot1 * far, drawn = max( real, least );
        transformed += normalize( objectNormal ) * ( drawn - real ); vKept = clamp( real / drawn, 0.0, 1.0 ); }
      #include <project_vertex>
      { vec4 near4 = projectionMatrix * vec4( mvPosition.xy, mvPosition.z + 0.0012, 1.0 ); gl_Position.z = near4.z / near4.w * gl_Position.w; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vKept;').replace('#include <map_fragment>', `
      { float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
        diffuseColor.a = clamp( vKept * 1.25 + ( n - 0.5 ) * 0.25, 0.0, 1.0 ); if ( diffuseColor.a < 0.03 ) discard; }`);
  };
  m.customProgramCacheKey = () => 'lash hairs';
  m.setColor = (h) => m.color.set(h);
  m.userData.plain = () => new THREE.MeshStandardMaterial({ name: 'Lashes', color: m.color, roughness: 0.6 });
  return m;
}

function tearMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.16, envMapIntensity: 0.8, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending });
  m.name = 'Tears';
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    { vec4 near4 = projectionMatrix * vec4( mvPosition.xy, mvPosition.z + 0.0006, 1.0 ); gl_Position.z = near4.z / near4.w * gl_Position.w; }`); };
  m.customProgramCacheKey = () => 'tears';
  m.userData.plain = () => new THREE.MeshStandardMaterial({ name: 'Tears', color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.12 });
  return m;
}

// Puts lashes, the wet line and the inner corners on a person. The pink of the corner follows the tone of the skin.
export function wearLashes(human, male, skin = '#c99a80', hex = 0x0d0907) {
  install(human.assets);
  human.wear('lashes', male ? 'lashes_m' : 'lashes_f', lashMaterial(hex));
  human.wear('tears', 'eye_tears', tearMaterial());
  human.wear('corner', 'eye_corner', new THREE.MeshStandardMaterial({ name: 'Eye corners', roughness: 0.22 }));
  cornerTone(human, skin);
  for (const slot of ['lashes', 'tears', 'corner']) { const { mesh } = human.worn.get(slot); mesh.castShadow = false; if (slot !== 'corner') mesh.receiveShadow = false; }
}

export function cornerTone(human, skin) { human.worn.get('corner')?.mesh.material.color.set(skin).lerp(new THREE.Color(0x9c4640), 0.45).multiplyScalar(0.72); }
