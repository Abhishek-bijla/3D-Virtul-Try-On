import { openPhoto, PHOTO_TYPES } from './photofile.js';

const OVAL = '<ellipse cx="50" cy="47" rx="19" ry="26"/>';
const BODY = '<path d="M50 6c-4 0-6 3-6 7s2 7 6 7 6-3 6-7-2-7-6-7ZM47 20c-7 1-10 2-12 7l-9 25M53 20c7 1 10 2 12 7l9 25M37 30l3 20-3 22v22M63 30l-3 20 3 22v22M50 54v0"/>';

export const STEPS = [
  { id: 'video', name: 'Head video', title: 'Turn your head slowly', wait: 3, guide: OVAL, optional: true, video: true,
    help: 'Best likeness, about 15 seconds. Take off glasses, face a window or a lamp, close your mouth. Look straight ahead, then turn slowly to one side and to the other. The app picks the sharpest pictures itself.',
    lost: 'You can also take three single photos instead.' },
  { id: 'front', name: 'Front', title: 'Look straight at the camera', wait: 3, guide: OVAL,
    help: 'Relax your face and close your mouth. Move hair off your face and take off glasses. Even light from the front works best.' },
  { id: 'left', name: 'Left', title: 'Show your left side', wait: 3, guide: OVAL, optional: true,
    help: 'Turn your head partway to your right, so your left cheek faces the camera and both eyes still show.',
    lost: 'If you skip this, the left side of the nose, cheek and jaw is estimated from the other photos.' },
  { id: 'right', name: 'Right', title: 'Show your right side', wait: 3, guide: OVAL, optional: true,
    help: 'Turn your head partway to your left, so your right cheek faces the camera and both eyes still show.',
    lost: 'If you skip this, the right side of the nose, cheek and jaw is estimated from the other photos.' },
  { id: 'close', name: 'Close up', title: 'Now come very close', wait: 3, guide: '<ellipse cx="50" cy="50" rx="33" ry="45"/>', optional: true,
    help: 'Hold the camera close, so that your face fills the picture from forehead to chin. Look straight at it with your mouth closed. This copies your real skin: pores, moles and color.',
    lost: 'If you skip this, the skin is taken from the front photo and looks softer from near.' },
  { id: 'back', name: 'Back', title: 'Show the back of your head', wait: 10, guide: OVAL, optional: true,
    help: 'Turn around, or ask someone to take it. All of your hair should be in the picture. It shows how long your hair is at the back.',
    lost: 'If you skip this, the back of your hair is guessed from the front.' },
  { id: 'body', name: 'Body', title: 'Show your whole body', wait: 10, guide: BODY, optional: true,
    help: 'Stand 2 to 3 meters away in fitted clothes, head to feet in view, arms slightly away from your sides.',
    lost: 'If you skip this, the body starts average for your height. You can shape it yourself afterwards.' },
];

// The angles a head video has to hold. A positive angle shows the left cheek.
const ANGLES = [
  { id: 'front', from: -6, to: 6, best: 0 }, { id: 'a', from: 11, to: 23, best: 17, say: 'left' }, { id: 'left', from: 28, to: 46, best: 36, say: 'left' },
  { id: 'b', from: -23, to: -11, best: -17, say: 'right' }, { id: 'right', from: -46, to: -28, best: -36, say: 'right' },
];

// Keeps a picture if it is the best so far for its angle.
function keep(best, r, frame) {
  const a = ANGLES.find((q) => r.yaw >= q.from && r.yaw <= q.to);
  if (!a) return null;
  const score = r.score * (1 - 0.35 * Math.abs(r.yaw - a.best) / (a.to - a.from));
  if (score > (best[a.id]?.score ?? 0)) best[a.id] = { score, frame };
  return a;
}

