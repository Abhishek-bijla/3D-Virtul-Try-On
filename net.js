// Loads the app's own files. A connection that stalls is dropped and tried again, and a failure says what to do.
const STALL = 20000, WAITS = [400, 1500];
let bytes = 0;
const watchers = new Set();
// Calls fn with the number of bytes loaded so far, until the returned function is called.
export function watch(fn) { watchers.add(fn); fn(bytes); return () => watchers.delete(fn); }

class LoadError extends Error {
  constructor(url, why, again) {
    super(`${url.pathname.split('/').pop()}: ${why}`);
    this.name = 'LoadError';
    this.again = again; // worth another try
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
    if (!r.ok) throw new LoadError(url, r.status, r.status >= 500);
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

export async function loadBytes(url, { stall = STALL, waits = WAITS } = {}) {
  for (let n = 0; ; n++) {
    try { return await once(new URL(url), stall); } catch (e) {
      if (!e.again || n >= waits.length) throw e;
      await new Promise((ok) => setTimeout(ok, waits[n]));
    }
  }
}
export const loadJson = async (url, options) => JSON.parse(new TextDecoder().decode(await loadBytes(url, options)));
