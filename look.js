// How everything looks: the studio, its lights, and the skin, eye, hair and cloth surfaces.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const ASSETS = new URL('assets/', import.meta.url);
const V3 = THREE.Vector3;
const CHUNK = THREE.ShaderChunk;
const lerp = THREE.MathUtils.lerp;

// ---------------------------------------------------------------- textures

const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager);
const cache = new Map();
let waiting = 0;
let wake = [];

// The app puts a message here for a picture that never arrives.
export const trouble = { missing() {} };
// Loads a picture once and shares it. Paths are the ones in items.json and skins.json.
export function texture(path, srgb = true) {
  const key = `${path}|${srgb}`;
  if (cache.has(key)) return cache.get(key);
  waiting++;
  const done = () => { if (!--waiting) { wake.forEach((f) => f()); wake = []; } };
  const url = new URL(path, ASSETS).href;
  let tries = 0;
  const again = () => { // a picture that did not arrive is asked for twice more
    if (++tries > 2) { console.warn('Missing picture', path); cache.delete(key); trouble.missing(path); done(); return; }
    setTimeout(() => new THREE.ImageLoader().load(url, (image) => { t.image = image; t.needsUpdate = true; done(); }, undefined, again), 700 * tries);
  };
  const t = loader.load(url, done, undefined, again);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  cache.set(key, t);
  return t;
}

// Resolves when every picture asked for so far has arrived.
export const ready = () => (waiting ? new Promise((f) => wake.push(f)) : Promise.resolve());

function random(seed) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function dataTexture(data, size) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Turns a height field into a tiling texture: slope in red and green, height in blue.
function reliefTexture(height, size, strength) {
  const out = new Uint8Array(size * size * 4);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    out[i] = 127.5 - dx * l * 127.5; out[i + 1] = 127.5 - dy * l * 127.5; out[i + 2] = at(x, y) * 255; out[i + 3] = 255;
  }
  return dataTexture(out, size);
}

let pores;
// Skin seen close: a net of tiny irregular cells with pores where they meet.
function poreTexture() {
  if (pores) return pores;
  const size = 512, cells = 40, rnd = random(7), step = size / cells;
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells), deep = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) { px[i] = rnd(); py[i] = rnd(); deep[i] = rnd(); }
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const cx = Math.floor(x / step), cy = Math.floor(y / step);
    let a = 9, b = 9, k = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const c = ((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells);
      const d = Math.hypot(cx + i + px[c] - x / step, cy + j + py[c] - y / step);
      if (d < a) { b = a; a = d; k = c; } else if (d < b) b = d;
    }
    const crease = Math.min((b - a) / 0.35, 1), pore = deep[k] > 0.55 ? Math.max(0, 1 - a / 0.3) * deep[k] : 0;
    h[y * size + x] = 0.45 + 0.4 * crease ** 0.6 - 0.45 * pore ** 1.5;
  }
  return (pores = reliefTexture(h, size, 2.2));
}

let blotches;
// Soft cloudy noise at three sizes.
function blotchTexture() {
  if (blotches) return blotches;
  const size = 128, h = new Float32Array(size * size), ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  for (const [cells, amount, seed] of [[4, 0.45, 11], [9, 0.33, 12], [21, 0.22, 13]]) {
    const rnd = random(seed), v = Array.from({ length: cells * cells }, rnd), at = (x, y) => v[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x / size) * cells, w = (y / size) * cells, i = Math.floor(u), j = Math.floor(w), a = ease(u - i), b = ease(w - j);
      h[y * size + x] += amount * lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
    }
  }
  return (blotches = reliefTexture(h, size, 1));
}

let weave;
// Plain woven cloth, 32 threads across.
function weaveTexture() {
  if (weave) return weave;
  const size = 256, n = 32, rnd = random(3), h = new Float32Array(size * size);
  const thick = Array.from({ length: n * 2 }, () => 0.8 + rnd() * 0.4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * n, v = (y / size) * n, i = Math.floor(u), j = Math.floor(v);
    const warp = Math.sin((u % 1) * Math.PI) * thick[i], weft = Math.sin((v % 1) * Math.PI) * thick[n + j];
    h[y * size + x] = Math.min(1, (i + j) % 2 ? warp * (0.65 + 0.35 * weft) : weft * (0.65 + 0.35 * warp));
  }
  return (weave = reliefTexture(h, size, 1.6));
}

// ---------------------------------------------------------------- shader pieces

// Soft shadows as from a large lamp. On the floor they also blur with distance from the feet.
CHUNK.shadowmap_pars_fragment = CHUNK.shadowmap_pars_fragment.replace(/vec2 radius = shadowRadius \* texelSize;([\s\S]*?)shadow = \([\s\S]*?\) \* 0\.2;/, (_, a) => `
  #ifdef FLOOR_SHADOW
    const int TAPS = 24; vec2 radius = texelSize * ( 3.0 + 130.0 * smoothstep( 0.0, 1.6, length( floorPoint ) ) );
  #else
    const int TAPS = 9; vec2 radius = shadowRadius * texelSize;
  #endif
  ${a} shadow = 0.0;
  for ( int i = 0; i < TAPS; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, TAPS, phi ) * radius, shadowCoord.z ) );
  shadow /= float( TAPS );`);

// Film-like highlights that keep the colour of everything below them, so skin shows as it is in the photo.
CHUNK.tonemapping_pars_fragment = CHUNK.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\([^}]*\}/, () => `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float peak = max( color.r, max( color.g, color.b ) );
    if ( peak < 0.62 ) return color;
    float d = 0.38, top = 1.0 - d * d / ( peak + d - 0.62 );
    color *= top / peak;
    return mix( color, vec3( top ), 1.0 - 1.0 / ( 0.12 * ( peak - top ) + 1.0 ) );
  }`);

const include = (name) => `#include <${name}>`;

// Extends a three.js material. `edits` maps a shader chunk to a function that returns its new text.
function patch(material, name, uniforms, head, edits, depth = 0) {
  material.customProgramCacheKey = () => name + depth;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    let f = shader.fragmentShader;
    for (const [chunk, edit] of Object.entries(edits)) f = f.replace(include(chunk), () => edit(CHUNK[chunk]));
    shader.fragmentShader = f.replace(include('common'), () => `${CHUNK.common}\n${head}`);
    // Brings thin layers a few millimetres nearer the eye in depth only, so skin does not show through cloth.
    if (depth) shader.vertexShader = shader.vertexShader.replace(include('project_vertex'), () => `${CHUNK.project_vertex}
      { vec4 near4 = projectionMatrix * vec4( mvPosition.xy, mvPosition.z + ${depth.toFixed(4)}, 1.0 ); gl_Position.z = near4.z / near4.w * gl_Position.w; }`);
  };
  return material;
}

const swap = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`Shader text changed: ${from.slice(0, 60)}`);
  return text.replace(from, () => to);
};

// Uses the samples of each pixel for transparency, and leaves the canvas itself solid.
const COVERAGE = { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// How far soft skin lags behind the head just now. Written by soft.js.
export const GIVE = { value: new THREE.Vector3() };

const FRAME = /* glsl */`
  // Texture directions on the surface, from screen space changes.
  mat3 uvFrame( vec3 eye, vec3 n, vec2 uv ) {
    vec3 q0 = dFdx( eye ), q1 = dFdy( eye ); vec2 a = dFdx( uv ), b = dFdy( uv );
    vec3 p1 = cross( q1, n ), p0 = cross( n, q0 );
    vec3 t = p1 * a.x + p0 * b.x, s = p1 * a.y + p0 * b.y;
    float d = max( dot( t, t ), dot( s, s ) ), k = d == 0.0 ? 0.0 : inversesqrt( d );
    return mat3( t * k, s * k, n );
  }
  float luma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
`;

const DIFFUSE_END = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
const SHADOW_LINE = /directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*);/;

// ---------------------------------------------------------------- skin

const blank = new THREE.DataTexture(new Uint8Array([0, 255, 0, 255]), 1, 1);
blank.needsUpdate = true;

