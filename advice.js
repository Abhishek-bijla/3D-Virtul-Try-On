// Hairstyle suggestions: reads the shape of the twin's own face and picks styles by rules written by hand.
import { small } from './small.js';
import { HAIRSTYLES, recipeOf } from './hairstyles.js';
import { loadJson } from './net.js';

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ramp = (v, a, b) => clamp((v - a) / (b - a));

// ---- the shape of the face ------------------------------------------------------------
let marks;
export const landmarks = () => (marks ??= loadJson(new URL('assets/face_map.json', import.meta.url)).then((m) => m.front).catch((e) => { marks = null; throw e; }));

// For each measure: the usual value beside the width at the cheekbones, and how much people differ.
const USUAL = { length: [1.12, 0.07], forehead: [0.82, 0.035], jaw: [0.768, 0.04], chin: [0.433, 0.035] };
// Where each shape lies, in steps of that difference.
const SHAPES = {
  oval: [0.5, 0.2, -0.3, -0.1], round: [-1.7, -0.3, -0.1, 0.5], square: [-0.4, 0.4, 1.6, 1.4], oblong: [1.9, 0.1, 0.4, 0.3], heart: [0, 1.1, -1.1, -1.7], diamond: [0.2, -1.1, -1.7, -0.9],
};

// Widths and length of the face in centimetres, taken in the rest pose.
export function measureFace(points, front) {
  const at = (i, c) => { const m = front[i]; return (points[m[0] * 3 + c] * m[3] + points[m[1] * 3 + c] * m[4] + points[m[2] * 3 + c] * m[5]) * 10; };
  const wide = (a, b) => Math.abs(at(a, 0) - at(b, 0));
  return { length: at(10, 1) - at(152, 1), forehead: wide(54, 284), cheekbones: wide(234, 454), jaw: wide(172, 397), chin: wide(149, 378) };
}

export function readShape(cm) {
  const z = Object.entries(USUAL).map(([k, [mean, spread]]) => (cm[k] / cm.cheekbones - mean) / spread);
  const far = Object.entries(SHAPES).map(([name, p]) => ({ name, d: Math.hypot(...p.map((v, i) => (z[i] - v) * (i ? 1 : 1.3))) })).sort((a, b) => a.d - b.d);
  const lead = far[1].d - far[0].d;
  return { name: far[0].name, next: far[1].name, sure: lead > 1 ? 'Clearly' : lead > 0.4 ? 'Most likely' : 'Between', round: cm.chin / cm.jaw > 0.565 };
}

// ---- what a style is like --------------------------------------------------------------
const known = new Map();
// Everything the rules look at, from the recipe. A style without a recipe is read from its category and length.
export function traits(style) {
  if (known.has(style.id)) return known.get(style.id);
  const r = recipeOf(style.id) ?? {}, len = r.len ?? {}, name = style.name.toLowerCase(), cat = style.category, has = (re) => re.test(name);
  const short = r.short ?? style.length === 'short', loose = !r.ties && has(/locs|box braids|twists/), tied = Boolean(r.ties) || (!loose && (['Tied up', 'Buns', 'Braids'].includes(cat) || has(/ponytail|bun\b|knot|braid/)));
  const top = len.top ?? (short ? 0.5 : 2.5), side = len.side ?? (short ? 0.2 : 1.8), vol = r.vol ?? 0.15;
  const bend = r.curl ? r.curl[0] / r.curl[1] : 0;
  const curl = Math.max(/Curly|Afro/.test(cat) || has(/curl|coil|locs|cornrow|twists/) ? 0.9 : 0, has(/wav/) ? 0.45 : 0, ramp(bend, 0.03, 0.2) * 0.9);
  const forward = short && r.comb === 'forward' && (len.front ?? top) >= 0.45;
  const t = {
    short, tied, curl, long: !short && !(tied && !r.len?.low) && side > 1.9 ? 1 : 0, half: Boolean(r.ties) && side > 1.2,
    chin: !short && !tied && (cat === 'Bobs' || side <= 1.35) ? 1 : 0,
    height: short ? clamp(ramp(vol * 1.6 + (r.stiff ?? 0.14) * (r.lift ?? 0.45) * 0.9, 0.2, 0.75) * (top > 0.35 ? 1 : 0.2)) : tied && has(/high|top/) ? 0.6 : ramp(vol, 0.28, 0.44) * 0.5,
    tight: short && side <= 0.13 ? 1 : 0, full: short ? ramp(side, 0.3, 0.8) * ramp(vol, 0.1, 0.35) : tied ? 0 : Math.max(ramp(vol, 0.18, 0.36), cat === 'Afro' ? 1 : 0),
    fringe: Boolean(r.fringe) || forward || has(/fringe/), open: (r.fringe?.open ?? 0) >= 1 || has(/curtain|middle part flow/), sweep: has(/side.?swe|side fringe|side part|comb over|side wave/) || Math.abs(r.px ?? 0) >= 0.3 || (short && r.comb === 'part' && r.part !== 'middle'),
    back: r.comb === 'back' || (tied && !r.fringe), sleek: ramp(r.shine ?? 1, 1.1, 1.35) * 0.6 + (r.mess !== undefined && r.mess <= 0.02 ? 0.5 : 0) + (cat === 'Combed' ? 0.2 : 0),
    messy: Math.max(ramp(r.mess ?? 0.05, 0.09, 0.2), has(/messy|tousled|shag|wolf/) ? 1 : 0), layers: ramp(r.vary ?? 0.05, 0.08, 0.2) || (has(/layer|feather/) ? 1 : 0),
    shaved: short && top < 0.2, bold: has(/mohawk|hawk|mullet|two buns|puffs|bowl|spik|edgar|two braids|shaved sides|undercut|ducktail|two low|two half/), low: has(/low/) && tied, up: tied && !(Boolean(r.ties) && side > 1.2),
  };
  // how much work it takes: products, heat, visits to the barber
  t.work = 0.9 * t.height * (t.short && t.back ? 1.6 : 0.8) + (t.tight && side <= 0.07 ? 0.7 : 0) + 0.7 * clamp(t.sleek) * (t.tied ? 0.5 : 1) + (t.fringe && !t.short ? 0.5 : 0) + (has(/braid/) ? 0.7 : 0) + (cat === 'Volume' || cat === 'Afro' ? 0.5 : 0) + (side > 3 ? 0.6 : 0) + (cat === 'Combinations' ? 0.3 : 0) + (t.shaved ? -0.6 : 0);
  known.set(style.id, t);
  return t;
}

