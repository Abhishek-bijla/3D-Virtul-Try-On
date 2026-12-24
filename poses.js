import * as THREE from 'three';

export const POSES = {
  relaxed: 'Relaxed', confident: 'Confident', hips: 'Hands on hips', wave: 'Wave', walking: 'Walking', stand: 'Arms out',
  model: 'Model, weight on one leg', namaste: 'Namaste', victory: 'Victory', flex: 'Show the muscles', thinker: 'Hand on the chin', hero: 'Superhero, fists on hips',
  crossed: 'Arms crossed', thumbs: 'Two thumbs up', point: 'Pointing at you', heart: 'Heart with the hands', attention: 'Army salute', tree: 'Yoga tree', warrior: 'Yoga warrior', neck_hand: 'Hand behind the neck', shrug: 'Shrug', bhangra_up: 'Bhangra step', stop: 'Stop', leader: 'Hands together, leader',
  heart_hand: 'Hand on the heart', dua: 'Open hands, prayer', selfie: 'Taking a selfie', behind_back: 'Hands behind the back', one_hip: 'One hand on the hip', adaab: 'Adaab', ponder: 'Arm folded, finger to the lips', peace_two: 'Two peace signs', cheer: 'Cheering', bharat: 'Bharatanatyam step',
};
// Poses known from films. Only the way of standing is copied, on the person's own twin.
export const STAR_POSES = {
  open_arms: 'Open arms, like Shah Rukh Khan', belt: 'Hands on the belt, like Salman Khan', angry: 'Hand on the hip, like Amitabh Bachchan', salute: 'Two-finger salute, like Rajinikanth',
  chin: 'Hand under the chin, like Allu Arjun', dance_point: 'Dance point, like Hrithik Roshan', dragon: 'Fighting guard, like Bruce Lee', disco: 'Disco point, like John Travolta', bow_ship: 'Front of the ship, like Titanic', landing: 'Superhero landing',
  archer: 'Drawing a bow, like Prabhas', lightning: 'Lightning point, like Usain Bolt', toes: 'On the toes, like Michael Jackson',
  ronaldo: 'Wide landing, like Cristiano Ronaldo', messi: 'Hands to the sky, like Lionel Messi',
};

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const rad = THREE.MathUtils.degToRad;
export const SIDES = [['L', 1], ['R', -1]]; // the person's left is +x

// Half the width of the trunk and upper legs at one height, leaving the arms out.
export function trunkHalfWidth(human, y, reach = 0.03) {
  const trunk = trunkMask(human);
  let half = 0;
  for (let v = 0; v < trunk.length; v++) {
    if (trunk[v] && Math.abs(human.fine[v * 3 + 1] * 0.1 - y) < reach) half = Math.max(half, Math.abs(human.fine[v * 3]) * 0.1);
  }
  // Skirts and coats push the arms out too.
  for (const { slot, mesh, rest, cloth } of human.worn.values()) {
    if (!/outfit|top|bottom|dress/.test(slot)) continue;
    const P = cloth?.moved ? rest : mesh.geometry.attributes.position.array,
      I = mesh.geometry.attributes.skinIndex.array, W = mesh.geometry.attributes.skinWeight.array;
    for (let v = 0; v < P.length / 3; v++) {
      if (Math.abs(P[v * 3 + 1] - y) > reach || Math.abs(P[v * 3]) <= half) continue;
      let a = 0;
      for (let k = 0; k < 4; k++) if (ARM.test(human.bones[I[v * 4 + k]].name)) a += W[v * 4 + k];
      if (a < 90) half = Math.abs(P[v * 3]);
    }
  }
  return half;
}
const ARM = /^(clavicle|shoulder|upperarm|lowerarm|wrist|finger)/;
const masks = new WeakMap();
function trunkMask(human) {
  let m = masks.get(human.assets);
  if (!m) {
    const arm = human.bones.map((b) => ARM.test(b.name));
    const I = human.assets.body.get('skinIndex'), W = human.assets.body.get('skinWeight');
    m = new Uint8Array(I.length / 4);
    for (let v = 0; v < m.length; v++) {
      let a = 0;
      for (let k = 0; k < 4; k++) if (arm[I[v * 4 + k]]) a += W[v * 4 + k];
      m[v] = a < 90 ? 1 : 0;
    }
    masks.set(human.assets, m);
  }
  return m;
}

