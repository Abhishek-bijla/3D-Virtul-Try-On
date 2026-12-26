// Opens the photo files that phones and cameras make: what the browser knows itself (JPG, PNG, WebP, AVIF, GIF, BMP),
// HEIC and HEIF through libheif, and camera raw files through the large JPG that they carry inside.
import { loadBytes } from './net.js';

const TYPES = '.jpg,.jpeg,.jfif,.png,.webp,.avif,.gif,.bmp,.heic,.heif,.hif,.dng,.cr2,.nef,.arw,.rw2,.orf,.raf,.pef,.srw';
export const PHOTO_TYPES = `image/*,${TYPES}`;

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

async function browserOpen(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { /* some browsers open more through an ordinary picture */ }
  const url = URL.createObjectURL(blob);
  try { const i = new Image(); i.src = url; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(url), 30000); }
}

// Resolves to something that can be drawn, whatever the name of the file says.
export async function openPhoto(file) {
  try { return await browserOpen(file); } catch { /* not a kind the browser knows */ }
  const name = /\.(\w{2,5})$/.exec(file.name ?? '')?.[1]?.toUpperCase();
  if (!file.size) throw new Error('This file is empty. If the photo is only stored online, download it to this device first.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ascii(bytes, 4, 8) === 'ftyp' && /hei|hev|mif1|msf1/.test(ascii(bytes, 8, 40))) {
    try { return await openHeic(bytes); } catch (e) { console.warn('HEIC', e); }
  }
  const inner = innerJpeg(bytes);
  if (inner) try { return await browserOpen(inner); } catch { /* no usable picture inside */ }
  throw new Error(`This ${name ? `${name} file` : 'file'} could not be opened as a photo. Try another photo, or take a screenshot of it and choose the screenshot.`);
}
