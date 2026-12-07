// audio.js — every sound in the game is synthesised with WebAudio at run
// time. There are no audio files and no network requests: a whistle is two
// detuned square tones, a kick is a filtered noise thump, and the crowd is
// shaped white noise that swells after a goal.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crowdGain = null;
    this.crowdSource = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.startCrowdBed();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  // A low, constant murmur of the crowd that sits under everything.
  startCrowdBed() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.018;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    this.crowdSource = src;
    this.crowdGain = gain;
  }

  // The crowd erupts: the bed swells, then settles back over a few seconds.
  cheer(big = true) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const g = this.crowdGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(big ? 0.22 : 0.10, t + 0.15);
    g.exponentialRampToValueAtTime(0.018, t + (big ? 3.2 : 1.6));
  }

  groan() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const g = this.crowdGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.07, t + 0.12);
    g.exponentialRampToValueAtTime(0.018, t + 1.4);
  }

  tone(freq, dur, type = 'square', vol = 0.12, when = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  whistle(times = 1) {
    if (!this.ctx) return;
    for (let i = 0; i < times; i++) {
      this.tone(2350, 0.28, 'square', 0.07, i * 0.34);
      this.tone(2480, 0.28, 'square', 0.05, i * 0.34);
    }
  }

  kick(power = 0.5) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.09);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900 + power * 1200;
    const gain = ctx.createGain();
    gain.gain.value = 0.25 + power * 0.35;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t);
  }

  pass() { this.kick(0.25); }
  bounce() { this.tone(180, 0.06, 'sine', 0.08); }
  click() { this.tone(660, 0.05, 'sine', 0.06); }
  save() { this.tone(520, 0.12, 'triangle', 0.12); this.tone(780, 0.14, 'triangle', 0.10, 0.08); }
  post() { this.tone(1180, 0.22, 'triangle', 0.14); this.tone(880, 0.3, 'triangle', 0.10, 0.05); }
}
