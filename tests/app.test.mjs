// Tests of the whole app in a real browser, without photos of anyone. Run: npm test
import { test as run, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = process.env.APP ?? fileURLToPath(new URL('..', import.meta.url));
const GONE = /could not be loaded|could not start/;
let server, url, browser, page, errors = [], files;

function serve(port = 0) {
  return new Promise((ok, no) => {
    const s = spawn(process.platform === 'win32' ? 'python' : 'python3', [path.join(root, 'serve.py'), '--no-browser', '--port', String(port)]);
    s.stdout.on('data', (d) => { const m = /http:\/\/\S+\d/.exec(d); if (m) ok([s, m[0]]); });
    s.on('error', no); s.on('exit', () => no(new Error('The server stopped.')));
  });
}
// Each test goes on where the last one stopped, so after a failure the rest is skipped.
let failed = false;
const test = (name, options, work = options) => run(name, options === work ? {} : options, async (t) => {
  if (failed) { t.skip('an earlier test failed'); return; }
  try { await work(); } catch (e) { failed = true; throw e; }
});
const newPage = async (options = {}) => {
  const context = await browser.newContext({ viewport: { width: 900, height: 560 }, acceptDownloads: true, ...options });
  const p = await context.newPage();
  p.setDefaultTimeout(40000);
  await p.addInitScript(() => { window.moved = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.moved += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
  return p;
};
// Computers that run tests often have no graphics card, so the person is drawn only now and then.
const inStudio = async (p) => {
  await p.waitForFunction(() => !document.getElementById('studio').hidden);
  await p.evaluate(() => { const { studio } = window.twin; studio.renderer.setAnimationLoop(null); clearInterval(window.calm); window.calm = setInterval(() => studio.draw(performance.now()), 3000); });
};
const look = () => page.evaluate(() => { const { wear, hair, jewelry, cm, features } = window.twin.state; return { wear, hair, jewelry, cm, features }; });
const dressed = () => page.evaluate(() => { const w = window.twin.human.worn; return w.has('dress') || w.has('outfit') || (w.has('top') && w.has('bottom')); });
const toast = (text) => page.waitForFunction((t) => { const e = document.getElementById('toast'); return !e.hidden && e.textContent.includes(t); }, text);
const settled = () => page.waitForFunction(() => !document.querySelector('[aria-busy=true]'));

before(async () => {
  files = await fs.mkdtemp(path.join(os.tmpdir(), 'twin-'));
  [server, url] = await serve();
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (!r.url().startsWith(url) && !/^(blob|data):/.test(r.url())) errors.push(`outside: ${r.url()}`); });
}, { timeout: 60000 });
after(async () => { await browser?.close(); server?.kill(); await fs.rm(files, { recursive: true, force: true }); });

test('opens and makes a dressed person without photos', { timeout: 180000 }, async () => {
  await page.goto(url);
  assert.equal(await page.isDisabled('#make'), true, 'photos need the consent box');
  await page.click('#plain');
  await inStudio(page);
  assert.equal(await dressed(), true);
});

test('clothes, hair and jewelry change, and undo brings them back', { timeout: 120000 }, async () => {
  const was = await look();
  await page.fill('#find', 'saree');
  await page.click('.picks [data-id="saree_red"]'); await settled();
  assert.equal(await dressed(), true);
  await page.fill('#find', 'wolf');
  await page.click('.picks [data-id="hair_wolf_m"]'); await settled();
  await page.fill('#find', 'necklace');
  await page.click('.picks [data-id="pearls"]'); await settled();
  const now = await look();
  assert.deepEqual([Object.values(now.wear).includes('saree_red'), now.hair, now.jewelry.includes('pearls')], [true, 'hair_wolf_m', true]);
  for (let i = 0; i < 3; i++) await page.click('#undo');
  assert.deepEqual(await look(), was);
  for (let i = 0; i < 3; i++) await page.click('#redo');
  assert.deepEqual(await look(), now);
});

test('typing fast searches once, and nothing found says so', async () => {
  await page.evaluate(() => { window.draws = 0; new MutationObserver(() => { window.draws++; }).observe(document.getElementById('pages'), { childList: true }); });
  await page.locator('#find').fill('');
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.draws = 0; });
  await page.locator('#find').pressSequentially('zzzzz', { delay: 40 });
  await page.waitForSelector('text=Nothing found for');
  assert.equal(await page.evaluate(() => window.draws), 1);
  await page.click('#tabs >> text="Looks"');
});