// Fine relief, pores and color flecks of real skin, from a scan (see CREDITS.md).
const tiled = (path) => { const t = texture(path, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

// How much the lamps of the room shape the skin, against the light it already has in the photo.
export const RELIGHT = { value: 0 };
// How strongly pores, flecks and fine lines show: 0 is quite smooth, 1 is every pore.
export const FINE = { value: 0.4 };

const SKIN_HEAD = /* glsl */`
  uniform sampler2D poreMap; uniform sampler2D blotchMap; uniform sampler2D rootMap; uniform float fineness; uniform sampler2D handMap;
  uniform vec3 rootColor; uniform float rootDeep; uniform float rootAmount; uniform float relight; uniform float poreScale; uniform float poreDepth; uniform vec2 mapStep; uniform sampler2D photoMap; uniform float photoAmount; uniform sampler2D reliefMap; uniform sampler2D tintMap; uniform sampler2D inkMap; uniform float inkAmount; uniform sampler2D bodyMap; uniform float bodyHair; vec3 bodyLife; uniform sampler2D beardMap; uniform vec4 beardSkin; vec3 skinReal; float photoSoft; float realScale; const float photoDepth = 0.3; const float poreMean = 0.73; vec3 photoColor; float photoHere; float beardDark = 0.0;
  varying float vLipLine; vec3 smoothNormal; vec4 skinRoots; float skinPore; float skinOil; float skinLip; float skinFine; vec4 handLife; vec2 handAt; float nail;
  vec4 handHere( vec2 at ) { return texture2D( handMap, vec2( at.x, 1.0 - at.y ) ); }
  float spot( vec2 at, vec2 c, vec2 r ) { vec2 d = ( at - c ) / r; return exp( - dot( d, d ) ); }
  ${FRAME}
  // Light that enters skin leaves it a little further on, red the furthest, so shadows get a warm edge.
  vec3 skinShadow( float s, float nl ) {
    float self = 1.0 - smoothstep( 0.0, 0.3, nl );
    vec3 soft = mix( vec3( pow( s, 0.66 ), pow( s, 0.86 ), s ), vec3( pow( s, 0.80 ), pow( s, 0.89 ), pow( s, 0.93 ) ), relight );
    return mix( soft, vec3( 1.0 ), self * mix( vec3( 0.75, 0.45, 0.35 ), vec3( 0.34, 0.29, 0.26 ), relight ) ); // a side lamp that only grazes the neck must not leave orange streaks
  }
`;

// Skin. Takes the face and body picture as a texture, a canvas, or a path from skins.json.
export function skinMaterial(source, { roughness = 0.54 } = {}) {
  const map = pictureOf(source);
  const uniforms = {
    poreMap: { value: poreTexture() }, blotchMap: { value: blotchTexture() }, rootMap: { value: blank }, rootColor: { value: new THREE.Color(0x1a120d) }, rootAmount: { value: 0 }, rootDeep: { value: 0 },
    poreScale: { value: 26 }, poreDepth: { value: 0.46 }, mapStep: { value: new THREE.Vector2(1 / 1024, 1 / 1024) }, photoMap: { value: blank }, photoAmount: { value: 0 }, handMap: { value: texture('tex/hand_detail.webp', false) },
    reliefMap: { value: tiled('tex/skin_relief.webp') }, tintMap: { value: tiled('tex/skin_color.webp') }, inkMap: { value: blank }, inkAmount: { value: 0 }, bodyMap: { value: texture('tex/body_detail.webp', false) }, bodyHair: { value: 0 },
    beardMap: { value: tiled('tex/beard_tile.webp') }, beardSkin: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const m = new THREE.MeshPhysicalMaterial({ map, roughness, specularIntensity: 0.75, ior: 1.42, aoMap: texture('tex/body_ao.webp', false), aoMapIntensity: 1 });
  m.name = 'Skin';
  m.userData = {};
  patch(m, 'skin', uniforms, SKIN_HEAD, {
    map_fragment: (t) => `${t}
      { vec2 at = vec2( ( vMapUv.x - 0.6 ) / 0.4, ( vMapUv.y - 0.12 ) / 0.74 ); vec2 e = step( vec2( 0.0 ), at ) * step( at, vec2( 1.0 ) );
        vec4 ph = texture2D( photoMap, at ); photoHere = photoAmount * ph.r * e.x * e.y; photoSoft = mix( 1.0, ph.g, photoHere ); photoColor = diffuseColor.rgb; }
      // pores and lines come out as the camera moves in, as on real skin
      { vec2 w = fwidth( vMapUv ); skinFine = fineness * mix( 1.9, 1.0, smoothstep( 0.00012, 0.00045, max( w.x, w.y ) ) ); }
      realScale = vMapUv.x > 0.6 && vMapUv.y < 0.86 ? 9.0 : 13.0; // the head has a larger share of the picture
      skinReal = texture2D( reliefMap, vMapUv * realScale ).xyz * 2.0 - 1.0;
      // no two spots of skin have quite the same color. A sharp photo already shows that.
      { vec3 fleck = exp( ( texture2D( tintMap, vMapUv * realScale ).rgb - 0.502 ) * 0.4 * skinFine * photoSoft ) * ( 1.0 + skinReal.z * 0.10 * skinFine * photoSoft );
        diffuseColor.rgb *= fleck; photoColor *= fleck; }
      // The photo is too soft to hold the hairs of a beard or moustache, only a dark patch. Single hairs take its place, as many as the patch is dark.
      if ( beardSkin.w > 0.0 && photoHere > 0.05 ) {
        float zone = smoothstep( 0.8835, 0.8895, vMapUv.x ) * ( 1.0 - smoothstep( 0.10, 0.32, spot( vMapUv, vec2( 0.9108, 0.4832 ), vec2( 0.0108, 0.0245 ) ) ) ) * ( 1.0 - 0.55 * spot( vMapUv, vec2( 0.927, 0.4832 ), vec2( 0.006, 0.02 ) ) ) * smoothstep( 0.05, 0.5, photoHere );
        float tone = luma( beardSkin.rgb ), dark = clamp( 1.03 - luma( diffuseColor.rgb ) / ( tone * 0.82 ), 0.0, 1.0 ) * zone * beardSkin.w;
        beardDark = smoothstep( 0.05, 0.4, dark );
        vec2 h = vec2( vMapUv.x, 0.4832 + abs( vMapUv.y - 0.4832 ) ) * 17.0;
        float order = max( texture2D( beardMap, h ).r, texture2D( beardMap, h.yx * vec2( 0.13, 0.13 ) + h * 1.31 + 0.37 ).r * 0.97 ), from = 1.0 - 1.12 * dark;
        float hair = smoothstep( from - 0.10, from + 0.16, order ) * smoothstep( 0.03, 0.3, dark );
        vec3 under = mix( diffuseColor.rgb, beardSkin.rgb * mix( 0.80, 0.42, dark ), smoothstep( 0.03, 0.25, dark ) * 0.3 );
        vec3 with = mix( under, rootColor * 1.3 + 0.006, hair * 0.62 );
        diffuseColor.rgb = with; photoColor = with;
      }
      // a photo already holds some shine, which the lamps add again
      { vec3 d = diffuseColor.rgb; float l = luma( d ); float k = mix( 0.03, 0.012, relight ); diffuseColor.rgb *= mix( d / ( d + k ), vec3( l / ( l + k ) ), 0.55 );
        // brows, stubble and folds are dark in the photo already. A side lamp would turn them black
        diffuseColor.rgb += vec3( 0.016, 0.011, 0.008 ) * relight * photoHere * exp( - l / 0.035 ); }
      // hands, elbows, knees and feet are redder; veins show blue-green, less so in dark skin; fine hairs on arms and legs
      bodyLife = texture2D( bodyMap, vMapUv ).rgb;
      { vec3 life = mix( vec3( 1.0 ), vec3( 0.97, 0.70, 0.66 ), bodyLife.r * 0.72 ) * mix( vec3( 1.0 ), vec3( 0.80, 0.90, 0.95 ), bodyLife.g * 0.62 * smoothstep( 0.05, 0.4, luma( diffuseColor.rgb ) ) );
        float strand = bodyLife.b * bodyHair; vec3 tone = rootColor * 1.6 + diffuseColor.rgb * 0.18;
        diffuseColor.rgb = mix( diffuseColor.rgb * life, tone, strand ); photoColor = mix( photoColor * life, tone, strand ); }
      // nails, the creases of the fingers and the lines of the palm. One picture holds the left hand, and mirrored the right one
      handAt = ( ( vMapUv.x < 0.558 ? vec2( 1.1243 - vMapUv.x, vMapUv.y - 0.0004 ) : vMapUv ) - vec2( 0.572, 0.004 ) ) / 0.194;
      handLife = all( greaterThan( handAt, vec2( 0.0 ) ) ) && all( lessThan( handAt, vec2( 1.0 ) ) ) ? handHere( handAt ) : vec4( 0.0, 0.55, 0.0, 0.0 );
      { float e = max( fwidth( handLife.r ), 0.03 ); nail = smoothstep( 0.5 - e, 0.5 + e, handLife.r ); float rim = exp( - pow( ( handLife.r - 0.47 ) / 0.09, 2.0 ) ), fold = max( 0.0, 0.52 - handLife.g );
        vec3 skin = diffuseColor.rgb; float l = luma( skin );
        vec3 plate = mix( skin * vec3( 1.10, 0.93, 0.92 ) + vec3( 0.035, 0.018, 0.018 ), vec3( l ) * vec3( 1.32, 1.20, 1.12 ) + 0.05, 0.55 * ( 1.0 - smoothstep( 0.14, 0.24, handLife.b ) ) ); // the pale moon at the root
        plate = mix( plate, vec3( 0.62, 0.55, 0.47 ) * mix( 0.75, 1.0, smoothstep( 0.02, 0.3, l ) ), smoothstep( 0.90, 0.94, handLife.b ) * 0.8 ); // the free edge
        vec3 to = mix( skin, plate, nail ) * ( 1.0 - 0.30 * rim * vec3( 0.75, 1.0, 1.0 ) ) * ( 1.0 - fold * vec3( 0.75, 1.15, 1.2 ) );
        photoColor *= to / max( skin, vec3( 0.001 ) ); diffuseColor.rgb = to; }
      // cheeks, nose and ears carry more blood
      { vec2 f = vec2( vMapUv.x, abs( vMapUv.y - 0.4832 ) ); float warm = max( spot( f, vec2( 0.872, 0.052 ), vec2( 0.017, 0.022 ) ), 0.9 * spot( f, vec2( 0.875, 0.0 ), vec2( 0.012, 0.016 ) ) );
        vec3 blood = mix( vec3( 1.0 ), vec3( 1.03, 0.90, 0.88 ), warm * mix( 0.7, 0.2, photoHere ) ); diffuseColor.rgb *= blood; photoColor *= blood; }
      // ink lies in the skin, not on it: some of the skin's own color and unevenness shows through
      if ( inkAmount > 0.0 ) { vec4 ink = texture2D( inkMap, vMapUv ); float a = min( 1.0, ink.a * 1.2 ) * 0.97; vec3 c = ink.rgb / max( ink.a, 0.004 ) * 0.8;
        diffuseColor.rgb = mix( diffuseColor.rgb, c + diffuseColor.rgb * 0.05, a ); photoColor = mix( photoColor, c + photoColor * 0.05, a ); }
      skinRoots = texture2D( rootMap, vMapUv );
      skinPore = texture2D( poreMap, vMapUv * poreScale ).b;
      // forehead, nose and chin are oilier than the cheeks; lips are smooth and moist
      skinOil = max( max( spot( vMapUv, vec2( 0.808, 0.4832 ), vec2( 0.026, 0.045 ) ), spot( vMapUv, vec2( 0.868, 0.4832 ), vec2( 0.028, 0.013 ) ) ), 0.7 * spot( vMapUv, vec2( 0.933, 0.4832 ), vec2( 0.014, 0.022 ) ) );
      skinLip = min( 1.0, 1.4 * spot( vMapUv, vec2( 0.910, 0.4832 ), vec2( 0.012, 0.019 ) ) );
      { float grow = skinRoots.r * rootAmount * smoothstep( 0.0, 0.6, skinRoots.r + 0.3 * ( texture2D( poreMap, vMapUv * poreScale * 2.7 ).b - 0.6 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, rootColor, clamp( grow, 0.0, 0.97 ) ); photoColor = mix( photoColor, rootColor, clamp( grow, 0.0, 0.97 ) );
        // little light reaches the scalp between longer hairs
        float under = 1.0 - 0.8 * rootAmount * max( rootDeep * smoothstep( 0.55, 0.85, skinRoots.r ), 0.8 * skinRoots.r * smoothstep( 0.28, 0.52, 1.0 - skinRoots.g ) ); diffuseColor.rgb *= under; photoColor *= under; }
      // hardly any light gets between the lips
      { float dark = 1.0 - 0.62 * vLipLine; diffuseColor.rgb *= vec3( 1.0, 0.9, 0.9 ) * dark + vec3( 0.0, 0.1, 0.1 ); photoColor *= dark; }
      // blood and pigment are never even
      { float a = texture2D( blotchMap, vMapUv * 3.0 ).b - 0.5; diffuseColor.rgb *= vec3( 1.0 ) - vec3( 0.07, 0.20, 0.18 ) * a; }
      diffuseColor.rgb *= mix( vec3( 0.985, 0.975, 0.972 ), mix( vec3( 0.86, 0.80, 0.78 ), vec3( 1.03 ), smoothstep( 0.2, 0.75, skinPore ) ), skinFine );`,
    roughnessmap_fragment: (t) => `${t}
      roughnessFactor = clamp( roughnessFactor + 0.30 * skinFine * ( 0.62 - skinPore ) - 0.035 * ( 1.0 - skinFine ) - mix( 0.09, 0.075, relight ) * skinOil - mix( 0.16, 0.10, relight ) * skinLip + mix( 0.22, 0.12, relight ) * ( texture2D( blotchMap, vMapUv * 9.0 ).b - 0.5 ) + 0.35 * skinRoots.r * rootAmount - 0.22 * nail - mix( 0.14, 0.08, relight ) * skinReal.z + relight * ( 0.05 + 0.3 * ( 1.0 - smoothstep( 0.2, 0.8, dot( normalize( vNormal ), normalize( vViewPosition ) ) ) ) ), mix( 0.2, 0.36, relight ), 1.0 );`,
    normal_fragment_maps: () => `
      smoothNormal = normal;
      { mat3 f = uvFrame( - vViewPosition, normal, vMapUv );
        vec2 p = ( texture2D( poreMap, vMapUv * poreScale ).xy * 2.0 - 1.0 ) * poreDepth;
        p = p * mix( 0.55, 0.30, relight ) + skinReal.xy * vec2( 0.36, - 0.36 ) * smoothstep( 0.12, 0.6, dot( normal, normalize( vViewPosition ) ) );
        p *= skinFine;
        p *= ( 1.0 - 0.6 * skinLip ) * mix( 1.0, smoothstep( 0.2, 0.75, dot( normal, normalize( vViewPosition ) ) ), relight );
        p += ( texture2D( blotchMap, vMapUv * 11.0 ).xy * 2.0 - 1.0 ) * mix( 0.65, 0.12, relight );
        float c = luma( texture2D( map, vMapUv ).rgb );
        vec2 g = vec2( luma( texture2D( map, vMapUv + vec2( mapStep.x, 0.0 ) ).rgb ) - c, luma( texture2D( map, vMapUv + vec2( 0.0, mapStep.y ) ).rgb ) - c );
        p -= clamp( g * 3.0, - 0.25, 0.25 ) * mix( 0.4, 1.0, skinFine );
        p -= vec2( texture2D( bodyMap, vMapUv + vec2( 0.0008, 0.0 ) ).g - bodyLife.g, texture2D( bodyMap, vMapUv + vec2( 0.0, 0.0008 ) ).g - bodyLife.g ) * 0.55; // veins stand out a little
        if ( handLife.r > 0.0 || abs( handLife.g - 0.55 ) > 0.015 ) {
          vec2 q = vec2( 0.0016, 0.0 ); vec4 hx = handHere( handAt + q.xy ) - handHere( handAt - q.xy ), hy = handHere( handAt + q.yx ) - handHere( handAt - q.yx );
          vec2 slope = vec2( hx.g, hy.g ) * 1.5 + vec2( hx.r, hy.r ) * ( 1.1 * smoothstep( 0.25, 0.45, handLife.r ) * ( 1.0 - smoothstep( 0.55, 0.75, handLife.r ) ) + 0.22 * nail ); slope.x *= vMapUv.x < 0.558 ? - 1.0 : 1.0;
          p = p * ( 1.0 - 0.9 * nail ) - slope; }
        // lips have fine folds that run up and down
        { float a = vMapUv.y * 5200.0 + sin( vMapUv.x * 900.0 ) * 0.7, b = vMapUv.y * 3300.0 - sin( vMapUv.x * 640.0 + 1.0 ) * 0.9, seen = smoothstep( 1.4, 0.4, fwidth( a ) );
          p.y += ( cos( a ) * ( 0.6 + 0.4 * sin( vMapUv.y * 700.0 ) ) + 0.8 * cos( b ) ) * 0.17 * seen * smoothstep( 0.45, 0.85, skinLip ) * min( 1.0, skinFine * 2.0 ); }
        normal = normalize( f * vec3( p, 1.0 ) ); }`,
    lights_physical_pars_fragment: (t) => swap(t, DIFFUSE_END, `
      vec3 wrap = mix( vec3( 0.27, 0.15, 0.10 ), mix( vec3( 0.31, 0.23, 0.19 ), vec3( 0.25, 0.20, 0.175 ), skinFine ), relight ); // smooth skin lets more light through
      wrap += texture2D( aoMap, vAoMapUv ).g * vec3( 0.22, 0.07, 0.035 ); // fingers, eyelids and the wings of the nose are thin, so red light comes through
      vec3 nl = vec3( dot( mix( geometryNormal, smoothNormal, 0.85 ), directLight.direction ), dot( mix( geometryNormal, smoothNormal, 0.5 ), directLight.direction ), dot( geometryNormal, directLight.direction ) );
      vec3 bent = saturate( ( nl + wrap ) / ( 1.0 + wrap ) );
      reflectedLight.directDiffuse += bent * bent * ( 3.0 - 2.0 * bent ) * 0.35 * directLight.color * diffuseBRDF + bent * 0.65 * directLight.color * diffuseBRDF;
      // a second, tighter highlight from the thin film of oil
      PhysicalMaterial oil = material; oil.roughness = material.roughness * 0.58;
      reflectedLight.directSpecular += irradiance * mix( 0.22, mix( 0.36, 0.26, skinFine ) * smoothstep( 0.25, 0.7, dot( geometryNormal, geometryViewDir ) ), relight ) * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, oil );`),
    lights_fragment_begin: (t) => t.replace(SHADOW_LINE, (_, s) => `directLight.color *= skinShadow( ${s}, dot( smoothNormal, directLight.direction ) );`),
    aomap_fragment: (t) => t.replace('* aoMapIntensity + 1.0;', '* aoMapIntensity + 1.0;\n\tambientOcclusion *= mix( 1.0, skinRoots.g, 0.85 );\n\treflectedLight.directDiffuse *= mix( vec3( 1.0 ), vec3( 1.0, 0.93, 0.90 ), 1.0 - ambientOcclusion ) * mix( 0.55, 1.0, ambientOcclusion );\n\treflectedLight.directSpecular *= smoothstep( 0.1, 0.75, ambientOcclusion ) * ( 1.0 - 0.45 * skinLip ) * ( 1.0 - 0.9 * smoothstep( 0.0, 0.5, vLipLine ) );\n\t{ float bare = smoothstep( 0.3, 0.85, luma( texture2D( map, vMapUv, 2.0 ).rgb ) / max( luma( texture2D( map, vMapUv, 7.0 ).rgb ), 0.004 ) ); float dry = mix( 1.0, mix( 0.12, 0.72, bare ), relight ) * ( 1.0 - 0.85 * beardDark ); reflectedLight.directSpecular *= dry; reflectedLight.indirectSpecular *= dry; } // stubble and deep folds do not shine'),
    // Where a photo covers the face, its own light is kept, and the lamps of the room only add a little depth.
    opaque_fragment: (t) => `
      {
        // the rest of the skin follows in part, so neck, ears and hands match the face
        float follow = max( photoHere, 0.6 ) * ( 1.0 - relight );
        vec3 lamps = totalDiffuse * toneMappingExposure;
        float even = clamp( luma( lamps ) / max( luma( diffuseColor.rgb ), 0.004 ), 0.0, 2.0 );
        float peak = max( photoColor.r, max( photoColor.g, photoColor.b ) );
        float full = peak < 0.62 ? peak : 0.1444 / max( 1.0 - peak, 0.02 ) + 0.24; // undoes the soft highlights of the picture
        vec3 seen = photoColor * full / max( peak, 0.001 ) * mix( 1.0, even, mix( 0.8, photoDepth, photoHere ) );
        // pores and fine lines, which the photo is often too soft to hold: small shadows that leave the color as it is
        { float relief = dot( normal - smoothNormal, normalize( vec3( 0.35, 0.75, 0.55 ) ) );
          float fine = ( ( skinPore - poreMean ) * 0.2 + clamp( relief, - 0.4, 0.4 ) * 0.62 ) * mix( 0.6, 1.0, photoSoft );
          seen *= max( 0.0, 1.0 + fine * ( 1.0 - 0.7 * skinLip ) * ( 1.0 - 0.7 * skinRoots.r * rootAmount ) ); }
        outgoingLight = mix( outgoingLight - totalSpecular * 0.5, seen / toneMappingExposure + totalSpecular * mix( 0.35, 0.12, photoHere ), follow );
        outgoingLight = mix( vec3( luma( outgoingLight ) ), outgoingLight, 1.0 - 0.13 * relight ); // a strong lamp must not turn skin orange
      }
      ${t}`,
  });
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (s) => {
    compile(s); s.uniforms.give = GIVE; s.uniforms.relight = RELIGHT; s.uniforms.fineness = FINE;
    s.vertexShader = swap(swap(s.vertexShader, include('common'), `${CHUNK.common}\nattribute vec2 soft; uniform vec3 give; varying float vLipLine;`), include('begin_vertex'), `${CHUNK.begin_vertex}\ntransformed += give * soft.y; vLipLine = soft.x;`);
  };
  // The mask made by SkinPainter.photoMask(), or null.
  m.setPhoto = (mask) => {
    uniforms.photoMap.value = mask ? new THREE.CanvasTexture(mask) : blank;
    uniforms.photoAmount.value = mask ? 1 : 0;
  };
  let rootsNext = null;
  m.setRoots = (item, hex, deep = null) => {
    const next = item?.roots ? texture(item.roots, false) : blank, show = () => { uniforms.rootMap.value = next; uniforms.rootAmount.value = item?.roots ? 1 : 0; };
    rootsNext = next;
    if (next.image) show(); else ready().then(() => { if (rootsNext === next) show(); }); // the last picture stays until the new one is there
    if (hex != null) uniforms.rootColor.value.set(hex).multiplyScalar(0.32);
    if (deep != null) uniforms.rootDeep.value = deep;
  };
  // The skin tone beside the beard, and how sure it is that there is one (0 to 1).
  m.setBeard = (hex, amount) => { const c = new THREE.Color(hex); uniforms.beardSkin.value.set(c.r, c.g, c.b, amount); };
  let inkPicture = null;
  m.setMale = (v) => { uniforms.bodyHair.value = 0.5 * Math.min(1, Math.max(0, (v - 0.55) / 0.35)); };
  // The picture made by tattoo.js, or null.
  m.setInk = (t, picture) => { uniforms.inkMap.value = t ?? blank; uniforms.inkAmount.value = t ? 1 : 0; inkPicture = t ? picture : null; };
  m.setMap = (s) => {
    m.map = pictureOf(s);
    const w = m.map.image?.width || 1024;
    uniforms.mapStep.value.setScalar(1 / Math.min(w, 2048));
    m.needsUpdate = true;
  };
  recipes.set(m, { items: () => [uniforms.rootMap.value, inkPicture && { image: inkPicture() }], pixel: (p, [root, ink]) => {
    if (ink?.[3]) for (let j = 0; j < 3; j++) p[j] = lerp(p[j], ink[j] ** 2.2, ink[3] * 0.9);
    if (!root) return;
    const k = Math.min(0.94, root[0] * uniforms.rootAmount.value), c = uniforms.rootColor.value;
    p[0] = lerp(p[0], c.r, k); p[1] = lerp(p[1], c.g, k); p[2] = lerp(p[2], c.b, k);
  } });
  return m;
}

function pictureOf(source) {
  if (typeof source === 'string') return texture(source);
  if (source?.isTexture) { source.colorSpace = THREE.SRGBColorSpace; source.anisotropy = 8; return source; }
  const t = new THREE.CanvasTexture(source);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- eyes

// Eyes in any colour. `item` is the HighPolyEyes entry of items.json.
export function eyeMaterial(item, hex = 0x5a3a22) {
  const want = new THREE.Color(hex);
  const far = ([r, g, b]) => { const s = Math.max(r, g, b) || 1, w = Math.max(want.r, want.g, want.b) || 1; return Math.hypot(r / s - want.r / w, g / s - want.g / w, b / s - want.b / w); };
  const name = Object.keys(item.irises).sort((a, b) => far(item.irisMean[a]) - far(item.irisMean[b]))[0];
  const mean = item.irisMean[name];
  const uniforms = { irisColor: { value: want }, irisLuma: { value: 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2] }, relight: RELIGHT, eyeAxis: { value: new V3(0, 0, 1) } };
  const m = new THREE.MeshPhysicalMaterial({ map: texture(item.irises[name]), roughness: 0.5, specularIntensity: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 });
  m.name = 'Eyes';
  patch(m, 'eye', uniforms, `uniform vec3 irisColor; uniform float irisLuma; uniform float relight; ${FRAME} vec2 eyeSpot; float eyeShade; uniform vec3 eyeAxis;`, {
    map_fragment: () => `
      { vec2 c = vMapUv.x + vMapUv.y < 1.0 ? vec2( 0.2895, 0.2905 ) : vec2( 0.7055, 0.7025 );
        eyeSpot = ( vMapUv - c ) / 0.1145; // one at the rim of the iris
        // the iris lies behind the clear front of the eye, so it shifts with the view
        vec3 v = normalize( vViewPosition ); mat3 f = uvFrame( - vViewPosition, normalize( vNormal ), vMapUv );
        float r = length( eyeSpot ), inside = 1.0 - smoothstep( 0.8, 1.1, r );
        vec2 look = vMapUv - vec2( dot( v, normalize( f[0] ) ), dot( v, normalize( f[1] ) ) ) * 0.022 * inside;
        vec3 s = texture2D( map, look ).rgb;
        float q = length( ( look - c ) / 0.1145 );
        float ring = 1.0 - smoothstep( 0.90, 1.04, q );
        vec3 iris = irisColor * pow( max( luma( s ), 0.0 ) / irisLuma, 0.8 ) * mix( 1.25, 0.85, smoothstep( 0.35, 0.9, q ) );
        iris *= smoothstep( 0.30, 0.40, q );
        iris *= 1.0 - 0.75 * smoothstep( 0.70, 0.98, q );
        iris *= mix( 1.0, 0.62, relight ); // under a strong lamp the iris still lies deep in the eye
        vec3 white = pow( s, vec3( 0.8, 0.86, 0.88 ) ) * vec3( 0.47, 0.425, 0.40 );
        white = mix( white, white * vec3( 0.86, 0.62, 0.56 ), smoothstep( 1.55, 2.5, r ) );
        diffuseColor.rgb = mix( white, iris, ring );
        // the lids and lashes keep light off the upper part of the eye
        // moist pink skin in the corners, and fine veins towards them
        { float side = abs( eyeSpot.x ); white *= mix( vec3( 1.0 ), vec3( 0.93, 0.74, 0.70 ), smoothstep( 1.25, 2.2, side ) );
          float vein = texture2D( map, look * 1.0 ).r - texture2D( map, look * 1.0 ).g; white *= 1.0 - vec3( 0.1, 0.6, 0.6 ) * clamp( vein, 0.0, 0.4 ); diffuseColor.rgb = mix( white, iris, ring ); }
        eyeShade = mix( 1.0, mix( 0.42, 0.30, relight ), smoothstep( 0.15, 1.35, eyeSpot.y ) ) * mix( 1.0, 0.55, smoothstep( 1.0, 2.3, abs( eyeSpot.x ) ) ) * mix( 1.0, 0.62, smoothstep( 0.6, 1.4, - eyeSpot.y ) );
        diffuseColor.rgb *= eyeShade; }`,
    clearcoat_normal_fragment_maps: () => `
      // the iris is a dish, with the round clear front of the eye before it
      { mat3 f = uvFrame( - vViewPosition, normal, vMapUv ); float r = length( eyeSpot );
        vec3 dome = normalize( eyeAxis + ( normalize( f[0] ) * eyeSpot.x + normalize( f[1] ) * eyeSpot.y ) * 0.62 );
        clearcoatNormal = normalize( mix( dome, normal, smoothstep( 0.95, 1.3, r ) ) ); }`,
    aomap_fragment: () => `clearcoatSpecularIndirect = max( clearcoatSpecularIndirect - 0.35, 0.0 ) * eyeShade * 0.4 + clearcoatSpecularIndirect * 0.025; clearcoatSpecularIndirect *= 1.0 + 0.5 * relight; clearcoatSpecularDirect *= 1.6;
      #if NUM_DIR_LIGHTS > 0
      { // the lamp shows as a small bright window near the pupil, also below the lashes. That is what makes an eye look alive
        vec3 h = normalize( directionalLights[ 0 ].direction + geometryViewDir ); float d = acos( clamp( dot( clearcoatNormal, h ), -1.0, 1.0 ) );
        clearcoatSpecularDirect += directionalLights[ 0 ].color * 0.32 * ( 1.0 - smoothstep( 0.055, 0.10, d ) ) * ( 1.0 - smoothstep( 0.9, 1.15, length( eyeSpot ) ) ); }
      #endif
      reflectedLight.indirectSpecular *= eyeShade;`,
  });
  const turn = new THREE.Matrix4();
  m.onBeforeRender = (renderer, scene, camera, geometry, mesh) => {
    const all = mesh.skeleton, i = all ? all.bones.findIndex((b) => b.name === 'eye.L') : -1;
    uniforms.eyeAxis.value.set(0, 0, 1);
    if (i >= 0) uniforms.eyeAxis.value.transformDirection(turn.multiplyMatrices(all.bones[i].matrixWorld, all.boneInverses[i]));
    uniforms.eyeAxis.value.transformDirection(camera.matrixWorldInverse);
  };
  recipes.set(m, { items: () => [], pixel: (p, _, u, v) => {
    const c = u + v < 1 ? [0.2895, 0.2905] : [0.7055, 0.7025], r = Math.hypot(u - c[0], v - c[1]) / 0.1145;
    if (r > 1) return;
    const k = r < 0.36 ? 0 : ((0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / uniforms.irisLuma.value) ** 0.8 * 1.3;
    p[0] = want.r * k; p[1] = want.g * k; p[2] = want.b * k;
  } });
  return m;
}

// ---------------------------------------------------------------- hair, lashes, brows

const SOFT_EDGE = /* glsl */`
  // Soft hair edges through the samples of each pixel, so nothing has to be sorted.
  float softEdge( float a, float lo, float hi ) {
    float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    return clamp( smoothstep( lo, hi, a ) + ( n - 0.5 ) * 0.24 * step( 0.02, a ), 0.0, 1.0 );
  }
`;

const HAIR_HEAD = /* glsl */`
  uniform sampler2D strandMap; uniform vec3 crown; uniform vec3 down; uniform vec3 hairColor; uniform float hairShine;
  ${FRAME} ${SOFT_EDGE}
  vec3 strand; float strandNoise; float hairDepth;
  float lobe( vec3 t, vec3 h, float e ) { float d = dot( t, h ); return smoothstep( - 1.0, 0.0, d ) * pow( max( 1.0 - d * d, 0.0 ), e * 0.5 ); }
`;

const SHINE = { afro01: 0.18, short01: 0.55, Braid01: 0.8 };

// Hair in any colour, with a highlight that runs across the strands.
export function hairMaterial(item, hex = 0x2b1c12, { shine = SHINE[item.id] ?? 1 } = {}) {
  const color = new THREE.Color(hex);
  const uniforms = { strandMap: { value: texture(item.strands, false) }, crown: { value: new V3(0, 1.7, 0) }, down: { value: new V3(0, -1, 0) }, hairColor: { value: color }, hairShine: { value: shine } };
  const m = new THREE.MeshStandardMaterial({ map: texture(item.map), roughness: 0.62, side: THREE.DoubleSide, ...COVERAGE });
  m.name = 'Hair';
  patch(m, 'hair', uniforms, HAIR_HEAD, {
    map_fragment: () => `
      vec4 tex = texture2D( map, vMapUv ); 
      diffuseColor.a = softEdge( tex.a, 0.12, 0.72 ); if ( diffuseColor.a < 0.03 ) discard;
      vec2 fibre = texture2D( strandMap, vMapUv ).rg;
      hairDepth = clamp( pow( fibre.g * 2.0, 1.15 ), 0.2, 1.9 ); strandNoise = fibre.r - 0.5;
      diffuseColor.rgb = hairColor * 0.78 * hairDepth * ( 1.0 + strandNoise * 0.9 );
      { // strands fall away from the crown and down
        vec3 away = - vViewPosition - crown, n = normalize( vNormal );
        vec3 d = normalize( away ) * 0.8 + down * smoothstep( 0.03, 0.14, length( away ) );
        strand = normalize( d - n * dot( d, n ) + 1e-4 ); }`,
    lights_physical_pars_fragment: (t) => swap(swap(t, DIFFUSE_END, `
      float nl = dot( geometryNormal, directLight.direction );
      float round = sqrt( max( 0.0, 1.0 - pow2( dot( strand, directLight.direction ) ) ) );
      reflectedLight.directDiffuse += directLight.color * diffuseBRDF * mix( saturate( ( nl + 0.35 ) / 1.35 ), round * saturate( nl * 2.0 + 0.6 ), 0.4 );
      { vec3 h = normalize( directLight.direction + geometryViewDir );
        vec3 t1 = normalize( strand + geometryNormal * ( 0.10 + strandNoise * 0.35 ) ), t2 = normalize( strand + geometryNormal * ( - 0.14 + strandNoise * 0.35 ) );
        float lit = saturate( nl * 1.6 + 0.35 ) * hairShine * hairDepth;
        reflectedLight.directSpecular += directLight.color * lit * ( vec3( 0.05 ) * lobe( t1, h, 160.0 ) + ( hairColor * 0.55 + 0.012 ) * lobe( t2, h, 26.0 ) ); }`),
      'reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;', ''),
    aomap_fragment: () => 'reflectedLight.indirectSpecular *= 0.55 * hairDepth * hairShine; reflectedLight.indirectDiffuse *= 0.55 + 0.45 * hairDepth;',
  }, 0.002);
  m.onBeforeRender = (renderer, scene, camera, geometry, mesh) => {
    const head = mesh.skeleton?.bones.find((b) => b.name === 'head');
    if (!head) return;
    uniforms.crown.value.set(0, 0.17, -0.015).applyMatrix4(head.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    uniforms.down.value.set(0, -1, 0).transformDirection(camera.matrixWorldInverse);
  };
  m.setColor = (h) => color.set(h);
  recipes.set(m, { items: () => [uniforms.strandMap.value], pixel: (p, [f]) => { const k = f ? Math.min(1.9, Math.max(0.2, (f[1] * 2) ** 1.15)) * (0.55 + f[0] * 0.9) * 0.78 : 1; p[0] = color.r * k; p[1] = color.g * k; p[2] = color.b * k; } });
  return m;
}

function fineHair(item, hex, name, lo, hi, depth) {
  const color = new THREE.Color(hex);
  const m = new THREE.MeshStandardMaterial({ map: texture(item.map), roughness: 0.95, envMapIntensity: 0.4, side: THREE.DoubleSide, ...COVERAGE });
  m.name = name;
  patch(m, name, { hairColor: { value: color }, edge: { value: new THREE.Vector2(lo, hi) } }, `uniform vec3 hairColor; uniform vec2 edge; ${SOFT_EDGE}`, {
    map_fragment: () => 'diffuseColor.a = softEdge( texture2D( map, vMapUv ).a, edge.x, edge.y ); if ( diffuseColor.a < 0.04 ) discard; diffuseColor.rgb = hairColor;',
  }, depth);
  m.setColor = (h) => color.set(h);
  recipes.set(m, { items: () => [], pixel: (p) => { p[0] = color.r; p[1] = color.g; p[2] = color.b; } });
  return m;
}

export const lashMaterial = (item, hex = 0x0c0806) => fineHair(item, hex, 'Lashes', 0.35, 1.5, 0.001);
export const browMaterial = (item, hex = 0x2b1c12) => fineHair(item, new THREE.Color(hex).multiplyScalar(0.8), 'Brows', 0.05, 0.95, 0.0025);

export function teethMaterial(item) {
  const m = new THREE.MeshStandardMaterial({ map: texture(item.map), color: 0xe9ddd2, roughness: 0.22, alphaTest: item.alpha ? 0.5 : 0 });
  m.name = 'Teeth';
  // little light reaches the inside of a mouth
  patch(m, 'teeth', {}, '', { aomap_fragment: () => 'reflectedLight.indirectDiffuse *= 0.35; reflectedLight.indirectSpecular *= 0.3; reflectedLight.directDiffuse *= 0.6; reflectedLight.directSpecular *= 0.45;' });
  return m;
}

// ---------------------------------------------------------------- clothes

const LAYER = { shoes: 0.002, bottom: 0.004, top: 0.014, outfit: 0.005, dress: 0.007, hat: 0.012, glasses: 0.002 };

// Clothes, shoes, hats and glasses. The tint is null for the original colours, one colour,
// or { top, bottom } for an outfit whose upper and lower parts differ.
export function clothMaterial(item, tint = null) {
  const hard = item.kind === 'glasses', shoe = item.kind === 'shoes';
  const both = tint !== null && typeof tint === 'object' && !tint.isColor;
  const pair = both ? [tint.top, tint.bottom] : [tint, tint];
  const lums = item.lums ?? [item.lum, item.lum];
  const uniforms = {
    tints: { value: pair.map((h) => new THREE.Color(h ?? 0xffffff)) }, tinted: { value: new THREE.Vector2(...pair.map((h) => (h == null ? 0 : 1))) },
    lums: { value: new THREE.Vector2(...lums.map((l) => Math.max(l, 0.004))) }, partMap: { value: item.parts ? texture(item.parts, false) : blank },
    weaveMap: { value: weaveTexture() }, weaveScale: { value: Math.round((item.metres || 1.5) / 0.028) }, weaveDepth: { value: hard || shoe ? 0 : 0.35 }, fuzz: { value: hard || shoe ? 0 : 0.5 },
  };
  const m = new THREE.MeshStandardMaterial({ map: texture(item.map), roughness: hard ? 0.18 : shoe ? 0.48 : 0.86, side: item.alpha ? THREE.DoubleSide : THREE.FrontSide });
  m.name = item.id;
  if (item.normal) { m.normalMap = texture(item.normal, false); m.normalScale.setScalar(1.1); }
  if (item.ao) m.aoMap = texture(item.ao, false);
  if (hard) { m.transparent = true; m.side = THREE.DoubleSide; } else if (item.alpha) { m.alphaTest = 0.4; Object.assign(m, COVERAGE); }
  patch(m, `cloth${item.normal ? 'n' : ''}`, uniforms, `
    uniform vec3 tints[ 2 ]; uniform vec2 tinted; uniform vec2 lums; uniform sampler2D partMap; uniform sampler2D weaveMap;
    uniform float weaveScale; uniform float weaveDepth; uniform float fuzz; ${FRAME}`, {
    map_fragment: (t) => `${t}
      { float low = step( 0.5, texture2D( partMap, vMapUv ).r ); float on = mix( tinted.x, tinted.y, low );
        float shade = clamp( luma( sampledDiffuseColor.rgb ) / mix( lums.x, lums.y, low ), 0.0, 2.6 );
        shade = shade > 1.0 ? 1.0 + ( shade - 1.0 ) * 0.35 : pow( shade, 0.8 );
        diffuseColor.rgb = mix( diffuseColor.rgb, mix( tints[ 0 ], tints[ 1 ], low ) * shade, on );
        diffuseColor.rgb *= 1.0 + weaveDepth * 0.55 * ( texture2D( weaveMap, vMapUv * weaveScale ).b - 0.62 ); }`,
    normal_fragment_maps: (t) => `${t}
      if ( weaveDepth > 0.0 ) { mat3 f = uvFrame( - vViewPosition, normal, vMapUv ); vec2 w = texture2D( weaveMap, vMapUv * weaveScale ).xy * 2.0 - 1.0; normal = normalize( f * vec3( w * weaveDepth * faceDirection, 1.0 ) ); }`,
    aomap_fragment: (t) => `${t}
      { float rim = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 3.0 ) * fuzz; vec3 c = mix( diffuseColor.rgb, vec3( luma( diffuseColor.rgb ) ), 0.3 ) + 0.02;
        reflectedLight.indirectDiffuse += rim * c * irradiance * RECIPROCAL_PI; reflectedLight.indirectSpecular *= 1.0 - 0.55 * fuzz; }`,
  }, LAYER[item.kind] ?? 0.004);
  if (pair.some((h) => h != null)) recipes.set(m, { items: () => [uniforms.partMap.value], pixel: (p, [part]) => {
    const i = part && part[0] > 0.5 ? 1 : 0;
    if (!uniforms.tinted.value.getComponent(i)) return;
    let k = Math.min(2.6, (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / uniforms.lums.value.getComponent(i));
    k = k > 1 ? 1 + (k - 1) * 0.35 : k ** 0.8;
    const c = uniforms.tints.value[i]; p[0] = c.r * k; p[1] = c.g * k; p[2] = c.b * k;
  } });
  return m;
}

const smooth = THREE.MathUtils.smoothstep;
const legs = new Map(); // which points of a pair of shoes belong to the socks

function sockPoints(human, id, points) {
  if (legs.has(id)) return legs.get(id);
  const g = human.assets.items.get, tri = g(`${id}.tri`), vertex = g(`${id}.vertex`), n = points.length / 3;
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const top = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < tri.length; t += 3) { const a = top(vertex[tri[t]]); up[top(vertex[tri[t + 1]])] = a; up[top(vertex[tri[t + 2]])] = a; }
  const high = new Map(), low = new Map();
  for (let i = 0; i < n; i++) { const r = top(i), y = points[i * 3 + 1]; high.set(r, Math.max(high.get(r) ?? -99, y)); low.set(r, Math.min(low.get(r) ?? 99, y)); }
  const floor = Math.min(...low.values()), out = [];
  for (let i = 0; i < n; i++) { const r = top(i); if (high.get(r) > floor + 1.8 && low.get(r) > floor + 0.35) out.push(i); }
  legs.set(id, out);
  return out;
}

const lowest = (p) => { let y = Infinity; for (let i = 1; i < p.length; i += 3) y = Math.min(y, p[i]); return y; };
const highest = (p) => { let y = -Infinity; for (let i = 1; i < p.length; i += 3) y = Math.max(y, p[i]); return y; };

// Makes the things a person wears sit well together: socks inside trousers, trousers inside boots,
// hair under a hat. Call it after every change of clothes or hair.
export function settle(human) {
  const { worn } = human, shoes = worn.get('shoes'), legwear = worn.get('bottom') ?? worn.get('outfit'), hair = worn.get('hair'), hat = worn.get('hat');
  const shape = (item) => human.project(item.id, item === shoes ? human.points : human.flat ?? human.points, true);
  const before = [...worn.values()].map((i) => [i, i.adjust]);
  for (const item of [shoes, legwear, hair]) if (item) item.adjust = null;
  if (shoes && legwear) {
    const boot = () => highest(shape(shoes)) - lowest(shape(shoes)) > 3;
    const made = human.item(shoes.id).made;
    shoes.adjust = (p) => {
      if (boot()) return;
      if (made) return slim(p);
      const hem = lowest(shape(legwear)), sock = sockPoints(human, shoes.id, p), floor = lowest(p);
      if (hem > floor + 2.6) return;
      for (const side of [-1, 1]) {
        const mine = sock.filter((i) => p[i * 3] * side > 0), c = [[0, 0, 0, 0], [0, 0, 0, 0]];
        if (!mine.length) continue;
        const ys = mine.map((i) => p[i * 3 + 1]), lo = Math.min(...ys), hi = Math.max(...ys), mid = (lo + hi) / 2;
        for (const i of mine) { const k = c[p[i * 3 + 1] > mid ? 1 : 0]; k[0] += p[i * 3]; k[1] += p[i * 3 + 1]; k[2] += p[i * 3 + 2]; k[3]++; }
        for (const k of c) for (let j = 0; j < 3; j++) k[j] /= k[3] || 1;
        for (const i of mine) {
          const y = p[i * 3 + 1], t = (y - c[0][1]) / (c[1][1] - c[0][1] || 1), f = y > hem + 0.1 ? 0.5 : 0.84;
          for (const j of [0, 2]) { const a = c[0][j] + (c[1][j] - c[0][j]) * t; p[i * 3 + j] = a + (p[i * 3 + j] - a) * f; }
        }
      }
    };
    // the shaft of a boot under a trouser leg lies close to the leg
    const slim = (p) => {
      const floor = lowest(p), from = floor + 1.75; if (highest(p) < from || lowest(shape(legwear)) > floor + 2.2) return;
      for (const side of [-1, 1]) {
        const c = [0, 0, 0]; for (let i = 0; i < p.length; i += 3) if (p[i] * side > 0 && p[i + 1] > from) { c[0] += p[i]; c[1] += p[i + 2]; c[2]++; }
        if (c[2]) for (let i = 0; i < p.length; i += 3) if (p[i] * side > 0) { const f = 1 - 0.2 * smooth(p[i + 1], from - 0.35, from + 0.25); p[i] = c[0] / c[2] + (p[i] - c[0] / c[2]) * f; p[i + 2] = c[1] / c[2] + (p[i + 2] - c[1] / c[2]) * f; }
      }
    };
    legwear.adjust = (p) => {
      const top = worn.get('top');
      if (top && legwear.slot === 'bottom') { // the waistband goes under the shirt
        const hem = lowest(shape(top)), skin = human.project(legwear.id, human.points, false);
        for (let i = 0; i < p.length; i += 3) { const k = 0.85 * smooth(p[i + 1], hem + 0.1, hem + 0.5); if (k) for (let j = 0; j < 3; j += 2) p[i + j] = lerp(p[i + j], skin[i + j], k); }
      }
      if (!boot()) return;
      const b = shape(shoes), rim = highest(b), low = rim - 2.2;
      if (made || rim - lowest(b) > 3.2) { // a leg inside a tall boot ends a hand below its rim, close to the skin
        let middle = 0; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 0.15 && p[i + 1] < rim) middle++;
        if (middle > 3) return; // a skirt stays over the boots
        const skin = human.project(legwear.id, human.points, false), end = rim - 0.9, sum = [[0, 0, 0], [0, 0, 0]];
        for (let i = 0; i < p.length; i += 3) if (Math.abs(skin[i + 1] - end) < 0.35) { const c = sum[skin[i] > 0 ? 1 : 0]; c[0] += skin[i]; c[1] += skin[i + 2]; c[2]++; }
        for (let i = 0; i < p.length; i += 3) {
          const k = 1 - smooth(p[i + 1], rim - 0.6, rim + 0.05), c = sum[skin[i] > 0 ? 1 : 0]; if (!k || !c[2]) continue;
          const x = c[0] / c[2], z = c[1] / c[2], f = p[i + 1] < end ? 0.4 : 0.7;
          p[i] = lerp(p[i], x + (skin[i] - x) * f, k); p[i + 1] = Math.max(p[i + 1], end); p[i + 2] = lerp(p[i + 2], z + (skin[i + 2] - z) * f, k);
        }
        return;
      }
      for (const side of [-1, 1]) {
        const c = [[0, 0, 0, 0], [0, 0, 0, 0]];
        for (let i = 0; i < b.length; i += 3) if (b[i] * side > 0 && b[i + 1] > low) { const k = c[b[i + 1] > rim - 1.1 ? 1 : 0]; for (let j = 0; j < 3; j++) k[j] += b[i + j]; k[3]++; }
        for (const k of c) for (let j = 0; j < 3; j++) k[j] /= k[3] || 1;
        for (let i = 0; i < p.length; i += 3) {
          if (p[i] * side <= 0 || p[i + 1] > rim + 0.4) continue;
          const f = 0.6 * (1 - smooth(p[i + 1], rim - 0.7, rim + 0.25)), t = Math.max(-0.3, (p[i + 1] - c[0][1]) / (c[1][1] - c[0][1] || 1));
          for (const j of [0, 2]) p[i + j] = lerp(p[i + j], c[0][j] + (c[1][j] - c[0][j]) * t, f);
        }
      }
    };
  }
  if (hair && hat) hair.adjust = (p) => {
    const h = shape(hat), skin = human.project(hair.id, human.points, false), c = [0, 0, 0], n = h.length / 3, bins = 24;
    for (let i = 0; i < h.length; i++) c[i % 3] += h[i] / n;
    // the height of the brim in every direction round the head
    const turn = (x, z) => Math.floor(((Math.atan2(z - c[2], x - c[0]) / Math.PI + 1) / 2) * bins + bins) % bins, brim = new Array(bins).fill(99);
    for (let i = 0; i < h.length; i += 3) { const b = turn(h[i], h[i + 2]); brim[b] = Math.min(brim[b], h[i + 1]); }
    for (let i = 0; i < p.length; i += 3) {
      const b = turn(p[i], p[i + 2]), edge = Math.min(brim[b], brim[(b + 1) % bins], brim[(b + bins - 1) % bins]);
      const k = smooth(p[i + 1], edge - 0.35, edge + 0.05);
      if (k) for (let j = 0; j < 3; j++) p[i + j] = lerp(p[i + j], j === 1 ? skin[i + 1] - 0.05 : c[j] + (skin[i + j] - c[j]) * 0.9, k);
    }
  };
  if (human.joints) for (const [item, was] of before) if (was || item.adjust) human.fit(item);
}

// ---------------------------------------------------------------- export

// How to paint each special look into an ordinary picture, for programs that do not know our shaders.
const recipes = new WeakMap();

// An ordinary material with the colours painted in. Use it on a copy of the person that goes into a .glb file.
export function plainMaterial(m) {
  if (m.userData.plain) return m.userData.plain();
  const out = new THREE.MeshStandardMaterial({ name: m.name, roughness: m.roughness, side: m.side, map: m.map, normalMap: m.normalMap });
  const soft = m.alphaToCoverage || m.alphaTest > 0;
  if (soft) out.alphaTest = m.name === 'Lashes' || m.name === 'Brows' ? 0.3 : 0.4;
  if (m.transparent) out.transparent = true;
  const recipe = recipes.get(m);
  if (!recipe || !m.map?.image) return out;
  const w = m.map.image.width, h = m.map.image.height;
  const read = (image, ww, hh) => { const c = Object.assign(document.createElement('canvas'), { width: ww, height: hh }); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0, ww, hh); return [c, g, g.getImageData(0, 0, ww, hh)]; };
  const [canvas, g, data] = read(m.map.image, w, h);
  const extra = recipe.items().map((t) => (t && t !== blank && t.image?.width > 1 ? { w: t.image.width, h: t.image.height, d: read(t.image, t.image.width, t.image.height)[2].data } : null));
  const lin = Float32Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);
  const back = (v) => { const c = Math.min(1, Math.max(0, v)); return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055); };
  const D = data.data, p = [0, 0, 0];
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    p[0] = lin[D[i]]; p[1] = lin[D[i + 1]]; p[2] = lin[D[i + 2]];
    recipe.pixel(p, extra.map((e) => { if (!e) return null; const k = (Math.floor((y * e.h) / h) * e.w + Math.floor((x * e.w) / w)) * 4; return [e.d[k] / 255, e.d[k + 1] / 255, e.d[k + 2] / 255, e.d[k + 3] / 255]; }), (x + 0.5) / w, 1 - (y + 0.5) / h);
    D[i] = back(p[0]); D[i + 1] = back(p[1]); D[i + 2] = back(p[2]);
  }
  g.putImageData(data, 0, 0);
  out.map = pictureOf(canvas);
  out.map.flipY = m.map.flipY;
  return out;
}

