// The hairstyles: what each one is called, and how to put it on a person.
import * as THREE from 'three';
import { bodyField, closeField, rootsOf, grow, scalpShade, random } from './hairgrow.js';
import { smooth, lerp } from './hairline.js';
import { hairMaterialFor } from './hairlook.js';
import { texture, ready } from './look.js';

export { hairMaterialFor };

// ---------------------------------------------------------------- recipes (lengths in decimetres)

// a barber shaves the neck clean under short sides
const neck = (side, low, top, o) => (side <= 0.2 && low < 0.1 && !o.scalp && !o.fade ? { fade: [6.75, 7.25], len: { ...(o.len ?? { top, side, back: side, front: top }), low: 0 } } : {});
const cut = (top, side, low, o = {}) => ({ short: true, n: 4200, w: 0.085, fine: 0.018, seg: 7, vol: 0.1, stiff: 0.14, lift: 0.45, len: { top, side, low, back: side, front: top }, clump: [260, 0.35], strips: [0, 1, 1, 3, 3], edge: [3, 4, 4], mess: 0.1, taper: 0.5, turn: 0.5, baby: 240, babyLen: 0.14, ...neck(side, low, top, o), ...o });
const long = (length, o = {}) => ({ n: 1330, w: 0.168, seg: 22, vol: 0.13, stiff: 0.22, lift: 0.25, hug: 0.4, comb: 'part', part: 'middle', sweep: 0.3, len: { top: length + 1.1, front: length + 0.95, side: length + 0.15, back: length + 0.1, low: length - 0.5 }, clump: [90, 0.35], mess: 0.05, vary: 0.05, turn: 0.22, topY: [6.5, 8.4], baby: 200, rows: 150, ...o });
const tie = (at, kind, o = {}) => ({ at, kind, ...o });
const up = (ties, o = {}) => ({ n: 1500, w: 0.13, seg: 12, vol: 0.05, len: { top: 1, side: 1 }, ties, strips: [0, 0, 0, 1], edge: [1, 3], mess: 0.03, baby: 340, babyLen: 0.22, turn: 0.12, ...o });
const afro = (size, o = {}) => ({ short: true, n: 2300, w: 0.2, seg: 5, vol: size, curl: [0.05, 0.3, 1, 0.3], stiff: 2, lift: 0.95, comb: 'up', free: true, hug: 0, mess: 0.4, vary: 0.22, len: { top: size * 0.85, side: size * 0.72, back: size * 0.8, low: size * 0.45 }, fade: [6.6, 7.4], strips: [6, 6, 7], edge: [6, 7], clump: [0, 0], turn: 1.6, taper: 0.9, baby: 200, babyLen: 0.12, shell: { n: 3200, seg: 4, out: size * 0.9, len: size * 0.3 + 0.13, w: 0.16 }, shine: 0.35, ...o });

const at = { crown: [0, 8.2, -0.2], high: [0, 8.36, 0.05], top: [0, 8.47, 0.45], mid: [0, 7.7, -0.38], low: [0, 7.05, -0.28], nape: [0, 6.8, -0.18] };
const full = (r) => smooth(r.chin, -0.03, 0.08), lip = (r) => smooth(r.lip, -0.012, 0.03);
const beard = (len, tint, o = {}) => ({ again: (k, t) => beard(len * k, Math.min(1, tint * t), o), slot: 'beard', tint, len0: len, n: 5200, w: 0.06, beard: (r) => { const a = full(r) * (o.chin ? o.chin(r) : 1), b = lip(r); return b > a ? { d: b, len: Math.min(len, 0.085), fine: true } : { d: a, len: len * (0.4 + 0.6 * smooth(r.ax, 0.62, 0.2)) }; }, ...o });

// Braids, twists and locs: the scalp is divided into sections, and each carries one.
const rope = (kind, r, o, size) => ({ n: 6500, w: 0.1, seg: 22, baby: 0, clump: [0, 0], curl: null, shine: kind === 'loc' ? 0.35 : 0.6, line: {}, ...o, n: 6500, ...(o.plait ? { len: { top: 0.3, side: 0.3 } } : { plait: { kind, r, size } }) });

// Beards with their own outline. The shape says how far inside a point is, in decimetres, for the part on the chin and jaw and for the moustache.
const shaped = (len, tint, shape, o = {}) => ({ again: (k, t) => shaped(len * k, Math.min(1, tint * t), shape, { ...o, k }), slot: 'beard', tint, len0: len, n: 9000, w: 0.036, crisp: true, even: true, spread: 2.05, rep: 2, ...o,
  beard: (r) => { const g = shape(r, len, o.k ?? 1), a = smooth(g.chin ?? -1, -0.012, 0.03), b = smooth(g.lip ?? -1, -0.01, 0.018); return b > a ? { d: b, len: g.lipLen ?? Math.min(len, 0.085), fine: true, flow: g.flow, vol: g.vol, lift: g.up } : { d: a * (g.fade ?? 1), thin: g.thin && a * g.thin, len: g.len ?? len }; } });
const along = (T, x) => { let i = 0; while (i < T.length - 2 && T[i + 1][0] < x) i++; return lerp(T[i][1], T[i + 1][1], smooth(x, T[i][0], T[i + 1][0])); };
const JAW = [[0, 6.1], [0.24, 6.13], [0.39, 6.24], [0.54, 6.42], [0.67, 6.64], [0.9, 6.7]];
const jaw = (r) => r.y - along(JAW, r.ax), soul = (r, w = 0.055) => Math.min(w - r.ax, 6.5 - r.y, r.y - 6.2, r.z - 1); // the tuft below the lower lip
const lipLow = (r) => 6.705 - 0.1 * Math.min(1, r.ax / 0.26) ** 2; // where the upper lip begins
const sideways = (side, down) => [side, down, 0.03];
const chinOnly = (r) => r.z - 1.12 + 0.85 * r.ax; // nothing under the chin or on the neck
const natural = (r, down = 0) => ({ lipLen: 0.09, flow: r.lip > -0.02 && r.lip > r.chin ? (t, side) => sideways(side * (0.12 + 2.2 * r.ax), -0.75 - down * r.ax * 4) : null }); // a moustache that covers the groove below the nose
// hairs that run together in a point, and curl up by so much
const pointed = (r, curl) => (t, side) => { const e = smooth(r.ax, 0.06, 0.22), tip = smooth(r.ax, 0.15, 0.24), bend = smooth(t, 0.3, 0.8) * tip; return [side * (0.4 + 0.6 * smooth(r.ax, 0, 0.09)) * (1 - 0.35 * bend * curl), -0.3 - 0.3 * r.ax + Math.min(0.12, 6.69 - 0.14 * r.ax - r.y) * 4 * smooth(r.ax, 0.02, 0.2) + bend * curl * 1.25, 0.04 + 0.16 * e]; };

