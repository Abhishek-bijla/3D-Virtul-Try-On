// Paints the skin of the whole body: a base for the sex and age, toned to one colour,
// with the photos of the face laid over it.
import { ownBrows } from './brows.js';
import { loadBytes } from './net.js';
const REGION = { x: 0.6, y: 0.14, w: 0.4, h: 0.74 }; // where the head sits in the skin map, from the top left
const LOW = { w: 256, h: 474 };
const MID = 0.5168; // the middle of the face in the skin map, from the top. The face lies on its side there.
// The outline of the lips in the skin map.
const LIP_RING = [[0.9077, 0.5371], [0.903, 0.535], [0.8992, 0.5314], [0.8963, 0.5273], [0.8952, 0.5212], [0.8969, 0.5168], [0.8948, 0.5114], [0.8955, 0.5061], [0.8987, 0.5023], [0.9034, 0.4987], [0.9083, 0.4956], [0.9131, 0.4977], [0.9178, 0.5008], [0.9217, 0.505], [0.9244, 0.513], [0.9242, 0.5168], [0.9244, 0.5206], [0.9232, 0.5262], [0.9171, 0.5323], [0.9141, 0.5348]];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

const COLOUR = `
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 srgb(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}`;

const QUAD = `#version 300 es
in vec2 p; out vec2 at; void main(){at=p; gl_Position=vec4(p*2.-1.,0.,1.);}`;

const BASE = `#version 300 es
precision highp float; in vec2 at; out vec4 o; uniform sampler2D a,b,c,d; uniform vec4 mixing; uniform vec3 tone,want; uniform float grain; uniform sampler2D near; uniform vec4 region; ${COLOUR}
float hash(vec2 q){vec3 r=fract(vec3(q.xyx)*.1031);r+=dot(r,r.yzx+33.33);return fract((r.x+r.y)*r.z);}
float soft(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec3 k=lin(texture(a,at).rgb)*mixing.x+lin(texture(b,at).rgb)*mixing.y+lin(texture(c,at).rgb)*mixing.z+lin(texture(d,at).rgb)*mixing.w;
  vec2 q=at*4096.;
  float n=(soft(q/2.3)-.5)*.6+(soft(q/6.+9.)-.5)*.5+(soft(q/90.+3.)-.5)*.5; // fine grain where the map has none
  vec2 r=(at-region.xy)/region.zw, e=step(vec2(0.),r)*step(r,vec2(1.));
  k*=tone; k=mix(k,want*dot(k,vec3(.2126,.7152,.0722))/dot(want,vec3(.2126,.7152,.0722)),.45); // the maps carry violet and yellow patches of their own
  o=vec4(srgb(k*exp(texture(near,r).rgb*e.x*e.y)*(1.+n*grain)),1.);
}`;

// Draws the head flat, as it lies in the skin map.
const FLAT = `#version 300 es
in vec2 skin; in vec2 uv0,uv1,uv2; in vec3 seen,light; uniform vec4 region; out vec2 at,p0,p1,p2; out vec3 w,lit;
void main(){at=(skin-region.xy)/region.zw; p0=uv0;p1=uv1;p2=uv2; w=seen; lit=light; gl_Position=vec4(at*2.-1.,0.,1.);}`;

const LOOK = `#version 300 es
precision highp float; in vec2 at,p0,p1,p2; in vec3 w,lit; out vec4 o; uniform sampler2D photo,mask; uniform int view,what; ${COLOUR}
void main(){vec2 p=view==0?p0:view==1?p1:p2; float s=view==0?w.x:view==1?w.y:w.z; vec2 e=step(vec2(0.),p)*step(p,vec2(1.));
  if(what==2){float l=view==0?lit.x:view==1?lit.y:lit.z;o=vec4(vec3(log(max(l,.05))/6.+.5),1.);return;}
  float m=s*texture(mask,p).r*e.x*e.y; o=what==0?vec4(texture(photo,p).rgb,1.):vec4(m,m,m,1.);}`;

const FACE = `#version 300 es
precision highp float; in vec2 at,p0,p1,p2; in vec3 w; out vec4 o; uniform sampler2D photo0,photo1,photo2,gain0,gain1,gain2; ${COLOUR}
void main(){
  vec4 g0=texture(gain0,at),g1=texture(gain1,at),g2=texture(gain2,at);
  vec3 k=vec3(g0.a,g1.a,g2.a); float t=k.x+k.y+k.z; float alpha=clamp(t,0.,1.); if(alpha<.003)discard;
  k=k*k*k; k/=max(k.x+k.y+k.z,1e-6);
  vec3 c=vec3(0.);
  if(k.x>.003)c+=k.x*lin(texture(photo0,p0).rgb)*exp(g0.rgb);
  if(k.y>.003)c+=k.y*lin(texture(photo1,p1).rgb)*exp(g1.rgb);
  if(k.z>.003)c+=k.z*lin(texture(photo2,p2).rgb)*exp(g2.rgb);
  o=vec4(srgb(c)*alpha,alpha);
}`;

