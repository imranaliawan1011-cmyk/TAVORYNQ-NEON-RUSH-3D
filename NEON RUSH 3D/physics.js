import * as THREE from 'three';
import { sampleAt } from './tracks.js';

export const CAR_PARAMS = {
  maxSpeed: 72,
  maxReverse: 16,
  accel: 24,
  brakeDecel: 44,
  reverseAccel: 14,
  drag: 0.04,
  coastDrag: 0.05,
  gripRate: 5.6,
  driftGripRate: 1.15,
  turnRate: 2.05,
  steerSmooth: 7.5,
  nitroMultiplier: 1.35,
  nitroAccelMultiplier: 1.9,
  nitroCapacity: 100,
  nitroDrain: 28,
  nitroRegen: 7,
  halfWidth: 0.92,
};

export function createCarState(opts = {}) {
  return {
    pos: new THREE.Vector3(0, 0, 0),
    vel: new THREE.Vector3(0, 0, 0),
    yaw: 0,
    steer: 0,
    speed: 0,
    slip: 0,
    nitroAmount: CAR_PARAMS.nitroCapacity,
    trackIndex: 0,
    lap: 0,
    bestLap: Infinity,
    lapStartTime: 0,
    finished: false,
    finishTime: 0,
    collision: false,
    input: { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false },
    ai: null,
    isPlayer: !!opts.isPlayer,
    name: opts.name || 'CAR',
    mesh: null,
    // upgrades applied at race start
    stats: { maxSpeed: 1, grip: 1, nitro: 1 },
  };
}

export function applyUpgrades(carState, upgrades) {
  const e = upgrades.engine || 0;
  const g = upgrades.grip || 0;
  const n = upgrades.nitro || 0;
  carState.stats.maxSpeed = 1 + e * 0.05;
  carState.stats.grip = 1 + g * 0.08;
  carState.stats.nitro = 1 + n * 0.14;
}

export function stepCar(car, input, dt, track) {
  const P = CAR_PARAMS;
  const fwd = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));
  const right = new THREE.Vector3(-Math.cos(car.yaw), 0, Math.sin(car.yaw));

  // steering smoothing
  car.steer += (input.steer - car.steer) * Math.min(1, P.steerSmooth * dt);

  let vf = car.vel.dot(fwd);
  const boosting = input.nitro && car.nitroAmount > 1;

  const maxSpeed = P.maxSpeed * car.stats.maxSpeed * (boosting ? P.nitroMultiplier : 1);

  // engine
  if (input.throttle > 0 && vf < maxSpeed) {
    const curve = 1 - Math.min(1, Math.max(0, vf) / maxSpeed) * 0.85;
    const a = P.accel * input.throttle * (boosting ? P.nitroAccelMultiplier : 1) * curve;
    car.vel.addScaledVector(fwd, a * dt);
  }

  // brake / reverse
  if (input.brake > 0) {
    if (vf > 0.5) {
      car.vel.addScaledVector(fwd, -P.brakeDecel * input.brake * dt);
    } else {
      car.vel.addScaledVector(fwd, -P.reverseAccel * input.brake * dt);
    }
  }

  // coasting resistance
  if (input.throttle === 0 && input.brake === 0) {
    car.vel.multiplyScalar(Math.exp(-P.coastDrag * dt));
  }

  // aerodynamic drag
  car.vel.multiplyScalar(Math.exp(-P.drag * dt));

  // lateral grip
  const lat = car.vel.dot(right);
  const gripRate = (input.handbrake ? P.driftGripRate : P.gripRate) * car.stats.grip;
  car.vel.addScaledVector(right, -lat * (1 - Math.exp(-gripRate * dt)));

  // clamp forward/reverse speed
  vf = car.vel.dot(fwd);
  const spd = car.vel.length();
  if (spd > maxSpeed) car.vel.multiplyScalar(maxSpeed / spd);
  if (vf < -P.maxReverse) {
    car.vel.addScaledVector(fwd, -vf - P.maxReverse);
  }

  // steering → yaw  (positive steer = yaw increase = turns left on screen)
  const absVf = Math.abs(vf);
  const speedFactor = Math.min(1, absVf / 5) * (1 - 0.35 * Math.min(1, absVf / P.maxSpeed));
  const dir = vf >= 0 ? 1 : -1;
  car.yaw += car.steer * P.turnRate * speedFactor * dir * dt;

  // integrate position
  car.pos.addScaledVector(car.vel, dt);

  // nitro reserve
  if (boosting) {
    car.nitroAmount = Math.max(0, car.nitroAmount - P.nitroDrain * dt);
  } else {
    car.nitroAmount = Math.min(P.nitroCapacity, car.nitroAmount + P.nitroRegen * dt);
  }

  // ---- track collision + index tracking ----
  car.collision = false;
  resolveTrack(car, track);

  // derived values
  car.speed = car.vel.length();
  const rightNow = new THREE.Vector3(-Math.cos(car.yaw), 0, Math.sin(car.yaw));
  car.slip = Math.abs(car.vel.dot(rightNow));

  return { vf, boosting };
}

function resolveTrack(car, track) {
  const N = track.samples.length;
  const base = Math.floor(car.trackIndex);
  let best = base;
  let bestDist = Infinity;

  for (let d = -8; d <= 8; d++) {
    const i = ((base + d) % N + N) % N;
    const s = track.samples[i];
    const dx = car.pos.x - s.p.x;
    const dz = car.pos.z - s.p.z;
    const dist = dx * dx + dz * dz;
    if (dist < bestDist) {
      bestDist = dist;
      best = base + d;
    }
  }
  car.trackIndex = best;

  const i = ((best % N) + N) % N;
  const s = track.samples[i];
  const dx = car.pos.x - s.p.x;
  const dz = car.pos.z - s.p.z;
  const lateral = dx * s.side.x + dz * s.side.z;
  const limit = track.halfWidth - CAR_PARAMS.halfWidth;

  if (Math.abs(lateral) > limit) {
    const sign = Math.sign(lateral);
    const excess = lateral - sign * limit;
    car.pos.x -= s.side.x * excess;
    car.pos.z -= s.side.z * excess;

    const vr = car.vel.x * s.side.x + car.vel.z * s.side.z;
    if (vr * sign > 0) {
      car.vel.x -= s.side.x * vr * 1.08;
      car.vel.z -= s.side.z * vr * 1.08;
    }
    car.vel.multiplyScalar(0.9);
    car.collision = true;
  }
}

export function placeOnGrid(car, track, index) {
  const N = track.samples.length;
  const baseIdx = -24 - index * 6;
  const s = sampleAt(track, baseIdx);
  const lateral = (index % 2 === 0 ? -1 : 1) * 2.6;
  car.pos.set(
    s.p.x + s.side.x * lateral,
    0,
    s.p.z + s.side.z * lateral
  );
  car.yaw = Math.atan2(s.tan.x, s.tan.z);
  car.vel.set(0, 0, 0);
  car.steer = 0;
  car.trackIndex = baseIdx;
  car.lap = 0;
  car.bestLap = Infinity;
  car.lapStartTime = 0;
  car.finished = false;
  car.finishTime = 0;
  car.nitroAmount = CAR_PARAMS.nitroCapacity;
  car.speed = 0;
  car.slip = 0;
}
