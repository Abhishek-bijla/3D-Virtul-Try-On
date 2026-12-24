// Tattoos: pictures of ink laid over the skin, bent round the body at the place that was chosen.
import * as THREE from 'three';
import { texture, ready } from './look.js';

const ART = (cat, list) => list.map(([id, name]) => ({ id, name, category: cat, thumb: `thumbs/tattoo/${id}.webp`, band: cat === 'Bands' }));
export const TATTOOS = [
  ...ART('Animals', [['wolf', 'Wolf'], ['lion', 'Lion'], ['tiger', 'Tiger'], ['eagle', 'Eagle'], ['raven', 'Raven'], ['owl', 'Owl'], ['stag', 'Stag'], ['elephant', 'Elephant'], ['scorpion', 'Scorpion'], ['butterfly', 'Butterfly'], ['swallow', 'Sparrow'], ['octopus', 'Octopus'], ['fish', 'Two fish'], ['bull', 'Charging bull'], ['cobra', 'Cobra'], ['hummingbird', 'Hummingbird'], ['fox', 'Fox'], ['turtle', 'Sea turtle'], ['falcon', 'Falcon and moon'], ['gorilla', 'Gorilla'], ['horse', 'Horse']]),
  ...ART('Myth', [['dragon', 'Two dragons'], ['dragon_head', 'Dragon head'], ['sea_dragon', 'Sea dragon'], ['snake', 'Coiled snake'], ['samurai', 'Samurai helmet'], ['oni', 'Oni mask'], ['skull', 'Crowned skull'], ['wings', 'Wings'], ['spartan', 'Spartan helmet'], ['minotaur', 'Minotaur'], ['mermaid', 'Mermaid'], ['unicorn', 'Unicorn'], ['meditation', 'Meditation'], ['third_eye', 'Third eye']]),
  ...ART('Flowers', [['rose', 'Rose'], ['dagger_rose', 'Dagger and rose'], ['lotus', 'Lotus'], ['sunflower', 'Sunflower'], ['bonsai', 'Bonsai tree'], ['willow', 'Willow tree'], ['maple', 'Maple leaf'], ['cherry', 'Cherries']]),
  ...ART('Mandalas', [['mandala_1', 'Petal mandala'], ['mandala_2', 'Star mandala'], ['mandala_3', 'Lace mandala'], ['mandala_4', 'Lotus mandala'], ['paisley', 'Paisley']]),
  ...ART('Symbols', [['compass', 'Compass rose'], ['moons', 'Moon phases'], ['mountains', 'Mountains'], ['wave', 'Great wave'], ['infinity', 'Infinity'], ['heartbeat', 'Heartbeat'], ['anchor', 'Anchor'], ['trident', 'Trident'], ['feather', 'Feather'], ['katana', 'Katana'], ['hourglass', 'Hourglass'], ['crown', 'Crown'], ['heart_wings', 'Heart with wings'], ['paper_plane', 'Paper plane'], ['music', 'Musical notes'], ['cricket', 'Cricket bat']]),
  ...ART('Words', [['om', 'Om'], ['maa', 'Maa (mother)'], ['love', 'Love'], ['family', 'Family'], ['fearless', 'Fearless'], ['karma', 'Karma (Hindi)'], ['shiva', 'Shiva (Hindi)'], ['radhe', 'Radhe (Hindi)'], ['believe', 'Believe'], ['hope', 'Hope'], ['mom_dad', 'Mom & Dad'], ['warrior', 'Warrior']]),
  ...ART('Bands', [['band_lines', 'Double line'], ['band_blades', 'Blades'], ['band_key', 'Greek key'], ['band_leaves', 'Leaves'], ['band_waves', 'Waves'], ['band_diamonds', 'Diamonds'], ['band_rope', 'Rope'], ['band_dots', 'Dot work'], ['band_mountains', 'Mountains']]),
];
const BY_ID = new Map(TATTOOS.map((t) => [t.id, t]));
export const INKS = { Black: '#14171b', 'Dark blue': '#17263f', Green: '#1f4034', Red: '#7a1a1c', Brown: '#4a2414', White: '#e9dfd2' };

