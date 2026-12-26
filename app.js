import { small } from './small.js';
import * as THREE from 'three';
import { loadHumanAssets, Human, DEFAULT_SHAPE } from './human.js';
import * as look from './look.js';
import { SkinPainter, evenSkin, beardOf } from './skinpaint.js';
import { Jewelry } from './jewelry.js';
import { POSES, STAR_POSES, applyPose, extent } from './poses.js';
import { Motion, pullUpBar } from './motion.js';
import { Tattoos, TATTOOS, INKS, PLACES } from './tattoo.js';
import { ClothSim } from './cloth.js';
import { Soft } from './soft.js';
import { brightTeeth, EXPRESSIONS, GAZES, readExpression, tongueMaterial } from './expression.js';
import { CATALOG, categories, catalogMaterial, put, bakedMaterial } from './catalog.js';
import { SHOES, SHOE_GROUPS, addShoes, wearShoes, shoeMaterials, savedShoe } from './shoes.js';
import { HAIRSTYLES, LOOKS, installHair, wearHair, shadeSkin, restyle, controlsOf, partOf } from './hairstyles.js';
import { heightToSlider } from './bodyscan.js';
import { suggestions } from './advice.js';
import { Compare, SIDES } from './compare.js';
import { sizesGroup, photoSizes } from './measure.js';
import { wearLashes, cornerTone } from './lashes.js';
import { FEATURES, PARTS, OUTLINES, underHair } from './features.js';
import { OUTFITS, History, snapshot, pick, find } from './looks.js';
import { saveTwin, loadTwin, hasTwin, earlierTwins, deleteTwin, everything, putBack, loadLooks, saveLooks } from './store.js';
import { watch } from './net.js';
import { track } from './trouble.js';
import { on as flag, flagsRead } from './flags.js';

track();

const $ = (id) => document.getElementById(id);
const frame = () => new Promise((ok) => setTimeout(ok, 30));
// One short message at a time. kind: 'good' it worked, 'warn' something to know, 'bad' it failed. undo: what the Undo button in the message does.
const say = (text, kind = 'info', undo = null) => {
  const t = $('toast'), b = $('toastUndo'), hide = () => { t.hidden = true; };
  clearTimeout(say.t);
  t.dataset.kind = kind;
  t.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
  t.hidden = false;
  $('toastText').textContent = text;
  b.hidden = !undo;
  b.onclick = () => { hide(); undo(); };
  $('toastClose').onclick = hide;
  say.t = setTimeout(hide, undo ? 10000 : kind === 'bad' || kind === 'warn' ? 8000 : 5000);
};

const HAIR_COLORS = { Black: '#15100e', 'Dark brown': '#2b1c12', Brown: '#4f3220', Auburn: '#6b2f1c', 'Dark blond': '#8a683f', Blond: '#c39a5f', Gray: '#8d8a86', White: '#dcd8d2' };
const EYE_COLORS = { 'Dark brown': '#2e1a10', Brown: '#5a3a22', Hazel: '#7b5a2e', Green: '#5b7048', Blue: '#4f7597', Gray: '#7b868c' };
const CLOTH_COLORS = { Black: '#1b1c1f', White: '#e9e7e2', Gray: '#7d8286', Navy: '#1f2d4a', Blue: '#33619b', Green: '#3f6146', Red: '#9b2a2a', Maroon: '#5b1f2b', Pink: '#cf8b99', Yellow: '#d5a43a', Beige: '#c0a988' };
const SKIN_TONES = { Fair: '#e8c8b3', Light: '#dbb398', 'Light brown': '#c79c82', Tan: '#a97d62', Brown: '#875f49', 'Dark brown': '#634537', Deep: '#443029' };
const BODY = [
  ['Overall', [['gender', 'Feminine to masculine', 0, 1], ['cm', 'Height', 135, 215, 1], ['age', 'Age', 18, 90, 1], ['weight', 'Weight'], ['muscle', 'Muscle']]],
  ['Upper body', [['neck', 'Neck'], ['shoulders', 'Shoulders'], ['chest', 'Chest'], ['bust', 'Bust'], ['arms', 'Arms']]],
  ['Middle', [['waist', 'Waist'], ['belly', 'Belly'], ['hips', 'Hips'], ['seat', 'Seat']]],
  ['Legs', [['legs', 'Leg length'], ['thighs', 'Thighs'], ['calves', 'Calves']]],
];
const GARMENTS = ['outfit', 'dress', 'top', 'bottom', 'scarf'];
const SLOTS = [...GARMENTS, 'shoes', 'hat'];
const WINDS = { off: 'No wind', light: 'Light breeze', strong: 'Strong wind' };

// The ready-made MakeHuman pieces join the catalog, apart from the ones that leave the middle bare.
const BARE = ['F_Dress_04', 'female_sportsuit01', 'Sleeveless', 'VNeckTop'];
const HOME = { outfit: 'Whole outfits', top: 'T-shirts and tops', dress: 'Dresses', shoes: 'Shoes', hat: 'Hats' };
const READY_MADE = Object.entries(HOME).concat([['bottom', null]]).flatMap(([slot, home]) => Object.entries(look.WARDROBE[slot])
  .filter(([id]) => !BARE.includes(id))
  .map(([id, w]) => ({ id, name: w.name, style: w.style, parts: w.parts, wear: { [slot]: { item: id, own: true } }, thumb: `thumbs/${id}.webp`,
    category: home ?? (id === 'JeansSkirt' ? 'Skirts' : 'Trousers and jeans') })));
const DESIGNS = new Map([...CATALOG, ...SHOES, ...READY_MADE].map((d) => [d.id, d]));
const CLOTHES = [...categories, ...['Whole outfits', 'Shoes', 'Hats'].filter((c) => !categories.includes(c))];
const LIGHTS = { portrait: 'Portrait', studio: 'Studio', daylight: 'Daylight', evening: 'Evening' };

let assets, human, studio, jewelry, painter, motion, cloth, soft, tattoos, bar;
let scan = null; // the face reading, kept in memory only
let picture = null; // the skin picture of a saved twin, and the tone it was painted in
let state = null;
let dirty = false;
const history = new History();

// ---------------------------------------------------------------- the person

const SLIM = { weight: -0.12, shoulders: -0.3, neck: -0.35 };

function starting({ gender, age, cm }) {
  const male = gender > 0.5;
  return {
    version: 4, cm, shape: { ...DEFAULT_SHAPE, gender, age, ...SLIM }, face: null, someone: null, features: {}, skinColor: SKIN_TONES['Light brown'],
    hair: male ? 'hair_brush_up' : 'hair_lob', beard: null, hairColor: HAIR_COLORS['Dark brown'], hairShape: {}, hairLine: 0, hairDye: null, beardShape: {}, beardColor: null, eyeColor: EYE_COLORS.Brown, glasses: false, smile: 0, expression: 'neutral', strength: 1, gaze: 'ahead',
    wear: male ? { top: 'tee_washed', bottom: 'jeans_indigo', shoes: 'sh_court_white' } : { top: 'blouse_floral', bottom: 'jeans_indigo', shoes: 'sh_court_white' }, tint: {},
    jewelry: [], tattoos: [], metal: 'gold', gem: 'diamond', pose: 'relaxed', light: 'portrait', motion: 'idle', wind: 'light',
  };
}

