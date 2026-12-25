import * as THREE from 'three';
import { MotionDB } from '../anim/motion';
import { lerp } from '../core/math';
import { load, save } from '../core/store';
import { GLYPH, Input, type Nav } from '../input/input';
import { CAMERAS, CameraRig, type CamId } from '../render/camera';
import { BallView } from '../render/ball';
import { drawCrest } from '../render/kit';
import { Pitch } from '../render/pitch';
import { parseBody } from '../render/player';
import { Stadium } from '../render/stadium';
import { Stage, type Quality } from '../render/stage';
import { PASS_ASSIST, askedDistance, pickMate, type AssistLevel } from '../sim/kick';
import { R } from '../sim/ball';
import type { MoveInput, MoveState } from '../sim/player';
import { newPad, World, type Pad } from '../sim/world';
import { fmt, UI, type Item } from '../ui/ui';
import { CLUBS, type Club } from './clubs';
import { COURSES, crossed, medal, type Course } from './courses';
import { GateView } from './gates';
import { Attack, award, FreePlay, GAMES, hero, SQUAD, type Session, type Skillgame } from './session';
import { Sound } from './sound';
import { Squad } from './squad';

const STEP = 1 / 120, V = new THREE.Vector3(), V2 = new THREE.Vector3();
export const HERO = SQUAD[0]!;
type Mode = 'menu' | 'course' | 'session';
const AL: AssistLevel[] = ['assisted', 'semi', 'manual'], ALN: Record<AssistLevel, string> = { assisted: 'Assisted', semi: 'Semi', manual: 'Manual' };

export class Game {
  private cfg = load(); private ui = new UI(); private input = new Input(); private sound = new Sound(); private stage!: Stage; private pitch!: Pitch; private stadium!: Stadium; private rig!: CameraRig; private squad!: Squad; private gates = new GateView(); private marker!: THREE.Mesh; private aimMark!: THREE.Mesh; private litMark!: THREE.Mesh; private rings: THREE.Mesh[] = [];
  readonly world = new World(1 + Math.floor(Math.random() * 1e6)); private ball = new BallView(); private pb = { x: 0, y: R, z: 0 }; private spot = { x: 0, z: 0, vx: 0, vz: 0, face: 0 };
  private mode: Mode = 'menu'; private paused = false; private acc = 0; private last = 0; private frames = 0; private fpsT = 0; private feet = new Float32Array(4); private kitKey = ''; private lastMe = 0;
  private course: Course | null = null; private next = 0; private time = 0; private running = false; private done = 0; private session: Session | null = null; private game: Skillgame | null = null;
  /** scripted input for automated checks */ auto: ((t: number) => Partial<Pad> | MoveInput) | null = null; private autoT = 0;

