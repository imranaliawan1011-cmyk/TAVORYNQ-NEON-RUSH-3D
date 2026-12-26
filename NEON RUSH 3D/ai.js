import * as THREE from 'three';
import { sampleAt } from './tracks.js';

export class AIController {
  constructor(car, track, skill = 0.9) {
    this.car = car;
    this.track = track;
    this.skill = skill;
    this.laneOffset = (Math.random() - 0.5) * 4.5;
    this.targetLane = this.laneOffset;
    this.nitroCooldown = 2 + Math.random() * 5;
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    this.avoidCooldown = 0;
  }

  curvatureAt(idx) {
    const a = sampleAt(this.track, idx - 3);
    const b = sampleAt(this.track, idx + 3);
    const dot = a.tan.x * b.tan.x + a.tan.z * b.tan.z;
    const ang = Math.acos(THREE.MathUtils.clamp(dot, -1, 1));
    const dist = 6 * this.track.spacing;
    return ang / Math.max(1, dist);
  }

  update(dt, allCars) {
    const car = this.car;
    const track = this.track;
    const speed = car.speed;

    // ---- lookahead target ----
    const lookahead = 6 + speed * 0.55;
    const targetIdx = car.trackIndex + lookahead;
    const s = sampleAt(track, targetIdx);

    // ---- corner detection ----
    let maxCurv = 0;
    for (let k = 1; k <= 6; k++) {
      const c = this.curvatureAt(car.trackIndex + (k * lookahead) / 6);
      if (c > maxCurv) maxCurv = c;
    }

    // ---- lane offset: move toward the inside of the corner ----
    let desiredLane = this.laneOffset;
    if (maxCurv > 0.008) {
      // look further ahead to see which way the corner turns
      const far = sampleAt(track, car.trackIndex + lookahead * 2.2);
      const dotSide = far.side.x * s.side.x + far.side.z * s.side.z;
      // approximate inside direction
      const turnSign = Math.sign(far.tan.x * s.tan.z - far.tan.z * s.tan.x);
      desiredLane = -turnSign * Math.min(track.halfWidth - 3.2, 3.0) * 0.7;
    }

    // ---- avoidance ----
    this.avoidCooldown -= dt;
    for (const other of allCars) {
      if (other === car) continue;
      const dx = other.pos.x - car.pos.x;
      const dz = other.pos.z - car.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 64) {
        const fwdX = Math.sin(car.yaw);
        const fwdZ = Math.cos(car.yaw);
        const ahead = dx * fwdX + dz * fwdZ;
        if (ahead > 0 && ahead < 9) {
          const rightX = -Math.cos(car.yaw);
          const rightZ = Math.sin(car.yaw);
          const lateral = dx * rightX + dz * rightZ;
          // steer away from the other car
          if (lateral > 0) desiredLane -= 2.2;
          else desiredLane += 2.2;
        }
      }
    }
    desiredLane = THREE.MathUtils.clamp(desiredLane, -(track.halfWidth - 3.0), track.halfWidth - 3.0);

    this.targetLane += (desiredLane - this.targetLane) * Math.min(1, 1.6 * dt);

    // ---- aim point ----
    const aimX = s.p.x + s.side.x * this.targetLane;
    const aimZ = s.p.z + s.side.z * this.targetLane;
    const dx = aimX - car.pos.x;
    const dz = aimZ - car.pos.z;
    const desiredYaw = Math.atan2(dx, dz);
    let diff = desiredYaw - car.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.input.steer = THREE.MathUtils.clamp(diff * 2.0, -1, 1);

    // ---- speed target from curvature ----
    const latAccel = 17 * this.skill;
    const curv = Math.max(maxCurv, 0.0006);
    let targetSpeed = Math.sqrt(latAccel / curv);
    const maxAllowed = 70 * this.skill;
    targetSpeed = Math.min(targetSpeed, maxAllowed);
    targetSpeed = Math.max(targetSpeed, 14);

    if (speed < targetSpeed - 1.5) {
      this.input.throttle = 1;
      this.input.brake = 0;
    } else if (speed > targetSpeed + 2.5) {
      this.input.throttle = 0;
      this.input.brake = Math.min(1, (speed - targetSpeed) / 12);
    } else {
      this.input.throttle = 0.5;
      this.input.brake = 0;
    }

    // ---- nitro on straights ----
    this.nitroCooldown -= dt;
    if (maxCurv < 0.012 && speed > 32 && this.nitroCooldown <= 0 && car.nitroAmount > 35) {
      this.input.nitro = true;
      if (car.nitroAmount < 5) this.nitroCooldown = 4;
    } else {
      this.input.nitro = false;
    }

    // ---- handbrake for very tight corners at speed ----
    this.input.handbrake = maxCurv > 0.03 && speed > 34;

    return this.input;
  }
}