// ---------------------------------------------------------------- lights and rooms

const LIGHTS = {
  // One large soft lamp high on one side, hardly any light from the other, and a dark wall: a portrait as in a photo studio.
  portrait: {
    back: ['#3a3f43', '#1b1e21', '#0b0c0e'], floor: 0.6, exposure: 0.96, relight: 0.62,
    key: { color: 0xfff4ea, power: 4.4, at: [-2.2, 1.85, 1.95] }, rim: { color: 0xf0f0ff, power: 0.9, at: [2.0, 1.6, -2.8] }, room: 0.74,
    walls: 0x24272b, floorColor: 0x2a2623,
    boxes: [[-2.7, 2.5, 2.1, 2.0, 2.4, 0xfff4ea, 12], [3.4, 1.3, 1.4, 1.6, 2.6, 0xdfe8ff, 1.5], [2.6, 2.0, -3, 0.7, 3, 0xe4eaff, 4], [0, 4.2, 0, 2.4, 2.4, 0xffffff, 1.2]],
  },
  studio: {
    back: ['#eceae7', '#d3d0cc', '#b9b5b0'], floor: 0.34, exposure: 0.85,
    key: { color: 0xfffaf6, power: 2.85, at: [1.9, 2.0, 2.0] }, rim: { color: 0xe4edff, power: 1.9, at: [-2.2, 1.7, -2.4] }, room: 0.66,
    walls: 0x8c8985, floorColor: 0x9a948d,
    boxes: [[2.6, 2.3, 2.8, 2.0, 2.4, 0xfffaf6, 7], [0.9, 2.3, 3.6, 0.9, 0.9, 0xffffff, 9], [-3.4, 1.4, 1.8, 2.2, 2.8, 0xeaf1ff, 2.6], [-2.4, 2.2, -3, 0.8, 3, 0xffffff, 7], [2.8, 2, -3, 0.7, 3, 0xffffff, 5], [0, 4.2, 0, 3, 3, 0xffffff, 2.2]],
  },
  daylight: {
    back: ['#dfe9f0', '#c6d6df', '#a9b9bf'], floor: 0.4, exposure: 0.78,
    key: { color: 0xfff6e8, power: 3.1, at: [1.9, 2.9, 1.7] }, rim: { color: 0xcfe3ff, power: 1.3, at: [-2.4, 2, -2] }, room: 0.95,
    walls: 0x9fb4c4, floorColor: 0x8d9484,
    boxes: [[1.8, 3.6, 2.2, 1.3, 1.3, 0xfff4e2, 14], [0, 4.4, 0, 6, 6, 0xcfe4ff, 2.6], [-3.6, 1.8, 1.5, 2.6, 3, 0xe4f0ff, 2.6]],
  },
  evening: {
    back: ['#4a4442', '#332f30', '#1f1d20'], floor: 0.55, exposure: 1.4,
    key: { color: 0xffeeda, power: 2.7, at: [2.1, 1.5, 1.7] }, rim: { color: 0xc2d0ff, power: 1.7, at: [-2.1, 1.9, -2.1] }, room: 0.7,
    walls: 0x4a4542, floorColor: 0x463c35,
    boxes: [[2.8, 1.8, 2.2, 1.4, 1.8, 0xffebd6, 8], [-3, 1.8, -2.4, 0.9, 3, 0xbccbff, 5], [-3.4, 1.2, 1.6, 1.6, 2, 0xfff0e4, 1.6], [0, 4.2, 0.5, 2, 2, 0xffefe0, 1.4]],
  },
};