// Works out one pose. Every bone rests at zero rotation, so world turns are easy to follow.
export class Rig {
  constructor(human) {
    this.h = human;
    this.i = Object.fromEntries(human.bones.map((b, i) => [b.name, i]));
    human.bones.forEach((b) => b.quaternion.identity());
  }
  rest(name) { return this.h.joints[this.i[name]].clone(); }
  world(name) {
    const chain = [];
    for (let b = this.h.bone[name]; b?.isBone; b = b.parent) chain.unshift(b);
    const q = Q(), p = V();
    for (const b of chain) { p.add(b.position.clone().applyQuaternion(q)); q.multiply(b.quaternion); }
    return { p, q };
  }
  // Turns a bone about a world axis.
  turn(name, axis, degrees) {
    const up = this.world(name).q;
    const local = V(...axis).normalize().applyQuaternion(up.invert());
    this.h.bone[name].quaternion.multiply(Q().setFromAxisAngle(local, rad(degrees)));
  }
  // Swings a bone so its child lies in the wanted direction. "share" does only part of the swing.
  aim(name, child, want, share = 1) {
    const now = this.world(child).p.sub(this.world(name).p).normalize();
    const swing = Q().slerp(Q().setFromUnitVectors(now, want.clone().normalize()), share);
    const bone = this.h.bone[name];
    const parent = bone.parent.isBone ? this.world(bone.parent.name).q : Q();
    bone.quaternion.premultiply(parent.clone().invert().multiply(swing).multiply(parent));
  }
  // Twists around the length of a limb.
  twist(name, child, degrees) {
    const axis = this.rest(child).sub(this.rest(name)).normalize();
    this.h.bone[name].quaternion.multiply(Q().setFromAxisAngle(axis, rad(degrees)));
  }
  arm(s, upper, lower) {
    // hanging arms pull the shoulders down, which gives the soft slope from the neck
    this.turn(`clavicle.${s}`, [0, 0, 1], (s === 'L' ? -9 : 9) * Math.max(0, Math.min(1, (-upper.y - 0.3) / 0.6)));
    this.aim(`clavicle.${s}`, `upperarm01.${s}`, this.blend(`clavicle.${s}`, `upperarm01.${s}`, upper), 0.08);
    this.aim(`shoulder01.${s}`, `lowerarm01.${s}`, upper, 0.14);
    this.aim(`upperarm01.${s}`, `lowerarm01.${s}`, upper);
    this.aim(`lowerarm01.${s}`, `wrist.${s}`, lower);
  }
  blend(a, b, dir) { return this.world(b).p.sub(this.world(a).p).normalize().add(V(0, dir.y * 0.5, dir.z * 0.3)); }
  // Two-joint reach: puts the wrist at a point, with the elbow leaning toward "pole".
  reach(s, target, pole) {
    const len = (a, b) => this.rest(a).distanceTo(this.rest(b));
    const A = len(`upperarm01.${s}`, `lowerarm01.${s}`), B = len(`lowerarm01.${s}`, `wrist.${s}`);
    for (let pass = 0; pass < 3; pass++) { // the shoulder moves a little as the arm turns
      const S = this.world(`upperarm01.${s}`).p;
      const to = target.clone().sub(S);
      const d = Math.min(to.length(), (A + B) * 0.998);
      to.normalize();
      const along = (A * A - B * B + d * d) / (2 * d);
      const out = Math.sqrt(Math.max(A * A - along * along, 0));
      const side = pole.clone().addScaledVector(to, -pole.dot(to)).normalize();
      const elbow = S.clone().addScaledVector(to, along).addScaledVector(side, out);
      this.aim(`upperarm01.${s}`, `lowerarm01.${s}`, elbow.sub(S));
      this.aim(`lowerarm01.${s}`, `wrist.${s}`, target.clone().sub(this.world(`lowerarm01.${s}`).p));
    }
  }
  hand(s, curl, spread = 0) {
    const sign = s === 'L' ? 1 : -1;
    const w = this.rest(`wrist.${s}`);
    const palm = this.rest(`finger2-1.${s}`).sub(w).cross(this.rest(`finger5-1.${s}`).sub(w)).normalize().multiplyScalar(-sign);
    for (let f = 1; f <= 5; f++) for (let j = 1; j <= 3; j++) {
      const name = `finger${f}-${j}.${s}`;
      const next = j < 3 ? this.rest(`finger${f}-${j + 1}.${s}`).sub(this.rest(name)) : this.rest(name).sub(this.rest(`finger${f}-${j - 1}.${s}`));
      const axis = palm.clone().cross(next).normalize();
      const amount = f === 1 ? curl * [0.15, 0.35, 0.5][j - 1] : curl * [0.75, 1.1, 0.7][j - 1] * (0.8 + 0.12 * (f - 2));
      const q = Q().setFromAxisAngle(axis, -amount);
      if (f === 1 && j === 1) { // the thumb rests beside the hand, not straight out
        const beside = this.rest(`finger3-1.${s}`).sub(w).normalize().addScaledVector(palm, 0.35).normalize();
        q.premultiply(Q().slerp(Q().setFromUnitVectors(next.clone().normalize(), beside), spread ? 0.15 : 0.5));
      }
      if (j === 1 && spread && f > 1) q.premultiply(Q().setFromAxisAngle(palm, sign * spread * (f - 3.4)));
      this.h.bone[name].quaternion.copy(q);
    }
  }
  // Lays the hand so that the fingers point one way and the palm faces another. Half of the twist is taken by the forearm.
  palm(s, fingers, face) {
    const k = s === 'L' ? 1 : -1, w = this.rest(`wrist.${s}`), basis = (f, p) => { const a = f.clone().normalize(), c = a.clone().cross(p).normalize(), b = c.clone().cross(a); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, c)); };
    const a0 = this.rest(`finger3-1.${s}`).sub(w), p0 = this.rest(`finger2-1.${s}`).sub(w).cross(this.rest(`finger5-1.${s}`).sub(w)).multiplyScalar(-k);
    const want = basis(fingers, face).multiply(basis(a0, p0).invert()), axis = w.clone().sub(this.rest(`lowerarm01.${s}`)).normalize();
    const local = () => this.world(`lowerarm02.${s}`).q.invert().multiply(want.clone()), q = local();
    let half = Math.atan2(q.x * axis.x + q.y * axis.y + q.z * axis.z, q.w); if (half > Math.PI / 2) half -= Math.PI; if (half < -Math.PI / 2) half += Math.PI;
    const t = Math.max(-1.2, Math.min(1.2, half * 2 * 0.62));
    this.h.bone[`lowerarm01.${s}`].quaternion.multiply(Q().setFromAxisAngle(axis, t * 0.4)); this.h.bone[`lowerarm02.${s}`].quaternion.multiply(Q().setFromAxisAngle(axis, t * 0.6));
    this.h.bone[`wrist.${s}`].quaternion.copy(local());
  }
  // Lets go of an arm that another pose has already placed.
  free(s) { for (const n of ['clavicle', 'shoulder01', 'upperarm01', 'lowerarm01', 'lowerarm02', 'wrist']) this.h.bone[`${n}.${s}`].quaternion.identity(); }
  // Stretches the thumb in one direction.
  thumb(s, want) { for (const j of [1, 2, 3]) this.h.bone[`finger1-${j}.${s}`].quaternion.identity(); this.aim(`finger1-1.${s}`, `finger1-2.${s}`, want, 0.7); this.aim(`finger1-2.${s}`, `finger1-3.${s}`, want); }
  // A closed hand with some fingers stretched out (2 is the pointing finger).
  fist(s, open = []) {
    this.hand(s, 1.3);
    for (const f of open) for (const j of [1, 2, 3]) this.h.bone[`finger${f}-${j}.${s}`].quaternion.identity();
  }
  // A point given from a bone, in metres for a person of 1.75 m.
  near(bone, x, y, z) { const k = this.h.height / 1.75; return this.world(bone).p.add(V(x * k, y * k, z * k)); }
  // A point beside the waist, clear of the clothes, that turns with the hips. front: how far forward, from 0 to 1.
  waist(s, front = 0, up = 0.035, off = 0.05) {
    const k = s === 'L' ? 1 : -1, H = this.h.height / 1.75, y = this.rest(`pelvis.${s}`).y + 0.055 * H, half = trunkHalfWidth(this.h, y) + off, o = this.rest('root'), w = this.world('root');
    return V(k * half * (front ? 0.62 : 1), y + up * H, front * half * 0.86 + 0.01).sub(o).applyQuaternion(w.q).add(w.p);
  }
  leg(s, thigh, shin) {
    this.aim(`upperleg01.${s}`, `lowerleg01.${s}`, thigh);
    this.aim(`lowerleg01.${s}`, `foot.${s}`, shin);
  }
  // Puts the ankle at a point with the knee leaning forward.
  step(s, ankle, forward = V(0, 0, 1)) {
    const U = `upperleg01.${s}`, L = `lowerleg01.${s}`, F = `foot.${s}`;
    const A = this.rest(U).distanceTo(this.rest(L)), B = this.rest(L).distanceTo(this.rest(F));
    const S = this.world(U).p, to = ankle.clone().sub(S), d = Math.min(to.length(), (A + B) * 0.9985);
    to.normalize();
    const along = (A * A - B * B + d * d) / (2 * d), out = Math.sqrt(Math.max(A * A - along * along, 0));
    const side = forward.clone().addScaledVector(to, -forward.dot(to)).normalize();
    const knee = S.clone().addScaledVector(to, along).addScaledVector(side, out);
    this.aim(U, L, knee.sub(S));
    this.aim(L, F, S.clone().addScaledVector(to, d).sub(this.world(L).p));
  }
  // Keeps the sole flat, turned outward a little, with an optional heel lift.
  foot(s, sign, turnOut = 0, pitch = 0) {
    const b = this.h.bone[`foot.${s}`];
    const parent = this.world(`lowerleg02.${s}`).q;
    const want = Q().setFromEuler(new THREE.Euler(rad(pitch), rad(sign * turnOut), 0, 'YXZ'));
    b.quaternion.copy(parent.invert().multiply(want));
  }
}

