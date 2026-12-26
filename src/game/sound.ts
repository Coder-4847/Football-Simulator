type Clip = 'bed' | 'rise' | 'chant' | 'roar' | 'ooh' | 'groan' | 'clap';
const CLIPS: Clip[] = ['bed', 'rise', 'chant', 'roar', 'ooh', 'groan', 'clap'];
/** what the stands are doing */
export interface Mood { /** 0 empty to 1 full house */ full: number; /** how close to a goal it feels */ heat: number; /** heard from the menus or a pause */ far: boolean; rain: boolean }

/** Boots, ball, whistle and interface are synthesised; the crowd is layered from recordings (see README). */
export class Sound {
  private c: AudioContext | null = null; private out!: GainNode; private fx!: GainNode; private stands!: GainNode; private muffle!: BiquadFilterNode; private duck!: GainNode; private noise!: AudioBuffer; private vol = 0.7; private crowdVol = 0.8;
  private clips = new Map<Clip, AudioBuffer>(); private loops: Partial<Record<Clip, GainNode>> = {}; private rainG!: GainNode; private heat = 0; private chantIn = 14; private hush = 0; private blasts: AudioBuffer[] = [];
  constructor(private base = '') {}
  start(): void {
    if (this.c) { if (this.c.state !== 'running') void this.c.resume(); return; } try { this.c = new AudioContext(); } catch { return; }
    const c = this.c, gain = (v: number, to: AudioNode): GainNode => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; }, lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 6; lim.attack.value = 0.004; lim.release.value = 0.18; lim.connect(c.destination); this.out = gain(this.vol, lim); this.fx = gain(1, this.out);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // the bowl answers back a little
    const n = Math.floor(c.sampleRate * 1.5), ir = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.5 - 0.35 * t); q[i] = lp * Math.exp(-5.5 * t) * (i < c.sampleRate * 0.045 ? 0 : 1); } } const cv = c.createConvolver(); cv.buffer = ir; cv.connect(gain(0.22, this.out)); this.fx.connect(cv);
    this.duck = gain(1, this.out); this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 900; this.muffle.connect(this.duck); this.stands = gain(this.crowdVol, this.muffle);
    const r = c.createBufferSource(), f = c.createBiquadFilter(); r.buffer = this.noise; r.loop = true; f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 0.35; this.rainG = gain(0, this.out); r.connect(f).connect(this.rainG); r.start(); this.blasts = [this.blast(0.24), this.blast(0.95)];
    if (this.base) for (const k of CLIPS) void fetch(`${this.base}sound/${k}.mp3`).then((q) => (q.ok ? q.arrayBuffer() : Promise.reject(new Error(String(q.status))))).then((b) => c.decodeAudioData(b)).then((b) => { this.clips.set(k, b); if (k === 'bed' || k === 'rise') this.loop(k); }).catch(() => { /* the match goes on in silence */ });
  }
  /** loops and one-shots that are ready */ get ready(): string[] { return [...this.clips.keys()]; }
  private loop(k: Clip): void { const c = this.c!, b = this.clips.get(k)!, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; /* mp3 pads the ends */ s.loopStart = 0.06; s.loopEnd = b.duration - 0.06; g.gain.value = 0; s.connect(g).connect(this.stands); s.start(0, Math.random() * b.duration * 0.8); this.loops[k] = g; }
  volume(v: number, crowd = 0.8): void { this.vol = v * v; this.crowdVol = crowd * crowd * 1.5; if (this.c) { this.out.gain.setTargetAtTime(this.vol, this.c.currentTime, 0.05); this.stands.gain.setTargetAtTime(this.crowdVol, this.c.currentTime, 0.05); } }
  /** the noise follows the play: quick to rise, slow to settle */
  mood(m: Mood, dt: number): void {
    const c = this.c; if (!c) return; const t = c.currentTime, to = m.far ? 0 : m.heat; this.heat += (to - this.heat) * Math.min(1, dt * (to > this.heat ? 2.2 : 0.5)); this.hush = Math.max(0, this.hush - dt); const h = this.heat * this.heat; this.loops.bed?.gain.setTargetAtTime(m.full * (m.far ? 0.45 : 0.62 + 0.4 * h), t, 0.25); this.loops.rise?.gain.setTargetAtTime(m.full * h * 1.05, t, 0.2);
    this.muffle.frequency.setTargetAtTime(m.far ? 620 : 15000, t, 0.12); this.rainG.gain.setTargetAtTime(m.rain ? (m.far ? 0.008 : 0.026) : 0, t, 0.4); if (m.far || m.full < 0.6) return; if ((this.chantIn -= dt) < 0 && this.heat < 0.55) { this.chantIn = 32 + Math.random() * 38; this.once('chant', 0.75, (Math.random() - 0.5) * 1.1, 0.96 + Math.random() * 0.08); }
  }
  private once(k: Clip, gain: number, pan = 0, rate = 1, wait = 0): void { const c = this.c, b = this.clips.get(k); if (!c || !b) return; const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = pan; s.connect(g).connect(p).connect(this.stands); s.start(c.currentTime + wait); }
  /** a goal: everything from the home end, or a corner of noise and a groan */
  goal(home: boolean): void { this.heat = 1; this.chantIn = Math.max(this.chantIn, 16); if (home) { this.once('roar', 1.25); this.once('clap', 0.8, 0.2, 1, 5); } else { this.once('groan', 1.15); this.once('roar', 0.42, 0.75, 1.03, 0.1); } }
  near(home: boolean): void { if (this.hush > 0) return; this.hush = 1.6; this.once('ooh', home ? 1.15 : 0.55, home ? 0 : 0.6, 0.94 + Math.random() * 0.12); if (home && Math.random() < 0.5) this.once('clap', 0.45, -0.2, 1, 1.1); }
  moan(k = 0.8): void { if (this.hush > 0) return; this.hush = 2.5; this.once('groan', k, 0, 0.95 + Math.random() * 0.1); }
  clap(k = 0.6): void { if (this.hush > 0) return; this.hush = 3; this.once('clap', k, (Math.random() - 0.5) * 0.6, 0.97 + Math.random() * 0.06); }
  cheer(k = 0.6): void { this.once('roar', k); }
  private burst(freq: number, q: number, gain: number, len: number, type: BiquadFilterType = 'bandpass', to = 0): void { const c = this.c; if (!c) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.noise; f.type = type; f.frequency.value = freq; if (to) f.frequency.exponentialRampToValueAtTime(to, t + len); f.Q.value = q; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(this.fx); s.start(t, Math.random() * 1.5, len + 0.02); }
  step(speed: number): void { const k = Math.min(1, speed / 8); this.burst(110 + Math.random() * 50, 0.8, 0.16 + 0.3 * k, 0.09, 'lowpass'); this.burst(1900 + Math.random() * 900, 0.7, 0.015 + 0.05 * k, 0.05 + 0.03 * k); }
  tone(f: number, len = 0.12, gain = 0.1, type: OscillatorType = 'sine', to = 0, dry = true): void { const c = this.c; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len * 0.8); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(dry ? this.out : this.fx); o.start(t); o.stop(t + len); }
  tick(): void { this.tone(1250, 0.035, 0.035, 'triangle'); }
  ok(): void { this.tone(660, 0.08, 0.06, 'triangle'); this.tone(990, 0.12, 0.05, 'triangle'); }
  gate(i: number): void { this.tone(620 + i * 45, 0.18, 0.11); this.tone((620 + i * 45) * 1.5, 0.12, 0.05); }
  finish(): void { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 0.1, 'triangle'), i * 90)); }
  /** boot on ball: the skin gives, then the air inside rings low, with a slap on top that grows with speed */
  kick(speed: number): void { const k = Math.min(1, speed / 30), j = 0.92 + Math.random() * 0.16; this.tone((165 + 40 * k) * j, 0.09 + 0.06 * k, 0.16 + 0.5 * k, 'sine', 58, false); this.burst(130 + 60 * k, 0.9, 0.3 + 0.7 * k, 0.1, 'lowpass'); this.burst((950 + 1100 * k) * j, 0.7, 0.05 + 0.36 * k, 0.045); this.burst(3800, 0.6, 0.02 + 0.1 * k, 0.018); }
  tap(speed: number): void { const k = Math.min(1, speed / 12); this.burst(240, 0.8, 0.1 + 0.2 * k, 0.06, 'lowpass'); this.burst(1200, 0.8, 0.015 + 0.04 * k, 0.03); }
  bounce(speed: number): void { const k = Math.min(1, speed / 9); if (k > 0.08) { this.burst(150, 0.7, 0.32 * k, 0.08, 'lowpass'); this.tone(120, 0.07, 0.12 * k, 'sine', 70, false); } }
  post(speed: number): void { const k = Math.min(1, speed / 20); for (const [f, a] of [[523, 0.2], [1310, 0.12], [2160, 0.07], [3390, 0.03]] as const) this.tone(f, 0.6, a * (0.3 + k), 'sine', 0, false); this.burst(2400, 1, 0.2 * k, 0.04); }
  /** cords snapping tight, then the long hiss of the ball running down them */
  net(speed: number): void { const k = Math.min(1, speed / 20); this.burst(5200, 0.4, 0.14 + 0.4 * k, 0.34, 'bandpass', 1500); this.burst(900, 0.5, 0.12 + 0.24 * k, 0.16); this.burst(160, 0.7, 0.1 + 0.25 * k, 0.12, 'lowpass'); setTimeout(() => this.burst(3400, 0.5, 0.05 + 0.1 * k, 0.4, 'bandpass', 1200), 110); }
  board(speed: number): void { this.burst(130, 1, Math.min(0.6, speed / 22), 0.16, 'lowpass'); }
  /** cloth and studs through the grass */
  slide(): void { this.burst(700, 0.5, 0.35, 0.55); this.burst(180, 0.7, 0.4, 0.35, 'lowpass'); }
  thump(k = 1): void { this.burst(95, 0.8, 0.55 * k, 0.14, 'lowpass'); this.burst(420, 0.6, 0.12 * k, 0.08); }
  swish(): void { this.burst(1500, 0.7, 0.06, 0.12); }
  gloves(): void { this.burst(420, 0.8, 0.45, 0.07); this.burst(120, 0.8, 0.4, 0.09, 'lowpass'); }
  /** a pea whistle: two chambers beating against each other, chopped by the pea, with breath around them */
  private blast(len: number): AudioBuffer { const c = this.c!, R = c.sampleRate, n = Math.floor(R * (len + 0.05)), b = c.createBuffer(1, n, R), d = b.getChannelData(0); let p1 = 0, p2 = 0, lp = 0, pea = 0; for (let i = 0; i < n; i++) { const t = i / R, up = Math.min(1, t / 0.018), e = up * Math.min(1, Math.max(0, (len - t) / 0.035)); pea += (2 * Math.PI * (34 + 5 * Math.sin(t * 9))) / R; const w = Math.sin(pea), f = (0.93 + 0.07 * up) * (1 + 0.022 * w); p1 += (2 * Math.PI * 2780 * f) / R; p2 += (2 * Math.PI * 3010 * f) / R; lp += (Math.random() * 2 - 1 - lp) * 0.45; d[i] = e * (0.62 + 0.38 * w) * (0.42 * Math.sin(p1) + 0.34 * Math.sin(p2) + 0.09 * Math.sin(2 * p1) + 0.16 * lp); } return b; }
  whistle(long = false): void { const c = this.c; if (!c) return; for (const [w, i] of long ? ([[0, 0], [0.38, 0], [0.76, 1]] as const) : ([[0, 0]] as const)) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.blasts[i]!; g.gain.value = 0.17; s.connect(g).connect(this.fx); s.start(c.currentTime + w); } }
  /** one longer blast: a goal, a foul, a penalty */ call(): void { const c = this.c; if (!c) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.blasts[1]!; g.gain.setValueAtTime(0.16, c.currentTime); g.gain.setTargetAtTime(0, c.currentTime + 0.45, 0.03); s.connect(g).connect(this.fx); s.start(); }
}