// A room with soft lamps, seen only in reflections and as soft light.
function room(spec) {
  const s = new THREE.Scene();
  const side = (c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(0.9), side: THREE.BackSide });
  const dark = (c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(0.45), side: THREE.BackSide });
  s.add(new THREE.Mesh(new THREE.BoxGeometry(10, 6, 10).translate(0, 2, 0), [side(spec.walls), side(spec.walls), side(spec.walls), dark(spec.floorColor), side(spec.walls), dark(spec.walls)]));
  for (const [x, y, z, w, h, color, power] of spec.boxes) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    b.position.set(x, y, z);
    b.lookAt(0, y > 4 ? 0 : 1.3, 0);
    s.add(b);
  }
  return s;
}

function backdrop([top, mid, low]) {
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), g = c.getContext('2d');
  const l = g.createLinearGradient(0, 0, 0, 512);
  l.addColorStop(0, mid); l.addColorStop(0.72, mid); l.addColorStop(1, low);
  g.fillStyle = l; g.fillRect(0, 0, 512, 512);
  const r = g.createRadialGradient(256, 215, 10, 256, 230, 330);
  r.addColorStop(0, top); r.addColorStop(1, `${top}00`);
  g.fillStyle = r; g.fillRect(0, 0, 512, 512);
  const d = g.getImageData(0, 0, 512, 512), rnd = random(5); // a little grain hides colour steps
  for (let i = 0; i < d.data.length; i += 4) { const n = (rnd() - 0.5) * 3; for (let k = 0; k < 3; k++) d.data[i + k] += n; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function floorMaterial() {
  const m = new THREE.ShadowMaterial({ opacity: 0.3 });
  m.defines = { FLOOR_SHADOW: 1 };
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 floorPoint;\nvoid main() {\n\tfloorPoint = position.xy;');
    s.fragmentShader = s.fragmentShader.replace('uniform vec3 color;', 'uniform vec3 color;\nvarying vec2 floorPoint;').replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );', 'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) * mix( 1.0, 0.25, smoothstep( 0.1, 1.5, length( floorPoint ) ) ) );');
  };
  return m;
}

