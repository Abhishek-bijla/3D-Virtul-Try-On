// Tests of loading files and of what counts as a photo. Run: node --test tests/net.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { loadBytes, loadJson, pauseBefore } from '../net.js';
import { kindOf, pixelsOf, openPhoto } from '../photofile.js';

const host = async (answer) => { const s = createServer(answer).listen(0, '127.0.0.1'); await new Promise((ok) => s.on('listening', ok)); return [s, `http://127.0.0.1:${s.address().port}`]; };

test('the same file asked for twice at once is loaded once', async () => {
  let n = 0; const [s, url] = await host((q, r) => { n++; setTimeout(() => r.end('{"a":1}'), 50); });
  try {
    const [a, b] = await Promise.all([loadJson(`${url}/x`), loadJson(new URL(`${url}/x`))]);
    assert.deepEqual([a, b, n], [{ a: 1 }, { a: 1 }, 1]);
    await loadJson(`${url}/x`); assert.equal(n, 2);
  } finally { s.close(); }
});
test('a busy server is asked again, and a missing file is not', async () => {
  let n = 0; const [s, url] = await host((q, r) => { n++; if (q.url === '/gone') r.writeHead(404).end(); else if (n < 4) r.writeHead(503).end(); else r.end('ok'); });
  try {
    assert.equal(new TextDecoder().decode(await loadBytes(`${url}/x`, { first: 5 })), 'ok'); assert.equal(n, 4);
    await assert.rejects(loadBytes(`${url}/gone`, { first: 5 }), /404/); assert.equal(n, 5);
  } finally { s.close(); }
});
test('it gives up after five tries with something to read', async () => {
  let n = 0; const [s, url] = await host((q, r) => { n++; r.writeHead(500).end(); });
  try { await assert.rejects(loadBytes(`${url}/x`, { first: 2 }), (e) => /Try again/.test(e.friendly)); assert.equal(n, 5); } finally { s.close(); }
});
test('waits grow, stay under six seconds and differ', () => {
  for (let n = 0; n < 12; n++) { const most = Math.min(6000, 300 * 2 ** n), w = Array.from({ length: 50 }, () => pauseBefore(n)); assert.ok(w.every((x) => x >= most / 2 && x <= most)); assert.ok(new Set(w).size > 10); }
});

const bytes = (...x) => Uint8Array.from(x.flatMap((v) => (typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : v)));
const png = (w, h) => bytes('\x89PNG\r\n\x1a\n', 0, 0, 0, 13, 'IHDR', w >>> 24, w >> 16 & 255, w >> 8 & 255, w & 255, h >>> 24, h >> 16 & 255, h >> 8 & 255, h & 255, 8, 6, 0, 0, 0);
const jpeg = (w, h) => bytes(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 0, 0);
test('photos are known by their first bytes, not by their name', async () => {
  assert.equal(kindOf(png(10, 10)), 'png'); assert.equal(kindOf(jpeg(10, 10)), 'jpeg');
  assert.equal(kindOf(bytes('RIFF', 0, 0, 0, 0, 'WEBPVP8X')), 'webp'); assert.equal(kindOf(bytes(0, 0, 0, 24, 'ftypheic')), 'heic'); assert.equal(kindOf(bytes(0, 0, 0, 24, 'ftypavif')), 'avif'); assert.equal(kindOf(bytes('II*\0')), 'raw');
  for (const [name, text] of [['a.jpg', '<svg xmlns="http://www.w3.org/2000/svg"/>'], ['b.png', '<!doctype html><script>1</script>'], ['c.jpg', 'MZ program'], ['d.heic', '\0\0\0\x18ftypisom']]) await assert.rejects(openPhoto(new File([text], name, { type: 'image/jpeg' })), /is not a photo/);
  await assert.rejects(openPhoto(new File([], 'x.jpg')), /empty/);
});
test('pictures that would unpack to a giant are refused unopened', async () => {
  assert.equal(pixelsOf(jpeg(4000, 3000), 'jpeg'), 12e6);
  await assert.rejects(openPhoto(new File([png(60000, 60000)], 'x.png')), /million pixels/);
  await assert.rejects(openPhoto(new File([jpeg(65000, 65000)], 'x.jpg')), /million pixels/);
});
