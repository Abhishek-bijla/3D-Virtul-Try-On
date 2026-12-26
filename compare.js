// Before and after: keeps pictures of an earlier look and shows them beside the live view, or behind a divider, from the same camera angle.
// Everything here stays in memory and is gone when the page closes.
import { landmarks } from './advice.js';

export const SIDES = { front: 0, side: Math.PI / 2, back: Math.PI };
const VIEWS = ['face', 'body'], TOP = 60; // room for the bar, in pixels
const ANGLES = VIEWS.flatMap((view) => Object.keys(SIDES).map((side) => [view, side]));
const NAMES = { first: 'First look', set: 'The look you set', photo: 'My photo' };

export class Compare {
  // photo() gives { image, points } of the front photo, or null. onView is told which view is on.
  constructor({ studio, box, el, say, photo, person, onView, onOpen }) {
    Object.assign(this, { studio, box, el, say, photo, person, onView, onOpen });
    this.on = false; this.looks = {}; this.todo = []; this.from = 'first'; this.mode = 'side'; this.split = 50; this.view = 'body'; this.side = 'front';
    const button = (textContent, onclick) => el('button', { type: 'button', textContent, onclick });
    this.was = el('canvas', { className: 'was' });
    this.divider = el('div', { className: 'divider', tabIndex: 0 }, el('span'));
    for (const [k, v] of Object.entries({ role: 'slider', 'aria-label': 'Divider between before and now', 'aria-valuemin': 0, 'aria-valuemax': 100 })) this.divider.setAttribute(k, v);
    this.modes = { side: button('Side by side', () => this.layout('side')), split: button('Divider', () => this.layout('split')) };
    this.sources = Object.fromEntries(Object.entries(NAMES).map(([k, name]) => [k, button(name, () => this.choose(k))]));
    this.bar = el('div', { className: 'comparebar' }, button('Close', () => this.close(true)), ...Object.values(this.modes), button('Set as before', () => this.set()), ...Object.values(this.sources));
    this.bar.setAttribute('role', 'group'); this.bar.setAttribute('aria-label', 'Before and after');
    this.tags = [el('span', { className: 'tag', textContent: 'Before' }), el('span', { className: 'tag now', textContent: 'Now' })];
    this.root = el('div', { className: 'compare', hidden: true }, this.was, this.divider, ...this.tags, this.bar);
    box.append(this.root);

    const drag = (e) => { const r = box.getBoundingClientRect(); this.move((e.clientX - r.left) / r.width * 100); };
    this.divider.onpointerdown = (e) => { this.divider.setPointerCapture(e.pointerId); this.divider.focus({ preventScroll: true }); drag(e); };
    this.divider.onpointermove = (e) => { if (this.divider.hasPointerCapture(e.pointerId)) drag(e); };
    this.divider.onkeydown = (e) => {
      const to = { ArrowLeft: this.split - 4, ArrowRight: this.split + 4, ArrowDown: this.split - 4, ArrowUp: this.split + 4, Home: 0, End: 100 }[e.key];
      if (to !== undefined) { e.preventDefault(); this.move(to); }
    };
    box.addEventListener('keydown', (e) => {
      if (!this.on) return;
      if (e.key === 'Escape') this.close(true);
      if (e.target === studio.canvas) e.stopPropagation(); // the camera keeps the angle of the picture
    }, true);
    new ResizeObserver(() => { if (this.on) this.arrange(); }).observe(box);
  }

  // Called when a person comes on stage. The same person coming back keeps the first pictures.
  first(owner) {
    if (this.owner === owner) return;
    this.owner = owner;
    this.looks = {}; this.from = 'first';
    clearTimeout(this.later);
    const wait = () => { this.later = setTimeout(() => (this.studio.lively ? wait() : this.snapSome()), 1200); };
    this.todo = ANGLES.slice();
    this.keepWaiting = wait;
    wait();
  }

  // The first pictures are taken once the person has been on stage for a moment, one at a time so that nothing stutters.
  snapSome() {
    Object.assign(this.looks.first ??= {}, this.shoot(this.todo.splice(0, 1)));
    if (this.todo.length) this.later = setTimeout(() => (this.studio.lively ? this.keepWaiting() : this.snapSome()), 150);
  }

  // The rest is taken just before the first change.
  snap() {
    clearTimeout(this.later);
    if (this.owner && this.todo.length) Object.assign(this.looks.first ??= {}, this.shoot(this.todo.splice(0)));
  }

  size() { const c = this.studio.canvas; return { w: c.clientWidth, h: c.clientHeight }; }

  // Puts the camera where the person fits half the width of the stage.
  aim(view, side) {
    const { studio } = this, { w, h } = this.size(), { top, bottom } = studio.margins;
    studio.camera.aspect = Math.max(w / 2, 50) / Math.max(h - top - bottom, 100);
    studio.frame(view, SIDES[side]);
    studio.fit();
  }