const R = {
  // short, mostly masculine
  buzz: ['Buzz cut', 'Very short', 'm', cut(0.05, 0.045, 0.04, { n: 6500, w: 0.075, soft: 0.45, seg: 2, lift: 0.75, comb: 'whorl', clump: [0, 0], strips: [3, 4], vol: 0.0, baby: 0, scalp: 1 })],
  buzz_fade: ['Buzz cut with fade', 'Very short', 'm', cut(0.06, 0.04, 0.0, { n: 6500, w: 0.075, soft: 0.45, seg: 2, lift: 0.75, comb: 'whorl', clump: [0, 0], strips: [3, 4], vol: 0.0, fade: [7.2, 7.85], baby: 0, scalp: 0.9 })],
  induction: ['Shaved close', 'Very short', 'm', cut(0.045, 0.04, 0.03, { n: 5000, w: 0.06, soft: 0.6, seg: 2, lift: 0.8, comb: 'whorl', clump: [0, 0], strips: [4, 5], vol: 0.02, baby: 0, scalp: 0.75 })],
  crew: ['Crew cut', 'Short', 'm', cut(0.24, 0.13, 0.05, { n: 3900, w: 0.085, comb: 'forward', lift: 0.7, stand: 0.6, len: { top: 0.2, front: 0.3, side: 0.13, back: 0.14, low: 0.0 }, fade: [6.8, 7.6] })],
  ivy: ['Ivy League', 'Short', 'm', cut(0.42, 0.2, 0.08, { comb: 'part', part: 'left', lift: 0.5, sweep: 0.1, fade: [6.8, 7.6] })],
  crop: ['Textured crop, low fade', 'Short', 'm', cut(0.46, 0.09, 0.0, { comb: 'forward', lift: 0.5, vol: 0.12, mess: 0.2, clump: [240, 0.55], len: { top: 0.46, front: 0.5, side: 0.09, back: 0.1, low: 0.0 }, fade: [6.8, 7.6], topY: [7.55, 7.95] })],
  french: ['French crop', 'Short', 'm', cut(0.36, 0.08, 0.0, { comb: 'forward', lift: 0.3, mess: 0.08, vary: 0.06, len: { top: 0.42, front: 0.56, side: 0.08, back: 0.09, low: 0.0 }, fade: [6.9, 7.7] })],
  caesar: ['Caesar cut', 'Short', 'm', cut(0.28, 0.2, 0.1, { comb: 'forward', lift: 0.35, len: { top: 0.28, front: 0.36, side: 0.2, back: 0.2, low: 0.1 } })],
  spiky: ['Spiky', 'Short', 'm', cut(0.5, 0.18, 0.07, { comb: 'forward', lift: 0.95, stand: 1.6, vol: 0.05, hug: 0.02, mess: 0.4, clump: [130, 0.85], taper: 0.3 })],
  tousled: ['Messy short', 'Short', 'm', cut(0.6, 0.32, 0.14, { comb: 'whorl', lift: 0.7, stand: 0.4, mess: 0.5, clump: [170, 0.6], vol: 0.2 })],
  low_fade: ['Low fade', 'Fades', 'm', cut(0.4, 0.1, 0.0, { comb: 'forward', lean: 0.35, lift: 0.55, stand: 0.35, mess: 0.12, fade: [6.75, 7.4] })],
  mid_fade: ['Mid fade', 'Fades', 'm', cut(0.5, 0.08, 0.0, { comb: 'forward', lean: -0.3, lift: 0.6, stand: 0.45, mess: 0.12, fade: [6.95, 7.8] })],
  high_fade: ['High fade', 'Fades', 'm', cut(0.55, 0.05, 0.0, { comb: 'part', part: 'left', lift: 0.6, stand: 0.45, fade: [7.2, 7.95] })],
  taper: ['Taper with side part', 'Fades', 'm', cut(0.72, 0.13, 0.0, { comb: 'part', part: 'left', lift: 0.5, sweep: 0.5, vol: 0.16, mess: 0.05, seg: 9, fade: [6.75, 7.55] })],
  quiff_fade: ['Quiff with fade', 'Fades', 'm', cut(0.8, 0.07, 0.0, { comb: 'back', lift: 0.9, stiff: 0.34, vol: 0.22, mess: 0.07, seg: 10, len: { top: 0.7, front: 0.9, side: 0.07, back: 0.09, low: 0.0 }, fade: [6.95, 7.8], topY: [7.66, 7.98], clump: [200, 0.5] })],
  flat_top: ['Flat top', 'Fades', 'm', cut(0.4, 0.07, 0.0, { comb: 'up', lift: 1, stand: 2, free: true, mess: 0.08, vary: 0.03, clump: [0, 0], len: { top: 0.3, front: 0.42, side: 0.07, back: 0.09, low: 0 }, fade: [7.3, 7.95], strips: [1, 3] })],
  quiff: ['Quiff', 'Medium', 'm', cut(0.85, 0.15, 0.04, { comb: 'back', lift: 0.9, stiff: 0.36, vol: 0.24, seg: 10, mess: 0.07, len: { top: 0.75, front: 0.98, side: 0.15, back: 0.16, low: 0.0 }, topY: [7.6, 7.98], clump: [200, 0.45] })],
  pompadour: ['Pompadour', 'Medium', 'm', cut(1.1, 0.14, 0.03, { comb: 'back', lift: 0.95, stiff: 0.45, vol: 0.28, seg: 12, mess: 0.04, len: { top: 0.95, front: 1.15, side: 0.14, back: 0.16, low: 0.0 }, topY: [7.6, 7.98], clump: [200, 0.3] })],
  side_part: ['Classic side part', 'Medium', 'm', cut(0.85, 0.17, 0.05, { comb: 'part', part: 'left', lift: 0.42, vol: 0.15, sweep: 0.55, mess: 0.04, seg: 11 })],
  side_right: ['Right side part', 'Medium', 'm', cut(0.8, 0.18, 0.05, { comb: 'part', part: 'right', lift: 0.45, vol: 0.17, sweep: 0.5, mess: 0.05, seg: 11 })],
  comb_over: ['Comb over with fade', 'Fades', 'm', cut(0.95, 0.07, 0.0, { comb: 'part', part: 'left', px: 0.42, lift: 0.5, vol: 0.18, sweep: 0.6, mess: 0.035, seg: 11, fade: [7.0, 7.8] })],
  slick: ['Slicked back', 'Medium', 'm', cut(1.1, 0.5, 0.3, { comb: 'back', lift: 0.2, vol: 0.07, seg: 12, mess: 0.03, clump: [220, 0.35], strips: [0, 0, 1], len: { top: 1.2, front: 1.3, side: 0.9, back: 0.6, low: 0.3 }, shine: 1.35 })],
  undercut: ['Undercut, swept back', 'Fades', 'm', cut(1.3, 0.05, 0.04, { comb: 'back', lift: 0.6, stiff: 0.25, vol: 0.2, seg: 12, mess: 0.06, len: { top: 1.3, front: 1.4, side: 0.05, back: 0.06, low: 0.0 }, topY: [7.72, 7.86] })],
  fringe_m: ['Textured fringe', 'Medium', 'm', cut(0.75, 0.12, 0.02, { comb: 'forward', lift: 0.5, vol: 0.2, mess: 0.15, clump: [200, 0.6], seg: 10, len: { top: 0.78, front: 0.72, side: 0.12, back: 0.13, low: 0.02 }, topY: [7.5, 7.95], fade: [6.75, 7.5] })],
  curtains_m: ['Curtains', 'Medium', 'm', cut(1.1, 0.24, 0.06, { comb: 'part', part: 'middle', lift: 0.55, stiff: 0.2, vol: 0.15, seg: 13, n: 2600, w: 0.11, mess: 0.05, topY: [7.45, 7.85], len: { top: 1.0, front: 1.12, side: 0.24, back: 0.24, low: 0.06 } })],
  curly_top: ['Curly top with fade', 'Curly', 'm', cut(0.75, 0.09, 0.0, { comb: 'whorl', lift: 0.8, stand: 0.5, vol: 0.4, seg: 9, w: 0.11, n: 3000, curl: [0.075, 0.34, 0.8, 0.4], clump: [240, 0.55], strips: [6, 6, 7], edge: [7, 4], fade: [7.1, 7.8], shine: 0.6 })],
  curly_short: ['Short curls', 'Curly', 'm', cut(0.6, 0.38, 0.2, { comb: 'whorl', lift: 0.75, stand: 0.4, vol: 0.3, seg: 8, w: 0.11, n: 3300, curl: [0.07, 0.32, 0.8, 0.4], clump: [280, 0.5], strips: [6, 6, 7], edge: [7, 4], shine: 0.6 })],
  curly_mop: ['Curly mop', 'Curly', 'm', cut(1.1, 0.8, 0.4, { comb: 'whorl', lift: 0.7, vol: 0.45, seg: 13, w: 0.12, n: 2200, curl: [0.1, 0.45, 0.7, 0.5], clump: [220, 0.55], strips: [6, 6, 7], edge: [7, 4], shine: 0.6 })],
  wavy_m: ['Wavy, medium length', 'Medium', 'm', cut(1.2, 0.85, 0.5, { comb: 'back', lift: 0.7, stiff: 0.35, vol: 0.32, seg: 14, w: 0.15, n: 1900, curl: [0.055, 0.75, 0.4, 0.5], clump: [150, 0.55], strips: [2, 2, 1, 3] })],
  waves: ['360 waves', 'Very short', 'm', cut(0.09, 0.08, 0.03, { n: 6500, w: 0.08, soft: 0.4, seg: 2, lift: 0.35, comb: 'whorl', clump: [0, 0], strips: [7, 3], vol: 0.0, fade: [6.9, 7.5], baby: 0, scalp: 0.95, shine: 0.6 })],
  receding: ['Short, receding', 'Short', 'm', cut(0.28, 0.17, 0.07, { comb: 'forward', lift: 0.5, line: { recede: 0.22, up: 0.04 }, n: 1800 })],
  long_m: ['Shoulder length, swept back', 'Long', 'm', long(1.9, { comb: 'back', lift: 0.6, stiff: 0.4, vol: 0.22, mess: 0.09, curl: [0.035, 0.9, 0.4, 0.8], strips: [1, 2, 2, 3] })],
  long_loose_m: ['Long and loose', 'Long', 'm', long(2.5, { part: 'middle', lift: 0.35, vol: 0.18, mess: 0.09, strips: [1, 2, 3], fall: 0.4 })],
  bun_m: ['Man bun', 'Tied up', 'm', up([tie(at.crown, 'bun', { r: 0.26, n2: 200 })], { mess: 0.06 })],
  top_knot: ['Top knot with undercut', 'Tied up', 'm', up([tie(at.high, 'bun', { r: 0.24, n2: 190 })], { upTo: 7.65, len: { top: 0.05, side: 0.05, low: 0.03 } })],
  pony_m: ['Low ponytail, men', 'Tied up', 'm', up([tie(at.low, 'tail', { len: 1.3, r: 0.17, n2: 150, out: 0.1 })], { mess: 0.06 })],

  // modern cuts
  fluffy: ['Fluffy fringe, taper', 'Modern', 'm', cut(0.85, 0.1, 0.0, { comb: 'forward', lift: 0.7, stiff: 0.24, vol: 0.27, mess: 0.1, seg: 12, curl: [0.022, 0.9, 0.25, 0.7], clump: [150, 0.62], stop: 7.72, len: { top: 0.85, front: 0.82, side: 0.1, back: 0.12, low: 0.0 }, topY: [7.45, 7.95], fade: [6.75, 7.5] })],
  brush_up: ['Brushed up, mid fade', 'Modern', 'm', cut(0.62, 0.07, 0.0, { comb: 'back', lift: 0.95, stiff: 0.6, vol: 0.12, mess: 0.13, seg: 8, clump: [260, 0.6], len: { top: 0.5, front: 0.68, side: 0.07, back: 0.08, low: 0.0 }, topY: [7.62, 7.98], fade: [6.95, 7.8] })],
  slick_fade: ['Slick back, skin fade', 'Modern', 'm', cut(1.15, 0.06, 0.0, { comb: 'back', lift: 0.45, stiff: 0.2, vol: 0.13, seg: 13, mess: 0.025, clump: [240, 0.3], len: { top: 1.15, front: 1.3, side: 0.06, back: 0.07, low: 0.0 }, topY: [7.66, 7.92], fade: [7.0, 7.8], shine: 1.3 })],
  side_sweep: ['Side sweep, taper', 'Modern', 'm', cut(0.95, 0.11, 0.0, { comb: 'part', part: 'left', px: 0.38, lift: 0.75, stiff: 0.24, vol: 0.24, sweep: 0.15, seg: 12, mess: 0.07, clump: [200, 0.45], topY: [7.55, 7.92], fade: [6.75, 7.5] })],
  flow: ['Middle part flow', 'Modern', 'm', cut(1.35, 0.7, 0.35, { comb: 'part', part: 'middle', lift: 0.6, stiff: 0.24, vol: 0.2, seg: 15, n: 2200, w: 0.12, mess: 0.06, sweep: 0.5, curl: [0.03, 0.8, 0.4, 0.6], len: { top: 1.25, front: 1.35, side: 0.7, back: 0.7, low: 0.35 } })],
  mullet: ['Modern mullet', 'Modern', 'm', cut(0.7, 0.13, 0.7, { comb: 'forward', lift: 0.55, vol: 0.2, mess: 0.15, seg: 12, clump: [210, 0.55], curl: [0.03, 0.6, 0.6, 0.6], len: { top: 0.7, front: 0.6, side: 0.13, back: 0.75, low: 0.8 }, topY: [7.5, 7.95] })],
  wavy_top: ['Wavy top, low fade', 'Modern', 'm', cut(0.95, 0.09, 0.0, { comb: 'back', lift: 0.8, stiff: 0.3, vol: 0.3, seg: 14, w: 0.1, n: 3400, mess: 0.08, curl: [0.055, 0.5, 0.5, 0.4], clump: [170, 0.6], len: { top: 0.95, front: 1.0, side: 0.09, back: 0.1, low: 0.0 }, topY: [7.6, 7.95], fade: [6.8, 7.6] })],
  side_fringe_m: ['Side-swept fringe', 'Modern', 'm', cut(0.8, 0.13, 0.03, { comb: 'forward', lean: 0.55, lift: 0.4, vol: 0.18, seg: 11, mess: 0.06, clump: [220, 0.5], len: { top: 0.85, front: 0.85, side: 0.13, back: 0.14, low: 0.0 }, topY: [7.5, 7.95] })],
  two_block: ['Korean two-block', 'Modern', 'm', cut(1.0, 0.09, 0.06, { comb: 'forward', lean: 0.3, lift: 0.55, stiff: 0.22, vol: 0.2, mess: 0.04, stop: 7.6, seg: 13, n: 3400, w: 0.1, clump: [220, 0.45], len: { top: 0.95, front: 0.95, side: 0.09, back: 0.1, low: 0.0 }, fade: [6.7, 7.4], topY: [7.42, 7.78] })],
  edgar: ['Edgar cut', 'Modern', 'm', cut(0.42, 0.05, 0.0, { comb: 'forward', lift: 0.22, vol: 0.07, mess: 0.03, vary: 0.02, seg: 9, clump: [0, 0], len: { top: 0.5, front: 0.6, side: 0.05, back: 0.06, low: 0.0 }, topY: [7.62, 7.86], fade: [7.1, 7.85] })],
  textured_quiff: ['Textured quiff, drop fade', 'Modern', 'm', cut(0.75, 0.07, 0.0, { comb: 'back', lift: 0.95, stiff: 0.42, vol: 0.2, mess: 0.2, seg: 10, clump: [170, 0.7], len: { top: 0.6, front: 0.86, side: 0.07, back: 0.09, low: 0.0 }, topY: [7.62, 7.96], fade: [6.85, 7.75] })],
  faux_hawk: ['Faux hawk, high fade', 'Modern', 'm', cut(0.6, 0.06, 0.0, { comb: 'back', lift: 1, stiff: 0.8, stand: 1.1, vol: 0.08, mess: 0.12, seg: 8, ridge: 0.14, clump: [200, 0.65], len: { top: 0.55, front: 0.65, side: 0.06, back: 0.2, low: 0.0 }, topY: [7.6, 7.95], fade: [7.05, 7.85] })],
  spiky_fade: ['Soft spikes, mid fade', 'Modern', 'm', cut(0.48, 0.07, 0.0, { comb: 'forward', lift: 0.95, stand: 1.3, vol: 0.05, hug: 0.05, mess: 0.24, clump: [180, 0.8], taper: 0.35, len: { top: 0.44, front: 0.5, side: 0.07, back: 0.08, low: 0.0 }, topY: [7.6, 7.95], fade: [6.95, 7.8] })],
  curly_fringe: ['Curly fringe, taper', 'Modern', 'm', cut(0.8, 0.1, 0.0, { comb: 'forward', lift: 0.7, vol: 0.34, w: 0.11, n: 3000, curl: [0.075, 0.36, 0.8, 0.4], clump: [230, 0.55], strips: [6, 6, 7], edge: [7, 4], shine: 0.65, len: { top: 0.8, front: 0.85, side: 0.1, back: 0.12, low: 0.0 }, topY: [7.5, 7.95], fade: [6.8, 7.6] })],
  gentleman: ['Gentleman\'s cut', 'Modern', 'm', cut(0.7, 0.2, 0.06, { comb: 'part', part: 'left', lift: 0.5, vol: 0.13, sweep: 0.35, seg: 11, mess: 0.03, clump: [220, 0.3], fade: [6.75, 7.5], shine: 1.2 })],
  french_bob: ['French bob', 'Modern', 'f', long(0.6, { sweep: 0.05, vol: 0.2, len: { top: 1.55, front: 1.55, side: 0.8, back: 0.8, low: 0.28 }, vary: 0.02, curl: [0.02, 1.0, 0.3, 0.8], fringe: { n: 340, len: 0.84, from: 0.9, wide: 0.6 } })],
  italian_bob: ['Italian bob', 'Modern', 'f', long(0.95, { part: 'left', vol: 0.34, seg: 22, curl: [0.045, 1.5, 0.25, 1.1], clump: [110, 0.4], len: { top: 2.0, front: 2.0, side: 1.15, back: 1.15, low: 0.45 }, shine: 1.2 })],
  bixie: ['Bixie', 'Modern', 'f', cut(1.15, 0.8, 0.4, { comb: 'part', part: 'left', lift: 0.45, vol: 0.26, sweep: 0.1, seg: 12, n: 2100, w: 0.13, vary: 0.16, mess: 0.09, len: { top: 1.2, front: 1.4, side: 0.95, back: 0.6, low: 0.4 } })],
  glass: ['Glass hair lob', 'Modern', 'f', long(1.35, { vol: 0.12, vary: 0.012, mess: 0.012, clump: [0, 0], shine: 1.45 })],
  wolf: ['Wolf cut', 'Modern', 'f', long(1.3, { n: 1350, vary: 0.24, vol: 0.32, mess: 0.09, curl: [0.04, 0.8, 0.4, 0.8], strips: [2, 3, 3], clump: [130, 0.5], fringe: { n: 260, len: 1.05, from: 0.9, wide: 0.6, open: 0.7, vol: 0.12 } })],
  butterfly: ['Butterfly layers', 'Modern', 'f', long(2.5, { vary: 0.2, vol: 0.36, curl: [0.07, 1.5, 0.25, 1.4], seg: 26, part: 'middle', clump: [90, 0.5], fringe: { n: 240, len: 1.5, from: 0.9, wide: 0.52, open: 1.7, lift: 0.4, vol: 0.18 } })],
  blowout: ['Smooth blowout', 'Modern', 'f', long(2.2, { vol: 0.32, part: 'left', seg: 26, curl: [0.05, 2.0, 0.2, 1.6], clump: [100, 0.35], shine: 1.25 })],
  hush: ['Hush cut', 'Modern', 'f', long(1.9, { vary: 0.22, vol: 0.2, seg: 22, mess: 0.04, clump: [140, 0.45], fringe: { n: 280, len: 0.98, from: 0.9, wide: 0.62, open: 0.3, vol: 0.09 } })],

  // more shapes, men
  wolf_m: ['Wolf cut, short', 'Modern', 'm', cut(0.95, 0.42, 0.85, { comb: 'forward', lift: 0.55, stiff: 0.24, vol: 0.13, seg: 13, n: 3000, w: 0.1, mess: 0.08, curl: [0.012, 1.0, 0.2, 0.8], clump: [130, 0.6], len: { top: 0.95, front: 0.8, side: 0.42, back: 0.85, low: 0.85 }, topY: [7.3, 7.95] })],
  bowl: ['Bowl cut', 'Modern', 'm', cut(0.95, 0.05, 0.0, { comb: 'forward', lift: 0.3, stiff: 0.2, vol: 0.12, mess: 0.02, vary: 0.02, seg: 13, clump: [0, 0], stop: 7.36, len: { top: 1.0, front: 0.78, side: 0.05, back: 0.06, low: 0.0 }, topY: [7.35, 7.6], fade: [6.75, 7.4], shine: 1.2 })],
  mohawk: ['Mohawk, shaved sides', 'Modern', 'm', cut(0.95, 0.03, 0.0, { comb: 'back', lift: 1, stiff: 1.4, stand: 1.8, vol: 0.02, mess: 0.08, seg: 9, ridge: 0.13, clump: [150, 0.6], len: { top: 0.9, front: 0.95, side: 0.03, back: 0.5, low: 0.0 }, topY: [7.55, 7.95], fade: [7.1, 7.9] })],
  high_tight: ['High and tight', 'Fades', 'm', cut(0.2, 0.0, 0.0, { comb: 'forward', lift: 0.8, stand: 0.8, n: 5000, w: 0.075, mess: 0.05, vol: 0.02, clump: [0, 0], len: { top: 0.18, front: 0.24, side: 0.0, back: 0.0, low: 0.0 }, topY: [7.7, 7.95], fade: [7.45, 7.95] })],
  butch: ['Butch cut', 'Very short', 'm', cut(0.15, 0.11, 0.0, { comb: 'forward', lift: 0.8, stand: 0.7, n: 5600, w: 0.075, mess: 0.05, vol: 0.0, clump: [0, 0], fade: [6.75, 7.4] })],
  ang_fringe: ['Angular fringe, high fade', 'Modern', 'm', cut(0.85, 0.05, 0.0, { comb: 'forward', lean: 1.0, lift: 0.4, stiff: 0.2, vol: 0.14, mess: 0.04, seg: 12, clump: [170, 0.55], stop: 7.72, len: { top: 0.75, front: 1.0, side: 0.05, back: 0.06, low: 0.0 }, topY: [7.62, 7.9], fade: [7.15, 7.85] })],
  comma: ['Comma hair', 'Modern', 'm', cut(1.05, 0.12, 0.0, { comb: 'part', part: 'left', px: 0.34, lift: 0.5, stiff: 0.24, vol: 0.17, sweep: 0.12, seg: 14, mess: 0.03, clump: [220, 0.35], stop: 7.66, len: { top: 0.95, front: 1.05, side: 0.12, back: 0.14, low: 0.0 }, topY: [7.5, 7.88], fade: [6.75, 7.5], shine: 1.2 })],
  mid_short: ['Middle part, taper', 'Modern', 'm', cut(1.0, 0.11, 0.0, { comb: 'part', part: 'middle', lift: 0.8, stiff: 0.3, vol: 0.24, sweep: 0.05, seg: 14, mess: 0.03, clump: [140, 0.45], stop: 7.56, topY: [7.45, 7.85], fade: [6.75, 7.5], shine: 1.1 })],
  perm_block: ['Soft perm, two-block', 'Curly', 'm', cut(0.95, 0.09, 0.0, { comb: 'forward', lean: 0.35, lift: 0.65, vol: 0.28, n: 3200, w: 0.1, seg: 20, curl: [0.042, 0.55, 0.3, 0.5], clump: [140, 0.7], stop: 7.62, len: { top: 0.95, front: 0.92, side: 0.09, back: 0.1, low: 0.0 }, topY: [7.45, 7.82], fade: [6.7, 7.4] })],
  hard_part: ['Hard part, skin fade', 'Fades', 'm', cut(0.62, 0.04, 0.0, { comb: 'part', part: 'left', px: 0.46, lift: 0.35, vol: 0.08, sweep: 0.4, seg: 11, mess: 0.015, clump: [0, 0], topY: [7.72, 7.9], fade: [7.2, 7.9], shine: 1.3 })],
  contour: ['Executive side part', 'Medium', 'm', cut(0.95, 0.16, 0.0, { comb: 'part', part: 'left', lift: 0.55, vol: 0.15, sweep: 0.8, seg: 13, mess: 0.015, clump: [0, 0], topY: [7.55, 7.9], fade: [6.7, 7.4], shine: 1.35 })],
  bro_flow: ['Bro flow', 'Medium', 'm', cut(1.5, 0.85, 0.5, { comb: 'back', lift: 0.6, stiff: 0.3, vol: 0.2, seg: 16, n: 2400, w: 0.12, mess: 0.03, curl: [0.02, 1.3, 0.2, 0.8], clump: [100, 0.5] })],
  long_under: ['Long top, shaved sides', 'Fades', 'm', cut(1.6, 0.03, 0.0, { comb: 'back', lift: 0.5, stiff: 0.22, vol: 0.16, seg: 17, mess: 0.02, clump: [110, 0.45], stop: 7.35, len: { top: 1.6, front: 1.75, side: 0.03, back: 0.04, low: 0.0 }, topY: [7.7, 7.9], fade: [7.1, 7.85], shine: 1.2 })],
  curl_drop: ['Curls, drop fade', 'Curly', 'm', cut(0.55, 0.05, 0.0, { comb: 'whorl', lift: 0.8, vol: 0.2, w: 0.1, n: 3400, seg: 20, curl: [0.055, 0.28, 0.7, 0.3], clump: [260, 0.6], strips: [6, 6, 7], edge: [7, 4], stop: 7.75, shine: 0.6, topY: [7.6, 7.92], fade: [7.05, 7.8] })],
  layered_m: ['Shoulder layers', 'Long', 'm', long(1.0, { vol: 0.2, part: 'middle', curl: [0.035, 1.2, 0.2, 1.0], vary: 0.16, seg: 20, clump: [100, 0.5] })],
  brushed_fringe: ['Straight fringe, taper', 'Medium', 'm', cut(0.72, 0.09, 0.0, { comb: 'forward', lift: 0.3, vol: 0.12, mess: 0.02, vary: 0.04, seg: 11, clump: [0, 0], stop: 7.7, len: { top: 0.72, front: 0.68, side: 0.09, back: 0.1, low: 0.0 }, topY: [7.55, 7.85], fade: [6.75, 7.45], shine: 1.2 })],

  // newer cuts
  n_burst: ['Burst fade, textured top', 'Fades', 'm', cut(0.6, 0.05, 0.12, { comb: 'forward', lift: 0.8, stiff: 0.3, vol: 0.18, mess: 0.11, seg: 10, clump: [190, 0.6], stop: 7.8, len: { top: 0.6, front: 0.62, side: 0.03, back: 0.3, low: 0.1 }, topY: [7.55, 7.92], fade: [6.9, 7.7] })],
  n_modern_mullet: ['Modern mullet, tapered sides', 'Modern', 'm', cut(0.85, 0.1, 0.9, { comb: 'forward', lift: 0.6, stiff: 0.26, vol: 0.18, mess: 0.07, seg: 14, n: 3400, w: 0.1, curl: [0.02, 0.9, 0.25, 0.7], clump: [140, 0.55], stop: 7.74, len: { top: 0.85, front: 0.8, side: 0.1, back: 0.85, low: 0.9 }, topY: [7.45, 7.9] })],
  n_ivy_wave: ['Wavy Ivy League', 'Short', 'm', cut(0.62, 0.18, 0.06, { comb: 'part', part: 'left', lift: 0.6, vol: 0.2, sweep: 0.3, seg: 13, curl: [0.022, 0.6, 0.3, 0.5], mess: 0.04, clump: [170, 0.5], fade: [6.75, 7.5] })],
  n_slick_mid: ['Slick side part, mid fade', 'Fades', 'm', cut(0.95, 0.06, 0.0, { comb: 'part', part: 'left', px: 0.42, lift: 0.5, stiff: 0.24, vol: 0.18, sweep: 0.75, seg: 13, mess: 0.012, clump: [0, 0], topY: [7.62, 7.9], fade: [7.0, 7.78], shine: 1.35 })],
  n_long_quiff: ['Loose quiff, scissor cut', 'Medium', 'm', cut(1.05, 0.3, 0.12, { comb: 'back', lift: 0.95, stiff: 0.45, vol: 0.27, seg: 14, mess: 0.05, curl: [0.018, 0.9, 0.2, 0.7], clump: [150, 0.45], len: { top: 0.95, front: 1.15, side: 0.32, back: 0.32, low: 0.1 }, topY: [7.45, 7.9] })],
  n_curl_part: ['Curly side part, taper', 'Curly', 'm', cut(0.8, 0.12, 0.0, { comb: 'part', part: 'left', lift: 0.8, vol: 0.26, sweep: 0.4, n: 3200, w: 0.1, seg: 20, curl: [0.045, 0.45, 0.4, 0.4], clump: [170, 0.65], topY: [7.5, 7.9], fade: [6.75, 7.5], shine: 0.8 })],
  n_crop_wave: ['Wavy crop, low fade', 'Fades', 'm', cut(0.55, 0.07, 0.0, { comb: 'forward', lift: 0.65, vol: 0.2, mess: 0.07, seg: 13, curl: [0.03, 0.4, 0.4, 0.35], clump: [200, 0.6], stop: 7.8, topY: [7.58, 7.93], fade: [6.85, 7.6] })],
  n_flow_mid: ['Middle flow to the ears', 'Medium', 'm', cut(1.35, 0.62, 0.22, { comb: 'part', part: 'middle', lift: 0.7, stiff: 0.28, vol: 0.24, sweep: 0.35, seg: 16, n: 2800, w: 0.11, mess: 0.03, curl: [0.02, 1.0, 0.2, 0.8], clump: [120, 0.45], len: { top: 1.25, front: 1.4, side: 0.62, back: 0.55, low: 0.2 }, shine: 1.15 })],
  n_long_layers: ['Long face-framing layers', 'Long', 'f', long(2.7, { part: 'middle', vol: 0.24, seg: 28, curl: [0.045, 1.9, 0.15, 1.6], vary: 0.2, clump: [100, 0.4], fringe: { n: 200, len: 1.9, from: 0.9, wide: 0.5, open: 1.9, lift: 0.4, vol: 0.14 }, shine: 1.2 })],
  n_sleek_long: ['Sleek, long and straight', 'Long', 'f', long(3.0, { part: 'middle', vol: 0.09, seg: 28, mess: 0.01, vary: 0.015, clump: [0, 0], shine: 1.4 })],
  n_beach: ['Beach waves', 'Long', 'f', long(2.2, { part: 'left', vol: 0.27, seg: 30, curl: [0.055, 0.95, 0.25, 0.9], vary: 0.12, mess: 0.06, clump: [110, 0.5] })],
  n_blunt_fringe: ['Blunt bob with fringe', 'Modern', 'f', long(0.8, { part: 'middle', vol: 0.13, mess: 0.012, vary: 0.01, clump: [0, 0], len: { top: 1.9, front: 1.75, side: 0.95, back: 0.95, low: 0.25 }, fringe: { n: 340, len: 0.86, from: 0.9, wide: 0.62, open: 0.05, vol: 0.07 }, shine: 1.35 })],

  // big, full hair
  vol_quiff: ['High-volume quiff', 'Volume', 'm', cut(1.15, 0.09, 0.0, { comb: 'back', lift: 1, stiff: 0.55, vol: 0.36, seg: 13, mess: 0.05, clump: [150, 0.45], len: { top: 1.0, front: 1.25, side: 0.1, back: 0.12, low: 0.0 }, topY: [7.55, 7.95], fade: [6.8, 7.6] })],
  vol_pomp: ['Tall pompadour, fade', 'Volume', 'm', cut(1.35, 0.06, 0.0, { comb: 'back', lift: 1, stiff: 0.7, vol: 0.4, seg: 14, mess: 0.02, clump: [120, 0.35], len: { top: 1.15, front: 1.45, side: 0.07, back: 0.09, low: 0.0 }, topY: [7.62, 7.95], fade: [6.95, 7.75], shine: 1.25 })],
  vol_side: ['Full side part', 'Volume', 'm', cut(1.1, 0.13, 0.0, { comb: 'part', part: 'left', px: 0.4, lift: 0.85, stiff: 0.32, vol: 0.34, sweep: 0.45, seg: 14, mess: 0.03, clump: [130, 0.4], len: { top: 1.05, front: 1.2, side: 0.14, back: 0.16, low: 0.0 }, topY: [7.5, 7.9], fade: [6.75, 7.5], shine: 1.2 })],
  vol_back: ['Thick, swept back', 'Volume', 'm', cut(1.35, 0.5, 0.2, { comb: 'back', lift: 0.8, stiff: 0.4, vol: 0.34, seg: 15, n: 3000, w: 0.1, mess: 0.04, curl: [0.022, 1.1, 0.2, 0.8], clump: [120, 0.45], len: { top: 1.3, front: 1.45, side: 0.55, back: 0.55, low: 0.2 } })],
  vol_money: ['Old money flow', 'Volume', 'm', cut(1.25, 0.32, 0.08, { comb: 'part', part: 'right', px: -0.36, lift: 0.75, stiff: 0.32, vol: 0.32, sweep: 0.9, seg: 15, n: 3200, w: 0.1, mess: 0.03, curl: [0.025, 1.2, 0.2, 0.8], clump: [110, 0.45], len: { top: 1.2, front: 1.35, side: 0.36, back: 0.36, low: 0.08 }, topY: [7.45, 7.9], shine: 1.15 })],
  vol_fluffy: ['Big fluffy fringe', 'Volume', 'm', cut(1.0, 0.14, 0.0, { comb: 'forward', lift: 0.85, stiff: 0.28, vol: 0.42, mess: 0.08, seg: 14, curl: [0.03, 0.8, 0.25, 0.7], clump: [150, 0.5], stop: 7.68, len: { top: 1.0, front: 1.0, side: 0.15, back: 0.17, low: 0.0 }, topY: [7.42, 7.9], fade: [6.75, 7.5] })],
  vol_crop: ['Thick textured crop', 'Volume', 'm', cut(0.62, 0.08, 0.0, { comb: 'forward', lift: 0.85, stiff: 0.3, vol: 0.3, mess: 0.16, seg: 10, clump: [190, 0.6], stop: 7.82, len: { top: 0.62, front: 0.55, side: 0.09, back: 0.1, low: 0.0 }, topY: [7.55, 7.95], fade: [6.9, 7.7] })],
  vol_waves: ['Thick waves, taper', 'Volume', 'm', cut(1.05, 0.13, 0.0, { comb: 'back', lift: 0.85, stiff: 0.34, vol: 0.4, seg: 18, w: 0.1, n: 3400, mess: 0.05, curl: [0.06, 0.6, 0.35, 0.45], clump: [130, 0.65], len: { top: 1.05, front: 1.15, side: 0.14, back: 0.16, low: 0.0 }, topY: [7.5, 7.92], fade: [6.75, 7.5] })],
  vol_curls: ['Big curls, taper', 'Volume', 'm', cut(1.0, 0.14, 0.0, { comb: 'whorl', lift: 0.85, stand: 0.3, vol: 0.34, seg: 20, w: 0.11, n: 3000, curl: [0.08, 0.36, 0.6, 0.4], clump: [230, 0.6], strips: [6, 6, 7], edge: [7, 4], stop: 7.74, shine: 0.7, len: { top: 0.8, front: 0.85, side: 0.15, back: 0.18, low: 0.0 }, topY: [7.45, 7.9], fade: [6.75, 7.5] })],
  vol_brush: ['Full brush up, low fade', 'Volume', 'm', cut(0.85, 0.09, 0.0, { comb: 'back', lift: 1, stiff: 0.9, vol: 0.22, mess: 0.1, seg: 11, clump: [180, 0.55], len: { top: 0.72, front: 0.92, side: 0.09, back: 0.11, low: 0.0 }, topY: [7.58, 7.95], fade: [6.8, 7.6] })],
  vol_long_m: ['Full and shoulder length', 'Volume', 'm', long(1.5, { comb: 'back', lift: 0.6, stiff: 0.3, vol: 0.25, curl: [0.035, 1.2, 0.2, 1.0], vary: 0.1, seg: 22, clump: [90, 0.5] })],
  vol_blow: ['Big bouncy blowout', 'Volume', 'f', long(2.3, { part: 'left', lift: 0.5, vol: 0.38, seg: 28, curl: [0.075, 1.9, 0.15, 1.7], vary: 0.1, clump: [90, 0.45], shine: 1.25 })],
  vol_model: ['Nineties supermodel', 'Volume', 'f', long(2.0, { px: 0.36, lift: 0.6, stiff: 0.3, vol: 0.4, seg: 26, sweep: 0.55, curl: [0.06, 1.6, 0.15, 1.4], vary: 0.18, clump: [100, 0.45], shine: 1.2 })],
  vol_holly: ['Hollywood waves', 'Volume', 'f', long(2.2, { px: 0.44, lift: 0.4, vol: 0.33, seg: 30, curl: [0.095, 1.15, 0.05, 1.1], vary: 0.03, mess: 0.015, clump: [70, 0.7], shine: 1.4 })],
  vol_soft: ['Full soft curls', 'Volume', 'f', long(1.9, { lift: 0.28, vol: 0.4, seg: 30, n: 1450, curl: [0.08, 0.75, 0.2, 1.3], vary: 0.1, clump: [120, 0.6], shine: 1.05 })],
  vol_bob: ['Round full bob', 'Volume', 'f', long(0.85, { part: 'left', lift: 0.5, vol: 0.36, seg: 24, curl: [0.03, 1.8, 0.1, 1.2], vary: 0.03, clump: [90, 0.35], len: { top: 2.0, front: 2.0, side: 1.15, back: 1.1, low: 0.4 }, shine: 1.3 })],
  vol_lob: ['Thick wavy lob', 'Volume', 'f', long(1.45, { px: 0.2, lift: 0.45, vol: 0.35, seg: 26, curl: [0.06, 1.0, 0.2, 1.0], vary: 0.06, clump: [95, 0.5], shine: 1.15 })],
  vol_layers: ['Full layers, curtain fringe', 'Volume', 'f', long(2.4, { lift: 0.5, vol: 0.38, seg: 28, curl: [0.06, 1.6, 0.15, 1.4], vary: 0.2, clump: [95, 0.45], shine: 1.15, fringe: { n: 260, len: 1.4, from: 0.9, wide: 0.52, open: 1.7, lift: 0.4, vol: 0.18 } })],

  // neatly combed
  cmb_wet: ['Wet look, combed back', 'Combed', 'm', cut(1.2, 0.3, 0.1, { comb: 'back', lift: 0.2, stiff: 0.16, vol: 0.05, seg: 13, mess: 0.01, clump: [190, 0.75], len: { top: 1.2, front: 1.35, side: 0.32, back: 0.32, low: 0.08 }, shine: 1.7 })],
  cmb_duck: ['Ducktail', 'Combed', 'm', cut(1.3, 0.5, 0.3, { comb: 'back', lift: 0.7, stiff: 0.4, vol: 0.17, seg: 15, n: 2700, w: 0.11, mess: 0.02, clump: [120, 0.45], len: { top: 1.25, front: 1.45, side: 0.48, back: 0.7, low: 0.4 }, shine: 1.4 })],
  cmb_low_side: ['Low side part', 'Combed', 'm', cut(0.95, 0.2, 0.04, { comb: 'part', part: 'left', px: 0.6, lift: 0.3, vol: 0.08, sweep: 0.55, seg: 13, mess: 0.01, clump: [0, 0], topY: [7.45, 7.9], fade: [6.75, 7.4], shine: 1.35 })],
  cmb_school: ['Neat school cut', 'Combed', 'm', cut(0.55, 0.16, 0.0, { comb: 'part', part: 'left', px: 0.42, lift: 0.3, vol: 0.06, sweep: 0.25, seg: 10, mess: 0.02, clump: [0, 0], topY: [7.55, 7.92], fade: [6.75, 7.4], shine: 1.1 })],
  cmb_forward: ['Combed forward, short', 'Combed', 'm', cut(0.36, 0.14, 0.0, { comb: 'forward', lift: 0.2, vol: 0.05, mess: 0.015, vary: 0.04, clump: [0, 0], len: { top: 0.38, front: 0.34, side: 0.14, back: 0.16, low: 0.0 }, topY: [7.5, 7.95], fade: [6.75, 7.5], shine: 1.15 })],
  cmb_mid_flat: ['Sleek middle part', 'Combed', 'm', cut(1.05, 0.22, 0.05, { comb: 'part', part: 'middle', lift: 0.25, stiff: 0.16, vol: 0.06, sweep: 0.55, seg: 14, mess: 0.01, clump: [0, 0], topY: [7.4, 7.85], fade: [6.75, 7.4], shine: 1.45 })],
  cmb_right: ['Side part, right, mid fade', 'Combed', 'm', cut(0.85, 0.07, 0.0, { comb: 'part', part: 'right', px: -0.44, lift: 0.55, stiff: 0.26, vol: 0.15, sweep: 0.5, seg: 12, mess: 0.015, clump: [0, 0], topY: [7.66, 7.92], fade: [6.95, 7.8], shine: 1.3 })],
  cmb_slick_taper: ['Slick back, taper', 'Combed', 'm', cut(1.0, 0.16, 0.0, { comb: 'back', lift: 0.35, stiff: 0.2, vol: 0.08, seg: 12, mess: 0.012, clump: [0, 0], len: { top: 0.95, front: 1.1, side: 0.17, back: 0.18, low: 0.0 }, topY: [7.5, 7.9], fade: [6.75, 7.45], shine: 1.45 })],
  cmb_wave: ['Side wave, vintage', 'Combed', 'm', cut(1.25, 0.18, 0.0, { comb: 'part', part: 'left', px: 0.46, lift: 0.7, stiff: 0.3, vol: 0.19, sweep: 0.4, seg: 18, mess: 0.01, curl: [0.02, 1.1, 0.05, 0.3], clump: [60, 0.5], len: { top: 1.0, front: 1.2, side: 0.18, back: 0.2, low: 0.0 }, topY: [7.55, 7.92], fade: [6.75, 7.4], shine: 1.45 })],
  cmb_back_f: ['Combed back, long', 'Combed', 'f', long(2.3, { comb: 'back', part: 'none', lift: 0.3, stiff: 0.22, vol: 0.12, mess: 0.012, vary: 0.03, clump: [0, 0], seg: 26, shine: 1.45 })],
  cmb_wet_f: ['Wet look, middle part', 'Combed', 'f', long(1.9, { part: 'middle', sweep: 0.7, lift: 0.15, vol: 0.05, mess: 0.015, vary: 0.05, clump: [170, 0.8], seg: 24, shine: 1.7 })],
  cmb_tuck: ['Sleek low side part, long', 'Combed', 'f', long(2.7, { px: -0.5, part: 'right', sweep: 0.75, vol: 0.1, mess: 0.01, vary: 0.015, clump: [0, 0], shine: 1.5 })],

  // more fades
  fd_crop_skin: ['French crop, skin fade', 'Fades', 'm', cut(0.4, 0.03, 0.0, { comb: 'forward', lift: 0.4, vol: 0.08, mess: 0.09, vary: 0.05, seg: 8, clump: [230, 0.55], stop: 7.84, len: { top: 0.4, front: 0.44, side: 0.03, back: 0.04, low: 0.0 }, topY: [7.7, 7.92], fade: [7.2, 7.88] })],
  fd_ivy: ['Ivy League, taper fade', 'Fades', 'm', cut(0.38, 0.1, 0.0, { comb: 'part', part: 'left', px: 0.4, lift: 0.6, vol: 0.07, sweep: 0.5, seg: 8, mess: 0.03, clump: [0, 0], topY: [7.6, 7.95], fade: [6.85, 7.65] })],
  fd_pomp_low: ['Pompadour, low fade', 'Fades', 'm', cut(1.1, 0.1, 0.0, { comb: 'back', lift: 0.95, stiff: 0.6, vol: 0.2, seg: 13, mess: 0.015, clump: [90, 0.3], len: { top: 0.95, front: 1.15, side: 0.1, back: 0.11, low: 0.0 }, topY: [7.6, 7.94], fade: [6.8, 7.6], shine: 1.35 })],
  fd_mohawk: ['Mohawk fade, short', 'Fades', 'm', cut(0.42, 0.04, 0.0, { comb: 'back', lift: 1, stiff: 0.9, stand: 1.3, vol: 0.03, mess: 0.06, seg: 7, ridge: 0.2, clump: [190, 0.45], len: { top: 0.38, front: 0.44, side: 0.04, back: 0.3, low: 0.0 }, topY: [7.55, 7.95], fade: [7.0, 7.85] })],
  fd_curly_high: ['Short curls, high fade', 'Fades', 'm', cut(0.38, 0.03, 0.0, { comb: 'whorl', lift: 0.85, vol: 0.13, w: 0.09, n: 3800, seg: 16, curl: [0.045, 0.22, 0.7, 0.25], clump: [320, 0.6], strips: [6, 6, 7], edge: [7, 4], stop: 7.82, shine: 0.6, topY: [7.7, 7.94], fade: [7.25, 7.9] })],
  fd_waves: ['Wavy fringe, low fade', 'Fades', 'm', cut(0.75, 0.08, 0.0, { comb: 'forward', lean: 0.4, lift: 0.6, vol: 0.18, seg: 16, w: 0.1, n: 3400, mess: 0.04, curl: [0.05, 0.5, 0.3, 0.45], clump: [160, 0.65], stop: 7.74, len: { top: 0.75, front: 0.78, side: 0.08, back: 0.09, low: 0.0 }, topY: [7.58, 7.92], fade: [6.85, 7.65] })],
  fd_mid_part: ['Curtains, mid fade', 'Fades', 'm', cut(0.95, 0.06, 0.0, { comb: 'part', part: 'middle', lift: 0.6, stiff: 0.26, vol: 0.17, sweep: 0.2, seg: 13, mess: 0.02, clump: [150, 0.45], stop: 7.68, topY: [7.6, 7.9], fade: [7.0, 7.8], shine: 1.15 })],
  fd_mullet: ['Mullet, faded sides', 'Fades', 'm', cut(0.6, 0.04, 0.6, { comb: 'forward', lift: 0.45, vol: 0.13, mess: 0.06, seg: 12, clump: [190, 0.5], len: { top: 0.55, front: 0.5, side: 0.04, back: 0.7, low: 0.75 }, topY: [7.6, 7.93] })],
  fd_brush: ['Short brush up, skin fade', 'Fades', 'm', cut(0.4, 0.03, 0.0, { comb: 'back', lift: 1, stiff: 0.9, vol: 0.05, mess: 0.05, seg: 7, clump: [220, 0.35], len: { top: 0.34, front: 0.44, side: 0.03, back: 0.04, low: 0.0 }, topY: [7.7, 7.93], fade: [7.2, 7.88] })],

  // more length and volume
  vol_side_f: ['Big side-swept hair', 'Volume', 'f', long(2.6, { px: -0.4, part: 'right', lift: 0.6, stiff: 0.3, vol: 0.38, seg: 24, sweep: 0.7, curl: [0.05, 1.8, 0.12, 1.5], vary: 0.12, clump: [90, 0.45], shine: 1.25 })],
  vol_straight: ['Thick and straight', 'Volume', 'f', long(2.6, { lift: 0.5, vol: 0.32, seg: 24, vary: 0.04, mess: 0.02, clump: [80, 0.3], shine: 1.3 })],
  vol_back_f: ['Swept back blowout', 'Volume', 'f', long(2.0, { comb: 'back', part: 'none', lift: 0.65, stiff: 0.32, vol: 0.3, seg: 26, curl: [0.045, 1.7, 0.12, 1.4], vary: 0.1, clump: [95, 0.45], shine: 1.25 })],
  vol_curl_fr: ['Full curls, side part', 'Volume', 'f', long(2.1, { px: 0.4, lift: 0.4, vol: 0.4, seg: 30, n: 1200, curl: [0.095, 0.62, 0.2, 0.9], vary: 0.08, clump: [130, 0.65], shine: 0.95 })],
  vol_mid_m: ['Full middle part', 'Volume', 'm', cut(1.2, 0.2, 0.04, { comb: 'part', part: 'middle', lift: 0.7, stiff: 0.36, vol: 0.23, sweep: 0.4, seg: 15, mess: 0.03, curl: [0.02, 1.0, 0.2, 0.7], clump: [120, 0.45], topY: [7.45, 7.88], fade: [6.75, 7.45], shine: 1.15 })],
  vol_slick: ['Full slick back, fade', 'Volume', 'm', cut(1.4, 0.07, 0.0, { comb: 'back', lift: 0.7, stiff: 0.34, vol: 0.26, seg: 15, mess: 0.02, clump: [110, 0.4], len: { top: 1.35, front: 1.5, side: 0.07, back: 0.09, low: 0.0 }, topY: [7.6, 7.92], fade: [6.9, 7.7], shine: 1.35 })],

  // more women's cuts
  lob_fringe: ['Long bob with fringe', 'Bobs', 'f', long(1.4, { vol: 0.18, vary: 0.02, mess: 0.02, shine: 1.25, fringe: { n: 330, len: 0.86, from: 0.9, wide: 0.6 } })],
  lob_curtain: ['Long bob, curtain fringe', 'Bobs', 'f', long(1.3, { vol: 0.24, curl: [0.03, 1.5, 0.15, 1.2], vary: 0.06, clump: [95, 0.45], fringe: { n: 250, len: 1.25, from: 0.9, wide: 0.52, open: 1.7, lift: 0.3, vol: 0.12 } })],
  bob_slick: ['Bob, combed back', 'Bobs', 'f', long(0.85, { comb: 'back', part: 'none', lift: 0.3, vol: 0.1, mess: 0.012, vary: 0.02, clump: [0, 0], len: { top: 1.9, front: 2.0, side: 1.1, back: 1.0, low: 0.35 }, shine: 1.5 })],
  long_v: ['Waist-length layers', 'Long', 'f', long(3.8, { vary: 0.16, vol: 0.24, seg: 30, n: 1150, curl: [0.04, 1.9, 0.15, 1.6], clump: [85, 0.45], part: 'middle', shine: 1.2 })],
  long_fr_side: ['Long, side-swept fringe', 'Long', 'f', long(2.5, { part: 'left', vol: 0.2, vary: 0.05, shine: 1.2, fringe: { n: 280, len: 1.1, from: 0.9, wide: 0.55, sweep: -0.9, lift: 0.25, vol: 0.1 } })],
  long_curl_fr: ['Long curls with fringe', 'Curly', 'f', long(2.2, { vol: 0.36, seg: 30, n: 1150, curl: [0.06, 0.62, 0.15, 0.8], clump: [140, 0.6], shine: 0.8, fringe: { n: 260, len: 1.0, from: 0.9, wide: 0.52, vol: 0.12 } })],
  curly_side: ['Loose curls, deep side part', 'Curly', 'f', long(1.6, { px: -0.42, part: 'right', vol: 0.27, seg: 28, n: 1200, curl: [0.075, 0.75, 0.15, 0.9], clump: [120, 0.65], shine: 0.9 })],
  pixie_fringe: ['Pixie, soft fringe', 'Short', 'f', cut(0.62, 0.35, 0.08, { comb: 'forward', lean: 0.2, lift: 0.4, vol: 0.18, mess: 0.04, seg: 10, vary: 0.05, n: 3400, w: 0.1, clump: [260, 0.3], len: { top: 0.68, front: 0.66, side: 0.38, back: 0.36, low: 0.08 }, fringe: { n: 260, len: 0.72, from: 0.9, wide: 0.6, sweep: -0.35 }, shine: 1.15 })],

  // more tied styles
  pony_sleek: ['Sleek high ponytail, straight', 'Tied up', 'f', up([tie(at.crown, 'tail', { len: 3.8, r: 0.22, lift: 0.2, weight: 7, n2: 260 })], { mess: 0.01, baby: 120, babyLen: 0.1, shine: 1.5 })],
  pony_side: ['Side ponytail, wavy', 'Tied up', 'f', up([tie([0.62, 7.0, -0.15], 'tail', { len: 2.4, r: 0.27, n2: 220, out: 0.1, push: [0.6, 0, 0.8], front: true, curl: [0.08, 0.9] })], { part: 'right', px: -0.36, shine: 1.15 })],
  pony_curtain: ['Ponytail, curtain fringe', 'Tied up', 'f', up([tie(at.mid, 'tail', { len: 2.4, r: 0.28, n2: 230, curl: [0.05, 1.2] })], { part: 'middle', fringe: { n: 240, len: 1.3, from: 0.9, wide: 0.5, open: 1.7, lift: 0.3, vol: 0.12 } })],
  bun_fringe: ['High bun with fringe', 'Buns', 'f', up([tie(at.high, 'bun', { r: 0.34, n2: 290 })], { fringe: { n: 330, len: 0.86, from: 0.9, wide: 0.6 } })],
  braid_low_side: ['Low braid, side part', 'Braids', 'f', up([tie(at.nape, 'braid', { len: 2.4, r: 0.21, out: 0.1 })], { part: 'left', px: 0.42, shine: 1.25 })],
  half_side: ['Half up, side part, waves', 'Long', 'f', long(2.4, { part: 'left', px: 0.36, ties: [tie(at.crown, 'tail', { len: 2.2, r: 0.16, out: 0.06, n2: 110, lift: 0 })], upTo: 7.5, vol: 0.24, curl: [0.075, 0.95, 0.2, 1.1], seg: 24, clump: [90, 0.5] })],

  // more shapes, women
  a_line: ['A-line bob', 'Bobs', 'f', long(0.85, { part: 'middle', vol: 0.14, vary: 0.015, mess: 0.02, len: { top: 1.95, front: 2.15, side: 1.2, back: 0.75, low: 0.1 }, shine: 1.35 })],
  micro_bob: ['Short bob, short fringe', 'Bobs', 'f', long(0.5, { sweep: 0.05, vol: 0.18, vary: 0.02, len: { top: 1.5, front: 1.5, side: 0.75, back: 0.78, low: 0.2 }, fringe: { n: 340, len: 0.66, from: 0.9, wide: 0.6 }, shine: 1.25 })],
  bob_side_deep: ['Deep side part bob', 'Bobs', 'f', long(0.85, { px: 0.45, vol: 0.26, curl: [0.03, 1.6, 0.15, 1.2], len: { top: 2.0, front: 2.05, side: 1.1, back: 1.1, low: 0.35 }, shine: 1.25 })],
  fringe_wavy: ['Waves with fringe', 'Long', 'f', long(2.1, { vol: 0.26, curl: [0.06, 1.0, 0.25, 1.1], seg: 24, clump: [95, 0.5], fringe: { n: 300, len: 0.92, from: 0.9, wide: 0.6 } })],
  collar: ['Collarbone cut', 'Medium', 'f', long(1.65, { px: 0.2, vol: 0.16, vary: 0.02, mess: 0.02, shine: 1.35 })],
  feather: ['Feathered layers', 'Long', 'f', long(1.9, { vary: 0.24, vol: 0.32, curl: [0.05, 1.7, 0.15, 1.5], seg: 24, sweep: 0.55, clump: [110, 0.5] })],
  mermaid: ['Very long waves', 'Long', 'f', long(3.5, { vol: 0.24, curl: [0.065, 1.3, 0.2, 1.2], seg: 32, clump: [85, 0.5] })],
  curly_fringe_f: ['Curls with fringe', 'Curly', 'f', long(1.2, { vol: 0.36, seg: 26, n: 1500, curl: [0.075, 0.45, 0.4, 0.4], clump: [150, 0.6], shine: 0.75, fringe: { n: 260, len: 0.95, from: 0.9, wide: 0.6, vol: 0.16 } })],
  side_deep: ['Deep side part, long', 'Long', 'f', long(2.4, { px: 0.46, vol: 0.26, curl: [0.035, 2.2, 0.15, 1.6], seg: 26, shine: 1.3 })],
  pixie_sleek: ['Sleek pixie', 'Short', 'f', cut(0.95, 0.28, 0.0, { comb: 'part', part: 'left', px: 0.44, lift: 0.25, vol: 0.1, sweep: -0.1, seg: 13, mess: 0.015, clump: [0, 0], len: { top: 0.95, front: 1.05, side: 0.3, back: 0.2, low: 0.0 }, fade: [6.75, 7.3], shine: 1.35 })],
  pixie_under: ['Undercut pixie', 'Short', 'f', cut(1.05, 0.06, 0.0, { comb: 'part', part: 'left', px: 0.42, lift: 0.5, stiff: 0.24, vol: 0.22, sweep: -0.1, seg: 13, mess: 0.03, clump: [130, 0.5], stop: 7.4, topY: [7.55, 7.85], fade: [6.8, 7.5] })],
  slick_f: ['Slicked back, short', 'Short', 'f', cut(1.3, 0.75, 0.35, { comb: 'back', lift: 0.25, vol: 0.06, seg: 15, n: 2600, w: 0.11, mess: 0.01, clump: [0, 0], shine: 1.5 })],

  // feminine
  pixie: ['Pixie', 'Short', 'f', cut(0.75, 0.4, 0.2, { comb: 'part', part: 'left', lift: 0.4, vol: 0.2, sweep: 0.05, seg: 10, n: 2300, w: 0.12, len: { top: 0.8, front: 0.9, side: 0.5, back: 0.35, low: 0.2 } })],
  pixie_long: ['Long pixie', 'Short', 'f', cut(1.1, 0.7, 0.3, { comb: 'part', part: 'left', lift: 0.4, vol: 0.26, sweep: 0.0, seg: 11, n: 2000, w: 0.13, len: { top: 1.2, front: 1.35, side: 0.8, back: 0.55, low: 0.25 } })],
  pixie_messy: ['Tousled pixie', 'Short', 'f', cut(0.7, 0.45, 0.25, { comb: 'forward', lean: 0.3, lift: 0.6, vol: 0.26, mess: 0.4, clump: [170, 0.6], seg: 9 })],
  bob_chin: ['Chin-length bob', 'Bobs', 'f', long(0.75, { sweep: 0.12, vol: 0.24, part: 'left', len: { top: 1.75, front: 1.75, side: 0.95, back: 1.0, low: 0.35 }, vary: 0.03 })],
  bob_middle: ['Bob, middle part', 'Bobs', 'f', long(0.75, { sweep: 0.08, vol: 0.2, len: { top: 1.8, front: 1.85, side: 1.0, back: 1.05, low: 0.35 }, vary: 0.025, shine: 1.2 })],
  bob_fringe: ['Bob with fringe', 'Bobs', 'f', long(0.75, { sweep: 0.08, vol: 0.22, len: { top: 1.75, front: 1.8, side: 1.0, back: 1.0, low: 0.35 }, fringe: { n: 330, len: 0.86, from: 0.9, wide: 0.6 } })],
  bob_wavy: ['Wavy bob', 'Bobs', 'f', long(0.8, { part: 'right', vol: 0.3, curl: [0.06, 0.6, 0.4, 0.8], seg: 18, strips: [2, 2, 1, 3], len: { top: 1.9, front: 1.95, side: 1.1, back: 1.1, low: 0.4 }, mess: 0.09 })],
  lob: ['Long bob', 'Bobs', 'f', long(1.35, { part: 'left', vol: 0.2 })],
  lob_wavy: ['Wavy long bob', 'Bobs', 'f', long(1.45, { vol: 0.26, curl: [0.065, 0.75, 0.35, 0.9], seg: 19, n: 1250, strips: [2, 2, 1, 3], mess: 0.08 })],
  straight: ['Long and straight', 'Long', 'f', long(3.0, { shine: 1.2 })],
  straight_side: ['Long, side part', 'Long', 'f', long(2.8, { part: 'left', vol: 0.24 })],
  straight_very: ['Very long, straight', 'Long', 'f', long(4.4, { seg: 22, n: 1050, shine: 1.2 })],
  fringe_long: ['Long with full fringe', 'Long', 'f', long(2.7, { n: 1220, fringe: { n: 330, len: 0.86, from: 0.9, wide: 0.6 } })],
  curtain: ['Curtain fringe', 'Long', 'f', long(2.4, { n: 1200, vol: 0.2, curl: [0.03, 1.2, 0.3, 1.2], fringe: { n: 260, len: 1.35, from: 0.9, wide: 0.52, open: 1.7, lift: 0.3, vol: 0.12 } })],
  layers: ['Long layers', 'Long', 'f', long(2.5, { vary: 0.26, vol: 0.3, curl: [0.04, 1.1, 0.35, 1.2], strips: [1, 2, 3, 3], part: 'right' })],
  shag: ['Shag', 'Medium', 'f', long(1.4, { n: 1250, vary: 0.34, vol: 0.34, mess: 0.16, curl: [0.05, 0.7, 0.5, 0.8], strips: [2, 3, 3], fringe: { n: 260, len: 1.0, from: 0.9, wide: 0.6, open: 0.35, vol: 0.12 } })],
  wavy_long: ['Long waves', 'Long', 'f', long(2.7, { vol: 0.28, curl: [0.085, 0.95, 0.3, 1.2], seg: 24, n: 900, w: 0.21, strips: [2, 2, 1], clump: [80, 0.5] })],
  wavy_side: ['Side-swept waves', 'Long', 'f', long(2.6, { part: 'left', px: 0.45, vol: 0.34, curl: [0.1, 1.05, 0.25, 1.1], seg: 24, n: 900, w: 0.21, strips: [2, 2, 1], clump: [70, 0.55] })],
  beach: ['Beach waves', 'Long', 'f', long(2.0, { vol: 0.26, mess: 0.13, vary: 0.14, curl: [0.06, 0.65, 0.6, 0.9], seg: 23, n: 980, w: 0.18, strips: [2, 3, 3], clump: [130, 0.55] })],
  curly_long: ['Long curls', 'Curly', 'f', long(2.3, { vol: 0.42, curl: [0.12, 0.6, 0.3, 0.7], seg: 31, n: 660, w: 0.22, strips: [2, 6, 6], clump: [150, 0.6], mess: 0.12, shine: 0.7 })],
  curly_mid: ['Shoulder-length curls', 'Curly', 'f', long(1.3, { vol: 0.44, curl: [0.1, 0.45, 0.4, 0.6], seg: 28, n: 950, w: 0.2, strips: [6, 6, 7], clump: [190, 0.55], mess: 0.16, shine: 0.6 })],
  curly_bob: ['Curly bob', 'Curly', 'f', long(0.8, { vol: 0.46, part: 'left', curl: [0.09, 0.38, 0.5, 0.5], seg: 24, n: 1100, w: 0.19, strips: [6, 6, 7], clump: [210, 0.5], mess: 0.2, shine: 0.6, len: { top: 1.7, front: 1.7, side: 1.1, back: 1.1, low: 0.5 } })],
  coily_long: ['Long coils', 'Curly', 'f', long(1.8, { vol: 0.55, curl: [0.07, 0.28, 0.9, 0.4], seg: 28, n: 780, w: 0.24, strips: [6, 7], clump: [230, 0.35], mess: 0.3, shine: 0.45, shell: null })],
  afro_small: ['Short afro', 'Afro', 'u', afro(0.26, { n: 2600, w: 0.15, seed: 781 })],
  afro: ['Afro', 'Afro', 'u', afro(0.52, { seed: 788 })],
  afro_big: ['Big afro', 'Afro', 'u', afro(0.82, { len: { top: 0.55, side: 0.5, back: 0.55, low: 0.35 }, vary: 0.1, shell: { n: 4300, seg: 4, out: 0.78, len: 0.34, w: 0.19 }, seed: 795 })],
  afro_fade: ['Afro with fade', 'Afro', 'm', afro(0.55, { len: { top: 0.55, side: 0.16, back: 0.2, low: 0.0 }, vol: 0.05, fade: [7.0, 7.7], shell: null, n: 3600, w: 0.2, seed: 802 })],
  afro_puff: ['Afro puff', 'Afro', 'f', up([tie(at.high, 'bun', { r: 0.5, flat: 0.85, n2: 0, stray: 0, puff: 0.5 })], { strips: [6, 6, 0], shine: 0.45 })],
  space_puffs: ['Two puffs', 'Afro', 'f', up([tie([0.45, 8.2, 0.05], 'bun', { n2: 0, stray: 0, puff: 0.4, r: 0.4 }), tie([-0.45, 8.2, 0.05], 'bun', { n2: 0, stray: 0, puff: 0.4, r: 0.4 })], { strips: [6, 6, 0], shine: 0.45, part: 'middle' })],

  // gathered
  pony_high: ['High ponytail', 'Tied up', 'f', up([tie(at.high, 'tail', { len: 3.0, r: 0.3, lift: 0.3, weight: 6.5, n2: 260 })])],
  pony_mid: ['Ponytail', 'Tied up', 'f', up([tie(at.mid, 'tail', { len: 2.8, r: 0.28, n2: 250 })])],
  pony_low: ['Low ponytail, middle part', 'Tied up', 'f', up([tie(at.low, 'tail', { len: 2.7, r: 0.26, n2: 240, out: 0.12 })], { part: 'middle', shine: 1.2 })],
  pony_wavy: ['Wavy ponytail', 'Tied up', 'f', up([tie(at.crown, 'tail', { len: 2.8, r: 0.32, lift: 0.25, weight: 6, n2: 200, curl: [0.1, 0.9] })])],
  pony_curly: ['Curly ponytail', 'Tied up', 'f', up([tie(at.crown, 'tail', { len: 2.0, r: 0.4, lift: 0.25, weight: 6, n2: 210, curl: [0.12, 0.45] })], { shine: 0.7 })],
  pony_fringe: ['Ponytail with fringe', 'Tied up', 'f', up([tie(at.high, 'tail', { len: 2.6, r: 0.28, lift: 0.3, weight: 6.5, n2: 240 })], { fringe: { n: 330, len: 0.86, from: 0.9, wide: 0.6 } })],
  pigtails: ['Two low ponytails', 'Tied up', 'f', up([tie([0.62, 6.95, 0.0], 'tail', { len: 2.2, r: 0.2, n2: 140, push: [0.5, 0, 0.5], front: true }), tie([-0.62, 6.95, 0.0], 'tail', { len: 2.2, r: 0.2, n2: 140, push: [-0.5, 0, 0.5], front: true })], { part: 'middle' })],
  bun_high: ['High bun', 'Buns', 'f', up([tie(at.high, 'bun', { r: 0.36, n2: 300 })])],
  bun_low: ['Low bun', 'Buns', 'f', up([tie(at.low, 'bun', { r: 0.36, n2: 300, out: 0.05 })], { part: 'middle', shine: 1.15 })],
  bun_side: ['Low bun, side part', 'Buns', 'f', up([tie(at.low, 'bun', { r: 0.38, n2: 300, out: 0.05 })], { part: 'left', tieVol: 1.8 })],
  bun_messy: ['Messy bun', 'Buns', 'f', up([tie(at.crown, 'bun', { r: 0.36, n2: 230, stray: 90 })], { mess: 0.1, tieVol: 2.2, baby: 420, babyLen: 0.8 })],
  ballet: ['Ballet bun', 'Buns', 'f', up([tie(at.crown, 'bun', { r: 0.3, flat: 0.6, n2: 280, stray: 4 })], { baby: 180, babyLen: 0.2, shine: 1.25 })],
  space_buns: ['Two buns', 'Buns', 'f', up([tie([0.42, 8.22, 0.1], 'bun', { r: 0.25, n2: 170 }), tie([-0.42, 8.22, 0.1], 'bun', { r: 0.25, n2: 170 })], { part: 'middle' })],
  choti: ['Long braid (choti)', 'Braids', 'f', up([tie(at.nape, 'braid', { len: 4.2, r: 0.24, out: 0.1 })], { part: 'middle', shine: 1.15 })],
  choti_side: ['Braid over the shoulder', 'Braids', 'f', up([tie([0.5, 6.85, -0.1], 'braid', { len: 3.2, r: 0.23, out: 0.1, push: [0.7, 0, 0.9], front: true })], { part: 'right', px: -0.34 })],
  braid_high: ['High braided ponytail', 'Braids', 'f', up([tie(at.high, 'braid', { len: 3.6, r: 0.25, lift: 0.3, weight: 6.5 })])],
  braids_two: ['Two braids', 'Braids', 'f', up([tie([0.6, 6.9, 0.0], 'braid', { len: 2.7, r: 0.18, push: [0.5, 0, 0.7], front: true, n2: 9 }), tie([-0.6, 6.9, 0.0], 'braid', { len: 2.7, r: 0.18, push: [-0.5, 0, 0.7], front: true, n2: 9 })], { part: 'middle' })],
  half_up: ['Half up, half down', 'Long', 'f', long(2.6, { part: 'middle', ties: [tie(at.crown, 'tail', { len: 2.4, r: 0.17, out: 0.06, n2: 110, lift: 0 })], upTo: 7.45, vol: 0.2, curl: [0.05, 1.1, 0.3, 1.3], seg: 20 })],
  half_bun: ['Half-up bun', 'Long', 'f', long(2.3, { ties: [tie(at.high, 'bun', { r: 0.26, n2: 190 })], upTo: 7.5, vol: 0.2, curl: [0.04, 1.0, 0.3, 1.2], seg: 20 })],

  // beards, worn together with any hairstyle
  shadow: ['Light stubble', 'Beards', 'm', beard(0, 0.42, { n: 0 })],
  stubble: ['Heavy stubble', 'Beards', 'm', beard(0.03, 0.7, { w: 0.045, soft: 0.6 })],
  beard_short: ['Short beard', 'Beards', 'm', beard(0.1, 0.85)],
  beard_full: ['Full beard', 'Beards', 'm', beard(0.24, 0.9, { vol: 0.1, w: 0.075 })],
  beard_long: ['Long beard', 'Beards', 'm', beard(0.75, 0.9, { n: 3600, vol: 0.18, w: 0.11, curl: [0.015] })],
  goatee: ['Goatee', 'Beards', 'm', beard(0.13, 0.85, { chin: (r) => smooth(r.ax, 0.31, 0.2) })],
  moustache: ['Moustache', 'Beards', 'm', beard(0.15, 0.8, { chin: () => 0 })],

  // two styles in one
  c_fade_bun: ['Man bun, shaved sides', 'Combinations', 'm', up([tie(at.crown, 'bun', { r: 0.24, n2: 200 })], { upTo: 7.65, len: { top: 0.05, side: 0.05, low: 0.03 }, mess: 0.03 })],
  c_fade_pony: ['Top ponytail, shaved sides', 'Combinations', 'm', up([tie(at.high, 'tail', { len: 1.5, r: 0.17, n2: 170, lift: 0.2, weight: 6 })], { upTo: 7.65, len: { top: 0.05, side: 0.05, low: 0.03 } })],
  c_half_m: ['Half-up knot, loose back', 'Combinations', 'm', long(1.3, { ties: [tie(at.crown, 'bun', { r: 0.2, n2: 170 })], upTo: 7.5, vol: 0.16, curl: [0.03, 1.1, 0.25, 0.9], seg: 18, clump: [100, 0.5] })],
  c_braid_under: ['Top braid, undercut', 'Combinations', 'm', up([tie(at.crown, 'braid', { len: 2.0, r: 0.19, out: 0.08 })], { upTo: 7.65, len: { top: 0.05, side: 0.05, low: 0.03 } })],
  c_two_braids_m: ['Two braids, shaved sides', 'Combinations', 'm', up([tie([0.3, 7.72, -0.5], 'braid', { len: 1.7, r: 0.14, n2: 9 }), tie([-0.3, 7.72, -0.5], 'braid', { len: 1.7, r: 0.14, n2: 9 })], { part: 'middle', upTo: 7.65, len: { top: 0.05, side: 0.05, low: 0.03 } })],
  c_mullet_curl: ['Curly top, mullet back', 'Combinations', 'm', cut(0.6, 0.09, 0.7, { comb: 'whorl', lift: 0.75, vol: 0.24, w: 0.1, n: 3400, seg: 20, curl: [0.06, 0.32, 0.6, 0.35], clump: [240, 0.6], strips: [6, 6, 7], edge: [7, 4], shine: 0.7, len: { top: 0.6, front: 0.65, side: 0.09, back: 0.75, low: 0.85 }, topY: [7.55, 7.94] })],
  c_part_wolf: ['Middle part, wolf back', 'Combinations', 'm', cut(1.05, 0.2, 0.9, { comb: 'part', part: 'middle', lift: 0.6, stiff: 0.26, vol: 0.18, sweep: 0.45, seg: 15, mess: 0.03, clump: [130, 0.5], stop: 7.6, len: { top: 1.0, front: 1.05, side: 0.2, back: 0.85, low: 0.95 }, topY: [7.45, 7.9] })],
  c_slick_long: ['Slick back, long at the neck', 'Combinations', 'm', cut(1.3, 0.2, 0.9, { comb: 'back', lift: 0.45, stiff: 0.24, vol: 0.12, seg: 16, mess: 0.02, clump: [120, 0.45], len: { top: 1.25, front: 1.4, side: 0.22, back: 1.0, low: 0.9 }, topY: [7.5, 7.9], shine: 1.35 })],
  c_quiff_part: ['Quiff with side part', 'Combinations', 'm', cut(1.0, 0.07, 0.0, { comb: 'part', part: 'left', px: 0.44, lift: 0.95, stiff: 0.42, vol: 0.28, sweep: 0.75, seg: 13, mess: 0.03, clump: [140, 0.45], len: { top: 0.9, front: 1.1, side: 0.07, back: 0.09, low: 0.0 }, topY: [7.66, 7.92], fade: [6.95, 7.8], shine: 1.25 })],
  c_hawk_curl: ['Big curls, skin fade', 'Combinations', 'm', cut(0.65, 0.04, 0.0, { comb: 'whorl', lift: 1, vol: 0.22, w: 0.1, n: 3400, seg: 18, ridge: 0.16, curl: [0.06, 0.3, 0.6, 0.35], clump: [240, 0.6], strips: [6, 6, 7], edge: [7, 4], shine: 0.65, len: { top: 0.65, front: 0.7, side: 0.03, back: 0.05, low: 0.0 }, topY: [7.74, 7.97], fade: [7.15, 7.92] })],
  c_hawk_wave: ['Wavy top, long back', 'Combinations', 'm', cut(0.8, 0.04, 0.6, { comb: 'back', lift: 0.95, stiff: 0.6, vol: 0.12, seg: 15, mess: 0.05, ridge: 0.12, curl: [0.035, 0.7, 0.3, 0.5], clump: [150, 0.55], len: { top: 0.75, front: 0.85, side: 0.04, back: 0.85, low: 0.7 }, topY: [7.62, 7.95] })],
  c_fringe_fade: ['Long fringe, skin fade', 'Combinations', 'm', cut(1.1, 0.03, 0.0, { comb: 'forward', lean: 0.8, lift: 0.5, stiff: 0.24, vol: 0.2, mess: 0.04, seg: 14, clump: [150, 0.55], stop: 7.6, len: { top: 1.0, front: 1.15, side: 0.03, back: 0.05, low: 0.0 }, topY: [7.62, 7.9], fade: [7.15, 7.88] })],
  c_curl_part: ['Curls with side part, fade', 'Combinations', 'm', cut(0.7, 0.05, 0.0, { comb: 'part', part: 'left', px: 0.4, lift: 0.75, vol: 0.24, sweep: 0.5, w: 0.1, n: 3400, seg: 20, curl: [0.055, 0.34, 0.5, 0.35], clump: [220, 0.6], strips: [6, 6, 7], edge: [7, 4], stop: 7.74, shine: 0.75, topY: [7.64, 7.92], fade: [7.0, 7.8] })],

  c_half_braid: ['Half-up braid, long waves', 'Combinations', 'f', long(2.7, { part: 'middle', ties: [tie(at.crown, 'braid', { len: 2.0, r: 0.13, out: 0.08 })], upTo: 7.5, vol: 0.22, curl: [0.06, 1.1, 0.2, 1.2], seg: 24, clump: [90, 0.5] })],
  c_half_buns: ['Two half-up buns, loose hair', 'Combinations', 'f', long(2.4, { part: 'middle', ties: [tie([0.42, 8.2, 0.05], 'bun', { r: 0.19, n2: 150 }), tie([-0.42, 8.2, 0.05], 'bun', { r: 0.19, n2: 150 })], upTo: 7.6, vol: 0.2, seg: 22, shine: 1.2 })],
  c_half_tails: ['Two half ponytails, straight', 'Combinations', 'f', long(2.7, { part: 'middle', ties: [tie([0.5, 8.12, 0.0], 'tail', { len: 2.2, r: 0.14, n2: 110, push: [0.6, 0, 0.1] }), tie([-0.5, 8.12, 0.0], 'tail', { len: 2.2, r: 0.14, n2: 110, push: [-0.6, 0, 0.1] })], upTo: 7.6, vol: 0.18, shine: 1.25 })],
  c_half_bun_fr: ['Half-up bun, full fringe', 'Combinations', 'f', long(2.3, { ties: [tie(at.high, 'bun', { r: 0.24, n2: 190 })], upTo: 7.5, vol: 0.2, seg: 22, shine: 1.15, fringe: { n: 330, len: 0.86, from: 0.9, wide: 0.6 } })],
  c_half_curl: ['Half-up ponytail, curls', 'Combinations', 'f', long(2.0, { ties: [tie(at.high, 'tail', { len: 1.9, r: 0.24, n2: 170, lift: 0.2, weight: 6, curl: [0.09, 0.5] })], upTo: 7.5, vol: 0.34, seg: 28, n: 1150, curl: [0.08, 0.6, 0.2, 0.8], clump: [130, 0.6], shine: 0.85 })],
  c_half_bob: ['Half-up knot on a bob', 'Combinations', 'f', long(0.8, { ties: [tie(at.high, 'bun', { r: 0.2, n2: 160 })], upTo: 7.6, vol: 0.2, len: { top: 1.75, front: 1.75, side: 1.0, back: 1.0, low: 0.35 }, vary: 0.03, shine: 1.2 })],
  c_bun_curtain: ['Low bun, curtain fringe', 'Combinations', 'f', up([tie(at.low, 'bun', { r: 0.36, n2: 300, out: 0.05 })], { part: 'middle', fringe: { n: 240, len: 1.3, from: 0.9, wide: 0.5, open: 1.7, lift: 0.3, vol: 0.12 } })],
  c_messy_wispy: ['Messy bun, light fringe', 'Combinations', 'f', up([tie(at.crown, 'bun', { r: 0.36, n2: 230, stray: 80 })], { mess: 0.08, tieVol: 2.2, baby: 420, babyLen: 0.7, fringe: { n: 130, len: 0.95, from: 0.92, wide: 0.52, open: 0.3, vol: 0.08 } })],
  c_buns_braids: ['Two buns with braids', 'Combinations', 'f', up([tie([0.45, 8.2, 0.05], 'bun', { r: 0.24, n2: 160 }), tie([-0.45, 8.2, 0.05], 'bun', { r: 0.24, n2: 160 }), tie([0.6, 6.95, 0.0], 'braid', { len: 2.2, r: 0.15, push: [0.5, 0, 0.7], front: true, n2: 9 }), tie([-0.6, 6.95, 0.0], 'braid', { len: 2.2, r: 0.15, push: [-0.5, 0, 0.7], front: true, n2: 9 })], { part: 'middle' })],
  c_pony_braid: ['High ponytail with a braid', 'Combinations', 'f', up([tie(at.high, 'tail', { len: 2.8, r: 0.26, lift: 0.3, weight: 6.5, n2: 220 }), tie([0.1, 8.3, -0.05], 'braid', { len: 2.6, r: 0.12, lift: 0.3, weight: 6.5 })], { shine: 1.2 })],
  c_choti_fringe: ['Long braid, full fringe', 'Combinations', 'f', up([tie(at.nape, 'braid', { len: 3.8, r: 0.24, out: 0.1 })], { shine: 1.2, fringe: { n: 330, len: 0.86, from: 0.9, wide: 0.6 } })],
  c_choti_curtain: ['Side braid, curtain fringe', 'Combinations', 'f', up([tie([0.5, 6.85, -0.1], 'braid', { len: 2.8, r: 0.22, out: 0.1, push: [0.7, 0, 0.9], front: true })], { part: 'middle', fringe: { n: 240, len: 1.3, from: 0.9, wide: 0.5, open: 1.7, lift: 0.3, vol: 0.12 } })],
  c_bun_side_fr: ['Low bun, side fringe', 'Combinations', 'f', up([tie(at.low, 'bun', { r: 0.36, n2: 300, out: 0.05 })], { part: 'left', px: 0.36, shine: 1.25, fringe: { n: 260, len: 1.1, from: 0.9, wide: 0.55, sweep: -0.9, lift: 0.25, vol: 0.1 } })],

  // modern, second round
  m_taper_fringe: ['Textured fringe, high taper', 'Modern', 'm', cut(0.7, 0.07, 0.0, { comb: 'forward', lift: 0.75, stiff: 0.28, vol: 0.24, mess: 0.13, seg: 11, clump: [170, 0.62], stop: 7.74, len: { top: 0.7, front: 0.7, side: 0.08, back: 0.09, low: 0.0 }, topY: [7.58, 7.94], fade: [6.95, 7.75] })],
  m_curl_fluff: ['Fluffy curls, low taper', 'Modern', 'm', cut(0.85, 0.12, 0.0, { comb: 'forward', lift: 0.75, vol: 0.36, w: 0.1, n: 3300, seg: 22, curl: [0.06, 0.4, 0.45, 0.45], clump: [190, 0.65], strips: [2, 6, 6], edge: [7, 4], stop: 7.7, shine: 0.85, len: { top: 0.82, front: 0.85, side: 0.13, back: 0.15, low: 0.0 }, topY: [7.46, 7.92], fade: [6.75, 7.5] })],
  m_side_soft: ['Soft side part, low taper', 'Modern', 'm', cut(1.0, 0.13, 0.0, { comb: 'part', part: 'left', px: 0.36, lift: 0.75, stiff: 0.3, vol: 0.26, sweep: 0.25, seg: 14, mess: 0.04, curl: [0.02, 0.9, 0.2, 0.6], clump: [140, 0.5], len: { top: 0.95, front: 1.05, side: 0.14, back: 0.16, low: 0.0 }, topY: [7.52, 7.9], fade: [6.75, 7.5] })],
  m_wavy_slick: ['Wavy slick back', 'Modern', 'm', cut(1.3, 0.35, 0.15, { comb: 'back', lift: 0.55, stiff: 0.28, vol: 0.2, seg: 18, n: 3000, w: 0.1, mess: 0.03, curl: [0.04, 0.8, 0.2, 0.6], clump: [120, 0.55], len: { top: 1.25, front: 1.4, side: 0.4, back: 0.45, low: 0.15 }, shine: 1.2 })],
  m_crop_blunt: ['Blunt crop, high fade', 'Modern', 'm', cut(0.38, 0.04, 0.0, { comb: 'forward', lift: 0.25, vol: 0.06, mess: 0.03, vary: 0.02, seg: 8, clump: [0, 0], stop: 7.86, len: { top: 0.4, front: 0.42, side: 0.04, back: 0.05, low: 0.0 }, topY: [7.68, 7.9], fade: [7.15, 7.88] })],
  m_long_buzz: ['Long buzz, taper', 'Modern', 'm', cut(0.12, 0.07, 0.0, { comb: 'forward', lift: 0.7, stand: 0.5, n: 6000, w: 0.075, mess: 0.04, vol: 0.0, clump: [0, 0], topY: [7.5, 7.95], fade: [6.8, 7.6], scalp: 0.4 })],
  f_curly_wolf: ['Curly wolf cut', 'Modern', 'f', long(1.4, { n: 1400, vary: 0.22, vol: 0.38, seg: 26, curl: [0.07, 0.55, 0.3, 0.6], clump: [150, 0.6], shine: 0.85, fringe: { n: 240, len: 1.0, from: 0.9, wide: 0.58, open: 0.5, vol: 0.14 } })],
  f_kitty: ['Kitty cut', 'Modern', 'f', long(1.25, { vary: 0.16, vol: 0.18, seg: 20, mess: 0.03, clump: [130, 0.45], shine: 1.15, fringe: { n: 220, len: 1.15, from: 0.9, wide: 0.55, open: 0.9, lift: 0.25, vol: 0.1 } })],
  f_flip: ['Flipped long bob', 'Modern', 'f', long(1.2, { px: 0.3, lift: 0.45, vol: 0.3, seg: 24, curl: [0.045, 1.7, 0.08, 1.3], vary: 0.05, clump: [90, 0.45], shine: 1.3 })],
  f_ribbon: ['Ribbon curls', 'Modern', 'f', long(2.5, { px: 0.25, vol: 0.3, seg: 34, n: 1200, curl: [0.07, 0.9, 0.08, 0.9], vary: 0.04, mess: 0.015, clump: [90, 0.7], shine: 1.3 })],
  f_curtain_lob: ['Collarbone cut, curtain fringe', 'Modern', 'f', long(1.7, { vol: 0.24, curl: [0.03, 1.5, 0.12, 1.2], vary: 0.06, clump: [95, 0.45], shine: 1.25, fringe: { n: 250, len: 1.35, from: 0.9, wide: 0.52, open: 1.7, lift: 0.35, vol: 0.14 } })],

  // more beards
  stubble_mid: ['Medium stubble', 'Beards', 'm', beard(0.017, 0.56, { w: 0.045, soft: 0.6, spread: 7 })],
  beard_boxed: ['Short boxed beard', 'Beards', 'm', shaped(0.1, 0.86, (r) => ({ chin: Math.min(r.chin, r.z - 0.95 + 0.55 * r.ax, r.ax < 0.6 ? 6.56 + Math.max(0, r.ax - 0.26) * 0.78 - r.y + (r.ax < 0.26 ? 0.02 : 0) : 9), lip: r.lip, ...natural(r) }))],
  beard_french: ['French beard', 'Beards', 'm', shaped(0.1, 0.86, (r) => ({ chin: Math.min(r.ax < 0.33 && r.ax > 0.2 ? Math.min(r.y - 6.12, 6.68 - r.y, r.z - 0.8) : r.chin, 0.32 - r.ax, chinOnly(r)), lip: r.lip, ...natural(r, 0.5) }))],
  van_dyke: ['Van Dyke', 'Beards', 'm', shaped(0.17, 0.84, (r, len, k) => ({ chin: Math.max(Math.min(r.chin, 0.2 + (r.y - 6.15) * 0.12 - r.ax, 6.4 - r.y, chinOnly(r)), soul(r)), len: len * (0.55 + 0.75 * smooth(r.ax, 0.2, 0.02)), lip: Math.min(r.y - lipLow(r), 6.775 - 0.12 * r.ax - r.y, 0.258 - r.ax, r.z - 1.2), lipLen: (0.08 + 0.07 * smooth(r.ax, 0.12, 0.26)) * k, vol: 0.02, flow: pointed(r, 0.35) }), { spread: 1.4 })],
  balbo: ['Balbo', 'Beards', 'm', shaped(0.1, 0.86, (r) => ({ chin: Math.max(Math.min(r.chin, 0.5 - r.ax, chinOnly(r), 6.4 - 0.1 * smooth(r.ax, 0.08, 0.2) + 0.13 * smooth(r.ax, 0.2, 0.5) - r.y), soul(r, 0.075)), lip: Math.min(r.y - lipLow(r), 6.775 - 0.1 * r.ax - r.y, 0.26 - r.ax, r.z - 1.2), ...natural(r) }))],
  ducktail: ['Ducktail beard', 'Beards', 'm', shaped(0.5, 0.9, (r, len) => ({ chin: Math.min(r.chin, r.z - 0.68), len: len * (0.2 + 0.98 * smooth(r.ax, 0.42, 0.02)), lip: r.lip, ...natural(r) }), { w: 0.06, spread: 2.05, rep: 1.6, vol: 0.05, gather: 1.3, lift: 0.14 })],
  beard_fade: ['Faded beard', 'Beards', 'm', shaped(0.13, 0.88, (r, len) => { const f = smooth(r.y, 7.1, 6.72); return { chin: Math.min(r.chin, r.z - 0.64), fade: 0.35 + 0.65 * f, thin: 0.5 + 0.5 * f, len: len * (0.15 + 0.85 * smooth(r.y, 7.0, 6.56)), lip: r.lip, ...natural(r) }; }, { spread: 3.4, rep: 2.6 })],
  anchor: ['Anchor beard', 'Beards', 'm', shaped(0.09, 0.86, (r, len) => ({ chin: Math.max(Math.min(r.chin, chinOnly(r), Math.max(Math.min(0.15 - r.ax, 6.36 - r.y), Math.min(0.13 - 0.1 * smooth(r.ax, 0.2, 0.5) - jaw(r), 0.46 - r.ax))), soul(r, 0.045)), len: len * (0.7 + 0.8 * smooth(r.ax, 0.12, 0.02)), lip: Math.min(r.y - lipLow(r), 6.765 - 0.12 * r.ax - r.y, 0.25 - r.ax, r.z - 1.2), lipLen: 0.06, vol: 0.015, flow: pointed(r, 0) }), { spread: 1.6 })],
  chin_strap: ['Chin strap', 'Beards', 'm', shaped(0.06, 0.86, (r) => ({ chin: Math.min(r.chin, Math.max(Math.min(0.12 - jaw(r), chinOnly(r) + 0.05), Math.min(0.17 - (r.z - 0.64) - 0.2 * Math.max(0, 6.7 - r.y), r.y - 6.5))) }))],
  handlebar: ['Handlebar moustache', 'Beards', 'm', shaped(0.14, 0.82, (r, len, k) => ({ lip: Math.min(r.y - lipLow(r) + 0.004, 6.765 - 0.14 * r.ax - r.y, 0.25 - r.ax, r.z - 1.2), lipLen: (0.09 + 0.29 * smooth(r.ax, 0.09, 0.24)) * k, vol: 0.014, up: 0.004, flow: pointed(r, 2.1) }), { rep: 3.4, w: 0.026, spread: 1.3 })],
  pencil: ['Thin moustache', 'Beards', 'm', shaped(0.045, 0.86, (r) => ({ lip: Math.min(r.y - lipLow(r) - 0.002, lipLow(r) + 0.062 - r.y, 0.265 - r.ax, r.z - 1.2), lipLen: 0.05, vol: 0.008, flow: (t, side) => sideways(side, -0.3 - r.ax) }), { rep: 9, w: 0.016, spread: 1.6 })],
  chevron: ['Thick moustache', 'Beards', 'm', shaped(0.12, 0.9, (r, len) => ({ lip: Math.min(r.y - lipLow(r) + 0.012, 6.8 - 0.1 * smooth(r.ax, 0.1, 0.3) - r.y, 0.262 - r.ax, r.z - 1.2), lipLen: len * (1 - 0.2 * smooth(r.ax, 0.1, 0.28)), vol: 0.04, up: 0.004, flow: (t, side) => sideways(side * (0.1 + 1.9 * r.ax), -0.8) }), { rep: 3 })],
  walrus: ['Walrus moustache', 'Beards', 'm', shaped(0.175, 0.92, (r, len) => ({ lip: Math.min(r.y - lipLow(r) + 0.012, 6.805 - 0.1 * smooth(r.ax, 0.1, 0.3) - r.y, 0.262 - r.ax, r.z - 1.2), lipLen: len * (0.8 + 0.4 * smooth(r.ax, 0.08, 0.24)), vol: 0.06, up: 0.012, flow: (t, side) => sideways(side * (0.08 + 1.9 * r.ax) * (1 - 0.7 * t), -1) }), { rep: 3 })],

  // braids, twists, locs, and more
  cornrows: ['Cornrows', 'Braids', 'u', rope('braid', 0.066, { n: 5200, plait: { kind: 'braid', r: 0.066, rows: 0.094, tail: 1.1 } })],
  box_braids: ['Box braids', 'Braids', 'u', rope('braid', 0.056, long(3.0, { vol: 0.24 }), 0.25)],
  box_braids_bob: ['Box braids, bob', 'Braids', 'f', rope('braid', 0.054, long(1.0, { vol: 0.24 }), 0.24)],
  twists: ['Two-strand twists', 'Braids', 'u', rope('twist', 0.06, long(1.5, { vol: 0.24 }), 0.25)],
  locs_short: ['Short locs', 'Braids', 'u', rope('loc', 0.068, long(0.55, { vol: 0.28, lift: 0.5, mess: 0.22, vary: 0.12, len: { top: 1.25, front: 1.0, side: 0.6, back: 0.65, low: 0.3 } }), 0.235)],
  locs_long: ['Long locs', 'Braids', 'u', rope('loc', 0.066, long(2.7, { vol: 0.26, mess: 0.09, vary: 0.1 }), 0.245)],
  high_top: ['High-top fade', 'Afro', 'm', afro(0.6, { comb: 'high', n: 4200, w: 0.17, vol: 0.02, box: { top: 9.04, wide: 0.83, deep: 0.87 }, topY: [7.72, 7.9], len: { top: 0.6, side: 0.05, back: 0.05, low: 0 }, fade: [7.0, 7.75], shell: { n: 4200, seg: 4, out: 0.6, len: 0.26, w: 0.14 } })],
  burst_fade: ['Burst fade', 'Fades', 'm', cut(0.62, 0.3, 0.3, { comb: 'whorl', lift: 0.85, vol: 0.2, w: 0.1, n: 3600, seg: 18, curl: [0.052, 0.27, 0.7, 0.3], clump: [280, 0.6], strips: [6, 6, 7], edge: [7, 4], shine: 0.6, burst: [0.48, 1.0], ridge: 0.42, len: { top: 0.6, front: 0.55, side: 0.28, back: 0.32, low: 0.16 } })],
  bridal_bun: ['Bridal low bun with flowers', 'Bridal', 'f', up([tie(at.low, 'bun', { r: 0.42, n2: 330, out: 0.05, stray: 2, garland: 24, blooms: [[2.2, 0.35, 0.17, 2], [2.75, 0.25, 0.15, 2], [3.3, 0.38, 0.13, 2]] })], { part: 'middle', tieVol: 1.9, shine: 1.2 })],
  bridal_waves: ['Soft bridal waves', 'Bridal', 'f', long(2.7, { part: 'middle', ties: [tie(at.mid, 'tail', { len: 2.2, r: 0.17, out: 0.02, n2: 120, lift: -0.6, weight: 11, curl: [0.07, 0.95] })], upTo: 7.55, vol: 0.27, curl: [0.075, 1.0, 0.12, 1.1], seg: 28, clump: [80, 0.6], shine: 1.2, flowers: [[0.0, 7.85, -0.42, 0.13, 2, 0.17], [0.15, 7.83, -0.4, 0.11, 1, 0.16], [-0.15, 7.83, -0.4, 0.11, 1, 0.16], [0.28, 7.86, -0.33, 0.1, 1, 0.15], [-0.28, 7.86, -0.33, 0.1, 1, 0.15], [0.41, 7.92, -0.22, 0.09, 1, 0.14], [-0.41, 7.92, -0.22, 0.09, 1, 0.14]] })],
  f_korean: ['Korean layered cut', 'Modern', 'f', long(2.1, { vary: 0.2, vol: 0.17, lift: 0.18, seg: 26, mess: 0.02, sweep: 0.1, curl: [0.045, 1.7, 0.08, 1.7], clump: [120, 0.4], shine: 1.3, len: { top: 3.2, front: 2.6, side: 1.9, back: 2.2, low: 1.6 }, fringe: { n: 190, len: 0.98, from: 0.92, wide: 0.56, open: 0.5, lift: 0.2, vol: 0.08 } })],

  // fifth round
  g_wavy_fringe: ['Messy wavy fringe, taper', 'Modern', 'm', cut(0.95, 0.12, 0.0, { comb: 'forward', lean: 0.25, lift: 0.7, stiff: 0.26, vol: 0.32, mess: 0.09, seg: 18, n: 3300, w: 0.1, curl: [0.038, 0.6, 0.35, 0.5], clump: [150, 0.6], stop: 7.68, len: { top: 0.95, front: 0.92, side: 0.12, back: 0.14, low: 0.0 }, topY: [7.45, 7.9], fade: [6.75, 7.5] })],
  g_side_taper: ['Volume side part, low taper', 'Modern', 'm', cut(1.05, 0.14, 0.0, { comb: 'part', part: 'left', px: 0.42, lift: 0.9, stiff: 0.4, vol: 0.28, sweep: 0.5, seg: 15, mess: 0.025, curl: [0.015, 1.1, 0.15, 0.6], clump: [130, 0.45], len: { top: 0.98, front: 1.15, side: 0.14, back: 0.16, low: 0.0 }, topY: [7.52, 7.9], fade: [6.75, 7.45], shine: 1.2 })],
  g_ceo: ['Business cut, swept side', 'Combed', 'm', cut(0.9, 0.2, 0.03, { comb: 'part', part: 'left', px: 0.48, lift: 0.6, stiff: 0.3, vol: 0.14, sweep: 0.7, seg: 13, mess: 0.012, clump: [0, 0], topY: [7.45, 7.9], fade: [6.75, 7.4], shine: 1.3 })],
  g_soft_back: ['Soft swept back, taper', 'Medium', 'm', cut(1.15, 0.2, 0.0, { comb: 'back', lift: 0.75, stiff: 0.36, vol: 0.24, seg: 15, mess: 0.03, curl: [0.02, 1.2, 0.2, 0.7], clump: [130, 0.45], len: { top: 1.05, front: 1.25, side: 0.22, back: 0.24, low: 0.0 }, topY: [7.48, 7.9], fade: [6.75, 7.4], shine: 1.15 })],
  g_crop_mid: ['Choppy crop, mid fade', 'Fades', 'm', cut(0.5, 0.06, 0.0, { comb: 'forward', lift: 0.6, stiff: 0.25, vol: 0.15, mess: 0.13, vary: 0.1, seg: 10, clump: [230, 0.65], stop: 7.82, len: { top: 0.5, front: 0.5, side: 0.06, back: 0.07, low: 0.0 }, topY: [7.62, 7.92], fade: [7.0, 7.8] })],
  g_temple: ['Temple fade, short curls', 'Curly', 'm', cut(0.42, 0.12, 0.05, { comb: 'whorl', lift: 0.8, vol: 0.14, w: 0.09, n: 3900, seg: 16, curl: [0.042, 0.24, 0.6, 0.25], clump: [300, 0.6], strips: [6, 6, 7], edge: [7, 4], stop: 7.82, shine: 0.6, topY: [7.5, 7.9], fade: [6.9, 7.6] })],
  g_long_wave_m: ['Long waves, middle part', 'Long', 'm', long(1.9, { part: 'middle', lift: 0.4, vol: 0.2, seg: 26, curl: [0.045, 1.0, 0.2, 0.9], vary: 0.1, mess: 0.03, clump: [105, 0.5] })],
  g_low_bun_m: ['Low bun, combed back', 'Tied up', 'm', up([tie(at.low, 'bun', { r: 0.24, n2: 210, out: 0.05 })], { mess: 0.015, shine: 1.25 })],
  g_hawk_long: ['Long faux hawk, taper', 'Volume', 'm', cut(1.05, 0.1, 0.0, { comb: 'back', lift: 1, stiff: 0.75, stand: 0.6, vol: 0.2, mess: 0.05, seg: 13, ridge: 0.2, clump: [150, 0.5], len: { top: 0.95, front: 1.1, side: 0.1, back: 0.25, low: 0.0 }, topY: [7.55, 7.93], fade: [6.85, 7.65] })],
  g_mod: ['Mod cut', 'Medium', 'm', cut(0.8, 0.36, 0.22, { comb: 'forward', lean: 0.3, lift: 0.35, stiff: 0.2, vol: 0.14, mess: 0.03, seg: 13, n: 3200, w: 0.1, clump: [150, 0.45], len: { top: 0.85, front: 0.76, side: 0.4, back: 0.45, low: 0.25 }, topY: [7.35, 7.9] })],
  g_wispy: ['Long with wispy fringe', 'Long', 'f', long(2.7, { part: 'middle', vol: 0.18, seg: 28, vary: 0.08, curl: [0.025, 2.0, 0.1, 1.6], clump: [95, 0.4], shine: 1.25, fringe: { n: 170, len: 0.9, from: 0.9, wide: 0.55, open: 0.2, vol: 0.08 } })],
  g_face_frame: ['Straight with face-framing layers', 'Long', 'f', long(2.9, { part: 'middle', vol: 0.15, seg: 28, vary: 0.05, mess: 0.012, clump: [70, 0.3], shine: 1.35, fringe: { n: 210, len: 1.7, from: 0.9, wide: 0.5, open: 1.8, lift: 0.3, vol: 0.1 } })],
  g_big_waves: ['Big waves, deep side part', 'Volume', 'f', long(2.6, { px: 0.46, lift: 0.5, vol: 0.34, seg: 30, sweep: 0.3, curl: [0.085, 1.3, 0.08, 1.2], vary: 0.06, mess: 0.015, clump: [80, 0.6], shine: 1.3 })],
  g_micro_bob: ['Short jaw-length bob', 'Bobs', 'f', long(0.7, { part: 'middle', vol: 0.12, mess: 0.012, vary: 0.012, clump: [0, 0], len: { top: 1.75, front: 1.7, side: 0.88, back: 0.82, low: 0.22 }, shine: 1.4 })],
  g_wave_bob: ['Wavy bob, side part', 'Bobs', 'f', long(0.95, { px: 0.34, lift: 0.4, vol: 0.3, seg: 26, curl: [0.055, 0.9, 0.15, 0.8], vary: 0.05, clump: [105, 0.55], len: { top: 2.05, front: 2.0, side: 1.15, back: 1.1, low: 0.4 }, shine: 1.2 })],
  g_sleek_pony: ['Sleek high ponytail, wavy ends', 'Tied up', 'f', up([tie(at.high, 'tail', { len: 3.0, r: 0.28, lift: 0.3, weight: 6.5, n2: 240, curl: [0.06, 1.3] })], { mess: 0.008, shine: 1.4 })],
  g_pony_curtain: ['Low ponytail, curtain fringe', 'Combinations', 'f', up([tie(at.low, 'tail', { len: 2.4, r: 0.26, n2: 230, out: 0.12, curl: [0.04, 1.4] })], { part: 'middle', shine: 1.15, fringe: { n: 240, len: 1.35, from: 0.9, wide: 0.52, open: 1.7, lift: 0.3, vol: 0.12 } })],
  g_choti_side_part: ['Long braid, side part', 'Braids', 'f', up([tie(at.nape, 'braid', { len: 4.0, r: 0.25, out: 0.1 })], { part: 'left', px: 0.32, shine: 1.2 })],
  g_two_braids_fr: ['Two braids, light fringe', 'Braids', 'f', up([tie([0.6, 6.9, 0.0], 'braid', { len: 2.5, r: 0.18, push: [0.5, 0, 0.7], front: true, n2: 9 }), tie([-0.6, 6.9, 0.0], 'braid', { len: 2.5, r: 0.18, push: [-0.5, 0, 0.7], front: true, n2: 9 })], { part: 'middle', fringe: { n: 170, len: 0.92, from: 0.9, wide: 0.52, open: 0.4, vol: 0.08 } })],
  g_pixie_side: ['Pixie, long side fringe', 'Short', 'f', cut(0.95, 0.35, 0.12, { comb: 'part', part: 'left', px: 0.4, lift: 0.5, stiff: 0.24, vol: 0.2, sweep: 0.15, seg: 13, n: 3000, w: 0.1, mess: 0.04, clump: [150, 0.45], len: { top: 0.95, front: 1.2, side: 0.42, back: 0.38, low: 0.12 }, topY: [7.35, 7.9], shine: 1.15 })],

  beard_medium: ['Medium beard, rounded', 'Beards', 'm', beard(0.4, 0.9, { n: 4800, vol: 0.13, w: 0.08, curl: [0.01] })],
  goatee_only: ['Chin tuft', 'Beards', 'm', shaped(0.14, 0.85, (r, len) => ({ chin: Math.max(Math.min(r.chin, 0.19 - r.ax, 6.4 - r.y, chinOnly(r)), soul(r)), len: len * (0.6 + 0.6 * smooth(r.ax, 0.18, 0.03)), vol: 0.015 }), { spread: 1.6 })],
  mutton: ['Friendly chops', 'Beards', 'm', shaped(0.16, 0.88, (r, len) => ({ chin: Math.min(r.chin, r.ax - 0.27, r.z - 0.62), len: len * (0.35 + 0.65 * smooth(r.y, 7.05, 6.6)), lip: r.lip, ...natural(r) }), { spread: 2.6, rep: 2.2 })],
  beard_stache: ['Stubble with full moustache', 'Beards', 'm', shaped(0.03, 0.62, (r, len, k) => ({ chin: Math.min(r.chin, r.z - 0.7), len: 0.016, thin: 0.42, lip: Math.min(r.y - lipLow(r) + 0.01, 6.8 - 0.1 * smooth(r.ax, 0.1, 0.3) - r.y, 0.262 - r.ax, r.z - 1.2), lipLen: 0.12 * k, vol: 0.02, up: 0.004, flow: (t, side) => sideways(side * (0.1 + 1.9 * r.ax), -0.8) }), { rep: 3 })],
};

