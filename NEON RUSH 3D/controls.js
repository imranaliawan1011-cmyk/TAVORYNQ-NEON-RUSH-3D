export class InputManager {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.keys = new Set();
    this.touch = new Map();
    this.state = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    this.enabled = true;
    this._bindKeyboard();
    this._bindTouch();
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      if (e.repeat) return;
      this.keys.add(k);
      if (k === 'c') this.callbacks.onCamera?.();
      if (k === 'escape') this.callbacks.onPause?.();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touch.clear();
    });
  }

  _bindTouch() {
    document.querySelectorAll('[data-touch]').forEach((btn) => {
      const action = btn.dataset.touch;
      const set = (v) => {
        if (action === 'camera') {
          if (v) this.callbacks.onCamera?.();
          return;
        }
        this.touch.set(action, v);
      };
      const down = (e) => {
        e.preventDefault();
        try { btn.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
        set(true);
        btn.classList.add('active');
      };
      const up = (e) => {
        e.preventDefault();
        set(false);
        btn.classList.remove('active');
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', () => {
        set(false);
        btn.classList.remove('active');
      });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  update() {
    const k = this.keys;
    const t = this.touch;
    if (!this.enabled) {
      this.state.throttle = 0;
      this.state.brake = 0;
      this.state.steer = 0;
      this.state.handbrake = false;
      this.state.nitro = false;
      return this.state;
    }

    const accel = (k.has('w') || k.has('arrowup') || t.get('accel')) ? 1 : 0;
    const brake = (k.has('s') || k.has('arrowdown') || t.get('brake')) ? 1 : 0;
    const left = (k.has('a') || k.has('arrowleft') || t.get('left')) ? 1 : 0;
    const right = (k.has('d') || k.has('arrowright') || t.get('right')) ? 1 : 0;

    this.state.throttle = accel;
    this.state.brake = brake;
    // steer: +1 = left (yaw increase), -1 = right
    this.state.steer = left - right;
    this.state.handbrake = k.has(' ') || !!t.get('handbrake');
    this.state.nitro = k.has('shift') || !!t.get('nitro');

    return this.state;
  }

  clear() {
    this.keys.clear();
    this.touch.clear();
  }
}