export class SkinPainter {
  // assets comes from loadHumanAssets(). The returned canvas is reused by every paint() call.
  constructor(assets, renderer = null) {
    this.assets = assets;
    const limit = renderer?.capabilities?.maxTextureSize || 4096;
    this.size = Math.min(4096, limit);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = this.size;
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true });
    if (!gl) throw new Error('This browser has no WebGL 2.');
    this.programs = {};
    this.maps = new Map();
    this.layer = null;
    this.buildHead();
  }

  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.maps.clear(); this.layer = null; }

  program(name, vs, fs) {
    if (this.programs[name]) return this.programs[name];
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    ['p', 'skin', 'uv0', 'uv1', 'uv2', 'seen', 'light'].forEach((n, i) => gl.bindAttribLocation(p, n === 'p' ? 0 : i, n));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return (this.programs[name] = p);
  }

  buildHead() {
    const g = this.assets.body.get, uv = g('skinUv'), tri = g('skinTri');
    const inside = (i) => { const x = uv[i * 2], y = 1 - uv[i * 2 + 1]; return x > REGION.x && y > REGION.y && y < REGION.y + REGION.h; };
    const keep = [];
    for (let t = 0; t < tri.length; t += 3) if (inside(tri[t]) && inside(tri[t + 1]) && inside(tri[t + 2])) keep.push(tri[t], tri[t + 1], tri[t + 2]);
    this.headIndex = new Uint32Array(keep); this.skinUv = uv; this.skinVertex = g('skinVertex');
    const gl = this.gl;
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.index = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.headIndex, gl.STATIC_DRAW);
    this.vertices = gl.createBuffer();
  }

  texture(source, { mip = true, float = null } = {}) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (float) gl.texImage2D(gl.TEXTURE_2D, 0, float.data.length === float.w * float.h ? gl.R16F : gl.RGBA16F, float.w, float.h, 0, float.data.length === float.w * float.h ? gl.RED : gl.RGBA, gl.FLOAT, float.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  async skinMap(key) {
    if (!this.maps.has(key)) this.maps.set(key, (async () => {
      const url = new URL(`assets/${this.assets.skins[key]}`, import.meta.url);
      const image = await createImageBitmap(new Blob([await loadBytes(url)]), { colorSpaceConversion: 'none' });
      // The colour of this map over the head region, small, for matching.
      const c = document.createElement('canvas'); c.width = LOW.w; c.height = LOW.h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(image, REGION.x * image.width, REGION.y * image.height, REGION.w * image.width, REGION.h * image.height, 0, 0, LOW.w, LOW.h);
      const d = g.getImageData(0, 0, LOW.w, LOW.h).data, low = new Float32Array(LOW.w * LOW.h * 3);
      for (let i = 0; i < LOW.w * LOW.h; i++) for (let k = 0; k < 3; k++) low[i * 3 + k] = toLinear(d[i * 4 + k] / 255);
      // The plain skin of the cheeks and forehead sets the tone of the map.
      const tone = [0, 0, 0]; let n = 0;
      for (const [x, y] of [[0.885, 0.44], [0.885, 0.6], [0.79, 0.52]]) for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) {
        const i = (Math.round((y - REGION.y) / REGION.h * LOW.h) + a) * LOW.w + Math.round((x - REGION.x) / REGION.w * LOW.w) + b;
        for (let k = 0; k < 3; k++) tone[k] += low[i * 3 + k]; n++;
      }
      return { texture: this.texture(image), low, tone: tone.map((v) => v / n) };
    })());
    return this.maps.get(key);
  }

  // Takes the layer made by the face scanner, or null for a plain skin.
  setLayer(layer) {
    const gl = this.gl;
    if (this.layer) for (const v of this.layer.views) { gl.deleteTexture(v.photo); gl.deleteTexture(v.mask); if (v.gain) gl.deleteTexture(v.gain); }
    this.layer = null;
    if (!layer?.views?.length) return;
    const views = layer.views.slice(0, 3), n = this.skinVertex.length, data = new Float32Array(n * 14);
    for (let i = 0; i < n; i++) {
      const v = this.skinVertex[i], o = i * 14;
      data[o] = this.skinUv[i * 2]; data[o + 1] = 1 - this.skinUv[i * 2 + 1];
      views.forEach((w, k) => { data[o + 2 + k * 2] = w.uv[v * 2]; data[o + 3 + k * 2] = w.uv[v * 2 + 1]; data[o + 8 + k] = w.weight[v]; data[o + 11 + k] = w.light?.[v] ?? 1; });
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.layer = { tone: layer.tone, soft: layer.soft ?? 1, views: views.map((v) => ({ photo: this.texture(v.image), mask: this.texture(null, { mip: false, float: v.mask }) })) };
    this.measure();
  }

  drawHead(program, uniforms) {
    const gl = this.gl;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index);
    [[1, 2, 0], [2, 2, 2], [3, 2, 4], [4, 2, 6], [5, 3, 8], [6, 3, 11]].forEach(([loc, size, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 56, off * 4); });
    gl.disableVertexAttribArray(0);
    gl.uniform4f(gl.getUniformLocation(program, 'region'), REGION.x, REGION.y, REGION.w, REGION.h);
    this.bind(program, uniforms);
    gl.drawElements(gl.TRIANGLES, this.headIndex.length, gl.UNSIGNED_INT, 0);
    [1, 2, 3, 4, 5, 6].forEach((l) => gl.disableVertexAttribArray(l));
  }

  bind(program, uniforms) {
    const gl = this.gl; let unit = 0;
    for (const [name, v] of Object.entries(uniforms)) {
      const at = gl.getUniformLocation(program, name);
      if (v instanceof WebGLTexture) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(at, unit++); }
      else if (Array.isArray(v)) gl[`uniform${v.length}fv`](at, v);
      else if (name === 'view' || name === 'what') gl.uniform1i(at, v);
      else gl.uniform1f(at, v);
    }
  }

  // Reads each photo as it falls on the skin map, small, to work out light and colour.
  measure() {
    const gl = this.gl, { w, h } = LOW, N = w * h;
    const target = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, target); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.viewport(0, 0, w, h); gl.disable(gl.BLEND);
    const look = this.program('look', FLAT, LOOK), px = new Uint8Array(N * 4);
    this.layer.views.forEach((v, i) => {
      const read = (what) => { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); this.drawHead(look, { photo: v.photo, mask: v.mask, view: i, what }); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      read(0); v.log = new Float32Array(N * 3); for (let k = 0; k < N; k++) for (let c = 0; c < 3; c++) v.log[k * 3 + c] = Math.log(Math.max(0.004, toLinear(px[k * 4 + c] / 255)));
      read(2); v.lit = new Float32Array(N); for (let k = 0; k < N; k++) v.lit[k] = (px[k * 4] / 255 - 0.5) * 6;
      v.lit = blur(v.lit, w, h, 2, 1); for (let k = 0; k < N; k++) for (let c = 0; c < 3; c++) v.log[k * 3 + c] -= v.lit[k];
      read(1); v.see = new Float32Array(N); for (let k = 0; k < N; k++) v.see[k] = px[k * 4] / 255;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(target);
    // Broad light and colour of each view, without features.
    const { views } = this.layer;
    for (const v of views) {
      const plain = v.see.map((s) => s * s);
      v.low = spreadOut(v.log, plain, w, h, 10);
      const raw = Float32Array.from(v.log); for (let k = 0; k < N; k++) for (let c = 0; c < 3; c++) raw[k * 3 + c] += v.lit[k];
      v.raw = raw; v.rawLow = spreadOut(raw, plain, w, h, 10);
    }
    this.layer.own = this.ownLight(views, w, h);
    // One broad tone for all views together: each view first takes the overall level of the front view.
    const mean = (v) => { const s = [0, 0, 0]; let n = 0; for (let k = 0; k < N; k++) { const q = v.see[k]; if (q < 0.3) continue; n += q; for (let c = 0; c < 3; c++) s[c] += q * v.log[k * 3 + c]; } return s.map((x) => x / Math.max(n, 1e-6)); };
    const all = new Float32Array(N * 3), sum = new Float32Array(N);
    views.forEach((v, i) => { const m = mean(v); for (let k = 0; k < N; k++) { const q = v.see[k] ** 2 * (i ? 0.6 : 1); if (!q) continue; sum[k] += q; for (let c = 0; c < 3; c++) all[k * 3 + c] += q * (v.log[k * 3 + c] - m[c]); } });
    for (let k = 0; k < N; k++) if (sum[k]) for (let c = 0; c < 3; c++) all[k * 3 + c] /= sum[k];
    const even = spreadOut(all, sum, w, h, 10);
    // The two halves of a face have the same colour, so their average removes a lamp on one side.
    const mid = (MID - REGION.y) / REGION.h * h, flip = new Float32Array(N * 3);
    for (let y = 0; y < h; y++) { const o = clamp(Math.round(2 * mid - y), 0, h - 1); for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) flip[(y * w + x) * 3 + c] = (even[(y * w + x) * 3 + c] + even[(o * w + x) * 3 + c]) / 2; }
    this.layer.even = flip;
    // Feathered edge, in from where the photos stop.
    for (const v of views) {
      // The front photo also fills the lines between the lips, the eyelids and the nostrils.
      const front = v === views[0], fill = front ? 6 : 0;
      let edge = v.see.map((s) => smooth(0.12, 0.6, s));
      // Not under the chin, where the gap can hold a collar.
      if (fill) { const raw = edge, chin = Math.round((0.945 - REGION.x) / REGION.w * w); edge = shrink(raw.map((s) => 1 - s), w, h, fill).map((s, k) => (k % w > chin ? raw[k] : 1 - s)); }
      edge = shrink(edge, w, h, 3 + fill); edge = blur(edge, w, h, 4, 1); edge = blur(edge, w, h, 3, 1);
      v.edge = edge.map((s, k) => smooth(0.05, 0.95, s) * (front ? 1 : smooth(0.02, 0.25, v.see[k])));
    }
  }

  // The face as the camera saw it, light and all, with the side photos brought to the light of the front one.
  // Values are relative to the plain skin of the cheeks and forehead.
  ownLight(views, w, h) {
    const N = w * h, sum = new Float32Array(N), all = new Float32Array(N * 3), front = views[0];
    views.forEach((v, i) => {
      const off = [0, 0, 0]; let n = 0;
      if (i) { for (let k = 0; k < N; k++) { const q = Math.min(v.see[k], front.see[k]); if (q < 0.35) continue; n += q; for (let c = 0; c < 3; c++) off[c] += q * (v.rawLow[k * 3 + c] - front.rawLow[k * 3 + c]); } }
      for (let k = 0; k < N; k++) { const q = (v.see[k] ** 2) * (i ? 0.5 : 1); if (!q) continue; sum[k] += q; for (let c = 0; c < 3; c++) all[k * 3 + c] += q * (v.raw[k * 3 + c] - (n ? off[c] / n : 0)); }
    });
    for (let k = 0; k < N; k++) if (sum[k]) for (let c = 0; c < 3; c++) all[k * 3 + c] /= sum[k];
    const own = spreadOut(all, sum, w, h, 10);
    // A lamp on one side is evened out by half, as the person can be turned to any side here.
    const mid = (MID - REGION.y) / REGION.h * h, out = new Float32Array(N * 3);
    for (let y = 0; y < h; y++) { const o = clamp(Math.round(2 * mid - y), 0, h - 1); for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] = own[(y * w + x) * 3 + c] * 0.65 + own[(o * w + x) * 3 + c] * 0.35; }
    const tone = this.layer.tone.map((v) => Math.log(Math.max(v, 0.004)));
    for (let k = 0; k < N; k++) for (let c = 0; c < 3; c++) out[k * 3 + c] -= tone[c];
    // The same without its colors, for the skin beyond the photo: there the color comes from hair and walls next to the face.
    this.layer.shade = new Float32Array(N * 3);
    for (let k = 0; k < N; k++) { const l = 0.3 * out[k * 3] + 0.6 * out[k * 3 + 1] + 0.1 * out[k * 3 + 2]; for (let c = 0; c < 3; c++) this.layer.shade[k * 3 + c] = clamp(l, -0.3, 0.3) + clamp(out[k * 3 + c] - l, -0.1, 0.1) * 0.25; }
    return out;
  }

  // Where the finished skin is the photo itself, for the material: a small grey picture of the head region.
  photoMask() {
    if (!this.layer) return null;
    const { w, h } = LOW, c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'), d = g.createImageData(w, h);
    let all = new Float32Array(w * h);
    for (const v of this.layer.views) for (let k = 0; k < all.length; k++) all[k] = Math.min(1, all[k] + v.edge[k]);
    all = blur(shrink(all, w, h, 3), w, h, 3, 1);
    for (let k = 0; k < all.length; k++) { d.data[k * 4] = d.data[k * 4 + 2] = 255 * all[k]; d.data[k * 4 + 1] = 255 * this.layer.soft; d.data[k * 4 + 3] = 255; }
    g.putImageData(d, 0, 0);
    return c;
  }

  async paint({ gender = 0.5, age = 28, skinColor = '#c99a80' } = {}) {
    const n = parseInt(skinColor.slice(1), 16), want = [n >> 16, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255));
    const ages = [['young', 25], ['middleage', 50], ['old', 75]];
    const a = clamp(age, 25, 75), hi = a <= 50 ? 1 : 2, t = (a - ages[hi - 1][1]) / 25;
    const parts = [];
    for (const [sex, g] of [['female', 1 - gender], ['male', gender]]) for (const [name, u] of [[ages[hi - 1][0], 1 - t], [ages[hi][0], t]]) if (g * u > 0.02) parts.push([`${sex}-${name}`, g * u]);
    // Among the three tones of base map, the one closest in brightness needs the least recolouring.
    const tones = await Promise.all(['caucasian', 'asian', 'african'].map((r) => this.skinMap(`${parts[0][0]}-${r}`)));
    const off = tones.map((m) => Math.abs(Math.log(luminance(m.tone) / luminance(want))));
    const pick = ['caucasian', 'asian', 'african'][off.indexOf(Math.min(...off))];
    const maps = await Promise.all(parts.map(([k]) => this.skinMap(`${k}-${pick}`)));
    const total = parts.reduce((s, p) => s + p[1], 0), share = parts.map((p) => p[1] / total);
    const tone = [0, 1, 2].map((c) => want[c] / Math.max(0.01, maps.reduce((s, m, i) => s + m.tone[c] * share[i], 0)));

    const gl = this.gl, S = this.size;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); gl.viewport(0, 0, S, S);
    const base = this.program('base', QUAD.replace('at=p;', 'at=vec2(p.x,1.-p.y);'), BASE);
    gl.useProgram(base); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = (i) => (maps[i] || maps[0]).texture;
    if (!this.none) this.none = this.texture(null, { mip: false, float: { w: 1, h: 1, data: new Float32Array(4) } });
    const N = LOW.w * LOW.h, wantLog = want.map((v) => Math.log(v)); let baseLow = null, near = null;
    if (this.layer) {
      const low = new Float32Array(N * 3), ones = new Float32Array(N).fill(1);
      for (let k = 0; k < N; k++) for (let c = 0; c < 3; c++) { let s = 0; maps.forEach((m, i) => { s += m.low[k * 3 + c] * share[i]; }); low[k * 3 + c] = Math.log(Math.max(0.002, s * tone[c])); }
      baseLow = spreadOut(low, ones, LOW.w, LOW.h, 10);
      // Around the photo, the painted skin takes on its tone and lets go of it slowly.
      let all = new Float32Array(N); for (const v of this.layer.views) for (let k = 0; k < N; k++) all[k] = Math.min(1, all[k] + v.edge[k]);
      const wide = blur(all, LOW.w, LOW.h, 14, 1), data = new Float32Array(N * 4);
      for (let k = 0; k < N; k++) { const q = smooth(0.0, 0.3, wide[k]); for (let c = 0; c < 3; c++) data[k * 4 + c] = q * clamp(wantLog[c] + this.layer.shade[k * 3 + c] - baseLow[k * 3 + c], -1, 1); }
      near = this.texture(null, { mip: false, float: { w: LOW.w, h: LOW.h, data } });
    }
    this.bind(base, { a: tex(0), b: tex(1), c: tex(2), d: tex(3), mixing: [0, 1, 2, 3].map((i) => share[i] || 0), tone, want, grain: 0.1, near: near || this.none, region: [REGION.x, REGION.y, REGION.w, REGION.h] });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (near) gl.deleteTexture(near);

    if (this.layer) {
      const { views, own } = this.layer, { w, h } = LOW;
      const around = baseLow.map((v, i) => v + 0.7 * (wantLog[i % 3] + this.layer.shade[i] - v)); // what the painted skin becomes at the edge
      let keep = new Float32Array(N); for (const v of views) for (let k = 0; k < N; k++) keep[k] = Math.min(1, keep[k] + v.edge[k]);
      keep = blur(shrink(keep, w, h, 6), w, h, 5, 1).map((s) => 0.2 + 0.8 * smooth(0.1, 0.95, s));
      views.forEach((v) => {
        const data = new Float32Array(N * 4);
        for (let k = 0; k < N; k++) {
          for (let c = 0; c < 3; c++) {
            const mine = wantLog[c] + clamp(own[k * 3 + c], -1.6, 0.9);
            const goal = mine * keep[k] + around[k * 3 + c] * (1 - keep[k]);
            data[k * 4 + c] = clamp(goal - v.low[k * 3 + c] - v.lit[k], -3, 3);
          }
          data[k * 4 + 3] = v.edge[k];
        }
        if (v.gain) gl.deleteTexture(v.gain);
        v.gain = this.texture(null, { mip: false, float: { w, h, data } });
      });
      const at = (i) => views[i] || null;
      const y = Math.round((1 - REGION.y - REGION.h) * S);
      // the canvas has its first row at the top, so the region is drawn upside down
      gl.viewport(Math.round(REGION.x * S), y, Math.round(REGION.w * S), Math.round(REGION.h * S));
      const up = this.program('faceUp', FLAT.replace('gl_Position=vec4(at*2.-1.,0.,1.)', 'gl_Position=vec4(at.x*2.-1.,1.-at.y*2.,0.,1.)'), FACE);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const u = {}; for (let i = 0; i < 3; i++) { u[`photo${i}`] = at(i)?.photo || this.none; u[`gain${i}`] = at(i)?.gain || this.none; }
      this.drawHead(up, u);
      gl.disable(gl.BLEND);
    }
    gl.flush();
    return this.canvas;
  }
}