const lengthName = (s) => { const l = Math.max(s.len?.top ?? 0, ...(s.ties ?? []).map((t) => t.len ?? 0)); return s.beard || l < 0.35 ? 'short' : l < 1.7 ? 'medium' : 'long'; };
const STYLE = { m: 'masculine', f: 'feminine', u: 'any' };
const PREFIX = 'hair_';
const RECIPES = new Map(Object.entries(R).map(([key, v], i) => [PREFIX + key, { seed: 11 + i * 7, key: PREFIX + key, ...v[3] }]));

// Long styles share one picture of the scalp; short ones have their own.
const rootsName = (id) => { const s = RECIPES.get(id); return s.beard || s.plait || s.burst || s.line || s.scalp || !(s.ties && !s.upTo ? 1 : (s.len.low ?? s.len.side) >= 0.2) ? id.slice(PREFIX.length) : (s.fringe ? `fringe_${Math.min(12, Math.round(s.fringe.len * 5) * 2)}` : 'full') + (s.short || s.free ? '' : '_long'); };

// Every style: beards have slot 'beard', all others 'hair'. part says where the parting is, for a maang tikka.
export const HAIRSTYLES = Object.entries(R).map(([key, [name, category, who, s]]) => ({ id: PREFIX + key, name, category, style: STYLE[who], length: lengthName(s), slot: s.slot ?? 'hair', part: s.part && s.part !== 'none' ? s.part : 'middle', thumb: `thumbs/hair/${key}.webp` }));

