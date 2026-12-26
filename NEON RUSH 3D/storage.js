const KEY = 'neon-rush-3d-save-v1';

const DEFAULTS = {
  credits: 1500,
  paint: 'neon_green',
  rim: 'silver',
  light: 'cyan',
  upgrades: { engine: 0, grip: 0, nitro: 0 },
  quality: 'high',
  volume: 0.7,
  muted: false,
  music: false,
  track: 'neon_circuit',
  bestLaps: {},
};

export class Storage {
  static load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return { ...DEFAULTS, upgrades: { ...DEFAULTS.upgrades } };
      const data = JSON.parse(raw);
      return {
        ...DEFAULTS,
        ...data,
        upgrades: { ...DEFAULTS.upgrades, ...(data.upgrades || {}) },
        bestLaps: { ...DEFAULTS.bestLaps, ...(data.bestLaps || {}) },
      };
    } catch (e) {
      return { ...DEFAULTS, upgrades: { ...DEFAULTS.upgrades } };
    }
  }

  static save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      /* ignore quota errors */
    }
  }

  static reset() {
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  }
}