// Puts what suits this body first.
function suited(list) {
  const mine = state.shape.gender > 0.5 ? 'masculine' : 'feminine';
  const rank = ({ style }) => (style === mine ? 0 : style === 'any' ? 1 : 2);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

// While a slider moves, only the body and what is worn follow. finish() then does the slower parts.
function reshape() {
  Object.assign(human.shape, state.shape);
  human.face = state.face;
  human.someone = state.someone;
  human.features = state.features;
  state.shape.height = human.shape.height = heightToSlider(human, state.cm); // after the face: the head counts too
  cloth.enabled = false;
  if (motion.moving) applyPose(human, state.pose);
  human.update();
  human.group.position.y = -human.ground;
  studio.measure();
}

// The same for one feature of the face: only what sits on the head follows.
function reface() {
  human.features = state.features;
  cloth.enabled = false;
  human.update({ head: true });
}

const DEEP = ['squat', 'landing', 'run', 'bhangra', 'warrior', 'tree', 'bhangra_up'];

// Hair is grown for this head and these shoulders, then clothes, pose and jewelry are fitted again.
function finish() {
  hair();
  tidy();
  ink();
}

// Makes everything worn sit well together after a change.
function tidy() {
  look.settle(human);
  human.update();
  human.group.position.y = -human.ground;
  human.hideCovered();
  if (state.motion !== 'still' && motion.id === state.motion) human.pose();
  else { applyPose(human, state.pose); if (state.motion !== 'still') motion.play(state.motion); }
  cloth.enabled = true;
  cloth.wind(state.wind);
  cloth.rebuild();
  // A skirt cannot follow a deep knee bend, so those moves are for trousers.
  if ((DEEP.includes(state.motion) || (state.motion === 'still' && DEEP.includes(state.pose))) && cloth.garments.some((g) => g.skirt || g.item.id === 'c_shorts')) {
    say('This one needs long trousers. Choose them under Clothes and try again.', 'warn');
    state.motion = 'idle'; state.pose = 'relaxed'; motion.stop(); if (tab === 'Poses') openTab(tab);
    tidy();
    return;
  }
  cloth.settle(0.5);
  soft.reset();
  jewelry.rebuild();
  room();
  studio.measure();
}

// The camera makes room for the pose or movement of the moment.
function room() {
  const move = state.motion !== 'still' && motion.playing;
  studio.room = move ? { ...move.box, angle: move.angle } : extent(human);
  if (bar) studio.scene.remove(bar);
  bar = state.motion === 'pullup' ? pullUpBar(human) : null;
  if (bar) studio.scene.add(bar);
}

const ink = () => tattoos.apply().catch(console.error);

const drop = (material) => [material].flat().forEach((m) => m?.dispose());

function dressSlot(slot, id) {
  const old = human.worn.get(slot)?.mesh.material;
  const design = id && DESIGNS.get(id), piece = design?.wear[slot];
  if (!piece) human.wear(slot, null);
  else if (GARMENTS.includes(slot)) put(human, slot, design, { colors: state.tint[slot] });
  else if (piece.made) wearShoes(human, piece.item, state.tint[slot]);
  else human.wear(slot, piece.item, look.clothMaterial(human.item(piece.item), state.tint[slot]?.[0] ?? null));
  drop(old);
}

// Nobody is ever shown without clothes: a missing half gets a plain piece.
function covered() {
  const w = state.wear, male = state.shape.gender > 0.5;
  for (const s of SLOTS) if (w[s] && !DESIGNS.get(w[s])?.wear[s]) delete w[s];
  if (w.dress || w.outfit) return;
  w.top ??= 'tee_white';
  w.bottom ??= male ? 'chinos_khaki' : 'jeans_indigo';
}

function dress() {
  covered();
  for (const slot of SLOTS) dressSlot(slot, state.wear[slot]);
  glasses();
  hair();
}

function glasses() {
  const old = human.worn.get('glasses')?.mesh.material;
  human.wear('glasses', state.glasses ? 'glasses' : null, state.glasses ? look.clothMaterial(human.item('glasses')) : undefined);
  drop(old);
}

const beardColor = () => state.beardColor ?? state.hairColor;
let showShape = null; // draws the sliders for the hair again

function hair(slots = ['hair', 'beard']) {
  human.hairLine = state.hairLine || 0;
  let other = false;
  for (const slot of slots) {
    const old = human.worn.get(slot)?.mesh.material, shape = `${slot}Shape`;
    if (state[`${shape}Of`] !== state[slot]) { state[shape] = {}; state[`${shape}Of`] = state[slot]; other = true; } // another style starts as it was designed
    wearHair(human, state[slot], slot === 'beard' ? beardColor() : state.hairColor, { slot, shape: state[shape], dye: slot === 'hair' ? state.hairDye : null });
    drop(old);
  }
  shadeSkin(human, state.hairColor, beardColor());
  if (other) showShape?.();
}

// While a slider moves only the hair itself grows again. tidy() then does the rest.
function regrow(slot) {
  cloth.enabled = false;
  hair([slot]);
  if (human.worn.has('hat')) { look.settle(human); human.update(); }
}

// Sliders and choices for what a style lets you change. again draws them anew.
function shapeControls(slot, again) {
  const shape = (state[`${slot}Shape`] ??= {}), id = state[slot], can = controlsOf(id), out = [];
  const done = () => soon(() => { regrow(slot); tidy(); });
  for (const [key, [label, min, max]] of Object.entries(can)) {
    if (key === 'part') { out.push(chips(['Left', 'Middle', 'Right'], partOf(id, shape).replace(/^./, (c) => c.toUpperCase()), (v) => { change(); shape.part = v.toLowerCase(); again(); done(); })); out.push(el('p', { textContent: label })); [out[out.length - 2], out[out.length - 1]] = [out[out.length - 1], out[out.length - 2]]; continue; }
    if (key === 'mirror') { const b = el('button', { type: 'button', textContent: 'Mirror left and right', onclick: () => { change(); shape.mirror = !shape.mirror; again(); done(); } }); b.setAttribute('aria-pressed', !!shape.mirror); out.push(b); continue; }
    const quick = key === 'shine' || label === 'Strand thickness';
    out.push(slider(label, shape[key] ?? 0, min, max, 0.05, (v) => { shape[key] = v; soon(() => (quick ? restyle(human, slot, { shape }) : regrow(slot))); }, quick ? null : done));
  }
  if (slot === 'hair' && id && can.density) out.push(slider('Hairline height', state.hairLine ?? 0, -0.2, 0.25, 0.01, (v) => { state.hairLine = v; soon(() => regrow(slot)); }, done)); // stays the same for every hairstyle
  if (out.length) out.push(el('button', { type: 'button', textContent: slot === 'hair' ? 'Reset hair' : 'Reset beard', onclick: () => { change(); state[`${slot}Shape`] = {}; again(); done(); } }));
  return out;
}

function features() {
  const male = state.shape.gender > 0.5;
  const put = (slot, id, make, morphs) => { const i = human.item(id); human.wear(slot, id, make(i), morphs); };
  put('eyes', 'HighPolyEyes', (i) => look.eyeMaterial(i, state.eyeColor));
  put('teeth', 'Teeth_Base', (i) => brightTeeth(look.teethMaterial(i)));
  put('tongue', 'tongue', tongueMaterial);
  human.wear('brows', null); // a sharp photo brings its own
  wearLashes(human, male, state.skinColor);
  if (!state.face || state.brows) put('brows', male ? 'eyebrow009' : 'eyebrow001', (i) => look.browMaterial(i, state.face ? state.brows : state.hairColor), true);
}

function eyes() {
  const { mesh } = human.worn.get('eyes'), old = mesh.material;
  mesh.material = look.eyeMaterial(human.item('HighPolyEyes'), state.eyeColor);
  old.dispose();
}

// Paints the whole skin. Only the newest request counts when several overlap.
let painting = 0;
async function paintSkin() {
  const mine = ++painting;
  let canvas;
  cornerTone(human, state.skinColor);
  if (picture) canvas = retone(picture, state.skinColor);
  else {
    painter ??= new SkinPainter(assets, studio.renderer);
    const { gender, age } = state.shape;
    canvas = await painter.paint({ gender, age, skinColor: state.skinColor });
    if (mine !== painting) return;
    // The painter reuses one WebGL canvas, and some browsers show an old copy of it. An ordinary canvas is always the newest.
    const copy = el('canvas', { width: canvas.width, height: canvas.height });
    copy.getContext('2d', { willReadFrequently: true }).drawImage(canvas, 0, 0);
    canvas = scan ? evenSkin(copy, painter.photoMask(), undefined, scan.views?.[0]?.smile) : copy;
    if (canvas.ownBrows && state.brows) { state.brows = null; human.wear('brows', null); } // they are in the picture now, hair by hair
  }
  const old = human.skin.material.map;
  human.skin.material.setMap(canvas);
  human.skin.material.setMale(state.shape.gender);
  human.skin.material.setPhoto(picture ? picture.mask : painter.photoMask());
  const beard = state.face && state.shape.gender > 0.5 ? beardOf(canvas) : null;
  human.skin.material.setBeard(beard?.tone ?? '#000', state.photo?.smiled ? 0 : beard?.amount ?? 0);
  if (old?.isCanvasTexture) old.dispose();
}

// Shifts a finished skin picture to another tone.
function retone({ canvas, tone }, want) {
  if (tone === want) return canvas;
  const from = new THREE.Color(tone), to = new THREE.Color(want), c = new THREE.Color();
  const table = ['r', 'g', 'b'].map((k) => Uint8ClampedArray.from({ length: 256 }, (_, i) => {
    c.setRGB(i / 255, i / 255, i / 255, THREE.SRGBColorSpace);
    c.setScalar(Math.min(1, c.r * to[k] / Math.max(from[k], 0.003)));
    return Math.round(c.convertLinearToSRGB().r * 255);
  }));
  const out = el('canvas', { width: canvas.width, height: canvas.height });
  const g = out.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0);
  const d = g.getImageData(0, 0, out.width, out.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++) p[i + k] = table[k][p[i + k]];
  g.putImageData(d, 0, 0);
  return out;
}

async function showPerson(next, rest = async () => {}) {
  state = next;
  state.tattoos ??= [];
  look.FINE.value = state.fine ??= 0.4;
  state.shape = { ...DEFAULT_SHAPE, ...state.shape };
  state.features ??= {};
  state.someone ??= null;
  readExpression(state);
  marked = null;
  history.clear(); showSteps();
  if (!human) {
    human = new Human(assets);
    jewelry = new Jewelry(human);
    motion = new Motion(human);
    tattoos = new Tattoos(human, studio.renderer);
  }
  for (const id of jewelry.worn) jewelry.remove(id);
  human.skin.material.dispose();
  human.skin.material = look.skinMaterial('tex/skin_female_young_caucasian.webp');
  Object.assign(human.shape, state.shape);
  human.face = state.face;
  human.someone = state.someone;
  human.features = state.features;
  human.headLift = state.headLift;
  human.update();
  features();
  await rest();
  dress();
  await rest();
  if (!picture) { painter ??= new SkinPainter(assets, studio.renderer); painter.setLayer(scan?.layer ?? null); }
  await paintSkin();
  await rest();
  cloth ??= new ClothSim(human);
  soft ??= new Soft(human);
  reshape();
  tidy();
  jewelry.metal(state.metal);
  jewelry.gem(state.gem);
  for (const id of state.jewelry) jewelry.wear(id);
  tattoos.list = state.tattoos;
  await tattoos.apply();
  await look.ready();
  human.life.gaze = state.gaze; human.life.show(state.expression, state.strength, true);
  studio.light(state.light);
  studio.setPerson(human);
}

// ---------------------------------------------------------------- screens

const screens = ['start', 'capture', 'building', 'studio'];
function go(name) {
  for (const s of screens) $(s).hidden = s !== name;
  document.body.dataset.screen = name;
}

async function start() {
  capture?.stop();
  go('start');
  setTimeout(() => ready().then(warmUp).catch(console.error), 300); // the 3D body loads while the form is filled in
  $('open').hidden = !(await hasTwin().catch(() => false));
}

// While the form is filled in, a dressed person is made out of sight, so the graphics card has everything ready
// and the real one appears at once. Nothing of it is ever shown.
let warming = null;
const idle = () => new Promise((f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 400 }) : setTimeout(f, 50)));
function warmUp() {
  return (warming ??= (async () => {
    if (human) return;
    await idle();
    await showPerson(starting({ gender: 1, age: 30, cm: 170 }), idle);
    state = null;
    await studio.warm();
  })().catch(console.error));
}

const about = () => ({ gender: +document.querySelector('[name=type]:checked').value, age: $('age').valueAsNumber, cm: $('cm').valueAsNumber });

// Says what is wrong with a number while it is typed. The hint under the field turns into the message, so nothing moves.
const LIMITS = { age: ['Age', '18 to 90', 'years. The app is for adults'], cm: ['Height', '135 to 215', 'cm'] };
function checkField(id) {
  const input = $(id), [name, range, unit] = LIMITS[id], bad = !input.checkValidity(), hint = $(`${id}Hint`);
  input.setAttribute('aria-invalid', bad);
  hint.textContent = bad ? `${name} must be ${range} ${unit}.` : `${range} ${unit.split('.')[0]}`;
  hint.classList.toggle('bad', bad);
  return !bad;
}
function checkForm() {
  const fine = Object.keys(LIMITS).map(checkField).every(Boolean), agreed = $('consent').checked;
  $('make').disabled = !fine || !agreed;
  $('plain').disabled = !fine;
  $('why').textContent = !fine ? 'Correct the number marked above to go on.' : agreed ? '' : 'Tick the box to use photos.';
}
for (const id of [...Object.keys(LIMITS), 'consent']) $(id).addEventListener('input', checkForm);
checkForm();
$('about').onsubmit = (e) => { e.preventDefault(); changing = false; takePhotos(0, true); };
$('plain').onclick = () => { if ($('about').reportValidity()) build({}); };
$('open').onclick = openSaved;

// ---- the photo readers load when they are first needed
let faceScanner, bodyScanner;
const getFace = () => (faceScanner ??= import('./face.js').then((m) => m.createFaceScanner()).catch((e) => { faceScanner = null; throw e; }));
const getBody = () => (bodyScanner ??= import('./bodyscan.js').then((m) => m.createBodyScanner()).catch((e) => { bodyScanner = null; throw e; }));

// The pose reader stops working on pictures whose width is not a multiple of four, so a sliver is cut off.
function bodyPicture(source) {
  const w = source.videoWidth || source.width, h = source.videoHeight || source.height;
  const k = Math.min(1, 1280 / Math.max(w, h));
  const c = el('canvas', { width: Math.floor(w * k / 4) * 4, height: Math.floor(h * k / 4) * 4 });
  c.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, c.width / k, c.height / k, 0, 0, c.width, c.height);
  return c;
}