const LIMIT = 3072;
function toCanvas(source, width, height) {
  const k = Math.min(1, LIMIT / Math.max(width, height));
  const c = document.createElement('canvas');
  c.width = Math.round(width * k);
  c.height = Math.round(height * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

export async function readPhoto(file) {
  const picture = await openPhoto(file), width = picture.naturalWidth ?? picture.width, height = picture.naturalHeight ?? picture.height;
  try {
    if (Math.min(width, height) < 256) throw new Error('This photo is too small. Use one that is at least 256 pixels wide.');
    return toCanvas(picture, width, height);
  } finally { picture.close?.(); }
}

// A page may only show the live camera on this computer or over https. A phone can still open its own camera app from here.
const ownCamera = () => !navigator.mediaDevices?.getUserMedia && (matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0);

// Walks a person through the photos. `check(step, source, live)` resolves to { ok, text }.
export class Capture {
  constructor(root, { check, sample, onDone, onCancel }) {
    Object.assign(this, { root, check, sample, onDone, onCancel });
    this.photos = {};
    this.facing = 'user';
    root.innerHTML = `
      <div class="finder">
        <video playsinline muted></video><canvas class="shot" hidden></canvas>
        <svg class="guide" viewBox="0 0 100 100" aria-hidden="true"></svg>
        <p class="none" hidden></p><div class="count" aria-hidden="true" hidden></div>
      </div>
      <div class="brief">
        <ol class="strip">${STEPS.filter((s) => !s.video).map((s) => `<li data-step="${s.id}"><span>${s.name}</span></li>`).join('')}</ol>
        <p class="which"></p><h2 id="stepTitle" tabindex="-1"></h2><p class="help"></p>
        <p class="live" role="status"></p>
        <div class="row">
          <button class="shoot primary"></button><button class="use primary" hidden>Use this photo</button><button class="again" hidden>Retake</button>
          <button class="phone primary" hidden></button><button class="pick">Choose a file</button><button class="flip">Switch camera</button>
          <input type="file" class="file" accept="${PHOTO_TYPES}" hidden aria-label="Photo file"><input type="file" class="own" hidden aria-label="Camera">
        </div>
        <p class="lost"></p>
        <div class="row foot"><button class="prev">Back</button><button class="skip">Skip this photo</button></div>
      </div>`;
    this.$ = (s) => root.querySelector(s);
    this.$('.shoot').onclick = () => (this.filming ? this.show() : this.counting ? this.stopCount() : this.count());
    this.$('.use').onclick = () => this.accept();
    this.$('.again').onclick = () => this.show();
    const chosen = (e) => { const f = e.target.files[0]; if (f) this.fromFile(f).finally(() => { e.target.value = ''; }); };
    this.$('.file').onchange = this.$('.own').onchange = chosen;
    this.$('.pick').onclick = () => { this.$('.file').accept = this.step.video ? 'video/*' : PHOTO_TYPES; this.$('.file').click(); };
    this.$('.phone').onclick = () => { const i = this.$('.own'); i.accept = this.step.video ? 'video/*' : 'image/*'; i.setAttribute('capture', ['body', 'back'].includes(this.step.id) ? 'environment' : 'user'); i.click(); };
    this.$('.flip').onclick = () => { this.facing = this.facing === 'user' ? 'environment' : 'user'; this.stopCamera(); this.show(); };
    this.$('.prev').onclick = () => (this.index ? this.go(this.index - 1) : (this.stop(), this.onCancel()));
    this.$('.skip').onclick = () => { if (this.step.video) delete this.photos.more; delete this.photos[this.step.id]; this.thumb(); this.next(); };
  }

  start(index = 0) { this.open = true; this.go(index); }
  stop() { this.open = false; this.filming = null; this.turn = Symbol(); this.stopCount(); this.stopCamera(); }
  clear() { this.photos = {}; this.root.querySelectorAll('.strip canvas').forEach((c) => c.remove()); }
  get step() { return STEPS[this.index]; }

  go(index) { this.index = index; this.show(true); }
  next() { if (this.index + 1 < STEPS.length) this.go(this.index + 1); else { this.stop(); this.onDone(this.photos); } }

  async show(focus) {
    const s = this.step;
    this.turn = Symbol();
    this.shot = null;
    this.filming = null;
    this.quiet = 0;
    this.stopCount();
    this.$('.which').textContent = s.video ? 'Step 1 of 2: face' : s.id === 'body' ? 'Last step: body' : `Face and hair, photo ${this.index} of 5`;
    this.$('.skip').textContent = s.video ? 'Take photos instead' : 'Skip this photo';
    this.$('.pick').textContent = s.video ? 'Choose a video' : 'Choose a photo';
    this.$('h2').textContent = s.title;
    this.$('.help').textContent = s.video && ownCamera() ? 'Record about 15 seconds with the front camera. Take off glasses, face a window or a lamp, close your mouth. Look straight ahead for 3 seconds, then turn your head slowly to one side, back, and to the other side.' : s.help;
    this.$('.lost').textContent = s.lost ?? '';
    this.$('.skip').hidden = !s.optional;
    this.$('.guide').innerHTML = s.guide;
    this.root.querySelectorAll('.strip li').forEach((li) => (li.dataset.step === s.id ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current')));
    this.mode(false);
    this.say('');
    if (focus) this.$('h2').focus();
    await this.camera();
  }

  mode(reviewing) {
    const live = !!this.stream;
    this.$('.shot').hidden = !reviewing;
    this.$('video').hidden = reviewing || !live;
    this.$('.guide').style.display = reviewing || !live ? 'none' : '';
    this.$('.shoot').hidden = reviewing || !live;
    this.$('.flip').hidden = reviewing || !live;
    this.$('.phone').hidden = reviewing || live || !ownCamera();
    this.$('.phone').textContent = this.step.video ? 'Record with the camera' : 'Take a photo with the camera';
    this.$('.use').hidden = this.$('.again').hidden = !reviewing;
    this.$('.again').textContent = live ? 'Retake' : 'Clear';
    this.$('.none').hidden = reviewing || live;
    this.$('.shoot').textContent = this.shootText();
  }
  shootText() { return this.counting || this.filming ? 'Stop' : this.step.video ? 'Start the video' : `Take photo (${this.step.wait} seconds)`; }
  say(text, good = false) {
    const p = this.$('.live');
    if (p.textContent !== text) p.textContent = text;
    p.classList.toggle('good', good);
    this.$('.guide').classList.toggle('good', good);
  }

  async camera() {
    const turn = this.turn;
    if (!this.stream) {
      this.$('.none').textContent = 'Starting the camera. If your browser asks, press Allow.';
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', ownCamera() ? 'OwnCamera' : 'NotFoundError');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (!this.open || this.stream) { stream.getTracks().forEach((t) => t.stop()); if (!this.open) return; }
        else {
          this.stream = stream;
          const v = this.$('video');
          v.srcObject = stream;
          v.classList.toggle('mirror', stream.getVideoTracks()[0].getSettings().facingMode !== 'environment');
          await v.play();
        }
      } catch (e) {
        if (turn !== this.turn) return;
        const what = this.step.video ? 'video' : 'photo';
        this.$('.none').textContent = e.name === 'OwnCamera' ? `Press the button below. Your camera opens, and the ${what} comes back here. It stays on your own devices.`
          : e.name === 'NotAllowedError' ? 'The camera is blocked. Allow it in your browser, or choose a file.'
          : e.name === 'NotReadableError' ? 'Another program is using the camera. Close it and go back a step, or choose a file.'
            : `No camera was found. Choose a ${what} instead.`;
      }
    }
    if (turn !== this.turn || this.shot) return;
    this.mode(false);
    if (this.stream) this.watch(turn);
  }
  stopCamera() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.$('video').srcObject = null;
  }

  // Live hints about twice a second, never overlapping.
  async watch(turn) {
    while (turn === this.turn && !this.shot) {
      if (!this.counting && !this.filming && Date.now() > (this.quiet ?? 0) && this.$('video').readyState >= 2) {
        const r = await this.check(this.step.id, this.$('video'), true).catch(() => null);
        if (turn !== this.turn || this.shot) return;
        if (r) this.say(r.text, r.ok);
      }
      await new Promise((ok) => setTimeout(ok, 500));
    }
  }

  count() {
    let left = this.step.wait;
    const c = this.$('.count');
    const tick = () => {
      if (!left) { this.stopCount(); if (this.step.video) { this.film(); return; } const v = this.$('video'); this.review(toCanvas(v, v.videoWidth, v.videoHeight)); return; }
      c.hidden = true; void c.offsetWidth; c.hidden = false;
      c.textContent = left--;
      this.counting = setTimeout(tick, 1000);
    };
    tick();
    this.mode(false);
  }
  stopCount() {
    clearTimeout(this.counting);
    this.counting = 0;
    this.$('.count').hidden = true;
    if (this.step) this.$('.shoot').textContent = this.shootText();
  }

  // Films the head and keeps the sharpest picture at each angle.
  async film() {
    const turn = this.turn, v = this.$('video'), best = {}, start = Date.now(), film = (this.filming = { best }), many = {};
    this.mode(false);
    let first = 'left', last = 0;
    while (turn === this.turn && this.filming === film) {
      if (Date.now() - start > 90000) { this.filming = null; this.mode(false); this.say('That took too long. Start the video again, or take photos instead.'); this.quiet = Date.now() + 8000; return; }
      const frame = toCanvas(v, v.videoWidth, v.videoHeight), careful = !best.front && Date.now() - last > 1500;
      const r = await this.sample(frame, careful).catch(() => null);
      if (careful) last = Date.now();
      if (turn !== this.turn || this.filming !== film) return;
      if (!r) { await new Promise((ok) => setTimeout(ok, 200)); continue; }
      if (r.ok && (best.front || Math.abs(r.yaw) < 7)) { const a = keep(best, r, frame); if (a) many[a.id] = (many[a.id] ?? 0) + 1; }
      const done = (id) => (many[id] ?? 0) >= (id === 'front' ? 6 : id.length > 1 ? 4 : 2), count = ANGLES.filter((a) => done(a.id)).length;
      if (count === ANGLES.length) break;
      if (!done('a') && !done('left') && done('b')) first = 'right';
      const side = [first, first === 'left' ? 'right' : 'left'].find((s) => ANGLES.some((a) => a.say === s && !done(a.id)));
      const way = side === 'left' ? 'right' : 'left'; // turning right shows the left cheek
      const far = r.ok && (side === 'left' ? r.yaw > 46 : r.yaw < -46);
      this.say(!r.ok ? r.message : !done('front') ? 'Look straight ahead and hold still.' : far ? 'Turn back a little.' : `${count} of ${ANGLES.length} done. Turn your head slowly to your ${way}.`, r.ok);
      await new Promise((ok) => setTimeout(ok, 30));
    }
    if (turn !== this.turn || this.filming !== film) return;
    this.filming = null;
    this.filmed(best);
  }

  // The pictures of a head video take the place of the three photos.
  filmed(best) {
    for (const id of ['front', 'left', 'right']) delete this.photos[id];
    Object.assign(this.photos, { front: best.front.frame, more: ['a', 'b'].filter((k) => best[k]).map((k) => best[k].frame) });
    for (const id of ['left', 'right']) if (best[id]) this.photos[id] = best[id].frame;
    for (const id of ['front', 'left', 'right']) this.thumb(id);
    this.say('Got it.', true);
    this.go(STEPS.findIndex((s) => s.id === 'close'));
  }

  // Goes through a video from the phone's own camera and keeps the sharpest picture at each angle.
  async fromVideo(file) {
    const turn = this.turn = Symbol(), v = document.createElement('video'), url = URL.createObjectURL(file), best = {};
    const wait = (name, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error(name)), ms); v.addEventListener(name, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); no(new Error('video')); }, { once: true }); });
    Object.assign(v, { muted: true, playsInline: true, preload: 'auto' });
    this.$('.phone').disabled = this.$('.pick').disabled = true;
    this.say('Reading the video');
    try {
      const ready = wait('loadeddata', 20000);
      v.src = url; v.load(); await ready;
      if (!Number.isFinite(v.duration)) { const s = wait('seeked', 20000); v.currentTime = 1e6; await s; }
      const long = Math.min(v.duration, 60), n = Math.max(12, Math.min(70, Math.round(long * 5)));
      const look = async (t, careful) => {
        const s = wait('seeked', 10000); v.currentTime = t; await s;
        const frame = toCanvas(v, v.videoWidth, v.videoHeight), r = await this.sample(frame, careful);
        if (r?.ok) keep(best, r, frame);
        return r;
      };
      let last = null;
      for (let i = 0; i < n; i++) {
        if (turn !== this.turn) return;
        this.say(`Looking through the video: ${Math.round((100 * i) / n)}%`);
        const r = await look(((i + 0.5) / n) * long, false).catch(() => null); if (r) last = r;
      }
      if (turn !== this.turn) return;
      if (!best.front) throw new Error(last && !last.ok && last.message ? `The video shows no clear view from the front. ${last.message}` : 'The video shows no clear view from the front. Look straight at the camera for 3 seconds, then turn slowly.');
      if (!best.left && !best.a && !best.right && !best.b) throw new Error('The head does not turn in this video. Record again and turn slowly to both sides.');
      this.filmed(best);
    } catch (e) {
      if (turn !== this.turn) return;
      this.say(/^(video|loadeddata|seeked)$/.test(e.message) ? 'This video could not be opened here. Record it again, or take photos instead.' : e.message);
    } finally { this.$('.phone').disabled = this.$('.pick').disabled = false; v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  }

  async fromFile(file) {
    this.stopCount();
    if (this.step.video) { await this.fromVideo(file); return; }
    this.say('Opening the photo');
    try { await this.review(await readPhoto(file)); } catch (e) { this.say(e.message); this.quiet = Date.now() + 6000; }
  }

  async review(canvas) {
    const turn = this.turn = Symbol();
    this.shot = canvas;
    const old = this.$('.shot');
    canvas.className = 'shot';
    old.replaceWith(canvas);
    this.mode(true);
    this.say('Checking the photo');
    const r = await this.check(this.step.id, canvas, false).catch((e) => { console.error(e); return null; });
    if (turn !== this.turn) return;
    this.say(r ? r.text : 'This photo could not be checked. You can still use it.', !!r?.ok);
    this.$(r && !r.ok ? '.again' : '.use').focus();
  }

  accept() {
    if (['front', 'left', 'right'].includes(this.step.id)) delete this.photos.more; // single photos replace the video
    this.photos[this.step.id] = this.shot;
    this.thumb();
    this.next();
  }
  thumb(id = this.step.id) {
    const li = this.$(`[data-step="${id}"]`);
    if (!li) return;
    li.querySelector('canvas')?.remove();
    const p = this.photos[id];
    if (!p) return;
    const t = document.createElement('canvas');
    const k = 200 / Math.max(p.width, p.height);
    t.width = p.width * k; t.height = p.height * k;
    t.getContext('2d').drawImage(p, 0, 0, t.width, t.height);
    li.prepend(t);
  }
}
