export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.initialized = false;
    this.volume = 0.7;
    this.muted = false;
    this.musicPlaying = false;
    this.musicTimer = null;
    this.musicStep = 0;
    this.engine = null;
    this.noise = null;
    this.musicGain = null;
  }

  init() {
    if (this.initialized) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);
    this.initialized = true;
    this._setupEngine();
    this._setupNoise();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  _setupEngine() {
    const ctx = this.ctx;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 900;
    this.engineFilter.Q.value = 4;

    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc1.frequency.value = 60;

    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'square';
    this.osc2.frequency.value = 60.5;

    const g2 = ctx.createGain();
    g2.gain.value = 0.45;

    this.osc1.connect(this.engineFilter);
    this.osc2.connect(g2);
    g2.connect(this.engineFilter);

    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);

    this.osc1.start();
    this.osc2.start();
  }

  _setupNoise() {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;

    this.noiseSrc = ctx.createBufferSource();
    this.noiseSrc.buffer = buffer;
    this.noiseSrc.loop = true;

    this.screechFilter = ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 2400;
    this.screechFilter.Q.value = 1.4;

    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;

    this.noiseSrc.connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.master);
    this.noiseSrc.start();
  }

  updateEngine(speedRatio, throttle, active) {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;

    // simulated 6-speed gearbox
    const gears = [0, 0.16, 0.33, 0.50, 0.68, 0.85, 1.0];
    let gear = 0;
    for (let i = 1; i < gears.length; i++) {
      if (speedRatio > gears[i]) gear = i;
    }
    const low = gears[gear] ?? 0;
    const high = gears[gear + 1] ?? 1;
    const rpm = THREE_clamp((speedRatio - low) / Math.max(0.01, high - low), 0, 1);

    const freq = 58 + rpm * 250;
    this.osc1.frequency.setTargetAtTime(freq, t, 0.05);
    this.osc2.frequency.setTargetAtTime(freq * 1.012, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(380 + rpm * 2400, t, 0.08);

    const gain = active ? 0.06 + throttle * 0.13 : 0;
    this.engineGain.gain.setTargetAtTime(gain, t, 0.12);
  }

  updateScreech(slip, speed) {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const amount = Math.min(1, Math.max(0, (slip - 2.5) / 10)) * Math.min(1, speed / 18);
    this.screechGain.gain.setTargetAtTime(amount * 0.16, t, 0.06);
    this.screechFilter.frequency.setTargetAtTime(1600 + amount * 1800, t, 0.1);
  }

  playNitro() {
    if (!this.initialized) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(1400, t + 0.3);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.6);
  }

  playCollision() {
    if (!this.initialized) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.26);
  }

  playClick() {
    if (!this.initialized) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(1320, t + 0.05);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  playBeep(freq = 440, dur = 0.12, vol = 0.09) {
    if (!this.initialized) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  startMusic() {
    if (!this.initialized || this.musicPlaying) return;
    this.musicPlaying = true;
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.11;
    this.musicGain.connect(this.master);
    this.musicStep = 0;
    this.musicTimer = setInterval(() => this._musicTick(), 140);
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.musicGain) {
      try { this.musicGain.disconnect(); } catch (e) { /* noop */ }
      this.musicGain = null;
    }
  }

  _musicTick() {
    if (!this.musicPlaying || !this.ctx) return;
    const scale = [0, 3, 5, 7, 10]; // minor pentatonic
    const root = 55; // A1
    const step = this.musicStep++;
    if (step % 4 === 0) {
      this._note(root * 2, 0.28, 'sawtooth', 0.35);
    }
    const note = scale[step % scale.length];
    const octave = step % 8 < 4 ? 4 : 8;
    const freq = root * Math.pow(2, note / 12) * octave;
    this._note(freq, 0.11, 'square', 0.18);
  }

  _note(freq, dur, type, vol) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}

function THREE_clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