// A reader that crashed cannot be used again, so the next call loads a new one.
async function read(kind, work) {
  try { return await work(await (kind === 'body' ? getBody() : getFace())); } catch (e) {
    if (e instanceof WebAssembly.RuntimeError || /abort/i.test(e.message)) { if (kind === 'body') bodyScanner = null; else faceScanner = null; }
    throw e;
  }
}

// The photo screen loads when it is first opened.
let capture = null;
async function takePhotos(step = 0, fresh = false) {
  try {
    const { Capture, STEPS } = await import('./capture.js');
    capture ??= new Capture($('capture'), photoWork);
    if (fresh) capture.clear();
    go('capture');
    capture.start(typeof step === 'string' ? STEPS.findIndex((s) => s.id === step) : step);
  } catch (e) { changing = false; console.error(e); say('The photo screen could not be loaded. Reload the page and try again.', 'bad'); }
}
const photoWork = {
  async check(step, source, live) {
    if (live && !(step === 'body' ? bodyScanner : faceScanner)) { (step === 'body' ? getBody : getFace)().catch(console.error); return { ok: false, text: 'Getting the photo helper ready' }; }
    const r = await (step === 'body' ? read('body', (s) => s.check(bodyPicture(source))) : read('face', (s) => s.check(source, step === 'video' ? 'front' : step)));
    return { ok: r.ok, text: r.ok && !live ? r.warnings?.[0] ?? 'This photo works well.' : r.message };
  },
  sample: (source, careful) => read('face', (s) => s.sample(source, careful)),
  onDone: (photos) => build(photos),
  onCancel: () => (changing ? (changing = false, capture.stop(), enterStudio('face')) : start()),
};

let photosNow = {};
$('retake').onclick = () => takePhotos(photosNow.failed === 'body' ? 'body' : 0);
$('skipPhotos').onclick = () => { const { body, ...face } = capture.photos; build(photosNow.failed === 'body' ? face : {}); };

async function build(photos) {
  go('building');
  $('buildError').hidden = true;
  $('buildBar').hidden = $('buildStep').hidden = false;
  lastBuild = () => build(photos);
  const step = async (text, done) => { $('buildStep').textContent = text; $('buildBar').value = done; await frame(); };
  const notes = [];
  let part = 'app';
  try {
    await loaded('Loading the 3D body', 0.05, 0.15);
    const next = changing ? structuredClone(state) : starting(about());
    if (!changing || photos.front) scan = picture = null;
    if (photos.front) {
      const probe = new Human(assets);
      Object.assign(probe.shape, next.shape);
      probe.shape.height = heightToSlider(probe, next.cm);
      if (photos.body) {
        part = 'body';
        await step('Measuring your body', 0.15);
        const r = await read('body', (s) => s.scan(bodyPicture(photos.body), probe, { heightCm: next.cm }));
        if (!r.ok) throw new Error(r.message);
        Object.assign(probe.shape, r.shape);
        Object.assign(next.shape, r.shape);
        next.sizes = photoSizes(probe, probe.shape, r.trust);
        notes.push(...r.warnings);
      }
      part = 'face';
      await step('Loading the face reader', 0.35);
      probe.update();
      const { body, ...pictures } = photos;
      const progress = (k, text) => { $('buildStep').textContent = text; $('buildBar').value = 0.4 + 0.4 * k; };
      scan = await read('face', (s) => s.scan(pictures, probe, progress));
      next.face = scan.face;
      next.features = {}; // what was changed by hand belonged to the old face
      next.headLift = scan.headLift;
      next.hairLine = scan.hairLine && !scan.hair.fringe ? Math.min(0.2, Math.max(-0.14, 0.8 * (scan.hairLine.y - 8.15))) : 0; // the photo finds the first full hair, a little above the first fine ones
      if (!changing) next.hair = scan.hair.id;
      if (scan.hair.list) next.ownHair = scan.hair.list;
      next.skinColor = scan.skinColor ?? next.skinColor;
      next.hairColor = scan.hairColor ?? next.hairColor;
      next.eyeColor = scan.irisColor ?? next.eyeColor;
      next.brows = scan.layer.soft > 0.8 ? scan.browColor : null; // a small or soft photo blurs the brows, so real hairs are laid over them
      if (changing && !scan.hairColor) next.hairColor = state.hairColor;
      next.photo = { skin: scan.skinColor, hair: scan.hairColor, eyes: scan.irisColor, smiled: scan.views[0].blend.mouthSmileLeft > 0.6 };
      notes.push(...scan.warnings);
    }
    part = 'app';
    await step('Putting on skin, hair and clothes', 0.85);
    if (photos.front || !changing) await showPerson(next);
    changing = false;
    capture?.clear();
    dirty = !!photos.front;
    enterStudio(photos.front ? 'face' : 'body');
    if (notes.length) say(notes[0], 'warn');
  } catch (e) {
    console.error(e);
    photosNow = { failed: part };
    buildFailed(part === 'app' ? e.friendly ?? 'The 3D person could not be made. Close other heavy programs, then try again.'
      : `${e.message} ${part === 'body' ? 'Take the body photo again, or continue without it.' : 'Take the face photos again, or continue without them.'}`, part === 'app');
  }
}

let lastBuild = null; // does the last build once more
function buildFailed(text, app) {
  $('buildBar').hidden = $('buildStep').hidden = true;
  $('buildError').hidden = false;
  $('buildErrorText').textContent = text;
  $('retake').hidden = $('skipPhotos').hidden = app;
  $('again').hidden = $('leave').hidden = !app;
}
$('again').onclick = () => lastBuild();
$('leave').onclick = () => { capture?.clear(); start(); };

// Waits for the app's files and shows how much has arrived. The bar moves from a to b.
async function loaded(text, a, b) {
  const ALL = 62e6;
  $('buildStep').textContent = text;
  const stop = assets ? null : watch((n) => { $('buildStep').textContent = `${text}, ${Math.round(n / 1e6)} MB`; $('buildBar').value = a + (b - a) * Math.min(1, n / ALL); });
  try {
    await frame();
    await (warming ??= Promise.resolve()); // no warming up once the real one is being made
    await ready();
  } finally { stop?.(); }
}

let loading;
function ready() {
  return (loading ??= (async () => {
    assets = await loadHumanAssets();
    installHair(assets);
    addShoes(assets);
    try { studio = new look.Studio($('stage')); } catch (e) {
      e.friendly = 'This browser cannot draw in 3D now. Turn on hardware acceleration in its settings, or close other tabs and programs, then try again.';
      throw e;
    }
    studio.insets({ bottom: 68 }); // room for the view buttons
    studio.onFrame = (dt) => {
      if (!human || !state || $('studio').hidden) return;
      studio.busy = state.motion !== 'still' && state.motion !== 'idle';
      motion.step(dt);
      human.life.step(dt, studio.camera);
      cloth.step(dt);
      soft.step(dt, cloth.air);
    };
  })().catch((e) => { loading = null; throw e; }));
}

function enterStudio(view) {
  go('studio');
  $('remove').hidden = true;
  hasTwin().then((yes) => { $('remove').hidden = !yes; }).catch(() => {});
  drawPages();
  requestAnimationFrame(() => { studio.resize(); compare?.close(); setView(view, null); compare.first(state); });
}

// ---------------------------------------------------------------- the panel

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const group = (title, ...kids) => el('fieldset', {}, el('legend', { textContent: title }), ...kids);
// Called just before something changes. from: the slider or color field being moved, so that one drag is one step back.
const change = (from) => { compare?.snap(); dirty = true; if (state) { history.note(state, from); showSteps(); } };

// Puts back what was there when a change went wrong halfway.
function recover(e) {
  console.error(e);
  try { step(true); } catch (e2) { console.error(e2); }
  say('That could not be put on, so your last look is back.', 'bad');
}
// Runs once the browser has drawn, so a tapped button shows at once that it was heard, also when the change itself takes a second.
const drawn = (fn) => { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(() => setTimeout(go)); setTimeout(go, 80); };

// Heavy changes run at most once per drawn frame.
let queued = null;
function soon(fn) {
  if (!queued) requestAnimationFrame(() => { const f = queued; queued = null; f(); });
  queued = fn;
}

function slider(label, value, min, max, step, onInput, onEnd, show) {
  const text = el('span', { textContent: show ? show(value) : label });
  const input = el('input', { type: 'range', min, max, step });
  input.value = value;
  input.setAttribute('aria-label', label);
  if (show) input.setAttribute('aria-valuetext', show(value));
  input.oninput = () => { if (show) { text.textContent = show(+input.value); input.setAttribute('aria-valuetext', show(+input.value)); } change(input); onInput(+input.value); };
  if (onEnd) input.onchange = () => onEnd(+input.value);
  return el('label', { className: 'slide' }, text, input);
}

function picks(options, chosen, onPick) {
  const box = el('div', { className: 'picks' });
  const on = Array.isArray(chosen) ? (id) => chosen.includes(id) : (id) => chosen === id;
  for (const [id, name, thumb] of options) {
    const b = el('button', { type: 'button', textContent: name });
    if (thumb?.sheet) { // a place in one large picture
      const cut = el('span', { className: 'cut' }), { sheet, n, cols, rows } = thumb;
      Object.assign(cut.style, { backgroundImage: `url(${sheet})`, backgroundSize: `${cols * 100}% ${rows * 100}%`, backgroundPosition: `${n % cols / (cols - 1) * 100}% ${Math.floor(n / cols) / (rows - 1) * 100}%` });
      b.className = 'thumb'; b.prepend(cut);
    } else if (thumb) { b.className = 'thumb'; b.prepend(small(el('img', { alt: '', loading: 'lazy', width: 96, height: 96 }), thumb === 1 ? `thumbs/${id}.webp` : thumb)); }
    b.dataset.id = id ?? '';
    b.setAttribute('aria-pressed', on(id));
    b.onclick = () => {
      if (b.ariaBusy) return;
      b.ariaBusy = 'true';
      drawn(() => { try { change(); onPick(id, b); } catch (e) { recover(e); } finally { b.ariaBusy = null; } });
    };
    box.append(b);
  }
  return box;
}
const press = (box, id) => box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === (id ?? '')));

function swatches(label, colors, value, onPick, original) {
  const box = el('div', { className: 'swatches' });
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  const own = el('input', { type: 'color', value: value ?? '#888888', title: 'Any color' });
  const mark = (v) => box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.v || null) === v));
  const set = (v, from) => { change(from); mark(v); onPick(v); };
  if (original) box.append(el('button', { type: 'button', className: 'original', textContent: 'Original', onclick: () => set(null) }));
  for (const [name, hex] of Object.entries(colors)) {
    const b = el('button', { type: 'button', title: name, onclick: () => { own.value = hex; set(hex); } });
    b.setAttribute('aria-label', name);
    b.dataset.v = hex;
    b.style.setProperty('--c', hex);
    box.append(b);
  }
  own.setAttribute('aria-label', `${label}, any color`);
  own.oninput = () => soon(() => set(own.value, own));
  box.append(el('label', { className: 'own' }, own));
  mark(value ?? null);
  return box;
}