// ---- the rules ------------------------------------------------------------------------
// [how strongly it applies to these traits, weight, reason]. A rule without a reason only moves a style down or up.
const FACE = {
  round: [
    [(t) => t.height, 1.5, 'Height on top balances a round face'], [(t) => (t.tight && t.height < 0.5 ? 0.7 : 0), 1, 'Close sides add length to a round face'],
    [(t) => (t.long && !t.full ? 1 : t.long * 0.5), 1, 'Length below the chin balances a round face'], [(t) => (t.sweep ? 1 : 0), 0.8, 'A side part adds an angle to a round face'],
    [(t) => (t.open ? 1 : 0), 0.8, 'An open fringe frames a round face'], [(t) => (t.chin && t.full ? 1 : 0), -1.2], [(t) => (t.fringe && !t.open && !t.height ? 1 : 0), -0.8],
  ],
  square: [
    [(t) => (t.curl > 0.2 && !t.tight ? 0.6 + t.curl * 0.4 : 0), 1.2, 'Soft waves or curls balance a strong jaw'], [(t) => t.layers * (t.short ? 0.4 : 1), 1, 'Loose layers soften the line of the jaw'],
    [(t) => (t.sweep ? 1 : 0), 0.7, 'A side part balances a square face'], [(t) => (t.short && t.height > 0.3 ? t.height : 0), 1.1, 'Height on top balances a wide jaw'], [(t) => (t.short && t.messy ? t.messy : 0), 0.9, 'Loose texture balances straight lines'],
    [(t) => (t.open ? 1 : 0), 0.7, 'An open fringe frames a square face'], [(t) => (t.chin && t.curl < 0.2 && !t.layers ? 1 : 0), -1], [(t) => (t.fringe && t.sleek > 0.4 && !t.open ? 1 : 0), -0.8],
  ],
  oblong: [
    [(t) => (t.fringe && !t.open ? 1 : 0), 1.4, 'A fringe balances a longer face'], [(t) => (t.open ? 1 : 0), 1, 'An open fringe balances a longer face'], [(t) => t.full * (t.long ? 0.7 : 1), 1.1, 'Fullness at the sides balances a longer face'],
    [(t) => t.chin, 0.9, 'Hair that ends near the chin adds width'], [(t) => (t.sweep && t.height < 0.5 ? 1 : 0), 0.6, 'A low side part suits a longer face'], [(t) => t.height, -1.1], [(t) => (t.long && !t.full ? 1 : 0), -0.9], [(t) => (t.up && !t.fringe ? 1 : 0), -0.5],
  ],
  heart: [
    [(t) => (t.chin ? 0.6 + 0.4 * t.full : 0), 1.3, 'Fullness near the chin balances a wide forehead'], [(t) => (t.open ? 1 : 0), 1.1, 'An open fringe balances a wide forehead'], [(t) => (t.fringe && !t.open ? 0.8 : 0), 1, 'A fringe balances a wide forehead'],
    [(t) => (t.sweep ? 1 : 0), 0.8, 'A side part suits a heart-shaped face'], [(t) => (t.long && t.curl > 0.2 ? 1 : 0), 0.9, 'Waves below the chin balance a narrow chin'], [(t) => (t.short && !t.tight ? 0.8 : 0), 0.7, 'Some length at the sides suits a narrow chin'], [(t) => (t.tight && t.height > 0.5 ? 1 : 0), -0.7],
  ],
  diamond: [
    [(t) => (t.fringe ? 1 : 0), 1.2, 'A fringe balances wide cheekbones'], [(t) => (t.chin ? 1 : 0), 1, 'Hair near the jaw balances wide cheekbones'], [(t) => (t.sweep ? 1 : 0), 0.8, 'A side part suits a diamond face'],
    [(t) => (t.short && !t.tight ? 1 : 0), 0.8, 'Some length at the sides balances wide cheekbones'], [(t) => (t.long && t.full ? 1 : 0), 0.7, 'Full lengths balance wide cheekbones'], [(t) => (t.back && t.tight ? 1 : 0), -0.6],
  ],
  oval: [
    [(t) => (t.back && !t.tied ? 1 : 0), 0.8, 'Combed back, it keeps an oval face in view'], [(t) => (t.tied && !t.fringe ? 1 : 0), 0.8, 'Tied back, it keeps an oval face in view'], [(t) => (t.sweep ? 1 : 0), 0.8, 'A side part suits an oval face'],
    [(t) => (t.chin ? 1 : 0), 0.8, 'A length near the chin suits an oval face'], [(t) => (t.long ? 1 : 0), 0.7, 'Long lengths suit an oval face'], [(t) => (t.open ? 1 : 0), 0.8, 'An open fringe frames an oval face'], [(t) => (t.short && t.fringe ? 1 : 0), 0.7, 'A short fringe suits an oval face'],
    [(t) => (t.short && t.curl > 0.4 ? 1 : 0), 0.7, 'Curls on top suit an oval face'], [(t) => (t.short && t.height > 0.4 && !t.back ? 0.8 : 0), 0.7, 'Some height suits an oval face'],
  ],
};
const neat = (t) => clamp(t.sleek + (t.sweep && !t.messy ? 0.5 : 0) + (t.low ? 0.5 : 0) + (t.tight && !t.bold && !t.fringe ? 0.2 : 0) - t.messy * 0.6);
const OCCASIONS = {
  Everyday: [[(t) => (t.bold ? 1 : 0), -1], [(t) => clamp(t.sleek), -0.3], [(t) => (t.work < 1 ? 1 : 0), 0.4, 'Easy to wear every day']],
  Office: [[neat, 1.4, 'Neat enough for the office'], [(t) => (t.bold ? 1 : 0), -2], [(t) => t.messy, -0.8]],
  Party: [[(t) => (t.full + t.curl) / 2, 1.3, 'Full of movement for a party'], [(t) => t.height, 0.9, 'Extra height for a party'], [(t) => (t.shaved ? 1 : 0), -0.8]],
  Wedding: [[(t) => (t.up || t.half ? 1 : 0), 1.3, 'Stays in place through a long day'], [(t) => (t.curl > 0.2 && t.curl < 0.8 && !t.short ? 1 : 0), 1, 'Soft waves suit a wedding'], [(t) => (t.short ? neat(t) : 0), 1.4, 'Neat and dressed up for a wedding'], [(t) => (t.bold || t.messy > 0.7 ? 1 : 0), -1.8], [(t) => (t.shaved ? 1 : 0), -0.6]],
  Formal: [[(t) => clamp(t.sleek + (t.low ? 0.4 : 0)), 1.6, 'Smooth and formal'], [(t) => (t.sweep ? 1 : 0), 0.6, 'A clean part looks formal'], [(t) => (t.bold ? 1 : 0), -2.2], [(t) => t.messy, -1.2]],
};
export const OCCASION_NAMES = Object.keys(OCCASIONS), UPKEEP_NAMES = ['Low', 'Any'];

