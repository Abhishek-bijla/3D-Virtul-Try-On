// Whole-body movement: standing, walking, turning, waving and dancing, worked out for each person's own size.
import * as THREE from 'three';
import { calm } from './expression.js';
import { Rig, SIDES, extent, dir, clearance, settle, animate } from './poses.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2, { sin, cos, max, min, abs, PI } = Math;
const rad = PI / 180;
const ease = (x) => { const t = min(1, max(0, x)); return t * t * (3 - 2 * t); };
const bump = (x, c, w) => { const d = abs(((x - c + 1.5) % 1) - 0.5) / w; return d < 1 ? 0.5 + 0.5 * cos(PI * d) : 0; };

// Moves the hips, leaving the feet to be placed afterwards.
function hips(r, { x = 0, down = 0, z = 0, yaw = 0, roll = 0, tilt = 0 }) {
  const root = r.h.bone.root, k = r.h.height / 1.75;
  root.position.copy(r.h.joints[0]).add(V(x * k, -down * k, z * k));
  r.turn('root', [0, 1, 0], yaw); r.turn('root', [0, 0, 1], roll); r.turn('root', [1, 0, 0], tilt);
}
// The chest and head turn against the hips, so the eyes stay level and ahead.
function upper(r, { yaw = 0, roll = 0, tilt = 0, headYaw = 0, headTilt = 0, headRoll = 0 }) {
  for (const b of ['spine04', 'spine03', 'spine02']) { r.turn(b, [0, 1, 0], yaw / 3); r.turn(b, [0, 0, 1], roll / 3); r.turn(b, [1, 0, 0], tilt / 3); }
  r.turn('neck01', [0, 1, 0], headYaw / 2); r.turn('head', [0, 1, 0], headYaw / 2);
  r.turn('head', [0, 0, 1], headRoll); r.turn('head', [1, 0, 0], headTilt);
}
// Places a foot: x and z in metres for a 1.75 m person, height of the heel or toe above the floor, and pitch in degrees (heel up is positive).
function foot(r, s, k, { x, z = 0, up = 0, pitch = 0, out = 7, yaw = 0 }) {
  const size = r.h.height / 1.75, rest = r.rest(`foot.${s}`), ball = r.rest(`toe1-1.${s}`);
  const reach = pitch > 0 ? abs(ball.z - rest.z) : 0.045 * size, a = pitch * rad;
  const h = rest.y - r.h.ground;
  // turning about the ball of the foot (heel up) or the heel (toes up) also moves the ankle
  const y = r.h.ground + (pitch > 0 ? h * cos(a) + reach * sin(a) : h * cos(a) + reach * sin(-a)) + up * size;
  const dz = pitch > 0 ? reach * (1 - cos(a)) + h * sin(a) * 0.9 : h * sin(a);
  const ankle = V(k * x * size, y, z * size + rest.z + dz), turn = V(k * sin(out * rad) * 0.5, 0, 1).normalize();
  if (yaw) { const axis = V(0, 1, 0); const mid = V(0, 0, r.h.joints[0].z); ankle.sub(mid).applyAxisAngle(axis, yaw * rad).add(mid); turn.applyAxisAngle(axis, yaw * rad); }
  r.step(s, ankle, turn);
  r.foot(s, k, out + k * yaw, pitch);
  if (pitch > 4) r.h.bone[`toe1-1.${s}`].quaternion.setFromAxisAngle(V(1, 0, 0), -a * 0.85);
}