// A wide blur of one or more channels.
function blur(a, w, h, r, channels) {
  let src = a, out;
  for (let pass = 0; pass < 3; pass++) for (const across of [true, false]) {
    out = new Float32Array(src.length);
    const n = across ? w : h, lines = across ? h : w, step = (across ? 1 : w) * channels, line = (across ? w : 1) * channels;
    for (let l = 0; l < lines; l++) for (let c = 0; c < channels; c++) {
      const o = l * line + c; let s = 0;
      for (let k = -r; k <= r; k++) s += src[o + clamp(k, 0, n - 1) * step];
      for (let i = 0; i < n; i++) { out[o + i * step] = s / (2 * r + 1); s += src[o + Math.min(n - 1, i + r + 1) * step] - src[o + Math.max(0, i - r) * step]; }
    }
    src = out;
  }
  return out;
}

// Blurs only what is known and carries it smoothly into what is not.
function spreadOut(a, weight, w, h, r) {
  const N = w * h, out = new Float32Array(N * 3), done = new Float32Array(N);
  for (const [radius, trust] of [[r, 1], [r * 3, 0.02], [r * 8, 0.0004]]) {
    const v = new Float32Array(N * 3); for (let k = 0; k < N; k++) for (let c = 0; c < 3; c++) v[k * 3 + c] = a[k * 3 + c] * weight[k];
    const s = blur(v, w, h, radius, 3), q = blur(weight, w, h, radius, 1);
    for (let k = 0; k < N; k++) { const u = Math.max(0, q[k]) * trust; if (u < 1e-7) continue; done[k] += u; for (let c = 0; c < 3; c++) out[k * 3 + c] += s[k * 3 + c] * trust; }
  }
  for (let k = 0; k < N; k++) if (done[k]) for (let c = 0; c < 3; c++) out[k * 3 + c] /= done[k];
  return out;
}