test('the form says what is wrong while it is filled in', { timeout: 60000 }, async () => {
  const p = await newPage();
  await p.goto(url);
  await p.fill('#age', '12');
  assert.match(await p.textContent('#ageHint'), /must be 18 to 90/);
  assert.deepEqual([await p.isDisabled('#plain'), await p.isDisabled('#make')], [true, true]);
  await p.fill('#age', '30');
  assert.doesNotMatch(await p.textContent('#ageHint'), /must/);
  await p.check('#consent');
  assert.deepEqual([await p.isDisabled('#plain'), await p.isDisabled('#make')], [false, false]);
  await p.click('#start .theme');
  await p.reload();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light', 'the choice is remembered');
  await p.context().close();
});

let backup, saved;
test('saves, keeps earlier versions, and a backup brings everything back after deleting', { timeout: 180000 }, async () => {
  const first = await look();
  await page.click('#keepLook'); await page.waitForSelector('.kept');
  await page.click('#save'); await toast('Saved on this computer');
  await page.click('.chips >> text="Wedding"');
  await page.click('.picks [data-id="m_groom"]'); await settled();
  saved = await look();
  assert.notDeepEqual(saved, first);
  await page.click('#save'); await page.waitForTimeout(300); await toast('Saved on this computer');
  const got = page.waitForEvent('download');
  await page.click('#keepFile');
  backup = path.join(files, 'a.twin');
  await (await got).saveAs(backup);

  await page.click('#remove'); await page.click('#remove'); await toast('were deleted');
  const left = await page.evaluate(async () => { const s = await import('./store.js'); return [await s.hasTwin(), (await s.earlierTwins()).length, (await s.loadLooks()).length]; });
  assert.deepEqual(left, [false, 0, 0], 'deleting leaves nothing behind');
  await page.click('#toastUndo'); await toast('Everything is back');
  assert.equal(await page.evaluate(async () => { const s = await import('./store.js'); return await s.hasTwin() && (await s.loadLooks()).length; }), 1);
  await page.click('#remove'); await page.click('#remove'); await toast('were deleted');

  await page.evaluate(() => window.twin.become({ ...structuredClone({ ...window.twin.state, face: null }), wear: { top: 'tee_washed', bottom: 'jeans_indigo' }, face: window.twin.state.face }));
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), (async () => { await page.click('text="Restore from a file"'); await page.waitForTimeout(200); if (await page.isVisible('text="Tap again, this is not saved"')) await page.click('text="Tap again, this is not saved"'); })()]);
  await chooser.setFiles(backup);
  await toast('The backup is open'); await inStudio(page);
  assert.deepEqual(await look(), saved);
  assert.equal(await page.evaluate(async () => (await (await import('./store.js')).loadLooks()).length), 1);
});

test('an earlier version can be opened again', { timeout: 120000 }, async () => {
  await page.click('#save'); await toast('Saved on this computer');
  await page.fill('#find', 'hoodie'); await page.click('.picks [data-id="hoodie_black"]'); await settled();
  await page.click('#save'); await page.waitForTimeout(500);
  await page.click('#tabs >> text="Looks"');
  await page.waitForSelector('text="Saved before the last one:"');
  await page.click('p:text("Saved before the last one:") + button');
  await toast('This is an earlier version'); await inStudio(page);
  assert.deepEqual(await look(), saved);
});

test('a damaged backup is refused and changes nothing', { timeout: 60000 }, async () => {
  const bytes = await fs.readFile(backup); bytes[bytes.length >> 1] ^= 255;
  const was = await look();
  await page.evaluate((b) => window.twin.openBackup(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], 'x.twin')), bytes.toString('base64'));
  await toast('not a complete 3D Twin backup'); await inStudio(page);
  assert.deepEqual(await look(), was);
});

test('comes back after the graphics card restarts', { timeout: 90000 }, async () => {
  const lose = await page.evaluateHandle(() => { const e = document.getElementById('stage').getContext('webgl2').getExtension('WEBGL_lose_context'); e.loseContext(); return e; });
  await page.waitForSelector('#lost:visible');
  await lose.evaluate((e) => e.restoreContext());
  await page.waitForSelector('#lost', { state: 'hidden' });
  await page.waitForTimeout(500);
  const colors = await page.evaluate(() => { const { renderer, scene, camera } = window.twin.studio, c = document.createElement('canvas'); c.width = c.height = 64; renderer.render(scene, camera); const g = c.getContext('2d'); g.drawImage(renderer.domElement, 0, 0, 64, 64); return new Set(new Uint32Array(g.getImageData(0, 0, 64, 64).data.buffer)).size; });
  assert.ok(colors > 200, `the person is drawn again (${colors} colors)`);
});

