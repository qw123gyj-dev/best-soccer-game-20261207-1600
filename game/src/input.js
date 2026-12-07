// input.js — keyboard and mouse state, kept in one place so the game loop
// never touches DOM events directly. Keys are tracked by code, the mouse in
// canvas pixels, and clicks are queued so a fast click is never missed
// between frames.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressedSet = new Set(); // edge triggers, cleared once per frame
    this.mouse = { x: 0, y: 0, inside: false };
    this.clickQueue = [];   // {x, y, button} in canvas pixels
    this.anyKey = false;
    this.onFirstGesture = null;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        this.pressedSet.add(e.code); // a down+up inside one frame still counts
        this.anyKey = true;
        this.wakeAudio();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
      this.mouse.inside = true;
    });
    canvas.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    canvas.addEventListener('mousedown', (e) => {
      const r = canvas.getBoundingClientRect();
      this.clickQueue.push({
        x: (e.clientX - r.left) * (canvas.width / r.width),
        y: (e.clientY - r.top) * (canvas.height / r.height),
        button: e.button,
      });
      this.wakeAudio();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  wakeAudio() { if (this.onFirstGesture) this.onFirstGesture(); }

  down(...codes) { return codes.some((c) => this.keys.has(c)); }

  // True if the key went down since the last frame ended (edge trigger).
  pressed(code) { return this.pressedSet.has(code); }

  // Call once per frame, after the game has read pressed().
  endFrame() { this._prev = new Set(this.keys); this.pressedSet.clear(); }

  moveVector() {
    let x = 0, y = 0;
    if (this.down('KeyA', 'ArrowLeft')) x -= 1;
    if (this.down('KeyD', 'ArrowRight')) x += 1;
    if (this.down('KeyW', 'ArrowUp')) y -= 1;
    if (this.down('KeyS', 'ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    return { x, y };
  }

  takeClicks() {
    const out = this.clickQueue;
    this.clickQueue = [];
    return out;
  }
}