const withPhoto = (colors, key) => (state.photo?.[key] ? { 'From your photo': state.photo[key], ...colors } : colors);

const SETS = 'Hair and beard';
const JEWEL_KINDS = { Earrings: ['ears'], Necklaces: ['neck'], 'Bracelets and bangles': ['wrists'], Watches: ['watch'], Rings: ['ring'], 'Nose and forehead': ['nose', 'forehead'], Anklets: ['ankles'] };
let jewels = 'Earrings'; // the part of the jewelry list on view
const jewelThumb = (n) => ({ sheet: 'thumbs/jewelry.webp', n, cols: 12, rows: Math.ceil(Object.keys(Jewelry.ITEMS).length / 12) });
const MOST_LOOKS = 30;
let part = 'Eyes', half = ''; // the part of the face on view, and the half that its sliders move
const SIDE_NAMES = { 'Both sides': '', 'Left side': '.l', 'Right side': '.r' };

// Invented faces for a person without photos: women first or men first, as suits the body.
function someoneElse() {
  const { women, men } = assets.real.people, ids = Array.from({ length: women + men }, (_, i) => i), male = state.shape.gender > 0.5;
  const card = (i) => [i, i < women ? `Woman ${i + 1}` : `Man ${i - women + 1}`, { sheet: 'thumbs/faces.webp', n: i, cols: 8, rows: (women + men) / 8 }];
  return group('Faces', el('p', { textContent: 'These people do not exist. Pick one, then change any feature below.' }),
    picks([[null, 'Average'], ...(male ? [...ids.slice(women), ...ids.slice(0, women)] : ids).map(card)], state.someone, (id, b) => { state.someone = id; press(b.parentNode, id === null ? '' : String(id)); if (studio.view !== 'face') setView('face'); soon(() => { reshape(); finish(); }); }));
}

