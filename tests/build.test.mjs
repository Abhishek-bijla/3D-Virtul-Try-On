// Tests of dist/, the version for a web host. Run: node --test tests/build.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { HEADERS } from '../tools/headers.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp' };

test('serve.py and the web host send the same headers', async () => {
  const text = await fs.readFile(path.join(root, 'serve.py'), 'utf8'), caddy = await fs.readFile(path.join(root, 'docs/Caddyfile'), 'utf8');
  for (const [k, v] of Object.entries(HEADERS)) { assert.ok(text.includes(`"${k}": "${v}"`), k); assert.ok(caddy.includes(k) && caddy.includes(v), k); }
});

test('dist works from a plain web host, and an updated page finds everything', { timeout: 240000 }, async () => {
  const dist = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'twin-')), 'dist'), missing = [];
  execFileSync('node', [path.join(root, 'tools/build.mjs'), dist], { stdio: 'inherit' });
  assert.throws(() => execFileSync('node', [path.join(root, 'tools/build.mjs'), root], { stdio: 'pipe' }), /holds other things/);
  const host = createServer(async (q, r) => {
    const file = path.join(dist, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    const data = q.method === 'GET' && await fs.readFile(file + (/\.(js|bin)$/.test(file) ? '.br' : '')).catch(() => null) || await fs.readFile(file).catch(() => null);
    if (!data || q.method !== 'GET') { missing.push(q.url); r.writeHead(404).end(); return; }
    const packed = /\.(js|bin)$/.test(file) && await fs.stat(`${file}.br`).catch(() => null);
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', ...(packed ? { 'Content-Encoding': 'br' } : {}), ...HEADERS }).end(data);
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => host.on('listening', ok));
  const browser = await createRequire(import.meta.url)('playwright').chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } }), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (/Content Security|preload/i.test(m.text())) errors.push(m.text()); });
    await page.goto(`http://localhost:${host.address().port}/`);
    await page.click('#plain');
    await page.waitForFunction(() => !document.getElementById('studio').hidden);
    await page.waitForFunction(() => { const i = document.querySelector('#pages img'); return !i || i.src; });
    assert.deepEqual([errors, missing], [[], []]);
  } finally { await browser.close(); host.close(); await fs.rm(path.dirname(dist), { recursive: true, force: true }); }
});
