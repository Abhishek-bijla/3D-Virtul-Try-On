// The hair surface: strands that catch the light in two bands, darker roots, soft tips.
// Works for the generated styles (which carry strand directions) and for ready-made hair meshes.
import * as THREE from 'three';
import { texture, RELIGHT } from './look.js';

const V3 = THREE.Vector3, SIZE = new THREE.Vector2();
const COVERAGE = { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

const swap = (text, from, to) => {
  const out = text.replace(from, () => to);
  if (out === text) throw new Error(`Hair shader: ${String(from).slice(0, 40)} not found`);
  return out;
};

// How far the hair swings just now, shared by all hair. Written by soft.js.
export const SWAY = { sway: { value: new V3() }, spin: { value: new V3() }, pivot: { value: new V3() }, air: { value: new THREE.Vector4() } };

const VERT_HEAD = /* glsl */`
  #ifdef CARDS
    attribute vec3 strandDir; attribute vec3 softNormal; attribute vec4 fibre; attribute float tone; varying float vTone;
    varying vec3 vStrand; varying vec3 vSoft; varying vec4 vFibre;
    attribute float flex; uniform vec3 sway; uniform vec3 spin; uniform vec3 pivot; uniform vec4 air;
    vec3 swing( vec3 p, vec3 n, float own ) {
      vec3 d = sway + cross( spin, p - pivot );
      float gale = length( air.xyz );
      d += ( air.xyz * 0.006 + vec3( 0.002, 0.003, 0.002 ) * gale ) * sin( air.w * ( 5.0 + 4.0 * own ) + own * 40.0 + p.y * 30.0 );
      d *= flex * ( 0.75 + 0.5 * own );
      d -= n * min( dot( d, n ), 0.0 ) * 0.85; // never into the head
      return d - vec3( 0.0, dot( d, d ) * 6.0, 0.0 );
    }
  #endif
  #ifdef STRANDS
    attribute vec3 across; attribute vec3 lift; attribute vec4 one; uniform vec4 fine; uniform float hairStart; uniform float thick; varying vec3 vOne; vec4 dice;
    vec4 roll( vec4 a, float s ) { return fract( a + s * vec4( 7.13, 13.7, 29.3, 53.9 ) ); }
  #endif
`;
// Every lock is drawn as many single hairs. Each hair has its own place in the lock, its own wave, length and shade.
const HAIRS = /* glsl */`#include <begin_vertex>
  #ifdef CARDS
    #ifdef STRANDS
      transformed += swing( position + across * ( ( gl_VertexID & 1 ) == 1 ? - 0.5 : 0.5 ), lift, fract( one.w + fibre.y * 5.0 ) ); // from the middle of the lock, so that both edges of a hair move alike
    #else
      transformed += swing( position, softNormal, fibre.y );
    #endif
  #endif
  #ifdef STRANDS
    { dice = roll( one, fibre.y ); float t = fibre.x, side = ( gl_VertexID & 1 ) == 1 ? 1.0 : - 1.0;
      float spread = fine.y * mix( 1.0, 0.72, smoothstep( 0.35, 1.0, t ) );
      float wave = sin( t * ( 5.0 + 9.0 * dice.z ) + dice.w * 40.0 ) * 0.07 * smoothstep( 0.05, 0.6, t ) * step( 0.0, fine.z );
      float stray = step( 0.996, dice.w ) * smoothstep( 0.1, 1.0, t );
      transformed += across * ( - 0.5 * side + ( dice.x - 0.5 ) * spread + wave * fine.z + ( dice.z - 0.5 ) * stray * 1.6 );
      if ( fine.y > 2.0 ) transformed += cross( across, lift ) * ( fract( dice.y * 7.3 + dice.w * 3.1 ) - 0.5 ) * fine.y * 1.2; // hairs of a beard start anywhere, not in rows
      else { float high = length( lift ); if ( high < 0.8 ) transformed += cross( across, lift / max( high, 0.01 ) ) * ( fract( dice.y * 7.3 + dice.w * 3.1 ) - 0.5 ) * 1.5 * ( 1.0 - smoothstep( 0.2, 0.8, high ) ); } // nor do clipped ones
      transformed += lift * ( ( dice.y - 0.15 ) * fine.w * smoothstep( 0.0, 0.3, t ) + stray * 0.004 * dice.y ); }
  #endif`;
const THIN = /* glsl */`#include <project_vertex>
  #ifdef STRANDS
    { float t = fibre.x, side = ( gl_VertexID & 1 ) == 1 ? 1.0 : - 1.0, pixel = - mvPosition.z * fine.x;
      float end = 1.0 - 0.4 * dice.x * dice.z * dice.z - 0.12 * dice.w, body = smoothstep( 0.012 * dice.z * hairStart, ( 0.012 * dice.z + 0.01 ) * hairStart, t ) * ( 1.0 - smoothstep( end - 0.05, end, t ) ); // hairs start and end at their own place
      float real = 0.00017 * mix( 1.0, 0.6, smoothstep( 0.79, 0.9, fibre.w ) ) * mix( 1.0, 0.25, smoothstep( 0.55 + 0.35 * dice.z, 1.0, t ) ), wide = max( real, pixel * 0.85 ) * thick, kept = uv.x > 1.0 ? 0.0 : 1.0;
      if ( fibre.w > 0.8 ) kept *= step( fract( dice.z * 11.0 ), max( 0.07, 5.0 * ( 1.0 - fibre.w ) ) ); // towards the edge the hairs stand further and further apart
      mvPosition.xyz += normalize( cross( normalize( mvPosition.xyz ), vStrand ) ) * side * wide * 0.5 * kept * body;
      gl_Position = projectionMatrix * mvPosition;
      // a hair finer than a pixel is drawn as wide as one, so it lets some of the skin through: at the edge and at its tip
      float airy = max( smoothstep( 0.79, 0.86, fibre.w ), 0.6 * smoothstep( 0.88, 1.0, t ) );
      vOne = vec3( dice.z, mix( 1.0, clamp( 1.1 * real * thick / wide, 0.4, 1.0 ), airy ), dice.y ); }
  #endif`;
const FRAG_HEAD = /* glsl */`
  #ifdef CARDS
    varying vec3 vStrand; varying vec3 vSoft; varying vec4 vFibre; varying float vTone;
  #else
    uniform sampler2D strandMap;
  #endif
  #ifdef STRANDS
    varying vec3 vOne;
  #endif
  uniform vec3 crown; uniform vec3 down; uniform vec3 hairColor; uniform vec3 hairGlow; uniform vec2 edge;
  uniform float relight; uniform float hairShine; uniform float rootThin; uniform float hairGrey;
  uniform vec3 dyeColor; uniform vec2 dye; // the second colour: x is the kind, y how much of it
  vec3 strand; float strandNoise; float hairDepth; vec3 softN;
  // t runs from root to tip, lock and hair are random numbers of the lock and of the single hair
  float dyed( float t, float lock, float hair ) {
    if ( dye.x < 0.5 ) return 0.0;
    if ( dye.x < 1.5 ) return smoothstep( 1.02 - 0.75 * dye.y, 1.12 - 0.75 * dye.y, fract( lock * 7.7 ) * 0.7 + hair * 0.4 ) * smoothstep( 0.0, 0.14, t ) * 0.92;
    if ( dye.x < 2.5 ) return smoothstep( mix( 0.72, 0.08, dye.y ), mix( 1.0, 0.62, dye.y ), t + ( hair - 0.5 ) * 0.16 + ( lock - 0.5 ) * 0.10 );
    float from = mix( 0.78, 0.12, dye.y ) + 0.34 * ( fract( lock * 5.3 ) - 0.5 );
    return smoothstep( from, from + 0.34, t + ( hair - 0.5 ) * 0.2 ) * mix( 0.35, 1.0, smoothstep( 0.2, 0.55, fract( lock * 3.1 ) * 0.6 + hair * 0.4 ) );
  }
  float hairLobe( vec3 t, vec3 h, float e ) { float d = dot( t, h ); return smoothstep( - 1.0, 0.0, d ) * pow( max( 1.0 - d * d, 0.0 ), e * 0.5 ); }
  float hairEdge( float a ) {
    float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    float k = smoothstep( edge.x, edge.y, a ); return clamp( k + ( n - 0.5 ) * 0.22 * min( 1.0, k * 5.0 ), 0.0, 1.0 );
  }
`;
const COLOR = /* glsl */`
  #ifdef STRANDS
    vec4 tex = vec4( vOne.x, 0.52 + 0.26 * vOne.z, 0.0, 1.0 );
  #else
    vec4 tex = texture2D( map, vMapUv );
  #endif
  #if defined( STRANDS )
    diffuseColor.a = vOne.y;
  #elif defined( CARDS )
    // hairs leave the skin one by one, so the first stretch of each lock is thin
    diffuseColor.a = hairEdge( tex.a - vFibre.w * 0.6 - ( 1.0 - smoothstep( 0.0, rootThin, vFibre.x + 0.1 * ( tex.r - 0.5 ) ) ) * ( 0.35 + 0.65 * fract( tex.r * 5.3 + vFibre.y ) ) );
  #else
    diffuseColor.a = hairEdge( tex.a );
  #endif
  #ifdef CARDS
    bool petal = vMapUv.x > 1.0; float across = 0.0;
    if ( petal ) { across = ( fract( ( vMapUv.x - 1.0 ) * 2.0 ) - 0.5 ) / 0.48; diffuseColor.a = hairEdge( 1.0 - pow2( across ) - pow( abs( 2.0 * vFibre.x - 0.95 ), 5.0 ) ); }
  #endif
  #if defined( CARDS ) && ! defined( STRANDS )
    // below single hairs, the wide locks stop short of the outline, where they would show as blocks
    if ( edge.x > 0.3 && ! petal ) diffuseColor.a *= smoothstep( 0.1, 0.38, abs( dot( normalize( vSoft ), normalize( vViewPosition ) ) ) );
  #endif
  if ( diffuseColor.a < 0.03 ) discard;
  float grey;
  #ifdef CARDS
    strandNoise = tex.r - 0.5; hairDepth = clamp( tex.g * 1.55, 0.15, 1.5 ) * vFibre.z;
    float root = 1.0 - smoothstep( 0.0, 0.3, vFibre.x );
    hairDepth *= 1.0 - 0.32 * root;
    grey = step( 1.0 - hairGrey, fract( tex.r * 7.13 + vFibre.y * 3.7 ) );
    diffuseColor.rgb = mix( hairColor, dyeColor, dyed( vTone, vFibre.y, saturate( tex.r ) ) ) * hairDepth * ( 1.0 + strandNoise * 1.1 + ( vFibre.y - 0.5 ) * 0.4 ) * ( 1.0 + 0.22 * smoothstep( 0.45, 1.0, vFibre.x ) );
    strand = normalize( vStrand ); softN = normalize( vSoft );
    if ( petal ) { hairDepth = 0.7 * vFibre.z + 0.3; strandNoise = 0.0; grey = 0.0; diffuseColor.rgb = ( vMapUv.x < 1.5 ? mix( vec3( 0.62, 0.52, 0.26 ), vec3( 0.86, 0.83, 0.74 ), smoothstep( 0.0, 0.3, vFibre.x ) ) : vec3( 0.42, 0.012, 0.03 ) * ( 0.45 + 0.75 * vFibre.x ) ) * hairDepth; }
  #else
    vec2 fib = texture2D( strandMap, vMapUv ).rg;
    hairDepth = clamp( pow( fib.g * 2.0, 1.15 ), 0.2, 1.6 ); strandNoise = fib.r - 0.5;
    grey = step( 1.0 - hairGrey, fib.r );
    diffuseColor.rgb = mix( hairColor, dyeColor, dyed( saturate( ( dot( - vViewPosition - crown, down ) + 0.06 ) / 0.42 ), fract( floor( vMapUv.x * 40.0 ) * 0.618 ), fib.r ) ) * 0.85 * hairDepth * ( 1.0 + strandNoise * 0.9 );
    { vec3 away = - vViewPosition - crown, n = normalize( vNormal );
      vec3 d = normalize( away ) * 0.8 + down * smoothstep( 0.03, 0.14, length( away ) );
      strand = normalize( d - n * dot( d, n ) + 1e-4 ); softN = n * ( gl_FrontFacing ? 1.0 : - 1.0 ); }
  #endif
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.52, 0.51, 0.50 ) * hairDepth, grey * 0.85 );
`;
const DIFFUSE_END = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
const LIGHT = /* glsl */`
  { vec3 L = directLight.direction, V = geometryViewDir;
    float nl = dot( softN, L ), tl = dot( strand, L ), round = sqrt( max( 0.0, 1.0 - tl * tl ) );
    // light wraps round the head and a little of it comes through thin hair
    float wrap = saturate( ( nl + 0.3 ) / 1.3 );
    // dark hair swallows nearly all light that enters it: it shows by its shine, not as a brown surface
    float pale = smoothstep( 0.02, 0.2, dot( material.diffuseColor, vec3( 0.3, 0.6, 0.1 ) ) / max( hairDepth, 0.25 ) ), deep = mix( 1.0, mix( 0.2, 1.0, pale ), relight );
    reflectedLight.directDiffuse += directLight.color * diffuseBRDF * wrap * mix( 1.0, round, 0.65 ) * deep;
    vec3 h = normalize( L + V ); 
    #ifdef STRANDS
      float shift = strandNoise * 0.12 + ( vFibre.y - 0.5 ) * 0.16; // hairs of one lock shine together
    #else
      float shift = strandNoise * 0.42;
    #endif
   
    vec3 t1 = normalize( strand + softN * ( 0.09 + shift ) ), t2 = normalize( strand + softN * ( - 0.13 + shift ) );
    float lit = saturate( nl * 1.5 + 0.25 ) * hairShine * hairDepth * mix( 1.0, 0.46, relight ); // a strong lamp would turn black hair grey
    #ifdef STRANDS
      float sparkle = 0.72 + 0.56 * saturate( strandNoise + 0.5 );
    #else
      float sparkle = 0.45 + 1.1 * saturate( strandNoise + 0.5 );
    #endif
    reflectedLight.directSpecular += directLight.color * lit * ( mix( vec3( 0.030, 0.030, 0.031 ), vec3( 0.034, 0.030, 0.027 ), pale ) * sparkle * hairLobe( t1, h, 150.0 ) * 1.15 + ( hairColor * 0.45 + 0.002 ) * sparkle * hairLobe( t2, h, 32.0 ) );
    float through = pow( saturate( - dot( V, L ) ), 5.0 ) * round;
    reflectedLight.directSpecular += directLight.color * hairGlow * through * 0.35 * pale * min( hairDepth, 1.0 ); }
`;

export const DYES = ['none', 'highlights', 'ombre', 'balayage'];

// The same as dyed() above, for files.
function dyed(kind, amount, t, lock, hair) {
  const step = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k, part = (x) => x - Math.floor(x);
  if (kind === 1) return step(1.02 - 0.75 * amount, 1.12 - 0.75 * amount, part(lock * 7.7) * 0.7 + hair * 0.4) * step(0, 0.14, t) * 0.92;
  if (kind === 2) return step(mix(0.72, 0.08, amount), mix(1, 0.62, amount), t + (lock - 0.5) * 0.1);
  const from = mix(0.78, 0.12, amount) + 0.34 * (part(lock * 5.3) - 0.5);
  return step(from, from + 0.34, t) * mix(0.35, 1, step(0.2, 0.55, part(lock * 3.1) * 0.6 + hair * 0.4));
}

// Curly and coily hair scatters light, so it looks softer than straight hair.
export function hairMaterialFor(item, hex = 0x2b1c12, { shine = item.shine ?? 1, grey = 0, strands = false, spread = 1.5, thick = 1, dye = null, start = 1 } = {}) {
  const color = new THREE.Color();
  const uniforms = {
    crown: { value: new V3() }, down: { value: new V3(0, -1, 0) }, hairColor: { value: color }, hairGlow: { value: new THREE.Color() },
    hairShine: { value: shine }, hairGrey: { value: grey }, rootThin: { value: (item.short === false ? 0.03 : 0.16) * start }, hairStart: { value: start }, edge: { value: new THREE.Vector2(...(item.edge ?? [0.1, 0.62])) },
  };
  Object.assign(uniforms, { thick: { value: thick }, dyeColor: { value: new THREE.Color() }, dye: { value: new THREE.Vector2() } });
  if (!item.cards) uniforms.strandMap = { value: texture(item.strands, false) };
  // The strand picture of the generated styles holds numbers, not colours.
  const m = new THREE.MeshStandardMaterial({ map: texture(item.map, !item.cards), roughness: 0.7, side: THREE.DoubleSide, alphaTest: strands ? 0 : 0.35, ...COVERAGE });
  m.name = 'Hair';
  if (item.cards) m.defines.CARDS = '';
  if (strands) { m.defines.STRANDS = ''; uniforms.fine = { value: new THREE.Vector4(0.001, spread, 1, 0.004) }; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, SWAY, { relight: RELIGHT });
    let v = s.vertexShader, f = s.fragmentShader;
    v = v.replace('#include <common>', `#include <common>\n${VERT_HEAD}`);
    v = swap(v, '#include <begin_vertex>', HAIRS); if (strands) { v = swap(v, '#include <project_vertex>', THIN); }
    v = v.replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
      #ifdef CARDS
        vFibre = fibre; vTone = tone; vec3 sd = strandDir, sn = softNormal;
        #ifdef USE_SKINNING
          sd = ( skinMatrix * vec4( sd, 0.0 ) ).xyz; sn = ( skinMatrix * vec4( sn, 0.0 ) ).xyz;
        #endif
        vStrand = normalMatrix * sd; vSoft = normalMatrix * sn;
      #endif`);
    f = f.replace('#include <common>', `#include <common>\n${FRAG_HEAD}`);
    f = swap(f, '#include <map_fragment>', COLOR);
    f = swap(f, '#include <alphatest_fragment>', '');
    f = swap(f, '#include <normal_fragment_maps>', 'normal = softN;');
    f = swap(f, '#include <lights_physical_pars_fragment>', swap(swap(THREE.ShaderChunk.lights_physical_pars_fragment, DIFFUSE_END, LIGHT),
      'reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;', ''));
    f = swap(f, '#include <aomap_fragment>', `
      { float up = 0.6 + 0.4 * dot( softN, - down );
        reflectedLight.indirectDiffuse *= ( 0.3 + 0.75 * min( hairDepth, 1.0 ) ) * up;
        float band = sqrt( max( 0.0, 1.0 - pow2( dot( strand, normalize( geometryViewDir - down * 0.6 ) ) ) ) );
        reflectedLight.indirectSpecular *= 0.36 * hairShine * hairDepth * pow( band, 6.0 ) * ( 0.5 + strandNoise ); }`);
    s.vertexShader = v; s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `hairlook19${item.cards ? 'c' : 'm'}${strands ? 's' : ''}`;
  m.onBeforeRender = (renderer, scene, camera, geometry, mesh) => {
    const head = mesh.skeleton?.bones.find((b) => b.name === 'head');
    if (!head) return;
    if (strands) {
      const f = uniforms.fine.value; f.x = 2 / (camera.projectionMatrix.elements[5] * renderer.getDrawingBufferSize(SIZE).y);
      // seen from further off, hairs are finer than the picture: fewer are drawn, not paler ones
      const pixel = f.x * uniforms.crown.value.setFromMatrixPosition(head.matrixWorld).applyMatrix4(camera.matrixWorldInverse).length();
      geometry.instanceCount = Math.max(3, Math.round(geometry.userData.each * Math.min(1, 0.00029 / pixel) * (renderer.hairDetail ?? 1)));
    }
    uniforms.crown.value.set(0, 0.17, -0.015).applyMatrix4(head.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    uniforms.down.value.set(0, -1, 0).transformDirection(camera.matrixWorldInverse);
  };
  let under = 1, dim = 1, chosen = hex, second = dye;
  m.setColor = (h) => {
    chosen = h; color.set(h);
    // dark hair that a photo turned olive or grey-green is really black or brown
    if (color.r < 0.2 && color.b < color.g && color.g > color.r * 0.72 && color.g < color.r * 1.2) { const l = 0.21 * color.r + 0.72 * color.g + 0.07 * color.b, dark = l * Math.min(1, 0.2 + 0.012 / l); color.setRGB(dark * 1.32, dark * 0.94, dark * 0.68); }
    color.multiplyScalar(under);
    // even black hair is never a black hole
    color.r = Math.max(color.r, 0.0065); color.g = Math.max(color.g, 0.005); color.b = Math.max(color.b, 0.0042);
    if (second) uniforms.dyeColor.value.set(second.color).multiplyScalar(under);
    uniforms.hairGlow.value.copy(color).lerp(new THREE.Color(1, 0.62, 0.35), 0.12).multiplyScalar(0.9);
  };
  m.under = () => { dim = 0.35; uniforms.hairShine.value = shine * dim; under = 0.62; uniforms.edge.value.set(0.42, 0.95); m.setColor(chosen); };
  m.setGrey = (g) => { uniforms.hairGrey.value = g; };
  // The second colour: { kind, color, strength } or null.
  m.setDye = (d) => { second = d && DYES.includes(d.kind) && d.color ? d : null; uniforms.dye.value.set(second ? DYES.indexOf(second.kind) : 0, second?.strength ?? 0.5); if (second) uniforms.dyeColor.value.set(second.color).multiplyScalar(under); };
  m.setShine = (s) => { shine = s; uniforms.hairShine.value = s * dim; };
  m.setThick = (t) => { uniforms.thick.value = t; };
  m.setColor(hex); m.setDye(dye);
  m.userData.plain = () => plain(m, item, color, second && { color: uniforms.dyeColor.value, kind: uniforms.dye.value.x, amount: uniforms.dye.value.y });
  return m;
}

// An ordinary material with the colour painted in, for .glb files. A second colour goes into the colours of the points.
function plain(m, item, color, dye) {
  const geo = m.userData.geometry;
  if (geo) {
    geo.deleteAttribute('color');
    if (dye && dye.kind !== 1) {
      const n = geo.attributes.position.count, C = new Float32Array(n * 3), U = geo.attributes.uv, F = geo.attributes.fibre, T = geo.attributes.tone, P = geo.attributes.position, top = ['r', 'g', 'b'].map((k) => Math.max(color[k], dye.color[k]));
      let high = -9; for (let i = 0; i < n; i++) high = Math.max(high, P.getY(i));
      for (let i = 0; i < n; i++) {
        const lock = F ? F.getY(i) : (Math.floor(U.getX(i) * 40) * 0.618) % 1, k = dyed(dye.kind, dye.amount, T ? T.getX(i) : Math.min(1, Math.max(0, (high - P.getY(i) - 0.03) / 0.42)), lock, 0.5), petal = U.getX(i) > 1;
        ['r', 'g', 'b'].forEach((c, j) => { C[i * 3 + j] = petal ? 1 : (color[c] + (dye.color[c] - color[c]) * k) / top[j]; });
      }
      geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); color = { r: top[0], g: top[1], b: top[2] };
    }
  }
  const out = new THREE.MeshStandardMaterial({ name: 'Hair', roughness: 0.6, side: THREE.DoubleSide, alphaTest: 0.4, map: m.map });
  const streaks = dye?.kind === 1 ? 1 - 0.62 * dye.amount : 2; // highlights are painted hair by hair
  out.vertexColors = !!(geo && dye && dye.kind !== 1);
  const image = m.map?.image;
  if (!image?.width) return out;
  const w = image.width, h = image.height;
  const read = (img) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); return [c, g, g.getImageData(0, 0, w, h)]; };
  const [canvas, g, data] = read(image), D = data.data;
  const side = item.cards ? null : m.userData.strands?.image ?? texture(item.strands, false).image, F = side?.width ? read(side)[2].data : null;
  const back = (x) => { const c = Math.min(1, Math.max(0, x)); return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055); };
  for (let i = 0; i < D.length; i += 4) {
    const a = item.cards || !F ? D : F, k = item.cards ? Math.max(0.15, (a[i + 1] / 255) * 1.55) * (1 + (a[i] / 255 - 0.5) * 0.75) : Math.min(1.6, Math.max(0.2, ((a[i + 1] / 255) * 2) ** 1.15)) * (0.55 + (a[i] / 255) * 0.9) * 0.85;
    const c = a[i] / 255 > streaks ? dye.color : color;
    D[i] = back(c.r * k); D[i + 1] = back(c.g * k); D[i + 2] = back(c.b * k);
  }
  g.putImageData(data, 0, 0);
  let sheet = canvas;
  if (item.flowers) { // petals beside the hair, half of them white and half red
    sheet = Object.assign(document.createElement('canvas'), { width: w * 2, height: h }); const c = sheet.getContext('2d'), side = c.createImageData(w, h), Q = side.data; c.drawImage(canvas, 0, 0);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const red = x >= w / 2, a = ((x / w * 2) % 1 - 0.5) / 0.48, t = y / h, k = Math.min(1, t / 0.3), p = red ? [0.42, 0.012, 0.03].map((q) => q * (0.45 + 0.75 * t)) : [0.62 + 0.24 * k, 0.52 + 0.31 * k, 0.26 + 0.48 * k];
      for (let j = 0; j < 3; j++) Q[i + j] = back(p[j]);
      Q[i + 3] = 255 * Math.min(1, Math.max(0, 2 * (1 - a * a - Math.abs(2 * t - 0.95) ** 5)));
    }
    c.putImageData(side, w, 0);
  }
  out.map = new THREE.CanvasTexture(sheet); if (sheet !== canvas) out.map.repeat.set(0.5, 1); out.map.colorSpace = THREE.SRGBColorSpace; out.map.flipY = m.map.flipY;
  out.map.wrapS = m.map.wrapS; out.map.wrapT = m.map.wrapT;
  return out;
}
