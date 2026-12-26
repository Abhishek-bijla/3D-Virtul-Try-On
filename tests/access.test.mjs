// Tests of contrast, keyboard, reduced motion, scroll positions and broken parts. Run: node --test tests/access.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';

const need = createRequire(import.meta.url), { chromium } = need('playwright'), axe = await fs.readFile(need.resolve('axe-core/axe.min.js'), 'utf8');
const root = process.env.APP ?? fileURLToPath(new URL('..', import.meta.url));
let server, browser, url, page;
before(async () => {
  server = spawn(process.platform === 'win32' ? 'python' : 'python3', [path.join(root, 'serve.py'), '--no-browser', '--port', '0']);
  url = await new Promise((ok, no) => { server.stdout.on('data', (d) => { const m = /http:\/\/\S+\d/.exec(d); if (m) ok(m[0]); }); server.on('exit', () => no(new Error('The server stopped.'))); });
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(60000);
}, { timeout: 60000 });
after(async () => { await browser?.close(); server?.kill(); });

const theme = (t) => page.evaluate((x) => { document.documentElement.dataset.theme = x; document.getAnimations().forEach((a) => a.finish()); }, t); // colours fade for a moment
const faults = async (where) => {
  await page.evaluate(axe);
  const found = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
  return found.violations.flatMap((v) => v.nodes.map((n) => `${where}: ${v.id} ${n.target} ${n.any[0]?.message ?? n.failureSummary}`.slice(0, 260)));
};
const TABS = ['Body', 'Face', 'Hair', 'Clothes', 'Jewelry', 'Tattoos', 'Poses', 'Light', 'Looks'];

test('no WCAG 2.2 AA fault on the start page, in both themes', { timeout: 60000 }, async () => {
  await page.goto(url); await page.waitForSelector('html[data-ready]');
  const all = [];
  for (const t of ['dark', 'light']) { await theme(t); all.push(...await faults(`start ${t}`)); }
  assert.deepEqual(all, []);
});

test('the keyboard alone makes a person, changes the hair and moves around', { timeout: 120000 }, async () => {
  const at = () => page.evaluate(() => document.activeElement.id || document.activeElement.textContent);
  const reach = async (id, most = 60) => { for (let i = 0; i < most; i++) { if (await at() === id) return; await page.keyboard.press('Tab'); } assert.fail(`Tab does not reach ${id}`); };
  await page.evaluate(() => document.activeElement.blur());
  await reach('plain'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.getElementById('studio').hidden);
  await page.evaluate(() => { const { studio } = window.twin; studio.renderer.setAnimationLoop(null); setInterval(() => studio.draw(performance.now()), 3000); });
  await reach('tab-Body');
  while (await at() !== 'tab-Hair') await page.keyboard.press('ArrowRight');
  const first = await page.evaluate(() => window.twin.state.hair);
  for (let i = 0; i < 80; i++) { await page.keyboard.press('Tab'); if (await page.evaluate(() => document.activeElement.matches('.picks .thumb[aria-pressed=false][data-id]'))) break; }
  const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return [s.outlineStyle, parseFloat(s.outlineWidth)]; });
  assert.deepEqual(ring, ['solid', 3], 'the place of the keyboard can be seen');
  await page.keyboard.press('Enter');
  await page.waitForFunction((was) => window.twin.state.hair !== was, first);
});

test('no WCAG 2.2 AA fault in any tab, in both themes', { timeout: 200000 }, async () => {
  const all = [], names = await page.evaluate(() => [...document.querySelectorAll('#tabs button')].map((b) => b.textContent));
  for (const name of TABS) assert.ok(names.includes(name), name);
  for (const name of names) {
    await page.evaluate((id) => document.getElementById(id).click(), `tab-${name}`);
    for (const t of ['dark', 'light']) { await theme(t); all.push(...await faults(`${name} ${t}`)); }
  }
  assert.deepEqual([...new Set(all)], []);
});

test('nothing on the page moves by itself for people who asked for less motion', async () => {
  assert.deepEqual(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName ?? a.transitionProperty).filter((n) => !/color/.test(n))), []);
});

test('coming back to a tab shows the same place', { timeout: 30000 }, async () => {
  const to = (name) => page.evaluate((id) => document.getElementById(id).click(), `tab-${name}`), top = () => page.evaluate(() => document.getElementById('pages').scrollTop);
  await to('Clothes'); await page.evaluate(() => { document.getElementById('pages').scrollTop = 900; });
  await to('Light'); assert.equal(await top(), 0);
  await to('Clothes'); assert.ok(Math.abs(await top() - 900) < 5, `${await top()}`);
  await page.fill('#find', 'fade'); await page.waitForFunction(() => /fade/i.test(document.getElementById('pages').textContent));
  await to('Clothes'); assert.ok(Math.abs(await top() - 900) < 5, 'also after a search');
});

test('a part that breaks says so, and the others go on', { timeout: 30000 }, async () => {
  const to = (name) => page.evaluate((id) => document.getElementById(id).click(), `tab-${name}`);
  await page.evaluate(() => { window.kept = window.twin.state.jewelry; window.twin.state.jewelry = null; });
  await to('Jewelry');
  assert.match(await page.textContent('#pages [role=alert]'), /rest of the app still works/);
  await to('Light'); assert.ok(await page.isVisible('text="Evening"'));
  await page.evaluate(() => { window.twin.state.jewelry = window.kept; });
  await to('Jewelry'); assert.equal(await page.isVisible('#pages [role=alert]'), false);
});