function blob() {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 8; i++) r.addColorStop(i / 8, `rgba(0,0,0,${(0.62 * (1 - i / 8) ** 1.7).toFixed(3)})`);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export class Studio {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
    this.renderer.debug.checkShaderErrors = false; // asking for errors makes the browser wait for every shader
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.05, 40);
    this.camera.position.set(0.5, 1.2, 4.5);

    const sun = (size) => {
      const l = new THREE.DirectionalLight();
      l.shadow.mapSize.set(size, size);
      this.scene.add(l, l.target);
      return l;
    };
    this.key = sun(2048);
    this.key.castShadow = true;
    this.key.shadow.bias = -0.0003;
    this.key.shadow.radius = 3;
    this.rim = sun(16);

    this.floor = new THREE.Mesh(new THREE.CircleGeometry(3, 64), floorMaterial());
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    const spot = new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, toneMapped: false });
    this.contacts = ['L', 'R'].map((side) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), spot);
      m.scale.set(0.24, 1, 0.42);
      m.position.y = 0.001;
      m.visible = false;
      m.userData.side = side;
      this.scene.add(m);
      return m;
    });
    this.scene.add(this.floor);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, enablePan: true, maxPolarAngle: Math.PI * 0.56, minPolarAngle: Math.PI * 0.12, autoRotateSpeed: 1.8 });
    for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown']) canvas.addEventListener(e, (ev) => { if (e !== 'pointermove' || ev.buttons) this.livelyUntil = performance.now() + 1200; }, { passive: true });
    this.person = null;
    this.onFrame = null;
    this.height = 1.7;
    this.view = 'body';
    this.margins = { top: 0, bottom: 0, left: 0, right: 0 };
    this.quality = 1;
    this.rooms = new Map();
    this.light('studio');
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.timer = new THREE.Timer();
    this.timer.connect?.(document);
    this.renderer.setAnimationLoop((t) => this.draw(t));
  }

  // Gets the graphics card ready for the person on stage while another screen is open.
  async warm() {
    await this.renderer.compileAsync(this.scene, this.camera);
    if (!this.canvas.offsetParent) this.renderer.render(this.scene, this.camera);
  }

  draw(now) {
    if (!this.canvas.offsetParent) return; // another screen is open
    // 30 pictures a second is enough while nobody turns or zooms, and saves power.
    const lively = now < (this.livelyUntil ?? 0);
    if (!lively && now - (this.drawn ?? -100) < 30) return;
    if (lively !== this.lively) { this.lively = lively; this.slow = null; this.wait = 90; }
    this.drawn = now;
    this.timer.update(now);
    const dt = Math.min(this.timer.getDelta(), 0.1);
    this.pace(dt);
    this.onFrame?.(dt);
    this.controls.update(dt);
    this.keepNear();
    this.followPerson();
    // The shadow of somebody who only stands and breathes is drawn for every second picture. It costs as much as the person.
    const shadows = this.renderer.shadowMap;
    this.odd = !this.odd;
    shadows.autoUpdate = this.busy || this.odd;
    this.renderer.render(this.scene, this.camera);
    shadows.autoUpdate = true;
  }

  // Draws fewer pixels when the computer cannot keep up, and more again when it can.
  pace(dt) {
    if (!dt || document.hidden) return;
    this.slow = lerp(this.slow ?? 1 / 60, dt, 0.05);
    this.wait = (this.wait ?? 90) - 1;
    if (this.wait > 0 || this.fixedQuality) return;
    const [low, high] = this.lively ? [33, 52] : [24, 28];
    const next = this.slow > 1 / low ? Math.max(0.55, this.quality * 0.85) : this.slow < 1 / high ? Math.min(this.finest(), this.quality * 1.1) : this.quality;
    if (next < this.quality) this.fell = true; this.wait = next > this.quality ? (this.fell ? 600 : 60) : 90; // up quickly, until it was once too much
    if (Math.abs(next - this.quality) > 0.01) { this.quality = next; this.renderer.hairDetail = next < 0.99 ? next * next : 1; this.resize(); } // a slow computer draws fewer hairs
  }

  // A fast computer draws more pixels than the screen has, so that single hairs come out smooth. Never more than about four million.
  finest() {
    if (!this.renderer.capabilities.isWebGL2 || matchMedia('(pointer: coarse)').matches) return 1;
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, ratio = Math.min(devicePixelRatio, 2);
    return Math.max(1, Math.min(2 / ratio, Math.sqrt(4e6 / (w * h)) / ratio));
  }

  // Moving the view sideways stops before the person leaves the picture.
  keepNear() {
    const { person: p, camera, controls: { target } } = this;
    if (!p?.bones) return;
    const away = target.clone().sub(camera.position), dist = away.length(), half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist * Math.min(1, camera.aspect), limit = 0.08 + half * 0.6;
    away.divideScalar(dist || 1);
    let best = Infinity, shift = null;
    const at = new V3();
    for (const b of p.bones) {
      at.setFromMatrixPosition(b.matrixWorld).sub(target).addScaledVector(away, -at.dot(away)); // seen from the camera
      const d = at.length();
      if (d < best) { best = d; shift = at.clone(); }
    }
    if (best <= limit || best > 50) return;
    shift.multiplyScalar(1 - limit / best);
    target.add(shift); camera.position.add(shift);
  }

  followPerson() {
    const p = this.person;
    for (const c of this.contacts) {
      const foot = p?.bone?.[`foot.${c.userData.side}`], toe = p?.bone?.[`toe1-1.${c.userData.side}`];
      c.visible = Boolean(foot && toe);
      if (!c.visible) continue;
      const a = foot.getWorldPosition(new V3()), b = toe.getWorldPosition(new V3());
      c.position.set((a.x + b.x * 1.2) / 2.2, 0.001, (a.z + b.z * 1.2) / 2.2);
      c.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      const lift = Math.max(0, Math.min(a.y, b.y) - 0.09);
      c.scale.set(0.24 + lift, 1, 0.42 + lift);
      c.visible = lift < 0.25;
    }
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * this.quality);
    this.renderer.setSize(w, h, false);
    this.fit(w, h);
  }

  fit(w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight) {
    const { top, bottom, left, right } = this.margins;
    const fw = Math.max(w - left - right, 100), fh = Math.max(h - top - bottom, 100);
    this.camera.aspect = fw / fh;
    this.camera.setViewOffset(fw, fh, -left, -top, w, h);
  }

  // Tells the studio how much of each side the buttons cover, so the person stays centred in the rest.
  insets(margins) {
    Object.assign(this.margins, margins);
    this.fit();
  }

  setPerson(human) {
    if (this.person) this.scene.remove(this.person.group);
    this.person = human;
    this.scene.add(human.group);
    this.measure();
  }

  // Call after the body changes size.
  measure() {
    const h = this.person;
    this.height = h?.height || 1.7;
    this.aimLights();
  }

  // The middle of the head, and the size of the space the view must show.
  subject() {
    const face = this.view === 'face', H = this.height;
    let y = face ? H * 0.925 : H * 0.49, z = 0;
    const head = this.person?.bone?.head;
    if (face && head) {
      this.person.group.updateWorldMatrix(true, true);
      const p = head.getWorldPosition(new V3());
      y = lerp(p.y, this.person.group.position.y + (this.person.ground ?? 0) + H, 0.2); z = p.z + 0.03;
    }
    if (face || !this.room) return { target: new V3(0, y, z), tall: face ? 0.36 : H * 1.16, wide: face ? 0.3 : H * 0.62 };
    // the whole body in its pose or movement
    const b = this.room, a = Math.abs(b.angle ?? 0.2), top = Math.max(b.y1 + 0.13, H * 0.6);
    return { target: new V3((b.x0 + b.x1) / 2 * Math.cos(a), top * 0.49, 0), tall: top * 1.14, wide: Math.max(H * 0.62, (b.x1 - b.x0 + 0.3) * Math.cos(a) + (b.z1 - b.z0) * Math.sin(a)) };
  }

  frame(view = this.view, angle = null) {
    this.view = view;
    this.camera.fov = view === 'face' ? 23 : 26; // about as far off as people see themselves in a mirror; a longer lens makes a face wide
    this.camera.updateProjectionMatrix();
    const { target, tall, wide } = this.subject();
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dist = Math.max(tall / 2 / half, wide / 2 / half / this.camera.aspect);
    this.controls.minDistance = 0.3;
    this.controls.maxDistance = Math.max(dist * 1.6, 6);
    this.controls.target.copy(target);
    const a = angle ?? (view === 'face' ? 0.16 : this.room?.angle ?? 0.2);
    this.camera.position.set(target.x + Math.sin(a) * dist, target.y + dist * (view === 'face' ? 0.02 : 0.05), target.z + Math.cos(a) * dist);
    this.controls.update();
    this.aimLights();
  }

  // Looks at one spot on the body from the way it faces.
  lookAt(point, normal, size) {
    this.view = 'spot';
    this.camera.fov = 26; this.camera.updateProjectionMatrix();
    const flat = new V3(normal.x, Math.max(-0.35, Math.min(0.5, normal.y)), normal.z).normalize(), dist = Math.max(size * 5.5, 0.75) * Math.max(1, 0.8 / this.camera.aspect);
    this.controls.minDistance = 0.3; this.controls.target.copy(point);
    this.camera.position.copy(point).addScaledVector(flat, dist);
    this.controls.update(); this.aimLights();
  }

  // Tightens the shadow around what is on view, so shadows on the face stay sharp.
  aimLights() {
    const face = this.view === 'face', H = this.height, spec = this.spec;
    const at = new V3(0, face ? H * 0.9 : H * 0.5, 0);
    for (const [light, s] of [[this.key, spec.key], [this.rim, spec.rim]]) {
      light.target.position.copy(at);
      light.position.set(...s.at).normalize().multiplyScalar(4).add(at);
      light.target.updateMatrixWorld();
    }
    const r = face ? 0.42 : Math.max(H * 0.62, this.room ? Math.max(this.room.y1 - H * 0.5, this.room.x1, -this.room.x0) + 0.15 : 0), c = this.key.shadow.camera;
    Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 1.5, far: 6.5 });
    c.updateProjectionMatrix();
    this.key.shadow.normalBias = face ? 0.005 : 0.009;
    this.key.shadow.radius = face ? 13 : 8;
  }

  light(name) {
    const spec = (this.spec = LIGHTS[name] ?? LIGHTS.studio);
    this.mood = name;
    if (!this.rooms.has(name)) {
      const pm = new THREE.PMREMGenerator(this.renderer), s = room(spec);
      const env = pm.fromScene(s, 0.02, 0.05, 30, { position: new V3(0, 1.4, 0) }).texture;
      pm.dispose();
      this.rooms.set(name, { env, back: backdrop(spec.back) });
    }
    const { env, back } = this.rooms.get(name);
    this.scene.environment = env;
    RELIGHT.value = spec.relight ?? 0;
    this.scene.environmentIntensity = spec.room;
    this.scene.background = back;
    this.renderer.toneMappingExposure = spec.exposure;
    this.key.color.set(spec.key.color); this.key.intensity = spec.key.power;
    this.rim.color.set(spec.rim.color); this.rim.intensity = spec.rim.power;
    this.floor.material.opacity = spec.floor;
    this.aimLights();
  }

  // A finer picture than the live view: many renders from across a lens and a large lamp, averaged.
  // Gives soft focus behind and in front of the eyes, soft shadows and smooth edges. Resolves to a canvas.
  async photograph({ shots = 24, scale = 2, lens = this.view === 'face' ? 0.006 : 0.008 } = {}) {
    const { renderer, scene, camera, controls, key } = this, loop = (t) => this.draw(t);
    renderer.setAnimationLoop(null);
    const ratio = renderer.getPixelRatio(), home = camera.position.clone(), lamp = key.position.clone(), radius = key.shadow.radius;
    const out = document.createElement('canvas'), g = out.getContext('2d', { willReadFrequently: true });
    try {
      renderer.setPixelRatio(Math.min(scale, 4096 / Math.max(this.canvas.clientWidth, this.canvas.clientHeight, 1)));
      const w = out.width = this.canvas.width, h = out.height = this.canvas.height, sum = new Float32Array(w * h * 3);
      camera.updateMatrixWorld();
      const right = new V3().setFromMatrixColumn(camera.matrixWorld, 0), up = new V3().setFromMatrixColumn(camera.matrixWorld, 1);
      const toLamp = lamp.clone().sub(key.target.position), side = new V3(0, 1, 0).cross(toLamp).normalize(), rise = toLamp.clone().cross(side).normalize();
      const depth = home.distanceTo(controls.target) - (this.view === 'face' ? 0.07 : 0); // the eyes, not the middle of the head
      key.shadow.radius = radius * 0.5;
      for (let i = 0; i < shots; i++) {
        const a = i * 2.39996, r = Math.sqrt((i + 0.5) / shots), b = i * 2.39996 * 1.7 + 1, q = Math.sqrt(((i * 7) % shots + 0.5) / shots);
        const dx = Math.cos(a) * r * lens, dy = Math.sin(a) * r * lens;
        camera.position.copy(home).addScaledVector(right, dx).addScaledVector(up, dy);
        camera.updateProjectionMatrix();
        // shear the view so that everything at the depth of the eyes stays still
        const e = camera.projectionMatrix.elements; e[8] -= e[0] * dx / depth; e[9] -= e[5] * dy / depth;
        const jx = ((i * 0.7548777) % 1 - 0.5) / w * 2, jy = ((i * 0.5698403) % 1 - 0.5) / h * 2; e[8] += jx; e[9] += jy;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        key.position.copy(lamp).addScaledVector(side, Math.cos(b) * q * 0.42).addScaledVector(rise, Math.sin(b) * q * 0.42);
        renderer.render(scene, camera);
        g.drawImage(this.canvas, 0, 0);
        const d = g.getImageData(0, 0, w, h).data;
        for (let k = 0, j = 0; k < d.length; k += 4, j += 3) { sum[j] += d[k]; sum[j + 1] += d[k + 1]; sum[j + 2] += d[k + 2]; }
        if (i % 4 === 3) await new Promise((ok) => setTimeout(ok));
      }
      const data = g.createImageData(w, h), d = data.data;
      for (let k = 0, j = 0; k < d.length; k += 4, j += 3) { d[k] = sum[j] / shots + 0.5; d[k + 1] = sum[j + 1] / shots + 0.5; d[k + 2] = sum[j + 2] / shots + 0.5; d[k + 3] = 255; }
      g.putImageData(data, 0, 0);
    } finally {
      camera.position.copy(home); key.position.copy(lamp); key.shadow.radius = radius;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(ratio);
      renderer.setAnimationLoop(loop);
    }
    return out;
  }

  spin(on) { this.controls.autoRotate = Boolean(on); }
}

