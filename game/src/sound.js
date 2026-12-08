// Sound: every effect is synthesised with Web Audio, so the game needs no
// audio files and stays fully offline. Created lazily on the first gesture.

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.cheerGain = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(dur, vol, filterFreq) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(t0);
  }

  // A boot on the ball: low thump plus a touch of noise.
  playKick(power = 1) {
    this._tone(110, 0.09, 'sine', 0.5 * power, 55);
    this._noise(0.06, 0.18 * power, 900);
  }

  // A soft pass: a short mid blip.
  playPass() {
    this._tone(620, 0.07, 'triangle', 0.22, 840);
  }

  // The referee's whistle: two sharp blasts for a goal, one long for full time.
  playWhistle(blasts = 1) {
    if (!this.ctx || this.muted) return;
    for (let i = 0; i < blasts; i++) {
      const delay = i * 0.28;
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2150, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      gain.gain.setValueAtTime(0.12, t0 + 0.2);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    }
  }

  // The crowd after a goal: a noise swell with a rising three-note cheer.
  playGoalCheer() {
    this._noise(1.4, 0.4, 1100);
    this._tone(523, 0.16, 'triangle', 0.2);
    setTimeout(() => this._tone(659, 0.16, 'triangle', 0.2), 130);
    setTimeout(() => this._tone(784, 0.3, 'triangle', 0.24), 260);
  }

  // A post hit: a metallic ping.
  playPost() {
    this._tone(1180, 0.22, 'sine', 0.3, 880);
  }
}
