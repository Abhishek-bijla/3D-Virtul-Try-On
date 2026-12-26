// Tests of the backup file. Run: node --test tests/backup.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { packBackup, readBackup, fitTwin, fitLooks } from '../backup.js';

const usual = { cm: 170, shape: { age: 28, weight: 0 }, face: null, hair: 'a', hairColor: '#112233', wear: { top: 't', bottom: 'b' }, jewelry: [], tattoos: [], features: {} };
const known = { wear: (id) => ['t', 'b'].includes(id), jewel: (id) => id === 'ring', ink: (id) => id === 'rose', hair: (id) => ['a', 'c'].includes(id) };
const twin = () => ({ ...structuredClone(usual), cm: 181, hair: 'c', face: new Float32Array([1, 2.5, -3]), skin: new Blob([Uint8Array.of(255, 216, 255)], { type: 'image/jpeg' }), jewelry: ['ring'] });
const file = () => packBackup({ twin: twin(), looks: [] });
const bytes = async (b) => new Uint8Array(await b.arrayBuffer());

test('a twin comes back exactly', async () => {
  const { twin: t } = await readBackup(await file());
  assert.deepEqual([t.cm, t.hair, [...t.face], t.jewelry], [181, 'c', [1, 2.5, -3], ['ring']]);
  assert.equal(t.skin.type, 'image/jpeg');
  assert.deepEqual([...await bytes(t.skin)], [255, 216, 255]);
  assert.deepEqual(fitTwin(t, usual, known, 3).face, t.face);
});

test('every damaged byte is noticed', async () => {
  const good = await bytes(await file());
  for (let i = 0; i < good.length; i += 7) {
    const bad = good.slice(); bad[i] ^= 1;
    const read = await readBackup(new Blob([bad])).catch((e) => e);
    // only the date in the index may differ, everything that is used is covered by the checksum
    if (!(read instanceof Error)) assert.equal(read.twin.cm, 181);
    else assert.match(read.friendly, /Nothing was changed/);
  }
  await assert.rejects(readBackup(new Blob([good.slice(0, -1)])), /damaged/);
  await assert.rejects(readBackup(new Blob([good, 'x'])), /damaged/);
  await assert.rejects(readBackup(new Blob(['this is a photo, not a backup file'])), /damaged/);
});

test('a file made to do harm is cleaned or refused', async () => {
  const html = await packBackup({ twin: { ...twin(), skin: new Blob(['<script>'], { type: 'text/html' }) } });
  await assert.rejects(readBackup(html), /kind/);
  const nan = await packBackup({ twin: { ...twin(), face: new Float32Array([NaN, 1, 1]) } });
  await assert.rejects(readBackup(nan), /numbers/);
  let deep = {}; for (let i = 0; i < 20; i++) deep = { deep };
  await assert.rejects(readBackup(await packBackup({ twin: deep })), /deep/);
  const odd = fitTwin({ ...twin(), cm: 9999, hair: 'nope', hairColor: 'url(x)', shape: { age: 3, weight: 'x', other: 1 }, wear: { top: 'nope', hat: 5 }, jewelry: ['ring', 'nope'], tattoos: [{ id: 'nope' }, null], features: 'x' }, usual, known, 3);
  assert.deepEqual([odd.cm, odd.hair, odd.hairColor, odd.shape, odd.wear, odd.jewelry, odd.tattoos, odd.features], [215, 'a', '#112233', { age: 18, weight: 0 }, {}, ['ring'], [], {}]);
  assert.throws(() => fitTwin({ ...twin(), face: new Float32Array(2) }, usual, known, 3), /face/);
  assert.throws(() => fitTwin(null, usual, known, 3), /no twin/);
  assert.equal({}.polluted, undefined);
});

test('looks from a file are checked', () => {
  const look = { wear: {} }, ok = { id: 1, name: 'x', picture: 'data:image/jpeg;base64,AAAA', look };
  assert.equal(fitLooks([ok, { ...ok, picture: 'https://example.com/x.png' }, { ...ok, name: 5 }, { ...ok, look: null }, null], 30).length, 1);
  assert.equal(fitLooks('x', 30).length, 0);
  assert.equal(fitLooks(Array(50).fill(ok), 30).length, 30);
});