// Ready places: between two joints, how far along, and the way that spot faces. 'palm' and 'back' follow the hand.
const both = (id, name, a, b, t, way, size) => [['L', 'left', 1], ['R', 'right', -1]].map(([s, word, k]) => [`${id}_${s}`, { name: `${name}, ${word}`, a: `${a}.${s}`, b: `${b}.${s}`, t, way: Array.isArray(way) ? [way[0] * k, way[1], way[2]] : way, s, size }]);
export const PLACES = Object.fromEntries([
  ...both('forearm_in', 'Inner forearm', 'lowerarm01', 'wrist', 0.5, 'palm', 9), ...both('forearm_out', 'Outer forearm', 'lowerarm01', 'wrist', 0.45, 'back', 9),
  ...both('upperarm', 'Upper arm', 'upperarm01', 'lowerarm01', 0.62, 'back', 9), ...both('hand', 'Back of hand', 'wrist', 'finger3-1', 0.62, 'back', 5),
  ...both('neck', 'Side of neck', 'neck01', 'neck03', 0.3, [1, 0, 0.35], 5.5),
  ['nape', { name: 'Back of neck', a: 'neck01', b: 'neck03', t: 0.3, way: [0, 0, -1], size: 6 }], ['chest_top', { name: 'Below the collarbones', a: 'spine01', b: 'neck01', t: 0.35, way: [0, 0.2, 1], size: 9 }],
  ['back_top', { name: 'Upper back', a: 'spine02', b: 'neck01', t: 0.5, way: [0, 0, -1], size: 16 }],
  ...both('calf', 'Calf', 'lowerleg01', 'foot', 0.3, [0.5, 0, -1], 10), ...both('ankle', 'Ankle', 'lowerleg01', 'foot', 0.85, [1, 0, 0], 5),
].map(([k, v]) => [k, v]));
for (const [k, v] of Object.entries(PLACES)) if (/^neck_/.test(k)) { v.a = 'neck01'; v.b = 'neck03'; }

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LIMBS = [/^(shoulder01|upperarm|lowerarm|wrist|finger).*L$/, /^(shoulder01|upperarm|lowerarm|wrist|finger).*R$/, /^(upperleg|lowerleg|foot|toe).*L$/, /^(upperleg|lowerleg|foot|toe).*R$/, /^(neck)/];
const CHAINS = [['upperarm01.L', 'lowerarm01.L', 'wrist.L', 'finger3-1.L'], ['upperarm01.R', 'lowerarm01.R', 'wrist.R', 'finger3-1.R'], ['upperleg01.L', 'lowerleg01.L', 'foot.L'], ['upperleg01.R', 'lowerleg01.R', 'foot.R'], ['neck01', 'neck03']];

export class Tattoos {
  constructor(human, renderer) {
    this.human = human; this.renderer = renderer; this.list = [];
    this.scene = new THREE.Scene(); this.camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  }

