// =====================================================================
//  Keyboard input
// =====================================================================

const BLOCK_DEFAULT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class Input {
  constructor() {
    this.keys = new Set();
    this.enabled = true;      // false while a menu is open: the character ignores keys
    this.jumpPressed = false; // edge-triggered, consumed by the player
    this.pressed = new Set(); // edge-triggered key presses (E, T, G, F…)
    this.listeners = new Map();

    window.addEventListener('keydown', (e) => {
      if (BLOCK_DEFAULT.has(e.code)) e.preventDefault();
      if (e.code === 'Space' && !e.repeat) this.jumpPressed = true;
      if (!e.repeat) this.pressed.add(e.code);
      if (!e.repeat) this.listeners.get(e.code)?.forEach((fn) => fn());
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Releasing keys while the tab is unfocused would otherwise leave them "stuck".
    window.addEventListener('blur', () => { this.keys.clear(); this.pressed.clear(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.keys.clear(); this.pressed.clear(); } });
  }

  isDown(...codes) { return codes.some((c) => this.keys.has(c)); }

  /** Movement axes: x = right(+)/left(-), y = forward(+)/back(-). Unnormalized. */
  moveAxes() {
    if (!this.enabled) return { x: 0, y: 0 };
    const x = (this.isDown('KeyD', 'ArrowRight') ? 1 : 0) - (this.isDown('KeyA', 'ArrowLeft') ? 1 : 0);
    const y = (this.isDown('KeyW', 'ArrowUp') ? 1 : 0) - (this.isDown('KeyS', 'ArrowDown') ? 1 : 0);
    return { x, y };
  }

  get sprint() { return this.enabled && this.isDown('ShiftLeft', 'ShiftRight'); }

  consumeJump() {
    const p = this.jumpPressed && this.enabled;
    this.jumpPressed = false;
    return p;
  }

  /** True once per physical key press. */
  consume(code) {
    const p = this.enabled && this.pressed.has(code);
    this.pressed.delete(code);
    return p;
  }

  /** Forget presses nobody consumed this frame (avoids stale triggers). */
  endFrame() { this.pressed.clear(); this.jumpPressed = false; }

  onKey(code, fn) {
    if (!this.listeners.has(code)) this.listeners.set(code, []);
    this.listeners.get(code).push(fn);
  }
}
