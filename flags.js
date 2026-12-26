// Switches for parts of the app. flags.json turns a part off for everybody without a new version; add ?flags=name:off to the address to try it in one tab.
const usual = { backups: true, lightMode: true, errorReports: true, staging: false };
const mine = Object.fromEntries((new URLSearchParams(location.search).get('flags') ?? '').split(',').map((x) => x.split(':')).filter(([k, v]) => k in usual && ['on', 'off'].includes(v)).map(([k, v]) => [k, v === 'on']));
let set = {};
export const on = (name) => mine[name] ?? set[name] ?? usual[name];
// Resolves when the file is read. Without it, or with nonsense in it, everything stays as usual.
export const flagsRead = fetch(new URL('flags.json', import.meta.url), { signal: AbortSignal.timeout?.(4000) }).then((r) => (r.ok ? r.json() : {}))
  .then((f) => { set = Object.fromEntries(Object.entries(f).filter(([k, v]) => k in usual && typeof v === 'boolean')); }).catch(() => {});