// Ready-made styles from the MakeHuman community (CC0), kept in assets/hair.bin.
for (const [id, name, category, style, length] of [
  ['hair_blunt_bob_with_bangs', 'Sleek bob, blunt fringe', 'Bobs', 'feminine', 'medium'], ['hair_curled_under_bob_with_bangs', 'Curled-under bob, fringe', 'Bobs', 'feminine', 'medium'],
  ['hair_inverted_bob_with_bangs', 'Angled bob, blunt fringe', 'Bobs', 'feminine', 'medium'], ['hair_culturalibre_hair_01', 'Sleek and long', 'Long', 'feminine', 'long'],
  ['hair_culturalibre_hair_02', 'Short, brushed up', 'Short', 'masculine', 'short'], ['hair_french_braid_variation', 'French braid', 'Braids', 'feminine', 'long'],
]) HAIRSTYLES.push({ id, name, category, style, length, slot: 'hair', part: 'middle', thumb: `thumbs/hair/${id.slice(PREFIX.length)}.webp` });

// Hair and beard that suit each other, put on with one tap.
export const LOOKS = [
  ['Mid fade and short beard', 'mid_fade', 'beard_short'], ['Slick back and full beard', 'slick_fade', 'beard_full'], ['Side part and light stubble', 'side_part', 'shadow'], ['Quiff and heavy stubble', 'quiff', 'stubble'],
  ['Crop and short beard', 'crop', 'beard_short'], ['Buzz fade and full beard', 'buzz_fade', 'beard_full'], ['Man bun and full beard', 'bun_m', 'beard_full'], ['Pompadour and moustache', 'pompadour', 'moustache'],
  ['Middle part and light stubble', 'mid_short', 'shadow'], ['Long hair and long beard', 'long_m', 'beard_long'], ['Curls and goatee', 'curly_top', 'goatee'], ['Two-block and light stubble', 'two_block', 'shadow'],
  ['Top knot, fade and beard', 'c_fade_bun', 'beard_short'], ['Mullet and moustache', 'mullet', 'moustache'], ['Side sweep and heavy stubble', 'side_sweep', 'stubble'], ['Afro fade and goatee', 'afro_fade', 'goatee'],
  ['Volume side part and boxed beard', 'g_side_taper', 'beard_boxed'], ['Business cut and medium stubble', 'g_ceo', 'stubble_mid'], ['Swept back and medium beard', 'g_soft_back', 'beard_medium'], ['Choppy crop and faded beard', 'g_crop_mid', 'beard_fade'],
  ['Wavy fringe and light stubble', 'g_wavy_fringe', 'shadow'], ['Low bun and full beard', 'g_low_bun_m', 'beard_full'], ['Long waves and short beard', 'g_long_wave_m', 'beard_short'], ['Old money flow and medium stubble', 'vol_money', 'stubble_mid'],
  ['Pompadour fade and handlebar', 'vol_pomp', 'handlebar'], ['Hard part and boxed beard', 'hard_part', 'beard_boxed'], ['Vintage wave and thin moustache', 'cmb_wave', 'pencil'], ['Buzz cut and stubble with moustache', 'buzz', 'beard_stache'],
  ['Bro flow and heavy stubble', 'bro_flow', 'stubble'], ['Burst fade and goatee', 'n_burst', 'goatee'], ['Slick taper and Van Dyke', 'cmb_slick_taper', 'van_dyke'], ['Middle flow and thick moustache', 'n_flow_mid', 'chevron'],
].map(([name, hair, beard]) => ({ id: `${hair}+${beard}`, name, hair: PREFIX + hair, beard: PREFIX + beard, thumb: `thumbs/hair/look_${hair}.webp` }));