  // Pictures of the present look from every view, all in one go, so nothing of it shows on the stage.
  shoot(angles = ANGLES) {
    const { studio } = this, { camera, controls, renderer, canvas } = studio, { w, h } = this.size();
    const home = { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov, view: studio.view, margins: { ...studio.margins }, ratio: renderer.getPixelRatio(), detail: renderer.hairDetail };
    let ratio = Math.min(2, Math.max(1.5, devicePixelRatio), Math.sqrt(2.6e6 / Math.max(w * h, 1)));
    const look = {};
    renderer.hairDetail = 1;
    studio.insets({ top: TOP, left: 0 });
    for (const [view, side] of angles) {
      const from = performance.now();
      this.aim(view, side);
      studio.followPerson();
      renderer.setPixelRatio(ratio);
      renderer.render(studio.scene, camera);
      const c = this.el('canvas', { width: canvas.width, height: canvas.height });
      c.getContext('2d').drawImage(canvas, 0, 0);
      const shot = look[view + side] = { picture: c, w, h, top: TOP, tall: h - TOP - studio.margins.bottom, position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
      // a packed picture takes far less memory
      c.toBlob((b) => { if (b) { shot.blob = b; shot.picture = null; } }, 'image/jpeg', 0.93);
      const took = performance.now() - from; // smaller pictures on a slow computer
      if (took > 400) ratio = Math.min(ratio, took > 1500 ? 0.75 : 1);
    }
    studio.insets({ top: 0, ...home.margins });
    camera.fov = home.fov; studio.view = home.view;
    camera.position.copy(home.position); controls.target.copy(home.target);
    studio.fit(); controls.update(); studio.aimLights();
    renderer.hairDetail = home.detail;
    renderer.setPixelRatio(home.ratio);
    renderer.render(studio.scene, camera);
    return look;
  }

  open(view, side) {
    if (this.on) return;
    this.snap();
    this.on = true;
    this.root.hidden = false;
    this.studio.controls.enabled = false;
    this.onOpen(true);
    this.view = view === 'face' ? 'face' : 'body'; this.side = side ?? 'front';
    if (this.from === 'photo' && !this.photo()) this.from = 'first';
    this.arrange();
  }

  close(again = false) {
    if (!this.on) return;
    this.on = false;
    this.root.hidden = true;
    this.studio.controls.enabled = true;
    this.studio.insets({ top: 0, left: 0 });
    this.onOpen(false);
    if (again) this.onView(this.view, this.side);
  }

  show(view, side) {
    this.view = view; this.side = side;
    if (this.from === 'photo' && (view !== 'face' || side !== 'front')) this.from = 'first'; // the photo shows the face from the front only
    this.arrange();
  }

  layout(mode) { this.mode = mode; this.arrange(); if (mode === 'split') this.divider.focus({ preventScroll: true }); }

  choose(from) {
    this.from = from;
    if (from === 'photo') { this.view = 'face'; this.side = 'front'; }
    this.arrange();
    this.onView(this.view, this.side);
  }

  set() {
    this.looks.set = this.shoot();
    this.from = 'set';
    this.arrange();
    this.say('This look is the new before.');
  }

  move(to) {
    this.split = Math.min(100, Math.max(0, to));
    const at = this.mode === 'side' ? 50 : this.split;
    this.divider.style.left = `${at}%`;
    this.divider.setAttribute('aria-valuenow', Math.round(at));
    this.was.style.clipPath = `inset(0 ${100 - at}% 0 0)`;
    this.tags[0].hidden = at < 12; this.tags[1].hidden = at > 88;
  }

  // Sets the live camera to that of the picture and draws the picture.
  arrange() {
    const { studio } = this, { w } = this.size(), side = this.mode === 'side', photo = this.photo();
    if (this.from === 'photo' && !photo) this.from = 'first';
    studio.insets({ top: TOP, left: side ? Math.round(w / 2) : 0 });
    const shot = this.from === 'photo' ? null : this.looks[this.from][this.view + this.side];
    if (shot) {
      studio.view = this.view;
      studio.camera.fov = shot.fov; studio.fit();
      studio.controls.target.copy(shot.target); studio.camera.position.copy(shot.position);
      studio.controls.maxDistance = Math.max(studio.controls.maxDistance, shot.position.distanceTo(shot.target) * 1.1);
      studio.controls.update(); studio.aimLights();
    } else this.aim('face', 'front');
    this.root.dataset.mode = this.mode;
    this.divider.tabIndex = side ? -1 : 0;
    for (const [k, b] of Object.entries(this.modes)) b.setAttribute('aria-pressed', k === this.mode);
    for (const [k, b] of Object.entries(this.sources)) { b.setAttribute('aria-pressed', k === this.from); b.hidden = k === 'photo' ? !photo : !this.looks[k]; }
    this.move(this.split);
    this.paint(this.was, Math.min(2, devicePixelRatio)).catch(console.error);
  }

  // Draws the before picture so that it lies exactly over the live view. ratio: canvas pixels for each pixel of the stage.
  async paint(canvas, ratio) {
    const mine = this.turn = (this.turn ?? 0) + 1, { studio } = this, { w, h } = this.size(), { top, bottom } = studio.margins;
    const tall = Math.max(h - top - bottom, 100), cx = this.mode === 'side' ? w / 4 : w / 2, cy = top + tall / 2;
    let image, k, x, y, flat = false;
    if (this.from === 'photo') {
      const { image: photo, points } = this.photo(), front = await landmarks(), P = this.person().points, group = this.person().group.position;
      const height = (i) => { const m = front[i]; return (P[m[0] * 3 + 1] * m[3] + P[m[1] * 3 + 1] * m[4] + P[m[2] * 3 + 1] * m[5]) * 0.1 + group.y; };
      // the face in the photo gets the size and place of the face of the twin
      const target = studio.controls.target, reach = studio.camera.position.distanceTo(target), scale = tall / (2 * Math.tan(studio.camera.fov * Math.PI / 360) * (reach - 0.06));
      const a = points[10], b = points[152];
      image = photo; flat = true;
      k = (height(10) - height(152)) * scale / Math.hypot(a[0] - b[0], a[1] - b[1]);
      x = cx - (points[234][0] + points[454][0]) / 2 * k; y = cy - ((height(10) + height(152)) / 2 - target.y) * scale - (a[1] + b[1]) / 2 * k;
    } else {
      const shot = this.looks[this.from][this.view + this.side];
      image = shot.picture ?? await createImageBitmap(shot.blob);
      const inner = image.width / shot.w; // pixels of the picture for each pixel of the stage it was made on
      k = tall / shot.tall / inner;
      x = cx - shot.w / 2 * inner * k; y = cy - (shot.top + shot.tall / 2) * inner * k;
    }
    if (canvas === this.was && mine !== this.turn) return; // a newer picture is on its way
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    const g = canvas.getContext('2d'), iw = image.width * k, ih = image.height * k;
    g.scale(ratio, ratio);
    g.imageSmoothingQuality = 'high';
    if (flat) { g.fillStyle = getComputedStyle(this.box).getPropertyValue('--deep') || '#08100d'; g.fillRect(0, 0, w, h); } else {
      // past its edges the wall and floor of the picture go on
      const pull = (sx, sy, sw, sh, dx, dy, dw, dh) => { if (dw > 0 && dh > 0) g.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh); };
      g.drawImage(image, 0, 0, image.width, image.height, 0, 0, w, h);
      pull(0, 0, 2, image.height, 0, y, x + 1, ih); pull(image.width - 2, 0, 2, image.height, x + iw - 1, y, w - x - iw + 1, ih);
      pull(0, 0, image.width, 2, x, 0, iw, y + 1); pull(0, image.height - 2, image.width, 2, x, y + ih - 1, iw, h - y - ih + 1);
    }
    g.drawImage(image, x, y, iw, ih);
    if (image !== this.photo()?.image) image.close?.();
  }