  // The body in rest, with neighbours, worked out once.
  get net() {
    if (this.known) return this.known;
    const h = this.human, tri = Uint32Array.from(h.skinTri, (i) => h.skinVertex[i]), n = h.fine.length / 3, count = new Uint32Array(n + 1);
    for (const v of tri) count[v + 1] += 2;
    for (let i = 0; i < n; i++) count[i + 1] += count[i];
    const at = count.slice(), next = new Uint32Array(count[n]);
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const v = tri[t + k]; next[at[v]++] = tri[t + (k + 1) % 3]; next[at[v]++] = tri[t + (k + 2) % 3]; }
    const I = h.assets.body.get('skinIndex'), W = h.assets.body.get('skinWeight'), limb = new Int8Array(n), kind = h.bones.map((b) => LIMBS.findIndex((r) => r.test(b.name)));
    for (let v = 0; v < n; v++) { let best = 0; for (let k = 1; k < 4; k++) if (W[v * 4 + k] > W[v * 4 + best]) best = k; limb[v] = kind[I[v * 4 + best]]; }
    // edges on the rim of a piece of the skin picture
    const S = h.skinTri, open = new Map(), key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
    for (let t = 0; t < S.length; t += 3) for (let k = 0; k < 3; k++) { const e = key(S[t + k], S[t + (k + 1) % 3]); open.set(e, (open.get(e) ?? 0) + 1); }
    const rim = new Uint8Array(S.length / 3);
    for (let t = 0; t < S.length; t += 3) for (let k = 0; k < 3; k++) if (open.get(key(S[t + k], S[t + (k + 1) % 3])) === 1) rim[t / 3] = 1;
    return (this.known = { tri, count, next, limb, rim, n });
  }
  joint(name) { const h = this.human; return h.joints[h.bones.findIndex((b) => b.name === name)]; }
  point(v, out = V()) { return out.fromArray(this.human.fine, v * 3).multiplyScalar(0.1); }
  normal(v, out = V()) { return out.fromArray(this.human.fineNormal, v * 3).normalize(); }

  // The point of the skin at a ready place.
  spot(place) {
    const p = PLACES[place], a = this.joint(p.a), b = this.joint(p.b), axis = b.clone().sub(a).normalize(), at = a.clone().lerp(b, p.t);
    let way = Array.isArray(p.way) ? V(...p.way) : null;
    if (!way) {
      const w = this.joint(`wrist.${p.s}`), palm = this.joint(`finger2-1.${p.s}`).clone().sub(w).cross(this.joint(`finger5-1.${p.s}`).clone().sub(w)).normalize().multiplyScalar(p.s === 'L' ? -1 : 1);
      way = palm.multiplyScalar(p.way === 'palm' ? 1 : -1);
    }
    way.addScaledVector(axis, -way.dot(axis)).normalize();
    const want = p.s ? this.net.limb[this.nearest(at)] : null;
    let best = 0, top = -9; const q = V(), m = V();
    for (let v = 0; v < this.net.n; v++) {
      this.point(v, q).sub(at); const along = q.dot(axis), far = q.length();
      if (Math.abs(along) > 0.02 || far > 0.22 || (want != null && want >= 0 && this.net.limb[v] !== want)) continue;
      const out = q.dot(way), side = Math.sqrt(Math.max(0, far * far - along * along - out * out)), score = out - side * 1.5 + 0.02 * this.normal(v, m).dot(way);
      if (out > 0 && score > top) { top = score; best = v; }
    }
    return best;
  }
  nearest(p) { let best = 0, d = 9; const q = V(); for (let v = 0; v < this.net.n; v++) { const e = this.point(v, q).distanceToSquared(p); if (e < d) { d = e; best = v; } } return best; }

  // The way that is up in the picture: towards the shoulder or the hip on a limb, else towards the head.
  axisAt(v) {
    const limb = this.net.limb[v];
    if (limb < 0) return V(0, 1, 0);
    const chain = CHAINS[limb].map((n) => this.joint(n)), p = this.point(v); let best = null, d = 9;
    for (let i = 0; i + 1 < chain.length; i++) { const a = chain[i], b = chain[i + 1], t = THREE.MathUtils.clamp(p.clone().sub(a).dot(b.clone().sub(a)) / a.distanceToSquared(b), 0, 1), e = a.clone().lerp(b, t).distanceTo(p); if (e < d) { d = e; best = [a, b]; } }
    const up = best[0].clone().sub(best[1]).normalize();
    this.segment = best;
    return limb === 4 ? up.negate() : up;
  }

  // Walks outward over the skin from one point, unrolling it flat. Returns the flat place of every point within reach.
  unroll(v0, up, reach) {
    const { count, next, n } = this.net, flat = new Float32Array(n * 2).fill(NaN), dist = new Float32Array(n).fill(9), n0 = this.normal(v0), T = V().crossVectors(up, n0).normalize(), B = V().crossVectors(n0, T).normalize();
    const heap = [[0, v0]], done = new Uint8Array(n), p = V(), q = V(), m = V(), t = V(), b = V(), turn = new THREE.Quaternion();
    flat[v0 * 2] = flat[v0 * 2 + 1] = 0; dist[v0] = 0;
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const k = (i - 1) >> 1; if (heap[k][0] <= heap[i][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
    while (heap.length) {
      const [d, u] = pop(); if (done[u] || d > reach) continue; done[u] = 1;
      if (u !== v0) { // the mean of what every finished neighbour says
        this.point(u, p); let x = 0, y = 0, w = 0;
        for (let k = count[u]; k < count[u + 1]; k++) { const o = next[k]; if (!done[o] || o === u) continue; this.point(o, q); turn.setFromUnitVectors(n0, this.normal(o, m)); t.copy(T).applyQuaternion(turn); b.copy(B).applyQuaternion(turn); q.subVectors(p, q); const l = q.length(), a = q.dot(t), c = q.dot(b), s = l / (Math.hypot(a, c) || 1), g = 1 / (l + 1e-5); x += (flat[o * 2] + a * s) * g; y += (flat[o * 2 + 1] + c * s) * g; w += g; }
        flat[u * 2] = x / w; flat[u * 2 + 1] = y / w;
      } else this.point(u, p);
      for (let k = count[u]; k < count[u + 1]; k++) { const o = next[k]; if (done[o]) continue; const e = d + this.point(o, q).distanceTo(p); if (e < dist[o]) { dist[o] = e; push([e, o]); } }
    }
    for (let v = 0; v < n; v++) if (!done[v]) flat[v * 2] = NaN;
    return flat;
  }

  // Triangles of the skin picture under one tattoo, with the place in the design for each corner.
  patch(t) {
    const h = this.human, { tri, rim, limb } = this.net, S = h.skinTri, uv = h.skin.geometry.attributes.uv.array, art = BY_ID.get(t.id), size = t.size * 0.01, out = { at: [], st: [], edge: [] };
    const up = this.axisAt(t.v), turn = (t.turn ?? 0) * Math.PI / 180, c = Math.cos(turn), s = Math.sin(turn);
    let place;
    if (art.band) {
      if (limb[t.v] < 0) return null;
      const [a] = this.segment, p0 = this.point(t.v).sub(a), along0 = p0.dot(up), x = p0.clone().addScaledVector(up, -along0), radius = x.length(); x.normalize(); const y = V().crossVectors(up, x), repeat = Math.max(1, Math.round((Math.PI * radius) / size)), q = V(), slant = Math.tan(turn / 4);
      place = (v) => { if (limb[v] !== limb[t.v]) return null; this.point(v, q).sub(a); const al = q.dot(up) - along0, X = q.dot(x), Y = q.dot(y), r = Math.hypot(X, Y); if (Math.abs(al) > size || r > radius * 2.2 + 0.03) return null; const an = Math.atan2(Y, X); return [an / (2 * Math.PI) * repeat, (al + slant * X) / size + 0.5, repeat]; };
    } else {
      const flat = this.unroll(t.v, up, size * 0.8);
      place = (v) => { const x = flat[v * 2] / size, y = flat[v * 2 + 1] / size; return Number.isNaN(x) ? null : [x * c - y * s + 0.5, x * s + y * c + 0.5, 0]; };
    }
    for (let f = 0; f < tri.length; f += 3) {
      const P = [place(tri[f]), place(tri[f + 1]), place(tri[f + 2])]; if (!P[0] || !P[1] || !P[2]) continue;
      const n = P[0][2];
      if (n) for (const k of [1, 2]) P[k][0] -= n * Math.round((P[k][0] - P[0][0]) / n);
      else if (P.every((p) => p[0] < 0) || P.every((p) => p[0] > 1) || Math.max(...P.map((p) => Math.abs(p[0] - P[0][0]) + Math.abs(p[1] - P[0][1]))) > 0.7) continue;
      if (P.every((p) => p[1] < 0) || P.every((p) => p[1] > 1)) continue;
      const list = rim[f / 3] ? [out.at, out.st, out.edge] : [out.at, out.st];
      for (let k = 0; k < 3; k++) { const i = S[f + k]; list[0].push(uv[i * 2], uv[i * 2 + 1], 0); list[1].push(P[k][0], P[k][1]); if (list[2]) list[2].push(uv[i * 2], uv[i * 2 + 1], 0, P[k][0], P[k][1]); }
    }
    return out;
  }

  // Draws all tattoos into one picture in the layout of the skin.
  async apply() {
    const human = this.human, skin = human.skin.material;
    if (!skin.setInk) return;
    const mine = this.turn = {}, art = new Map();
    for (const t of this.list) { const a = texture(`tattoo/${t.id}.webp`, false); a.wrapS = THREE.RepeatWrapping; art.set(t.id, a); }
    if (art.size) await ready();
    if (mine !== this.turn) return;
    if (!this.list.length) { this.target?.dispose(); this.target = null; skin.setInk(null); return; }
    const small = matchMedia('(max-width: 820px)').matches, N = Math.min(small ? 2048 : 4096, this.renderer.capabilities.maxTextureSize);
    this.target ??= new THREE.WebGLRenderTarget(N, N, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false, anisotropy: 8 });
    this.scene.clear();
    const drop = [];
    for (const t of this.list) {
      const p = this.patch(t); if (!p) continue;
      const make = (at, st, dx, dy) => {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(st, 2));
        const m = new THREE.ShaderMaterial({ depthTest: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
          uniforms: { art: { value: art.get(t.id) }, ink: { value: new THREE.Color(t.hex ?? INKS.Black) }, move: { value: new THREE.Vector2(dx / N, dy / N) } },
          vertexShader: 'varying vec2 at; uniform vec2 move; void main(){ at = uv; gl_Position = vec4( ( position.xy + move ) * 2.0 - 1.0, 0.0, 1.0 ); }',
          fragmentShader: 'varying vec2 at; uniform sampler2D art; uniform vec3 ink; void main(){ if ( at.y < 0.0 || at.y > 1.0 ) discard; '
            + `${BY_ID.get(t.id).band ? '' : 'if ( at.x < 0.0 || at.x > 1.0 ) discard; '}float a = texture2D( art, at ).r; gl_FragColor = vec4( ink * a, a ); }` });
        const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = drop.length; this.scene.add(mesh); drop.push(g, m);
      };
      if (p.edge.length) { // a little past each rim, so no pale line shows there
        const at = [], st = []; for (let i = 0; i < p.edge.length; i += 5) { at.push(p.edge[i], p.edge[i + 1], 0); st.push(p.edge[i + 3], p.edge[i + 4]); }
        for (const [dx, dy] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) make(at, st, dx, dy);
      }
      make(p.at, p.st, 0, 0);
    }
    const r = this.renderer, was = r.getRenderTarget(), color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    r.setRenderTarget(this.target); r.setClearColor(0, 0); r.clear(); r.render(this.scene, this.camera); r.setRenderTarget(was); r.setClearColor(color, alpha);
    drop.forEach((d) => d.dispose()); this.scene.clear();
    skin.setInk(this.target.texture, () => this.picture());
  }

  // The same as an ordinary canvas, for the 3D file.
  picture() {
    const N = this.target.width, data = new Uint8Array(N * N * 4), c = document.createElement('canvas'); c.width = c.height = N;
    this.renderer.readRenderTargetPixels(this.target, 0, 0, N, N, data);
    const g = c.getContext('2d'), out = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = ((N - 1 - y) * N + x) * 4, o = (y * N + x) * 4, a = data[i + 3]; if (!a) continue; const k = 255 / a; for (let j = 0; j < 3; j++) out.data[o + j] = Math.min(255, 255 * srgb(data[i + j] * k / 255)); out.data[o + 3] = a; }
    g.putImageData(out, 0, 0);
    return c;
  }
}
const srgb = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