export const dir = (sign, out, up, forward) => V(sign * out, up, forward).normalize();

// How far the arm must hang out to clear the hips and what covers them.
export function clearance(r, s) {
  const h = r.h;
  const shoulder = r.rest(`upperarm01.${s}`);
  const arm = shoulder.distanceTo(r.rest(`lowerarm01.${s}`)) + r.rest(`lowerarm01.${s}`).distanceTo(r.rest(`wrist.${s}`));
  let out = 0.1;
  for (const t of [0.55, 0.75, 0.95, 1.08]) {
    const need = trunkHalfWidth(h, shoulder.y - arm * t) + 0.05 - Math.abs(shoulder.x) + 0.02;
    out = Math.max(out, need / (arm * t));
  }
  return Math.min(out, 0.75);
}

export const BUILD = {
  stand() {},
  relaxed(r) {
    for (const [s, k] of SIDES) {
      const c = clearance(r, s);
      r.arm(s, dir(k, c + 0.05, -1, -0.03), dir(k, c * 0.9, -1, 0.2));
      r.twist(`lowerarm02.${s}`, `wrist.${s}`, k * 18);
      r.hand(s, k > 0 ? 0.42 : 0.5);
      legsStraight(r, s, k, k > 0 ? 0.075 : 0.02, k > 0 ? 17 : 8);
    }
    // nobody stands like a ruler: a little more weight on one leg
    r.turn('spine04', [0, 0, 1], 1.2); r.turn('spine02', [0, 0, 1], -2); r.turn('spine03', [0, 1, 0], 2); r.turn('head', [1, 0, 0], 1); r.turn('head', [0, 0, 1], 1.4); r.turn('head', [0, 1, 0], -2);
  },
  confident(r) {
    for (const [s, k] of SIDES) {
      const c = clearance(r, s) + 0.1;
      r.arm(s, dir(k, c + 0.06, -1, -0.12), dir(k, c * 0.75, -1, 0.3));
      r.twist(`lowerarm02.${s}`, `wrist.${s}`, k * 22);
      r.hand(s, 0.7);
      legsStraight(r, s, k, 0.12, 14);
    }
    r.turn('spine03', [1, 0, 0], -3);
    r.turn('head', [1, 0, 0], -1);
  },
  hips(r) {
    for (const [s, k] of SIDES) {
      const y = r.rest(`pelvis.${s}`).y + 0.055 * r.h.height / 1.75;
      const target = V(k * (trunkHalfWidth(r.h, y) + 0.05), y + 0.035, 0.0);
      r.arm(s, dir(k, 0.8, -1, -0.35), dir(k, -0.5, -0.8, 0.4));
      r.reach(s, target, V(k * 1, 0, -0.55));
      r.aim(`wrist.${s}`, `finger3-1.${s}`, dir(k, -0.25, -0.62, 0.75));
      r.hand(s, 0.45);
      legsStraight(r, s, k, 0.1, 13);
    }
  },
  wave(r) {
    BUILD.relaxed(r);
    const s = 'R', k = -1;
    for (const n of ['clavicle', 'shoulder01', 'upperarm01', 'lowerarm01', 'lowerarm02', 'wrist']) r.h.bone[`${n}.${s}`].quaternion.identity();
    r.turn(`clavicle.${s}`, [0, 0, 1], k * 6);
    r.arm(s, dir(k, 1, -0.32, 0.25), dir(k, 0.32, 1, 0.3));
    faceForward(r, s);
    r.hand(s, -0.12, 0.07);
    r.turn('head', [0, 0, 1], 3);
  },
  model(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 0, 1], 3); r.turn('root', [0, 1, 0], -14);
    r.turn('spine03', [0, 0, 1], -5); r.turn('spine03', [0, 1, 0], 6); r.turn('head', [0, 1, 0], 9); r.turn('head', [0, 0, 1], 3);
    r.leg('R', dir(-1, 0.02, -1, 0.02), dir(-1, -0.02, -1, -0.06)); r.foot('R', -1, 12);
    r.leg('L', dir(1, 0.08, -1, 0.3), dir(1, 0.02, -1, -0.18)); r.foot('L', 1, 24, 6);
    const c = clearance(r, 'L');
    r.arm('L', dir(1, c + 0.04, -1, -0.02), dir(1, c * 0.8, -1, 0.22)); r.twist('lowerarm02.L', 'wrist.L', 18); r.hand('L', 0.45);
    r.reach('R', r.waist('R'), V(-1, 0, -0.55)); r.palm('R', V(0.35, -0.62, 0.7), V(0.85, 0.2, -0.3)); r.hand('R', 0.35);
  },
  namaste(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.03, 8); r.reach(s, r.near('spine02', k * 0.036, -0.01, 0.235), V(k, -0.55, 0)); r.palm(s, V(k * -0.03, 1, 0.16), V(-k, 0, 0)); r.hand(s, 0.03); }
    r.turn('head', [1, 0, 0], 9); r.turn('spine03', [1, 0, 0], 3);
  },
  victory(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.14, 14); r.arm(s, dir(k, 0.62, 0.75, 0.12), dir(k, 0.12, 1, 0.12)); r.palm(s, V(k * 0.05, 1, 0.05), V(0, 0, 1)); r.fist(s); }
    r.turn('spine03', [1, 0, 0], -5); r.turn('head', [1, 0, 0], -10);
  },
  flex(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.13, 16); r.arm(s, dir(k, 1, 0.1, 0.12), dir(k, -0.38, 1, 0.1)); r.palm(s, V(k * -0.5, 0.85, 0.05), V(k * -0.8, -0.5, 0.1)); r.fist(s); }
    r.turn('spine03', [1, 0, 0], -3); r.turn('head', [0, 1, 0], 16);
  },
  thinker(r) {
    BUILD.relaxed(r);
    const s = 'R'; for (const n of ['clavicle', 'shoulder01', 'upperarm01', 'lowerarm01', 'lowerarm02', 'wrist']) r.h.bone[`${n}.${s}`].quaternion.identity();
    r.reach(s, r.near('head', -0.03, -0.13, 0.155), V(-0.5, -1, 0.35)); r.palm(s, V(0.35, 0.9, -0.25), V(0.35, 0.3, -1)); r.fist(s, [2]);
    const o = 'L'; for (const n of ['clavicle', 'shoulder01', 'upperarm01', 'lowerarm01', 'lowerarm02', 'wrist']) r.h.bone[`${n}.${o}`].quaternion.identity();
    r.reach(o, r.near('spine03', -0.03, 0.04, 0.29), V(1, -0.5, 0.35)); r.palm(o, V(-1, 0.1, -0.12), V(0, -0.2, -1)); r.hand(o, 0.35);
    r.turn('head', [0, 0, 1], -4);
  },
  hero(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.16, 16); r.reach(s, r.waist(s, 0, 0.04, 0.085), V(k, 0, -0.35)); r.palm(s, V(k * -0.6, -0.35, 0.72), V(k * -0.7, -0.1, -0.6)); r.fist(s); }
    r.turn('spine03', [1, 0, 0], -7); r.turn('head', [1, 0, 0], 2); r.turn('head', [0, 1, 0], 12);
  },
  open_arms(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], 18); r.turn('root', [0, 0, 1], -3);
    for (const b of ['spine04', 'spine03', 'spine02']) { r.turn(b, [1, 0, 0], -5); r.turn(b, [0, 0, 1], 2); }
    r.leg('R', dir(-1, 0.1, -1, -0.12), dir(-1, 0.06, -1, -0.22)); r.foot('R', -1, 18, 4); r.leg('L', dir(1, 0.1, -1, 0.2), dir(1, 0.06, -1, 0.04)); r.foot('L', 1, 24);
    r.arm('L', dir(1, 1, -0.02, -0.02), dir(1, 1, 0.24, 0.16)); r.arm('R', dir(-1, 1, -0.1, 0.02), dir(-1, 1, 0.16, 0.18));
    for (const [s, k] of SIDES) { r.palm(s, V(k, 0.12, 0.12), V(k * 0.1, 0.55, 0.85)); r.hand(s, 0.16, 0.05); }
    r.turn('neck01', [0, 0, 1], -5); r.turn('head', [0, 0, 1], -8); r.turn('head', [1, 0, 0], -6); r.turn('head', [0, 1, 0], -10);
  },
  belt(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.15, 18); r.reach(s, r.waist(s, 1, 0.05), V(k, 0, -0.35)); r.palm(s, V(k * -0.75, -0.6, 0.12), V(k * -0.2, 0.05, -1)); r.hand(s, 0.55); }
    r.turn('spine03', [1, 0, 0], -5); r.turn('spine03', [0, 0, 1], 2); r.turn('head', [0, 1, 0], -8); r.turn('head', [0, 0, 1], -4); r.turn('head', [1, 0, 0], 2);
  },
  angry(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], 16); r.turn('root', [0, 0, 1], -2.5);
    r.leg('R', dir(-1, 0.14, -1, 0.06), dir(-1, 0.1, -1, -0.02)); r.foot('R', -1, 14); r.leg('L', dir(1, 0.18, -1, 0.14), dir(1, 0.12, -1, -0.02)); r.foot('L', 1, 24);
    r.reach('R', r.waist('R'), V(-1, 0, -0.45)); r.palm('R', V(0.3, -0.6, 0.75), V(0.85, 0.2, -0.25)); r.hand('R', 0.4);
    const c = clearance(r, 'L'); r.arm('L', dir(1, c + 0.08, -1, 0.02), dir(1, c * 0.8, -1, 0.3)); r.twist('lowerarm02.L', 'wrist.L', 20); r.hand('L', 0.8);
    r.turn('spine03', [0, 1, 0], -6); r.turn('head', [0, 1, 0], -14); r.turn('head', [1, 0, 0], 4);
  },
  salute(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], 14);
    for (const [s, k] of SIDES) legsStraight(r, s, k, 0.12, 14);
    r.turn('head', [0, 0, 1], 5); r.turn('head', [0, 1, 0], -8);
    r.reach('R', r.near('head', -0.185, 0.0, 0.12), V(-1, -0.45, 0.1)); r.palm('R', V(0.38, 0.9, -0.12), V(0.35, -0.2, 0.9)); r.fist('R', [2, 3]);
    r.reach('L', r.waist('L'), V(1, 0, -0.45)); r.palm('L', V(-0.3, -0.6, 0.75), V(-0.85, 0.2, -0.25)); r.hand('L', 0.4);
  },
  chin(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], -12);
    for (const [s, k] of SIDES) legsStraight(r, s, k, 0.11, 15);
    r.turn('spine03', [0, 0, 1], 5); r.turn('clavicle.R', [0, 0, 1], -12); r.turn('head', [0, 0, 1], 7); r.turn('head', [1, 0, 0], -5); r.turn('head', [0, 1, 0], 12);
    r.reach('R', r.near('head', -0.075, -0.115, 0.15), V(-1, 0.05, 0.3)); r.palm('R', V(0.95, 0.12, 0.05), V(0, -1, 0.12)); r.hand('R', 0.18);
    const c = clearance(r, 'L'); r.arm('L', dir(1, c + 0.1, -1, -0.04), dir(1, c * 0.8, -1, 0.25)); r.twist('lowerarm02.L', 'wrist.L', 18); r.hand('L', 0.5);
  },
  dance_point(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], 24); r.turn('root', [0, 0, 1], 5);
    r.turn('spine03', [0, 0, 1], -12); r.turn('spine03', [1, 0, 0], -4); r.turn('head', [0, 1, 0], -20); r.turn('head', [0, 0, 1], -6);
    r.leg('R', dir(-1, 0.02, -1, 0.05), dir(-1, 0.02, -1, -0.1)); r.foot('R', -1, 8); r.leg('L', dir(1, 0.42, -1, 0.35), dir(1, 0.18, -1, -0.32)); r.foot('L', 1, 30, 26); r.h.bone['toe1-1.L'].quaternion.setFromAxisAngle(V(1, 0, 0), rad(-22));
    r.arm('R', dir(-1, 0.7, 0.85, 0.1), dir(-1, 0.35, 1, 0.12)); r.palm('R', V(-0.3, 1, 0.1), V(0.2, 0, 1)); r.fist('R', [2]);
    r.arm('L', dir(1, 0.95, -0.5, -0.1), dir(1, 0.75, -0.55, 0.45)); r.palm('L', V(0.8, -0.35, 0.4), V(0, -1, 0.1)); r.hand('L', 0.1, 0.07);
  },
  dragon(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], 42);
    r.leg('L', dir(1, 0.18, -1, 0.42), dir(1, 0.06, -1, -0.28)); r.foot('L', 1, -10, 6); r.leg('R', dir(-1, 0.35, -1, -0.2), dir(-1, 0.25, -1, -0.55)); r.foot('R', -1, 30, 14);
    r.turn('spine03', [0, 1, 0], -8); r.turn('head', [0, 1, 0], -28); r.turn('head', [1, 0, 0], 5);
    r.reach('L', r.near('spine02', 0.12, 0.04, 0.44), V(0.5, -1, 0)); r.palm('L', V(-0.05, 0.75, 0.6), V(-0.8, 0.1, 0.4)); r.hand('L', 0.2);
    r.reach('R', r.near('spine02', -0.07, 0.03, 0.25), V(-0.5, -1, 0)); r.palm('R', V(0.15, 0.85, 0.4), V(0.75, 0, 0.45)); r.fist('R');
  },
  disco(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], -10);
    r.leg('L', dir(1, 0.05, -1, 0.02), dir(1, 0.02, -1, -0.03)); r.foot('L', 1, 14); r.leg('R', dir(-1, 0.3, -1, 0.1), dir(-1, 0.24, -1, -0.04)); r.foot('R', -1, 34);
    r.turn('spine03', [0, 0, 1], 9); r.turn('head', [0, 1, 0], -26); r.turn('head', [1, 0, 0], -6);
    r.arm('R', dir(-1, 0.8, 0.95, 0.08), dir(-1, 0.72, 1, 0.1)); r.palm('R', V(-0.7, 1, 0.1), V(0.5, 0.3, 0.8)); r.fist('R', [2]);
    r.reach('L', r.waist('L'), V(1, 0, -0.45)); r.palm('L', V(-0.3, -0.6, 0.75), V(-0.85, 0.2, -0.25)); r.hand('L', 0.4);
  },
  bow_ship(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [1, 0, 0], 4);
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.02, 7); r.arm(s, dir(k, 1, 0.14, -0.14), dir(k, 1, 0.12, -0.06)); r.palm(s, V(k, 0.02, 0), V(0, -0.75, 0.6)); r.hand(s, 0.06, 0.05); }
    r.turn('spine03', [1, 0, 0], -8); r.turn('head', [1, 0, 0], -12);
  },
  landing(r) {
    const H = r.h.height / 1.75; r.h.bone.root.position.copy(r.h.joints[0]).add(V(0, -0.52 * H, 0)); r.turn('root', [0, 1, 0], 24); r.turn('root', [1, 0, 0], 26);
    const g = r.h.ground, at = (s) => r.world(`upperleg01.${s}`).p;
    r.step('L', V(at('L').x + 0.12 * H, g + 0.09 * H, at('L').z + 0.3 * H), V(0.45, 0, 1).normalize()); r.foot('L', 1, 30);
    r.step('R', V(at('R').x - 0.14 * H, g + 0.16 * H, at('R').z - 0.36 * H), V(-0.6, -0.4, 1).normalize()); r.foot('R', -1, 20, 52); r.h.bone['toe1-1.R'].quaternion.setFromAxisAngle(V(1, 0, 0), rad(-46));
    r.turn('spine03', [1, 0, 0], 16); r.turn('spine03', [0, 0, 1], 6); r.turn('neck01', [1, 0, 0], -16); r.turn('head', [1, 0, 0], -30);
    settle(r, true, false);
    const S = r.world('upperarm01.R').p; r.reach('R', V(S.x - 0.02 * H, g + 0.075 * H, S.z + 0.2 * H), V(-1, 0.2, -0.5)); r.palm('R', V(-0.1, -0.35, 1), V(0, -1, -0.35)); r.hand('R', 0.1, 0.08);
    r.arm('L', dir(1, 0.9, 0.12, -0.75), dir(1, 0.75, 0.5, -0.6)); r.palm('L', V(0.6, 0.6, -0.5), V(0, -0.6, -0.6)); r.fist('L');
  },
  crossed(r) {
    for (const [s, k] of SIDES) legsStraight(r, s, k, 0.12, 15);
    r.reach('L', r.near('spine02', -0.10, 0.0, 0.225), V(0.75, -0.85, 0.1)); r.palm('L', V(-1, 0.28, -0.25), V(0, -0.2, -1)); r.hand('L', 0.3);
    r.reach('R', r.near('spine02', 0.09, -0.035, 0.265), V(-0.75, -0.85, 0.1)); r.palm('R', V(1, 0.3, -0.35), V(0, -0.2, -1)); r.hand('R', 0.35);
    r.turn('spine03', [1, 0, 0], -4); r.turn('head', [1, 0, 0], 2); r.turn('head', [0, 1, 0], -6);
  },
  thumbs(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.1, 13); r.reach(s, r.near('spine03', k * 0.2, 0.06, 0.34), V(k * 0.7, -1, -0.2)); r.palm(s, V(k * -0.35, 0.05, 1), V(-k, 0, -0.3)); r.fist(s); r.thumb(s, V(0, 1, 0)); }
    r.turn('head', [0, 0, 1], 4);
  },
  point(r) {
    BUILD.relaxed(r); r.free('R'); r.arm('R', dir(-1, 0.02, 0.08, 1), dir(-1, -0.12, 0.12, 1)); r.palm('R', V(0.1, 0.42, 1), V(0.9, -0.5, 0)); r.fist('R', [2]);
    r.turn('spine03', [0, 1, 0], 7); r.turn('head', [0, 1, 0], -5);
  },
  heart(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.06, 10); r.reach(s, r.near('spine02', k * 0.075, 0.02, 0.3), V(k, -0.7, 0)); r.palm(s, V(k * -0.42, 0.9, 0.05), V(-k * 0.75, -0.25, -0.3)); r.hand(s, 0.62); r.thumb(s, V(k * -0.55, -0.85, 0.05)); }
    r.turn('head', [0, 0, 1], 6);
  },
  attention(r) {
    for (const [s, k] of SIDES) legsStraight(r, s, k, 0.0, 14);
    const c = clearance(r, 'L'); r.arm('L', dir(1, c + 0.02, -1, 0), dir(1, c * 0.8, -1, 0.04)); r.hand('L', 0.05);
    r.reach('R', r.near('head', -0.225, 0.03, 0.115), V(-1, -0.25, 0.12)); r.palm('R', V(0.85, 0.5, -0.02), V(0.25, -0.6, 0.7)); r.hand('R', 0.02, 0.2);
    r.turn('spine03', [1, 0, 0], -4);
  },
  tree(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); const H = r.h.height / 1.75;
    r.leg('R', dir(-1, 0.0, -1, 0.02), dir(-1, -0.04, -1, -0.03)); r.foot('R', -1, 6);
    const knee = r.world('lowerleg01.R').p; r.step('L', V(knee.x + 0.1 * H, knee.y - 0.09 * H, knee.z + 0.035 * H), V(1, 0.1, 0.35)); r.h.bone['foot.L'].quaternion.identity(); r.aim('foot.L', 'toe1-1.L', V(-0.25, -1, 0.35));
    for (const [s, k] of SIDES) { r.reach(s, r.near('head', k * 0.036, 0.36, 0.03), V(k, 0.1, 0.1)); r.palm(s, V(k * -0.02, 1, 0), V(-k, 0, 0)); r.hand(s, 0.03); }
  },
  warrior(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], 12);
    r.leg('L', dir(1, 1, -0.62, 0.22), dir(1, 0.06, -1, -0.02)); r.foot('L', 1, 66); r.leg('R', dir(-1, 0.92, -1, 0), dir(-1, 0.86, -1, -0.03)); r.foot('R', -1, 16);
    for (const [s, k] of SIDES) { r.arm(s, dir(k, 1, 0.03, 0), dir(k, 1, 0.02, 0.02)); r.palm(s, V(k, 0, 0), V(0, -1, 0)); r.hand(s, 0.03, 0.02); }
    r.turn('head', [0, 1, 0], 58);
  },
  neck_hand(r) {
    BUILD.relaxed(r); r.free('R'); r.reach('R', r.near('neck01', -0.095, 0.05, -0.035), V(-1, 0.45, 0.45)); r.palm('R', V(0.75, 0.15, -0.6), V(0.5, 0, 0.85)); r.hand('R', 0.35);
    r.turn('head', [0, 0, 1], 8); r.turn('head', [1, 0, 0], 5); r.turn('head', [0, 1, 0], 10);
  },
  shrug(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.08, 14); r.arm(s, dir(k, 0.42, -1, 0.06), dir(k, 1, 0.12, 0.62)); r.turn(`clavicle.${s}`, [0, 0, 1], k * 13); r.palm(s, V(k, -0.05, 0.55), V(0, 1, 0.15)); r.hand(s, 0.22, 0.06); }
    r.turn('head', [0, 0, 1], 9);
  },
  bhangra_up(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 0, 1], -3);
    r.leg('L', dir(1, 0.06, -1, 0.06), dir(1, 0.02, -1, -0.12)); r.foot('L', 1, 20); r.leg('R', dir(-1, 0.5, -0.5, 0.95), dir(-1, -0.02, -1, -0.22)); r.foot('R', -1, 24, 20);
    for (const [s, k] of SIDES) { r.arm(s, dir(k, 1, 0.52, 0.12), dir(k, 0.32, 1, 0.12)); r.palm(s, V(k * 0.1, 1, 0.1), V(0, 0, 1)); r.fist(s, [2]); }
    r.turn('head', [0, 0, 1], 7);
  },
  stop(r) {
    BUILD.relaxed(r); r.free('L'); r.reach('L', r.near('upperarm01.L', -0.05, 0.0, 0.56), V(0.7, -1, 0)); r.palm('L', V(0, 1, 0.12), V(0, 0, 1)); r.hand('L', -0.04, 0.05); r.turn('head', [1, 0, 0], 2);
  },
  leader(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.11, 14); r.reach(s, r.near('spine03', k * 0.055, -0.02, 0.285), V(k, -0.75, -0.1)); r.palm(s, V(k * -0.35, -0.25, 1), V(-k, 0, -0.25)); r.hand(s, 0.22); }
    r.turn('spine03', [1, 0, 0], -3);
  },
  archer(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], -52);
    r.leg('L', dir(1, 0.3, -1, 0.12), dir(1, 0.24, -1, -0.04)); r.foot('L', 1, 40); r.leg('R', dir(-1, 0.3, -1, -0.02), dir(-1, 0.24, -1, -0.1)); r.foot('R', -1, 26);
    r.arm('L', V(0.85, 0.06, 0.55), V(0.85, 0.08, 0.55)); r.palm('L', V(0.75, 0.55, 0.45), V(0.45, -0.3, -0.85)); r.fist('L');
    r.reach('R', r.near('head', -0.06, -0.115, 0.12), V(-1, 0.25, -0.75)); r.palm('R', V(0.85, 0.1, 0.5), V(0.4, -0.2, -0.85)); r.fist('R');
    r.turn('head', [0, 1, 0], 92);
  },
  lightning(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 0, 1], 9);
    r.leg('R', dir(-1, 0.4, -1, 0.3), dir(-1, 0.08, -1, -0.3)); r.foot('R', -1, 34); r.leg('L', dir(1, 0.36, -1, 0.02), dir(1, 0.34, -1, -0.02)); r.foot('L', 1, 24);
    r.arm('L', dir(1, 1, 0.75, 0.05), dir(1, 1, 0.78, 0.08)); r.palm('L', V(1, 0.78, 0.05), V(0.1, -0.2, 1)); r.fist('L', [2]);
    r.reach('R', r.near('spine01', 0.02, 0.06, 0.235), V(-1, 0.35, 0)); r.palm('R', V(0.95, 0.5, 0.05), V(0, -0.2, -1)); r.fist('R', [2]);
    r.turn('head', [0, 1, 0], 38); r.turn('head', [1, 0, 0], -8);
  },
  toes(r) {
    r.h.bone.root.position.copy(r.h.joints[0]); r.turn('root', [0, 1, 0], 34); r.turn('root', [1, 0, 0], -4);
    for (const [s, k] of SIDES) { r.leg(s, dir(k, 0.05, -1, 0.42), dir(k, 0.03, -1, -0.42)); r.foot(s, k, 5, 52); r.h.bone[`toe1-1.${s}`].quaternion.setFromAxisAngle(V(1, 0, 0), rad(-48)); }
    r.arm('L', dir(1, 0.72, -0.8, 0.1), dir(1, 0.9, -0.7, 0.2)); r.hand('L', 0.05, 0.06);
    r.reach('R', r.near('head', -0.06, 0.155, 0.165), V(-1, -0.1, 0.35)); r.palm('R', V(0.85, 0.2, 0.05), V(0, -0.85, -0.35)); r.hand('R', 0.3); r.turn('head', [1, 0, 0], 14);
  },
  walking(r) {
    const c = Math.max(clearance(r, 'L'), clearance(r, 'R'));
    r.turn('root', [0, 1, 0], -5);
    r.turn('spine03', [0, 1, 0], 8);
    r.turn('head', [0, 1, 0], -3);
    // left leg forward with right arm forward
    r.leg('L', dir(1, 0.0, -1, 0.42), dir(1, 0.0, -1, 0.3));
    r.foot('L', 1, 4, -14);
    r.leg('R', dir(-1, 0.0, -1, -0.24), dir(-1, 0.0, -1, -0.62));
    r.foot('R', -1, 4, 34);
    r.h.bone['toe1-1.R'].quaternion.setFromAxisAngle(V(1, 0, 0), rad(-28));
    r.arm('R', dir(-1, c, -1, 0.38), dir(-1, c * 0.6, -1, 0.95));
    r.arm('L', dir(1, c, -1, -0.5), dir(1, c, -1, -0.12));
    for (const [s, k] of SIDES) { r.twist(`lowerarm02.${s}`, `wrist.${s}`, k * 15); r.hand(s, 0.6); }
  },
  heart_hand(r) {
    BUILD.relaxed(r); r.free('R'); r.reach('R', r.near('spine02', -0.03, 0.12, 0.2), V(-0.9, -0.8, 0)); r.palm('R', V(1, 0.45, 0.02), V(0.1, 0.05, -1)); r.hand('R', 0.1, 0.03); r.turn('head', [1, 0, 0], 5);
  },
  dua(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.05, 10); r.reach(s, r.near('spine02', k * 0.085, 0.1, 0.36), V(k * 0.7, -1, -0.1)); r.palm(s, V(k * -0.12, 1, 0.42), V(k * -0.1, 0.42, -1)); r.hand(s, 0.18); }
    r.turn('head', [1, 0, 0], 9);
  },
  selfie(r) {
    BUILD.relaxed(r); r.free('R'); r.arm('R', dir(-1, 0.42, 0.1, 1), dir(-1, 0.3, 0.42, 1)); r.palm('R', V(-0.1, 1, 0.25), V(0.3, 0.2, -1)); r.hand('R', 0.75);
    r.turn('spine03', [0, 1, 0], -7); r.turn('head', [0, 0, 1], 8); r.turn('head', [1, 0, 0], -4);
  },
  behind_back(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.09, 13); r.reach(s, r.near('spine05', k * 0.05, 0.0, -0.24), V(k, -0.1, -0.55)); r.palm(s, V(-k, -0.35, -0.1), V(0, -0.1, k > 0 ? 1 : -1)); r.hand(s, 0.4); }
    r.turn('spine03', [1, 0, 0], -4);
  },
  one_hip(r) {
    BUILD.relaxed(r); r.free('L'); r.reach('L', r.waist('L'), V(1, 0, -0.45)); r.palm('L', V(-0.3, -0.6, 0.75), V(-0.85, 0.2, -0.25)); r.hand('L', 0.4);
    r.turn('spine03', [0, 0, 1], -4); r.turn('head', [0, 0, 1], 6); r.turn('head', [0, 1, 0], 8);
  },
  adaab(r) {
    BUILD.relaxed(r); r.free('R'); r.reach('R', r.near('head', -0.055, -0.19, 0.25), V(-0.9, -0.9, 0)); r.palm('R', V(0.3, 1, 0.0), V(0.1, 0.1, -1)); r.hand('R', 0.12, 0.03); r.turn('spine03', [1, 0, 0], 7); r.turn('head', [1, 0, 0], 8);
  },
  ponder(r) {
    for (const [s, k] of SIDES) legsStraight(r, s, k, 0.08, 14);
    r.reach('L', r.near('spine02', -0.1, -0.03, 0.235), V(0.8, -0.8, 0.1)); r.palm('L', V(-1, 0.15, -0.2), V(0, -0.2, -1)); r.hand('L', 0.3);
    r.reach('R', r.near('head', -0.03, -0.17, 0.165), V(-0.45, -1, 0.35)); r.palm('R', V(0.12, 0.95, -0.2), V(0.25, 0.1, -1)); r.fist('R', [2]);
    r.turn('head', [0, 1, 0], 10); r.turn('head', [1, 0, 0], 3);
  },
  peace_two(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.08, 14); r.reach(s, r.near('head', k * 0.225, -0.06, 0.13), V(k * 0.8, -1, 0)); r.palm(s, V(k * 0.12, 1, 0.05), V(0, 0, 1)); r.fist(s, [2, 3]); }
    r.turn('head', [0, 0, 1], 7);
  },
  cheer(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.16, 16); r.arm(s, dir(k, 0.75, 0.95, 0.1), dir(k, 0.22, 1, 0.12)); r.palm(s, V(k * 0.05, 1, 0), V(0, 0, 1)); r.fist(s); }
    r.turn('spine03', [1, 0, 0], -6); r.turn('head', [1, 0, 0], -8);
  },
  bharat(r) {
    r.h.bone.root.position.copy(r.h.joints[0]);
    for (const [s, k] of SIDES) { r.leg(s, dir(k, 0.62, -0.88, 0.2), dir(k, -0.16, -1, -0.12)); r.foot(s, k, 62); r.reach(s, r.near('spine03', k * 0.11, 0.05, 0.27), V(k, 0.15, 0)); r.palm(s, V(-k, 0.05, 0.1), V(0, -1, 0.1)); r.hand(s, 0.04); }
    r.free('L'); r.arm('L', dir(1, 1, 0.08, 0.15), dir(1, 1, 0.06, 0.1)); r.palm('L', V(1, 0.1, 0.1), V(0.1, -0.3, 1)); r.hand('L', 0.03);
    r.turn('head', [0, 1, 0], 32); r.turn('head', [0, 0, 1], -5);
  },
  ronaldo(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.34, 26); r.arm(s, dir(k, 0.62, -1, -0.3), dir(k, 0.52, -1, -0.36)); r.palm(s, V(k * 0.4, -1, -0.3), V(-k * 0.5, 0, 1)); r.hand(s, 0.08, 0.1); }
    r.turn('spine03', [1, 0, 0], -9); r.turn('head', [1, 0, 0], -7);
  },
  messi(r) {
    for (const [s, k] of SIDES) { legsStraight(r, s, k, 0.05, 10); r.arm(s, dir(k, 0.42, 1, 0.16), dir(k, 0.16, 1, 0.06)); r.palm(s, V(0, 1, 0), V(-k * 0.3, 0, 1)); r.fist(s, [2]); }
    r.turn('spine03', [1, 0, 0], -5); r.turn('head', [1, 0, 0], -20);
  },
};
function legsStraight(r, s, k, apart, turnOut) {
  const hip = r.rest(`upperleg01.${s}`), foot = r.rest(`foot.${s}`);
  const down = foot.clone().sub(hip);
  const spread = dir(k, apart, down.y / Math.abs(down.y), 0);
  const size = down.length();
  const keep = V(down.x / size, down.y / size, 0.01);
  const want = keep.clone().lerp(spread, 0.9);
  r.leg(s, want.clone().add(V(0, 0, 0.035)), want.clone().add(V(0, 0, -0.045)));
  r.foot(s, k, turnOut);
}
// Turns the raised hand so the palm looks at the camera.
function faceForward(r, s) {
  const k = s === 'L' ? 1 : -1;
  const palm = () => {
    const w = r.world(`wrist.${s}`).p;
    return r.world(`finger2-1.${s}`).p.sub(w).cross(r.world(`finger5-1.${s}`).p.sub(w)).normalize().multiplyScalar(-k);
  };
  const axis = r.world(`wrist.${s}`).p.sub(r.world(`lowerarm01.${s}`).p).normalize();
  const flat = palm().addScaledVector(axis, -palm().dot(axis)).normalize();
  const goal = V(0, 0, 1).addScaledVector(axis, -axis.z).normalize();
  const angle = Math.atan2(flat.clone().cross(goal).dot(axis), flat.dot(goal));
  for (const b of ['lowerarm02', 'wrist']) {
    const up = r.world(`${b}.${s}`).q.invert();
    r.h.bone[`${b}.${s}`].quaternion.multiply(Q().setFromAxisAngle(axis.clone().applyQuaternion(up), angle / 2));
  }
}