// ---------------------------------------------------------------- making a style

const installed = new WeakMap();

// Adds the styles to the list of things a person can wear. Each is made the first time it is worn.
export function installHair(assets) {
  if (installed.has(assets)) return installed.get(assets);
  const { body, items } = assets, base = body.get('base'), quads = body.get('quads');
  const state = { made: new Map(), grown: new Map(), roots: rootsOf(base, quads, false), chin: null, base, quads, bone: Object.fromEntries(body.info.bones.map((b, i) => [b.name, i])), assets };
  const lookup = items.get;
  for (const h of HAIRSTYLES) {
    const s = RECIPES.get(h.id);
    if (!s) continue;
    items.info.items.push({ id: h.id, kind: h.slot, map: 'tex/hair_strands.webp', cards: true, alpha: true, shine: s.shine, flowers: !!(s.flowers || s.ties?.some((t) => t.garland)), short: !!(s.short || s.beard), roots: `tex/hair_roots_${rootsName(h.id)}.webp`, part: h.part, license: 'Made for this app', author: '3D Twin' });
  }
  items.get = (name) => {
    const dot = name.lastIndexOf('.'), id = name.slice(0, dot);
    if (!RECIPES.has(id)) return lookup(name);
    if (!state.made.has(id)) make(state, id, null, RECIPES.get(id));
    return state.made.get(id)[name.slice(dot + 1)];
  };
  installed.set(assets, state);
  return state;
}

