import * as THREE from 'three';
import { Renderer, QUALITY } from './renderer.js';
import { buildTrack, sampleAt } from './tracks.js';
import { buildWorld, addLights } from './world.js';
import { createCar, updateCarVisual, disposeCar } from './vehicle.js';
import {
  createCarState, stepCar, placeOnGrid, applyUpgrades, CAR_PARAMS,
} from './physics.js';
import { InputManager } from './controls.js';
import { CameraController } from './camera.js';
import { AIController } from './ai.js';
import { AudioSystem } from './audio.js';
import { Storage } from './storage.js';
import { UI, formatTime } from './ui.js';
import { Garage, PAINTS, RIMS, LIGHTS, UPGRADES } from './garage.js';

const MODES = {
  quick: { name: 'QUICK RACE', laps: 3, ai: 5, type: 'race' },
  timeTrial: { name: 'TIME TRIAL', laps: 3, ai: 0, type: 'race' },
  circuit: { name: 'CIRCUIT RACING', laps: 5, ai: 5, type: 'race' },
  drift: { name: 'DRIFT CHALLENGE', laps: 0, ai: 0, type: 'drift', duration: 90 },
  elimination: { name: 'ELIMINATION', laps: 0, ai: 5, type: 'elimination', interval: 15 },
};

const AI_NAMES = ['KAI', 'VEX', 'ORION', 'NYX', 'ZERO', 'RIFT', 'ECHO', 'FLUX'];
const AI_SKILLS = [0.98, 0.94, 0.90, 0.86, 0.82, 0.78];
const AI_COLORS = [0xff2d95, 0xff8a1e, 0x7a3cff, 0x00e5ff, 0xffd166, 0xd81e3c];

class Game {
  constructor() {
    this.state = 'loading';
    this.modeKey = 'quick';
    this.mode = MODES.quick;
    this.trackId = 'neon_circuit';

    this.save = Storage.load();
    this.quality = this.save.quality;

    this.canvas = document.getElementById('game-canvas');
    this.renderer = new Renderer(this.canvas);
    this.renderer.applyPreset(this.quality);

    this.audio = new AudioSystem();
    this.audio.setVolume(this.save.volume);
    this.audio.setMuted(this.save.muted);
    this.musicOn = this.save.music;

    this.ui = new UI();

    this.input = new InputManager({
      onCamera: () => this.onCamera(),
      onPause: () => this.onPause(),
    });

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 1200);
    this.camCtrl = new CameraController(this.camera);

    this.garage = new Garage(this.renderer, this.save);

    this.clock = new THREE.Clock();

    this.raceScene = null;
    this.raceTrack = null;
    this.raceLights = null;
    this.raceWorld = null;
    this.cars = [];
    this.player = null;
    this.raceTime = 0;
    this.totalLaps = 3;
    this.driftScore = 0;
    this.driftCombo = 1;
    this.driftIdle = 0;
    this.eliminationTimer = 0;
    this.eliminationOrder = [];
    this.raceOver = false;
    this.raceOverTimer = 0;
    this.countdown = 0;
    this.finishOrder = [];

    this.activeScene = this.garage.scene;
    this.activeCamera = this.garage.camera;

