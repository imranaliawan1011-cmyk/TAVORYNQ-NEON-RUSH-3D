export class UI {
  constructor() {
    this.screens = {
      loading: document.getElementById('loading-screen'),
      menu: document.getElementById('menu-screen'),
      garage: document.getElementById('garage-screen'),
      settings: document.getElementById('settings-screen'),
      credits: document.getElementById('credits-screen'),
      pause: document.getElementById('pause-screen'),
      results: document.getElementById('results-screen'),
    };
    this.hud = document.getElementById('hud');
    this.mobileControls = document.getElementById('mobile-controls');
    this.minimap = document.getElementById('minimap');
    this.minimapCtx = this.minimap ? this.minimap.getContext('2d') : null;
    this._minimapCache = null;
    this._frame = 0;
  }

  showScreen(name) {
    for (const [key, el] of Object.entries(this.screens)) {
      if (!el) continue;
      el.classList.toggle('active', key === name);
    }
  }

  hideAllScreens() {
    for (const el of Object.values(this.screens)) {
      if (el) el.classList.remove('active');
    }
  }

  setLoading(progress, text) {
    const bar = document.getElementById('loader-bar');
    const txt = document.getElementById('loading-text');
    if (bar) bar.style.width = `${Math.round(progress * 100)}%`;
    if (txt && text) txt.textContent = text;
  }

  showHUD(show) {
    this.hud.classList.toggle('hidden', !show);
  }

  showMobileControls(show) {
    this.mobileControls.classList.toggle('hidden', !show);
    this.mobileControls.classList.toggle('visible', show);
  }

  updateHUD(data) {
    const el = (id, val) => {
      const e = document.getElementById(id);
      if (e) e.textContent = val;
    };
    el('hud-lap', `${Math.min(data.lap + 1, data.totalLaps)}/${data.totalLaps}`);
    el('hud-pos', `${data.position}/${data.totalCars}`);
    el('hud-time', formatTime(data.time));
    el('hud-best', data.bestLap === Infinity ? '--:--' : formatTime(data.bestLap));
    el('hud-speed', Math.round(data.speedKmh));
    el('hud-gear', data.gear);
    const nitroFill = document.getElementById('hud-nitro');
    if (nitroFill) nitroFill.style.width = `${Math.round(data.nitro)}%`;

    const driftEl = document.getElementById('hud-drift');
    if (driftEl) {
      driftEl.classList.toggle('visible', data.showDrift);
      const b = driftEl.querySelector('b');
      if (b) b.textContent = Math.round(data.driftScore);
    }
    const modeEl = document.getElementById('hud-mode');
    if (modeEl) modeEl.textContent = data.modeText || '';
  }

  updateMinimap(track, cars, player) {
    if (!this.minimapCtx || !track) return;
    this._frame++;
    if (this._frame % 3 !== 0) return;

    const ctx = this.minimapCtx;
    const W = this.minimap.width;
    const H = this.minimap.height;

    if (!this._minimapCache || this._minimapCache.trackId !== track.id) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const s of track.samples) {
        if (s.p.x < minX) minX = s.p.x;
        if (s.p.x > maxX) maxX = s.p.x;
        if (s.p.z < minZ) minZ = s.p.z;
        if (s.p.z > maxZ) maxZ = s.p.z;
      }
      const pad = 8;
      const spanX = maxX - minX;
      const spanZ = maxZ - minZ;
      const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
      const ox = (W - spanX * scale) / 2;
      const oy = (H - spanZ * scale) / 2;
      const pts = track.samples.map((s) => ({
        x: ox + (s.p.x - minX) * scale,
        y: oy + (s.p.z - minZ) * scale,
      }));
      this._minimapCache = {
        trackId: track.id,
        pts,
        minX, minZ, scale, ox, oy,
      };
    }

    const cache = this._minimapCache;
    ctx.clearRect(0, 0, W, H);

    // track path
    ctx.beginPath();
    for (let i = 0; i <= cache.pts.length; i++) {
      const p = cache.pts[i % cache.pts.length];
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // cars
    for (const car of cars) {
      const x = cache.ox + (car.pos.x - cache.minX) * cache.scale;
      const y = cache.oy + (car.pos.z - cache.minZ) * cache.scale;
      ctx.beginPath();
      ctx.arc(x, y, car === player ? 4 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = car === player ? '#00ff9d' : '#ff5d8f';
      ctx.fill();
    }
  }

  showResults(data) {
    const title = document.getElementById('results-title');
    const body = document.getElementById('results-body');
    title.textContent = data.title;
    body.innerHTML = '';
    for (const row of data.rows) {
      const div = document.createElement('div');
      div.className = 'result-row' + (row.player ? ' player' : '');
      div.innerHTML = `<span>${row.label}</span><b>${row.value}</b>`;
      body.appendChild(div);
    }
    this.showScreen('results');
  }
}

export function formatTime(sec) {
  if (!isFinite(sec)) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec * 100) % 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}