function withEars(points, normals) {
  const field = bodyField(points, normals);
  let over = null; field.overEars = () => (over ??= bodyField(points, normals, true));
  let close = null; field.close = () => (close ??= closeField(points, normals, field));
  return field;
}

function fieldFor(state, human) {
  if (!human) {
    const n = state.base.length / 3, normals = new Float32Array(state.base.length), Q = state.quads, P = state.base;
    for (let q = 0; q < Q.length; q += 4) {
      const [a, b, c, d] = [Q[q] * 3, Q[q + 1] * 3, Q[q + 2] * 3, Q[q + 3] * 3], u = [0, 1, 2].map((k) => P[c + k] - P[a + k]), v = [0, 1, 2].map((k) => P[d + k] - P[b + k]);
      const N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const i of [a, b, c, d]) for (let k = 0; k < 3; k++) normals[i + k] += N[k];
    }
    const m = state.assets.body.info.bodyVertices;
    for (let i = 0; i < n; i++) { const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) normals[i * 3 + k] /= l; }
    return withEars(P.subarray(0, m * 3), normals);
  }
  if (state.fieldOf === human.points) return state.field;
  const p = Float32Array.from(human.skin.geometry.attributes.position.array, (x) => x * 10);
  state.fieldOf = human.points;
  return (state.field = withEars(p, human.skin.geometry.attributes.normal.array));
}

