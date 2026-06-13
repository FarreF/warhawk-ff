// Synthesized sound via WebAudio — no audio assets. Layered engine (two
// oscillators + wind noise that track speed), explosions with low rumble,
// weapon sounds, lock beeps and a quiet ambient music loop.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.engine = null;
    this.music = null;
  }

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  // --- engine ---------------------------------------------------------------

  startEngine() {
    if (!this.ctx || this.engine) return;
    const low = this.ctx.createOscillator();
    low.type = 'sawtooth';
    low.frequency.value = 60;
    const high = this.ctx.createOscillator();
    high.type = 'square';
    high.frequency.value = 120;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    const oscGain = this.ctx.createGain();
    oscGain.gain.value = 0;

    // wind: filtered looping noise that rises with speed
    const wind = this.ctx.createBufferSource();
    wind.buffer = this.noiseBuf;
    wind.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700;
    bp.Q.value = 0.6;
    const windGain = this.ctx.createGain();
    windGain.gain.value = 0;

    low.connect(lp);
    high.connect(lp);
    lp.connect(oscGain).connect(this.master);
    wind.connect(bp).connect(windGain).connect(this.master);
    low.start();
    high.start();
    wind.start();

    this.engine = { low, high, oscGain, bp, windGain };
  }

  setEngine(speed, alive) {
    if (!this.engine) return;
    const e = this.engine;
    const k = Math.min(1, speed / 140);
    e.low.frequency.value = 52 + speed * 0.55;
    e.high.frequency.value = 104 + speed * 1.1;
    e.bp.frequency.value = 500 + speed * 6;
    e.oscGain.gain.value = alive ? 0.05 : 0;
    e.windGain.gain.value = alive ? 0.02 + k * 0.06 : 0;
  }

  // --- one-shots ------------------------------------------------------------

  _noise({ freq = 800, dur = 0.08, vol = 0.15, type = 'lowpass', Q = 1 }) {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = Q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    src.connect(f).connect(g).connect(this.master);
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
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  gun() {
    this._noise({ freq: 1700, dur: 0.06, vol: 0.07, type: 'bandpass', Q: 1.5 });
    this.tone(180, 0.05, 0.04, 'square');
  }

  boom(big) {
    this._noise({ freq: big ? 260 : 420, dur: big ? 0.7 : 0.35, vol: big ? 0.28 : 0.16 });
    if (big) {
      // sub rumble
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(90, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(30, this.ctx.currentTime + 0.6);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.7);
      osc.connect(g).connect(this.master);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.7);
    }
  }

  launch() {
    this._noise({ freq: 1000, dur: 0.5, vol: 0.12, type: 'highpass' });
  }

  hit() {
    this.tone(1320, 0.05, 0.07);
  }

  lockTick() {
    this.tone(740, 0.04, 0.05);
  }

  locked() {
    this.tone(990, 0.12, 0.08);
  }

  // --- ambient music --------------------------------------------------------

  startMusic() {
    if (!this.ctx || this.music) return;
    const scale = [0, 3, 5, 7, 10]; // minor pentatonic
    const root = 220;
    let step = 0;
    const beat = () => {
      if (this.muted) return;
      const t = this.ctx.currentTime;
      // soft pad chord every 4 beats
      if (step % 4 === 0) {
        for (const semi of [0, 7, 10]) {
          const f = root * Math.pow(2, semi / 12) * 0.5;
          this._pad(f, 2.4, 0.018);
        }
      }
      // gentle arpeggio
      const semi = scale[(step * 2) % scale.length];
      const f = root * Math.pow(2, semi / 12) * (step % 8 < 4 ? 1 : 1.5);
      this._pad(f, 0.5, 0.02, 'triangle');
      step++;
    };
    this.music = setInterval(beat, 480);
  }

  _pad(freq, dur, vol, type = 'sine') {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(t + dur + 0.05);
  }

  burst(opts) {
    this._noise(opts);
  }
}
