// Soft things on the head: hair that swings and settles, and cheeks that give a little.
//
// Two damped springs hang on the head. Their stretch and twist go to the hair and skin shaders as a handful of
// numbers, so thousands of hairs move for almost no work. Long hair also rests on the body, which cloth.js does.
import * as THREE from 'three';
import { SWAY } from './hairlook.js';
import { GIVE } from './look.js';

const V = () => new THREE.Vector3();

class Spring {
  constructor(hertz, damping, most) { this.k = (hertz * 2 * Math.PI) ** 2; this.c = 2 * damping * Math.sqrt(this.k); this.most = most; this.x = V(); this.v = V(); }
  step(push, dt) {
    this.v.addScaledVector(push, dt).addScaledVector(this.x, -this.k * dt).multiplyScalar(Math.exp(-this.c * dt));
    this.x.addScaledVector(this.v, dt);
    const l = this.x.length(); if (l > this.most) { this.x.multiplyScalar(this.most / l); this.v.multiplyScalar(0.7); }
  }
  rest() { this.x.set(0, 0, 0); this.v.set(0, 0, 0); }
}

export class Soft {
  constructor(human) {
    this.human = human; this.time = 0;
    this.hair = new Spring(1.9, 0.2, 0.05); this.twist = new Spring(1.5, 0.2, 0.7); this.skin = new Spring(5.5, 0.2, 0.006);
    this.at = V(); this.was = V(); this.speed = V(); this.speedWas = V(); this.turn = new THREE.Quaternion(); this.turnWas = new THREE.Quaternion(); this.spinWas = V();
  }

  reset() {
    for (const s of [this.hair, this.twist, this.skin]) s.rest();
    this.ready = false; this.level = null; this.write([0, 0, 0]);
  }

  // A push, in metres a second, for example when a finger swings the person round.
  impulse(x, y, z) { this.hair.v.add({ x, y, z }); this.skin.v.add({ x: x * 0.15, y: y * 0.15, z: z * 0.15 }); }

  // air is the wind in metres a second.
  step(dt, air = [0, 0, 0]) {
    const head = this.human.bone?.head;
    if (!head || !(dt > 0)) return;
    if (dt > 0.2) { this.reset(); return; }
    this.time += dt;
    head.updateWorldMatrix(true, false);
    head.getWorldQuaternion(this.turn); this.at.set(0, 0.12, 0).applyMatrix4(head.matrixWorld);
    if (!this.ready) { this.ready = true; this.was.copy(this.at); this.turnWas.copy(this.turn); this.speedWas.set(0, 0, 0); this.spinWas.set(0, 0, 0); }
    const back = this.turn.clone().invert();
    this.speed.copy(this.at).sub(this.was).divideScalar(dt);
    const pull = this.speed.clone().sub(this.speedWas).divideScalar(-dt).clampLength(0, 30).applyQuaternion(back);
    const q = this.turn.clone().multiply(this.turnWas.clone().invert()); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const spin = new THREE.Vector3(q.x, q.y, q.z).multiplyScalar(2 / dt), pullSpin = spin.clone().sub(this.spinWas).divideScalar(-dt).clampLength(0, 160).multiplyScalar(1.5).applyQuaternion(back);
    this.was.copy(this.at); this.turnWas.copy(this.turn); this.speedWas.copy(this.speed); this.spinWas.copy(spin);
    const t = this.time, wind = new THREE.Vector3(...air).multiplyScalar(0.75 + 0.35 * Math.sin(t * 2.1) + 0.2 * Math.sin(t * 5.3 + 1)).applyQuaternion(back);
    const hang = new THREE.Vector3(0, -1, 0).applyQuaternion(back);
    const tilt = hang.clone().sub(this.level ??= hang.clone()).multiplyScalar(5); // a tilted head lets the hair fall to the side
    const force = pull.clone().multiplyScalar(0.9).add(wind).add(tilt), n = Math.ceil(dt / 0.009), h = dt / n;
    for (let i = 0; i < n; i++) { this.hair.step(force, h); this.twist.step(pullSpin, h); this.skin.step(pull, h); }
    this.write(wind.toArray());
  }

  write(wind) {
    const { joints, bones } = this.human;
    SWAY.sway.value.copy(this.hair.x); SWAY.spin.value.copy(this.twist.x); SWAY.air.value.set(...wind, this.time % 1000);
    this.index ??= bones.findIndex((b) => b.name === 'head');
    if (joints) SWAY.pivot.value.copy(joints[this.index]);
    GIVE.value.copy(this.skin.x);
  }
}