const OWN = new Set(['model', 'open_arms', 'angry', 'salute', 'chin', 'dance_point', 'dragon', 'disco', 'bow_ship', 'landing', 'tree', 'warrior', 'bhangra_up', 'archer', 'lightning', 'toes']); // these move the hips themselves
const FEET = /^(foot|toe1-1)/;
const soles = new WeakMap();
// Shifts the whole body so the lowest part of a foot meets the floor again.
// How much room a pose takes, in metres from the middle of the floor: { x0, x1, y1, z0, z1 }.
export function extent(human, box = { x0: 0, x1: 0, y1: 0, z0: 0, z1: 0 }) {
  human.group.updateMatrixWorld(true);
  for (const b of human.bones) {
    const e = b.matrixWorld.elements;
    box.x0 = Math.min(box.x0, e[12]); box.x1 = Math.max(box.x1, e[12]); box.y1 = Math.max(box.y1, e[13]); box.z0 = Math.min(box.z0, e[14]); box.z1 = Math.max(box.z1, e[14]);
  }
  return box;
}

export function settle(r, here = false, head = true, floor = true) {
  // The head is held as in the front photo.
  const lift = r.h.headLift ?? 5;
  if (head) { r.turn('neck02', [1, 0, 0], -lift * 0.35); r.turn('head', [1, 0, 0], -lift * 0.65); }
  if (!floor) return;
  const h = r.h, root = h.bone.root;
  if (!here) root.position.copy(h.joints[0]);
  h.group.updateMatrixWorld(true);
  h.skeleton.update();
  const I = h.assets.body.get('skinIndex');
  const feet = h.bones.map((b) => FEET.test(b.name));
  const inverse = h.group.matrixWorld.clone().invert();
  const M = h.bones.map((b, i) => (feet[i] ? inverse.clone().multiply(b.matrixWorld).multiply(h.skeleton.boneInverses[i]) : null));
  let low = Infinity;
  const p = V();
  let mine = soles.get(h.assets);
  if (!mine) { mine = []; for (let v = 0; v < I.length / 4; v++) if (feet[I[v * 4]]) mine.push(v); soles.set(h.assets, mine); }
  for (const v of mine) {
    if (h.tuck && v >= h.tuck.length) break; // in shoes the full foot counts, not the skin inside them
    const b = I[v * 4];
    low = Math.min(low, p.fromArray(h.tuck ? h.points : h.fine, v * 3).multiplyScalar(0.1).applyMatrix4(M[b]).y);
  }
  if (Number.isFinite(low)) root.position.y += h.ground + (h.stance?.lift ?? 0) * 0.1 - low;
}