// How much light reaches each lock through the hair around it: locks lying below others are darker, so the hair has depth.
function depthOf(m) {
  const P = m.pos, n = m.n, C = 0.07, low = [9e9, 9e9, 9e9], high = [-9e9, -9e9, -9e9];
  for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < low[k]) low[k] = P[i]; if (P[i] > high[k]) high[k] = P[i]; }
  const X = Math.ceil((high[0] - low[0]) / C) + 2, Y = Math.ceil((high[1] - low[1]) / C) + 2, Z = Math.ceil((high[2] - low[2]) / C) + 2, D = new Float32Array(X * Y * Z);
  const at = (x, y, z) => { const i = Math.round((x - low[0]) / C), j = Math.round((y - low[1]) / C), k = Math.round((z - low[2]) / C); return i < 0 || j < 0 || k < 0 || i >= X || j >= Y || k >= Z ? -1 : (j * Z + k) * X + i; };
  for (let i = 0; i + 3 < n; i += 2) {
    if (m.root[i] !== m.root[i + 2]) continue;
    const a = i * 3, b = a + 3, c = a + 6, wide = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]), long = Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]);
    if (long > 0.5) continue;
    const x = (P[a] + P[b]) / 2, y = (P[a + 1] + P[b + 1]) / 2, z = (P[a + 2] + P[b + 2]) / 2, dx = (P[c] + P[c + 3]) / 2 - x, dy = (P[c + 1] + P[c + 4]) / 2 - y, dz = (P[c + 2] + P[c + 5]) / 2 - z, parts = Math.max(1, Math.ceil(long / C)), v = wide * long / parts / (C * C);
    for (let q = 0; q < parts; q++) { const t = (q + 0.5) / parts, o = at(x + dx * t, y + dy * t, z + dz * t); if (o >= 0) D[o] += v; }
  }
  const N = m.nrm, out = new Float32Array(n), WAYS = [[0, 0, 0], [0, 0.9, 0.2], [0.8, 0.2, 0.3], [-0.8, 0.2, 0.3]];
  for (let i = 0; i < n; i += 2) {
    const a = i * 3, off = (k) => (((i * k) % 1) - 0.5) * C, x = (P[a] + P[a + 3]) / 2 + off(0.618034), y = (P[a + 1] + P[a + 4]) / 2 + off(0.7548777), z = (P[a + 2] + P[a + 5]) / 2 + off(0.5698403); let light = 0; // a little beside, or the cells of the grid would show as bands
    for (const w of WAYS) {
      let dx = N[a] + N[a + 3] + w[0] * 2, dy = N[a + 1] + N[a + 4] + w[1] * 2, dz = N[a + 2] + N[a + 5] + w[2] * 2; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      let sum = 0; for (let q = 1; q <= 5; q++) { const o = at(x + dx * C * (q + 0.3), y + dy * C * (q + 0.3), z + dz * C * (q + 0.3)); if (o >= 0) sum += D[o]; }
      light += Math.exp(-sum * 0.3) / WAYS.length;
    }
    out[i] = out[i + 1] = light;
  }
  return out;
}

function make(state, id, human, S) {
  const points = human ? human.points : state.base;
  if (S.beard && !state.chin) state.chin = rootsOf(state.base, state.quads, true);
  const roots = S.beard ? state.chin : state.roots, field = fieldFor(state, human);
  // how far this head is from the average one
  const shift = [0, 0, 0];
  for (let i = 0; i < 400; i++) { const r = roots[i]; for (let k = 0; k < 3; k++) { let x = -r.c[k]; for (let j = 0; j < 3; j++) x += points[r.t[j] * 3 + k] * r.w[j]; shift[k] += x / 400; } }
  const m = grow(S, roots, points, field, shift), n = m.n;
  if (!S.beard) { const light = depthOf(m); for (let i = 0; i < n; i++) m.fib[i * 4 + 2] *= 0.34 + 0.78 * light[i]; }
  const out = { ref: new Uint16Array(n * 3), bary: new Float32Array(n * 3), offset: new Float32Array(n * 3), vertex: Uint32Array.from({ length: n }, (_, i) => i), uv: Float32Array.from(m.uv), tri: Uint32Array.from(m.tri), skinIndex: new Uint8Array(n * 4), skinWeight: new Uint8Array(n * 4), free: Float32Array.from(m.free), flex: Uint8Array.from(m.flex, (x) => Math.round(Math.min(1, x) * 255)), strandDir: Int8Array.from(m.dir, (x) => Math.round(x * 127)), softNormal: Int8Array.from(m.nrm, (x) => Math.round(x * 127)), tone: Uint8Array.from(m.tone, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255)), fibre: Uint8Array.from(m.fib, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255)) };
  const B = state.bone;
  for (let i = 0; i < n; i++) {
    const r = m.root[i];
    for (let k = 0; k < 3; k++) {
      out.ref[i * 3 + k] = r.t[k]; out.bary[i * 3 + k] = r.w[k];
      out.offset[i * 3 + k] = m.pos[i * 3 + k] - (points[r.t[0] * 3 + k] * r.w[0] + points[r.t[1] * 3 + k] * r.w[1] + points[r.t[2] * 3 + k] * r.w[2]);
    }
    // hair turns with the head, and rests on the chest and back further down
    const y = m.pos[i * 3 + 1] - shift[1], h = Math.round(255 * smooth(y, 5.5, 6.7)), c = Math.round((255 - h) * smooth(y, 6.6, 5.6));
    out.skinIndex.set([B.head, B.spine01, B.neck02, 0], i * 4); out.skinWeight.set([h, c, 255 - h - c, 0], i * 4);
  }
  state.made.set(id, out);
  return out;
}


// A short number for the shape of a body, to tell whether it changed.
function markOf(points) {
  const a = points instanceof Float32Array ? points : Float32Array.from(points), v = new Uint32Array(a.buffer, a.byteOffset, a.length);
  let h = 2166136261;
  for (let i = 0; i < v.length; i++) h = Math.imul(h ^ v[i], 16777619);
  return h >>> 0;
}

// Puts a hairstyle (or a beard) on a person, made to fit this very head, neck and shoulders.
// Pass null to take it off. Call it again after a large change of body shape. shape holds the person's own wishes (see CONTROLS), dye a second colour.
export function wearHair(human, id, hex = 0x2b1c12, { slot = null, grey = 0, shape = null, dye = null } = {}) {
  const state = installHair(human.assets), style = HAIRSTYLES.find((h) => h.id === id);
  slot ??= style?.slot ?? 'hair';
  if (!id) human.wear(slot, null);
  else {
    const S = RECIPES.has(id) ? wished(RECIPES.get(id), slot === 'hair' && human.hairLine ? { ...shape, line: human.hairLine } : shape) : null;
    if (S) {
      if (!human.joints) human.update();
      // A style already grown for this very head with these wishes is used again.
      const key = `${id} ${JSON.stringify(shape ?? null)} ${human.hairLine || 0} ${markOf(human.points)}`, was = state.grown.get(key), grown = was ?? make(state, id, human, S);
      state.made.set(id, grown);
      state.grown.delete(key); state.grown.set(key, grown);
      if (state.grown.size > 10) state.grown.delete(state.grown.keys().next().value);
    }
    const item = human.item(id), shine = (item.shine ?? 1) * shineOf(shape), worn = human.wear(slot, id, hairMaterialFor(item, hex, { grey, dye, shine, start: startOf(S) }));
    const g = human.assets.items.get, geo = worn.mesh.geometry;
    if (item.cards) for (const [name, size] of [['strandDir', 3], ['softNormal', 3], ['fibre', 4], ['flex', 1], ['tone', 1]]) geo.setAttribute(name, new THREE.BufferAttribute(g(`${id}.${name}`), size, true));
    worn.mesh.material.userData.geometry = geo;
    worn.recipe = S;
    const free = g(`${id}.free`);
    if (free) worn.free = free;
    if (item.cards) singleHairs(human, S, worn, hex, { grey, dye, shine, thick: thickOf(shape) });
  }
  shadeSkin(human, hex);
  return human.worn.get(slot);
}

// ---------------------------------------------------------------- the person's own wishes: length, density and so on

// Every value runs from -1 to 1, with 0 as the style was designed.
const grade = (v, low, high) => { const x = Math.min(1, Math.max(-1, v || 0)); return x < 0 ? 1 + x * (1 - low) : 1 + x * (high - 1); };
const shineOf = (w) => grade(w?.shine, 0.15, 1.9), thickOf = (w) => grade(w?.thick, 0.62, 1.75);
const SIDES = { left: 0.34, middle: 0, right: -0.34 };
const FRONT = (S) => S.short && S.comb === 'forward' && !S.fringe && (S.len.front ?? S.len.top) >= 0.3;
const PARTED = (S) => !S.beard && !S.plait && (S.comb === 'part' || (S.ties?.length === 1 && Math.abs(S.ties[0].at[0]) < 0.3 && !S.comb));
const LOPSIDED = (S) => !!(S.lean || S.fringe?.sweep || S.ties?.some((t) => Math.abs(t.at[0]) > 0.3 && S.ties.length === 1));

// Which wishes change something in this style: { key: [label, lowest, highest] }.
export function controlsOf(id) {
  const S = RECIPES.get(id), out = {};
  if (!S) return id ? { shine: ['Shine', -1, 1] } : out;
  if (S.beard) { if (S.len0) out.length = ['Length', -1, 1]; out.density = ['Density', -1, 1]; return out; }
  const tail = S.ties?.some((t) => t.kind !== 'bun' && !t.puff), bun = S.ties?.length && !tail, loose = !S.ties || S.upTo != null && S.len.side > 0.1;
  if (loose || tail) out.length = ['Length', -1, 1];
  out.density = ['Density', -1, 1];
  if (!S.scalp && (S.ties || S.len.top >= 0.3) && !S.box && S.comb !== 'up' && !S.shell && !S.plait?.rows) out.volume = [bun ? 'Size and volume' : 'Volume', -1, 1];
  if (!S.scalp && !S.plait && !S.shell && !S.free && (loose ? S.len.top >= 0.45 : S.ties.some((t) => t.kind === 'tail'))) out.curl = [S.curl || S.ties?.some((t) => t.curl) ? 'Curl' : 'Waves and curl', S.curl || S.ties?.some((t) => t.curl) ? -1 : 0, 1];
  out.thick = [S.plait ? { braid: 'Braid thickness', twist: 'Twist thickness', loc: 'Loc thickness' }[S.plait.kind] : 'Strand thickness', -1, 1];
  out.shine = ['Shine', -1, 1];
  if (S.fringe || FRONT(S)) out.fringe = ['Fringe length', -1, 1];
  if (S.fade && S.short && !S.box) out.fade = ['Fade height', -1, 1];
  if (S.burst) out.fade = ['Fade size', -1, 1];
  if (S.box) out.fade = ['Fade height', -1, 1];
  if (PARTED(S)) out.part = ['Parting'];
  if (LOPSIDED(S)) out.mirror = ['Mirror'];
  return out;
}

// Where the parting of a style lies now.
export const partOf = (id, w) => { const S = RECIPES.get(id); if (w?.part) return w.part; const x = (S?.px ?? SIDES[S?.part] ?? 0) * (w?.mirror ? -1 : 1); return x > 0.1 ? 'left' : x < -0.1 ? 'right' : 'middle'; };