// ---------------------------------------------------------------- wardrobe

const piece = (name, style, more) => ({ name, style, ...more });

// Everything a person can choose. `style` only sorts the lists: any piece fits any body.
// `parts` names the garments of an outfit that can have their own colour, as { top, bottom }.
// A person always wears an outfit, a dress, or a top with a bottom. `long` marks legwear that reaches the ankles.
export const WARDROBE = {
  outfit: {
    male_casualsuit01: piece('Navy shirt and jeans', 'masculine', { parts: ['Shirt', 'Jeans'], long: true }),
    male_casualsuit02: piece('Long sleeve tee and jeans', 'masculine', { parts: ['Tee', 'Jeans'], long: true }),
    male_casualsuit03: piece('Striped shirt and jeans', 'masculine', { parts: ['Shirt', 'Jeans'], long: true }),
    male_casualsuit04: piece('Fitted tee and jeans', 'masculine', { parts: ['Tee', 'Jeans'], long: true }),
    male_casualsuit05: piece('Field jacket and jeans', 'masculine', { parts: ['Jacket', 'Jeans'], long: true }),
    male_casualsuit06: piece('White tee and jeans', 'masculine', { parts: ['Tee', 'Jeans'], long: true }),
    male_elegantsuit01: piece('Black suit and tie', 'masculine', { parts: ['Jacket', 'Trousers'], long: true }),
    male_worksuit01: piece('Dungarees', 'any', { parts: ['Tee', 'Dungarees'], long: true }),
    female_casualsuit01: piece('Tee and slim jeans', 'feminine', { parts: ['Tee', 'Jeans'], long: true }),
    female_casualsuit02: piece('Tee and denim shorts', 'feminine', { parts: ['Tee', 'Shorts'] }),
    female_elegantsuit01: piece('Blouse and pencil skirt', 'feminine', { parts: ['Blouse', 'Skirt'] }),
    female_sportsuit01: piece('Gym top and leggings', 'feminine', { parts: ['Top', 'Leggings'], long: true }),
  },
  top: {
    short_tail_camo_tee: piece('Camo tee', 'any'),
    Tank_Top_01: piece('Tank top', 'feminine'),
    VNeckTop: piece('Strappy top', 'feminine'),
    Sleeveless: piece('Sleeveless tie shirt', 'feminine'),
    Coat: piece('Long winter coat', 'feminine'),
  },
  bottom: {
    Tightjeans: piece('Skinny jeans', 'any', { long: true }),
    JeansSkirt: piece('Denim skirt', 'feminine'),
  },
  dress: {
    F_Dress_01: piece('Evening dress', 'feminine'),
    F_Dress_02: piece('Green day dress', 'feminine'),
    F_Dress_03: piece('Vintage tea dress', 'feminine'),
    F_Dress_04: piece('Halter top and skirt', 'feminine'),
    F_Beach_Dress_01: piece('Blue summer dress', 'feminine'),
  },
  shoes: {
    shoes01: piece('Brown leather shoes', 'any'),
    shoes04: piece('Black leather shoes', 'any'),
    shoes03: piece('Black work shoes', 'any'),
    shoes05: piece('Grey trainers', 'any'),
    shoes06: piece('Blue trainers', 'any'),
    shoes02: piece('Worn trainers', 'any'),
    WinterBoots: piece('Winter boots', 'any'),
  },
  hat: {
    fedora: piece('Fedora', 'any'),
    fedora_cocked: piece('Tilted fedora', 'any'),
    Fishing_Hat_01: piece('Green brimmed hat', 'any'),
  },
  glasses: { glasses: piece('Round sunglasses', 'any') },
  hair: {
    short04: piece('Slicked back', 'any'),
    short01: piece('Short textured', 'any'),
    short02: piece('Short crop', 'any'),
    short03: piece('Side sweep', 'any'),
    afro01: piece('Short afro', 'any'),
    bob01: piece('Bob with long fringe', 'feminine'),
    bob02: piece('Angled bob', 'feminine'),
    ponytail01: piece('Ponytail', 'feminine'),
    Braid01: piece('Side braid', 'feminine'),
    long01: piece('Long straight', 'feminine'),
  },
};