export function applyPose(human, id = 'relaxed') {
  const build = BUILD[id];
  if (!build) throw new Error(`Unknown pose ${id}`);
  human.poseId = id;
  human.motion?.stop();
  human.pose = () => {
    const r = new Rig(human);
    human.bone.root.position.copy(human.joints[0]);
    build(r);
    settle(r, OWN.has(id));
    human.poseBase = human.bones.map((b) => b.quaternion.clone());
    human.group.updateMatrixWorld(true);
  };
  if (human.joints) human.pose();
}

// Small, slow movements on top of the pose, so the person looks alive.
export function animate(human, seconds, { breathe = true, sway = true, blink = true, look = true, feel = true, base = human.poseBase } = {}) {
  if (!base) return;
  const index = human.boneIndex ??= Object.fromEntries(human.bones.map((b, i) => [b.name, i]));
  const add = (name, x, y, z) => {
    human.bone[name].quaternion.copy(base[index[name]]).multiply(Q().setFromEuler(new THREE.Euler(rad(x), rad(y), rad(z))));
  };
  const t = seconds;
  const b = breathe ? Math.sin(t * 1.55) : 0;
  const s = sway ? Math.sin(t * 0.43) * 0.6 + Math.sin(t * 0.27 + 1) * 0.4 : 0;
  add('spine03', -0.45 * b, 0, 0.45 * s);
  add('spine01', -0.55 * b, 0.4 * s, -0.25 * s);
  for (const [side, k] of SIDES) add(`clavicle.${side}`, 0, 0, 0.7 * k * b);
  add('neck02', 0.5 * b, 0, 0);
  const wave = human.poseId === 'wave' && sway;
  if (wave) add('lowerarm01.R', 0, 0, 9 * Math.sin(t * 5));
  add('head', sway ? 0.7 * Math.sin(t * 0.37) : 0, sway ? 1.6 * Math.sin(t * 0.23 + 0.6) : 0, 0.5 * s);
  if (look) {
    // The eyes jump between nearby points and rest there.
    const beat = Math.floor(t / 1.9);
    const r = (n) => { const x = Math.sin((beat + n) * 91.7) * 43758.5453; return x - Math.floor(x) - 0.5; };
    for (const [side] of SIDES) add(`eye.${side}`, r(3) * 2.4, r(1) * 5, 0);
  }
  if (feel) {
    // The face is never quite still: the mouth corners, brows and cheeks drift, and now and then a small smile comes and goes.
    const drift = 0.5 * Math.sin(t * 0.71 + 2) + 0.5 * Math.sin(t * 1.13), slot = Math.floor(t / 11), u = (t % 11) / 11;
    const warm = (slot % 2 ? 0.2 : 0.09) * Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.25) / 0.5))) ** 2;
    const lift = (slot % 3 === 1 ? 0.75 : 0.25) * Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.55) / 0.16))) ** 2;
    human.morph('smile', (human.smile ?? 0) + 0.035 * drift + warm);
    human.morph('brow', lift + 0.12 * Math.sin(t * 0.53));
  }
  if (blink) {
    const gap = 4.3, slot = Math.floor(t / gap);
    const at = (Math.sin(slot * 12.9898) * 43758.5453 % 1 + 1) % 1 * (gap - 0.4);
    const p = (t % gap - at) / 0.24;
    human.morph('blink', p > 0 && p < 1 ? Math.sin(Math.PI * p) ** 0.7 : 0);
  }
}