// The six best styles that differ from each other. own: ids of the styles closest to the hair in the photos.
export function suggest({ shape, masculine, occasion = 'Everyday', upkeep = 'Any', own = [], count = 6 }) {
  const list = HAIRSTYLES.filter((h) => h.slot === 'hair' && (h.style === 'any' || h.style === (masculine ? 'masculine' : 'feminine')));
  const mine = own.map((id) => HAIRSTYLES.find((h) => h.id === id)).filter(Boolean).slice(0, 3).map(traits);
  const texture = mine.length ? mine.reduce((s, t) => s + t.curl, 0) / mine.length : null, cropped = mine.length > 0 && mine.every((t) => t.short);
  const kind = texture === null ? '' : texture > 0.6 ? 'curls' : texture > 0.25 ? 'waves' : 'straight hair';
  const scored = list.map((h) => {
    const t = traits(h), why = [];
    let score = 0;
    for (const [test, weight, reason] of [...FACE[shape], ...OCCASIONS[occasion]]) { const v = test(t) * weight; score += v; if (reason && v > 0.25) why.push([v + (FACE[shape].some((r) => r[2] === reason) ? 0.25 : 0), reason]); }
    let work = t.work;
    if (texture !== null) {
      const off = Math.abs(t.curl - texture);
      score += 0.8 - 2 * off; work += off > 0.35 ? 1 : 0;
      if (off < 0.15) why.push([0.65, `Works with your own ${kind}`]);
      if (cropped && !t.short) score -= 1.2; // it would take a year or more to grow
    }
    if (upkeep === 'Low') { score -= 2.5 * clamp(work - 0.6, 0, 2); if (work <= 0.6) { score += 0.3; why.push([0.7, 'Needs little time in the morning']); } }
    return { style: h, traits: t, score, why: why.sort((a, b) => b[0] - a[0]) };
  });
  const picked = [], used = new Map();
  while (picked.length < count && picked.length < scored.length) {
    let best = null;
    for (const s of scored) {
      if (picked.includes(s)) continue;
      let v = s.score;
      for (const p of picked) v -= (p.style.category === s.style.category ? 0.55 : 0) + (p.style.length === s.style.length ? 0.1 : 0) + (p.traits.tied === s.traits.tied ? 0 : -0.05) + (Math.abs(p.traits.curl - s.traits.curl) < 0.15 ? 0.08 : 0);
      // a reason that is on the list already is worth less
      const reason = s.why.map(([w, text]) => [w - 0.35 * (used.get(text) ?? 0), text]).sort((a, b) => b[0] - a[0])[0];
      v -= reason ? 0.3 * (used.get(reason[1]) ?? 0) : 1.5;
      if (!best || v > best.v) best = { v, s, text: reason?.[1] ?? 'A simple shape that suits most faces' };
    }
    picked.push(best.s);
    best.s.text = best.text;
    used.set(best.text, (used.get(best.text) ?? 0) + 1);
  }
  return picked.map((s) => ({ id: s.style.id, name: s.style.name, thumb: s.style.thumb, reason: s.text }));
}