function walker({ time, stride, width, drop, sway, twist, swing, elbow, lift, chest, out }) {
  return { time, frames: 40, make(r, u, c) {
    const a = u * TAU; // the left heel lands at u = 0
    hips(r, { x: sway * 0.02 * sin(a - 0.5) , down: drop + 0.012 * cos(2 * a - 0.3), yaw: twist * -cos(a), roll: sway * -1.9 * sin(a - 0.35), tilt: 1.5 });
    upper(r, { yaw: twist * 1.9 * cos(a), roll: sway * 2.3 * sin(a - 0.35), tilt: chest, headYaw: -twist * 0.9 * cos(a), headTilt: -chest - 1.5 + 0.8 * cos(2 * a), headRoll: -0.4 * sway * sin(a) });
    for (const [s, k] of SIDES) {
      const p = (u + (k < 0 ? 0.5 : 0)) % 1, stand = 0.6;
      let z, up = 0, pitch;
      if (p < stand) {
        const q = p / stand; z = stride * (0.5 - q);
        pitch = q < 0.2 ? -15 * (1 - ease(q / 0.2)) : q > 0.6 ? 34 * ease((q - 0.6) / 0.4) : 0;
      } else {
        const q = (p - stand) / (1 - stand);
        z = stride * (-0.5 + (q - 0.12 * sin(TAU * q)));
        up = lift * sin(PI * q) ** 1.5; pitch = q < 0.45 ? 34 + 14 * sin(PI * q / 0.45) * 0.6 - 34 * ease(q / 0.45) : -15 * ease((q - 0.45) / 0.5);
      }
      foot(r, s, k, { x: width, z, up, pitch, out });
      const w = -cos(TAU * (p - 0.04)) * swing; // each arm swings against its own leg
      const back = min(0, w), ahead = max(0, w);
      r.arm(s, dir(k, c, -1, w * 0.75 - 0.04), dir(k, c * (0.95 - ahead * 0.7), -1, elbow + ahead * 1.0 + back * 0.35));
      r.twist(`lowerarm02.${s}`, `wrist.${s}`, k * 16);
      r.hand(s, 0.5);
    }
  } };
}

// The bar for pull-ups hangs a little above the reach of the person.
export const barHeight = (human) => human.ground + human.height * 1.27;

export function pullUpBar(human) {
  const H = human.height / 1.75, y = human.height * 1.27, steel = new THREE.MeshStandardMaterial({ color: '#8d9296', metalness: 0.9, roughness: 0.32 }), paint = new THREE.MeshStandardMaterial({ color: '#23282a', metalness: 0.4, roughness: 0.5 });
  const frame = new THREE.Group(), tube = (r, l, m, x, h, z, turn) => { const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 20), m); t.position.set(x, h, z); if (turn) t.rotation.z = Math.PI / 2; t.castShadow = t.receiveShadow = true; frame.add(t); };
  tube(0.016 * H, 1.3 * H, steel, 0, y, 0, true);
  for (const k of [-1, 1]) { tube(0.03 * H, y + 0.06 * H, paint, k * 0.65 * H, (y + 0.06 * H) / 2, 0); const f = new THREE.Mesh(new THREE.BoxGeometry(0.07 * H, 0.04 * H, 0.9 * H), paint); f.position.set(k * 0.65 * H, 0.02 * H, 0); f.castShadow = f.receiveShadow = true; frame.add(f); }
  return frame;
}

