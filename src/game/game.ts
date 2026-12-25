import * as THREE from 'three';
import { Animator } from '../anim/animator';
import { J, MotionDB } from '../anim/motion';
import { angDiff, lerp } from '../core/math';
import { load, save } from '../core/store';
import { GLYPH, Input, type Nav } from '../input/input';
import { CAMERAS, CameraRig, type CamId } from '../render/camera';
import { drawCrest } from '../render/kit';
import { Pitch } from '../render/pitch';
import { parseBody, PlayerModel } from '../render/player';
import { Stadium } from '../render/stadium';
import { Stage, type Quality } from '../render/stage';
import { confine, noInput, stepPlayer, type Attributes, type MoveInput, type MoveState } from '../sim/player';
import { fmt, UI, type Item } from '../ui/ui';
import { CLUBS, type Club } from './clubs';
import { COURSES, crossed, medal, type Course } from './courses';
import { GateView } from './gates';
import { Sound } from './sound';

const STEP = 1 / 120, IDLE = noInput();
export const HERO = { name: 'Marquez', number: 10 };
type Mode = 'menu' | 'free' | 'course';

export class Game {
  private cfg = load(); private ui = new UI(); private input = new Input(); private sound = new Sound(); private stage!: Stage; private pitch!: Pitch; private stadium!: Stadium; private rig!: CameraRig; private model!: PlayerModel; private anim!: Animator; private gates = new GateView(); private marker!: THREE.Mesh;
  private attr: Attributes = { pace: 90, acceleration: 88, agility: 87, stamina: 82 }; private s: MoveState = { x: 0, z: 0, vx: 0, vz: 0, face: 0, energy: 1 }; private prev = { ...this.s }; private view = { ...this.s };
  private mode: Mode = 'menu'; private paused = false; private acc = 0; private last = 0; private cmd: MoveInput = noInput(); private sweat = 0; private wasPlanted = [false, false]; private frames = 0; private fpsT = 0; private feet = new Float32Array(4);
  private course: Course | null = null; private next = 0; private time = 0; private running = false; private done = 0;
  /** scripted input for automated checks */ auto: ((t: number) => MoveInput) | null = null; private autoT = 0;