// ---- the group on the Hair page ---------------------------------------------------------
const asked = { occasion: 'Everyday', upkeep: 'Any' };
const ARTICLE = (name) => (/^[aeiou]/.test(name) ? 'an' : 'a');

export function suggestions({ human, state, el, group, chips, onWear }) {
  const box = el('div', { className: 'advice' }), node = group('Suggested for you', box);
  const draw = (front) => {
    const cm = measureFace(human.points, front), shape = readShape(cm), n = (v) => v.toFixed(1);
    const text = shape.sure === 'Between' ? `Your face is between ${shape.name} and ${shape.next}.` : `${shape.sure} ${ARTICLE(shape.name)} ${shape.name} face.`;
    const row = (label, names, key) => { const c = chips(names, asked[key], (v) => { asked[key] = v; draw(front); node.querySelector(`[data-ask="${key}"] [aria-pressed=true]`)?.focus({ preventScroll: true }); }); c.dataset.ask = key; c.setAttribute('role', 'group'); c.setAttribute('aria-label', label); return el('div', { className: 'ask' }, el('span', { textContent: label }), c); };
    const list = el('div', { className: 'picks' });
    for (const s of suggest({ shape: shape.name, masculine: state.shape.gender > 0.5, own: state.ownHair ?? [], ...asked })) {
      const b = el('button', { type: 'button', className: 'thumb', onclick: () => { onWear(s.id); mark(); } }, small(el('img', { alt: '', loading: 'lazy', width: 96, height: 96 }), s.thumb), s.name, el('small', { textContent: s.reason }));
      b.dataset.id = s.id;
      list.append(b);
    }
    const mark = () => list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === state.hair));
    mark();
    box.replaceChildren(
      el('p', { textContent: `${state.face ? text : `${text} This is the starting face. Add face photos to use your own.`}` }),
      el('p', { className: 'numbers', textContent: `Length ${n(cm.length)} cm, forehead ${n(cm.forehead)}, cheekbones ${n(cm.cheekbones)}, jaw ${n(cm.jaw)}, chin ${shape.round ? 'rounded' : 'narrow'}.` }),
      row('Occasion', OCCASION_NAMES, 'occasion'), row('Upkeep', UPKEEP_NAMES, 'upkeep'), list);
  };
  box.append(el('p', { textContent: 'Looking at the shape of the face' }));
  landmarks().then(draw).catch((e) => { console.error(e); node.remove(); });
  return node;
}