const CLIPS = {
  idle: { name: 'Standing', time: 9, frames: 36, make(r, u, c) {
    const a = u * TAU, side = Math.tanh(2.2 * sin(a)) / 0.976; // rests on one leg, then the other
    hips(r, { x: 0.026 * side, down: 0.012 + 0.004 * abs(side), roll: 1.9 * side, yaw: -2.2 * side });
    upper(r, { yaw: 2.4 * side, roll: -2.6 * side, tilt: -0.6, headYaw: 5 * sin(a + 1.1) + 2 * sin(2 * a), headTilt: 0.8 * sin(2 * a + 0.4), headRoll: 0.8 * side });
    for (const [s, k] of SIDES) {
      const ease1 = max(0, -k * side); // the unloaded knee relaxes
      foot(r, s, k, { x: 0.088, z: 0.02 * ease1 + (k > 0 ? 0.02 : -0.01), out: k > 0 ? 15 : 9 });
      r.arm(s, dir(k, c + 0.05, -1, -0.02 + 0.02 * sin(a + k)), dir(k, c * 0.9, -1, 0.2 + 0.03 * sin(a + 2 * k)));
      r.twist(`lowerarm02.${s}`, `wrist.${s}`, k * 18); r.hand(s, 0.42 + 0.05 * sin(2 * a + k));
    }
  } },
  walk: { name: 'Walk', ...walker({ time: 1.12, stride: 0.58, width: 0.072, drop: 0.028, sway: 1, twist: 4.5, swing: 0.5, elbow: 0.16, lift: 0.035, chest: 0.5, out: 6 }) },
  catwalk: { name: 'Catwalk', ...walker({ time: 1.18, stride: 0.7, width: 0.022, drop: 0.036, sway: 2.3, twist: 7.5, swing: 0.36, elbow: 0.07, lift: 0.045, chest: -3.5, out: 3 }) },
  turn: { name: 'Slow turn', time: 5.2, frames: 104, make(r, u, c) {
    // eight small steps round, feet one after the other
    const steps = 8, at = (x) => { const q = x * steps, i = Math.floor(q); return (i + ease((q - i - 0.18) / 0.6)) / steps * 360; };
    const w = sin(u * steps * PI);
    hips(r, { x: 0, down: 0.02 + 0.006 * cos(u * steps * TAU), yaw: u * 360, roll: 1.2 * w });
    upper(r, { yaw: 3, roll: -1.5 * w, headYaw: 6 });
    for (const [s, k] of SIDES) {
      const mine = (x) => at(min(1, max(0, x + (k > 0 ? 0.03 : -0.03)))), q = (u + (k > 0 ? 0.03 : -0.03)) * steps, f = q - Math.floor(q), up = f > 0.18 && f < 0.78 ? sin(PI * (f - 0.18) / 0.6) : 0;
      foot(r, s, k, { x: 0.095, yaw: mine(u), up: 0.028 * up, pitch: 12 * up, out: 8 });
      const d = dir(k, c + 0.08, -1, 0.02 - 0.05 * w * k), e = dir(k, c, -1, 0.24), Y = V(0, 1, 0);
      r.arm(s, d.applyAxisAngle(Y, u * TAU), e.applyAxisAngle(Y, u * TAU)); r.hand(s, 0.45);
    }
  } },
  twirl: { name: 'Twirl', time: 4.4, frames: 132, make(r, u, c) {
    // wind up, spin once on the ball of the foot, land and let the clothes swing round
    const t = u * 4.4, ready = ease(t / 0.45) * (1 - ease((t - 0.45) / 0.35)), spin = ease((t - 0.4) / 1.55), air = ease((t - 0.45) / 0.35) * (1 - ease((t - 1.65) / 0.45));
    const yaw = spin * 360 - 22 * ready, Y = V(0, 1, 0), a = yaw * rad, after = ease((t - 1.9) / 0.3) * (1 - ease((t - 2.4) / 1));
    hips(r, { down: 0.018 + 0.05 * ready - 0.05 * air + 0.02 * after, yaw });
    upper(r, { yaw: -10 * ready + 8 * air + 5 * after, headYaw: 14 * ready - 10 * air, tilt: -2 * air });
    for (const [s, k] of SIDES) {
      const free = k > 0;
      foot(r, s, k, { x: free ? 0.09 - 0.05 * air : 0.09 - 0.07 * air, z: free ? -0.05 * air : 0, yaw, up: free ? 0.09 * air : 0, pitch: free ? 40 * air : 26 * air, out: 8 });
      const lift = 0.95 * air;
      r.arm(s, dir(k, c + 0.06 + lift * 1.1, -1 + lift * 0.5, 0.05 + 0.2 * air).applyAxisAngle(Y, a), dir(k, c + lift * 1.0, -1 + lift * 0.72, 0.22 + 0.25 * air).applyAxisAngle(Y, a));
      r.hand(s, 0.42 - 0.25 * air);
    }
  } },
  wave: { name: 'Wave', time: 5, frames: 80, make(r, u, c) {
    const t = u * 5, on = ease(t / 0.7) * (1 - ease((t - 3.4) / 0.8)), beat = sin((t - 0.5) * TAU * 1.35) * on;
    hips(r, { x: 0.014 * on, down: 0.012, roll: 1.1 * on });
    upper(r, { roll: -1.8 * on, headYaw: -3 * on, headRoll: 3.5 * on, headTilt: -1.5 * on });
    for (const [s, k] of SIDES) {
      foot(r, s, k, { x: 0.1, out: 10 });
      const down = [dir(k, c + 0.05, -1, -0.03), dir(k, c * 0.9, -1, 0.2)];
      if (k < 0) {
        const up = [dir(k, 1, -0.32, 0.25), dir(k, 0.32 + 0.42 * beat, 1, 0.3)];
        // the arm comes up in front, not through the body
        const mid = [dir(k, 0.75, -0.75, 0.35), dir(k, 0.5, 0.1, 0.95)], mix = (i) => (on < 0.5 ? down[i].clone().lerp(mid[i], on * 2) : mid[i].clone().lerp(up[i], on * 2 - 1)).normalize();
        r.arm(s, mix(0), mix(1)); r.twist(`lowerarm02.${s}`, `wrist.${s}`, k * 18 * (1 - on) - k * -48 * on); r.hand(s, 0.42 - 0.5 * on, 0.06 * on);
      } else { r.arm(s, ...down); r.twist(`lowerarm02.${s}`, `wrist.${s}`, k * 18); r.hand(s, 0.42); }
    }
  } },
  // ---- exercise
  pushup: { name: 'Push-ups', time: 2.6, frames: 52, own: true, angle: 0.3, make(r, u) {
    const H = r.h.height / 1.75, g = r.h.ground, low = 0.5 - 0.5 * cos(u * TAU), d = ease(low), lean = 19.5 - 14.5 * d;
    const lie = (z) => { r.h.bone.root.position.copy(r.h.joints[0]); r.h.bone.root.quaternion.identity(); r.turn('root', [1, 0, 0], 90 - lean); r.turn('root', [0, 1, 0], 90); r.h.bone.root.position.z += z; };
    lie(0);
    for (const [s, k] of SIDES) { r.foot(s, k, k * 90, 72); r.h.bone[`toe1-1.${s}`].quaternion.setFromAxisAngle(V(1, 0, 0), -66 * rad); }
    // the toes stay where they are on the floor
    const toe = r.world('toe1-1.L').p.add(r.world('toe1-1.R').p).multiplyScalar(0.5), rt = r.h.bone.root.position;
    rt.x += -0.88 * H - toe.x; rt.z += -toe.z; rt.y += g + 0.035 * H - toe.y;
    upper(r, { tilt: 0 }); r.turn('neck01', [0, 0, 1], 12); r.turn('head', [0, 0, 1], 20 - 6 * d);
    for (const [s, k] of SIDES) { r.reach(s, V(0.5 * H, g + 0.075 * H, -k * 0.27 * H), V(-1, 0.35, -k * 0.75)); r.palm(s, V(1, -0.32, k * 0.1), V(-0.3, -1, 0)); r.hand(s, 0.02, 0.07); }
  } },
  pullup: { name: 'Pull-ups', time: 3.4, frames: 68, own: true, angle: 0.5, bar: true, make(r, u) {
    const H = r.h.height / 1.75, g = r.h.ground, d = ease(0.5 - 0.5 * cos(u * TAU)), sway = sin(u * TAU);
    const y = barHeight(r.h), wide = 0.3 * H, arm = r.rest('upperarm01.L').distanceTo(r.rest('lowerarm01.L')) + r.rest('lowerarm01.L').distanceTo(r.rest('wrist.L'));
    const root = r.h.bone.root.position; root.copy(r.h.joints[0]); r.turn('root', [1, 0, 0], -3 - 7 * d);
    for (const [s, k] of SIDES) { r.turn(`clavicle.${s}`, [0, 0, 1], k * (16 - 14 * d)); }
    const S = r.world('upperarm01.L').p, hang = Math.sqrt((arm * 0.985) ** 2 - (wide - abs(S.x)) ** 2);
    root.y += y - 0.07 * H - S.y - hang + d * (hang - 0.02 * H); root.z += -0.02 * H - S.z - 0.13 * H * d + 0.02 * sway;
    r.turn('head', [1, 0, 0], -12 + 10 * d);
    for (const [s, k] of SIDES) {
      r.leg(s, dir(k, 0.0, -1, 0.10 + 0.05 * d), dir(k, k > 0 ? -0.14 : -0.02, -1, k > 0 ? -0.75 : -0.6)); r.foot(s, k, 4, 62);
      r.reach(s, V(k * wide, y - 0.075 * H, -0.045 * H), V(k * 0.8, -1, 0.1)); r.palm(s, V(0, 1, 0.25), V(0, -0.2, 1)); r.fist(s);
    }
  } },
  squat: { name: 'Squats', time: 2.8, frames: 56, angle: 0.6, make(r, u) {
    const d = ease(0.5 - 0.5 * cos(u * TAU));
    hips(r, { down: 0.02 + 0.4 * d, z: -0.2 * d, tilt: 30 * d }); upper(r, { tilt: 4 - 6 * d, headTilt: -24 * d });
    for (const [s, k] of SIDES) { foot(r, s, k, { x: 0.17, out: 20 }); r.arm(s, dir(k, 0.16, -1 + 0.98 * d, 0.05 + d), dir(k, 0.02, -1 + 1.02 * d, 0.2 + d)); r.palm(s, V(0, -1 + d, 0.2 + d), V(-k, 0, 0)); r.hand(s, 0.2); }
  } },
  jacks: { name: 'Jumping jacks', time: 1.1, frames: 44, make(r, u, c) {
    const d = ease(0.5 - 0.5 * cos(u * TAU)), air = abs(sin(u * TAU)) ** 1.5;
    hips(r, { down: 0.035 - 0.085 * air });
    for (const [s, k] of SIDES) { foot(r, s, k, { x: 0.07 + 0.24 * d, up: 0.05 * air, pitch: 24 * air, out: 9 }); const a = (0.12 + 2.75 * d); r.arm(s, V(k * (sin(a) + c * 0.6 * (1 - d)), -cos(a), 0.06).normalize(), V(k * sin(a + 0.12 * d), -cos(a + 0.12 * d), 0.1).normalize()); r.hand(s, 0.15); }
  } },
  run: { name: 'Run on the spot', time: 0.72, frames: 36, angle: 0.6, make(r, u) {
    const a = u * TAU; hips(r, { down: 0.04 + 0.025 * cos(2 * a), yaw: -6 * cos(a), tilt: 6 }); upper(r, { yaw: 12 * cos(a), tilt: 4, headTilt: -8 });
    for (const [s, k] of SIDES) {
      const p = (u + (k < 0 ? 0.5 : 0)) % 1, up = max(0, sin(p * TAU)), back = max(0, sin((p - 0.72) * TAU));
      foot(r, s, k, { x: 0.075, z: 0.20 * up - 0.12 * back, up: 0.33 * up ** 1.3 + 0.05 * back, pitch: 10 + 28 * back - 8 * up, out: 4 });
      const w = -sin(p * TAU); r.arm(s, dir(k, 0.22, -1, w * 0.85 - 0.1), dir(k, -0.12, 0.25 + 0.55 * w, 1)); r.palm(s, dir(k, -0.12, 0.3 + 0.55 * w, 1), V(-k, 0, 0)); r.fist(s);
    }
  } },
  boxing: { name: 'Shadow boxing', time: 2.4, frames: 72, angle: 0.5, make(r, u) {
    const hit = (c) => { const x = ((u - c + 1.5) % 1) - 0.5; return x > -0.07 && x < 0.13 ? (x < 0 ? ease((x + 0.07) / 0.07) : 1 - ease(x / 0.13)) : 0; }, L = max(hit(0.18), hit(0.62)), R = hit(0.36) + hit(0.82), b = sin(u * TAU * 4);
    hips(r, { down: 0.075 + 0.012 * b, yaw: -30 + 20 * R - 8 * L, x: 0.015 * sin(u * TAU * 2) }); upper(r, { yaw: 18 * R - 14 * L, tilt: 7, headYaw: 18 - 10 * R + 14 * L, headTilt: 2 });
    foot(r, 'L', 1, { x: 0.12, z: 0.2, out: -4 }); foot(r, 'R', -1, { x: 0.15, z: -0.2, out: 42, pitch: 16 + 14 * R });
    const H = r.h.height / 1.75, c = r.world('spine01').p; for (const [s, k, p] of [['L', 1, L], ['R', -1, R]]) { const guard = c.clone().add(V((k > 0 ? 0.13 : -0.09) * H, 0.14 * H, (k > 0 ? 0.33 : 0.24) * H)), far = c.clone().add(V(k * 0.02 * H, 0.1 * H, 0.75 * H)); r.reach(s, guard.lerp(far, p), V(k * (0.55 + 0.4 * p), -1 + 0.6 * p, 0)); r.palm(s, V(k * -0.1 * (1 - p), 0.8 * (1 - p), 0.5 + p), V(-k * (1 - p), -p, 0.05)); r.fist(s); }
  } },
  // ---- emotes
  clap: { name: 'Clap', time: 2.4, frames: 72, make(r, u) {
    const open = abs(cos(u * PI * 6)) ** 0.8, n = sin(u * TAU * 3); hips(r, { down: 0.012 }); upper(r, { tilt: -1, headTilt: 1.5 * n, headRoll: 2.5 * sin(u * TAU) });
    for (const [s, k] of SIDES) { foot(r, s, k, { x: 0.1, out: 11 }); r.reach(s, r.near('spine02', k * (0.03 + 0.13 * open), 0.03, 0.31), V(k, -0.9, -0.1)); r.palm(s, V(k * -0.06, 0.72, 0.72), V(-k, 0, 0.05 * k)); r.hand(s, 0.08, 0.02); }
  } },
  cheer: { name: 'Jump for joy', time: 1.7, frames: 68, make(r, u, c) {
    const crouch = bump(u, 0.16, 0.16) + 0.7 * bump(u, 0.8, 0.14), t = (u - 0.28) / 0.42, air = t > 0 && t < 1 ? 4 * t * (1 - t) : 0, up = ease((u - 0.18) / 0.16) * (1 - ease((u - 0.76) / 0.2));
    hips(r, { down: 0.02 + 0.17 * crouch - 0.26 * air, tilt: 14 * crouch }); upper(r, { tilt: 8 * crouch - 7 * up, headTilt: -8 * up - 8 * crouch });
    for (const [s, k] of SIDES) { foot(r, s, k, { x: 0.1 + 0.05 * air, z: -0.12 * air, up: 0.26 * air, pitch: 40 * min(1, air * 3), out: 10 }); r.arm(s, dir(k, c + 0.12 + 0.45 * up, -1 + 1.95 * up, 0.25 * (1 - up) - 0.7 * crouch * (1 - up) + 0.7 * up * (1 - up)), dir(k, 0.12 + 0.2 * up, -1 + 2 * up, 0.35 + 0.9 * up * (1 - up))); r.fist(s); }
  }, free: true },
  bhangra: { name: 'Bhangra', time: 2.2, frames: 88, make(r, u) {
    const a = u * TAU * 2, b = abs(sin(a)), side = sin(u * TAU); hips(r, { down: 0.075 - 0.05 * b, x: 0.04 * side, roll: 3 * side, yaw: 8 * side }); upper(r, { roll: -5 * side, headRoll: 6 * side, headTilt: -4 });
    for (const [s, k] of SIDES) { const l = max(0, k * sin(a)) ; foot(r, s, k, { x: 0.13, z: 0.16 * l, up: 0.24 * l, pitch: 12 * l, out: 18 }); const w = sin(a * 2 + k * 0.4); r.arm(s, dir(k, 0.85, 0.55 + 0.18 * b, 0.12), dir(k, -0.05 + 0.24 * w, 1, 0.18)); r.palm(s, V(k * (0.12 + 0.3 * w), 1, 0.05), V(-k * 0.35, 0, 1)); r.fist(s, [2]); }
  } },
  disco: { name: 'Disco', time: 2, frames: 80, make(r, u, c) {
    const a = u * TAU, d = ease(0.5 - 0.5 * cos(a)), b = cos(2 * a); hips(r, { x: 0.05 * sin(a), down: 0.04 + 0.015 * b, roll: 5 * sin(a), yaw: 10 * cos(a) }); upper(r, { roll: -6 * sin(a), yaw: -10 * cos(a), headYaw: -14 + 28 * d });
    foot(r, 'L', 1, { x: 0.13, pitch: 14 * (1 - d), out: 14 }); foot(r, 'R', -1, { x: 0.13, pitch: 14 * d, out: 14 });
    r.arm('R', dir(-1, 0.75 - 0.8 * d, 0.95 - 1.75 * d, 0.15 + 0.5 * d + 0.5 * sin(PI * d)), dir(-1, 0.7 - 1.3 * d, 1 - 1.8 * d, 0.2 + 0.75 * d + 0.5 * sin(PI * d))); r.fist('R', [2]);
    r.reach('L', r.waist('L', 0, 0.04, 0.075), V(1, 0, -0.45)); r.palm('L', V(-0.6, -0.35, 0.72), V(-0.7, -0.1, -0.6)); r.fist('L');
  } },
  greet: { name: 'Namaste, with a bow', time: 5, frames: 100, make(r, u, c) {
    const t = u * 5, on = ease(t / 0.8) * (1 - ease((t - 3.9) / 0.9)), bow = ease((t - 0.9) / 0.8) * (1 - ease((t - 2.5) / 0.9)); hips(r, { down: 0.01, tilt: 9 * bow, z: -0.03 * bow }); upper(r, { tilt: 12 * bow, headTilt: 5 * on + 12 * bow });
    for (const [s, k] of SIDES) { foot(r, s, k, { x: 0.08, out: 9 }); const rest = r.near(`upperarm01.${s}`, k * 0.14, -0.5, 0.08), way = r.near('spine02', k * (0.036 + 0.35 * sin(PI * on) * 0.5), -0.01, 0.24); r.reach(s, rest.lerp(way, on), V(k, -0.5, -0.3)); r.palm(s, V(-k * 0.03, -1 + 2 * on, 0.16 + 0.9 * sin(PI * on)), V(-k, 0, 0)); r.hand(s, 0.4 - 0.37 * on); }
  } },
  dance: { name: 'Dance', time: 4, frames: 96, make(r, u, c) {
    const a = u * TAU * 2, b = u * TAU, side = sin(a), bounce = cos(2 * a); // two sways each way
    hips(r, { x: 0.06 * side, down: 0.045 + 0.018 * bounce, roll: 5 * side, yaw: 9 * sin(a - 0.6) });
    upper(r, { yaw: -8 * sin(a - 0.6), roll: -6.5 * side, tilt: 1.5 * bounce, headYaw: 6 * sin(b), headRoll: 3 * sin(a - 0.5), headTilt: 2 * bounce });
    for (const [s, k] of SIDES) {
      const up = max(0, -k * side);
      foot(r, s, k, { x: 0.125, pitch: 24 * up ** 2, out: 12 });
      const f = 0.5 + 0.5 * sin(a + (k > 0 ? 0 : PI) * 1), h = 0.5 + 0.5 * sin(b + k * 0.8);
      r.arm(s, dir(k, c + 0.25 + 0.25 * h, -1, 0.12 + 0.25 * f), dir(k, 0.15 + 0.35 * h, -0.15 + 0.5 * f * h, 1));
      r.twist(`lowerarm02.${s}`, `wrist.${s}`, k * 14); r.hand(s, 0.55);
    }
  } },
};

