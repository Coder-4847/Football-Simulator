/** Small synthesised set: boots on turf, interface clicks, gate chimes and open-air ambience. */
export class Sound {
  private c: AudioContext | null = null; private out!: GainNode; private noise!: AudioBuffer; private vol = 0.7;
  start(): void {
    if (this.c) { void this.c.resume(); return; } try { this.c = new AudioContext(); } catch { return; }
    const c = this.c; this.out = c.createGain(); this.out.gain.value = this.vol; this.out.connect(c.destination); this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 320; g.gain.value = 0.03; s.connect(f).connect(g).connect(this.out); s.start();
  }
  volume(v: number): void { this.vol = v * v; if (this.c) this.out.gain.setTargetAtTime(this.vol, this.c.currentTime, 0.05); }
  private burst(freq: number, q: number, gain: number, len: number, type: BiquadFilterType = 'bandpass'): void { const c = this.c; if (!c) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 1.5, len + 0.02); }
  step(speed: number): void { const k = Math.min(1, speed / 8); this.burst(110 + Math.random() * 50, 0.8, 0.16 + 0.3 * k, 0.09, 'lowpass'); this.burst(1900 + Math.random() * 900, 0.7, 0.015 + 0.05 * k, 0.05 + 0.03 * k); }
  tone(f: number, len = 0.12, gain = 0.1, type: OscillatorType = 'sine'): void { const c = this.c; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len); }
  tick(): void { this.tone(1250, 0.035, 0.035, 'triangle'); }
  ok(): void { this.tone(660, 0.08, 0.06, 'triangle'); this.tone(990, 0.12, 0.05, 'triangle'); }
  gate(i: number): void { this.tone(620 + i * 45, 0.18, 0.11); this.tone((620 + i * 45) * 1.5, 0.12, 0.05); }
  finish(): void { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 0.1, 'triangle'), i * 90)); }
  /** boot on ball: a low thump with a leather slap on top, harder with speed */
  kick(speed: number): void { const k = Math.min(1, speed / 30); this.burst(95 + 60 * k, 0.9, 0.35 + 0.75 * k, 0.12, 'lowpass'); this.burst(900 + 900 * k, 0.8, 0.05 + 0.3 * k, 0.05); this.tone(150 - 40 * k, 0.07 + 0.05 * k, 0.05 + 0.22 * k); }
  tap(speed: number): void { const k = Math.min(1, speed / 12); this.burst(240, 0.8, 0.1 + 0.2 * k, 0.06, 'lowpass'); this.burst(1200, 0.8, 0.015 + 0.04 * k, 0.03); }
  bounce(speed: number): void { const k = Math.min(1, speed / 9); if (k > 0.08) this.burst(150, 0.7, 0.32 * k, 0.08, 'lowpass'); }
  post(speed: number): void { const k = Math.min(1, speed / 20); for (const [f, a] of [[523, 0.2], [1310, 0.12], [2160, 0.07]] as const) this.tone(f, 0.55, a * (0.3 + k)); this.burst(2400, 1, 0.2 * k, 0.04); }
  net(speed: number): void { const k = Math.min(1, speed / 20); this.burst(2600, 0.5, 0.12 + 0.3 * k, 0.28, 'bandpass'); this.burst(700, 0.5, 0.1 + 0.2 * k, 0.2); }
  board(speed: number): void { this.burst(130, 1, Math.min(0.6, speed / 22), 0.16, 'lowpass'); }
  /** cloth and studs through the grass */
  slide(): void { this.burst(700, 0.5, 0.35, 0.55); this.burst(180, 0.7, 0.4, 0.35, 'lowpass'); }
  thump(k = 1): void { this.burst(95, 0.8, 0.55 * k, 0.14, 'lowpass'); this.burst(420, 0.6, 0.12 * k, 0.08); }
  swish(): void { this.burst(1500, 0.7, 0.06, 0.12); }
  gloves(): void { this.burst(420, 0.8, 0.45, 0.07); this.burst(120, 0.8, 0.4, 0.09, 'lowpass'); }
  whistle(long = false): void { const c = this.c; if (!c) return; const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain(), t = c.currentTime, d = long ? 0.7 : 0.28; o.type = 'square'; o.frequency.value = 2350; l.frequency.value = 38; lg.gain.value = 130; l.connect(lg).connect(o.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.02); g.gain.setValueAtTime(0.035, t + d - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(this.out); o.start(t); l.start(t); o.stop(t + d); l.stop(t + d); }
}