// Sliders for every feature of the face. They start from the face in the photos.
function facePart() {
  const box = el('div', { className: 'page' }), F = () => state.features;
  const near = () => { if (studio.view !== 'face') setView('face'); };
  const done = (keys) => soon(() => { reface(); if (keys.some(underHair)) finish(); else tidy(); });
  const put = (key, v) => { near(); state.features = { ...F(), [key]: v }; if (!v) delete state.features[key]; soon(reface); };
  const reset = (keys) => { const mine = keys.filter((k) => F()[k]); if (!mine.length) return; change(); state.features = Object.fromEntries(Object.entries(F()).filter(([k]) => !mine.includes(k))); done(mine); draw(); };
  const draw = () => {
    const rows = Object.entries(FEATURES).filter(([, f]) => f.part === part), sided = rows.some(([, f]) => f.paired), outline = part === PARTS[0] ? F().outline : null;
    const name = (label) => (v) => (v ? `${label} ${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}` : label);
    const keys = rows.flatMap(([k]) => [k, `${k}.l`, `${k}.r`]).concat(part === PARTS[0] ? 'outline' : []);
    const shape = (kind, amount) => { near(); put('outline', kind && { kind, amount }); };
    box.replaceChildren(group('Change the face', el('p', { textContent: 'In the middle of a slider the feature is as it was. Move it to either side to change it.' }),
      chips(PARTS, part, (p) => { part = p; half = ''; draw(); }),
      ...(part === PARTS[0] ? [el('p', { textContent: 'Outline' }), chips(['Your own', ...Object.values(OUTLINES).map((o) => o[0])], outline ? OUTLINES[outline.kind][0] : 'Your own', (n) => { change(); shape(Object.keys(OUTLINES).find((k) => OUTLINES[k][0] === n), outline?.amount ?? 0.6); done(['outline']); draw(); }),
        ...(outline ? [slider('How much', outline.amount, 0.1, 1, 0.02, (v) => shape(F().outline.kind, v), () => done(['outline']))] : [])] : []),
      ...(sided ? [chips(Object.keys(SIDE_NAMES), Object.keys(SIDE_NAMES).find((n) => SIDE_NAMES[n] === half), (n) => { half = SIDE_NAMES[n]; draw(); })] : []),
      ...rows.map(([k, f]) => slider(f.label, F()[k + half] || 0, -1, 1, 0.02, (v) => put(k + half, v), () => done([k]), name(f.label))),
      el('button', { type: 'button', textContent: 'Reset this part', onclick: () => reset(keys) }),
      el('button', { type: 'button', textContent: 'Reset the whole face', onclick: () => reset(Object.keys(F())) })));
  };
  draw();
  return box;
}
// Earlier versions kept by the browser, and backup files.
function backups() {
  const list = el('div', { className: 'picks' });
  const when = (t) => (t ? new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Saved earlier');
  earlierTwins().then((all) => { if (all.length) list.replaceChildren(el('p', { textContent: 'Saved before the last one:' }), ...all.map((x) => {
    const b = el('button', { type: 'button', textContent: when(x.when) });
    twice(b, 'Tap again to open', () => dirty, () => openTwin('Opening an earlier twin', async () => x.twin, 'This is an earlier version. Press Save to make it the current one.'));
    return b;
  })); }).catch(console.error);
  const open = el('button', { type: 'button', textContent: 'Restore from a file' });
  twice(open, 'Tap again, this is not saved', () => dirty, askBackup);
  return group('Backups', el('p', { textContent: 'A backup file holds this person and your saved looks. Use it on another computer, or if this browser is ever cleared.' }),
    el('div', { className: 'picks' }, el('button', { type: 'button', id: 'keepFile', textContent: 'Back up to a file', onclick: (e) => busy(e.target, 'Making the file', saveBackup) }), open), list);
}
let occasion = 'Everyday'; // the part of the ready-made outfits on view
const PAGES = {
  Looks() {
    const mine = el('div', { className: 'page' }), ready = el('div', { className: 'page' });
    const kept = async () => {
      const looks = await loadLooks().catch(() => []);
      const box = el('div', { className: 'picks' });
      for (const l of looks) {
        const b = el('button', { type: 'button', className: 'thumb', onclick: () => { change(); become(l.look); } }, el('img', { src: l.picture, alt: '', width: 96, height: 96 }), l.name);
        const away = el('button', { type: 'button', className: 'away', textContent: 'Delete', ariaLabel: `Delete ${l.name}` });
        twice(away, 'Tap again', () => true, async () => {
          const was = await loadLooks();
          await saveLooks(was.filter((x) => x.id !== l.id)); kept();
          say(`${l.name} was deleted.`, 'good', async () => { const now = await loadLooks(); await saveLooks([...now, l].sort((a, b) => was.findIndex((x) => x.id === a.id) - was.findIndex((x) => x.id === b.id))); kept(); });
        });
        box.append(el('div', { className: 'kept' }, b, away));
      }
      mine.replaceChildren(group('Your saved looks',
        el('button', { type: 'button', id: 'keepLook', textContent: 'Save this look', onclick: (e) => busy(e.target, 'Saving', async () => {
          const have = await loadLooks();
          if (have.length >= MOST_LOOKS) { say(`That is ${MOST_LOOKS} looks already. Delete one first.`, 'warn'); return; }
          const w = state.wear, main = DESIGNS.get(w.outfit ?? w.dress ?? w.top), hairName = HAIRSTYLES.find((h) => h.id === state.hair)?.name;
          await saveLooks([{ id: Date.now(), name: [main.name, hairName].filter(Boolean).join(', '), picture: littlePicture(), look: snapshot(state, false) }, ...have]);
          await kept();
        }) }),
        looks.length ? box : el('p', { textContent: 'Clothes, hair, jewelry, tattoos and pose are kept together, on this computer only. Put a look on again with one tap.' })));
    };
    const outfits = () => ready.replaceChildren(group('Ready-made outfits', chips([...new Set(OUTFITS.map((o) => o.category))], occasion, (c) => { occasion = c; outfits(); }),
      picks(suited(OUTFITS.filter((o) => o.category === occasion)).map((o) => [o.id, o.name, DESIGNS.get(o.wear[0]).thumb]), null, (id) => { become(wearOutfit(OUTFITS.find((o) => o.id === id))); setView('body'); })));
    mine.append(group('Your saved looks', el('div', { className: 'picks' }, ...Array.from({ length: 3 }, () => el('div', { className: 'thumb ghost' })))));
    kept(); outfits();
    return [group('Surprise me', el('p', { textContent: 'Something new at random. Undo brings the last look back.' }), chips(['Everything', 'Clothes', 'Hair', 'Jewelry'], null, surprise)), mine, ready, ...(flag('backups') ? [backups()] : [])];
  },
  Body() {
    const original = structuredClone(state.shape), cm = state.cm, known = structuredClone(state.sizes), rows = {};
    let sizes;
    const settle = (key) => {
      const again = scan && ['age', 'gender', 'weight', 'cm'].includes(key);
      (again ? refit() : Promise.resolve()).then(finish).then(() => (key === 'age' || key === 'gender') && paintSkin()).catch(console.error);
    };
    // after a size was typed in, the sliders show where the body went
    const follow = (key) => {
      reshape();
      for (const [k, row] of Object.entries(rows)) row.querySelector('input').value = k === 'cm' ? state.cm : state.shape[k];
      rows.cm.firstChild.textContent = `Height ${state.cm} cm`; rows.cm.querySelector('input').setAttribute('aria-valuetext', `Height ${state.cm} cm`);
      soon(() => settle(key));
    };
    // Builds of real people on top of the sliders: how fat, muscle and bone are spread differs from person to person.
    const builds = () => group('Real builds', el('p', { textContent: 'How the weight is spread, as in scans of real people. The sliders below stay as they are.' }),
      picks(Array.from({ length: 13 }, (_, n) => [n, n ? `Build ${n}` : 'Average']), state.shape.build ?? 0, (n, b) => { state.shape.build = n; press(b.parentNode, String(n)); reshape(); sizes.refresh(); settle('build'); }));
    const make = () => [(sizes = sizesGroup({ human, state, el, group, say, onShape: (shape, cm) => { change(); state.shape = shape; state.cm = cm; follow('weight'); } })).node, builds(), ...BODY.map(([title, list]) => group(title, ...list.map(([key, name, min = -1, max = 1, step = 0.02]) => {
      const isCm = key === 'cm';
      return rows[key] = slider(name, isCm ? state.cm : state.shape[key], min, max, step,
        (v) => { if (isCm) state.cm = v; else state.shape[key] = v; soon(() => { reshape(); sizes.refresh(); }); }, () => soon(() => { reshape(); sizes.refresh(); settle(key); }),
        isCm ? (v) => `Height ${v} cm` : key === 'age' ? (v) => `Age ${v}` : null);
    }))), el('button', { type: 'button', textContent: 'Reset body', onclick: (e) => {
      change();
      state.shape = structuredClone(original); state.cm = cm; state.sizes = structuredClone(known); reshape(); settle('age');
      e.target.closest('.page').replaceChildren(...make());
    } })];
    return make();
  },
  Face() {
    return [
      ...(state.face ? [] : [someoneElse()]),
      facePart(),
      group('Skin tone', swatches('Skin tone', withPhoto(SKIN_TONES, 'skin'), state.skinColor, (v) => { state.skinColor = v; soon(() => paintSkin().catch(console.error)); })),
        slider('Skin texture, from smooth to every pore', state.fine, 0, 1, 0.02, (v) => { state.fine = look.FINE.value = v; }),
      group('Eye color', swatches('Eye color', withPhoto(EYE_COLORS, 'eyes'), state.eyeColor, (v) => { state.eyeColor = v; eyes(); })),
      group('Expression', picks(Object.entries(EXPRESSIONS).map(([id, e]) => [id, e.name]), state.expression, (id, b) => { state.expression = id; press(b.parentNode, id); human.life.show(id, state.strength); if (studio.view !== 'face') setView('face'); }),
        slider('Strength', state.strength, 0.1, 1, 0.02, (v) => { state.strength = v; human.life.drag(v); }, (v) => human.life.show(state.expression, v, true))),
      group('Eyes', picks(Object.entries(GAZES), state.gaze, (id, b) => { state.gaze = id; press(b.parentNode, id); human.life.gaze = id; })),
      group('Glasses', picks([[null, 'None'], ['glasses', 'Glasses', 1]], state.glasses ? 'glasses' : null, (id, b) => { state.glasses = !!id; press(b.parentNode, id); glasses(); tidy(); })),
      group('Another face', el('p', { textContent: 'Take new face photos. The body, clothes and jewelry stay as they are.' }),
        el('button', { type: 'button', textContent: 'Change the face', onclick: () => { changing = true; takePhotos(0, true); } })),
    ];
  },
  Hair() {
    const page = el('div', { className: 'page' });
    queueMicrotask(() => page.before(suggestions({ human, state, el, group, chips, onWear: (id) => wearSuggested(id, page) })));
    const kinds = [...new Set(suited(HAIRSTYLES).filter((h) => h.slot === 'hair').map((h) => h.category))];
    let kind = HAIRSTYLES.find((h) => h.id === state.hair)?.category ?? kinds[0];
    const wear = (slot) => (id, b) => { state[slot] = id; press(b.parentNode, id); hair(); tidy(); if (studio.view !== 'face') setView('face'); };
    const list = (slot) => suited(HAIRSTYLES.filter((h) => h.slot === slot && (slot === 'beard' || h.category === kind))).map((h) => [h.id, h.name, h.thumb]);
    const own = (state.ownHair ?? []).slice(0, 6).map((id) => HAIRSTYLES.find((h) => h.id === id)).filter(Boolean).map((h) => [h.id, h.name, h.thumb]);
    if (state.shape.gender > 0.5) kinds.splice(kinds.indexOf('Combinations') + 1, 0, SETS);
    const both = (id, b) => {
      const s = LOOKS.find((l) => l.id === id); state.hair = s.hair; state.beard = s.beard;
      press(b.parentNode, id); press(beards, s.beard); hair(); tidy(); if (studio.view !== 'face') setView('face');
    };
    const styles = () => group('Style', chips(kinds, kind, (k) => { kind = k; page.children[1].replaceWith(styles()); }), kind === SETS ? picks(LOOKS.map((l) => [l.id, l.name, l.thumb]), `${state.hair}+${state.beard}`.replaceAll('hair_', ''), both) : picks([[null, 'No hair'], ...list('hair')], state.hair, wear('hair')));
    // the second colour: streaks, or lighter towards the tips
    const KINDS = { None: null, Highlights: 'highlights', Ombre: 'ombre', Balayage: 'balayage' }, second = el('div', { className: 'page' });
    const dye = () => {
      const d = state.hairDye, set = (more) => { state.hairDye = { color: HAIR_COLORS.Blond, strength: 0.5, ...state.hairDye, ...more }; restyle(human, 'hair', { dye: state.hairDye }); };
      second.replaceChildren(el('p', { textContent: 'Second color' }), chips(Object.keys(KINDS), Object.keys(KINDS).find((k) => KINDS[k] === (d?.kind ?? null)), (k) => { change(); if (KINDS[k]) set({ kind: KINDS[k] }); else { state.hairDye = null; restyle(human, 'hair', { dye: null }); } dye(); }),
        ...(d ? [swatches('Second hair color', HAIR_COLORS, d.color, (color) => set({ color })), slider('Amount', d.strength, 0, 1, 0.02, (strength) => soon(() => set({ strength })))] : []));
    };
    dye();
    const shapes = el('div', { className: 'page' }), beardMore = el('div', { className: 'page' }), beards = picks([[null, 'None'], ...list('beard')], state.beard, wear('beard'));
    const beardTint = (v) => { state.beardColor = v; restyle(human, 'beard', { hex: beardColor() }); shadeSkin(human, state.hairColor, beardColor()); };
    const draw = () => {
      const own = shapeControls('hair', draw), chin = shapeControls('beard', draw);
      shapes.replaceChildren(...(own.length ? [group('Shape', ...own)] : []));
      beardMore.replaceChildren(...(state.beard ? [...chin, el('p', { textContent: 'Beard color. Original is the same as the hair.' }), swatches('Beard color', HAIR_COLORS, state.beardColor ?? null, beardTint, true)] : []));
    };
    showShape = () => { if (page.isConnected) draw(); };
    draw();
    page.append(group('Color', swatches('Hair color', withPhoto(HAIR_COLORS, 'hair'), state.hairColor, (v) => {
      state.hairColor = v;
      for (const s of ['hair', 'brows']) human.worn.get(s)?.mesh.material.setColor(v);
      restyle(human, 'beard', { hex: beardColor() });
      shadeSkin(human, v, beardColor());
    }), second), styles(), shapes, ...(own.length ? [group('Closest to your own hair', picks(own, state.hair, wear('hair')))] : []), group('Beard and moustache', beards, beardMore));
    return [page];
  },
  Clothes() {
    const page = el('div', { className: 'page' });
    const draw = (focus) => {
      const list = suited([...DESIGNS.values()].filter((d) => d.category === shelf && (shelf !== 'Shoes' || shoeKind === 'All shoes' || d.group === shoeKind)));
      const slot = shelf === 'Shoes' ? 'shoes' : shelf === 'Hats' ? 'hat' : null;
      const on = slot ? state.wear[slot] ?? null : [...new Set(GARMENTS.map((s) => state.wear[s]).filter(Boolean))];
      page.replaceChildren(
        chips(CLOTHES, shelf, (c) => { shelf = c; draw(); }),
        ...(shelf === 'Shoes' ? [chips(['All shoes', ...SHOE_GROUPS], shoeKind, (k) => { shoeKind = k; draw(); })] : []),
        group(shelf, picks([...(slot ? [[null, 'None']] : []), ...list.map((d) => [d.id, d.name, d.thumb])], on, (id) => { choose(id, slot); draw(id ?? ''); })),
        ...colorRows(slot ? [slot] : GARMENTS));
      if (focus !== undefined) page.querySelector(`button[data-id="${focus}"]`)?.focus({ preventScroll: true });
    };
    shelf ??= DESIGNS.get(state.wear.outfit ?? state.wear.dress ?? state.wear.top).category;
    draw();
    return [page];
  },
  Jewelry() {
    const page = el('div', { className: 'page' }), all = Object.entries(Jewelry.ITEMS);
    const tap = (id) => {
      adorn(id);
      draw(id);
    };
    const draw = (focus) => {
      const worn = state.jewelry;
      page.replaceChildren(
        ...(worn.length ? [group('Wearing now', el('div', { className: 'chips' }, ...worn.map((id) => el('button', { type: 'button', textContent: `${Jewelry.ITEMS[id].name} ×`, ariaLabel: `Take off ${Jewelry.ITEMS[id].name}`, onclick: () => { change(); tap(id); } }))))] : []),
        chips(Object.keys(JEWEL_KINDS), jewels, (k) => { jewels = k; draw(); }),
        group(jewels, picks(all.map(([id, i], n) => [id, i.name, jewelThumb(n)]).filter(([id]) => JEWEL_KINDS[jewels].includes(Jewelry.ITEMS[id].slot)), worn, tap)));
      if (focus) page.querySelector(`button[data-id="${focus}"]`)?.focus({ preventScroll: true });
    };
    draw();
    const one = (options, key) => picks(Object.entries(options), state[key], (id, b) => { state[key] = id; press(b.parentNode, id); jewelry[key](id); });
    return [page, group('Metal', one(Jewelry.METALS, 'metal')), group('Stones', one(Jewelry.GEMS, 'gem'))];
  },
  Tattoos() {
    const page = el('div', { className: 'page' }), kinds = [...new Set(TATTOOS.map((t) => t.category))], art = (id) => TATTOOS.find((t) => t.id === id);
    const redo = () => soon(ink), limb = (t) => !art(t.id).band || tattoos.net.limb[t.v] >= 0;
    const places = (id) => Object.entries(PLACES).filter(([p]) => !art(id).band || !/_top$/.test(p));
    const put = (t, place) => { t.place = place; t.v = tattoos.spot(place); t.size = art(t.id).band ? 4 : PLACES[place].size; };
    const add = addTattoo = (id) => {
      const have = state.tattoos.find((t) => t.id === id);
      if (have) marked = have; else {
        if (state.tattoos.length >= 20) { say('That is 20 tattoos already. Remove one first.', 'warn'); return; }
        const free = ['forearm_out_L', 'upperarm_R', 'forearm_in_R', 'neck_L', 'upperarm_L', 'forearm_out_R', 'hand_R', 'forearm_in_L', 'neck_R', 'hand_L'].find((p) => !state.tattoos.some((t) => t.place === p)) ?? 'forearm_out_L';
        marked = { id, turn: 0, hex: INKS.Black }; put(marked, free); state.tattoos.push(marked); ink();
      }
      draw(); showTattoo();
    };
    const draw = () => {
      const t = marked, on = state.tattoos.map((x) => x.id);
      const edit = t && group(art(t.id).name,
        el('p', { textContent: 'Tap the skin of your twin to move this tattoo there, or choose a place.' }),
        (() => {
          const list = el('select', { onchange: (e) => { if (!e.target.value) return; change(); put(t, e.target.value); ink(); draw(); showTattoo(); } });
          list.setAttribute('aria-label', 'Place');
          list.append(...(t.place ? [] : [new Option('Where you tapped', '')]), ...places(t.id).map(([id, p]) => new Option(p.name, id)));
          list.value = t.place ?? ''; return list;
        })(),
        slider(`Size ${t.size} cm`, t.size, 2, art(t.id).band ? 10 : 25, 0.5, (v) => { t.size = v; redo(); }, null, (v) => `Size ${v} cm`),
        slider('Turn', t.turn, -180, 180, 5, (v) => { t.turn = v; redo(); }, null, (v) => `Turn ${v}°`),
        swatches('Ink', INKS, t.hex, (v) => { t.hex = v; redo(); }),
        el('button', { type: 'button', textContent: 'Remove this tattoo', onclick: () => { change(); state.tattoos.splice(state.tattoos.indexOf(t), 1); marked = state.tattoos.at(-1) ?? null; ink(); draw(); } }));
      page.replaceChildren(...(on.length ? [group('On the body', chips(on.map((id) => art(id).name), t && art(t.id).name, (name) => { marked = state.tattoos.find((x) => art(x.id).name === name); draw(); showTattoo(); }))] : []),
        ...(edit ? [edit] : []),
        group('Designs', chips(kinds, inks, (k) => { inks = k; draw(); }), picks(TATTOOS.filter((x) => x.category === inks).map((x) => [x.id, x.name, x.thumb]), on, add)));
    };
    moveTattoo = (v) => {
      const t = marked;
      if (!limb({ ...t, v })) { say('A band goes round an arm, a leg or the neck.', 'warn'); return; }
      change(); t.v = v; t.place = null; ink(); draw();
    };
    draw();
    return [page];
  },
  Poses() {
    const boxes = [];
    const pose = (list) => picks(Object.entries(list), state.motion === 'still' ? state.pose : '', (id) => { strike(id); show(); });
    const move = (ids) => picks(ids.map((id) => [id, Motion.LIST[id]]), state.motion, (id) => { strike(id, true); show(); });
    const show = () => { for (const [box, moves] of boxes) press(box, moves ? state.motion : state.motion === 'still' ? state.pose : ''); };
    const part = (title, box, moves) => { boxes.push([box, moves]); return group(title, box); };
    return [part('Film stars', pose(STAR_POSES)), part('Poses', pose(POSES)), ...Object.entries(Motion.GROUPS).map(([title, ids]) => part(title, move(ids), true))];
  },
  Light() {
    return [
      group('Light', picks(Object.entries(LIGHTS), state.light, (id, b) => { state.light = id; press(b.parentNode, id); studio.light(id); })),
      group('Wind', picks(Object.entries(WINDS), state.wind, (id, b) => { state.wind = id; press(b.parentNode, id); cloth.wind(id); })),
    ];
  },
};

let marked = null; // the tattoo being changed
let inks = 'Animals'; // the part of the tattoo catalog on view
let moveTattoo = null, addTattoo = null;

// Turns the camera to the tattoo being changed.
function showTattoo() {
  if (!marked) return;
  const mesh = human.skin, S = human.skinVertex, i = S.indexOf(marked.v), tri = human.skinTri;
  mesh.updateWorldMatrix(true, true); human.group.updateMatrixWorld(true);
  const at = (k) => mesh.getVertexPosition(k, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld), n = new THREE.Vector3();
  for (let t = 0; t < tri.length; t += 3) if (tri[t] === i || tri[t + 1] === i || tri[t + 2] === i) { const a = at(tri[t]); n.add(at(tri[t + 1]).sub(a).cross(at(tri[t + 2]).sub(a))); }
  studio.lookAt(at(i), n.normalize(), marked.size * 0.01);
  compare.close(); side = null; showViews();
  const seen = mesh.geometry.index.array, count = mesh.geometry.index.count;
  let bare = false; for (let k = 0; k < count && !bare; k++) bare = S[seen[k]] === marked.v;
  if (!bare) say('This place is under the clothes. It shows with other clothes.');
}

// A tap on bare skin moves the tattoo there. A drag still turns the person.
let pressed = null;
$('stage').addEventListener('pointerdown', (e) => { pressed = e.isPrimary ? [e.clientX, e.clientY] : null; });
$('stage').addEventListener('pointerup', (e) => {
  if (!pressed || Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 6 || tab !== 'Tattoos' || !marked) return;
  const r = $('stage').getBoundingClientRect(), ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), studio.camera);
  const hit = (m) => { m.boundingSphere = null; m.boundingBox = null; return ray.intersectObject(m, false)[0]; };
  const skin = hit(human.skin), cover = Math.min(...[...human.worn].filter(([s]) => SLOTS.includes(s)).map(([, w]) => hit(w.mesh)?.distance ?? Infinity));
  if (skin && skin.distance < cover + 0.005) moveTattoo(human.skinVertex[skin.face.a]);
  else if (skin || cover < Infinity) say('Tap on bare skin. Clothes cover this place.');
});

