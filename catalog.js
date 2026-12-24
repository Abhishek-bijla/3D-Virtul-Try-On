import * as THREE from 'three';
import { texture, clothMaterial } from './look.js';

// The clothes catalog: every design is a cut (a garment mesh), a fabric, a print and a set of colours.

// ---------------------------------------------------------------- fabrics
// tile: size of the weave picture in metres. bump: strength of the weave. crease: strength of worn-in creases.
export const FABRICS = {
  cotton: { fleck: 0.12, weave: 'cotton', tile: 0.036, bump: 0.55, rough: 0.86, crease: 0.34, sheen: 0.12 },
  jersey: { fleck: 0.3, weave: 'jersey', tile: 0.036, bump: 0.75, rough: 0.9, crease: 0.42, sheen: 0.15 },
  linen: { fleck: 0.5, weave: 'linen', tile: 0.034, bump: 0.95, rough: 0.9, crease: 0.55, sheen: 0.1 },
  denim: { fleck: 1.1, weave: 'denim', tile: 0.036, bump: 1, rough: 0.84, crease: 0.35, sheen: 0.08 },
  wool: { fleck: 0.45, weave: 'wool', tile: 0.045, bump: 0.8, rough: 0.92, crease: 0.12, sheen: 0.35 },
  knit: { fleck: 0.3, weave: 'knit', tile: 0.11, bump: 1.25, rough: 0.94, crease: 0.1, sheen: 0.4 },
  fleece: { fleck: 0.2, weave: 'velvet', tile: 0.05, bump: 0.7, rough: 0.96, crease: 0.24, sheen: 0.4 },
  silk: { weave: 'silk', tile: 0.04, bump: 0.6, rough: 0.5, crease: 0.12, sheen: 0.3, shine: 0.55 },
  satin: { weave: 'satin', tile: 0.03, bump: 0.3, rough: 0.4, crease: 0.12, sheen: 0.2, shine: 0.8 },
  velvet: { weave: 'velvet', tile: 0.06, bump: 0.5, rough: 0.9, crease: 0.16, sheen: 1.1, dark: 0.4 },
  crepe: { weave: 'silk', tile: 0.025, bump: 0.9, rough: 0.74, crease: 0.22, sheen: 0.22 },
  leather: { weave: 'leather', tile: 0.09, bump: 0.9, rough: 0.42, crease: 0.5, sheen: 0, shine: 0.8 },
  rib: { weave: 'rib', tile: 0.07, bump: 0.9, rough: 0.9, crease: 0, sheen: 0.25 },
};
const PLASTIC = { weave: 'cotton', tile: 1, bump: 0, rough: 0.3, crease: 0, sheen: 0, shine: 0.7 };
const METAL = { ...PLASTIC, rough: 0.28, metal: 1 };