const nlerp = (A, i, B, j, f, out, o) => {
  const d = A[i] * B[j] + A[i + 1] * B[j + 1] + A[i + 2] * B[j + 2] + A[i + 3] * B[j + 3] < 0 ? -f : f;
  let x = A[i] * (1 - f) + B[j] * d, y = A[i + 1] * (1 - f) + B[j + 1] * d, z = A[i + 2] * (1 - f) + B[j + 2] * d, w = A[i + 3] * (1 - f) + B[j + 3] * d;
  const l = 1 / (Math.hypot(x, y, z, w) || 1);
  out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l;
};

const FACE = { blink: false, look: false, feel: false }; // expression.js moves the face and the eyes

export class Motion {
  static LIST = { still: 'Still', ...Object.fromEntries(Object.entries(CLIPS).map(([id, c]) => [id, c.name])) };
  static GROUPS = { Everyday: ['still', 'idle', 'walk', 'catwalk', 'turn', 'twirl'], Exercise: ['pushup', 'pullup', 'squat', 'jacks', 'run', 'boxing'], 'Emotes and dance': ['wave', 'clap', 'cheer', 'greet', 'dance', 'bhangra', 'disco'] };

  constructor(human) {
    this.human = human;
    human.motion = this;
    const n = human.bones.length;
    this.now = new Float32Array(n * 4 + 3); this.from = new Float32Array(n * 4 + 3); this.aim = new Float32Array(n * 4 + 3);
    this.base = human.bones.map(() => new THREE.Quaternion());
    this.id = 'still'; this.clock = 0; this.time = 0; this.fade = 1;
  }