let shelf = null; // the part of the clothes catalog on view
let changing = false; // new face photos for the same person

// Buttons that switch between parts of a long list.
function chips(names, chosen, onPick) {
  const box = el('div', { className: 'chips' });
  for (const name of names) {
    const b = el('button', { type: 'button', textContent: name, onclick: () => onPick(name) });
    b.setAttribute('aria-pressed', name === chosen);
    box.append(b);
  }
  return box;
}

// Color choices for everything worn in these slots.
function colorRows(slots) {
  return slots.filter((s) => state.wear[s]).map((slot) => {
    const design = DESIGNS.get(state.wear[slot]), piece = design.wear[slot];
    const paint = (colors) => {
      state.tint[slot] = colors;
      const { mesh } = human.worn.get(slot), old = mesh.material;
      mesh.material = GARMENTS.includes(slot) ? catalogMaterial(design, slot, { info: human.item(piece.item), colors }) : piece.made ? shoeMaterials(assets, piece.item, colors) : look.clothMaterial(human.item(piece.item), colors[0] ?? null);
      drop(old);
    };
    const now = () => state.tint[slot] ?? [];
    const row = (name, value, set) => [el('p', { textContent: name }), swatches(`${design.name}, ${name}`, CLOTH_COLORS, value, set, true)];
    const rows = design.parts
      ? design.parts.flatMap((name, i) => { const k = ['top', 'bottom'][i]; return row(name, now()[0]?.[k] ?? null, (v) => paint([{ top: null, bottom: null, ...now()[0], [k]: v }])); })
      : (piece.made ? ['Color', 'Second color', 'Sole color'] : piece.own ? ['Color'] : ['Color', 'Pattern color', 'Second pattern color'].slice(0, piece.main.print ? piece.main.colors.length : 1))
        .flatMap((name, i) => row(name, now()[i] ?? null, (v) => { const c = [...now()]; c[i] = v; paint(Array.from(c, (x) => x ?? null)); }));
    return group(`Colors: ${design.name}`, ...rows);
  });
}

// Puts a design on. A dress replaces a top and bottom, and the other way round, so the person is always dressed.
function choose(id, only) {
  const w = state.wear, before = { ...w };
  if (only) { if (id) w[only] = id; else delete w[only]; } else {
    const design = DESIGNS.get(id), slots = Object.keys(design.wear), whole = slots.includes('dress') || slots.includes('outfit');
    // Half of a saree or lehenga set is not worn with other things.
    const set = GARMENTS.some((s) => w[s] && DESIGNS.get(w[s]).category === 'Sarees and lehengas');
    for (const s of GARMENTS) if (whole || set || !['top', 'bottom'].includes(s)) delete w[s];
    for (const s of slots) w[s] = id;
    covered();
  }
  for (const s of SLOTS) {
    if (w[s] === before[s]) continue;
    delete state.tint[s];
    if (w[s]) dressSlot(s, w[s]);
  }
  for (const s of SLOTS) if (!w[s] && before[s]) dressSlot(s, null);
  tidy();
}

// Puts a piece of jewelry on, or takes it off.
function adorn(id) {
  const on = jewelry.wear(id, !jewelry.worn.includes(id));
  state.jewelry = jewelry.worn;
  if (on) setView(['ears', 'neck', 'nose', 'forehead'].includes(Jewelry.ITEMS[id].slot) ? 'face' : 'body');
}

function strike(id, moves) {
  if (moves) { state.motion = id; motion.play(id); } else { state.pose = id; state.motion = 'still'; motion.stop(); applyPose(human, id); }
  tidy(); setView('body');
}

// Changes the twin to another look, or to an earlier step, and touches only what is different.
function become(next) {
  const was = snapshot(state), { face = state.face, ...rest } = next;
  Object.assign(state, structuredClone(rest), { face });
  const now = snapshot(state), other = (...keys) => keys.some((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k]));
  const body = other('shape', 'cm', 'features', 'someone') || was.face !== face;
  if (body) reshape();
  covered();
  for (const s of SLOTS) if (was.wear[s] !== state.wear[s] || JSON.stringify(was.tint[s]) !== JSON.stringify(state.tint[s])) dressSlot(s, state.wear[s]);
  if (other('glasses')) glasses();
  if (body || other('hair', 'beard', 'hairColor', 'hairShape', 'hairLine', 'hairDye', 'beardShape', 'beardColor')) { hair(); if (!state.face || state.brows) human.worn.get('brows')?.mesh.material.setColor(state.brows ?? state.hairColor); }
  if (other('eyeColor')) eyes();
  if (other('skinColor') || was.shape.age !== state.shape.age || was.shape.gender !== state.shape.gender) paintSkin().catch(console.error);
  look.FINE.value = state.fine;
  if (other('metal')) jewelry.metal(state.metal);
  if (other('gem')) jewelry.gem(state.gem);
  if (other('jewelry')) { for (const id of jewelry.worn) if (!state.jewelry.includes(id)) jewelry.remove(id); for (const id of state.jewelry) if (!jewelry.worn.includes(id)) jewelry.wear(id); state.jewelry = jewelry.worn; }
  if (body || other('tattoos')) { marked = null; tattoos.list = state.tattoos; ink(); }
  if (other('expression', 'strength')) human.life.show(state.expression, state.strength);
  human.life.gaze = state.gaze;
  if (other('light')) studio.light(state.light);
  if (state.motion === 'still') motion.stop();
  tidy();
  redraw();
}

function showSteps() { $('undo').disabled = !history.past.length; $('redo').disabled = !history.next.length; }
function step(back) {
  const s = history.step(state, back);
  if (s) { compare?.snap(); dirty = true; become(s); }
  showSteps();
}
$('undo').onclick = () => step(true);
$('redo').onclick = () => step(false);
addEventListener('keydown', (e) => {
  if ($('studio').hidden || !(e.ctrlKey || e.metaKey) || /^(search|number|text)$/.test(e.target.type ?? '')) return;
  const k = e.key.toLowerCase(), back = k === 'z' && !e.shiftKey;
  if (back || k === 'y' || k === 'z') { e.preventDefault(); step(back); }
});

// Clothes and jewelry of a ready-made outfit. The hair stays.
function wearOutfit(o) {
  const wear = {};
  for (const id of o.wear) for (const s of Object.keys(DESIGNS.get(id).wear)) wear[s] = id;
  if (state.wear.hat && !o.surprise) wear.hat = state.wear.hat;
  return { wear, tint: {}, jewelry: [...o.jewelry], metal: o.metal };
}