function shrink(m, w, h, r) {
  let a = m;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(a.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 1; for (let k = -r; k <= r; k++) v = Math.min(v, a[clamp(y + dy * k, 0, h - 1) * w + clamp(x + dx * k, 0, w - 1)]); b[y * w + x] = v; }
    a = b;
  }
  return a;
}

// Photos bring their own lamp along: glare on the cheeks, a blue forehead, a yellow chin. This takes that out of a finished
// skin picture and leaves pores, moles, beard, brows and lips as they are. mask is the picture made by photoMask().
const SHADE = { lift: 0.45, hue: 0.85 };
const CALM = 0.85;
export function evenSkin(canvas, mask, soft = mask?.getContext('2d').getImageData(0, 0, 1, 1).data[1] / 255, smile = 0) {
  if (!mask) return canvas;
  const S = canvas.width, X = Math.round(REGION.x * S), Y = Math.round(REGION.y * S), W = Math.min(S - X, Math.round(REGION.w * S)), H = Math.round(REGION.h * S);
  const { w, h } = LOW, N = w * h, g = canvas.getContext('2d', { willReadFrequently: true });
  const small = (img, ...from) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), q = c.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(img, ...from, 0, 0, w, h); return q.getImageData(0, 0, w, h).data; };
  const px = small(canvas, X, Y, W, H), mk = small(mask, 0, 0, mask.width, mask.height), log = new Float32Array(N * 3), lum = new Float32Array(N), here = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    here[k] = mk[k * 4] / 255;
    for (let c = 0; c < 3; c++) log[k * 3 + c] = Math.log(Math.max(0.004, toLinear(px[k * 4 + c] / 255)));
    lum[k] = Math.log(luminance([0, 1, 2].map((c) => Math.exp(log[k * 3 + c]))));
  }
  const some = []; for (let k = 0; k < N; k += 3) if (here[k] > 0.8) some.push(k);
  if (some.length < 200) return canvas;
  const at = (list, q) => list.sort((a, b) => a - b)[Math.floor(list.length * q)];
  // the level of plain skin; much darker spots are hair, lips and nostrils, much brighter ones are glare
  const level = at(some.map((k) => lum[k]), 0.5), plain = new Float32Array(N);
  const spot = (k, cx, cy, rx, ry) => { const x = ((k % w) + 0.5) / w * REGION.w + REGION.x, y = ((k / w | 0) + 0.5) / h * REGION.h + REGION.y; return Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2); };
  const lip = (() => {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), q = c.getContext('2d', { willReadFrequently: true });
    q.fillStyle = q.strokeStyle = '#fff'; q.lineWidth = 1; q.beginPath(); LIP_RING.forEach(([x, y]) => q.lineTo((x - REGION.x) / REGION.w * w, (y - REGION.y) / REGION.h * h)); q.closePath(); q.fill(); q.stroke();
    const d = q.getImageData(0, 0, w, h).data; return blur(Float32Array.from({ length: N }, (_, k) => d[k * 4] / 255), w, h, 1, 1);
  })();
  for (let k = 0; k < N; k++) {
    const d = lum[k] - level;
    plain[k] = here[k] * (1 - lip[k]) * smooth(-0.75, -0.25, d) * (1 - 0.85 * smooth(0.25, 0.7, d)) + 1e-4;
  }
  const tone = [0, 1, 2].map((c) => at(some.filter((k) => plain[k] > 0.5).map((k) => log[k * 3 + c]), 0.5));
  if (tone.some((v) => !Number.isFinite(v))) return canvas;
  const wide = spreadOut(log, plain, w, h, 12), near = spreadOut(log, plain, w, h, 4), toneL = luminance(tone.map(Math.exp));
  // gain: what each place needs to come to the tone of the face, with a third of its own light left for shape
  const gain = new Float32Array(N * 3), ref = new Float32Array(N * 3);
  for (let k = 0; k < N; k++) {
    const m = [0, 1, 2].map((c) => wide[k * 3 + c] * 0.6 + near[k * 3 + c] * 0.4), l = Math.log(luminance(m.map(Math.exp)) / toneL);
    // a dark forehead is the shadow of a fringe, which the twin may not have
    const brow = smooth(0.822, 0.806, ((k % w) + 0.5) / w * REGION.w + REGION.x), keep = l * (l > 0 ? 0.25 : 0.55 - 0.45 * brow);
    for (let c = 0; c < 3; c++) {
      const hue = m[c] - tone[c] - l; // color that differs from the face as a whole
      gain[k * 3 + c] = here[k] * clamp(-(l - keep) * (1 - 0.35 * lip[k]) - hue * 0.8 * (1 - 0.72 * lip[k]), -1, 1);
      ref[k * 3 + c] = tone[c] + keep + hue * 0.2;
    }
  }
  const data = g.getImageData(X, Y, W, H), D = data.data, table = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255)), out = new Uint8ClampedArray(4097);
  for (let i = 0; i < 4097; i++) { const v = i / 4096; out[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }
  // blood near the surface: cheeks, nose tip and lips are a little redder than the rest
  for (let k = 0; k < N; k++) {
    const f = Math.min(1, spot(k, 0.878, MID - 0.053, 0.016, 0.026) + spot(k, 0.878, MID + 0.053, 0.016, 0.026) + 0.8 * spot(k, 0.868, MID, 0.013, 0.012)) * here[k], q = Math.min(1, lip[k]) * here[k];
    [[0.035, 0], [-0.035, 0], [-0.02, 0]].forEach(([a, b], c) => { gain[k * 3 + c] += a * f + b * q; ref[k * 3 + c] += a * f; });
  }
  const gE = new Float32Array(N * 3), rE = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) { gE[i] = Math.exp(gain[i]); rE[i] = Math.exp(ref[i]); }
  // is there a beard at all? Then the whole place is dark, and not only the folds beside a smile
  // both sides have to be dark: one alone is the shadow of the nose, or a fold
  const dim = (x0, x1, d0, d1, lo, hi) => { const t = [0, 0], n = [0, 0]; for (let k = 0; k < N; k++) { const x = ((k % w) + 0.5) / w * REGION.w + REGION.x, y = ((k / w | 0) + 0.5) / h * REGION.h + REGION.y - MID, d = Math.abs(y); if (x > x0 && x < x1 && d < d1 && d > d0) { t[+(y > 0)] += level - lum[k]; n[+(y > 0)]++; } } return smooth(lo, hi, Math.min(t[0] / Math.max(n[0], 1), t[1] / Math.max(n[1], 1))); };
  const above = dim(0.8885, 0.8965, 0.006, 0.02, 0.36, 0.56), below = dim(0.929, 0.94, 0.012, 0.034, 0.14, 0.26);
  // where a moustache and a beard grow, without the lips
  const hairy = new Float32Array(N);
  for (let k = 0; k < N; k++) { const x = ((k % w) + 0.5) / w * REGION.w + REGION.x, d = Math.abs(((k / w | 0) + 0.5) / h * REGION.h + REGION.y - MID); hairy[k] = (above * smooth(0.8835, 0.8885, x) * smooth(0.903, 0.896, x) * smooth(0.05, 0.036, d) + below * smooth(0.92, 0.927, x) * smooth(0.975, 0.965, x) * smooth(0.08, 0.05, d)) * (1 - lip[k]); }
  // fine lines that run down the face, a little askew. The face lies on its side in this picture.
  const one = (i) => { const q = Math.sin(i * 127.1) * 43758.5453; return q - Math.floor(q); }, unit4 = 4096 / S;
  const strandAt = (px, py) => {
    let best = 1; const x = px * unit4, y = py * unit4;
    for (let n = 0; n < 2; n++) { const row = Math.floor(x / 26 + n * 0.5), slant = (one(row * 3 + n) - 0.5) * 0.5, u = (y + x * slant) / 3.6 + n * 0.5, i = Math.floor(u), q = Math.abs(u - i - 0.5 + (one(i + row * 57 + n * 9) - 0.5) * 0.5); best = Math.min(best, smooth(0.1, 0.42, q)); }
    return best;
  };
  // what the lips themselves look like, for spots where a photo shows teeth or the gap between the lips
  const lipK = []; for (let k = 0; k < N; k++) if (here[k] > 0.8 && lip[k] > 0.95) lipK.push(k);
  const lipRed = lipK.length ? [0, 2].map((c) => at(lipK.map((k) => (log[k * 3 + c] + gain[k * 3 + c]) - (log[k * 3 + 1] + gain[k * 3 + 1])), c ? 0.5 : 0.6)) : null, lipL = lipK.length ? Math.exp(at(lipK.map((k) => lum[k] + gain[k * 3 + 1]), 0.6)) : 0;
  // the lower lip throws its own shadow here, so the one in the photo would count twice
  const under = new Float32Array(N); for (let k = 0; k < N; k++) under[k] = Math.min(1, 1.2 * spot(k, 0.931, MID, 0.006, 0.022)) * (1 - below) * (1 - lip[k] ** 2) * here[k];
  // Shadows of the photo: beside the nose, in smile folds, below the eyes. The lamps throw them again, so most of the old ones goes.
  // Hair, lids, nostrils and lips stay dark, and so do fine lines, which are too thin to be seen at this size.
  const shade = new Float32Array(N), zone = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const both = (x, d, rx, ry) => Math.min(1, spot(k, x, MID - d, rx, ry) + spot(k, x, MID + d, rx, ry));
    zone[k] = here[k] * (1 - lip[k]) * (1 - Math.min(1, 1.6 * hairy[k])) * (1 - Math.min(1, 1.3 * both(0.842, 0.035, 0.0055, 0.018))) * (1 - 0.95 * Math.min(1, 1.5 * both(0.826, 0.036, 0.006, 0.026))) * (1 - 0.9 * both(0.8785, 0.0085, 0.004, 0.006));
    const L = luminance([0, 1, 2].map((c) => Math.exp(log[k * 3 + c] + gain[k * 3 + c]))), to = luminance([0, 1, 2].map((c) => Math.exp(tone[c])));
    shade[k] = Math.max(0, Math.log(to / Math.max(L, 1e-4)) - 0.06);
  }
  const shadeSoft = blur(shade, w, h, 1, 1);
  // Patches a little redder, greyer or darker than the skin around them are the camera's work as much as the skin's. They come
  // most of the way back to it. Lines, moles and folds differ far more than that and stay.
  const now = Float32Array.from(log, (v, i) => v + gain[i]), round = spreadOut(now, plain, w, h, 9);
  for (let k = 0; k < N; k++) {
    if (zone[k] < 0.02) continue;
    const d = [0, 1, 2].map((c) => now[k * 3 + c] - round[k * 3 + c]), l = 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2], q = zone[k] * CALM * Math.exp(-((l / 0.34) ** 2));
    for (let c = 0; c < 3; c++) gE[k * 3 + c] *= Math.exp(-q * (0.62 * l + 0.85 * (d[c] - l)));
  }
  // the corners of the mouth: a photo shows a black dot there, and the twin has a real fold that is dark by itself
  const corner = new Float32Array(N); for (let k = 0; k < N; k++) corner[k] = Math.min(1, 1.5 * (spot(k, 0.9075, MID - 0.0225, 0.006, 0.0065) + spot(k, 0.9075, MID + 0.0225, 0.006, 0.0065))) * here[k];
  // A mouth that was smiling in the photo is relaxed on the twin, so the deep folds that the smile made next to it fade too.
  const fold = new Float32Array(N); if (smile > 0.3) for (let k = 0; k < N; k++) fold[k] = 0.85 * smooth(0.3, 0.75, smile) * Math.min(1, 1.8 * (spot(k, 0.902, MID - 0.039, 0.024, 0.0165) + spot(k, 0.902, MID + 0.039, 0.024, 0.0165))) * (1 - lip[k]) * (1 - Math.min(1, hairy[k])) * here[k];
  const v = [0, 0, 0], r = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    const fy = clamp((y + 0.5) / H * h - 0.5, 0, h - 1.001), j = fy | 0, b = fy - j;
    for (let x = 0; x < W; x++) {
      const fx = clamp((x + 0.5) / W * w - 0.5, 0, w - 1.001), i = fx | 0, a = fx - i, k = j * w + i, q00 = (1 - a) * (1 - b), q10 = a * (1 - b), q01 = (1 - a) * b, q11 = a * b;
      const m = here[k] * q00 + here[k + 1] * q10 + here[k + w] * q01 + here[k + w + 1] * q11; if (m < 0.01) continue;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const e = k * 3 + c;
        v[c] = table[D[o + c]] * (gE[e] * q00 + gE[e + 3] * q10 + gE[e + w * 3] * q01 + gE[e + w * 3 + 3] * q11);
        r[c] = rE[e] * q00 + rE[e + 3] * q10 + rE[e + w * 3] * q01 + rE[e + w * 3 + 3] * q11;
      }
      // glare: anything that is still brighter than the skin around it sinks back to it, and takes its color again
      const L = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], R = 0.2126 * r[0] + 0.7152 * r[1] + 0.0722 * r[2], over = L / R - 1.06;
      if (over > 0) { const to = R * (1.06 + 0.16 * (1 - Math.exp(-over / 0.35))), s = Math.min(1, over / 0.2) * 0.85; for (let c = 0; c < 3; c++) v[c] += (v[c] * (to / L) * (1 - s) + r[c] * (to / R) * s - v[c]) * m; } // fades out with the photo, or its edge would show as a line
      if (soft > 0.35) { // a soft photo has green and grey shadows, and a fringe leaves its shadow on the forehead
        const L1 = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], fore = smooth(0.822, 0.808, (X + x) / S), hue = m * (1 - lip[k]) * smooth(0.35, 0.7, soft) * 0.75, to = L1 + (R - L1) * fore * 0.7 * hue / 0.75;
        for (let c = 0; c < 3; c++) v[c] = (v[c] * (1 - hue) + r[c] * (L1 / R) * hue) * (to / Math.max(L1, 1e-4));
      }
      const edge = lipRed ? smooth(0.35, 0.7, lip[k]) * m : 0;
      if (edge > 0.02) { // grey on a lip is a tooth or a glint
        const pale = edge * smooth(0.06, 0.28, lipRed[0] - Math.log(Math.max(v[0], 1e-4) / Math.max(v[1], 1e-4))) * smooth(0.25, 0.6, (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / lipL);
        if (pale > 0.02) { const G = Math.min(v[1], lipL * 0.8), to = [G * Math.exp(lipRed[0]), G, G * Math.exp(lipRed[1])]; for (let c = 0; c < 3; c++) v[c] += (to[c] - v[c]) * pale; }
      }
      const red = lip[k] > 0.05 ? Math.log(Math.max(v[0], 1e-4) / Math.max(v[1], 1e-4)) - (tone[0] - tone[1]) - 0.24 : 0;
      if (red > 0) { const f = Math.exp(red * 0.65 * lip[k] * m); v[0] /= f ** 0.45; v[1] *= f ** 0.55; v[2] *= f ** 0.5; }
      if (lip[k] > 0.05) for (let c = 0; c < 3; c++) v[c] *= 1 - 0.13 * lip[k] * m; // a camera shows lips redder than they are
      const lift = under[k]; if (lift > 0.02) { const L2 = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], f = Math.min(2.2, Math.max(1, R * 0.92 / Math.max(L2, 1e-4))) ** (lift * 0.75); for (let c = 0; c < 3; c++) v[c] *= f; }
      const z = (zone[k] * q00 + zone[k + 1] * q10 + zone[k + w] * q01 + zone[k + w + 1] * q11) * m;
      if (z > 0.02) {
        const d = shadeSoft[k] * q00 + shadeSoft[k + 1] * q10 + shadeSoft[k + w] * q01 + shadeSoft[k + w + 1] * q11, up = Math.exp(z * Math.min(d, 1.8) * SHADE.lift);
        for (let c = 0; c < 3; c++) v[c] *= up;
        // what stays dark is skin in shadow, warm and not grey
        const L3 = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], hue = z * smooth(0.02, 0.35, Math.log(R / Math.max(L3, 1e-4)) + d * 0.5) * SHADE.hue;
        if (hue > 0.01) { const deep = Math.min(1, Math.max(0, Math.log(R / Math.max(L3, 1e-4)))); [1 + 0.12 * deep, 1 - 0.05 * deep, 1 - 0.1 * deep].forEach((t, c) => { v[c] += (r[c] * (L3 / R) * t - v[c]) * hue; }); }
      }
      const crease = (fold[k] * q00 + fold[k + 1] * q10 + fold[k + w] * q01 + fold[k + w + 1] * q11) * m;
      if (crease > 0.02) { const L4 = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], to = R * 0.93; if (L4 < to) for (let c = 0; c < 3; c++) v[c] += (r[c] * (to / R) - v[c]) * crease; }
      const cn = (corner[k] * q00 + corner[k + 1] * q10 + corner[k + w] * q01 + corner[k + w + 1] * q11) * m;
      if (cn > 0.02) { const L4 = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], to = R * 0.72 * Math.min(1, L4 / (R * 0.72)) ** 0.25; if (L4 < to) for (let c = 0; c < 3; c++) v[c] += (r[c] * (to / R) - v[c]) * cn; }
      // a soft photo shows a beard as a dark smear: single hairs with skin between them bring it back
      const dark = soft > 0.5 ? smooth(0.85, 0.5, L / R) * hairy[k] * m : 0;
      if (dark > 0.02) { const t = strandAt(X + x, Y + y), f = Math.exp(dark * (t - 0.55) * 0.4); for (let c = 0; c < 3; c++) v[c] *= f; }
      for (let c = 0; c < 3; c++) D[o + c] = out[Math.min(4096, v[c] * 4096 | 0)];
    }
  }
  g.putImageData(data, X, Y);
  canvas.ownBrows = ownBrows(canvas, soft);
  return canvas;
}

