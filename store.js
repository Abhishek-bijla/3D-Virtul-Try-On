// Keeps saved twins in this browser only. Photos are never stored.
const KEEP = 3; // how many earlier versions stay behind the last one
const open = () => new Promise((ok, fail) => {
  const r = indexedDB.open('3d-twin', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('twins');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
  r.onblocked = () => fail(new Error('blocked'));
});
async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction('twins', mode);
      const req = action(tx.objectStore('twins'));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  } finally { db.close(); }
}
const write = (twin, keep) => run('readwrite', (s) => {
  const last = s.get('last'), when = s.get('when'), before = s.get('before');
  before.onsuccess = () => { // the three answers come in order, so this is the last of them
    const older = before.result ?? [];
    if (last.result) older.unshift({ when: when.result ?? null, twin: last.result });
    s.put(older.slice(0, keep), 'before');
    s.put(Date.now(), 'when');
    s.put(twin, 'last');
  };
  return last;
});
// All or nothing: a save that fails leaves the old twin as it was. With little space the earlier versions go first.
export async function saveTwin(twin) {
  try { await write(twin, KEEP); } catch (e) {
    if (e?.name !== 'QuotaExceededError') throw e;
    await write(twin, 0);
  }
  navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear it by itself
}
export const loadTwin = () => run('readonly', (s) => s.get('last'));
export const hasTwin = async () => (await run('readonly', (s) => s.count('last'))) > 0;
// The twins that were saved before the last one, newest first: [{ when, twin }]
export const earlierTwins = async () => (await run('readonly', (s) => s.get('before'))) ?? [];
// The saved looks and earlier versions show or hold the same person, so they go with it.
export const deleteTwin = () => run('readwrite', (s) => { s.delete('looks'); s.delete('before'); s.delete('when'); return s.delete('last'); });
// Everything that is kept, and the way to put it back after a deletion by mistake.
export const everything = async () => { const all = {}; for (const k of ['last', 'when', 'before', 'looks']) all[k] = await run('readonly', (s) => s.get(k)); return all; };
export const putBack = (all) => run('readwrite', (s) => { let r; for (const [k, v] of Object.entries(all)) if (v !== undefined) r = s.put(v, k); return r ?? s.count(); });
export const loadLooks = async () => (await run('readonly', (s) => s.get('looks'))) ?? [];
export const saveLooks = (looks) => run('readwrite', (s) => s.put(looks, 'looks'));