  // Works out a whole movement once, for this person in these clothes.
  clip(id) {
    const { human } = this, spec = CLIPS[id], n = human.bones.length, size = n * 4 + 3;
    const keep = this.read(new Float32Array(size));
    const all = new Float32Array(spec.frames * size);
    let c = 0, box;
    for (let i = 0; i < spec.frames; i++) {
      const r = new Rig(human);
      human.bone.root.position.copy(human.joints[0]);
      if (!i) c = max(clearance(r, 'L'), clearance(r, 'R'));
      spec.make(r, i / spec.frames, c);
      settle(r, true, true, !spec.own && !spec.free);
      this.read(all.subarray(i * size, (i + 1) * size));
      if (i % 4 === 0) box = extent(human, box);
    }
    this.write(keep);
    return { ...spec, all, size, box };
  }
  read(out) { this.human.bones.forEach((b, i) => b.quaternion.toArray(out, i * 4)); this.human.bone.root.position.toArray(out, out.length - 3); return out; }
  write(a) { this.human.bones.forEach((b, i) => b.quaternion.fromArray(a, i * 4)); this.human.bone.root.position.fromArray(a, a.length - 3); }

  // Blends into a movement from Motion.LIST. "still" goes back to the chosen pose.
  play(id = 'idle') {
    if (id !== 'still' && !CLIPS[id]) throw new Error(`Unknown movement ${id}`);
    const { human } = this;
    if (this.id === 'still') { this.rest = human.pose; this.restBase = human.poseBase; this.read(this.now); }
    if (id === 'still') { if (this.id === 'still') return; human.pose = this.rest; this.rest?.(); this.restNow = this.read(new Float32Array(this.now.length)); this.write(this.now); }
    this.from.set(this.now); this.fade = 0; this.time = 0; this.id = id;
    if (id === 'still') return;
    this.playing = this.clip(id);
    // After a change of shape or clothes the movement is worked out again.
    human.pose = () => { if (this.id === 'still') return; this.playing = this.clip(this.id); this.sample(); };
  }