// Is there a beard or moustache in the finished skin picture? Gives the tone of the skin beside it, and how sure it is (0 to 1).
export function beardOf(canvas) {
  const N = canvas.width, g = canvas.getContext('2d', { willReadFrequently: true }), mid = 0.4832;
  const patch = (u0, u1, v0, v1) => {
    const x = Math.round(u0 * N), y = Math.round((1 - v1) * N), w = Math.max(1, Math.round((u1 - u0) * N)), h = Math.max(1, Math.round((v1 - v0) * N)), d = g.getImageData(x, y, w, h).data, out = [];
    for (let i = 0; i < d.length; i += 4 * 7) out.push([d[i], d[i + 1], d[i + 2], 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]]);
    return out.sort((a, b) => a[3] - b[3]);
  };
  const at = (list, q) => list[Math.floor(list.length * q)];
  const cheek = [...patch(0.868, 0.888, mid + 0.045, mid + 0.075), ...patch(0.868, 0.888, mid - 0.075, mid - 0.045)].sort((a, b) => a[3] - b[3]), tone = at(cheek, 0.6);
  const lip = at([...patch(0.888, 0.896, mid + 0.006, mid + 0.022), ...patch(0.888, 0.896, mid - 0.022, mid - 0.006)].sort((a, b) => a[3] - b[3]), 0.4), chin = at(patch(0.932, 0.944, mid - 0.018, mid + 0.018), 0.4);
  const dark = Math.max(1 - lip[3] / tone[3], 1 - chin[3] / tone[3]);
  return { tone: `#${tone.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`, dark, amount: Math.min(1, Math.max(0, (dark - 0.22) / 0.08)) };
}
