// A saved twin as one file, to keep somewhere safe or to open on another computer.
// Layout: "3DTWIN1\n", the length of the index (uint32), the index as JSON, then the skin pictures and numbers as they are.
const MAGIC = '3DTWIN1\n', MOST = 80e6;
const ARRAYS = { Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Uint16Array, Int16Array, Uint32Array, Int32Array };
const PICTURES = ['image/jpeg', 'image/png', 'image/webp'];
const bad = (why) => Object.assign(new Error(why), { friendly: 'This is not a complete 3D Twin backup file. Nothing was changed.' });

let table;
function crc(bytes, from = 0) {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  let c = ~from;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

export async function packBackup(content) {
  const parts = [], bytes = [];
  const add = (kind, data) => { const n = parts.length; parts.push([kind, data.length]); bytes.push(data); return { $part: n }; };
  const walk = async (v) => {
    if (v instanceof Blob) return add(v.type, new Uint8Array(await v.arrayBuffer()));
    if (ArrayBuffer.isView(v)) return add(v.constructor.name, new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    if (Array.isArray(v)) return Promise.all(v.map(walk));
    if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = await walk(x); return o; }
    return v;
  };
  const content2 = JSON.stringify(await walk(content)), encode = new TextEncoder();
  const sum = bytes.reduce((s, b) => crc(b, s), crc(encode.encode(content2)));
  const index = encode.encode(JSON.stringify({ made: new Date().toISOString(), sum, parts, content: content2 }));
  return new Blob([MAGIC, new Uint32Array([index.length]), index, ...bytes], { type: 'application/octet-stream' });
}

// Reads such a file. It may come from anywhere, so nothing in it is trusted: sizes, kinds, names and values are all looked at.
export async function readBackup(file) {
  if (file.size > MOST || file.size < 20) throw bad('size');
  const all = new Uint8Array(await file.arrayBuffer()), decode = new TextDecoder('utf-8', { fatal: true });
  let index, content;
  try {
    if (decode.decode(all.subarray(0, 8)) !== MAGIC) throw 0;
    const n = new DataView(all.buffer).getUint32(8, true);
    index = JSON.parse(decode.decode(all.subarray(12, 12 + n)));
    let at = 12 + n, sum = crc(new TextEncoder().encode(index.content));
    index.parts = index.parts.map(([kind, size]) => {
      if (!Number.isInteger(size) || size < 0 || at + size > all.length) throw 0;
      const data = all.slice(at, at + size);
      at += size; sum = crc(data, sum);
      return { kind, data };
    });
    if (at !== all.length || sum !== index.sum) throw 0;
    content = JSON.parse(index.content);
  } catch { throw bad('damaged'); }
  const walk = (v, depth) => {
    if (depth > 8) throw bad('too deep');
    if (typeof v === 'number' || typeof v === 'boolean' || v === null) return v;
    if (typeof v === 'string') { if (v.length > 200000) throw bad('text'); return v; }
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    if ('$part' in v) {
      const p = index.parts[v.$part];
      if (!p) throw bad('part');
      if (PICTURES.includes(p.kind)) return new Blob([p.data], { type: p.kind });
      const A = Object.hasOwn(ARRAYS, p.kind) && ARRAYS[p.kind];
      if (!A || p.data.length % A.BYTES_PER_ELEMENT) throw bad('kind');
      const a = new A(p.data.buffer);
      if (/^Float/.test(p.kind) && !a.every(Number.isFinite)) throw bad('numbers');
      return a;
    }
    return Object.fromEntries(Object.entries(v).filter(([k]) => !['__proto__', 'constructor', 'prototype'].includes(k)).map(([k, x]) => [k, walk(x, depth + 1)]));
  };
  return walk(content, 0);
}

const COLOR = /^#[0-9a-f]{6}$/i;
// Fits a twin from a file to what this version of the app knows. `usual` is a fresh twin, `known` tells which ids exist.
export function fitTwin(twin, usual, known, points) {
  if (!twin || typeof twin !== 'object' || !twin.shape || !twin.wear) throw bad('no twin');
  const out = {}, alike = (a, b) => typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && (a === null) === (b === null);
  for (const [k, v] of Object.entries(twin)) {
    const u = usual[k];
    if (/color$/i.test(k) || k === 'brows') { if (v === null || COLOR.test(v)) out[k] = v; } else if (u === undefined || u === null || alike(u, v)) out[k] = v;
  }
  for (const [k, v] of Object.entries(usual)) if (!(k in out)) out[k] = v;
  out.shape = { ...usual.shape };
  for (const k of Object.keys(usual.shape)) if (Number.isFinite(twin.shape[k])) out.shape[k] = Math.min(k === 'age' ? 90 : k === 'build' ? 12 : 1, Math.max(k === 'age' ? 18 : -1, twin.shape[k]));
  if (out.shape.build) out.shape.build = Math.max(0, Math.round(out.shape.build));
  out.cm = Math.min(215, Math.max(135, out.cm));
  if (out.face !== null && !(out.face instanceof Float32Array && out.face.length === points)) throw bad('face');
  for (const k of ['skin', 'photoMask']) if (out[k] && !(out[k] instanceof Blob)) delete out[k];
  if (!out.face) { delete out.skin; delete out.photoMask; }
  for (const [k, has] of Object.entries(known)) if (k in out && out[k] !== null && !Array.isArray(out[k]) && !has(out[k])) out[k] = usual[k];
  out.wear = Object.fromEntries(Object.entries(twin.wear).filter(([, id]) => typeof id === 'string' && known.wear(id)));
  out.jewelry = out.jewelry.filter((id) => known.jewel(id));
  out.tattoos = out.tattoos.filter((t) => t && typeof t === 'object' && known.ink(t.id));
  return out;
}
export const fitLooks = (looks, most) => (Array.isArray(looks) ? looks : []).slice(0, most).filter((l) => l && l.look?.wear && typeof l.name === 'string' && (l.picture instanceof Blob || /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(l.picture ?? '')))
  .map((l, i) => ({ id: Number.isFinite(l.id) ? l.id : Date.now() + i, name: l.name.slice(0, 120), picture: l.picture, look: l.look }));
