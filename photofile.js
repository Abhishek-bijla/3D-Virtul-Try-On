// Opens the photo files that phones and cameras make: what the browser knows itself (JPG, PNG, WebP, AVIF, GIF, BMP),
// HEIC and HEIF through libheif, and camera raw files through the large JPG that they carry inside.
import { loadBytes } from './net.js';

const TYPES = '.jpg,.jpeg,.jfif,.png,.webp,.avif,.gif,.bmp,.heic,.heif,.hif,.dng,.cr2,.nef,.arw,.rw2,.orf,.raf,.pef,.srw';
export const PHOTO_TYPES = `image/*,${TYPES}`;

const LARGEST = 150e6, MOST_PIXELS = 150e6; // camera raw files are up to about 120 MB

const ascii = (b, from, to) => String.fromCharCode(...b.subarray(from, to));

let heif = null;
function loadHeif() {
  heif ??= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = new URL('vendor/libheif/libheif.js', import.meta.url).href;
    s.onload = ok; s.onerror = () => no(new Error('The HEIC reader could not be loaded.'));
    document.head.append(s);
  }).then(async () => {
    const wasmBinary = await loadBytes(new URL('vendor/libheif/libheif.wasm', import.meta.url));
    return new Promise((ok, no) => { const lib = window.libheif({ wasmBinary, onAbort: no, onRuntimeInitialized: () => setTimeout(() => ok(lib)) }); if (lib?.then) lib.then(ok, no); });
  });
  heif.catch(() => { heif = null; });
  return heif;
}

async function openHeic(bytes) {
  const lib = await loadHeif(), images = new lib.HeifDecoder().decode(bytes);
  if (!images.length) throw new Error('empty');
  const main = images.find((i) => i.is_primary?.()) ?? images[0], width = main.get_width(), height = main.get_height();
  const c = Object.assign(document.createElement('canvas'), { width, height }), g = c.getContext('2d'), data = g.createImageData(width, height);
  await new Promise((ok, no) => main.display(data, (d) => (d ? ok() : no(new Error('decode')))));
  g.putImageData(data, 0, 0);
  images.forEach((i) => i.free?.());
  return c;
}

// The largest JPG inside another file.
function innerJpeg(b) {
  let best = null;
  for (let i = 0; i + 3 < b.length; i++) {
    if (b[i] !== 0xff || b[i + 1] !== 0xd8 || b[i + 2] !== 0xff) continue;
    let p = i + 2, end = 0;
    while (p + 4 < b.length && b[p] === 0xff) { // from marker to marker, up to the picture data
      const m = b[p + 1], size = b[p + 2] * 256 + b[p + 3];
      if (m === 0xda) { p += 2 + size; while (p + 1 < b.length && !(b[p] === 0xff && b[p + 1] === 0xd9)) p++; end = p + 2; break; }
      p += 2 + size;
    }
    if (end && (!best || end - i > best.length)) best = b.subarray(i, end);
    if (end) i = end - 1;
  }
  return best && best.length > 30000 ? new Blob([best], { type: 'image/jpeg' }) : null;
}

// What a file really is, by its first bytes. A name or a type that came with it proves nothing.
export function kindOf(b) {
  const at = (i, text) => ascii(b, i, i + text.length) === text;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (at(0, '\x89PNG\r\n\x1a\n')) return 'png';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'webp';
  if (at(0, 'GIF8')) return 'gif';
  if (at(0, 'BM')) return 'bmp';
  if (at(4, 'ftyp')) return /avi[fs]/.test(ascii(b, 8, 12)) ? 'avif' : /hei|hev|mif1|msf1/.test(ascii(b, 8, 40)) ? 'heic' : at(8, 'crx') ? 'raw' : null;
  if (at(0, 'II*\0') || at(0, 'MM\0*') || at(0, 'IIRO') || at(0, 'IIRS') || at(0, 'IIU\0') || at(0, 'FUJIFILMCCD-RAW')) return 'raw';
  return null;
}
// Width times height as the start of the file says, so a tiny file that would unpack to a giant picture is refused before it is opened.
export function pixelsOf(b, kind) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (kind === 'png' && b.length > 24) return v.getUint32(16) * v.getUint32(20);
  if (kind === 'gif' && b.length > 10) return v.getUint16(6, true) * v.getUint16(8, true);
  if (kind === 'bmp' && b.length > 26) return Math.abs(v.getInt32(18, true) * v.getInt32(22, true));
  if (kind === 'webp' && b.length > 30 && ascii(b, 12, 16) === 'VP8X') return (1 + (v.getUint32(24, true) & 0xffffff)) * (1 + (v.getUint32(26, true) >>> 8));
  if (kind === 'jpeg') for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + v.getUint16(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return v.getUint16(i + 5) * v.getUint16(i + 7);
  return 0;
}

async function browserOpen(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { /* some browsers open more through an ordinary picture */ }
  const url = URL.createObjectURL(blob);
  try { const i = new Image(); i.src = url; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(url), 30000); }
}

// Resolves to something that can be drawn, whatever the name of the file says.
export async function openPhoto(file) {
  const name = /\.(\w{2,5})$/.exec(file.name ?? '')?.[1]?.toUpperCase();
  if (!file.size) throw new Error('This file is empty. If the photo is only stored online, download it to this device first.');
  if (file.size > LARGEST) throw new Error(`This file is larger than ${LARGEST / 1e6} MB. Choose a smaller photo.`);
  const bytes = new Uint8Array(await file.arrayBuffer()), kind = kindOf(bytes);
  if (!kind) throw new Error(`This ${name ? `${name} file` : 'file'} is not a photo. Choose a photo from your camera, such as a JPG, PNG, WebP or HEIC file.`);
  if (pixelsOf(bytes, kind) > MOST_PIXELS) throw new Error(`This photo has more than ${MOST_PIXELS / 1e6} million pixels. Choose a smaller one.`);
  if (kind !== 'raw') try { return await browserOpen(file); } catch { /* not a kind that this browser knows */ }
  if (kind === 'heic') {
    try { return await openHeic(bytes); } catch (e) { console.warn('HEIC', e); }
  }
  const inner = innerJpeg(bytes);
  if (inner) try { return await browserOpen(inner); } catch { /* no usable picture inside */ }
  throw new Error(`This ${name ? `${name} file` : 'file'} could not be opened as a photo. Try another photo, or take a screenshot of it and choose the screenshot.`);
}
