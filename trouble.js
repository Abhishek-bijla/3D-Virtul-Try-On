// Error tracking. What goes wrong in the page is told to the app's own server, which writes it to logs/server.log beside its own errors
// (serve.py --errors shows a summary). Nothing leaves this computer, and no names, photos, measurements or addresses are sent:
// only the kind of error, its text without anything that could be private, the place in the code and the version.
import { on } from './flags.js';

const MOST = 20; // for one visit, so an error that repeats itself cannot flood the log
const seen = new Map();
let works = true;

const clean = (text) => String(text).replace(/(blob|data|file|https?):\S*/g, '<address>').replace(/[A-Za-z]:\\\S*|\/(home|Users)\/\S*/g, '<path>').replace(/["'“”‘’][^"'“”‘’]*["'“”‘’]/g, '<text>').replace(/\d{5,}/g, '<number>').slice(0, 200);
const place = (e) => /([\w.-]+\.m?js):(\d+):\d+/.exec(e.stack ?? '')?.slice(1, 3).join(':') ?? '';

export function note(e, kind = 'error') {
  const facts = { kind, name: String(e?.name ?? 'Error').slice(0, 40), message: clean(e?.message ?? e), at: place(e ?? {}) };
  const key = `${facts.name}|${facts.message}|${facts.at}`;
  if (seen.has(key)) { seen.get(key).times++; return; }
  if (seen.size >= MOST) return;
  seen.set(key, { ...facts, times: 1 });
  if (!works || !on('errorReports')) return;
  fetch('report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(facts), keepalive: true })
    .then((r) => { if (!r.ok) works = r.status === 429; }).catch(() => {}); // a plain web host has no such address, so it is not asked again
}
export const troubles = () => [...seen.values()];

export function track() {
  addEventListener('error', (e) => { if (e.error) note(e.error); });
  addEventListener('unhandledrejection', (e) => note(e.reason, 'promise'));
  // errors that the app catches and answers itself are printed, and count as well
  const print = console.error;
  console.error = (...all) => { print(...all); const e = all.find((x) => x instanceof Error); if (e) note(e, 'handled'); };
}
