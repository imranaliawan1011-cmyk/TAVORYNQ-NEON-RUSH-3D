import * as THREE from 'three';

export const QUALITY = {
  low: { pixelRatio: 0.8, shadows: false, shadowSize: 512, bloom: false, buildings: 26, lamps: 22, arches: 3 },
  medium: { pixelRatio: 1.0, shadows: true, shadowSize: 1024, bloom: false, buildings: 48, lamps: 34, arches: 5 },
  high: { pixelRatio: 1.5, shadows: true, shadowSize: 2048, bloom: true, buildings: 70, lamps: 46, arches: 7 },
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.composer = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.bloomReady = false;

    this.envMap = null;
    this._setupEnv();
    this.resize(window.innerWidth, window.innerHeight);
  }

  _setupEnv() {
    // Build a neutral studio environment for metallic paint / glass reflections.
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      // simple gradient dome + a few emissive panels
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(20, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0x1a2436, side: THREE.BackSide })
      );
      envScene.add(dome);
      const panelMat = new THREE.MeshBasicMaterial({ color: 0x66f0ff });
      const p1 = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), panelMat);
      p1.position.set(0, 8, 0); p1.rotation.x = Math.PI / 2;
      envScene.add(p1);
      const p2 = p1.clone(); p2.position.set(10, 4, 0); p2.rotation.set(0, -Math.PI / 2, 0);
      envScene.add(p2);
      const p3 = p1.clone(); p3.position.set(-10, 4, 0); p3.rotation.set(0, Math.PI / 2, 0);
      envScene.add(p3);
      const p4 = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), new THREE.MeshBasicMaterial({ color: 0x00ff9d }));
      p4.position.set(0, 2, -10); p4.rotation.y = Math.PI;
      envScene.add(p4);

      const rt = pmrem.fromScene(envScene, 0.06);
      this.envMap = rt.texture;
      pmrem.dispose();
    } catch (e) {
      console.warn('Env map setup failed:', e);
    }
  }

  applyPreset(qualityKey) {
    const q = QUALITY[qualityKey] || QUALITY.high;
    const dpr = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = q.shadows;
    this.currentPreset = q;
    this.resize(window.innerWidth, window.innerHeight);
  }

  async enableBloom() {
    if (this.bloomReady) return;
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'),
        import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'),
      ]);
      this.composer = new EffectComposer(this.renderer);
      this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
      this.composer.addPass(this.renderPass);
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.55, 0.7, 0.82
      );
      this.composer.addPass(this.bloomPass);
      this.bloomReady = true;
      this.resize(window.innerWidth, window.innerHeight);
    } catch (e) {
      console.warn('Bloom unavailable:', e);
      this.bloomReady = false;
    }
  }

  render(scene, camera) {
    if (this.bloomReady && this.composer && this.currentPreset?.bloom) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    if (this.composer) this.composer.setSize(w, h);
    if (this.bloomPass) this.bloomPass.resolution.set(w, h);
  }
}