const FITS = (x) => x.style === 'any' || x.style === (state.shape.gender > 0.5 ? 'masculine' : 'feminine');
const CALM = ['relaxed', 'confident', 'hips', 'model', 'crossed', 'one_hip', 'thinker', 'behind_back'];
function surprise(what) {
  const next = {}, all = what === 'Everything', of = (slot) => HAIRSTYLES.filter((h) => h.slot === slot && FITS(h) && h.category !== 'Bridal').map((h) => h.id);
  if (all || what === 'Clothes') {
    const mix = (c, now) => pick([...DESIGNS.values()].filter((d) => FITS(d) && c.includes(d.category) && Object.keys(d.wear).length === 1).map((d) => d.id), now);
    const free = Math.random() < 0.6 && ['T-shirts and tops', 'Shirts and blouses', 'Knitwear and hoodies', 'Jackets and suits'];
    Object.assign(next, free
      ? wearOutfit({ wear: [mix(free, state.wear.top), mix(['Trousers and jeans'], state.wear.bottom), mix(['Shoes'], state.wear.shoes)], jewelry: state.jewelry, metal: state.metal, surprise: true })
      : wearOutfit(pick(OUTFITS.filter(FITS), OUTFITS.find((o) => o.wear[0] === (state.wear.top ?? state.wear.dress ?? state.wear.outfit)))));
  }
  if (all || what === 'Hair') { next.hair = pick(of('hair'), state.hair); if (state.shape.gender > 0.5) next.beard = Math.random() < 0.4 ? null : pick(of('beard'), state.beard); }
  if (what === 'Jewelry' || (all && !next.jewelry?.length)) {
    const kinds = state.shape.gender > 0.5 ? ['neck', 'wrists', 'watch', 'ring'] : ['ears', 'neck', 'wrists', 'ring'], some = [];
    for (const slot of kinds) if (Math.random() < 0.6) some.push(pick(Object.entries(Jewelry.ITEMS).filter(([, i]) => i.slot === slot).map(([id]) => id)));
    next.jewelry = some.length ? some : [pick(Object.keys(Jewelry.ITEMS))];
  }
  if (all) { next.pose = pick(CALM, state.pose); next.motion = 'still'; }
  change(); become(next); setView(what === 'Hair' ? 'face' : 'body');
}

// A small picture of what the stage shows now
function littlePicture() {
  compare?.close();
  const { renderer, scene, camera, canvas } = studio, c = el('canvas', { width: 240, height: 240 });
  renderer.render(scene, camera);
  const size = Math.min(canvas.width, canvas.height);
  c.getContext('2d').drawImage(canvas, (canvas.width - size) / 2, 0, size, size, 0, 0, 240, 240);
  return c.toDataURL('image/jpeg', 0.85);
}

async function refit() {
  state.face = (await getFace()).refit(scan, human);
  reshape();
}

let tab = 'Body';
const heights = {}; // how far each tab was scrolled, so coming back shows the same place
// One part that breaks says so in its own place. The rest of the app goes on.
function safely(make, again) {
  try { return make(); } catch (e) {
    console.error(e);
    return [el('p', { role: 'alert', textContent: 'This part could not be shown. The rest of the app still works.' }), el('button', { type: 'button', textContent: 'Try again', onclick: again })];
  }
}
function drawPages() {
  $('tabs').replaceChildren(...Object.keys(PAGES).map((name) => {
    const b = el('button', { type: 'button', id: `tab-${name}`, textContent: name, onclick: () => openTab(name) });
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', 'pages');
    return b;
  }));
  $('pages').setAttribute('role', 'tabpanel');
  openTab(tab);
}
// Draws the present page again, at the same height.
function redraw() {
  const top = $('pages').scrollTop;
  if ($('find').value.trim()) found(); else openTab(tab);
  $('pages').scrollTop = top;
}

// Everything that matches the words in the search field, from every list.
let shelves = null, shoeKind = 'All shoes';
function found() {
  const text = $('find').value.trim();
  if (!text) { openTab(tab); return; }
  const who = { masculine: 'men', feminine: 'women', any: 'men women' }, sex = (x) => `${x.category ?? ''} ${who[x.style] ?? ''}`;
  const hairs = (slot) => HAIRSTYLES.filter((h) => h.slot === slot).map((h) => ({ id: h.id, name: h.name, more: `${sex(h)} ${slot === 'hair' ? 'hair hairstyle haircut' : 'beard'} ${h.length}`, thumb: h.thumb }));
  shelves ??= {
    Clothes: [...DESIGNS.values()].map((d) => ({ id: d.id, name: d.name, more: `${sex(d)} clothes ${d.group ?? ''} ${d.group ? 'footwear' : ''}`, thumb: d.thumb })),
    'Ready-made outfits': OUTFITS.map((o) => ({ id: o.id, name: o.name, more: `${sex(o)} outfit look`, thumb: DESIGNS.get(o.wear[0]).thumb })),
    Hairstyles: hairs('hair'), 'Hair and beard': LOOKS.map((l) => ({ id: l.id, name: l.name, more: 'men hair beard', thumb: l.thumb })), Beards: hairs('beard'),
    Jewelry: Object.entries(Jewelry.ITEMS).map(([id, i], n) => ({ id, name: i.name, more: `jewelry ${Object.keys(JEWEL_KINDS).find((k) => JEWEL_KINDS[k].includes(i.slot))}`, thumb: jewelThumb(n) })),
    Tattoos: TATTOOS.map((t) => ({ id: t.id, name: t.name, more: `tattoo ${t.category}`, thumb: t.thumb })),
    Poses: Object.entries({ ...STAR_POSES, ...POSES }).map(([id, name]) => ({ id, name, more: `pose ${STAR_POSES[id] ? 'film star' : ''}` })),
    Moves: Object.values(Motion.GROUPS).flat().map((id) => ({ id, name: Motion.LIST[id], more: 'move movement' })),
    'Face features': Object.entries(FEATURES).map(([id, f]) => ({ id, name: f.label.startsWith(f.part.split(' ')[0]) ? f.label : `${f.part}: ${f.label.toLowerCase()}`, more: `${f.part} face feature change` })),
  };
  const style = (slot) => (id) => { state[slot] = id; hair(); tidy(); setView('face'); found(); };
  const act = {
    Clothes: (id) => { const c = DESIGNS.get(id).category; choose(id, c === 'Shoes' ? 'shoes' : c === 'Hats' ? 'hat' : undefined); setView('body'); found(); },
    'Ready-made outfits': (id) => { become(wearOutfit(OUTFITS.find((o) => o.id === id))); setView('body'); },
    Hairstyles: style('hair'), Beards: style('beard'),
    'Hair and beard': (id) => { const l = LOOKS.find((x) => x.id === id); state.beard = l.beard; style('hair')(l.hair); },
    Jewelry: (id) => { adorn(id); found(); },
    Tattoos: (id) => { inks = TATTOOS.find((t) => t.id === id).category; openTab('Tattoos'); addTattoo(id); },
    Poses: (id) => { strike(id); found(); }, Moves: (id) => { strike(id, true); found(); },
    'Face features': (id) => { part = FEATURES[id].part; half = ''; openTab('Face'); setView('face'); },
  };
  const on = { Clothes: Object.values(state.wear).filter(Boolean), Hairstyles: state.hair, 'Hair and beard': `${state.hair}+${state.beard}`.replaceAll('hair_', ''), Beards: state.beard, Jewelry: state.jewelry, Tattoos: state.tattoos.map((t) => t.id), Poses: state.motion === 'still' ? state.pose : '', Moves: state.motion };
  const parts = Object.entries(shelves).map(([title, list]) => [title, find(text, list)]).filter(([, list]) => list.length);
  const top = $('pages').scrollTop;
  $('pages').removeAttribute('aria-labelledby');
  for (const b of $('tabs').children) b.setAttribute('aria-selected', false);
  $('pages').replaceChildren(el('div', { className: 'page' }, ...(parts.length
    ? parts.map(([title, list]) => group(title, picks(list.map((x) => [x.id, x.name, x.thumb]), on[title] ?? null, act[title])))
    : [el('p', { textContent: `Nothing found for “${text}”. Try another word, such as saree, fade, hoodie or lotus.` })])));
  $('pages').scrollTop = top;
}
let typing = 0;
$('find').oninput = () => { clearTimeout(typing); typing = setTimeout(() => { $('pages').scrollTop = 0; found(); }, 120); };

function openTab(name, focus) {
  clearTimeout(typing);
  $('find').value = '';
  const other = tab !== name;
  if (other && $('pages').hasAttribute('aria-labelledby')) heights[tab] = $('pages').scrollTop; // not while search results are shown
  tab = name;
  for (const b of $('tabs').children) {
    const on = b.textContent === name;
    b.setAttribute('aria-selected', on);
    b.tabIndex = on ? 0 : -1;
    if (on) { $('pages').setAttribute('aria-labelledby', b.id); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (focus) b.focus(); }
  }
  $('pages').replaceChildren(el('div', { className: other ? 'page come' : 'page' }, ...safely(PAGES[name], () => openTab(name))));
  $('pages').scrollTop = heights[name] ?? 0;
}
$('tabs').onkeydown = (e) => {
  const names = Object.keys(PAGES), i = names.indexOf(tab);
  const to = { ArrowRight: (i + 1) % names.length, ArrowLeft: (i + names.length - 1) % names.length, Home: 0, End: names.length - 1 }[e.key];
  if (to !== undefined) { e.preventDefault(); openTab(names[to], true); }
};

// ---------------------------------------------------------------- actions

let compare = null; // the pictures of an earlier look
let side = null; // front, side or back, or null for a free angle
function setView(view, turn = side) {
  if (!compare) {
    compare = new Compare({ studio, box: $('stageBox'), el, say, person: () => human, photo: () => (scan?.views?.[0]?.image && state.face ? scan.views[0] : null),
      onView: (v, s) => setView(v, s), onOpen: (on) => { $('compare').setAttribute('aria-pressed', on); if (on) spin(false); } });
    studio.controls.addEventListener('start', () => { side = null; showViews(); }); // turned by hand
  }
  side = turn;
  if (compare.on) { side ??= 'front'; compare.show(view, side); } else studio.frame(view, side ? SIDES[side] : null);
  showViews();
}
function showViews() {
  for (const [id, on] of [['viewFace', studio.view === 'face'], ['viewBody', studio.view === 'body'], ['viewFront', side === 'front'], ['viewSide', side === 'side'], ['viewBack', side === 'back']]) $(id).setAttribute('aria-pressed', on);
}
function spin(on) { $('spin').setAttribute('aria-pressed', on); studio.spin(on); }

// Wears a suggested hairstyle and marks it in the lists below.
function wearSuggested(id, page) {
  change();
  state.hair = id;
  const beards = new Set(HAIRSTYLES.filter((h) => h.slot === 'beard').map((h) => h.id));
  for (const b of page.querySelectorAll('.picks button[data-id^="hair_"]')) if (!beards.has(b.dataset.id)) b.setAttribute('aria-pressed', b.dataset.id === id);
  hair(); tidy();
  if (studio.view !== 'face') setView('face');
}
$('viewFace').onclick = () => setView('face');
$('viewBody').onclick = () => setView('body');
for (const [id, turn] of [['viewFront', 'front'], ['viewSide', 'side'], ['viewBack', 'back']]) $(id).onclick = () => { spin(false); setView(studio.view === 'face' ? 'face' : 'body', turn); };
$('spin').onclick = () => { const on = $('spin').getAttribute('aria-pressed') !== 'true'; if (on) { compare.close(true); side = null; showViews(); } spin(on); };
$('compare').onclick = () => { if (compare.on) compare.close(true); else { compare.open(studio.view, side); setView(compare.view, compare.side); } };

