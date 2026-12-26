import * as THREE from 'three';
import { createCar, disposeCar } from './vehicle.js';

export const PAINTS = [
  { id: 'neon_green', name: 'Neon Green', color: 0x00ff9d, cost: 0 },
  { id: 'electric_cyan', name: 'Electric Cyan', color: 0x00e5ff, cost: 0 },
  { id: 'magenta', name: 'Magenta', color: 0xff2d95, cost: 600 },
  { id: 'solar', name: 'Solar Flare', color: 0xff8a1e, cost: 800 },
  { id: 'void', name: 'Void Black', color: 0x14161c, cost: 1000 },
  { id: 'chrome', name: 'Liquid Chrome', color: 0xc8d4e0, cost: 1400 },
  { id: 'crimson', name: 'Crimson', color: 0xd81e3c, cost: 1200 },
  { id: 'ultraviolet', name: 'Ultraviolet', color: 0x7a3cff, cost: 1600 },
];

export const RIMS = [
  { id: 'silver', name: 'Silver', color: 0x9fb4c8, cost: 0 },
  { id: 'gold', name: 'Gold', color: 0xffc85a, cost: 500 },
  { id: 'cyan', name: 'Cyan', color: 0x00e5ff, cost: 700 },
  { id: 'black', name: 'Matte Black', color: 0x1a1c20, cost: 400 },
  { id: 'crimson', name: 'Crimson', color: 0xff3b5c, cost: 900 },
];

export const LIGHTS = [
  { id: 'cyan', name: 'Cyan', color: 0x9fe8ff, cost: 0 },
  { id: 'white', name: 'Ice White', color: 0xffffff, cost: 300 },
  { id: 'green', name: 'Toxic Green', color: 0x00ff9d, cost: 500 },
  { id: 'amber', name: 'Amber', color: 0xffb020, cost: 600 },
  { id: 'violet', name: 'Violet', color: 0xc06bff, cost: 800 },
];

export const UPGRADES = {
  engine: { name: 'ENGINE', max: 3, costs: [900, 1800, 3200] },
  grip: { name: 'TIRES', max: 3, costs: [700, 1500, 2800] },
  nitro: { name: 'NITRO', max: 3, costs: [600, 1300, 2400] },
};

export class Garage {
  constructor(renderer, storage, onPurchase) {
    this.renderer = renderer;
    this.storage = storage;
    this.onPurchase = onPurchase;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070d);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.camera.position.set(6.4, 3.0, 7.0);
    this.camera.lookAt(0, 0.8, 0);

    this.carObj = null;
    this.carPivot = new THREE.Group();
    this.scene.add(this.carPivot);

    this._buildStudio();
    this.rebuildCar();
  }

  _buildStudio() {
    // floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 48),
      new THREE.MeshStandardMaterial({ color: 0x0a1018, roughness: 0.55, metalness: 0.5 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // neon rings
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    for (const r of [4.2, 6.0]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.02, r + 0.02, 64), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      this.scene.add(ring);
    }

    // light strips
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x00ff9d });
    const strip1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.6, 9), stripMat);
    strip1.position.set(-6.5, 1.3, 0);
    this.scene.add(strip1);
    const strip2 = strip1.clone();
    strip2.position.x = 6.5;
    strip2.material = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    this.scene.add(strip2);

    // lights
    this.scene.add(new THREE.HemisphereLight(0x2a4a7a, 0x0a0f18, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(6, 10, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x00e5ff, 0.9);
    rim.position.set(-8, 4, -8);
    this.scene.add(rim);

    this.scene.environment = this.renderer.envMap || null;
  }

  rebuildCar() {
    if (this.carObj) {
      this.carPivot.remove(this.carObj.group);
      disposeCar(this.carObj);
    }
    const save = this.storage;
    const paint = PAINTS.find((p) => p.id === save.paint) || PAINTS[0];
    const rim = RIMS.find((r) => r.id === save.rim) || RIMS[0];
    const light = LIGHTS.find((l) => l.id === save.light) || LIGHTS[0];
    this.carObj = createCar({
      color: paint.color,
      rimColor: rim.color,
      lightColor: light.color,
    });
    this.carPivot.add(this.carObj.group);
  }

  setPaintColor(color) {
    if (this.carObj) {
      this.carObj.materials.paintMat.color.setHex(color);
    }
  }

  setRimColor(color) {
    if (this.carObj) {
      this.carObj.materials.rimMat.color.setHex(color);
    }
  }

  setLightColor(color) {
    if (this.carObj) {
      this.carObj.materials.headMat.color.setHex(color);
      this.carObj.materials.headMat.emissive.setHex(color);
    }
  }

  update(dt) {
    this.carPivot.rotation.y += dt * 0.35;
    const t = performance.now() * 0.0003;
    this.camera.position.x = Math.cos(t) * 8.2;
    this.camera.position.z = Math.sin(t) * 8.2;
    this.camera.position.y = 3.0;
    this.camera.lookAt(0, 0.8, 0);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
