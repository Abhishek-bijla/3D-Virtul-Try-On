// Keeps saved twins in this browser only. Photos are never stored.
const open = () => new Promise((ok, fail) => {
  const r = indexedDB.open('3d-twin', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('twins');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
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
export const saveTwin = (twin) => run('readwrite', (s) => s.put(twin, 'last'));
export const loadTwin = () => run('readonly', (s) => s.get('last'));
export const hasTwin = async () => (await run('readonly', (s) => s.count('last'))) > 0;
// The saved looks have small pictures of the twin, so they go with it.
export const deleteTwin = () => run('readwrite', (s) => { s.delete('looks'); return s.delete('last'); });
export const loadLooks = async () => (await run('readonly', (s) => s.get('looks'))) ?? [];
export const saveLooks = (looks) => run('readwrite', (s) => s.put(looks, 'looks'));