  async boot(): Promise<void> {
    const ui = this.ui, base = import.meta.env.BASE_URL + 'assets/'; let got = 0; const files = ['player.bin', 'motion.bin'] as const;
    this.stage = new Stage(document.getElementById('view') as HTMLCanvasElement);
    const bin = async (f: string): Promise<ArrayBuffer> => { const r = await fetch(base + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); const b = await r.arrayBuffer(); ui.progress((got += 0.22)); return b; };
    const [body, motion, mask] = await Promise.all([bin(files[0]), bin(files[1]), new THREE.TextureLoader().loadAsync(base + 'skin.jpg'), this.stage.loadSky(base + 'sky.hdr'), document.fonts.load('800 40px "Barlow Condensed"')]);
    mask.flipY = false; mask.anisotropy = 8; ui.progress(0.6, 'Preparing animation'); await new Promise((r) => setTimeout(r, 20));
    const asset = parseBody(body, mask), db = new MotionDB(motion, asset.sk); this.squad = new Squad(asset, db); ui.progress(0.8, 'Building the stadium'); await new Promise((r) => setTimeout(r, 20));
    this.pitch = new Pitch(); this.stadium = new Stadium(); 
    const ms = new THREE.Shape([new THREE.Vector2(-0.2, 0.13), new THREE.Vector2(0.2, 0.13), new THREE.Vector2(0, -0.12)]); this.marker = new THREE.Mesh(new THREE.ShapeGeometry(ms), new THREE.MeshBasicMaterial({ color: '#c8f542', side: THREE.DoubleSide })); this.marker.visible = false;
    this.aimMark = new THREE.Mesh(this.marker.geometry, new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, transparent: true, opacity: 0.85 })); this.aimMark.scale.setScalar(0.8); this.aimMark.visible = false;
    const lg = new THREE.RingGeometry(0.62, 0.78, 48); lg.rotateX(-Math.PI / 2); this.litMark = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: '#c8f542', transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); this.litMark.visible = false;
    for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 12, 48), new THREE.MeshStandardMaterial({ color: '#c8f542', emissive: '#c8f542', emissiveIntensity: 0.45, roughness: 0.4 })); r.rotation.y = Math.PI / 2; r.visible = false; this.rings.push(r); }
    this.stage.scene.add(this.pitch.group, this.stadium.group, this.squad.group, this.ball.mesh, this.gates.group, this.marker, this.aimMark, this.litMark, ...this.rings); this.rig = new CameraRig(this.stage.camera);
    this.idle(); this.applySettings(); this.applyClub(); this.bind(); this.mainMenu(); this.last = performance.now(); this.frame(this.last); ui.progress(1); ui.loaded(); requestAnimationFrame(this.loop);
  }
  private get club(): Club { return CLUBS.find((c) => c.id === this.cfg.club) ?? CLUBS[0]!; }
  private applyClub(): void { this.squad.sync(this.world, this.club); this.kitKey = this.club.id; this.stadium.setClub(this.club); this.ui.setPlayer(HERO.name, HERO.number, this.club); }
  private applySettings(): void {
    const c = this.cfg; if (this.stage.quality !== c.quality || !this.ready) { this.stage.setQuality(c.quality); this.pitch.setBlades({ low: 0, medium: 60000, high: 140000, ultra: 260000 }[c.quality]); this.ready = true; }
    this.input.deadzone = c.deadzone / 100; this.input.vibration = c.vibration; this.sound.volume(c.volume / 10); this.rig.height = c.camHeight; this.rig.zoom = c.camZoom; this.ui.hints = c.hints; this.world.passAssist = c.passAssist; this.world.shotAssist = c.shotAssist; if (this.mode !== 'menu') { this.rig.set(c.cam); this.ui.showHud(true); } if (!c.fps) this.ui.fps(null); save(c);
  }
  private ready = false;
  private bind(): void {
    const i = this.input; this.ui.tick = (): void => this.sound.tick(); this.ui.okSound = (): void => this.sound.ok(); addEventListener('pointerdown', () => this.sound.start()); addEventListener('resize', () => this.stage.resize());
    i.onSwitch = (): void => { if (this.mode === 'session' && !this.paused) this.world.switchPlayer(); };
    i.onAny = (): void => this.sound.start(); i.onDevice = (d): void => this.ui.setDevice(d); i.onPad = (n): void => { this.ui.toast(n ? `${n} connected` : 'Controller disconnected'); if (!n && this.mode !== 'menu' && !this.paused) this.pause(); };
    i.onNav = (n): void => this.nav(n); document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode !== 'menu' && !this.paused) this.pause(); });
  }
  private nav(n: Nav): void {
    if (this.ui.open) { this.ui.nav(n); return; }
    if (n === 'pause') this.pause(); else if (n === 'restart') { if (this.course) this.begin(this.course); else this.again(); } else if (n === 'camera') { const k = Object.keys(CAMERAS) as Array<keyof typeof CAMERAS>, c = k[(k.indexOf(this.cfg.cam as 'tele') + 1) % k.length]!; this.cfg.cam = c; this.applySettings(); this.ui.toast(`${CAMERAS[c]} camera`); }
  }
  /** one player standing on the grass, behind the menus */
  private idle(): void { const w = this.world; w.clear(); w.hasBall = false; hero(w, 19, 23, 0.35); this.squad.sync(w, this.club); }

  // ---------- screens ----------
  private mainMenu(start = 0): void {
    this.mode = 'menu'; this.paused = false; this.course = null; this.session = null; this.game = null; this.gates.set(null); this.input.menu = true; this.ui.showHud(false); this.ui.setClock(false); this.ui.setBoard(false); this.rig.set('hero'); this.idle(); this.rig.cut();
    this.ui.show({ brand: true, title: 'Football<br>Simulator', sub: `Training ground · ${this.club.name}`, start, items: [
      { label: 'Attack v defence', note: `${this.cfg.mates + 1} v ${this.cfg.defenders}${this.cfg.keeper ? ' and a keeper' : ''}`, run: () => this.attack() }, { label: 'Free training', note: 'You, a ball and the whole pitch', run: () => this.free() }, { label: 'Skill games', note: 'Finishing, passing, dribbling and pace', run: () => this.drills() },
      { label: 'Club and kit', note: this.club.name, run: () => this.clubs() }, { label: 'Controls', run: () => this.controls(() => this.mainMenu(4)) }, { label: 'Settings', run: () => this.settings(() => this.mainMenu(5)) } ] });
  }
  private drills(): void {
    const m = (k: string | null): string => `<span class="medal ${k ?? ''}"></span>`; this.ui.show({ title: 'Skill games', sub: 'Beat your best. Every game has bronze, silver and gold.', back: () => this.mainMenu(2), items: [...GAMES.map((q): Item => { const b = this.cfg.best[q.id]; return { label: q.name, note: q.blurb, right: b ? `${m(award(q, b))}${b}` : '', run: () => this.play1(q) }; }), ...COURSES.slice().sort((a, b) => +!!b.ball - +!!a.ball).map((c) => { const b = this.cfg.best[c.id]; return { label: c.name, note: c.blurb, right: b ? `<span class="medal ${medal(c, b) ?? ''}"></span>${fmt(b)}` : '', run: () => this.begin(c) }; })] });
  }
  private clubs(): void {
    const icon = (c: Club): HTMLCanvasElement => { const k = document.createElement('canvas'); k.width = k.height = 96; drawCrest(k.getContext('2d')!, c, 48, 48, 38); return k; }, was = this.cfg.club;
    this.ui.show({ title: 'Club and kit', sub: 'Invented clubs, familiar colours.', start: CLUBS.indexOf(this.club), back: () => { this.cfg.club = was; this.applyClub(); this.mainMenu(3); }, onSelect: (i) => { if (CLUBS[i]!.id !== this.cfg.club) { this.cfg.club = CLUBS[i]!.id; this.applyClub(); } }, items: CLUBS.map((c) => ({ label: c.name, note: c.city, icon: icon(c), run: () => { save(this.cfg); this.mainMenu(3); } })) });
  }
  private controls(back: () => void, style: 'menu' | 'pause' = 'menu'): void {
    const g = GLYPH[this.input.device], r = (a: string, ...k: string[]): string => `<tr><td>${a}</td><td>${k.map((q) => `<kbd>${q}</kbd>`).join('+ ')}</td></tr>`, h = (t: string): string => `<tr class="h"><td colspan="2">${t}</td></tr>`;
    this.ui.show({ title: 'Controls', sub: 'Hold a kick button to fill the bar, let go to strike.', style, back, body: `<div class="ctls"><table class="ctl">${h('Passing')}${r('Ground pass', g.pass!)}${r('Driven pass', g.finesse!, g.pass!)}${r('Through ball', g.through!)}${r('Lobbed through ball', g.mod!, g.through!)}${r('Lob, or cross from wide', g.lob!)}${h('Shooting')}${r('Shot, volley or header', g.shoot!)}${r('Low shot', g.shoot!, `${g.shoot} again`)}${r('Finesse', g.finesse!, g.shoot!)}${r('Chip', g.mod!, g.shoot!)}${r('Power shot', g.mod!, g.finesse!, g.shoot!)}</table><table class="ctl">${h('Moving')}${r('Move', g.move!)}${r('Walk', g.walk!)}${r('Sprint', g.sprint!)}${r('Shield the ball, or jockey', g.jockey!)}${r('Knock the ball on', g.knock!)}${r('Switch player', g.mod!)}${h('Game')}${r('Change camera', g.camera!)}${r('Restart', g.restart!)}${r('Pause', g.pause!)}</table></div>`, items: [{ label: 'Back', run: back }] });
  }
  private settings(back: () => void, style: 'menu' | 'pause' = 'menu', start = 0): void {
    const c = this.cfg, Q: Quality[] = ['low', 'medium', 'high', 'ultra'], K = Object.keys(CAMERAS) as CamId[], cyc = <T>(l: T[], v: T, d: number): T => l[(l.indexOf(v) + d + l.length) % l.length]!, ch = (f: (d: number) => void) => (d: number): void => { f(d); this.applySettings(); }, num = (k: 'camHeight' | 'camZoom' | 'volume' | 'deadzone', lo: number, hi: number, st = 1) => ch((d) => { c[k] = Math.max(lo, Math.min(hi, c[k] + d * st)); }), yn = (b: boolean): string => (b ? 'On' : 'Off');
    const items: Item[] = [
      { label: 'Pass assist', value: () => ALN[c.passAssist], change: ch((d) => { c.passAssist = cyc(AL, c.passAssist, d); }) }, { label: 'Shot assist', value: () => ALN[c.shotAssist], change: ch((d) => { c.shotAssist = cyc(AL, c.shotAssist, d); }) },
      { label: 'Graphics quality', value: () => c.quality[0]!.toUpperCase() + c.quality.slice(1), change: ch((d) => { c.quality = cyc(Q, c.quality, d); }) }, { label: 'Camera', value: () => CAMERAS[c.cam as 'tele'], change: ch((d) => { c.cam = cyc(K, c.cam, d); }) },
      { label: 'Camera height', value: () => String(c.camHeight), change: num('camHeight', 0, 20) }, { label: 'Camera zoom', value: () => String(c.camZoom), change: num('camZoom', 0, 20) }, { label: 'Stick deadzone', value: () => `${c.deadzone}%`, change: num('deadzone', 4, 40, 2) },
      { label: 'Vibration', value: () => yn(c.vibration), change: ch(() => { c.vibration = !c.vibration; }) }, { label: 'Volume', value: () => String(c.volume), change: num('volume', 0, 10) }, { label: 'Button hints', value: () => yn(c.hints), change: ch(() => { c.hints = !c.hints; }) }, { label: 'Frame rate counter', value: () => yn(c.fps), change: ch(() => { c.fps = !c.fps; }) }, { label: 'Back', run: back } ];
    this.ui.show({ title: 'Settings', style, back, items, start });
  }
  private free(): void { this.open(new FreePlay()); }
  private attack(): void { const c = this.cfg; this.open(new Attack({ mates: c.mates, defenders: c.defenders, keeper: c.keeper })); }
  private play1(q: Skillgame): void { this.open(q.make(), q); }
  private open(s: Session, q: Skillgame | null = null): void { this.course = null; this.gates.set(null); this.session = s; this.game = q; s.start(this.world); this.squad.sync(this.world, this.club); this.play('session'); this.rig.cut(); this.sound.whistle(); }
  private again(): void { if (this.game) this.play1(this.game); else if (this.session?.id === 'attack') this.attack(); else if (this.session) this.free(); }
  private begin(c: Course): void { this.course = c; this.session = null; this.game = null; this.next = 0; this.time = 0; this.running = false; this.done = 0; this.gates.set(c, 0); const w = this.world; w.clear(); const a = hero(w, c.start.x, c.start.z, c.start.face); w.hasBall = !!c.ball; if (c.ball) w.give(a); this.squad.sync(w, this.club); this.play('course'); this.rig.cut(); }
  private play(m: Mode): void { this.mode = m; this.paused = false; this.ui.hide(); this.input.menu = false; this.ui.setClock(false); this.ui.setBoard(false); this.ui.ballKeys = this.world.hasBall; this.ui.showHud(true); this.rig.set(this.cfg.cam); this.acc = 0; }
  private pause(start = 0): void {
    this.paused = true; this.input.menu = true; const resume = (): void => { if (this.changed) { this.changed = false; this.attack(); return; } this.paused = false; this.ui.hide(); this.input.menu = false; this.last = performance.now(); }, again = (): void => this.pause();
    this.ui.show({ title: 'Paused', style: 'pause', back: resume, start, items: [{ label: 'Resume', run: resume }, ...(this.course ? [{ label: 'Restart', run: () => this.begin(this.course!) }] : [{ label: 'Restart', run: () => this.again() }]), ...(this.session?.id === 'attack' ? this.sides() : []), { label: 'Controls', run: () => this.controls(again, 'pause') }, { label: 'Settings', run: () => this.settings(again, 'pause') }, { label: 'Quit to menu', run: () => this.mainMenu() }] });
  }
  /** squad sizes; a change restarts the session */
  private sides(): Item[] {
    const c = this.cfg, ch = (f: (d: number) => void) => (d: number): void => { f(d); save(c); this.changed = true; }, cl = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v)); return [
      { label: 'Team-mates', value: () => String(c.mates), change: ch((d) => { c.mates = cl(c.mates + d, 0, 5); }) }, { label: 'Defenders', value: () => String(c.defenders), change: ch((d) => { c.defenders = cl(c.defenders + d, 0, 4); }) }, { label: 'Goalkeeper', value: () => (c.keeper ? 'On' : 'Off'), change: ch(() => { c.keeper = !c.keeper; }) } ];
  }
  private changed = false;
  private scored(): void {
    const q = this.game!, s = this.session!.result!.score, old = this.cfg.best[q.id], best = !old || s > old, m = award(q, s); if (best && s > 0) { this.cfg.best[q.id] = s; save(this.cfg); } this.paused = true; this.input.menu = true; this.sound.whistle(true);
    const nextUp = m === 'gold' ? 'Gold. Top of the class.' : `${(m === 'silver' ? q.gold : m === 'bronze' ? q.silver : q.bronze) - s} points off ${m === 'silver' ? 'gold' : m === 'bronze' ? 'silver' : 'bronze'}.`;
    this.ui.show({ title: q.name, style: 'pause', body: `<div class="res"><span class="medal ${m ?? ''}" style="width:3rem;height:3rem;margin-right:1.1rem"></span>${s}</div><p class="sub">${best && old ? `New best, up ${s - old}. ` : best ? '' : `Your best is ${old}. `}${nextUp}</p><p class="goals"><span><span class="medal gold"></span>${q.gold}</span><span><span class="medal silver"></span>${q.silver}</span><span><span class="medal bronze"></span>${q.bronze}</span></p>`, back: () => { this.mainMenu(2); this.drills(); }, items: [{ label: 'Try again', run: () => this.play1(q) }, { label: 'All skill games', run: () => { this.mainMenu(2); this.drills(); } }] });
  }
  private result(): void {
    const c = this.course!, t = this.time, old = this.cfg.best[c.id], best = !old || t < old, m = medal(c, t); if (best) { this.cfg.best[c.id] = t; save(this.cfg); } this.paused = true; this.input.menu = true;
    const nextUp = m === 'gold' ? 'Gold time. Nothing left to prove here.' : `${fmt(t - (m === 'silver' ? c.gold : m === 'bronze' ? c.silver : c.bronze))} s off ${m === 'silver' ? 'gold' : m === 'bronze' ? 'silver' : 'bronze'}.`;
    this.ui.show({ title: c.name, style: 'pause', body: `<div class="res"><span class="medal ${m ?? ''}" style="width:3rem;height:3rem;margin-right:1.1rem"></span>${fmt(t)}</div><p class="sub">${best && old ? `New best, ${fmt(old - t)} s faster. ` : best ? '' : `Your best is ${fmt(old!)}. `}${nextUp}</p><p class="goals"><span><span class="medal gold"></span>${fmt(c.gold)}</span><span><span class="medal silver"></span>${fmt(c.silver)}</span><span><span class="medal bronze"></span>${fmt(c.bronze)}</span></p>`, back: () => { this.mainMenu(2); this.drills(); }, items: [{ label: 'Try again', run: () => this.begin(c) }, { label: 'All skill games', run: () => { this.mainMenu(2); this.drills(); } }] });
  }

  // ---------- loop ----------
  private loop = (now: number): void => { this.frame(now); requestAnimationFrame(this.loop); };
  private frame(now: number): void { const raw = (now - this.last) / 1000; this.last = now; this.tick(Math.min(Math.max(raw, 0), 0.1), raw); }
  private readInput(): void {
    const i = this.input, u = this.rig.stickYaw, w = (x: number, y: number): [number, number] => [y * Math.sin(u) + x * Math.sin(u - Math.PI / 2), y * Math.cos(u) + x * Math.cos(u - Math.PI / 2)], [mx, mz] = w(i.move.x, i.move.y), [lx, lz] = w(i.look.x, i.look.y), p = this.world.user, look = Math.hypot(lx, lz) > 0.6 ? Math.atan2(lx, lz) : null, a = this.world.me;
    Object.assign(p, { mx, mz, sprint: i.sprint, jockey: i.jockey, face: look, pass: i.pass, through: i.through, lob: i.lob, shoot: i.shoot, finesse: i.finesse, mod: i.mod, flick: look ?? (i.knock ? (Math.hypot(mx, mz) > 0.2 ? Math.atan2(mx, mz) : a.face) : null) });
  }
  tick(dt: number, raw = dt): void {
    this.input.poll(dt); const w = this.world, live = this.mode !== 'menu' && !this.paused; if (live) this.readInput(); else Object.assign(w.user, newPad()); if (this.auto && live) { this.autoT += dt; Object.assign(w.user, newPad(), this.auto(this.autoT)); }
    if (this.done > 0 && this.course) Object.assign(w.user, newPad());
    if (!this.paused) {
      this.acc += dt; while (this.acc >= STEP && !this.paused) {
        this.acc -= STEP; this.squad.before(w); Object.assign(this.pb, { x: w.ball.x, y: w.ball.y, z: w.ball.z }); w.step(STEP); const ev = w.events.splice(0); this.hear(ev); if (this.session && live) { this.session.step(w, STEP, ev); if (this.session.result) { this.scored(); break; } } this.squad.after(w);
        if (Math.hypot(w.ball.x - this.pb.x, w.ball.z - this.pb.z) > 1) Object.assign(this.pb, { x: w.ball.x, y: w.ball.y, z: w.ball.z }); if (live && this.course) this.courseStep();
      }
      this.squad.update(w, this.acc / STEP, dt, (s, me) => { if (live) this.sound.step(me ? s : s * 0.45); }); if (this.squad.jumped) { this.squad.jumped = false; this.rig.cut(); }
      if (this.done > 0 && (this.done -= dt) <= 0) this.result();
    }
    this.draw(dt, live); this.stage.render(dt);
    if (this.cfg.fps) { this.frames++; this.fpsT += raw; if (this.fpsT > 0.5) { this.ui.fps(`${Math.round(this.frames / this.fpsT)} fps`); this.frames = 0; this.fpsT = 0; } }
  }
  /** sounds, rumble and net movement */
  private hear(ev: World['events']): void {
    const w = this.world, s = this.sound, b = w.ball; for (const e of ev) switch (e.type) {
      case 'kick': s.kick(e.speed); if (w.actors[e.by]?.team === 0) this.input.rumble(Math.min(1, e.speed / 32), 0.3, 70); break;
      case 'touch': s.tap(e.speed); if (e.kind === 'first' && e.speed > 9) this.input.rumble(0, 0.35, 45); break;
      case 'save': s.gloves(); break; case 'tackle': s.tap(9); this.input.rumble(0.5, 0.2, 90); break; case 'goal': s.whistle(true); this.input.rumble(0.9, 0.9, 380); break;
      case 'hit': if (e.hit === 'bounce') s.bounce(e.speed); else if (e.hit === 'post') { s.post(e.speed); this.input.rumble(0.8, 0.2, 90); } else if (e.hit === 'board') s.board(e.speed); else if (e.speed > 3 && performance.now() - this.netAt > 250) { this.netAt = performance.now(); s.net(e.speed); this.pitch.netHit(b.x, b.y, b.z, b.vx, b.vy, b.vz); } break;
    }
  }
  private netAt = 0; private lead = 0;
  private draw(dt: number, live: boolean): void {
    const w = this.world, me = w.controlled, v: MoveState = this.squad.list[me]!.view, k = this.acc / STEP, id = this.rig.id, close = id === 'hero' || id === 'pro', b = w.ball;
    this.ball.mesh.visible = w.hasBall; const bx = lerp(this.pb.x, b.x, k), by = lerp(this.pb.y, b.y, k), bz = lerp(this.pb.z, b.z, k); if (w.holder !== null) { this.squad.hands(w.holder, V); this.ball.update(b, V.x, V.y, V.z, 0); } else this.ball.update(b, bx, by, bz, this.paused ? 0 : dt);
    // the camera follows the ball, with the player pulling it a little
    const f = this.spot, q = w.hasBall && !close ? 0.68 : 0; this.lead += ((q && this.session?.id !== 'passing' ? (w.owner !== null && w.actors[w.owner]!.team === 1 ? 1.5 : 5.5) * Math.max(0, Math.min(1, (46 - bx) / 14)) : 0) - this.lead) * Math.min(1, dt * 1.6); f.x = lerp(v.x, bx, q) + this.lead; f.z = lerp(v.z, bz, q); f.vx = lerp(v.vx, Math.max(-9, Math.min(9, b.vx)), q); f.vz = lerp(v.vz, Math.max(-9, Math.min(9, b.vz)), q); f.face = v.face; this.rig.update(f, dt);
    this.stage.focus(close ? v.x : f.x, close ? v.z : f.z, close ? 7 : 27); this.squad.feet(me, this.feet); this.pitch.update(dt, v.x, v.z, this.feet, 2.5, close); this.stadium.update(dt, this.stage.camera.position); this.gates.update(dt);
    const cam = this.stage.camera, tag = (m: THREE.Mesh, i: number, h: number): void => { this.squad.head(i, m.position); m.position.y += h; m.quaternion.copy(cam.quaternion); }, a = w.actors[me]!;
    this.marker.visible = live && id !== 'pro'; if (this.marker.visible) tag(this.marker, me, 0.52);
    // who the pass is meant for, while the bar fills
    let to = -1; const ch = a.charge; if (live && ch && ch.b !== 'shoot' && w.passAssist !== 'manual') { const m = pickMate(b, Math.hypot(w.user.mx, w.user.mz) > 0.25 ? Math.atan2(w.user.mx, w.user.mz) : a.face, askedDistance(ch.b === 'lob' ? 'lob' : 'ground', ch.t), w.actors.filter((o) => o.active && o.team === 0 && !o.keeper && o.id !== me), PASS_ASSIST[w.passAssist].cone); if (m) to = m.id; }
    this.aimMark.visible = to >= 0; if (to >= 0) tag(this.aimMark, to, 0.5);
    const s = live || this.paused ? this.session : null, lit = s?.lit ?? null; this.litMark.visible = lit !== null; if (lit !== null) { const l = this.squad.list[lit]!.view, p = 1 + 0.1 * Math.sin(performance.now() / 130); this.litMark.position.set(l.x, 0.014, l.z); this.litMark.scale.set(p, 1, p); }
    this.rings.forEach((r, i) => { const t = s?.rings[i]; r.visible = !!t; if (t) { r.position.set(52.52, t.y, t.z); r.scale.setScalar((t.r / 0.62) * (1 + 0.25 * t.hit)); (r.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.45 + t.hit * 2; } });
    if (this.mode === 'menu') return; const pw = live ? w.power(a) : null; if (pw !== null) { V2.set(v.x, 0, v.z).project(cam); this.ui.power(pw, V2.x / 2 + 0.5, 0.5 - V2.y / 2); } else this.ui.power(null);
    if (this.lastMe !== a.id || this.kitKey !== a.name) { this.lastMe = a.id; this.kitKey = a.name; this.ui.setPlayer(a.name, a.number, this.club); } this.ui.update(Math.hypot(v.vx, v.vz) * 3.6, v.energy);
    this.ui.drawRadar(w.actors.map((o, i) => ({ x: this.squad.list[i]!.view.x, z: this.squad.list[i]!.view.z, face: o.face, me: i === me, colour: this.squad.list[i]!.colour })), w.hasBall ? { x: bx, z: bz } : null, this.course?.gates ?? [], this.next);
    if (s) { for (const n of s.notes.splice(0)) this.ui.call(n.text, n.sub, n.tone); if (s.id !== 'free') this.ui.setBoard(true, s.name, s.big, s.small); }
    const c = this.course; if (c) { const t = this.cfg.best[c.id]; this.ui.setClock(true, this.time, `Gate <b>${Math.min(this.next, c.gates.length)}/${c.gates.length}</b><br>${t ? `Best <b>${fmt(t)}</b>` : `Gold <b>${fmt(c.gold)}</b>`}`); }
  }
  private courseStep(): void {
    const c = this.course!, w = this.world, a = w.actors[0]!, p = this.squad.list[0]!.prev; if (this.done > 0) return; if (this.running) this.time += STEP; const g = c.gates[this.next];
    if (c.ball && (w.dead || (w.owner === null && Math.hypot(w.ball.vx, w.ball.vz) < 0.2 && w.dist(a, w.ball) > 6))) w.give(a);
    if (g && crossed(g, p.x, p.z, a.x, a.z) && (!c.ball || w.dist(a, w.ball) < 2.4)) { this.next++; this.running = true; this.gates.set(c, this.next); this.sound.gate(this.next); this.input.rumble(0.25, 0.5, 90); if (this.next === c.gates.length) { this.done = 1.4; this.sound.finish(); this.input.rumble(0.7, 0.7, 260); this.ui.flash(fmt(this.time)); } else if (this.next > 1) this.ui.flash(fmt(this.time)); }
  }
}