test('fits every screen, and nothing jumps', { timeout: 120000 }, async () => {
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [844, 390], [1024, 768], [1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
    const r = await page.evaluate(() => { const b = (id) => document.getElementById(id).getBoundingClientRect(); return { over: document.documentElement.scrollWidth - innerWidth, stage: b('stageBox').height, pages: b('pages').height, save: b('save').bottom <= innerHeight + 1 }; });
    assert.ok(r.over <= 0 && r.stage > 120 && r.pages > 90 && r.save, `${width}x${height}: ${JSON.stringify(r)}`);
  }
  await page.setViewportSize({ width: 900, height: 560 });
  assert.ok(await page.evaluate(() => window.moved) < 0.1);
  assert.deepEqual(errors, []);
});

test('a person made after a real build stays dressed, and keeps the choice', { timeout: 60000 }, async () => {
  await page.click('#tabs >> text="Body"');
  const shape = () => page.evaluate(() => { let sum = 0; for (const x of window.twin.human.points) sum += Math.abs(x); return [window.twin.state.shape.build, Math.round(sum * 100)]; });
  const [, plain] = await shape();
  await page.click('text="Build 3"'); await settled();
  const [build, changed] = await shape();
  assert.equal(build, 3); assert.notEqual(changed, plain); assert.ok(await dressed());
  await page.click('.picks >> text="Average"'); await settled();
  assert.deepEqual((await shape())[1], plain);
});

test('makes a twin from a photo with both face readers', { timeout: 400000 }, async () => {
  // The photo shows the invented person of this app, so no real face is needed.
  const photo = await page.evaluate(() => {
    const { studio } = window.twin, c = document.querySelector('#stage');
    studio.frame('face', 0); studio.followPerson(); studio.renderer.render(studio.scene, studio.camera);
    const o = document.createElement('canvas'); o.width = c.width * 2; o.height = c.height * 2;
    o.getContext('2d').drawImage(c, 0, 0, o.width, o.height);
    return o.toDataURL('image/jpeg', 0.95).split(',')[1];
  });
  const p = await newPage(), said = [];
  p.on('console', (m) => { if (/Face reader|Content Security/.test(m.text())) said.push(m.text()); });
  await p.goto(url);
  await p.check('#consent'); await p.click('#make'); await p.click('.skip'); // the head video
  await p.setInputFiles('#capture input[type=file]', { name: 'front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') });
  await p.click('.use', { timeout: 120000 });
  for (let i = 0; i < 4; i++) await p.click('.skip');
  // The last one starts the work. Without a graphics card that can take a minute, longer than a click is waited for.
  await p.evaluate(() => { setTimeout(() => document.querySelector('.skip').click()); });
  await p.waitForFunction(() => !document.getElementById('studio').hidden, null, { timeout: 300000 });
  assert.deepEqual(said.filter((t) => !/odml\.pa\.googleapis/.test(t)), []);
  const face = await p.evaluate(() => { let most = 0; for (const x of window.twin.human.face) most = Math.max(most, Math.abs(x)); return most; });
  assert.ok(face > 0.02 && face < 1.5, `the head changed by ${face}`);
  await p.context().close();
});

test('errors in the page reach the log without anything private', { timeout: 60000 }, async () => {
  const sent = page.waitForRequest((r) => r.url().endsWith('/report'));
  await page.evaluate(() => { setTimeout(() => { throw new TypeError('no "Asha" in C:\\Users\\asha\\a.jpg 9876543210'); }); });
  const facts = (await sent).postDataJSON();
  assert.deepEqual([facts.name, facts.message], ['TypeError', 'no <text> in <path> <number>']);
  assert.equal((await (await sent).response()).status(), 200);
});

test('says what to do when a part cannot be loaded, and works on the next try', { timeout: 180000 }, async () => {
  const p = await newPage();
  await p.route('**/assets/body.bin', (r) => r.abort());
  await p.goto(url); await p.click('#plain');
  await p.waitForSelector('#again:visible');
  assert.match(await p.textContent('#buildErrorText'), GONE);
  await p.unroute('**/assets/body.bin');
  await p.click('#again'); await inStudio(p);
  await p.context().close();

  const q = await newPage();
  await q.route('**/app.js', (r) => r.abort());
  await q.goto(url);
  assert.match(await q.textContent('.bootfail p'), GONE);
  await q.context().close();
});
