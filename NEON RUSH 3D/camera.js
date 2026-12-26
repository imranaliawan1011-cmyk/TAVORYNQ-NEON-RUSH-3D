import * as THREE from 'three';

export class CameraController {
  constructor(camera) {
    this.camera = camera;
    this.mode = 0;
    this.modes = 4;
    this.currentPos = new THREE.Vector3(0, 4, -10);
    this.currentLook = new THREE.Vector3(0, 0, 0);
    this.shake = 0;
  }

  nextMode() {
    this.mode = (this.mode + 1) % this.modes;
  }

  addShake(amount) {
    this.shake = Math.min(1.0, this.shake + amount);
  }

  update(dt, car) {
    const fwd = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));

    let desiredPos;
    let desiredLook;
    let stiffness = 6;

    if (this.mode === 0) {
      // chase
      desiredPos = car.pos.clone().addScaledVector(fwd, -8.2).setY(3.3);
      desiredLook = car.pos.clone().addScaledVector(fwd, 7).setY(1.3);
      stiffness = 6.5;
    } else if (this.mode === 1) {
      // far chase
      desiredPos = car.pos.clone().addScaledVector(fwd, -12.5).setY(5.2);
      desiredLook = car.pos.clone().addScaledVector(fwd, 8).setY(1.2);
      stiffness = 4.5;
    } else if (this.mode === 2) {
      // hood
      desiredPos = car.pos.clone().addScaledVector(fwd, 0.3).setY(1.05);
      desiredLook = car.pos.clone().addScaledVector(fwd, 12).setY(1.0);
      stiffness = 30;
    } else {
      // cinematic side/orbit
      const t = performance.now() * 0.0004;
      desiredPos = car.pos.clone().add(new THREE.Vector3(Math.cos(t) * 9, 4.2, Math.sin(t) * 9));
      desiredLook = car.pos.clone().setY(0.9);
      stiffness = 2.0;
    }

    // speed FOV
    const speedRatio = Math.min(1, car.speed / 80);
    const targetFov = 62 + speedRatio * 12;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, 3 * dt);
    this.camera.updateProjectionMatrix();

    const k = 1 - Math.exp(-stiffness * dt);
    this.currentPos.lerp(desiredPos, k);
    this.currentLook.lerp(desiredLook, k);

    this.camera.position.copy(this.currentPos);

    // shake
    if (this.shake > 0.001) {
      const s = this.shake;
      this.camera.position.x += (Math.random() - 0.5) * s * 0.6;
      this.camera.position.y += (Math.random() - 0.5) * s * 0.4;
      this.shake *= Math.exp(-6 * dt);
    }

    this.camera.lookAt(this.currentLook);
  }

  snap(car) {
    const fwd = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    this.currentPos.copy(car.pos).addScaledVector(fwd, -8.2).setY(3.3);
    this.currentLook.copy(car.pos).addScaledVector(fwd, 7).setY(1.3);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }
}
