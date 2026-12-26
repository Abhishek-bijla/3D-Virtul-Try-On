import { loadBytes } from './net.js';

// The small pictures of clothes, hair and tattoos come as one file, so that a list opens at once.
// Layout of thumbs/pack.bin: the length of the index (uint32), the index { path: [start, size] } as JSON, the pictures.
let pack = null;
const urls = new Map();
const load = () => (pack ??= loadBytes(new URL('thumbs/pack.bin', import.meta.url)).then((all) => {
  const n = new DataView(all).getUint32(0, true);
  return { index: JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, n))), all, start: 4 + n };
}).catch((e) => { console.warn(e.message); return null; }));

function urlOf(path, p) {
  if (!urls.has(path)) {
    const at = p?.index[path];
    urls.set(path, at ? URL.createObjectURL(new Blob([new Uint8Array(p.all, p.start + at[0], at[1])], { type: 'image/webp' })) : path);
  }
  return urls.get(path);
}

let ready = null;
// Shows a small picture in an <img>.
export function small(img, path) {
  // until it is there, its place shimmers (style.css)
  img.classList.add('wait');
  img.onload = img.onerror = () => img.classList.remove('wait');
  if (ready) img.src = urlOf(path, ready);
  else load().then((p) => { ready = p ?? { index: {} }; img.src = urlOf(path, ready); });
  return img;
}
