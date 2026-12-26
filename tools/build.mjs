// Makes dist/, the app for a web host or CDN: node tools/build.mjs [folder]
// Everything but index.html goes into a folder named after the version, so browsers and the CDN may keep it for a year,
// a new version never mixes with an old one, and going back means putting the old index.html in place again.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = path.resolve(process.argv[2] ?? path.join(root, 'dist'));
const { version } = JSON.parse(await fs.readFile(path.join(root, 'version.json'), 'utf8'));
const FOLDERS = ['assets', 'thumbs', 'vendor'], FILES = /\.(js|css|md)$|^(version|flags)\.json$/;
const SHRINKS = /\.(html|js|mjs|css|json|md|wasm|bin)$/;
const brotli = promisify(zlib.brotliCompress), gzip = promisify(zlib.gzip);

// Only a folder that this tool made is ever emptied.
const old = await fs.readdir(out).catch(() => []);
if (old.length && !old.includes('_headers')) throw new Error(`${out} holds other things. Choose an empty folder.`);
await fs.rm(out, { recursive: true, force: true });
const home = path.join(out, `v${version}`);
await fs.mkdir(home, { recursive: true });
for (const f of FOLDERS) await fs.cp(path.join(root, f), path.join(home, f), { recursive: true });
for (const f of await fs.readdir(root)) if (FILES.test(f)) await fs.copyFile(path.join(root, f), path.join(home, f));

// The modules that are needed at once are named in the page, so the browser asks for all of them together instead of one after another.
const wanted = new Set();
async function follow(file) {
  if (wanted.has(file)) return;
  wanted.add(file);
  const text = await fs.readFile(path.join(home, file), 'utf8');
  for (const [, name] of text.matchAll(/^(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/gm)) {
    await follow(name === 'three' ? 'vendor/three/three.module.js' : name.startsWith('three/addons/') ? name.replace('three/addons/', 'vendor/three/addons/') : path.posix.join(path.posix.dirname(file), name));
  }
}
await follow('app.js');
let page = await fs.readFile(path.join(root, 'index.html'), 'utf8');
const put = (from, to) => { if (!page.includes(from)) throw new Error(`index.html has no ${from}`); page = page.replace(from, to); };
put("base-uri 'none'", "base-uri 'self'");
put('<title>', `<base href="v${version}/">\n<title>`);
put('</head>', `${[...wanted].map((f) => `<link rel="modulepreload" href="${f}">`).join('\n')}\n</head>`);
await fs.writeFile(path.join(out, 'index.html'), page);

// For Cloudflare Pages and Netlify. docs/Caddyfile says the same for an own server.
const { HEADERS } = await import('./headers.mjs');
await fs.writeFile(path.join(out, '_headers'), `/*\n  Strict-Transport-Security: max-age=31536000\n${Object.entries(HEADERS).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n/v*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n`);

let before = 0, after = 0, largest = 0;
const all = (await fs.readdir(out, { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
for (let i = 0; i < all.length; i += 4) await Promise.all(all.slice(i, i + 4).map(async (file) => {
  const data = await fs.readFile(file);
  before += data.length; largest = Math.max(largest, data.length);
  let best = data.length;
  if (SHRINKS.test(file) && data.length > 1024) {
    const br = await brotli(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: data.length > 3e6 ? 6 : 11, [zlib.constants.BROTLI_PARAM_LGWIN]: 22, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }), gz = await gzip(data, { level: 9 });
    if (br.length < data.length * 0.95) { await fs.writeFile(`${file}.br`, br); best = br.length; }
    if (gz.length < data.length * 0.95) await fs.writeFile(`${file}.gz`, gz);
  }
  after += best;
}));
const mb = (n) => (n / 1e6).toFixed(1);
console.log(`dist for version ${version}: ${all.length} files, ${mb(before)} MB, ${mb(after)} MB with Brotli, largest file ${mb(largest)} MB, ${wanted.size} modules named in the page`);
if (largest > 25 * 1024 * 1024) console.warn('A file is larger than 25 MB, which some free hosts refuse.');
