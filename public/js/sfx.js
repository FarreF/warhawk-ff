// Tiny synthesized sound effects via WebAudio — no audio assets needed.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.engine = null;
    this.engineGain = null;
  }

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const noiseLen = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
  }

  startEngine() {
    if (!this.ctx || this.engine) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 70;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0;
    osc.connect(lp).connect(gain).connect(this.ctx.destination);
    osc.start();
    this.engine = osc;
    this.engineGain = gain;
  }

  setEngine(speed, alive) {
    if (!this.engine) return;
    this.engine.frequency.value = 55 + speed * 0.6;
    this.engineGain.gain.value = alive ? 0.035 : 0;
  }

  burst({ freq = 800, dur = 0.08, vol = 0.15, type = 'lowpass' }) {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    src.connect(f).connect(g).connect(this.ctx.destination);
    src.start();
    src.stop(this.ctx.currentTime + dur);
  }

  tone(freq, dur, vol = 0.08, type = 'square') {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  gun() {
    this.burst({ freq: 1800, dur: 0.06, vol: 0.08, type: 'bandpass' });
  }

  boom(big) {
    this.burst({ freq: big ? 220 : 380, dur: big ? 0.8 : 0.4, vol: big ? 0.3 : 0.18 });
  }

  launch() {
    this.burst({ freq: 900, dur: 0.5, vol: 0.12 });
  }

  hit() {
    this.tone(1300, 0.05, 0.07);
  }

  lockTick() {
    this.tone(740, 0.04, 0.05);
  }

  locked() {
    this.tone(980, 0.12, 0.08);
  }
}