const repeat = (path, srgb = false) => { const t = texture(path, srgb); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const weaveOf = (name) => repeat(`fabric_${name}.webp`);
const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
const GOLD = 0xd9a441;
const chunk = THREE.ShaderChunk, swap = (text, name, to) => text.replace(`#include <${name}>`, to);

const HEAD = /* glsl */`
  varying vec2 vC; varying vec2 vS; varying vec3 vSew; // distance to the side seam in decimetres, negative towards the back, how worn the cloth is, and distance to the armhole
  uniform vec3 inks[ 4 ]; uniform sampler2D printMap; uniform sampler2D weaveMap; uniform sampler2D creaseMap;
  uniform vec4 printing; // repeats per metre, along the edge instead, has a print, lightness of dark cloth
  uniform vec4 cloth; // weave repeats, weave strength, crease strength, flecks in the yarn
  uniform vec4 stitch; // colour, and whether there is a seam to show
  uniform float fuzz; uniform vec2 sewn; // how strongly worn cloth fades, and rows of stitches along the seams
  mat3 clothFrame( vec3 eye, vec3 n, vec2 uv ) {
    vec3 q0 = dFdx( eye ), q1 = dFdy( eye ); vec2 a = dFdx( uv ), b = dFdy( uv ); vec3 p1 = cross( q1, n ), p0 = cross( n, q0 );
    vec3 t = p1 * a.x + p0 * b.x, s = p1 * a.y + p0 * b.y; float k = inversesqrt( max( max( dot( t, t ), dot( s, s ) ), 1e-20 ) ); return mat3( t * k, s * k, n );
  }
  vec2 slope( sampler2D m, vec2 at ) { vec2 v = texture2D( m, at ).xy; return v.x + v.y < 0.02 ? vec2( 0.0 ) : v * 2.0 - 1.0; } // flat while the picture is still on its way
  float thread = 0.0; float seam = 0.0; float fold = 0.0;`;

// Makes the material for one part of a garment: { fabric, print, size, colors, gold, edge }.
export function fabricMaterial(spec, { depth = 0.004, name = 'Cloth' } = {}) {
  const f = typeof spec.fabric === 'object' ? spec.fabric : FABRICS[spec.fabric ?? 'cotton'];
  const inks = [0, 1, 2].map((i) => new THREE.Color(spec.colors[i] ?? spec.colors[0])); inks.push(new THREE.Color(spec.gold ?? GOLD));
  const line = spec.stitch === undefined ? inks[0].clone().multiplyScalar(0.72) : new THREE.Color(spec.stitch);
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: f.rough, metalness: f.metal ?? 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, vertexColors: true, specularIntensity: f.shine ?? 0.35 });
  m.name = name; m.envMapIntensity = 1;
  const u = {
    inks: { value: inks }, printMap: { value: spec.print ? repeat(`fabric_p_${spec.edge ? 'b_' : ''}${spec.print}.webp`) : blank }, weaveMap: { value: weaveOf(f.weave) }, creaseMap: { value: weaveOf('crumple') },
    printing: { value: new THREE.Vector4(1 / (spec.size ?? 0.2), spec.edge ? 1 : 0, spec.print ? 1 : 0, f.dark ?? 1) }, cloth: { value: new THREE.Vector4(1 / f.tile, f.bump, f.crease, f.fleck ?? 0) },
    stitch: { value: new THREE.Vector4(line.r, line.g, line.b, spec.stitch === null ? 0 : 1) }, fuzz: { value: f.sheen }, sewn: { value: new THREE.Vector2(spec.fabric === 'denim' ? 1 : spec.fabric === 'cotton' || spec.fabric === 'jersey' ? 0.16 : 0, spec.stitch === null ? 0 : spec.fabric === 'denim' || spec.fabric === 'leather' ? 2 : 1) },
  };
  m.userData = { cloth: true };
  Object.defineProperty(m, 'design', { value: { spec, fabric: f, uniforms: u }, enumerable: false });
  m.customProgramCacheKey = () => `catalog${depth}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(swap(s.vertexShader, 'common', `${chunk.common}\nattribute vec2 uvStrip; attribute vec3 sew; varying vec2 vC; varying vec2 vS; varying vec3 vSew;`), 'project_vertex', `${chunk.project_vertex}
      vC = uv; vS = uvStrip; vSew = sew;
      { vec4 near4 = projectionMatrix * vec4( mvPosition.xy, mvPosition.z + ${depth.toFixed(4)} + ( 1.0 - color.a ) * 0.035, 1.0 ); gl_Position.z = near4.z / near4.w * gl_Position.w; }`);
    let t = swap(s.fragmentShader, 'common', `${chunk.common}\n${HEAD}`);
    t = swap(t, 'map_fragment', `{
        vec3 base = inks[ 0 ];
        if ( printing.z > 0.5 ) {
          vec2 at = printing.y > 0.5 ? vS : vC * printing.x;
          vec4 p = texture2D( printMap, at ); vec3 w = p.rgb / max( 1.0, p.r + p.g + p.b );
          base = base * ( 1.0 - w.r - w.g - w.b ) + inks[ 1 ] * w.r + inks[ 2 ] * w.g + inks[ 3 ] * w.b; thread = w.b;
        }
        if ( cloth.w > 0.0 ) { vec2 k = texture2D( weaveMap, vC * cloth.x ).xy + texture2D( weaveMap, vC.yx * cloth.x * 0.31 ).xy * 0.6; base *= 1.0 + ( k.x + k.y - 1.6 ) * cloth.w; base = mix( base, vec3( dot( base, vec3( 0.33 ) ) ) * 1.6, clamp( ( k.x - 0.86 ) * cloth.w, 0.0, 0.5 ) ); }
        float along = vS.y - 10.0;
        if ( stitch.w > 0.5 && fwidth( vS.y ) < 0.25 ) { float aa = fwidth( along ); seam = ( 1.0 - smoothstep( 0.006, 0.006 + aa, abs( along - 0.045 ) ) ) * smoothstep( 0.18, 0.3, fract( vS.x * 14.0 ) ) * step( 0.0, along ) * step( along, 0.09 ); }
        if ( sewn.y > 0.5 && min( abs( vSew.x ), abs( vSew.z ) ) < 0.35 ) { // where two panels meet: a fine groove, and stitches beside it on denim and leather
          float d = abs( vSew.x ) < abs( vSew.z ) ? vSew.x : vSew.z, aa = max( fwidth( d ), 0.004 ), near = 1.0 - smoothstep( 0.04, 0.12, aa ); fold = exp( - pow( d / ( 0.012 + aa * 0.7 ), 2.0 ) ) * near;
          base *= 1.0 - ( sewn.y > 1.5 ? 0.42 : 0.33 ) * fold;
          if ( sewn.y > 1.5 ) { float rows = max( 1.0 - smoothstep( 0.005, 0.005 + aa, abs( d + 0.03 ) ), 1.0 - smoothstep( 0.005, 0.005 + aa, abs( d + 0.09 ) ) ); seam = max( seam, rows * near * smoothstep( 0.18, 0.3, fract( vC.y * 260.0 ) ) ); }
        }
        if ( sewn.x > 0.0 ) { // thighs, knees, seat and the ridges beside the seams lose their dye first
          float patchy = texture2D( creaseMap, vC * vec2( 2.6, 0.7 ) ).x + texture2D( creaseMap, vC * vec2( 0.9, 3.4 ) + 0.21 ).y - 1.0, l = dot( base, vec3( 0.3, 0.5, 0.2 ) );
          float worn = clamp( vSew.y * ( 0.75 + patchy * 0.9 ) + ( sewn.y > 1.5 ? 0.30 * smoothstep( 0.02, 0.05, abs( vSew.x ) ) * smoothstep( 0.20, 0.09, abs( vSew.x ) ) * smoothstep( 0.35, 0.65, texture2D( weaveMap, vC * 9.0 ).x + patchy * 0.4 ) : 0.0 ), 0.0, 1.0 ) * sewn.x;
          base = mix( base, mix( base, vec3( l ), 0.35 ) * 1.9 + vec3( 0.045, 0.055, 0.07 ), worn * 0.62 );
        }
        base = mix( base, stitch.rgb, seam * 0.75 );
        diffuseColor.rgb = base * printing.w;
      }`);
    t = swap(t, 'color_fragment', `diffuseColor.rgb *= vColor.rgb;`);
    t = swap(t, 'roughnessmap_fragment', `${chunk.roughnessmap_fragment}\n roughnessFactor = mix( roughnessFactor, 0.34, thread );`);
    t = swap(t, 'metalnessmap_fragment', `${chunk.metalnessmap_fragment}\n metalnessFactor = mix( metalnessFactor, 0.72, thread );`);
    t = swap(t, 'normal_fragment_maps', `${chunk.normal_fragment_maps}
      { mat3 fr = clothFrame( - vViewPosition, normal, vC );
        vec2 w = slope( weaveMap, vC * cloth.x ) * cloth.y;
        vec2 c = slope( creaseMap, vC * 1.9 ) * 0.6 + slope( creaseMap, vC.yx * 0.83 + 0.37 ) * 0.5;
        w += c * cloth.z * 0.5; w.y += seam * 0.3; w *= 1.0 + 0.6 * smoothstep( 0.25, 0.05, abs( vSew.x ) ) * step( 0.5, sewn.y ); w += slope( weaveMap, vC * cloth.x * 0.37 ).yx * thread * 0.6;
        normal = normalize( fr * vec3( w * faceDirection, 1.0 ) ); }`);
    t = swap(t, 'aomap_fragment', `${chunk.aomap_fragment}
      { float rim = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 2.5 ) * fuzz; vec3 c = diffuseColor.rgb * 1.2 + 0.015;
        reflectedLight.indirectDiffuse += rim * c * irradiance * RECIPROCAL_PI; reflectedLight.indirectSpecular *= mix( 0.55, 1.0, max( thread, step( 0.5, specularIntensity ) ) ) * vColor.r; }`);
    s.fragmentShader = t;
  };
  return m;
}

// Changes a colour without rebuilding anything. index 0 is the cloth, 1 and 2 the print.
export function recolor(material, colors) {
  for (const m of [material].flat()) if (m.design) colors.forEach((c, i) => { if (c != null) m.design.uniforms.inks.value[i].set(c); });
}

// An ordinary material with the print painted into a picture, for .glb files.
export function bakedMaterial(m) {
  const { spec, fabric, uniforms } = m.design, out = new THREE.MeshStandardMaterial({ name: m.name, roughness: fabric.rough, metalness: fabric.metal ?? 0, side: THREE.DoubleSide, vertexColors: true });
  const n = weaveOf(fabric.weave).clone(); n.repeat.setScalar(1 / fabric.tile); n.needsUpdate = true; out.normalMap = n; out.normalScale.setScalar(fabric.bump);
  const inks = uniforms.inks.value, dark = uniforms.printing.value.w, image = spec.print && uniforms.printMap.value.image;
  if (!image) { out.color.copy(inks[0]).multiplyScalar(dark); return out; }
  const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data, back = new Uint8ClampedArray(4096); for (let i = 0; i < 4096; i++) { const l = i / 4095; back[i] = 255 * (l < 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055); }
  for (let i = 0; i < p.length; i += 4) {
    const k = Math.max(255, p[i] + p[i + 1] + p[i + 2]), a = p[i] / k, b = p[i + 1] / k, z = p[i + 2] / k, o = 1 - a - b - z;
    for (const [j, ch] of [[0, 'r'], [1, 'g'], [2, 'b']]) p[i + j] = back[Math.min(4095, ((inks[0][ch] * o + inks[1][ch] * a + inks[2][ch] * b + inks[3][ch] * z) * dark * 4095) | 0)];
  }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (spec.edge) t.channel = 1; else t.repeat.setScalar(1 / (spec.size ?? 0.2));
  out.map = t; return out;
}

// ---------------------------------------------------------------- designs
const C = { white: '#f1eee8', cream: '#e6dcc6', sand: '#c9b48f', camel: '#a9804f', brown: '#5a3d2b', rust: '#9c4a26', terracotta: '#b5593c', red: '#a3202c', maroon: '#5c1420', wine: '#6d1f35', pink: '#d98aa0', rani: '#b81e63', blush: '#e3bfb8', orange: '#d9702a', saffron: '#e08e1b', mustard: '#c5922a', yellow: '#e3bf4b', olive: '#5d6036', green: '#2f6b46', emerald: '#0c5b45', bottle: '#143a2c', mint: '#a9cdb8', teal: '#17616a', sky: '#9dbcd4', blue: '#2f5f9e', royal: '#223f93', navy: '#1b2540', indigo: '#28345f', purple: '#53306b', lilac: '#b3a2cc', grey: '#8a8d90', ash: '#c3c3c0', charcoal: '#34363a', black: '#141416', peacock: '#0d5570' };
const col = (s) => s.split(' ').map((n) => C[n] ?? n);
// A part: fabric, print@size, colours.
const F = (fabric, print, colors, more = {}) => { const [p, size] = (print ?? '').split('@'); return { fabric, print: p || null, size: +size || 0.25, colors: col(colors), ...more }; };
const plain = (fabric, color, more) => F(fabric, '', color, more);
const Z = (print, colors, more = {}) => ({ fabric: 'silk', print, edge: true, colors: col(colors), ...more }); // a woven border
const DENIM = { stitch: '#b5762f' };

const list = [];
const add = (category, style, id, name, wear, more = {}) => list.push({ category, style, id, name, wear, ...more });
const one = (slot, cut, main, parts = {}) => ({ [slot]: { item: `c_${cut}`, main, ...parts } });

// --- T-shirts and tops
const T = 'T-shirts and tops', S = 'Shirts and blouses', K = 'Knitwear and hoodies', J = 'Jackets and suits', P = 'Trousers and jeans', G = 'Skirts', D = 'Dresses', IM = 'Indian wear for men', IW = 'Indian wear for women', R = 'Sarees and lehengas';
add(T, 'any', 'tee_white', 'White cotton tee', one('top', 'tee', plain('jersey', 'white')));
add(T, 'any', 'tee_black', 'Black V-neck tee', one('top', 'tee_v', plain('jersey', 'black')));
add(T, 'any', 'tee_breton', 'Breton stripe tee', one('top', 'tee_long', F('jersey', 'breton@.3', 'white navy'), { trim: plain('rib', 'white') }));
add(T, 'any', 'tee_ringer', 'Ringer tee', one('top', 'tee', plain('jersey', 'cream'), { trim: plain('rib', 'red') }));
add(T, 'any', 'tee_camo', 'Camouflage tee', one('top', 'tee', F('jersey', 'camo@.42', 'olive #2f3320 #a39a6b'), { trim: plain('rib', '#2f3320') }));
add(T, 'any', 'tee_stripe', 'Wide stripe tee', one('top', 'tee', F('jersey', 'breton@.62', 'mustard bottle'), { trim: plain('rib', 'bottle') }));
add(T, 'any', 'tee_tropic', 'Palm leaf tee', one('top', 'tee', F('jersey', 'leaves@.3', 'black mint teal')));
add(T, 'any', 'tee_long_grey', 'Long-sleeve tee', one('top', 'tee_long', plain('jersey', 'charcoal')));
add(T, 'masculine', 'polo_navy', 'Navy piqué polo', one('top', 'polo', plain('cotton', 'navy'), { trim: plain('rib', 'white'), button: 'white' }));
add(T, 'masculine', 'polo_stripe', 'Striped polo', one('top', 'polo', F('jersey', 'breton@.5', 'green white'), { trim: plain('rib', 'green'), button: 'white' }));
add(T, 'masculine', 'polo_burgundy', 'Burgundy polo', one('top', 'polo', plain('cotton', 'wine'), { button: 'black' }));
add(T, 'feminine', 'tunic_floral', 'Floral tunic', one('top', 'tunic', F('cotton', 'floral_small@.24', 'cream terracotta olive'), { trim: plain('cotton', 'terracotta') }));
add(T, 'feminine', 'tunic_ikat', 'Ikat tunic', one('top', 'tunic', F('linen', 'ikat@.46', 'indigo white rust'), { trim: plain('linen', 'indigo') }));
add(T, 'feminine', 'tee_v_rose', 'Rose V-neck top', one('top', 'tee_v', F('jersey', 'pin_dot@.3', 'rani white white')));
add(T, 'any', 'tee_sage', 'Sage tee', one('top', 'tee', plain('jersey', '#8f9c83')));
add(T, 'any', 'tee_washed', 'Washed black tee', one('top', 'tee', plain('jersey', '#3b3c40')));
add(T, 'any', 'tee_tiedye', 'Tie-dye tee', one('top', 'tee', F('jersey', 'tiedye@.62', 'white sky lilac')));
add(T, 'any', 'tee_bands', 'Colour block tee', one('top', 'tee', F('jersey', 'bands@.95', 'navy cream rust'), { trim: plain('rib', 'navy') }));
add(T, 'any', 'tee_brush', 'Brush stroke tee', one('top', 'tee', F('jersey', 'brush@.5', 'white black rust'), { trim: plain('rib', 'white') }));
add(T, 'any', 'tee_geo', 'Retro shapes tee', one('top', 'tee', F('jersey', 'geo@.42', 'black mint mustard')));
add(T, 'any', 'tee_long_waffle', 'Oatmeal long-sleeve tee', one('top', 'tee_long', plain('rib', '#cfc2aa'), { trim: plain('rib', '#cfc2aa') }));
add(T, 'masculine', 'polo_knit_cream', 'Cream knitted polo', one('top', 'polo', plain('knit', '#ddd2bb'), { trim: plain('rib', 'brown'), button: 'brown' }));
add(T, 'masculine', 'polo_black', 'Black polo, tipped', one('top', 'polo', plain('cotton', 'black'), { trim: plain('rib', 'camel'), button: 'black' }));
// --- shirts
add(S, 'masculine', 'shirt_white', 'White dress shirt', one('top', 'shirt', plain('cotton', 'white')));
add(S, 'masculine', 'shirt_oxford', 'Blue Oxford shirt', one('top', 'shirt', F('cotton', 'micro_check@.05', 'sky white')));
add(S, 'masculine', 'shirt_pin', 'Pinstripe shirt', one('top', 'shirt', F('cotton', 'stripe_fine@.16', 'white blue')));
add(S, 'any', 'shirt_gingham', 'Gingham shirt', one('top', 'shirt', F('cotton', 'gingham@.1', 'white red')));
add(S, 'any', 'shirt_tartan', 'Tartan flannel shirt', one('top', 'shirt', F('wool', 'tartan@.34', 'red navy yellow'), { button: 'black' }));
add(S, 'masculine', 'shirt_buffalo', 'Buffalo check shirt', one('top', 'shirt', F('wool', 'buffalo@.4', 'red black'), { button: 'black' }));
add(S, 'masculine', 'shirt_denim', 'Denim shirt', one('top', 'shirt', plain('denim', '#4b6c93', DENIM)));
add(S, 'masculine', 'shirt_black', 'Black satin shirt', one('top', 'shirt', plain('satin', 'black'), { button: 'black' }));
add(S, 'masculine', 'shirt_linen', 'Linen short-sleeve shirt', one('top', 'shirt_short', plain('linen', 'sand')));
add(S, 'masculine', 'shirt_hawaii', 'Tropical shirt', one('top', 'shirt_short', F('cotton', 'floral_big@.5', 'teal coral mint', { colors: ['#17616a', '#e8d3b0', '#d9705a'] })));
add(S, 'masculine', 'shirt_madras', 'Madras check shirt', one('top', 'shirt_short', F('cotton', 'madras@.34', 'sky orange navy')));
add(S, 'masculine', 'shirt_block', 'Block print shirt', one('top', 'shirt_short', F('cotton', 'block_buti@.26', 'cream indigo rust')));
add(S, 'masculine', 'shirt_resort_marble', 'Marble resort shirt', one('top', 'shirt_short', F('crepe', 'marble@.5', 'cream brown camel'), { button: 'brown' }));
add(S, 'masculine', 'shirt_resort_brush', 'Abstract resort shirt', one('top', 'shirt_short', F('crepe', 'brush@.46', 'sand bottle rust'), { button: 'bottle' }));
add(S, 'masculine', 'shirt_retro', 'Retro shapes shirt', one('top', 'shirt_short', F('cotton', 'geo@.4', 'cream teal rust')));
add(S, 'masculine', 'shirt_mandarin_sage', 'Sage linen shirt', one('top', 'shirt', plain('linen', '#93a088')));
add(S, 'masculine', 'shirt_flannel_grey', 'Grey check overshirt', one('top', 'shirt', F('wool', 'buffalo@.32', 'ash charcoal'), { button: 'black' }));
add(S, 'masculine', 'shirt_cord', 'Rust corduroy shirt', one('top', 'shirt', plain('rib', 'rust'), { button: 'brown' }));
add(S, 'feminine', 'blouse_marble', 'Marble satin blouse', one('top', 'blouse', F('satin', 'marble@.5', 'blush wine rani')));
add(S, 'feminine', 'blouse_sky', 'Sky satin blouse', one('top', 'blouse', plain('satin', 'sky')));
add(S, 'feminine', 'blouse_silk', 'Silk blouse', one('top', 'blouse', plain('silk', 'cream')));
add(S, 'feminine', 'blouse_polka', 'Polka dot blouse', one('top', 'blouse', F('crepe', 'polka@.22', 'navy white')));
add(S, 'feminine', 'blouse_stripe', 'Striped blouse', one('top', 'blouse', F('cotton', 'stripe@.22', 'white sky')));
add(S, 'feminine', 'blouse_floral', 'Garden blouse', one('top', 'blouse', F('crepe', 'floral_small@.3', 'black pink green')));
// --- knit
add(K, 'any', 'sweater_cream', 'Cream wool sweater', one('top', 'sweater', plain('knit', 'cream'), { trim: plain('rib', 'cream') }));
add(K, 'any', 'sweater_stripe', 'Striped sweater', one('top', 'sweater', F('knit', 'breton@.9', 'navy cream'), { trim: plain('rib', 'navy') }));
add(K, 'any', 'sweater_mustard', 'Mustard sweater', one('top', 'sweater', plain('knit', 'mustard'), { trim: plain('rib', 'brown') }));
add(K, 'any', 'sweater_argyle', 'Chevron sweater', one('top', 'sweater', F('knit', 'chevron@.8', 'bottle cream'), { trim: plain('rib', 'bottle') }));
add(K, 'any', 'turtle_black', 'Black turtleneck', one('top', 'turtleneck', plain('jersey', 'black'), { trim: plain('rib', 'black') }));
add(K, 'any', 'turtle_camel', 'Camel turtleneck', one('top', 'turtleneck', plain('knit', 'camel'), { trim: plain('rib', 'camel') }));
add(K, 'any', 'hoodie_grey', 'Grey hoodie', one('top', 'hoodie', plain('fleece', 'grey'), { trim: plain('rib', 'grey') }));
add(K, 'any', 'hoodie_black', 'Black hoodie', one('top', 'hoodie', plain('fleece', 'black'), { trim: plain('rib', 'black') }));
add(K, 'any', 'hoodie_camo', 'Camouflage hoodie', one('top', 'hoodie', F('fleece', 'camo@.6', 'grey charcoal ash'), { trim: plain('rib', 'charcoal') }));
add(K, 'any', 'hoodie_wine', 'Wine and grey hoodie', one('top', 'hoodie', plain('fleece', 'wine'), { trim: plain('rib', 'ash') }));
add(K, 'any', 'hoodie_sand', 'Sand hoodie', one('top', 'hoodie', plain('fleece', '#c8b698'), { trim: plain('rib', '#c8b698') }));
add(K, 'any', 'hoodie_bands', 'Colour block hoodie', one('top', 'hoodie', F('fleece', 'bands@1.15', 'black royal white'), { trim: plain('rib', 'black') }));
add(K, 'any', 'hoodie_tiedye', 'Tie-dye hoodie', one('top', 'hoodie', F('fleece', 'tiedye@.75', 'charcoal grey teal'), { trim: plain('rib', 'charcoal') }));
add(K, 'any', 'sweater_blocks', 'Colour block sweater', one('top', 'sweater', F('knit', 'bands@1.1', 'cream camel brown'), { trim: plain('rib', 'cream') }));
add(K, 'any', 'sweater_forest', 'Forest green sweater', one('top', 'sweater', plain('knit', '#2c4a3a'), { trim: plain('rib', '#2c4a3a') }));
add(K, 'any', 'turtle_grey', 'Grey turtleneck', one('top', 'turtleneck', plain('knit', '#9b9c9d'), { trim: plain('rib', '#9b9c9d') }));
// --- jackets
add(J, 'masculine', 'blazer_navy', 'Navy blazer', { ...one('top', 'blazer', plain('wool', 'navy'), { trim: F('silk', 'stripe@.09', 'wine navy'), button: { metal: GOLD } }), ...one('bottom', 'chinos', plain('cotton', 'sand')) });
add(J, 'masculine', 'suit_charcoal', 'Charcoal pinstripe suit', { ...one('top', 'blazer', F('wool', 'pinstripe@.22', 'charcoal ash'), { trim: plain('satin', 'maroon'), button: 'black' }), ...one('bottom', 'chinos', F('wool', 'pinstripe@.22', 'charcoal ash')) });
add(J, 'masculine', 'suit_houndstooth', 'Houndstooth jacket', { ...one('top', 'blazer', F('wool', 'houndstooth@.2', 'brown sand'), { trim: plain('wool', 'bottle'), button: 'brown' }), ...one('bottom', 'chinos', plain('wool', 'brown')) });
add(J, 'masculine', 'suit_windowpane', 'Blue windowpane suit', { ...one('top', 'blazer', F('wool', 'windowpane@.42', 'royal sky'), { trim: F('silk', 'pin_dot@.12', 'navy white white'), button: 'navy' }), ...one('bottom', 'chinos', F('wool', 'windowpane@.42', 'royal sky')) });
add(J, 'masculine', 'suit_velvet', 'Velvet evening jacket', { ...one('top', 'blazer', plain('velvet', 'emerald'), { trim: plain('satin', 'black'), button: 'black' }), ...one('bottom', 'chinos', plain('wool', 'black')) });
add(J, 'feminine', 'blazer_f_black', 'Black trouser suit', { ...one('top', 'blazer_f', plain('wool', 'black'), { button: 'black' }), ...one('bottom', 'chinos', plain('wool', 'black')) });
add(J, 'feminine', 'blazer_f_check', 'Checked blazer', { ...one('top', 'blazer_f', F('wool', 'tartan@.26', 'camel brown cream'), { button: 'brown' }), ...one('bottom', 'jeans_skinny', plain('denim', '#2a3c5e', DENIM)) });
add(J, 'feminine', 'blazer_f_rose', 'Rose blazer and skirt', { ...one('top', 'blazer_f', plain('crepe', 'blush'), { button: 'white' }), ...one('bottom', 'skirt_pencil', plain('crepe', 'blush')) });
add(J, 'any', 'denim_jacket', 'Denim jacket', one('top', 'denim_jacket', plain('denim', '#5f86b3', DENIM), { button: { metal: '#b08050' } }));
add(J, 'any', 'denim_jacket_black', 'Black denim jacket', one('top', 'denim_jacket', plain('denim', '#2a2b30', { stitch: '#77787c' }), { button: { metal: '#aaaaaa' } }));
add(J, 'any', 'leather_jacket', 'Leather jacket', one('top', 'denim_jacket', plain('leather', '#17130f'), { button: { metal: '#b9b9b9' } }));
add(J, 'any', 'suede_jacket', 'Tan suede jacket', one('top', 'denim_jacket', plain('fleece', 'camel', { stitch: '#5a3d2b' }), { button: { metal: '#7a5a35' } }));
add(J, 'any', 'trucker_olive', 'Olive trucker jacket', one('top', 'denim_jacket', plain('cotton', 'olive', { stitch: '#8b8c5f' }), { button: { metal: '#7d7a68' } }));
add(J, 'any', 'trucker_cord', 'Corduroy trucker jacket', one('top', 'denim_jacket', plain('rib', 'brown', { stitch: '#3a271b' }), { button: { metal: '#a07a4a' } }));
add(J, 'any', 'leather_brown', 'Brown leather jacket', one('top', 'denim_jacket', plain('leather', '#4a2b1a'), { button: { metal: '#b08a55' } }));
add(J, 'masculine', 'suit_black', 'Black slim suit', { ...one('top', 'blazer', plain('wool', '#19191c'), { trim: plain('satin', 'black'), button: 'black' }), ...one('bottom', 'chinos', plain('wool', '#19191c')) });
add(J, 'masculine', 'suit_sage', 'Sage linen suit', { ...one('top', 'blazer', plain('linen', '#8e9a82'), { trim: plain('silk', 'cream'), button: 'brown' }), ...one('bottom', 'chinos', plain('linen', '#8e9a82')) });
add(J, 'feminine', 'blazer_f_cobalt', 'Cobalt trouser suit', { ...one('top', 'blazer_f', plain('crepe', 'royal'), { button: 'navy' }), ...one('bottom', 'palazzo', plain('crepe', 'royal')) });
// --- bottoms
add(P, 'any', 'jeans_blue', 'Blue jeans', one('bottom', 'jeans', plain('denim', '#5278aa', DENIM), { button: { metal: '#b08050' } }));
add(P, 'any', 'jeans_indigo', 'Dark indigo jeans', one('bottom', 'jeans', plain('denim', '#2c3c60', DENIM), { button: { metal: '#b08050' } }));
add(P, 'any', 'jeans_black', 'Black jeans', one('bottom', 'jeans', plain('denim', '#2b2c30', { stitch: '#55565a' }), { button: { metal: '#999999' } }));
add(P, 'feminine', 'skinny_light', 'Light skinny jeans', one('bottom', 'jeans_skinny', plain('denim', '#9ab4d0', DENIM), { button: { metal: '#b08050' } }));
add(P, 'feminine', 'skinny_black', 'Black skinny jeans', one('bottom', 'jeans_skinny', plain('denim', '#25262a', { stitch: '#44454a' }), { button: { metal: '#999999' } }));
add(P, 'any', 'chinos_khaki', 'Khaki chinos', one('bottom', 'chinos', plain('cotton', 'sand')));
add(P, 'any', 'trousers_grey', 'Grey wool trousers', one('bottom', 'chinos', plain('wool', 'grey')));
add(P, 'any', 'trousers_check', 'Checked trousers', one('bottom', 'chinos', F('wool', 'tartan@.16', 'grey charcoal white')));
add(P, 'any', 'trousers_leather', 'Leather trousers', one('bottom', 'jeans_skinny', plain('leather', 'black'), { button: { metal: '#aaaaaa' } }));
add(P, 'any', 'joggers_grey', 'Grey joggers', one('bottom', 'joggers', plain('fleece', 'grey'), { trim: plain('rib', 'grey') }));
add(P, 'any', 'joggers_black', 'Black joggers', one('bottom', 'joggers', plain('fleece', 'black'), { trim: plain('rib', 'black') }));
add(P, 'any', 'cargo_olive', 'Olive cargo trousers', one('bottom', 'cargo', plain('cotton', 'olive')));
add(P, 'any', 'cargo_camo', 'Camouflage cargo trousers', one('bottom', 'cargo', F('cotton', 'camo@.55', 'olive #2c3020 #9b9368')));
add(P, 'any', 'shorts_navy', 'Navy knee shorts', one('bottom', 'shorts', plain('cotton', 'navy')));
add(P, 'any', 'shorts_madras', 'Madras shorts', one('bottom', 'shorts', F('cotton', 'madras@.34', 'cream blue red')));
add(P, 'feminine', 'palazzo_black', 'Black palazzo trousers', one('bottom', 'palazzo', plain('crepe', 'black')));
add(P, 'feminine', 'palazzo_block', 'Block print palazzo', one('bottom', 'palazzo', F('cotton', 'ajrakh@.36', 'indigo cream rust')));
add(P, 'feminine', 'leggings_black', 'Black leggings', one('bottom', 'leggings', plain('jersey', 'black')));
add(P, 'any', 'jeans_washed', 'Washed grey jeans', one('bottom', 'jeans', plain('denim', '#77797d', { stitch: '#55565a' }), { button: { metal: '#999999' } }));
add(P, 'any', 'jeans_cream', 'Ecru jeans', one('bottom', 'jeans', plain('denim', '#d8cfba', { stitch: '#b8a883' }), { button: { metal: '#b08050' } }));
add(P, 'any', 'chinos_black', 'Black chinos', one('bottom', 'chinos', plain('cotton', '#202124')));
add(P, 'any', 'trousers_cord', 'Tan corduroy trousers', one('bottom', 'chinos', plain('rib', 'camel')));
add(P, 'any', 'cargo_black', 'Black cargo trousers', one('bottom', 'cargo', plain('cotton', '#232427')));
// --- skirts
add(G, 'feminine', 'skirt_midi_rust', 'Rust midi skirt', one('bottom', 'skirt_midi', plain('crepe', 'rust')));
add(G, 'feminine', 'skirt_midi_polka', 'Polka midi skirt', one('bottom', 'skirt_midi', F('crepe', 'polka@.26', 'black white')));
add(G, 'feminine', 'skirt_midi_denim', 'Denim midi skirt', one('bottom', 'skirt_midi', plain('denim', '#44638f', DENIM)));
add(G, 'feminine', 'skirt_pleat_navy', 'Pleated navy skirt', one('bottom', 'skirt_pleated', plain('crepe', 'navy')));
add(G, 'feminine', 'skirt_pleat_tartan', 'Pleated tartan skirt', one('bottom', 'skirt_pleated', F('wool', 'tartan@.3', 'bottle navy yellow'), { trim: plain('wool', 'bottle') }));
add(G, 'feminine', 'skirt_pleat_metal', 'Satin pleated skirt', one('bottom', 'skirt_pleated', plain('satin', 'blush')));
add(G, 'feminine', 'skirt_pencil_black', 'Black pencil skirt', one('bottom', 'skirt_pencil', plain('wool', 'black')));
add(G, 'feminine', 'skirt_pencil_hound', 'Houndstooth pencil skirt', one('bottom', 'skirt_pencil', F('wool', 'houndstooth@.16', 'white black'), { trim: plain('wool', 'black') }));
add(G, 'feminine', 'skirt_long_floral', 'Long floral skirt', one('bottom', 'skirt_long', F('crepe', 'floral_big@.48', 'cream terracotta olive'), { border: plain('crepe', 'terracotta') }));
add(G, 'feminine', 'skirt_long_ikat', 'Long ikat skirt', one('bottom', 'skirt_long', F('cotton', 'ikat@.5', 'maroon cream mustard'), { border: Z('lines', 'maroon cream') }));
add(G, 'feminine', 'skirt_full_block', 'Rajasthani block print skirt', one('bottom', 'skirt_tiered', F('cotton', 'ajrakh@.36', 'red cream navy'), { border: Z('thread', 'navy cream red') }));
add(G, 'feminine', 'skirt_full_leheriya', 'Leheriya skirt', one('bottom', 'skirt_tiered', F('crepe', 'leheriya@.6', 'saffron cream rani'), { border: Z('lines', 'rani saffron') }));
// --- dresses
add(D, 'feminine', 'maxi_floral', 'Floral maxi dress', one('dress', 'maxi', F('crepe', 'floral_big@.5', 'navy blush teal'), { trim: plain('crepe', 'navy'), border: plain('crepe', 'navy') }));
add(D, 'feminine', 'maxi_white', 'White linen maxi dress', one('dress', 'maxi', plain('linen', 'white'), { border: Z('thread', 'white sky blue') }));
add(D, 'feminine', 'maxi_stripe', 'Striped maxi dress', one('dress', 'maxi', F('jersey', 'stripe_multi@.5', 'cream rust navy'), { trim: plain('jersey', 'rust') }));
add(D, 'feminine', 'aline_red', 'Red A-line dress', one('dress', 'dress_aline', plain('crepe', 'red')));
add(D, 'feminine', 'aline_polka', 'Polka dot dress', one('dress', 'dress_aline', F('cotton', 'polka@.3', 'red white'), { trim: plain('cotton', 'white') }));
add(D, 'feminine', 'aline_gingham', 'Gingham summer dress', one('dress', 'dress_aline', F('cotton', 'gingham@.14', 'white blue')));
add(D, 'feminine', 'aline_leaf', 'Leaf print dress', one('dress', 'dress_aline', F('cotton', 'leaves@.32', 'cream green mustard'), { trim: plain('cotton', 'green') }));
add(D, 'feminine', 'shirtdress_denim', 'Denim shirt dress', one('dress', 'dress_shirt', plain('denim', '#6d8db5', DENIM), { trim: plain('leather', 'camel') }));
add(D, 'feminine', 'shirtdress_stripe', 'Striped shirt dress', one('dress', 'dress_shirt', F('cotton', 'stripe@.3', 'white navy'), { trim: plain('cotton', 'navy') }));
add(D, 'feminine', 'shirtdress_olive', 'Olive shirt dress', one('dress', 'dress_shirt', plain('cotton', 'olive'), { trim: plain('leather', 'brown') }));
add(D, 'feminine', 'wrap_emerald', 'Emerald wrap dress', one('dress', 'dress_wrap', plain('silk', 'emerald')));
add(D, 'feminine', 'wrap_floral', 'Floral wrap dress', one('dress', 'dress_wrap', F('crepe', 'floral_small@.3', 'maroon blush mint'), { trim: plain('crepe', 'maroon') }));
add(D, 'feminine', 'gown_satin', 'Satin evening gown', one('dress', 'gown', plain('satin', 'royal')));
add(D, 'feminine', 'gown_velvet', 'Velvet evening gown', one('dress', 'gown', plain('velvet', 'wine')));
add(D, 'feminine', 'gown_brocade', 'Brocade gown', one('dress', 'gown', F('silk', 'brocade@.36', 'black black black')));
add(D, 'feminine', 'wrap_marble', 'Marble wrap dress', one('dress', 'dress_wrap', F('satin', 'marble@.55', 'bottle mint mustard'), { trim: plain('satin', 'bottle') }));
add(D, 'feminine', 'maxi_brush', 'Painted maxi dress', one('dress', 'maxi', F('crepe', 'brush@.6', 'cream rani teal'), { trim: plain('crepe', 'cream') }));
add(D, 'feminine', 'gown_emerald', 'Emerald satin gown', one('dress', 'gown', plain('satin', 'emerald')));
add(D, 'feminine', 'abaya_black', 'Black abaya', one('dress', 'abaya', plain('crepe', 'black'), { border: Z('vine', 'black') }));
add(D, 'feminine', 'abaya_sand', 'Sand linen abaya', one('dress', 'abaya', plain('linen', 'camel'), { border: Z('thread', 'camel white brown') }));
// --- Indian wear for men
const kurta = (id, name, main, parts = {}, legs = plain('cotton', 'white'), cut = 'kurta', cutLegs = 'pajama') => add(IM, 'masculine', id, name, { ...one('top', cut, main, parts), ...one('bottom', cutLegs, legs) });
kurta('kurta_white', 'White cotton kurta pajama', plain('cotton', 'white'), { border: Z('thread', 'white sand camel') });
kurta('kurta_saffron', 'Saffron silk kurta', plain('silk', 'saffron'), { border: Z('vine', 'maroon'), trim: Z('vine', 'maroon'), button: { metal: GOLD } }, plain('silk', 'cream'));
kurta('kurta_indigo', 'Indigo block print kurta', F('cotton', 'block_buti@.24', 'indigo white sky'), { border: plain('cotton', 'indigo') });
kurta('kurta_linen', 'Olive linen kurta', plain('linen', 'olive'), { button: 'brown' }, plain('linen', 'cream'), 'kurta', 'churidar');
kurta('kurta_maroon', 'Maroon buti kurta', F('silk', 'buti_gold@.42', 'maroon'), { trim: Z('lines', 'maroon'), border: Z('lines', 'maroon'), button: { metal: GOLD } }, plain('silk', 'cream'), 'kurta', 'churidar');
kurta('kurta_stripe', 'Striped cotton kurta', F('cotton', 'stripe_fine@.4', 'sky white'), {}, plain('cotton', 'white'));
kurta('kurta_black', 'Black embroidered kurta', plain('cotton', 'black'), { trim: Z('thread', 'black cream red'), border: Z('thread', 'black cream red') }, plain('cotton', 'black'), 'kurta', 'churidar');
kurta('kurta_short_teal', 'Short kurta with jeans', plain('linen', 'teal'), { border: plain('linen', 'teal'), button: 'brown' }, plain('denim', '#33466c', DENIM), 'kurta_short', 'jeans');
kurta('kurta_short_ajrakh', 'Ajrakh short kurta', F('cotton', 'ajrakh@.3', 'maroon cream indigo'), { trim: plain('cotton', 'indigo'), border: plain('cotton', 'indigo') }, plain('cotton', 'cream'), 'kurta_short', 'chinos');
kurta('dhoti_white', 'Kurta and silk dhoti', plain('silk', 'cream'), { border: Z('temple', 'red red'), trim: plain('silk', 'cream'), button: { metal: GOLD } }, plain('silk', 'cream'), 'kurta_short', 'dhoti');
list.at(-1).wear.bottom.border = Z('lines', 'red');
kurta('dhoti_yellow', 'Festive yellow dhoti set', F('silk', 'buti_gold@.4', 'yellow'), { border: Z('vine', 'red'), trim: Z('vine', 'red'), button: { metal: GOLD } }, plain('silk', 'white'), 'kurta_short', 'dhoti');
list.at(-1).wear.bottom.border = Z('vine', 'red');
kurta('sherwani_ivory', 'Ivory brocade sherwani', F('silk', 'brocade@.4', 'cream', { gold: '#c9a566' }), { border: Z('rich', 'cream cream', { gold: '#b98d3e' }), trim: Z('vine', 'cream', { gold: '#b98d3e' }), button: { metal: GOLD } }, plain('silk', 'maroon'), 'sherwani', 'churidar');
kurta('sherwani_maroon', 'Maroon velvet sherwani', plain('velvet', 'maroon'), { border: Z('rich', 'maroon maroon'), trim: Z('vine', 'maroon'), button: { metal: GOLD } }, plain('silk', 'cream'), 'sherwani', 'churidar');
kurta('sherwani_navy', 'Navy jacquard sherwani', F('silk', 'jacquard@.4', 'navy indigo sky'), { border: Z('vine', 'navy', { gold: '#c4c8cc' }), trim: plain('satin', 'navy'), button: { metal: '#d0d2d6' } }, plain('silk', 'ash'), 'sherwani', 'churidar');
kurta('sherwani_emerald', 'Emerald buti sherwani', F('silk', 'buti_gold@.36', 'emerald'), { border: Z('temple', 'emerald emerald'), trim: Z('lines', 'emerald'), button: { metal: GOLD } }, plain('silk', 'cream'), 'sherwani', 'churidar');
kurta('nehru_navy', 'Navy Nehru jacket set', plain('wool', 'navy'), { second: plain('cotton', 'white'), button: { metal: GOLD } }, plain('cotton', 'white'), 'nehru');
kurta('nehru_brocade', 'Brocade Nehru jacket set', F('silk', 'brocade@.34', 'rust'), { second: plain('silk', 'cream'), button: { metal: GOLD } }, plain('silk', 'cream'), 'nehru', 'churidar');
kurta('nehru_check', 'Checked Nehru jacket set', F('wool', 'windowpane@.3', 'olive sand'), { second: plain('linen', 'cream'), button: 'brown' }, plain('linen', 'cream'), 'nehru');
kurta('nehru_floral', 'Floral Nehru jacket set', F('silk', 'floral_small@.3', 'black blush mint'), { second: plain('cotton', 'black'), button: 'black' }, plain('cotton', 'black'), 'nehru', 'churidar');
kurta('kurta_sage', 'Sage linen kurta', plain('linen', '#93a088'), { button: 'brown' }, plain('linen', 'white'));
kurta('sherwani_blush', 'Blush floral sherwani', F('silk', 'floral_small@.32', 'blush pink olive'), { border: Z('vine', 'blush'), trim: Z('vine', 'blush'), button: { metal: GOLD } }, plain('silk', 'cream'), 'sherwani', 'churidar');
// --- Indian wear for women
const suit = (id, name, cut, main, parts, cutLegs, legs, scarf, scarfCut = 'dupatta', lp = {}) => add(IW, 'feminine', id, name, { ...one(cut === 'anarkali' ? 'dress' : 'top', cut, main, parts), ...(cutLegs ? one('bottom', cutLegs, legs, lp) : {}), ...(scarf ? one('scarf', scarfCut, scarf[0], { border: scarf[1] ?? scarf[0] }) : {}) });
suit('kurti_yellow', 'Yellow kurti and leggings', 'kurti', F('cotton', 'block_buti@.26', 'yellow white terracotta'), { border: Z('thread', 'terracotta white yellow') }, 'leggings', plain('jersey', 'white'));
suit('kurti_indigo', 'Indigo ajrakh kurti', 'kurti', F('cotton', 'ajrakh@.32', 'indigo cream rust'), { border: plain('cotton', 'rust') }, 'churidar', plain('cotton', 'cream'));
suit('kurti_pink', 'Rani pink silk kurti', 'kurti', F('silk', 'buti_gold@.4', 'rani'), { border: Z('vine', 'rani') }, 'churidar', plain('silk', 'cream'), [plain('crepe', 'cream'), Z('lines', 'cream')]);
suit('kurti_black', 'Black kurti with palazzo', 'kurti', F('crepe', 'floral_small@.32', 'black blush olive'), { border: plain('crepe', 'black') }, 'palazzo', plain('crepe', 'black'));
suit('kurti_a_mint', 'Mint A-line kurti', 'kurti_a', F('cotton', 'leaves@.3', 'mint teal white'), { border: Z('thread', 'teal white mint') }, 'leggings', plain('jersey', 'white'));
suit('kurti_a_paisley', 'Paisley A-line kurti', 'kurti_a', F('cotton', 'paisley@.36', 'maroon cream mustard'), { border: Z('lines', 'maroon') }, 'churidar', plain('cotton', 'mustard'));
suit('kurti_a_ikat', 'Ikat A-line kurti', 'kurti_a', F('cotton', 'ikat@.46', 'teal cream orange'), { border: plain('cotton', 'orange') }, 'leggings', plain('jersey', 'navy'));
suit('salwar_green', 'Green salwar kameez', 'kurti', F('silk', 'jacquard@.36', 'green emerald mint'), { border: Z('vine', 'bottle') }, 'salwar', plain('silk', 'bottle'), [plain('crepe', 'mint'), Z('vine', 'bottle')], 'dupatta', { border: Z('vine', 'bottle') });
suit('salwar_bandhani', 'Bandhani salwar set', 'kurti', plain('cotton', 'mustard'), { border: Z('lines', 'red') }, 'salwar', plain('cotton', 'red'), [F('crepe', 'bandhani@.4', 'red white yellow'), Z('lines', 'red')], 'dupatta', { border: plain('cotton', 'red') });
suit('salwar_white', 'White chikankari-style set', 'kurti_a', F('cotton', 'jacquard@.28', 'white #dcd8cf #dcd8cf'), { border: Z('thread', 'white ash ash') }, 'salwar', plain('cotton', 'white'), [plain('crepe', 'lilac')], 'dupatta_side', { border: plain('cotton', 'white') });
suit('salwar_blue', 'Peacock suit with dupatta', 'kurti', plain('silk', 'peacock'), { border: Z('rich', 'purple purple') }, 'churidar', plain('silk', 'purple'), [plain('crepe', 'purple'), Z('vine', 'purple')], 'dupatta_side');
suit('anarkali_red', 'Red bridal anarkali', 'anarkali', F('silk', 'buti_gold@.4', 'red'), { border: Z('rich', 'maroon maroon') }, null, null, [plain('crepe', 'red'), Z('vine', 'maroon')]);
suit('anarkali_teal', 'Teal anarkali', 'anarkali', plain('crepe', 'teal'), { border: Z('vine', 'navy') }, null, null, [F('crepe', 'bandhani@.44', 'navy white mint'), Z('lines', 'navy')], 'dupatta_side');
suit('anarkali_ivory', 'Ivory floral anarkali', 'anarkali', F('crepe', 'floral_big@.46', 'cream pink olive'), { border: Z('vine', 'pink') }, null, null, [plain('crepe', 'pink'), Z('lines', 'pink')]);
suit('anarkali_black', 'Black and gold anarkali', 'anarkali', F('silk', 'brocade@.44', 'black'), { border: Z('rich', 'red red') }, null, null, [plain('crepe', 'red'), Z('rich', 'black black')], 'dupatta_side');
// --- sarees and lehengas
const saree = (id, name, main, blouse, border) => add(R, 'feminine', id, name, one('dress', 'saree', main, { second: blouse, border }));
saree('saree_red', 'Red Banarasi saree', F('silk', 'buti_gold@.38', 'red'), plain('silk', 'maroon'), Z('rich', 'maroon maroon'));
saree('saree_kanjivaram', 'Kanjivaram silk saree', plain('silk', 'emerald'), F('silk', 'brocade@.3', 'rani'), Z('temple', 'rani rani'));
saree('saree_blue', 'Royal blue silk saree', plain('silk', 'royal'), F('silk', 'brocade@.3', 'royal'), Z('vine', 'royal'));
saree('saree_cotton', 'Bengal cotton saree', plain('cotton', 'white'), plain('cotton', 'red'), plain('cotton', 'red'));
saree('saree_bandhani', 'Bandhani saree', F('crepe', 'bandhani@.4', 'maroon white saffron'), plain('silk', 'saffron'), Z('lines', 'maroon'));
saree('saree_leheriya', 'Leheriya saree', F('crepe', 'leheriya@.7', 'rani cream saffron'), plain('silk', 'rani'), Z('lines', 'rani'));
saree('saree_floral', 'Floral crepe saree', F('crepe', 'floral_big@.5', 'cream pink green'), plain('crepe', 'green'), plain('crepe', 'green'));
saree('saree_ikat', 'Ikat Pochampally saree', F('silk', 'ikat@.44', 'purple cream saffron'), plain('silk', 'purple'), Z('lines', 'purple'));
saree('saree_black', 'Black satin saree', plain('satin', 'black'), plain('velvet', 'black'), Z('vine', 'black', { gold: '#c9ccd2' }));
saree('saree_block', 'Block print cotton saree', F('cotton', 'block_buti@.3', 'mustard maroon bottle'), plain('cotton', 'maroon'), Z('thread', 'maroon cream mustard'));
const lehenga = (id, name, main, choli, border, scarf, cut = 'dupatta') => add(R, 'feminine', id, name, { ...one('dress', 'lehenga', main, { second: choli, border }), ...one('scarf', cut, scarf, { border }) });
lehenga('lehenga_red', 'Red bridal lehenga', F('silk', 'brocade@.5', 'red'), F('silk', 'brocade@.3', 'red'), Z('rich', 'maroon maroon'), plain('crepe', 'red'));
lehenga('lehenga_pink', 'Pink floral lehenga', F('silk', 'floral_big@.55', 'blush rani green'), plain('silk', 'rani'), Z('vine', 'rani'), plain('crepe', 'blush'), 'dupatta_side');
lehenga('lehenga_green', 'Emerald lehenga', F('silk', 'buti_gold@.46', 'emerald'), plain('velvet', 'emerald'), Z('temple', 'rani rani'), plain('crepe', 'rani'), 'dupatta_side');
lehenga('lehenga_navy', 'Navy velvet lehenga', plain('velvet', 'navy'), plain('velvet', 'navy'), Z('rich', 'navy navy', { gold: '#c9ccd2' }), plain('crepe', 'ash'));
lehenga('lehenga_yellow', 'Yellow haldi lehenga', F('cotton', 'bandhani@.44', 'yellow white orange'), plain('silk', 'orange'), Z('lines', 'orange'), plain('crepe', 'orange'));
lehenga('lehenga_patola', 'Patola lehenga', F('silk', 'ikat@.5', 'red cream bottle'), plain('silk', 'bottle'), Z('temple', 'bottle bottle'), F('crepe', 'pin_dot@.3', 'bottle yellow yellow'), 'dupatta_side');
// --- ready-made garments with their own painted cloth
// Newer designs
add(T, 'any', 'tee_leopard', 'Marble print tee', one('top', 'tee', F('jersey', 'marble@.5', 'charcoal grey ash'), { trim: plain('rib', 'charcoal') }));
add(T, 'masculine', 'polo_zigzag', 'Chevron knitted polo', one('top', 'polo', F('knit', 'chevron@.4', 'cream brown'), { trim: plain('rib', 'brown'), button: 'brown' }));
add(T, 'any', 'tee_lavender', 'Lavender tee', one('top', 'tee', plain('jersey', '#a79cc4')));
add(S, 'masculine', 'shirt_paisley', 'Paisley resort shirt', one('top', 'shirt_short', F('crepe', 'paisley@.34', 'navy sand rust'), { button: 'black' }));
add(S, 'masculine', 'shirt_palm', 'Palm leaf shirt', one('top', 'shirt_short', F('cotton', 'leaves@.36', 'cream green teal')));
add(S, 'masculine', 'shirt_velvet_wine', 'Wine velvet shirt', one('top', 'shirt', plain('velvet', 'wine'), { button: 'black' }));
add(S, 'masculine', 'shirt_check_green', 'Green flannel shirt', one('top', 'shirt', F('wool', 'tartan@.3', 'bottle black cream'), { button: 'black' }));
add(S, 'feminine', 'blouse_emerald', 'Emerald satin blouse', one('top', 'blouse', plain('satin', 'emerald')));
add(K, 'any', 'hoodie_lilac', 'Lilac hoodie', one('top', 'hoodie', plain('fleece', '#b3a3cf'), { trim: plain('rib', '#b3a3cf') }));
add(K, 'any', 'hoodie_forest', 'Forest green hoodie', one('top', 'hoodie', plain('fleece', '#27453a'), { trim: plain('rib', '#27453a') }));
add(K, 'any', 'sweater_red', 'Red winter sweater', one('top', 'sweater', F('knit', 'chevron@.55', 'red cream'), { trim: plain('rib', 'red') }));
add(J, 'any', 'leather_oxblood', 'Oxblood leather jacket', one('top', 'denim_jacket', plain('leather', '#4d1218'), { button: { metal: '#b9b9b9' } }));
add(J, 'any', 'denim_white', 'White denim jacket', one('top', 'denim_jacket', plain('denim', '#e4e0d6', { stitch: '#c9b48f' }), { button: { metal: '#b08050' } }));
add(J, 'masculine', 'suit_wine', 'Wine wool suit', { ...one('top', 'blazer', plain('wool', 'wine'), { trim: plain('silk', 'black'), button: 'black' }), ...one('bottom', 'chinos', plain('wool', 'wine')) });
add(J, 'masculine', 'suit_cream', 'Cream wedding suit', { ...one('top', 'blazer', plain('wool', 'cream'), { trim: plain('silk', 'camel'), button: 'brown' }), ...one('bottom', 'chinos', plain('wool', 'cream')) });
add(P, 'any', 'jeans_light', 'Light blue jeans', one('bottom', 'jeans', plain('denim', '#93b0cf', DENIM), { button: { metal: '#b08050' } }));
add(P, 'any', 'cargo_sand', 'Sand cargo trousers', one('bottom', 'cargo', plain('cotton', 'sand')));
add(P, 'any', 'joggers_navy', 'Navy joggers', one('bottom', 'joggers', plain('fleece', 'navy'), { trim: plain('rib', 'navy') }));
add(D, 'feminine', 'gown_gold', 'Gold satin gown', one('dress', 'gown', plain('satin', '#b98f45')));
add(D, 'feminine', 'aline_black', 'Little black dress', one('dress', 'dress_aline', plain('crepe', 'black')));
kurta('kurta_black_gold', 'Black and gold silk kurta', F('silk', 'buti_gold@.4', 'black'), { trim: Z('lines', 'black'), border: Z('lines', 'black'), button: { metal: GOLD } }, plain('silk', 'cream'), 'kurta', 'churidar');
kurta('sherwani_red', 'Saffron brocade wedding sherwani', F('silk', 'brocade@.4', 'red'), { border: Z('rich', 'maroon maroon'), trim: Z('vine', 'maroon'), button: { metal: GOLD } }, plain('silk', 'cream'), 'sherwani', 'churidar');
kurta('kurta_pink', 'Pink linen kurta', plain('linen', 'blush'), { button: 'brown' }, plain('linen', 'white'));
saree('saree_pink', 'Pink silk saree with gold', F('silk', 'buti_gold@.4', 'rani'), plain('silk', 'purple'), Z('rich', 'purple purple'));
saree('saree_ivory', 'Ivory satin saree', plain('satin', 'cream'), F('silk', 'brocade@.3', 'cream'), Z('vine', 'cream'));
lehenga('lehenga_purple', 'Purple velvet lehenga', plain('velvet', 'purple'), plain('velvet', 'purple'), Z('rich', 'purple purple'), plain('crepe', 'blush'));

// Third round: more of every kind
for (const [id, name, colors] of [['tee_mint', 'Mint tee', 'mint'], ['tee_rust', 'Rust tee', 'rust'], ['tee_sky', 'Sky blue tee', 'sky'], ['tee_forest', 'Forest green tee', '#27453a'], ['tee_blush', 'Blush tee', 'blush']]) add(T, 'any', id, name, one('top', 'tee', plain('jersey', colors)));
add(T, 'any', 'tee_ikat', 'Ikat print tee', one('top', 'tee', F('jersey', 'ikat@.42', 'charcoal ash rust'), { trim: plain('rib', 'charcoal') }));
add(T, 'any', 'tee_long_stripe', 'Striped long-sleeve tee', one('top', 'tee_long', F('jersey', 'breton@.5', 'white navy')));
add(T, 'any', 'tee_long_wine', 'Wine long-sleeve tee', one('top', 'tee_long', plain('jersey', 'wine')));
add(T, 'masculine', 'tee_v_navy', 'Navy V-neck tee', one('top', 'tee_v', plain('jersey', 'navy')));
add(T, 'masculine', 'polo_wine', 'Wine polo shirt', one('top', 'polo', plain('jersey', 'wine'), { trim: plain('rib', 'cream'), button: 'white' }));
add(T, 'masculine', 'polo_silk', 'Olive knitted polo', one('top', 'polo', plain('knit', 'olive'), { trim: plain('rib', 'olive'), button: 'brown' }));
add(S, 'masculine', 'shirt_white_linen', 'White linen shirt', one('top', 'shirt', plain('linen', 'white')));
add(S, 'masculine', 'shirt_lilac', 'Lilac office shirt', one('top', 'shirt', F('cotton', 'micro_check@.05', 'lilac white')));
add(S, 'masculine', 'shirt_navy_dot', 'Navy pin dot shirt', one('top', 'shirt', F('cotton', 'pin_dot@.12', 'navy white white'), { button: 'navy' }));
add(S, 'masculine', 'shirt_emerald', 'Emerald satin shirt', one('top', 'shirt', plain('satin', 'emerald'), { button: 'black' }));
add(S, 'masculine', 'shirt_stripe_wide', 'Wide stripe summer shirt', one('top', 'shirt_short', F('linen', 'stripe@.36', 'cream terracotta')));
add(S, 'masculine', 'shirt_ajrakh', 'Ajrakh summer shirt', one('top', 'shirt_short', F('cotton', 'ajrakh@.32', 'indigo cream maroon'), { button: 'navy' }));
add(S, 'masculine', 'shirt_tiedye', 'Tie-dye summer shirt', one('top', 'shirt_short', F('cotton', 'tiedye@.7', 'cream sky indigo')));
add(S, 'feminine', 'blouse_rust', 'Rust satin blouse', one('top', 'blouse', plain('satin', 'rust')));
add(S, 'feminine', 'blouse_paisley', 'Paisley blouse', one('top', 'blouse', F('silk', 'paisley@.3', 'cream teal rust')));
add(S, 'feminine', 'tunic_block', 'Block print tunic', one('top', 'tunic', F('cotton', 'block_buti@.26', 'white rani green')));
add(K, 'any', 'hoodie_cream', 'Cream hoodie', one('top', 'hoodie', plain('fleece', 'cream'), { trim: plain('rib', 'cream') }));
add(K, 'any', 'hoodie_royal', 'Royal blue hoodie', one('top', 'hoodie', plain('fleece', 'royal'), { trim: plain('rib', 'royal') }));
add(K, 'any', 'sweater_oat', 'Oat cable-look sweater', one('top', 'sweater', plain('knit', '#cbb899'), { trim: plain('rib', '#cbb899') }));
add(K, 'any', 'sweater_blush', 'Blush sweater', one('top', 'sweater', plain('knit', 'blush'), { trim: plain('rib', 'blush') }));
add(K, 'any', 'turtle_wine', 'Wine turtleneck', one('top', 'turtleneck', plain('knit', 'wine'), { trim: plain('rib', 'wine') }));
add(K, 'any', 'turtle_white', 'White turtleneck', one('top', 'turtleneck', plain('jersey', 'white'), { trim: plain('rib', 'white') }));
const suitOf = (id, name, cloth, tie, button = 'black') => add(J, 'masculine', id, name, { ...one('top', 'blazer', cloth, { trim: tie, button }), ...one('bottom', 'chinos', cloth) });
suitOf('suit_royal', 'Royal blue suit', plain('wool', 'royal'), plain('silk', 'navy'), 'navy');
suitOf('suit_brown', 'Brown herringbone-look suit', F('wool', 'chevron@.12', 'brown camel'), plain('silk', 'mustard'), 'brown');
suitOf('suit_bottle', 'Bottle green suit', plain('wool', 'bottle'), F('silk', 'paisley@.12', 'maroon cream mustard'));
suitOf('suit_grey', 'Light grey suit', plain('wool', '#9fa2a5'), plain('silk', 'wine'));
suitOf('suit_brocade', 'Black brocade party suit', F('silk', 'jacquard@.3', 'black charcoal charcoal'), plain('satin', 'black'));
add(J, 'feminine', 'blazer_f_white', 'White trouser suit', { ...one('top', 'blazer_f', plain('crepe', 'white'), { button: 'white' }), ...one('bottom', 'palazzo', plain('crepe', 'white')) });
add(J, 'feminine', 'blazer_f_wine', 'Wine velvet blazer', { ...one('top', 'blazer_f', plain('velvet', 'wine'), { button: { metal: GOLD } }), ...one('bottom', 'jeans_skinny', plain('denim', '#25262a', { stitch: '#44454a' })) });
add(J, 'any', 'jacket_mustard', 'Mustard trucker jacket', one('top', 'denim_jacket', plain('cotton', 'mustard', { stitch: '#7d5a17' }), { button: { metal: '#7a5a35' } }));
add(J, 'any', 'jacket_varsity', 'Navy wool jacket', one('top', 'denim_jacket', plain('wool', 'navy', { stitch: '#c9b48f' }), { button: { metal: '#c9b48f' } }));
add(P, 'any', 'chinos_olive', 'Olive chinos', one('bottom', 'chinos', plain('cotton', 'olive')));
add(P, 'any', 'chinos_white', 'White linen trousers', one('bottom', 'chinos', plain('linen', 'white')));
add(P, 'any', 'chinos_navy', 'Navy chinos', one('bottom', 'chinos', plain('cotton', 'navy')));
add(P, 'any', 'jeans_mid', 'Mid-blue jeans', one('bottom', 'jeans', plain('denim', '#3f618f', DENIM), { button: { metal: '#b08050' } }));
add(P, 'any', 'shorts_khaki', 'Khaki shorts', one('bottom', 'shorts', plain('cotton', 'sand')));
add(P, 'feminine', 'palazzo_white', 'White linen palazzo', one('bottom', 'palazzo', plain('linen', 'white')));
add(P, 'feminine', 'leggings_wine', 'Wine leggings', one('bottom', 'leggings', plain('jersey', 'wine')));
add(G, 'feminine', 'skirt_midi_satin', 'Champagne satin skirt', one('bottom', 'skirt_midi', plain('satin', '#cfb893')));
add(G, 'feminine', 'skirt_pleat_emerald', 'Pleated emerald skirt', one('bottom', 'skirt_pleated', plain('satin', 'emerald')));
add(G, 'feminine', 'skirt_full_paisley', 'Paisley tiered skirt', one('bottom', 'skirt_tiered', F('cotton', 'paisley@.36', 'indigo cream rust'), { border: Z('lines', 'indigo') }));
add(D, 'feminine', 'maxi_terracotta', 'Terracotta maxi dress', one('dress', 'maxi', plain('crepe', 'terracotta'), { border: plain('crepe', 'terracotta') }));
add(D, 'feminine', 'maxi_tiedye', 'Tie-dye maxi dress', one('dress', 'maxi', F('crepe', 'tiedye@.8', 'indigo sky white'), { trim: plain('crepe', 'indigo'), border: plain('crepe', 'indigo') }));
add(D, 'feminine', 'aline_mustard', 'Mustard A-line dress', one('dress', 'dress_aline', plain('crepe', 'mustard')));
add(D, 'feminine', 'wrap_navy_dot', 'Navy dotted wrap dress', one('dress', 'dress_wrap', F('crepe', 'polka@.2', 'navy white'), { trim: plain('crepe', 'navy') }));
add(D, 'feminine', 'gown_black', 'Black satin gown', one('dress', 'gown', plain('satin', 'black')));
add(D, 'feminine', 'gown_blush', 'Blush brocade gown', one('dress', 'gown', F('silk', 'brocade@.4', 'blush blush blush', { gold: '#c99a86' })));
kurta('kurta_sky', 'Sky blue linen kurta', plain('linen', 'sky'), { button: 'white' }, plain('linen', 'white'));
kurta('kurta_rust', 'Rust silk kurta', plain('silk', 'rust'), { trim: Z('lines', 'maroon'), border: Z('lines', 'maroon'), button: { metal: GOLD } }, plain('silk', 'cream'), 'kurta', 'churidar');
kurta('kurta_haldi', 'Yellow haldi kurta', F('cotton', 'bandhani@.4', 'yellow white orange'), { border: plain('cotton', 'orange') });
kurta('nehru_emerald', 'Emerald velvet Nehru jacket set', plain('velvet', 'emerald'), { second: plain('silk', 'cream'), button: { metal: GOLD } }, plain('silk', 'cream'), 'nehru', 'churidar');
kurta('sherwani_black', 'Black and gold sherwani', F('silk', 'brocade@.4', 'black'), { border: Z('rich', 'black black'), trim: Z('vine', 'black'), button: { metal: GOLD } }, plain('silk', 'cream'), 'sherwani', 'churidar');
suit('kurti_lilac', 'Lilac chikankari-style kurti', 'kurti', F('cotton', 'jacquard@.28', 'lilac #c6b9dc #c6b9dc'), { border: Z('thread', 'lilac white white') }, 'palazzo', plain('cotton', 'white'));
suit('salwar_wine', 'Wine silk suit with dupatta', 'kurti', plain('silk', 'wine'), { border: Z('rich', 'maroon maroon') }, 'churidar', plain('silk', 'wine'), [plain('crepe', 'blush'), Z('vine', 'wine')], 'dupatta_side');
suit('anarkali_emerald', 'Emerald anarkali', 'anarkali', F('silk', 'buti_gold@.42', 'emerald'), { border: Z('rich', 'rani rani') }, null, null, [plain('crepe', 'rani'), Z('vine', 'rani')]);
saree('saree_teal', 'Teal silk saree with gold', F('silk', 'buti_gold@.4', 'teal'), F('silk', 'brocade@.3', 'rust'), Z('temple', 'rust rust'));
saree('saree_yellow', 'Yellow silk saree', plain('silk', 'yellow'), plain('silk', 'green'), Z('rich', 'green green'));
saree('saree_lilac', 'Lilac satin saree', plain('satin', 'lilac'), F('silk', 'jacquard@.3', 'lilac purple purple'), Z('vine', 'lilac', { gold: '#c9ccd2' }));
lehenga('lehenga_ivory', 'Ivory and gold lehenga', F('silk', 'brocade@.5', 'cream'), F('silk', 'brocade@.3', 'cream'), Z('rich', 'cream cream'), plain('crepe', 'cream'));
lehenga('lehenga_blue', 'Royal blue lehenga', F('silk', 'buti_gold@.46', 'royal'), plain('velvet', 'royal'), Z('vine', 'rani'), plain('crepe', 'rani'), 'dupatta_side');

const made = (category, style, id, name, slot, item, tint = null) => add(category, style, id, name, { [slot]: { item, own: true, tint } });
made(D, 'feminine', 'kimono', 'Kimono robe', 'dress', 'c_mindfront_kimono');
made(D, 'feminine', 'flapper', 'Flapper dress', 'dress', 'c_aethelraed_flapper_dress');
made(D, 'any', 'ancient_tunic', 'Ancient tunic', 'dress', 'c_wdg_mycenaean_tunic');
made(J, 'feminine', 'skirt_suit', 'Skirt suit', 'outfit', 'c_toigo_female_suit');
made(J, 'feminine', 'double_f', 'Double-breasted trouser suit', 'outfit', 'c_toigo_female_double_breasted_suit');
made(J, 'masculine', 'double_m', 'Double-breasted suit', 'outfit', 'c_toigo_male_double_breasted_suit');
made(J, 'masculine', 'dinner', 'Dinner jacket', 'outfit', 'c_toigo_suit_with_dinner_jacket');
made(J, 'masculine', 'bowtie', 'Suit with bow tie', 'outfit', 'c_toigo_suit_with_jacket_and_bowtie');

// What moves in the wind, for the cloth simulation. How far each point may move is stored with the garment as `<item>.free`.
const LOOSE = { dress: 1, scarf: 1, top: 0.6, bottom: 0.5, outfit: 0.4 };
const LIGHT = { crepe: 1, silk: 0.9, satin: 0.9, cotton: 0.7, linen: 0.65, jersey: 0.6, knit: 0.45, velvet: 0.4, wool: 0.35, fleece: 0.35, denim: 0.25, leather: 0.1 };

export const CATALOG = list.map((e) => {
  const first = Object.values(e.wear)[0];
  return { ...e, fabric: first.main?.fabric ?? null, print: first.main?.print ?? null, colors: first.main?.colors ?? [], thumb: `thumbs/clothes/${e.id}.webp`,
    loose: Object.fromEntries(Object.entries(e.wear).map(([slot, w]) => [slot, { free: `${w.item}.free`, amount: LOOSE[slot] * (0.4 + 0.6 * (LIGHT[w.main?.fabric] ?? 0.5)) }])) };
});
export const categories = [T, S, K, J, P, G, D, IM, IW, R];
export const design = (id) => CATALOG.find((e) => e.id === id);

const DEPTH = { bottom: 0.004, top: 0.016, dress: 0.008, outfit: 0.006, scarf: 0.032 };
const SLOTS = ['outfit', 'dress', 'top', 'bottom', 'scarf'];
const INNER = plain('cotton', 'white', { stitch: null });

// The material, or one material for each part, of what an entry puts in a slot.
// looks: { colors: ['#...', ...] } replaces the main colours. looks.info: the item from human.item(id).
export function catalogMaterial(entry, slot, looks = {}) {
  const w = entry.wear[slot], info = looks.info;
  if (w.own) return clothMaterial(info, looks.colors?.[0] ?? w.tint);
  const main = looks.colors ? { ...w.main, colors: w.main.colors.map((c, i) => looks.colors[i] ?? c) } : w.main;
  const button = (b) => (b?.metal ? { fabric: METAL, colors: [b.metal] } : { fabric: PLASTIC, colors: col(b ?? 'white') });
  const spec = { main, second: w.second ?? main, trim: w.trim ?? { ...main, print: null, stitch: null, ...(main.fabric === 'jersey' ? { fabric: 'rib' } : {}) }, border: w.border ?? main, button: { ...button(w.button), stitch: null }, inner: INNER, lining: main };
  const depth = DEPTH[slot] ?? 0.004;
  const made = info.groups.map(([, , part]) => { const m = fabricMaterial(spec[part], { depth: depth + (part === 'inner' || (part === 'second' && /saree|nehru/.test(w.item)) ? -0.008 : 0), name: `${entry.id} ${part}` }); m.part = part; return m; });
  return made.length === 1 ? made[0] : made;
}

// Where the side seams of trousers run: the middle between front and back at every height, for each leg.
function seamLine(P, low, top, use = null, bins = 24) {
  const line = [0, 1].map(() => Array.from({ length: bins }, () => [9, -9]));
  for (let i = 0; i < P.count; i++) {
    if (use && !use(i)) continue;
    const b = Math.min(bins - 1, Math.floor((P.getY(i) - low) / (top - low) * bins)), box = line[P.getX(i) > 0 ? 1 : 0][b], z = P.getZ(i);
    box[0] = Math.min(box[0], z); box[1] = Math.max(box[1], z);
  }
  const mid = line.map((l) => { let last = 0; const m = l.map(([a, b]) => (b > a ? (last = a + (b - a) * 0.47) : last)); return m.map((v, i) => (m[Math.max(0, i - 1)] + 2 * v + m[Math.min(bins - 1, i + 1)]) / 4); });
  return (x, h) => { const m = mid[x > 0 ? 1 : 0], at = Math.min(bins - 1, Math.max(0, h * bins - 0.5)), i = Math.min(bins - 2, Math.floor(at)); return m[i] + (m[i + 1] - m[i]) * (at - i); };
}

// Shirts, jackets and dresses: a seam down each side and over the shoulders, one under each arm, and one around each armhole.
// Gives the distances of a point to the first and to the last, in decimetres.
function topSeams(human, P, N, low, top) {
  const { bones } = human.assets.body.info, joint = (n) => human.joints[bones.findIndex((b) => b.name === n)];
  const arms = ['R', 'L'].map((s, k) => {
    const side = k ? 1 : -1, a = joint(`upperarm01.${s}`), b = joint(`lowerarm01.${s}`), c = joint(`wrist.${s}`), along = b.clone().sub(a).normalize(), across = new THREE.Vector3(side, 0, 0).lerp(along, 0.3).normalize();
    return { a, b, c, along, across, from: across.dot(a) - 0.008, pit: a.y - 0.108, under: [side * along.y, -side * along.x], reach: b.distanceTo(a), rest: c.distanceTo(b) };
  });
  const p = new THREE.Vector3(), beyond = (i) => { const arm = arms[P.getX(i) > 0 ? 1 : 0]; p.fromBufferAttribute(P, i); return arm.across.dot(p) - arm.from - 0.022 * Math.min(1, Math.max(0, (arm.a.y - 0.03 - p.y) / 0.078)) ** 2; }; // it curves out into the armpit
  const middle = seamLine(P, low, top, (i) => beyond(i) < 0), far = (d) => (d < 0 ? -9 : 9); // the sign stays, or a line would appear between two points
  return (i) => {
    const arm = arms[P.getX(i) > 0 ? 1 : 0], out = beyond(i), z = P.getZ(i), nz = Math.abs(N.getZ(i));
    if (out < 0) { const d = z - middle(P.getX(i), (P.getY(i) - low) / (top - low)); return [nz < 0.9 ? d * 10 : far(d), P.getY(i) > arm.pit ? out * 10 : -9]; } // no armhole below the armpit
    const t = p.sub(arm.a).dot(arm.along), k = t < arm.reach ? Math.max(0, t / arm.reach) : 1 + Math.min(1, (t - arm.reach) / arm.rest), d = z - (k < 1 ? arm.a.z + (arm.b.z - arm.a.z) * k : arm.b.z + (arm.c.z - arm.b.z) * (k - 1));
    return [N.getX(i) * arm.under[0] + N.getY(i) * arm.under[1] > 0.15 ? d * 10 : far(d), t < 0.16 ? out * 10 : 9];
  };
}

// Gives a garment mesh the extra data its fabric needs. Call after human.wear() for any item whose info has `groups`.
export function prepareMesh(human, id, mesh) {
  const info = human.item(id), get = human.assets.items.get, geo = mesh.geometry;
  if (!info.groups) return;
  const vertex = get(`${id}.vertex`), shade = get(`${id}.shade`), colour = new Uint8Array(vertex.length * 4), P = geo.attributes.position;
  let low, top;
  const span = () => { low = Infinity; top = -Infinity; for (let i = 0; i < P.count; i++) { const y = P.getY(i); low = Math.min(low, y); top = Math.max(top, y); } };
  span(); if (!(top > low)) { human.update(); span(); } // not laid on the body yet
  // alpha says how far a long hem wins over the shoes in it
  const hem = info.kind === 'scarf' || info.kind === 'top' ? 0 : 255;
  for (let i = 0; i < vertex.length; i++) { colour.fill(shade[vertex[i]], i * 4, i * 4 + 3); colour[i * 4 + 3] = 255 - hem * Math.min(1, Math.max(0, 1.5 - (P.getY(i) - low) / (info.kind === 'dress' ? 0.3 : 0.12))); }
  geo.setAttribute('color', new THREE.BufferAttribute(colour, 4, true));
  const sew = new Float32Array(vertex.length * 3), N = geo.attributes.normal, bell = (x, at, wide) => Math.exp(-(((x - at) / wide) ** 2));
  const legs = info.kind === 'bottom' && !/skirt|dhoti|palazzo|salwar/.test(id), line = legs && seamLine(P, low, top), sleeves = (info.kind === 'top' || info.kind === 'dress') && !/saree|lehenga/.test(id) && N && topSeams(human, P, N, low, top);
  for (let i = 0; i < vertex.length; i++) {
    const h = (P.getY(i) - low) / (top - low), z = N ? N.getZ(i) : 0; // height within the garment, and how far it faces forward
    sew[i * 3] = legs && Math.abs(z) < 0.9 && h < 0.93 ? (P.getZ(i) - line(P.getX(i), h)) * 10 : 9; sew[i * 3 + 2] = 9;
    if (sleeves) [sew[i * 3], sew[i * 3 + 2]] = sleeves(i);
    if (info.kind === 'bottom') sew[i * 3 + 1] = Math.max(0, z) ** 1.5 * (0.95 * bell(h, 0.66, 0.13) + 0.6 * bell(h, 0.43, 0.07)) + Math.max(0, -z) ** 1.5 * 0.7 * bell(h, 0.78, 0.09);
    else if (info.kind === 'top') sew[i * 3 + 1] = 0.35 * bell(h, 0.9, 0.12);
  }
  geo.setAttribute('sew', new THREE.BufferAttribute(sew, 3));
  const strip = new THREE.BufferAttribute(get(`${id}.uv1`), 2); geo.setAttribute('uvStrip', strip); geo.setAttribute('uv1', strip);
  geo.clearGroups(); info.groups.forEach(([start, count], i) => geo.addGroup(start, count, i));
}

export const put = (human, slot, entry, looks) => {
  const id = entry.wear[slot].item, item = human.wear(slot, id, catalogMaterial(entry, slot, { ...looks, info: human.item(id) }));
  prepareMesh(human, id, item.mesh); item.design = entry; return item;
};

// Dresses the person in one step, so there is never a moment without clothes. Afterwards call
// looks.fresh: also swap the other half for a plain default (used for catalog pictures).
// look.settle(human), human.update() and human.hideCovered(), as after any change of clothes.
export function dressIn(human, entry, looks = {}) {
  const e = typeof entry === 'string' ? design(entry) : entry, has = (s) => s in e.wear, feminine = human.shape.gender < 0.5;
  const whole = has('dress') || has('outfit');
  for (const slot of SLOTS) if (has(slot)) put(human, slot, e, looks[slot] ?? (slot === Object.keys(e.wear)[0] ? looks : {}));
  const partner = (slot, id) => { if (!whole && !has(slot) && (looks.fresh || !human.worn.has(slot))) put(human, slot, design(id), {}); };
  partner('bottom', feminine ? 'jeans_indigo' : 'chinos_khaki'); partner('top', 'tee_white');
  for (const slot of SLOTS) if (!has(slot) && (slot === 'scarf' || slot === 'outfit' || slot === 'dress' || whole)) human.wear(slot, null);
  return e;
}

// Starts loading the pictures a design needs. Await look.ready() afterwards for an instant change.
export function preload(entry, human) { for (const slot of Object.keys(entry.wear)) { const m = catalogMaterial(entry, slot, { info: human.item(entry.wear[slot].item) }); for (const x of [m].flat()) x.dispose(); } }