// A changed copy of a recipe. The recipe itself is shared and stays as it is.
function wished(S, w) {
  if (!w || !Object.values(w).some(Boolean)) return S;
  const can = controlsOf(S.key), v = (k) => (can[k] ? Math.min(can[k][2] ?? 1, Math.max(can[k][1] ?? -1, w[k] || 0)) : 0);
  if (S.beard) {
    const T = { ...S, ...S.again(grade(v('length'), 0.5, S.len0 > 0.3 ? 1.5 : 1.9), grade(v('density'), 0.7, 1.12)), seed: S.seed, key: S.key, amount: grade(v('density'), 0.45, 1.5) };
    T.rep = (S.rep ?? 1) * T.amount;
    return T;
  }
  const T = { ...S, len: { ...S.len }, wished: true };
  if (S.ties) T.ties = S.ties.map((t) => ({ ...t, at: [...t.at], push: t.push && [...t.push] }));
  if (S.fringe) T.fringe = { ...S.fringe };
  if (S.plait) T.plait = { ...S.plait };
  const scale = (o, k, by) => { if (o[k] != null) o[k] *= by; };

  if (w.mirror) {
    if (S.px != null) T.px = -S.px;
    if (S.part === 'left' || S.part === 'right') T.part = S.part === 'left' ? 'right' : 'left';
    if (S.lean) T.lean = -S.lean;
    if (S.fringe?.sweep) T.fringe.sweep = -S.fringe.sweep;
    for (const t of T.ties ?? []) { t.at[0] *= -1; if (t.push) t.push[0] *= -1; }
  }
  if (w.part && can.part) { const now = Math.abs(S.px ?? SIDES[S.part] ?? 0); T.part = w.part; T.px = Math.sign(SIDES[w.part]) * (now > 0.1 ? now : 0.34); if (S.short && w.part === 'middle' && now) { T.lift = Math.min(0.6, S.lift); T.vol = Math.min(0.24, S.vol); } }

  const l = v('length');
  if (l) {
    if (S.short) {
      const k = S.shell ? grade(l, 0.6, 1.35) : S.scalp ? grade(l, 0.7, 2.4) : S.comb === 'forward' ? grade(l, 0.6, 1.4) : grade(l, 0.6, 1.55), clipped = (S.len.side ?? 1) <= 0.25;
      for (const p of ['top', 'front', 'back', 'side', 'low']) if (T.len[p] != null) T.len[p] = clipped && p === 'side' ? Math.min(0.25, T.len[p] * k) : T.len[p] * k;
      if (S.comb === 'forward') for (const p of ['front', 'top']) if (T.len[p] != null) T.len[p] = Math.min(T.len[p], Math.max(S.len[p], 0.88)); // it stays above the eyes
      if (S.box) T.box = { ...S.box, top: 8.52 + (S.box.top - 8.52) * grade(l, 0.45, 1.7) };
      if (S.shell) { T.shell = { ...S.shell, out: S.shell.out * k }; if (!S.box) T.vol *= k; }
      if (S.seg) T.seg = Math.min(26, Math.round(S.seg * Math.max(0.8, k)));
    } else if (!S.ties || S.upTo != null) {
      const side = S.len.side, by = side * (grade(l, 0.45, side < 1.2 ? 2 : side < 3 ? 1.55 : 1.25) - 1);
      for (const p of ['top', 'front', 'side', 'back']) if (T.len[p] != null) T.len[p] = Math.max(0.3, T.len[p] + by);
      if (T.len.low != null) T.len.low = Math.max(0.15, T.len.low + by);
      T.seg = Math.min(34, Math.round((S.seg ?? 12) * Math.max(1, 1 + by / (side + 1.1))));
    }
    for (const t of T.ties ?? []) if (t.len) t.len *= grade(l, 0.45, 1.45);
    if (S.plait?.tail) T.plait.tail *= grade(l, 0.12, 2.6);
  }
  const d = v('density');
  if (d) {
    const k = T.amount = grade(d, 0.45, 1.8); T.n = Math.round(S.n * (S.plait ? 1 : k));
    if (k < 1) T.w = S.w * k ** -0.4; // fewer, wider locks still cover the skin
    if (S.shell) T.shell = { ...T.shell ?? S.shell, n: Math.round(S.shell.n * Math.max(0.7, k)) };
    if (S.fringe) T.fringe.n = Math.round(S.fringe.n * grade(d, 0.7, 1.35));
    for (const t of T.ties ?? []) t.n2 = t.n2 && Math.round(t.n2 * grade(d, 0.75, 1.3));
    if (S.plait?.size) { T.plait.size *= grade(d, 1.18, 0.84); }
    if (S.plait?.rows) { T.plait.rows *= grade(d, 1.3, 0.78); T.plait.r *= grade(d, 1.2, 0.82); }
  }
  const b = v('volume');
  if (b) {
    const k = grade(b, 0.35, 1.6); T.vol = (T.vol ?? 0.15) * k + Math.max(0, b) * 0.05; T.lift = Math.min(1, (T.lift ?? 0.3) * grade(b, 0.6, 1.3)); T.tieVol = (S.tieVol ?? 1) * grade(b, 0.5, 2.2);
    if (S.stand) T.stand = S.stand * k;
    for (const t of T.ties ?? []) { t.r *= grade(b, 0.78, 1.25); if (t.puff) t.puff *= grade(b, 0.75, 1.25); }
  }
  const c = v('curl');
  if (c) {
    const bend = ([a, wave, ...rest]) => [a * (c < 0 ? 1 + c : 1 + 0.6 * c), c < 0 ? wave : Math.max(0.24, wave * (1 - 0.45 * c)), ...rest], fresh = [0.022 + 0.05 * c, 1.15 - 0.6 * c, 0.3, 0.7];
    if (!S.ties || S.upTo != null) { T.curl = S.curl ? bend(S.curl) : fresh; if (!(S.clump?.[0])) T.clump = [140, 0.5]; T.seg = Math.max(T.seg ?? 12, S.short ? 14 : 24); }
    for (const t of T.ties ?? []) if (t.kind === 'tail') t.curl = t.curl ? bend(t.curl) : [0.03 + 0.07 * c, 1.2 - 0.6 * c];
  }
  if (S.plait && w.thick) T.plait.r *= grade(v('thick'), 0.72, 1.3);
  const f = v('fringe');
  if (f) { if (S.fringe) scale(T.fringe, 'len', grade(f, 0.62, 1.25)); else { const now = T.len.front ?? T.len.top; T.len.front = f < 0 ? now * grade(f, 0.55, 1) : now + f * Math.max(0.06, Math.min(0.3 * now, 0.92 - now)); } }
  const h = v('fade');
  if (h && S.burst) T.burst = S.burst.map((x) => x + h * 0.2);
  else if (h) {
    const up = h * (h > 0 ? 0.3 : 0.45), top = S.topY ?? [7.62, 7.98];
    T.fade = [Math.max(6.6, S.fade[0] + up), Math.min(7.98, Math.max(7.05, S.fade[1] + up))];
    T.topY = [Math.min(7.8, top[0] + up * 0.6), Math.min(8.02, top[1] + up * 0.5)];
    if (S.stop) T.stop = Math.min(7.92, S.stop + up * 0.6);
  }
  if (w.line) T.line = { ...S.line, up: (S.line?.up ?? 0) + Math.min(0.25, Math.max(-0.2, w.line)) }; // in decimetres, higher or lower than designed
  T.painted = !!(w.line || l && S.short || h || d && S.plait || h); // the shade of the scalp has to follow
  return T;
}

// Hair leaves the skin within a centimetre, however long it is; the shaders measure in parts of its length.
const startOf = (S) => (S && !S.short && !S.beard && !S.ties && !S.plait ? Math.min(1, 1.6 / Math.max(S.len?.top ?? 1, 0.1)) : 1);

// Draws the locks of a style again as single hairs. They share the points of the locks, so they move with them.
const HAIRS = 62000;
function singleHairs(human, style, worn, hex, { grey, dye, shine, thick }) {
  const { mesh } = worn, from = mesh.geometry, P = from.attributes.position.array, n = P.length / 3, cards = from.attributes.fibre.count / 2;
  const across = new Float32Array(n * 3);
  const measure = () => { const P = from.attributes.position.array; for (let i = 0; i < n * 3; i += 6) for (let k = 0; k < 3; k++) across[i + k] = across[i + 3 + k] = P[i + 3 + k] - P[i + k]; };
  measure();
  // one outward direction for both edges of a lock, or a hair would be as wide as the lock
  const S = from.attributes.softNormal.array, lift = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 2) {
    const v = [0, 1, 2].map((k) => S[i * 3 + k] + S[i * 3 + 3 + k]), l = Math.hypot(...v) || 1;
    for (let k = 0; k < 3; k++) lift[i * 3 + k] = lift[i * 3 + 3 + k] = v[k] / l;
  }
  // hairs spread a few millimetres outwards; clipped ones only as far as their length allows, or they would show a kink
  if (!style.beard) for (let i = 0, F = from.attributes.fibre; i < n;) {
    let j = i + 2, long = 0; while (j < n && F.getX(j) > F.getX(j - 2)) { long += Math.hypot(P[j * 3] - P[j * 3 - 6], P[j * 3 + 1] - P[j * 3 - 5], P[j * 3 + 2] - P[j * 3 - 4]); j += 2; }
    const k = Math.min(1, long / 0.045); if (k < 1) for (let q = i * 3; q < j * 3; q++) lift[q] *= k;
    i = j;
  }
  let locks = 0; { const T = from.index.array; for (let i = 0; i < T.length; i += 6) if (!i || T[i] !== T[i - 6] + 2) locks++; }
  const each = style.beard && style.len0 < 0.05 ? 7 : Math.max(5, Math.min(40, Math.round(HAIRS * (style.scalp ? 2 : 1) * (style.amount ?? 1) / Math.max(locks, 1)), Math.round((style.short ? 5.4e6 : 3e6) / from.index.count))), rnd = random(3), one = new Float32Array(each * 4);
  // spread over the lock in such an order that the first few already cover it
  for (let i = 0; i < each; i++) one.set([(i * 0.618034 + rnd() / each) % 1, rnd(), rnd(), rnd()], i * 4);
  const geo = new THREE.InstancedBufferGeometry();
  for (const k of Object.keys(from.attributes)) geo.setAttribute(k, from.attributes[k]);
  geo.setAttribute('across', new THREE.BufferAttribute(across, 3));
  // Hair that swings or lies on a shoulder turns its locks. The single hairs must know at once, or each would be drawn as wide as the lock has turned.
  Object.defineProperty(from.attributes.position, 'needsUpdate', { configurable: true, set(on) { if (!on) return; this.version++; measure(); geo.attributes.across.needsUpdate = true; } });
  geo.setAttribute('lift', new THREE.BufferAttribute(lift, 3));
  geo.setAttribute('one', new THREE.InstancedBufferAttribute(one, 4));
  geo.setIndex(from.index); geo.instanceCount = geo.userData.each = each;
  const hairs = new THREE.SkinnedMesh(geo, hairMaterialFor(human.item(worn.id), hex, { grey, dye, shine, thick, strands: true, start: startOf(style), spread: style.spread ?? (style.plait ? 1.25 : !style.beard ? 1.5 : style.len0 < 0.05 ? 7 : 3) }));
  hairs.name = 'SingleHairs'; hairs.frustumCulled = false; hairs.receiveShadow = true; hairs.userData.liveOnly = true;
  hairs.bind(human.skeleton, new THREE.Matrix4());
  mesh.add(hairs);
  mesh.material.under(); // the locks become the dark mass below the hairs
  if (style.beard && style.len0 < 0.3) mesh.material.visible = false; // a short beard is nothing but hairs on skin
  const { setColor, setGrey, setDye, setShine } = mesh.material;
  mesh.material.setDye = (d) => { setDye(d); hairs.material.setDye(d); };
  mesh.material.setShine = (s) => { setShine(s); hairs.material.setShine(s); };
  mesh.material.setThick = hairs.material.setThick;
  mesh.material.setColor = (h) => { setColor(h); hairs.material.setColor(h); };
  mesh.material.setGrey = (g) => { setGrey(g); hairs.material.setGrey(g); };
  from.addEventListener('dispose', () => { geo.dispose(); hairs.material.dispose(); });
}

// Changes that need no new hair: colour, shine and the thickness of single hairs.
export function restyle(human, slot, { hex, shape, dye }) {
  const worn = human.worn.get(slot), m = worn?.mesh.material; if (!m?.setDye) return;
  if (hex != null) m.setColor(hex);
  if (dye !== undefined) m.setDye(dye);
  if (shape) { m.setShine((human.item(worn.id).shine ?? 1) * shineOf(shape)); m.setThick?.(thickOf(shape)); }
}

// Where each point of the skin picture lies on the average head, as [index, x, y, z] lists. Worked out once.
let spots = null;
function skinSpots(human, N) {
  if (spots?.N === N) return spots;
  const P = human.refine(human.base, new Float32Array(human.fine.length)), g = human.assets.body.get, U = g('skinUv'), V = human.skinVertex, T = human.skinTri, who = new Int32Array(N * N).fill(-1), W = new Float32Array(N * N * 2);
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [T[t], T[t + 1], T[t + 2]]; if (P[V[a] * 3 + 1] < 5.9 || P[V[b] * 3 + 1] < 5.9 || P[V[c] * 3 + 1] < 5.9) continue;
    const x = [a, b, c].map((i) => U[i * 2] * N - 0.5), y = [a, b, c].map((i) => (1 - U[i * 2 + 1]) * N - 0.5), d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2]); if (Math.abs(d) < 1e-9) continue;
    const e = 3 / Math.sqrt(Math.abs(d)) * 0.35; // a little beyond the triangle, so that no seam stays bare
    for (let j = Math.max(0, Math.floor(Math.min(...y)) - 1); j <= Math.min(N - 1, Math.ceil(Math.max(...y)) + 1); j++) for (let i = Math.max(0, Math.floor(Math.min(...x)) - 1); i <= Math.min(N - 1, Math.ceil(Math.max(...x)) + 1); i++) {
      const u = ((y[1] - y[2]) * (i - x[2]) + (x[2] - x[1]) * (j - y[2])) / d, v = ((y[2] - y[0]) * (i - x[2]) + (x[0] - x[2]) * (j - y[2])) / d, w = 1 - u - v, low = Math.min(u, v, w), o = j * N + i;
      if (low < -e || (who[o] >= 0 && low < 0)) continue;
      who[o] = t; W[o * 2] = u; W[o * 2 + 1] = v;
    }
  }
  let n = 0; for (const t of who) if (t >= 0) n++;
  const at = new Uint32Array(n), pos = new Float32Array(n * 3);
  for (let o = 0, i = 0; o < who.length; o++) { const t = who[o]; if (t < 0) continue; const w = [W[o * 2], W[o * 2 + 1], 1 - W[o * 2] - W[o * 2 + 1]]; at[i] = o; for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) pos[i * 3 + c] += P[V[T[t + k]] * 3 + c] * w[k]; i++; }
  return (spots = { N, at, pos });
}

// The scalp under one recipe as picture data: red is hair, green is light.
function paintRoots(human, S, N) {
  const { at, pos } = skinSpots(human, N), out = new ImageData(N, N), D = out.data, rnd = random(9), c = [0, 0, 0];
  for (let i = 0; i < D.length; i += 4) { D[i + 1] = 255; D[i + 3] = 255; }
  for (let i = 0; i < at.length; i++) { c[0] = pos[i * 3]; c[1] = pos[i * 3 + 1]; c[2] = pos[i * 3 + 2]; const [a, b] = scalpShade(S, c), o = at[i] * 4; D[o] = 255 * Math.min(1, Math.max(0, a * (1 + 0.06 * (rnd() + rnd() - 1)))); D[o + 1] = 255 * Math.min(1, Math.max(0, b)); }
  return out;
}

// For the tool that makes the pictures: the scalp of a style, finely painted.
export function rootsPicture(human, id, N = 1024) { const c = Object.assign(document.createElement('canvas'), { width: N, height: N }); c.getContext('2d').putImageData(paintRoots(human, RECIPES.get(id), N), 0, 0); return c; }

// The shade of hair and beard on the skin. With both, the two pictures become one.
const pictures = new Map(), LIVE = 'tex/hair_roots_full.webp#worn', SIZE = 1024;
const flat = () => Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
const loaded = (path) => { if (!pictures.has(path)) pictures.set(path, new Promise((ok, no) => { const i = new Image(); i.onload = () => { const c = flat(), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, SIZE, SIZE); ok(g.getImageData(0, 0, SIZE, SIZE)); }; i.onerror = no; i.src = new URL(`assets/${path}`, import.meta.url).href; })); return pictures.get(path); };
let turn = 0;
export function shadeSkin(human, hex, beardHex = human.beardHex) {
  const skin = human.skin.material, worn = ['hair', 'beard'].map((s) => human.worn.get(s)); if (!skin.setRoots) return;
  human.beardHex = beardHex;
  const parts = worn.map((w) => w && (w.recipe?.painted || (w.recipe?.beard && w.recipe.amount) ? { S: w.recipe } : human.item(w.id)?.roots ? { path: human.item(w.id).roots } : null)), [a, b] = parts;
  // longer hair keeps the light off the scalp; a beard and a buzz cut do not
  const cutNow = worn[0] && (worn[0].recipe ?? RECIPES.get(worn[0].id)), top = !worn[0] ? 0 : cutNow?.scalp || cutNow?.plait ? 0 : cutNow?.len?.top ?? 1, deep = Math.min(1, Math.max(0, (top - 0.12) / 0.25));
  const own = b && beardHex != null && beardHex !== hex, tint = b && !a && own ? beardHex : hex;
  // a beard lighter than the hair shades the skin less
  const light = (h) => { const c = new THREE.Color(h); return 0.21 * c.r + 0.72 * c.g + 0.07 * c.b; }, pale = own && a ? Math.min(1, Math.max(0.35, ((light(hex) + 0.02) / (light(beardHex) + 0.02)) ** 0.5)) : 1;
  const key = JSON.stringify(parts.map((p) => p && (p.path ?? [p.S.key, p.S.len, p.S.fade, p.S.line, p.S.burst, p.S.plait, p.S.tint, p.S.len0, p.S.box]))) + pale.toFixed(2);
  if (!(a && b) && !(a ?? b)?.S) { human.rootsWanted = null; skin.setRoots(a || b ? { roots: (a || b).path } : null, tint, deep); return; }
  if (human.rootsWanted === key && human.rootsShown === key) { skin.setRoots({ roots: LIVE }, tint, deep); return; }
  human.rootsWanted = key; human.rootsShown = null;
  skin.setRoots({ roots: human.rootsLive ? LIVE : human.item((worn[0] ?? worn[1]).id).roots }, tint, deep);
  const mine = ++turn, live = texture(LIVE, false);
  setTimeout(async () => { // after the picture of the new hair, so that a slider never waits for this
    if (mine !== turn) return;
    const read = async (p) => { if (!p) return null; if (p.path) return loaded(p.path); const c = flat(), s = Object.assign(document.createElement('canvas'), { width: SIZE / 2, height: SIZE / 2 }), g = c.getContext('2d', { willReadFrequently: true }); s.getContext('2d').putImageData(paintRoots(human, p.S, SIZE / 2), 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, SIZE, SIZE); return g.getImageData(0, 0, SIZE, SIZE); };
    const [x, y] = await Promise.all([read(a), read(b)]); while (!live.image) await ready();
    if (human.rootsWanted !== key || mine !== turn) return;
    const c = flat(), g = c.getContext('2d'), p = new ImageData(new Uint8ClampedArray((x ?? y).data), SIZE, SIZE), d = p.data, q = x && y?.data;
    if (q) for (let i = 0; i < d.length; i += 4) { d[i] = Math.max(d[i], q[i] * pale); d[i + 1] = Math.min(d[i + 1], q[i + 1]); }
    g.putImageData(p, 0, 0);
    live.image = c; live.needsUpdate = true;
    human.rootsShown = key; human.rootsLive = true; skin.setRoots({ roots: LIVE }, null);
  }, 60);
}

// For tests: the raw recipe.
export const recipeOf = (id) => RECIPES.get(id);

// For tools/hair_roots.py: the shade of the scalp under every style, at each point of the smooth body.
export function scalpPictures(points) {
  const out = {};
  for (const h of HAIRSTYLES) if (RECIPES.has(h.id)) { const name = rootsName(h.id); out[name] ??= Array.from({ length: points.length / 3 }, (_, i) => (points[i * 3 + 1] < 5.9 ? null : scalpShade(RECIPES.get(h.id), [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]).map((x) => Math.round(x * 100) / 100))); }
  return out;
}