    this._bindUI();
    this._bindGlobal();
  }

  /* ================================================================ */
  /*  Boot                                                            */
  /* ================================================================ */

  async init() {
    this.ui.setLoading(0.15, 'LOADING ENGINE…');

    // warm up the garage scene (also menu backdrop)
    if (this.quality === 'high') {
      this.ui.setLoading(0.35, 'ENABLING HIGH-END RENDERING…');
      await this.renderer.enableBloom();
    } else {
      this.renderer.currentPreset = QUALITY[this.quality];
    }

    this.ui.setLoading(0.6, 'PREPARING STUDIO…');
    this.garage.scene.environment = this.renderer.envMap || null;

    this.ui.setLoading(0.85, 'READY');
    this._refreshMenuStats();
    this._buildGarageUI();
    this._buildSettingsUI();

    // Show menu after a short beat so the loading screen doesn't flash
    await new Promise((r) => setTimeout(r, 250));
    this.ui.showScreen('menu');
    this.state = 'menu';
    this.activeScene = this.garage.scene;
    this.activeCamera = this.garage.camera;

    if (this.musicOn) {
      // music starts only after a user gesture (handled in _bindGlobal)
    }

    this.loop();
  }

  _bindGlobal() {
    const kickAudio = () => {
      this.audio.init();
      this.audio.resume();
      if (this.musicOn) this.audio.startMusic();
      window.removeEventListener('pointerdown', kickAudio);
      window.removeEventListener('keydown', kickAudio);
    };
    window.addEventListener('pointerdown', kickAudio);
    window.addEventListener('keydown', kickAudio);

    window.addEventListener('resize', () => this.onResize());

    // service worker
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(() => { /* noop */ });
      });
    }
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.resize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.garage.resize(w, h);
  }

  /* ================================================================ */
  /*  UI bindings                                                     */
  /* ================================================================ */

  _bindUI() {
    // main menu
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.startRace(btn.dataset.mode);
      });
    });
    document.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.gotoScreen(btn.dataset.goto);
      });
    });

    // pause
    document.getElementById('pause-resume').addEventListener('click', () => {
      this.audio.playClick();
      this.resumeRace();
    });
    document.getElementById('pause-restart').addEventListener('click', () => {
      this.audio.playClick();
      this.startRace(this.modeKey);
    });
    document.getElementById('pause-garage').addEventListener('click', () => {
      this.audio.playClick();
      this.exitRaceTo('garage');
    });
    document.getElementById('pause-menu').addEventListener('click', () => {
      this.audio.playClick();
      this.exitRaceTo('menu');
    });

    // results
    document.getElementById('results-retry').addEventListener('click', () => {
      this.audio.playClick();
      this.startRace(this.modeKey);
    });
    document.getElementById('results-garage').addEventListener('click', () => {
      this.audio.playClick();
      this.exitRaceTo('garage');
    });
    document.getElementById('results-menu').addEventListener('click', () => {
      this.audio.playClick();
      this.exitRaceTo('menu');
    });

    // garage buttons are rebuilt in _buildGarageUI
    // settings buttons are bound in _buildSettingsUI
  }

  gotoScreen(name) {
    if (name === 'menu') {
      this.state = 'menu';
      this.activeScene = this.garage.scene;
      this.activeCamera = this.garage.camera;
      this.ui.showHUD(false);
      this.ui.showMobileControls(false);
      this.ui.showScreen('menu');
      this._refreshMenuStats();
      this.garage.rebuildCar();
    } else if (name === 'garage') {
      this.state = 'garage';
      this.activeScene = this.garage.scene;
      this.activeCamera = this.garage.camera;
      this.ui.showHUD(false);
      this.ui.showMobileControls(false);
      this.ui.showScreen('garage');
      this._refreshGarageUI();
      this.garage.rebuildCar();
    } else if (name === 'settings') {
      this.state = 'settings';
      this.ui.showScreen('settings');
      this._refreshSettingsUI();
    } else if (name === 'credits') {
      this.state = 'credits';
      this.ui.showScreen('credits');
    }
  }

  _refreshMenuStats() {
    const c = document.getElementById('menu-credits');
    if (c) c.textContent = this.save.credits.toLocaleString();
    const t = document.getElementById('menu-track');
    if (t) t.textContent = (this.save.track || 'neon_circuit').replace(/_/g, ' ').toUpperCase();
    const label = document.getElementById('menu-car-label');
    if (label) label.textContent = 'VORTEX GT';
  }

  /* ================================================================ */
  /*  Garage UI                                                       */
  /* ================================================================ */

  _buildGarageUI() {
    const buildSwatches = (containerId, items, currentId, onPick, getCost) => {
      const row = document.getElementById(containerId);
      if (!row) return;
      row.innerHTML = '';
      for (const item of items) {
        const btn = document.createElement('button');
        btn.className = 'swatch' + (item.id === currentId ? ' selected' : '');
        btn.style.background = '#' + item.color.toString(16).padStart(6, '0');
        const cost = getCost ? getCost(item) : item.cost;
        if (cost > 0) {
          const span = document.createElement('span');
          span.className = 'cost';
          span.textContent = cost;
          btn.appendChild(span);
        }
        btn.title = item.name;
        btn.addEventListener('click', () => {
          this.audio.playClick();
          onPick(item);
        });
        row.appendChild(btn);
      }
    };

    buildSwatches('paint-row', PAINTS, this.save.paint, (item) => {
      if (!this._tryBuy(item.cost)) return;
      this.save.paint = item.id;
      Storage.save(this.save);
      this.garage.setPaintColor(item.color);
      this._refreshGarageUI();
    }, (item) => (this.save.owned?.['paint_' + item.id] ? 0 : item.cost));

    buildSwatches('rim-row', RIMS, this.save.rim, (item) => {
      if (!this._tryBuy(item.cost)) return;
      this.save.rim = item.id;
      Storage.save(this.save);
      this.garage.setRimColor(item.color);
      this._refreshGarageUI();
    }, (item) => (this.save.owned?.['rim_' + item.id] ? 0 : item.cost));

    buildSwatches('light-row', LIGHTS, this.save.light, (item) => {
      if (!this._tryBuy(item.cost)) return;
      this.save.light = item.id;
      Storage.save(this.save);
      this.garage.setLightColor(item.color);
      this._refreshGarageUI();
    }, (item) => (this.save.owned?.['light_' + item.id] ? 0 : item.cost));

    // upgrades
    const upgradeRow = document.getElementById('upgrade-row');
    if (upgradeRow) {
      upgradeRow.innerHTML = '';
      for (const [key, def] of Object.entries(UPGRADES)) {
        const level = this.save.upgrades[key] || 0;
        const wrap = document.createElement('div');
        wrap.className = 'upgrade';
        const left = document.createElement('div');
        left.innerHTML = `<div class="name">${def.name}</div>`;
        const pips = document.createElement('div');
        pips.className = 'pips';
        for (let i = 0; i < def.max; i++) {
          const pip = document.createElement('div');
          pip.className = 'pip' + (i < level ? ' on' : '');
          pips.appendChild(pip);
        }
        left.appendChild(pips);
        wrap.appendChild(left);

        const buy = document.createElement('button');
        buy.className = 'buy';
        if (level >= def.max) {
          buy.textContent = 'MAX';
          buy.disabled = true;
        } else {
          buy.textContent = `${def.costs[level]} CR`;
          buy.disabled = this.save.credits < def.costs[level];
          buy.addEventListener('click', () => {
            const cost = def.costs[level];
            if (this.save.credits < cost) return;
            this.audio.playClick();
            this.save.credits -= cost;
            this.save.upgrades[key] = level + 1;
            Storage.save(this.save);
            this._refreshGarageUI();
          });
        }
        wrap.appendChild(buy);
        upgradeRow.appendChild(wrap);
      }
    }
  }

  _tryBuy(cost) {
    if (cost <= 0) return true;
    if (this.save.credits >= cost) {
      this.save.credits -= cost;
      return true;
    }
    this.audio.playBeep(180, 0.15, 0.12);
    return false;
  }

  _refreshGarageUI() {
    const credits = document.getElementById('garage-credits');
    if (credits) credits.textContent = this.save.credits.toLocaleString();
    this._buildGarageUI();
    this._refreshGarageStats();
    // refresh selected classes
    for (const [rowId, items, current] of [
      ['paint-row', PAINTS, this.save.paint],
      ['rim-row', RIMS, this.save.rim],
      ['light-row', LIGHTS, this.save.light],
    ]) {
      const row = document.getElementById(rowId);
      if (!row) continue;
      [...row.children].forEach((btn, i) => {
        btn.classList.toggle('selected', items[i].id === current);
      });
    }
  }

  _refreshGarageStats() {
    const grid = document.getElementById('garage-stats');
    if (!grid) return;
    const stats = [
      ['TOP SPEED', 1 + (this.save.upgrades.engine || 0) * 0.05],
      ['GRIP', 1 + (this.save.upgrades.grip || 0) * 0.08],
      ['NITRO', 1 + (this.save.upgrades.nitro || 0) * 0.14],
      ['ACCEL', 1 + (this.save.upgrades.engine || 0) * 0.05],
    ];
    grid.innerHTML = '';
    for (const [label, val] of stats) {
      const pct = Math.min(100, Math.round((val - 0.8) / 0.7 * 100));
      const div = document.createElement('div');
      div.className = 'stat-bar';
      div.innerHTML = `${label}<div class="track"><div class="fill" style="width:${pct}%"></div></div>`;
      grid.appendChild(div);
    }
  }

  /* ================================================================ */
  /*  Settings UI                                                     */
  /* ================================================================ */

  _buildSettingsUI() {
    document.querySelectorAll('#quality-row button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.setQuality(btn.dataset.quality);
      });
    });
    document.querySelectorAll('#track-row button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playClick();
        this.save.track = btn.dataset.track;
        Storage.save(this.save);
        this._refreshSettingsUI();
        this._refreshMenuStats();
      });
    });
    const vol = document.getElementById('volume-slider');
    vol.addEventListener('input', () => {
      this.save.volume = vol.value / 100;
      this.audio.setVolume(this.save.volume);
      Storage.save(this.save);
    });
    document.getElementById('mute-toggle').addEventListener('change', (e) => {
      this.save.muted = e.target.checked;
      this.audio.setMuted(this.save.muted);
      Storage.save(this.save);
    });
    document.getElementById('music-toggle').addEventListener('change', (e) => {
      this.save.music = e.target.checked;
      this.musicOn = this.save.music;
      if (this.musicOn) {
        this.audio.init();
        this.audio.startMusic();
      } else {
        this.audio.stopMusic();
      }
      Storage.save(this.save);
    });
    document.getElementById('reset-progress').addEventListener('click', () => {
      if (confirm('Reset all progress? This cannot be undone.')) {
        Storage.reset();
        this.save = Storage.load();
        this.quality = this.save.quality;
        this.renderer.applyPreset(this.quality);
        this.audio.setVolume(this.save.volume);
        this.audio.setMuted(this.save.muted);
        this.garage.save = this.save;
        this.garage.rebuildCar();
        this._refreshSettingsUI();
        this._refreshGarageUI();
        this._refreshMenuStats();
      }
    });
  }

  _refreshSettingsUI() {
    document.querySelectorAll('#quality-row button').forEach((b) => {
      b.classList.toggle('selected', b.dataset.quality === this.quality);
    });
    document.querySelectorAll('#track-row button').forEach((b) => {
      b.classList.toggle('selected', b.dataset.track === this.save.track);
    });
    const vol = document.getElementById('volume-slider');
    if (vol) vol.value = Math.round(this.save.volume * 100);
    const mt = document.getElementById('mute-toggle');
    if (mt) mt.checked = !!this.save.muted;
    const mu = document.getElementById('music-toggle');
    if (mu) mu.checked = !!this.save.music;
  }

  setQuality(q) {
    if (!QUALITY[q]) return;
    this.quality = q;
    this.save.quality = q;
    Storage.save(this.save);
    this.renderer.applyPreset(q);
    if (q === 'high') this.renderer.enableBloom();
    this._refreshSettingsUI();
  }

  /* ================================================================ */
  /*  Race setup                                                      */
  /* ================================================================ */

  startRace(modeKey) {
    this.modeKey = modeKey;
    this.mode = MODES[modeKey] || MODES.quick;
    this.trackId = this.save.track || 'neon_circuit';

    this.ui.hideAllScreens();
    this.ui.showHUD(true);
    this.ui.showMobileControls(true);

    this._disposeRaceScene();

    this.raceTrack = buildTrack(this.trackId);
    this.raceScene = new THREE.Scene();
    this.raceScene.background = new THREE.Color(0x05070d);
    this.raceScene.fog = new THREE.FogExp2(0x0a1420, 0.0016);
    this.raceScene.environment = this.renderer.envMap || null;

    this.raceWorld = buildWorld(this.raceScene, this.raceTrack, this.quality);
    this.raceLights = addLights(this.raceScene);

    this.cars = [];
    this.player = null;
    this.raceTime = 0;
    this.driftScore = 0;
    this.driftCombo = 1;
    this.driftIdle = 0;
    this.eliminationTimer = 0;
    this.eliminationOrder = [];
    this.raceOver = false;
    this.raceOverTimer = 0;
    this.finishOrder = [];
    this.countdown = 3.0;
    this.totalLaps = this.mode.laps || 0;

    const totalCars = 1 + this.mode.ai;

    // Player
    const playerState = createCarState({ isPlayer: true, name: 'YOU' });
    applyUpgrades(playerState, this.save.upgrades);
    const paint = PAINTS.find((p) => p.id === this.save.paint) || PAINTS[0];
    const rim = RIMS.find((r) => r.id === this.save.rim) || RIMS[0];
    const light = LIGHTS.find((l) => l.id === this.save.light) || LIGHTS[0];
    const playerCarObj = createCar({
      color: paint.color, rimColor: rim.color, lightColor: light.color,
    });
    playerState.mesh = playerCarObj;
    this.raceScene.add(playerCarObj.group);
    placeOnGrid(playerState, this.raceTrack, 0);
    this.cars.push(playerState);
    this.player = playerState;

    // AI
    for (let i = 0; i < this.mode.ai; i++) {
      const aiState = createCarState({ isPlayer: false, name: AI_NAMES[i % AI_NAMES.length] });
      applyUpgrades(aiState, { engine: 1, grip: 1, nitro: 1 });
      const aiCarObj = createCar({
        color: AI_COLORS[i % AI_COLORS.length],
        rimColor: 0x9fb4c8,
        lightColor: 0x9fe8ff,
      });
      aiState.mesh = aiCarObj;
      this.raceScene.add(aiCarObj.group);
      placeOnGrid(aiState, this.raceTrack, i + 1);
      const skill = AI_SKILLS[i % AI_SKILLS.length] * (0.9 + Math.random() * 0.12);
      aiState.ai = new AIController(aiState, this.raceTrack, skill);
      this.cars.push(aiState);
    }

    // camera
    this.camCtrl.snap(this.player);
    this.activeScene = this.raceScene;
    this.activeCamera = this.camera;

    this.state = 'race';
    this.input.clear();
    this.countdown = 3.0;

    // HUD text
    this._hudModeText = this.mode.name;
  }

  _disposeRaceScene() {
    if (!this.raceScene) return;
    this.raceScene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          for (const k in m) {
            if (m[k] && m[k].isTexture) m[k].dispose();
          }
          m.dispose();
        }
      }
    });
    this.raceScene = null;
    this.raceTrack = null;
    this.raceWorld = null;
    this.raceLights = null;
    this.cars = [];
    this.player = null;
  }

  exitRaceTo(screen) {
    this.raceOver = false;
    this.state = 'menu';
    this.ui.showHUD(false);
    this.ui.showMobileControls(false);
    this.gotoScreen(screen);
  }

  /* ================================================================ */
  /*  Pause / camera                                                  */
  /* ================================================================ */

  onPause() {
    if (this.state === 'race') {
      this.state = 'paused';
      this.ui.showScreen('pause');
    } else if (this.state === 'paused') {
      this.resumeRace();
    }
  }

  resumeRace() {
    if (this.state === 'paused') {
      this.state = 'race';
      this.ui.hideAllScreens();
      this.input.clear();
      this.clock.getDelta();
    }
  }

  onCamera() {
    if (this.state === 'race' || this.state === 'paused') {
      this.camCtrl.nextMode();
    }
  }

  /* ================================================================ */
  /*  Main loop                                                       */
  /* ================================================================ */

  loop() {
    requestAnimationFrame(() => this.loop());

    const dt = Math.min(0.05, this.clock.getDelta());

    if (this.state === 'race') {
      this.updateRace(dt);
    } else if (this.state === 'paused') {
      // frozen
    } else {
      // menu / garage / settings / credits
      this.garage.update(dt);
      this.activeScene = this.garage.scene;
      this.activeCamera = this.garage.camera;
    }

    this.renderer.render(this.activeScene, this.activeCamera);
  }

  /* ================================================================ */
  /*  Race update                                                     */
  /* ================================================================ */

  updateRace(dt) {
    if (this.countdown > 0) {
      this.countdown -= dt;
      this.input.update();
      this.input.enabled = false;
      if (this.countdown <= 0) {
        this.input.enabled = true;
        this.audio.playBeep(880, 0.2, 0.12);
      }
    }

    // inputs
    const playerInput = this.input.update();

    // ---- update every car ----
    for (const car of this.cars) {
      if (car.finished) {
        // let finished cars coast gently to a stop
        car.input.throttle = 0;
        car.input.brake = 0.15;
        car.input.steer = 0;
        car.input.handbrake = false;
        car.input.nitro = false;
      } else if (car.isPlayer) {
        car.input.throttle = playerInput.throttle;
        car.input.brake = playerInput.brake;
        car.input.steer = playerInput.steer;
        car.input.handbrake = playerInput.handbrake;
        car.input.nitro = playerInput.nitro;
      } else if (car.ai) {
        const aiInput = car.ai.update(dt, this.cars);
        car.input.throttle = aiInput.throttle;
        car.input.brake = aiInput.brake;
        car.input.steer = aiInput.steer;
        car.input.handbrake = aiInput.handbrake;
        car.input.nitro = aiInput.nitro;
      }

      if (this.countdown > 0) {
        // hold still during countdown
        car.input.throttle = 0;
        car.input.brake = 1;
        car.input.steer = 0;
        car.input.handbrake = true;
        car.input.nitro = false;
      }

      const prevNitro = car.nitroAmount;
      const result = stepCar(car, car.input, dt, this.raceTrack);

      // AI / player visuals
      car.mesh.group.position.set(car.pos.x, 0, car.pos.z);
      car.mesh.group.rotation.y = car.yaw;
      updateCarVisual(car.mesh, dt, {
        speed: car.speed,
        steer: car.steer,
        braking: car.input.brake > 0.1 && car.speed > 2,
        boosting: result.boosting,
      });

      // nitro trigger SFX (player only)
      if (car.isPlayer && result.boosting && prevNitro > 0 && car.nitroAmount > 0) {
        if (!this._nitroSfxLatch) {
          this.audio.playNitro();
          this._nitroSfxLatch = true;
        }
      } else if (!result.boosting) {
        this._nitroSfxLatch = false;
      }

      // collision SFX
      if (car.isPlayer && car.collision) {
        this.audio.playCollision();
        this.camCtrl.addShake(0.35);
      }

      // lap counting
      this._updateLap(car);
    }

    // ---- race timers ----
    if (this.countdown <= 0) {
      this.raceTime += dt;
    }

    // ---- elimination ----
    if (this.mode.type === 'elimination' && this.countdown <= 0 && !this.raceOver) {
      this.eliminationTimer += dt;
      if (this.eliminationTimer >= this.mode.interval) {
        this.eliminationTimer = 0;
        this._eliminateLast();
      }
    }

    // ---- drift challenge ----
    if (this.mode.type === 'drift' && this.countdown <= 0 && !this.raceOver) {
      const remaining = this.mode.duration - this.raceTime;
      if (remaining <= 0) {
        this._endDrift();
      } else {
        this._updateDrift(dt);
      }
    }

    // ---- finish detection ----
    if (!this.raceOver) {
      if (this.mode.type === 'race' && this.player.finished && this._allFinished()) {
        this.raceOver = true;
        this.raceOverTimer = 1.2;
      }
      if (this.mode.type === 'race' && this.player.finished && !this.raceOver) {
        // give AI a short window to cross the line
        if (this.raceOverTimer <= 0) this.raceOverTimer = 2.0;
        this.raceOverTimer -= dt;
        if (this.raceOverTimer <= 0) {
          this.raceOver = true;
        }
      }
    }
    if (this.raceOver) {
      this.raceOverTimer -= dt;
      if (this.raceOverTimer <= 0) {
        this._showResults();
        return;
      }
    }

    // ---- camera ----
    this.camCtrl.update(dt, this.player);

    // ---- shadow camera follows player ----
    if (this.raceLights && this.raceLights.sun) {
      const p = this.player.pos;
      this.raceLights.sun.position.set(p.x + 60, 120, p.z + 40);
      this.raceLights.sun.target.position.set(p.x, 0, p.z);
      this.raceLights.sun.target.updateMatrixWorld();
    }

    // ---- audio ----
    const speedRatio = Math.min(1, this.player.speed / 80);
    this.audio.updateEngine(speedRatio, this.player.input.throttle, this.state === 'race');
    this.audio.updateScreech(this.player.slip, this.player.speed);

    // ---- HUD ----
    this._updateHUD();
  }

  _allFinished() {
    if (this.mode.ai === 0) return true;
    return this.cars.every((c) => c.finished);
  }

  _updateLap(car) {
    if (this.mode.type !== 'race' && this.mode.type !== 'elimination') return;
    const N = this.raceTrack.N;
    const newLap = Math.max(0, Math.floor(car.trackIndex / N));
    if (newLap > car.lap) {
      // crossed the line
      if (car.lap >= 0) {
        const lapTime = this.raceTime - car.lapStartTime;
        if (car.lap > 0 && lapTime > 0.5 && lapTime < car.bestLap) {
          car.bestLap = lapTime;
        }
        car.lapStartTime = this.raceTime;
      }
      car.lap = newLap;

      if (this.mode.type === 'race' && car.lap >= this.mode.laps && !car.finished) {
        car.finished = true;
        car.finishTime = this.raceTime;
        if (car.isPlayer) this.audio.playBeep(1320, 0.25, 0.14);
        this.finishOrder.push(car);
      }
    }
  }

  _updateDrift(dt) {
    const p = this.player;
    const drifting = p.slip > 4 && p.speed > 12 && !p.input.handbrake;
    if (drifting) {
      this.driftIdle = 0;
      this.driftCombo = Math.min(5, this.driftCombo + dt * 0.5);
      this.driftScore += p.slip * p.speed * dt * 0.35 * this.driftCombo;
    } else {
      this.driftIdle += dt;
      if (this.driftIdle > 1.2) {
        this.driftCombo = 1;
      }
    }
  }

  _eliminateLast() {
    const active = this.cars.filter((c) => !c.eliminated);
    if (active.length <= 1) return;
    // sort by progress
    active.sort((a, b) => this._progressScore(a) - this._progressScore(b));
    const last = active[0];
    last.eliminated = true;
    this.eliminationOrder.push(last);
    if (last.isPlayer) {
      this.raceOver = true;
      this.raceOverTimer = 1.0;
    }
  }

  _progressScore(car) {
    return car.lap * this.raceTrack.N + car.trackIndex;
  }

  _endDrift() {
    this.raceOver = true;
    this.raceOverTimer = 1.0;
  }

  /* ================================================================ */
  /*  HUD                                                             */
  /* ================================================================ */

  _updateHUD() {
    const p = this.player;
    // position
    const sorted = [...this.cars].filter((c) => !c.eliminated).sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return this._progressScore(b) - this._progressScore(a);
    });
    const position = sorted.indexOf(p) + 1;

    // gear
    const gears = [0, 0.16, 0.33, 0.50, 0.68, 0.85, 1.0];
    const ratio = Math.min(1, p.speed / 80);
    let gear = 1;
    for (let i = 1; i < gears.length; i++) {
      if (ratio > gears[i]) gear = i;
    }
    const gearLabel = p.speed < 1 ? 'N' : (p.input.brake > 0.5 && p.speed < 5 ? 'R' : String(gear));

    let modeText = this._hudModeText || this.mode.name;
    if (this.countdown > 0) modeText = `STARTING IN ${Math.ceil(this.countdown)}`;
    if (this.mode.type === 'elimination') {
      modeText = `ELIMINATION · NEXT IN ${Math.max(0, Math.ceil(this.mode.interval - this.eliminationTimer))}s`;
    }
    if (this.mode.type === 'drift') {
      modeText = `DRIFT · ${Math.max(0, Math.ceil(this.mode.duration - this.raceTime))}s LEFT`;
    }

    this.ui.updateHUD({
      lap: p.lap,
      totalLaps: this.totalLaps || 1,
      position,
      totalCars: this.cars.length,
      time: this.raceTime,
      bestLap: p.bestLap,
      speedKmh: p.speed * 3.6,
      gear: gearLabel,
      nitro: (p.nitroAmount / CAR_PARAMS.nitroCapacity) * 100,
      showDrift: this.mode.type === 'drift',
      driftScore: this.driftScore,
      modeText,
    });

    this.ui.updateMinimap(this.raceTrack, this.cars, p);
  }

  /* ================================================================ */
  /*  Results                                                         */
  /* ================================================================ */

  _showResults() {
    this.state = 'results';
    this.ui.showHUD(false);
    this.ui.showMobileControls(false);
    this.ui.hideAllScreens();

    const rows = [];
    let title = 'RACE COMPLETE';
    let creditsEarned = 0;

    if (this.mode.type === 'drift') {
      title = 'DRIFT CHALLENGE';
      const score = Math.round(this.driftScore);
      creditsEarned = Math.round(score / 6);
      rows.push({ label: 'DRIFT SCORE', value: score.toLocaleString() });
      rows.push({ label: 'DURATION', value: formatTime(this.mode.duration) });
      rows.push({ label: 'CREDITS EARNED', value: creditsEarned });
    } else if (this.mode.type === 'elimination') {
      title = this.player.eliminated ? 'ELIMINATED' : 'LAST ONE STANDING';
      const survived = this.cars.length - this.eliminationOrder.length;
      if (this.player.eliminated) {
        const pos = this.eliminationOrder.indexOf(this.player) + 1;
        rows.push({ label: 'ELIMINATED', value: `${pos}${ordinal(pos)}` });
        creditsEarned = Math.max(100, 600 - pos * 80);
      } else {
        rows.push({ label: 'WINNER', value: 'YOU' });
        creditsEarned = 1500;
      }
      rows.push({ label: 'CREDITS EARNED', value: creditsEarned });
    } else {
      // standard race
      const sorted = [...this.cars].sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return this._progressScore(b) - this._progressScore(a);
      });
      const playerPos = sorted.indexOf(this.player) + 1;
      if (playerPos === 1) title = 'VICTORY';
      else title = `FINISHED ${playerPos}${ordinal(playerPos)}`;

      const creditTable = [1200, 850, 650, 500, 400, 300];
      creditsEarned = creditTable[Math.min(playerPos - 1, creditTable.length - 1)] || 250;

      for (let i = 0; i < sorted.length; i++) {
        const c = sorted[i];
        const time = c.finished ? formatTime(c.finishTime) : 'DNF';
        rows.push({
          label: `${i + 1}. ${c.name}`,
          value: `${time}${c.bestLap < Infinity ? ' · best ' + formatTime(c.bestLap) : ''}`,
          player: c.isPlayer,
        });
      }
      rows.push({ label: 'YOUR BEST LAP', value: this.player.bestLap < Infinity ? formatTime(this.player.bestLap) : '--:--' });
      rows.push({ label: 'CREDITS EARNED', value: creditsEarned });

      // save best lap
      if (this.player.bestLap < Infinity) {
        const key = `${this.trackId}_${this.modeKey}`;
        const prev = this.save.bestLaps[key];
        if (!prev || this.player.bestLap < prev) {
          this.save.bestLaps[key] = this.player.bestLap;
        }
      }
    }

    this.save.credits += creditsEarned;
    Storage.save(this.save);

    this.ui.showResults({ title, rows });
  }
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

/* ================================================================== */
/*  Boot                                                              */
/* ================================================================== */

const game = new Game();
game.init().catch((err) => {
  console.error('Fatal init error:', err);
  const txt = document.getElementById('loading-text');
  if (txt) txt.textContent = 'INIT ERROR — CHECK CONSOLE';
});