  // Used when a pose is chosen instead.
  stop() { this.id = 'still'; this.fade = 1; this.restNow = null; }

  get moving() { return this.id !== 'still' || this.fade < 1; }

  sample() {
    const { aim, playing: c } = this;
    if (this.id === 'still') aim.set(this.restNow); else {
      const t = ((this.time / c.time) % 1) * c.frames, i = Math.floor(t) % c.frames, j = (i + 1) % c.frames, f = t - Math.floor(t), S = c.size, A = c.all;
      for (let k = 0; k < S - 3; k += 4) nlerp(A, i * S + k, A, j * S + k, f, aim, k);
      for (let k = S - 3; k < S; k++) aim[k] = A[i * S + k] + (A[j * S + k] - A[i * S + k]) * f;
    }
    const { now, from } = this, f = ease(this.fade), S = now.length;
    if (f >= 1) now.set(aim); else {
      for (let k = 0; k < S - 3; k += 4) nlerp(from, k, aim, k, f, now, k);
      for (let k = S - 3; k < S; k++) now[k] = from[k] + (aim[k] - from[k]) * f;
    }
    this.write(now);
    this.base.forEach((q, i) => q.fromArray(now, i * 4));
  }

  step(dt) {
    dt = min(dt, 0.1);
    this.clock += dt;
    if (this.moving) {
      this.time += dt; this.fade = min(1, this.fade + dt / 0.45);
      this.sample();
      const last = this.id === 'still' && this.fade >= 1;
      animate(this.human, this.clock, { base: this.base, sway: false, ...FACE });
      if (last) { this.restNow = null; this.human.poseBase = this.restBase ?? this.base.map((q) => q.clone()); }
    } else animate(this.human, this.clock, { ...FACE, breathe: !calm.matches, sway: !calm.matches });
  }
}