  async boot(): Promise<void> {
    const ui = this.ui, base = import.meta.env.BASE_URL + 'assets/'; let got = 0; const files = ['player.bin', 'motion.bin'] as const;
    this.stage = new Stage(document.getElementById('view') as HTMLCanvasElement);
    const bin = async (f: string): Promise<ArrayBuffer> => { const r = await fetch(base + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); const b = await r.arrayBuffer(); ui.progress((got += 0.22)); return b; };
    const [body, motion, mask] = await Promise.all([bin(files[0]), bin(files[1]), new THREE.TextureLoader().loadAsync(base + 'skin.jpg'), this.stage.loadSky(base + 'sky.hdr'), document.fonts.load('800 40px "Barlow Condensed"')]);
    mask.flipY = false; mask.anisotropy = 8; ui.progress(0.6, 'Preparing animation'); await new Promise((r) => setTimeout(r, 20));
    const asset = parseBody(body, mask), db = new MotionDB(motion, asset.sk); this.anim = new Animator(db); ui.progress(0.8, 'Building the stadium'); await new Promise((r) => setTimeout(r, 20));
    this.pitch = new Pitch(); this.stadium = new Stadium(); this.model = new PlayerModel(asset, this.club, HERO.name, HERO.number, { skin: '#b98260', hair: '#17110d', boots: '#e9f23a', bootAccent: '#17181c' });
    const ms = new THREE.Shape([new THREE.Vector2(-0.2, 0.13), new THREE.Vector2(0.2, 0.13), new THREE.Vector2(0, -0.12)]); this.marker = new THREE.Mesh(new THREE.ShapeGeometry(ms), new THREE.MeshBasicMaterial({ color: '#c8f542', side: THREE.DoubleSide })); this.marker.visible = false;
    this.stage.scene.add(this.pitch.group, this.stadium.group, this.model.root, this.gates.group, this.marker); this.rig = new CameraRig(this.stage.camera);
    this.applySettings(); this.applyClub(); this.bind(); this.place(19, 23, 0.35); this.mainMenu(); this.last = performance.now(); this.frame(this.last); ui.progress(1); ui.loaded(); requestAnimationFrame(this.loop);
  }
  private get club(): Club { return CLUBS.find((c) => c.id === this.cfg.club) ?? CLUBS[0]!; }
  private applyClub(): void { this.model.setKit(this.club, HERO.name, HERO.number); this.stadium.setClub(this.club); this.ui.setPlayer(HERO.name, HERO.number, this.club); }
  private applySettings(): void {
    const c = this.cfg; if (this.stage.quality !== c.quality || !this.ready) { this.stage.setQuality(c.quality); this.pitch.setBlades({ low: 0, medium: 60000, high: 140000, ultra: 260000 }[c.quality]); this.ready = true; }
    this.input.deadzone = c.deadzone / 100; this.input.vibration = c.vibration; this.sound.volume(c.volume / 10); this.rig.height = c.camHeight; this.rig.zoom = c.camZoom; this.ui.hints = c.hints; if (this.mode !== 'menu') { this.rig.set(c.cam); this.ui.showHud(true); } if (!c.fps) this.ui.fps(null); save(c);
  }
  private ready = false;
  private bind(): void {
    const i = this.input; this.ui.tick = (): void => this.sound.tick(); this.ui.okSound = (): void => this.sound.ok(); addEventListener('pointerdown', () => this.sound.start()); addEventListener('resize', () => this.stage.resize());
    i.onAny = (): void => this.sound.start(); i.onDevice = (d): void => this.ui.setDevice(d); i.onPad = (n): void => { this.ui.toast(n ? `${n} connected` : 'Controller disconnected'); if (!n && this.mode !== 'menu' && !this.paused) this.pause(); };
    i.onNav = (n): void => this.nav(n); document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode !== 'menu' && !this.paused) this.pause(); });
  }
  private nav(n: Nav): void {
    if (this.ui.open) { this.ui.nav(n); return; }
    if (n === 'pause') this.pause(); else if (n === 'restart' && this.course) this.begin(this.course); else if (n === 'camera') { const k = Object.keys(CAMERAS) as Array<keyof typeof CAMERAS>, c = k[(k.indexOf(this.cfg.cam as 'tele') + 1) % k.length]!; this.cfg.cam = c; this.applySettings(); this.ui.toast(`${CAMERAS[c]} camera`); }
  }
  private place(x: number, z: number, face: number): void { Object.assign(this.s, { x, z, vx: 0, vz: 0, face, energy: 1 }); this.prev = { ...this.s }; this.anim.teleport(this.s); this.rig.cut(); }

  // ---------- screens ----------
  private mainMenu(start = 0): void {
    this.mode = 'menu'; this.paused = false; this.course = null; this.gates.set(null); this.input.menu = true; this.ui.showHud(false); this.ui.setClock(false); this.rig.set('hero'); this.place(19, 23, 0.35);
    this.ui.show({ brand: true, title: 'Football<br>Simulator', sub: `Training ground · ${this.club.name}`, start, items: [
      { label: 'Free training', note: 'The whole pitch to yourself', run: () => this.free() }, { label: 'Movement drills', note: 'Three timed courses, three medals each', run: () => this.drills() },
      { label: 'Club and kit', note: this.club.name, run: () => this.clubs() }, { label: 'Controls', run: () => this.controls(() => this.mainMenu(3)) }, { label: 'Settings', run: () => this.settings(() => this.mainMenu(4)) } ] });
  }
  private drills(): void {
    this.ui.show({ title: 'Movement drills', sub: 'The clock starts at the first gate. Run through each gate in order.', back: () => this.mainMenu(1), items: COURSES.map((c) => { const b = this.cfg.best[c.id]; return { label: c.name, note: c.blurb, right: b ? `<span class="medal ${medal(c, b) ?? ''}"></span>${fmt(b)}` : '', run: () => this.begin(c) }; }) });
  }
  private clubs(): void {
    const icon = (c: Club): HTMLCanvasElement => { const k = document.createElement('canvas'); k.width = k.height = 96; drawCrest(k.getContext('2d')!, c, 48, 48, 38); return k; }, was = this.cfg.club;
    this.ui.show({ title: 'Club and kit', sub: 'Invented clubs, familiar colours.', start: CLUBS.indexOf(this.club), back: () => { this.cfg.club = was; this.applyClub(); this.mainMenu(2); }, onSelect: (i) => { if (CLUBS[i]!.id !== this.cfg.club) { this.cfg.club = CLUBS[i]!.id; this.applyClub(); } }, items: CLUBS.map((c) => ({ label: c.name, note: c.city, icon: icon(c), run: () => { save(this.cfg); this.mainMenu(2); } })) });
  }
  private controls(back: () => void, style: 'menu' | 'pause' = 'menu'): void {
    const g = GLYPH[this.input.device], r = (a: string, k: string, c = ''): string => `<tr class="${c}"><td>${a}</td><td>${k ? `<kbd>${k}</kbd>` : 'Next stage'}</td></tr>`;
    this.ui.show({ title: 'Controls', style, back, body: `<table class="ctl">${r('Move', g.move!)}${r('Walk', g.walk!)}${r('Sprint', g.sprint!)}${r('Jockey: stay square and shuffle', g.jockey!)}${r('Quick jockey', `${g.jockey} + ${g.sprint}`)}${r('Change camera', g.camera!)}${r('Restart drill', g.restart!)}${r('Pause', g.pause!)}${r('Pass, through ball, shoot, cross', '', 'soon')}</table>`, items: [{ label: 'Back', run: back }] });
  }
  private settings(back: () => void, style: 'menu' | 'pause' = 'menu', start = 0): void {
    const c = this.cfg, Q: Quality[] = ['low', 'medium', 'high', 'ultra'], K = Object.keys(CAMERAS) as CamId[], cyc = <T>(l: T[], v: T, d: number): T => l[(l.indexOf(v) + d + l.length) % l.length]!, ch = (f: (d: number) => void) => (d: number): void => { f(d); this.applySettings(); }, num = (k: 'camHeight' | 'camZoom' | 'volume' | 'deadzone', lo: number, hi: number, st = 1) => ch((d) => { c[k] = Math.max(lo, Math.min(hi, c[k] + d * st)); }), yn = (b: boolean): string => (b ? 'On' : 'Off');
    const items: Item[] = [
      { label: 'Graphics quality', value: () => c.quality[0]!.toUpperCase() + c.quality.slice(1), change: ch((d) => { c.quality = cyc(Q, c.quality, d); }) }, { label: 'Camera', value: () => CAMERAS[c.cam as 'tele'], change: ch((d) => { c.cam = cyc(K, c.cam, d); }) },
      { label: 'Camera height', value: () => String(c.camHeight), change: num('camHeight', 0, 20) }, { label: 'Camera zoom', value: () => String(c.camZoom), change: num('camZoom', 0, 20) }, { label: 'Stick deadzone', value: () => `${c.deadzone}%`, change: num('deadzone', 4, 40, 2) },
      { label: 'Vibration', value: () => yn(c.vibration), change: ch(() => { c.vibration = !c.vibration; }) }, { label: 'Volume', value: () => String(c.volume), change: num('volume', 0, 10) }, { label: 'Button hints', value: () => yn(c.hints), change: ch(() => { c.hints = !c.hints; }) }, { label: 'Frame rate counter', value: () => yn(c.fps), change: ch(() => { c.fps = !c.fps; }) }, { label: 'Back', run: back } ];
    this.ui.show({ title: 'Settings', style, back, items, start });
  }
  private free(): void { this.course = null; this.gates.set(null); this.play('free'); this.place(0, 0, Math.PI / 2); }
  private begin(c: Course): void { this.course = c; this.next = 0; this.time = 0; this.running = false; this.done = 0; this.gates.set(c, 0); this.play('course'); this.place(c.start.x, c.start.z, c.start.face); }
  private play(m: Mode): void { this.mode = m; this.paused = false; this.ui.hide(); this.input.menu = false; this.ui.setClock(false); this.ui.showHud(true); this.rig.set(this.cfg.cam); }
  private pause(start = 0): void {
    this.paused = true; this.input.menu = true; const resume = (): void => { this.paused = false; this.ui.hide(); this.input.menu = false; this.last = performance.now(); }, again = (): void => this.pause();
    this.ui.show({ title: 'Paused', style: 'pause', back: resume, start, items: [{ label: 'Resume', run: resume }, ...(this.course ? [{ label: 'Restart drill', run: () => this.begin(this.course!) }] : []), { label: 'Controls', run: () => this.controls(again, 'pause') }, { label: 'Settings', run: () => this.settings(again, 'pause') }, { label: 'Quit to menu', run: () => this.mainMenu() }] });
  }
  private result(): void {
    const c = this.course!, t = this.time, old = this.cfg.best[c.id], best = !old || t < old, m = medal(c, t); if (best) { this.cfg.best[c.id] = t; save(this.cfg); } this.paused = true; this.input.menu = true;
    const nextUp = m === 'gold' ? 'Gold time. Nothing left to prove here.' : `${fmt(t - (m === 'silver' ? c.gold : m === 'bronze' ? c.silver : c.bronze))} s off ${m === 'silver' ? 'gold' : m === 'bronze' ? 'silver' : 'bronze'}.`;
    this.ui.show({ title: c.name, style: 'pause', body: `<div class="res"><span class="medal ${m ?? ''}" style="width:3rem;height:3rem;margin-right:1.1rem"></span>${fmt(t)}</div><p class="sub">${best && old ? `New best, ${fmt(old - t)} s faster. ` : best ? '' : `Your best is ${fmt(old!)}. `}${nextUp}</p><p class="goals"><span><span class="medal gold"></span>${fmt(c.gold)}</span><span><span class="medal silver"></span>${fmt(c.silver)}</span><span><span class="medal bronze"></span>${fmt(c.bronze)}</span></p>`, back: () => { this.mainMenu(1); this.drills(); }, items: [{ label: 'Try again', run: () => this.begin(c) }, { label: 'All drills', run: () => { this.mainMenu(1); this.drills(); } }] });
  }

  // ---------- loop ----------
  private loop = (now: number): void => { this.frame(now); requestAnimationFrame(this.loop); };
  private frame(now: number): void { const raw = (now - this.last) / 1000; this.last = now; this.tick(Math.min(Math.max(raw, 0), 0.1), raw); }
  private readInput(): void {
    const i = this.input, u = this.rig.stickYaw, w = (x: number, y: number): [number, number] => [y * Math.sin(u) + x * Math.sin(u - Math.PI / 2), y * Math.cos(u) + x * Math.cos(u - Math.PI / 2)], [mx, mz] = w(i.move.x, i.move.y), [lx, lz] = w(i.look.x, i.look.y);
    this.cmd = { mx, mz, sprint: i.sprint, jockey: i.jockey, face: Math.hypot(lx, lz) > 0.4 ? Math.atan2(lx, lz) : null };
  }
  tick(dt: number, raw = dt): void {
    this.input.poll(dt); const live = this.mode !== 'menu' && !this.paused; if (live) this.readInput(); else this.cmd = IDLE; if (this.auto && live) { this.autoT += dt; this.cmd = this.auto(this.autoT); }
    if (!this.paused) {
      this.acc += dt; while (this.acc >= STEP) { this.acc -= STEP; Object.assign(this.prev, this.s); if (this.done <= 0 || !this.course) stepPlayer(this.s, this.attr, this.cmd, STEP); else stepPlayer(this.s, this.attr, IDLE, STEP); confine(this.s); if (live && this.course) this.courseStep(); }
      const k = this.acc / STEP, v = this.view, a = this.prev, b = this.s; v.x = lerp(a.x, b.x, k); v.z = lerp(a.z, b.z, k); v.vx = lerp(a.vx, b.vx, k); v.vz = lerp(a.vz, b.vz, k); v.face = a.face + angDiff(b.face, a.face) * k; v.energy = b.energy;
      this.anim.update(v, this.attr, this.done > 0 ? IDLE : this.cmd, dt); const sp = Math.hypot(v.vx, v.vz); this.sweat += ((1 - v.energy) - this.sweat) * dt * 0.05; this.model.update(this.anim, v.vx, v.vz, Math.min(1, this.sweat * 1.6), dt);
      for (let f = 0; f < 2; f++) { const p = this.anim.planted[f]!, j = (f ? J.toeR : J.toeL) * 3; if (p && !this.wasPlanted[f] && live && sp > 0.8) this.sound.step(sp); this.wasPlanted[f] = p; this.feet[f * 2] = this.anim.P[j + 1]! < 0.09 ? this.anim.P[j]! : 1e4; this.feet[f * 2 + 1] = this.anim.P[j + 2]! - 0.05; }
      if (this.done > 0 && (this.done -= dt) <= 0) this.result();
    }
    const v = this.view; this.rig.update(v, dt); const id = this.rig.id, close = id === 'hero' || id === 'pro'; this.stage.focus(v.x, v.z, close ? 7 : 26); this.pitch.update(dt, v.x, v.z, this.feet, 2.5, close); this.stadium.update(dt, this.stage.camera.position); this.gates.update(dt);
    const h = this.anim.P; this.marker.visible = live && id !== 'pro'; this.marker.position.set(h[J.head * 3]!, h[J.head * 3 + 1]! + 0.52, h[J.head * 3 + 2]!); this.marker.quaternion.copy(this.stage.camera.quaternion);
    if (this.mode !== 'menu') { const sp = Math.hypot(v.vx, v.vz); this.ui.update(sp * 3.6, v.energy); this.ui.drawRadar(v.x, v.z, v.face, this.course?.gates ?? [], this.next, this.club.shirt); const c = this.course; if (c) { const b = this.cfg.best[c.id]; this.ui.setClock(true, this.time, `Gate <b>${Math.min(this.next, c.gates.length)}/${c.gates.length}</b><br>${b ? `Best <b>${fmt(b)}</b>` : `Gold <b>${fmt(c.gold)}</b>`}`); } }
    this.stage.render(dt);
    if (this.cfg.fps) { this.frames++; this.fpsT += raw; if (this.fpsT > 0.5) { this.ui.fps(`${Math.round(this.frames / this.fpsT)} fps`); this.frames = 0; this.fpsT = 0; } }
  }
  private courseStep(): void {
    const c = this.course!; if (this.done > 0) return; if (this.running) this.time += STEP; const g = c.gates[this.next];
    if (g && crossed(g, this.prev.x, this.prev.z, this.s.x, this.s.z)) { this.next++; this.running = true; this.gates.set(c, this.next); this.sound.gate(this.next); this.input.rumble(0.25, 0.5, 90); if (this.next === c.gates.length) { this.done = 1.4; this.sound.finish(); this.input.rumble(0.7, 0.7, 260); this.ui.flash(fmt(this.time)); } else if (this.next > 1) this.ui.flash(fmt(this.time)); }
  }
}