  // Both halves as one picture.
  async pair() {
    const { studio } = this, { w, h } = this.size(), live = await studio.photograph(), ratio = live.width / w;
    const before = this.el('canvas'); await this.paint(before, ratio);
    const side = this.mode === 'side', wide = Math.floor(w / 2), gap = 6;
    const out = this.el('canvas', { width: Math.round((wide * 2 + gap) * ratio), height: Math.round(h * ratio) }), g = out.getContext('2d');
    g.scale(ratio, ratio);
    g.fillStyle = '#d8b36c'; g.fillRect(0, 0, wide * 2 + gap, h);
    g.drawImage(before, (side ? 0 : w / 4) * ratio, 0, wide * ratio, h * ratio, 0, 0, wide, h);
    g.drawImage(live, (side ? w / 2 : w / 4) * ratio, 0, wide * ratio, h * ratio, wide + gap, 0, wide, h);
    g.font = '600 18px "Segoe UI", system-ui, sans-serif'; g.textBaseline = 'middle';
    for (const [text, x] of [['Before', 14], ['Now', wide + gap + 14]]) {
      const long = g.measureText(text).width + 20;
      g.fillStyle = '#0c1613d9'; g.fillRect(x, 14, long, 32);
      g.fillStyle = '#f3eee2'; g.fillText(text, x + 10, 31);
    }
    return out;
  }
}
