// Loads the app's own files. A connection that stalls is dropped and tried again, and a failure says what to do.
const STALL = 20000, TRIES = 5, FIRST = 300, LONGEST = 6000;
let bytes = 0;
const watchers = new Set();
// Calls fn with the number of bytes loaded so far, until the returned function is called.
export function watch(fn) { watchers.add(fn); fn(bytes); return () => watchers.delete(fn); }

class LoadError extends Error {
  constructor(url, why, again) {
    super(`${url.pathname.split('/').pop()}: ${why}`);
    this.name = 'LoadError';
    this.again = again; // worth another try
    this.after = 0; // how long the server asks to wait
    this.friendly = again ? 'A part of the app could not be loaded. If you closed the black 3D Twin window, start it again. Then press Try again.' : 'A part of the app is missing. Start 3D Twin again, or download it again.';
  }
}

async function once(url, stall) {
  const stop = new AbortController();
  let timer = 0;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), stall); };
  alive();
  try {
    const r = await fetch(url, { signal: stop.signal });
    if (!r.ok) {
      const e = new LoadError(url, r.status, r.status >= 500 || r.status === 429);
      e.after = Math.min(LONGEST, (+r.headers.get('Retry-After') || 0) * 1000);
      throw e;
    }
    const parts = [], reader = r.body.getReader();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      parts.push(value);
      size += value.length;
      bytes += value.length;
      for (const f of watchers) f(bytes);
    }
    if (parts.length === 1 && !parts[0].byteOffset && parts[0].buffer.byteLength === size) return parts[0].buffer;
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all.buffer;
  } catch (e) {
    throw e instanceof LoadError ? e : new LoadError(url, stop.signal.aborted ? 'no answer' : e.message, true);
  } finally { clearTimeout(timer); }
}

// Each wait may be twice as long as the one before. The random part keeps many pages from asking again at the same moment.
export const pauseBefore = (n, first = FIRST) => { const most = Math.min(LONGEST, first * 2 ** n); return most / 2 + Math.random() * most / 2; };

const loading = new Map(); // two parts of the app that ask for the same file at the same time share one request
export function loadBytes(url, options) {
  const key = String(url);
  if (!loading.has(key)) loading.set(key, load(new URL(url), options).finally(() => loading.delete(key)));
  return loading.get(key);
}
async function load(url, { stall = STALL, tries = TRIES, first = FIRST } = {}) {
  for (let n = 0; ; n++) {
    try { return await once(url, stall); } catch (e) {
      if (!e.again || n >= tries - 1) throw e;
      await new Promise((ok) => setTimeout(ok, Math.max(e.after, pauseBefore(n, first))));
    }
  }
}
export const loadJson = async (url, options) => JSON.parse(new TextDecoder().decode(await loadBytes(url, options)));