// Turn and zoom from the keyboard.
$('stage').onkeydown = (e) => {
  const c = studio.camera.position, t = studio.controls.target;
  const s = new THREE.Spherical().setFromVector3(c.clone().sub(t));
  const act = { ArrowLeft: () => { s.theta -= 0.15; }, ArrowRight: () => { s.theta += 0.15; }, ArrowUp: () => { s.phi -= 0.1; }, ArrowDown: () => { s.phi += 0.1; }, '+': () => { s.radius *= 0.9; }, '=': () => { s.radius *= 0.9; }, '-': () => { s.radius *= 1.1; } }[e.key];
  if (!act) return;
  e.preventDefault();
  act();
  s.phi = THREE.MathUtils.clamp(s.phi, 0.4, 1.75);
  c.setFromSpherical(s).add(t);
};

function give(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

async function busy(button, text, work) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = text;
  await frame();
  try { await work(); } catch (e) { console.error(e); say(e.friendly ?? 'That did not work. Try again.', 'bad'); } finally { button.disabled = false; button.textContent = label; }
}

$('picture').onclick = (e) => busy(e.target, 'Taking it', async () => {
  human.life.hold(studio.camera);
  const canvas = await (compare?.on ? compare.pair() : studio.photograph());
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
  give(blob, '3d-twin.png');
});

// A copy with ordinary materials, so other programs show the same colors.
export async function exportModel() {
  const [{ GLTFExporter }, { clone }] = await Promise.all([import('three/addons/exporters/GLTFExporter.js'), import('three/addons/utils/SkeletonUtils.js')]);
  human.life.hold(studio.camera);
  const copy = clone(human.group);
  const made = new Map();
  const plain = (m) => {
    if (made.has(m)) return made.get(m);
    const p = m.userData.shoe ? savedShoe(m) : m.design ? bakedMaterial(m) : m.map ? look.plainMaterial(m) : m;
    if (p.map && !p.alphaTest && !p.transparent) p.map.userData.mimeType = 'image/jpeg';
    if (['Lashes', 'Brows'].includes(p.name)) Object.assign(p, { alphaTest: 0, transparent: true }); // soft edges
    made.set(m, p);
    return p;
  };
  copy.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map(plain) : plain(o.material);
    // extra data that only this app's own drawing needs
    o.geometry = Object.assign(new THREE.BufferGeometry(), { index: o.geometry.index, groups: o.geometry.groups, morphAttributes: o.geometry.morphAttributes, morphTargetsRelative: o.geometry.morphTargetsRelative,
      attributes: Object.fromEntries(Object.entries(o.geometry.attributes).filter(([k]) => ['position', 'normal', 'uv', 'uv1', 'color', 'skinIndex', 'skinWeight'].includes(k))) });
    human.life.bakeInto(o);
  });
  copy.name = '3D Twin';
  const live = []; copy.traverse((o) => { if (o.userData.liveOnly) live.push(o); });
  for (const o of live) o.removeFromParent(); // single hairs are drawn by the app only; the file keeps the locks
  return new GLTFExporter().parseAsync(copy, { binary: true, onlyVisible: true });
}
$('download').onclick = (e) => busy(e.target, 'Making the file', async () => give(new Blob([await exportModel()], { type: 'model/gltf-binary' }), '3d-twin.glb'));

// The person on view with all that is needed to open it again.
async function whole() {
  // With photos, the finished skin is kept as a picture. The photos themselves are not.
  const skin = state.face && await new Promise((ok) => human.skin.material.map.image.toBlob(ok, 'image/jpeg', 0.95));
  const mask = skin && (picture ? picture.mask : painter.photoMask());
  const photo = mask && await new Promise((ok) => mask.toBlob(ok));
  return { ...structuredClone(state), skin, photoMask: photo };
}
$('save').onclick = (e) => busy(e.target, 'Saving', async () => {
  try { await saveTwin(await whole()); } catch (err) { err.friendly = 'It could not be saved. Free some disk space and try again.'; throw err; }
  dirty = false;
  $('remove').hidden = false;
  say('Saved on this computer.', 'good');
});

// Backup files hold the person on view and the saved looks.
const saveBackup = async () => {
  const { packBackup } = await import('./backup.js');
  give(await packBackup({ app: '3d-twin', twin: await whole(), looks: await loadLooks().catch(() => []) }), `3d-twin-${new Date().toISOString().slice(0, 10)}.twin`);
  say('The backup file is in your downloads. It shows a real person, so keep it somewhere safe.', 'good');
};
const KNOWN = { wear: (id) => DESIGNS.has(id), jewel: (id) => id in Jewelry.ITEMS, ink: (id) => TATTOOS.some((t) => t.id === id),
  hair: (id) => HAIRSTYLES.some((h) => h.id === id), beard: (id) => HAIRSTYLES.some((h) => h.id === id), pose: (id) => id in POSES || id in STAR_POSES, motion: (id) => id in Motion.LIST,
  light: (id) => id in LIGHTS, wind: (id) => id in WINDS, metal: (id) => id in Jewelry.METALS, gem: (id) => id in Jewelry.GEMS, expression: (id) => id in EXPRESSIONS, gaze: (id) => id in GAZES };
const openBackup = (file) => openTwin('Opening the backup', async () => {
  const { readBackup, fitTwin, fitLooks } = await import('./backup.js'), content = await readBackup(file);
  const twin = fitTwin(content.twin, starting({ gender: 1, age: 28, cm: 170 }), KNOWN, assets.body.get('base').length);
  const have = await loadLooks().catch(() => []), extra = fitLooks(content.looks, MOST_LOOKS).filter((l) => !have.some((h) => h.id === l.id));
  if (extra.length) await saveLooks([...have, ...extra].slice(0, MOST_LOOKS));
  return twin;
}, 'The backup is open. Press Save to keep it in this browser too.');
const askBackup = () => { const f = el('input', { type: 'file', onchange: () => f.files[0] && openBackup(f.files[0]) }); f.click(); };
$('restore').onclick = askBackup;
function openSaved() { return openTwin('Opening your saved twin', loadTwin); }

async function openTwin(text, load, note) {
  const back = $('studio').hidden ? start : () => go('studio'); // where to go when it cannot be read
  let read = false;
  lastBuild = () => openTwin(text, load, note);
  go('building');
  $('buildError').hidden = true;
  $('buildBar').hidden = $('buildStep').hidden = false;
  try {
    await loaded(text, 0.1, 0.8);
    const { skin, photoMask, ...saved } = await load();
    read = true;
    scan = picture = null;
    if (skin) {
      const open = async (blob) => { const b = await createImageBitmap(blob), c = el('canvas', { width: b.width, height: b.height }); c.getContext('2d').drawImage(b, 0, 0); b.close(); return c; };
      picture = { canvas: await open(skin), tone: saved.skinColor, mask: photoMask ? await open(photoMask) : null };
    }
    if ((saved.version ?? 2) < 3) { // a twin made before the skin was evened out and the body slimmed
      if (picture?.mask) picture.canvas = evenSkin(picture.canvas, picture.mask);
      for (const k of ['shoulders', 'neck']) if (!saved.shape[k]) saved.shape[k] = SLIM[k];
      saved.version = 3;
    }
    if (saved.version < 4) { if (saved.light === 'studio') saved.light = 'portrait'; saved.version = 4; }
    await showPerson(saved);
    dirty = !!note;
    enterStudio('body');
    if (note) say(note, 'good');
  } catch (e) {
    console.error(e);
    if (e.name === 'LoadError' || !studio) { buildFailed(e.friendly ?? 'The 3D person could not be loaded. Try again.', true); return; }
    await (read ? start : back)();
    say(e.friendly ?? 'Your saved twin could not be opened. An earlier one may still open: see Backups under Looks, or use a backup file.', 'bad');
  }
}

// The button itself asks once more, so nothing is lost by a single tap.
function twice(button, question, needed, act) {
  const label = button.textContent;
  let timer = 0;
  const calm = () => { clearTimeout(timer); timer = 0; button.textContent = label; };
  button.onclick = () => {
    if (timer || !needed()) { calm(); act(); return; }
    button.textContent = question;
    timer = setTimeout(calm, 5000);
  };
}
twice($('remove'), 'Tap again to delete', () => true, async () => {
  try {
    const all = await everything(), wasDirty = dirty;
    await deleteTwin();
    const show = (there) => { $('remove').hidden = !there; dirty = there ? wasDirty : true; if (!$('studio').hidden) redraw(); };
    show(false);
    say('The saved twin, its earlier versions and the saved looks were deleted. Backup files in your downloads stay.', 'good', () => putBack(all).then(() => { show(true); say('Everything is back.', 'good'); }).catch((e) => { console.error(e); say('It could not be put back.', 'bad'); }));
  } catch (e) { console.error(e); say('It could not be deleted. Try again.', 'bad'); }
});
twice($('fresh'), 'Tap again, this is not saved', () => dirty, () => { scan = picture = null; dirty = false; start(); });
addEventListener('beforeunload', (e) => { if (dirty && !$('studio').hidden) e.preventDefault(); });

// The graphics card can be taken away for a moment, by sleep, a driver update or another heavy program.
$('stage').addEventListener('webglcontextlost', () => { $('lost').hidden = false; $('lostText').textContent = 'The graphics card is restarting. Your twin comes back by itself.'; $('reload').hidden = true; lostTimer = setTimeout(() => { $('lostText').textContent = 'The graphics card did not come back. Save, then reload the page.'; $('reload').hidden = false; }, 8000); });
$('stage').addEventListener('webglcontextrestored', () => { clearTimeout(lostTimer); setTimeout(() => { $('lost').hidden = true; if (human && state) become(snapshot(state)); }, 100); });
let lostTimer = 0;
$('reload').onclick = () => location.reload();
let told = false;
look.trouble.missing = () => { if (!told) { told = true; say('A picture of the app is missing, so some things may look plain. Start 3D Twin again if this stays.', 'warn'); } };

// Light or dark. boot.js puts the choice on the page before anything is drawn.
const showTheme = () => { for (const b of document.querySelectorAll('.theme')) b.textContent = document.documentElement.dataset.theme === 'light' ? 'Dark mode' : 'Light mode'; };
for (const b of document.querySelectorAll('.theme')) b.onclick = () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('3d-twin-theme', next); } catch { /* the choice then lasts for this visit */ }
  showTheme();
};
showTheme();
flagsRead.then(() => {
  $('restore').hidden = !flag('backups');
  for (const b of document.querySelectorAll('.theme')) b.hidden = !flag('lightMode');
  if (!flag('lightMode')) document.documentElement.dataset.theme = 'dark';
  $('stage-badge').hidden = !flag('staging');
});

window.twin = { get human() { return human; }, get state() { return state; }, get studio() { return studio; }, get cloth() { return cloth; }, get soft() { return soft; }, openBackup, whole, DESIGNS, CLOTHES, become, exportModel }; // lets the tests look inside

start();
document.documentElement.dataset.ready = 1; // boot.js: the app is running
