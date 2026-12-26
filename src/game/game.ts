import * as THREE from 'three';
import { MotionDB } from '../anim/motion';
import { lerp } from '../core/math';
import { load, save } from '../core/store';
import { Flick } from '../input/flick';
import { GLYPH, Input, type Nav } from '../input/input';
import { CAMERAS, CameraRig, type CamId } from '../render/camera';
import { BallView } from '../render/ball';
import { drawCrest } from '../render/kit';
import { Pitch } from '../render/pitch';
import { parseBody } from '../render/player';
import { Stadium } from '../render/stadium';
import { PRESETS, Stage, type Quality } from '../render/stage';
import { PASS_ASSIST, askedDistance, pickMate, type AssistLevel } from '../sim/kick';
import { R } from '../sim/ball';
import type { MoveInput, MoveState } from '../sim/player';
import { newPad, World, type Pad } from '../sim/world';
import { TRICKS } from '../sim/tricks';
import { fmt, gesture, stars, UI, type Item } from '../ui/ui';
import { CLUBS, inAway, visitors, type Club, type VenueId } from './clubs';
import { COURSES, crossed, medal, type Course } from './courses';
import { GateView } from './gates';
import { Attack, award, FreePlay, GAMES, hero, School, SmallSided, SQUAD, type Session, type Skillgame } from './session';
import { Sound } from './sound';
import { Squad } from './squad';
import { ANGLES, angle, Director, type Angle } from './director';
import { Tape } from './replay';
import * as scenes from './scenes';
import type { Photo } from '../render/photo';
import { crest } from './matchui';
import { FORMATIONS } from '../sim/formation';
import { CrowdArt } from '../render/crowd';
import { Rain } from '../render/weather';
import { arenaAll } from '../render/light';
import { ARENAS } from '../render/arena';
import { Match, MAX_SUBS } from './match';
import { board, fitBar, scoreline, table, versus } from './matchui';
import { teamOf } from './teams';
import { LEVELS } from '../sim/brain';
import { SHAPES } from '../sim/formation';
import { GOAL } from '../sim/ball';
import { angDiff } from '../core/math';

/** passes that make a clean photo */ const SPP = 160;
const STEP = 1 / 120, V = new THREE.Vector3(), V2 = new THREE.Vector3();
export const HERO = SQUAD[0]!;
const MIND = ['Defensive', 'Balanced', 'Attacking'], SW = { auto: 'Automatic', air: 'Loose balls in the air', manual: 'Manual' } as const, HALVES = [2, 3, 4, 5, 6, 8, 10, 15, 45];
type Mode = 'menu' | 'course' | 'session';
const AL: AssistLevel[] = ['assisted', 'semi', 'manual'], ALN: Record<AssistLevel, string> = { assisted: 'Assisted', semi: 'Semi', manual: 'Manual' };

export class Game {
  private cfg = load(); private ui = new UI(); private input = new Input(); private sound = new Sound(); private stage!: Stage; private pitch!: Pitch; private stadium!: Stadium; private rig!: CameraRig; private squad!: Squad; private gates = new GateView(); private marker!: THREE.Mesh; private aimMark!: THREE.Mesh; private litMark!: THREE.Mesh; private rings: THREE.Mesh[] = []; private arrow!: THREE.Mesh; private dead: { t: number; set: World['set'] } | null = null; private foeKit: Club | null = null; private kits = 0; private cuts = 0;
  readonly world = new World(1 + Math.floor(Math.random() * 1e6)); private ball = new BallView(); private pb = { x: 0, y: R, z: 0 }; private spot = { x: 0, z: 0, vx: 0, vz: 0, face: 0 };
  private mode: Mode = 'menu'; private paused = false; private acc = 0; private last = 0; private frames = 0; private fpsT = 0; private feet = new Float32Array(4); private flick = new Flick(TRICKS); private flicked = false; private hold: number | null = null; private bo = new THREE.Vector3(); private bs = new THREE.Vector3(); private kitKey = ''; private lastMe = 0;
  private course: Course | null = null; private next = 0; private time = 0; private running = false; private done = 0; private session: Session | null = null; private game: Skillgame | null = null;
  /** scripted input for automated checks */ auto: ((t: number) => Partial<Pad> | MoveInput) | null = null; private autoT = 0;

  async boot(): Promise<void> {
    const ui = this.ui, base = import.meta.env.BASE_URL + 'assets/'; let got = 0; const files = ['player.bin', 'motion.bin'] as const;
    this.stage = new Stage(document.getElementById('view') as HTMLCanvasElement);
    const bin = async (f: string): Promise<ArrayBuffer> => { const r = await fetch(base + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); const b = await r.arrayBuffer(); ui.progress((got += 0.22)); return b; };
    const [body, motion, mask, hairs] = await Promise.all([bin(files[0]), bin(files[1]), new THREE.TextureLoader().loadAsync(base + 'skin.jpg'), new THREE.TextureLoader().loadAsync(base + 'hair.jpg'), document.fonts.load('800 40px "Barlow Condensed"')]);
    mask.flipY = hairs.flipY = false; mask.anisotropy = hairs.anisotropy = 8; ui.progress(0.6, 'Preparing animation'); await new Promise((r) => setTimeout(r, 20));
    const asset = parseBody(body, mask, hairs), db = new MotionDB(motion, asset.sk); this.squad = new Squad(asset, db); ui.progress(0.8, 'Building the stadium'); await new Promise((r) => setTimeout(r, 20));
    this.pitch = new Pitch(); this.stadium = new Stadium(); 
    const ms = new THREE.Shape([new THREE.Vector2(-0.2, 0.13), new THREE.Vector2(0.2, 0.13), new THREE.Vector2(0, -0.12)]); this.marker = new THREE.Mesh(new THREE.ShapeGeometry(ms), new THREE.MeshBasicMaterial({ color: '#c8f542', side: THREE.DoubleSide })); this.marker.visible = false;
    this.aimMark = new THREE.Mesh(this.marker.geometry, new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, transparent: true, opacity: 0.85 })); this.aimMark.scale.setScalar(0.8); this.aimMark.visible = false;
    const lg = new THREE.RingGeometry(0.62, 0.78, 48); lg.rotateX(-Math.PI / 2); this.litMark = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: '#c8f542', transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); this.litMark.visible = false;
    const ag = new THREE.PlaneGeometry(0.34, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), ac = document.createElement('canvas'); ac.width = 64; ac.height = 256; const ax = ac.getContext('2d')!; ax.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { ax.globalAlpha = 0.95 - i * 0.13; const y = 8 + i * 42; ax.beginPath(); ax.moveTo(6, y + 30); ax.lineTo(32, y); ax.lineTo(58, y + 30); ax.lineTo(58, y + 38); ax.lineTo(32, y + 12); ax.lineTo(6, y + 38); ax.fill(); } this.arrow = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(ac), color: '#c8f542', transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 })); this.arrow.visible = false; this.stage.scene.add(this.arrow);
    for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 12, 48), new THREE.MeshStandardMaterial({ color: '#c8f542', emissive: '#c8f542', emissiveIntensity: 0.45, roughness: 0.4 })); r.rotation.y = Math.PI / 2; r.visible = false; this.rings.push(r); }
    this.stage.scene.add(this.pitch.group, this.stadium.group, this.squad.group, this.rain.group, this.ball.mesh, this.gates.group, this.marker, this.aimMark, this.litMark, ...this.rings); this.rig = new CameraRig(this.stage.camera); this.rig.shot = (c, dt): boolean => this.dir.camera(c, dt); this.dir.onWipe = (): void => this.ui.wipe(this.us); arenaAll(this.gates.group);
    this.stage.setQuality(this.cfg.quality); this.squad.px = PRESETS[this.cfg.quality].kit; this.idle(); await this.dress(); this.applySettings(); this.applyClub(); this.bind(); this.mainMenu(); this.last = performance.now(); this.frame(this.last); ui.progress(1); ui.loaded(); requestAnimationFrame(this.loop);
  }
  private get club(): Club { return CLUBS.find((c) => c.id === this.cfg.club) ?? CLUBS[0]!; }
  /** the strip we play in, and theirs */
  private get us(): Club { return this.cfg.away ? inAway(this.club) : this.club; }
  private get them(): Club { return this.foeKit ?? visitors(this.us, this.rival); }
  private dir = new Director(); private tape = new Tape(); private shots = 0;
  private get film(): scenes.Set { return { world: this.world, squad: this.squad, ball: this.ball, tape: this.tape, pitch: this.pitch, stadium: this.stadium, say: (h, k) => this.ui.caption(h, k), tag: (on) => this.ui.replayTag(on) }; }
  /** hand the picture to the director; the pad only skips until it is over */
  private roll(l: import('./director').Step[], done: () => void = () => {}): void { this.input.menu = true; this.ui.cinema(true); this.dir.run(l, () => { this.ui.caption('', ''); this.ui.replayTag(false); this.ui.cinema(false); if (!this.ui.open) this.input.menu = false; this.rig.cut(); done(); }); }
  private cutOut(): void { this.lens?.pic?.dispose(); this.lens = null; if (this.dir.busy) { this.dir.stop(); this.ui.caption('', ''); this.ui.replayTag(false); this.ui.cinema(false); this.squad.restore(); this.rig.cut(); } this.viewer = null; }
  private intro(m: Match): void {
    const c = this.cfg, when = { day: 'Afternoon', dusk: 'Evening', night: 'Under the lights' }[c.time], A = this.stadium.A, eleven = (t: 0 | 1): string => { const T = m.teams[t], l = this.world.actors.filter((a) => a.active && a.team === t).sort((a, b) => a.slot - b.slot); return `${crest(T.club)}<div><b>${T.club.name}</b><em>${m.sides[t].formation}</em><p>${l.map((a) => `<span><i>${a.number}</i>${a.name}</span>`).join('')}</p></div>`; }; void FORMATIONS;
    this.roll(scenes.kickoff(this.film, `<div class="tt">${crest(m.teams[0].club)}<div><b>${m.teams[0].club.name}</b><b>${m.teams[1].club.name}</b></div>${crest(m.teams[1].club)}</div><p>${A.name} · ${A.seats.toLocaleString('en')} seats · ${when}${c.weather === 'rain' ? ', rain' : ''}</p>`, [eleven(0), eleven(1)]), () => { this.ball.mesh.visible = true; this.squad.sync(this.world, this.us, this.them, true); this.squad.refs.jump(this.world); this.tape.clear(); this.sound.whistle(); });
  }
  private viewer: { from: number; to: number; at: number; angle: Angle; speed: number; play: boolean; m: { x: number; z: number }; s: number } | null = null;
  /** instant replay: choose the camera and the speed */
  private again2(back: () => void): void {
    if (this.tape.to - this.tape.from < 1) { this.ui.toast('Nothing to replay yet'); return; } const q = scenes.again(this.film, () => ({ from: Math.max(this.tape.from + 0.05, this.tape.to - 9), to: this.tape.to })), v = (this.viewer = { ...q, at: q.from, angle: 'gantry' as Angle, speed: 1, play: true }); this.ui.hide(); this.input.menu = true; this.ui.cinema(true); this.ui.replayTag(true); this.viewBack = (): void => { this.viewer = null; this.dir.stop(); this.squad.restore(); this.ui.caption('', ''); this.ui.replayTag(false); this.ui.cinema(false); this.rig.cut(); back(); }; this.viewShot(v);
  }
  private viewBack: () => void = () => {};
  private viewShot(v: NonNullable<Game['viewer']>): void { const g = GLYPH[this.input.device]; this.dir.run([{ dur: 1e9, freeze: true, cam: angle(v.angle, this.ball.mesh, v.m, v.s), tick: (_t, dt) => { const d = v.play ? dt * v.speed : 0; v.at += d; if (v.at > v.to) v.at = v.from; this.tape.show(v.at, Math.max(d, 1e-4), this.squad, this.ball); this.ui.scrub((v.at - v.from) / (v.to - v.from)); } }]); this.ui.caption(`<b>${ANGLES[v.angle]}</b><span>${v.play ? (v.speed === 1 ? 'Full speed' : `${v.speed}× speed`) : 'Paused'}</span><kbd>◀ ▶</kbd>Camera<kbd>▲ ▼</kbd>Speed<kbd>${g.ok}</kbd>${v.play ? 'Pause' : 'Play'}<kbd>${g.through}</kbd>Photo<kbd>${g.back}</kbd>Back`, 'view'); }
  private viewNav(n: Nav): void { const v = this.viewer!, A = Object.keys(ANGLES) as Angle[], S = [0.15, 0.3, 0.5, 1]; if (n === 'left' || n === 'right') v.angle = A[(A.indexOf(v.angle) + (n === 'right' ? 1 : -1) + A.length) % A.length]!; else if (n === 'up' || n === 'down') v.speed = S[Math.max(0, Math.min(3, S.indexOf(v.speed) + (n === 'up' ? 1 : -1)))]!; else if (n === 'ok') v.play = !v.play; else if (n === 'extra') { this.dir.stop(); this.photo(() => { this.ui.replayTag(true); this.input.menu = true; this.viewShot(v); }); return; } else if (n === 'back' || n === 'pause') { this.sound.tick(); this.viewBack(); return; } this.sound.tick(); this.viewShot(v); }
  // ---------- photo mode ----------
  private lens: { x: number; y: number; z: number; yaw: number; pitch: number; fov: number; focus: number; stop: number; pic: Photo | null; busy: boolean; done: boolean; was: Record<string, boolean>; back: () => void } | null = null;
  private photo(back: () => void): void {
    const c = this.stage.camera, d = c.getWorldDirection(new THREE.Vector3()), t = this.viewer; this.ui.hide(); this.input.menu = false; this.ui.cinema(true); this.ui.replayTag(false); const b = this.ball.mesh.position, far = Math.hypot(c.position.x - b.x, c.position.z - b.z) > 16; if (!t && far) { const v = this.squad.list[this.world.controlled]!.view, a = v.face + 0.6; c.position.set(v.x + Math.sin(a) * 4.5, 1.5, v.z + Math.cos(a) * 4.5); d.set(v.x - c.position.x, -0.35, v.z - c.position.z).normalize(); c.fov = 38; }
    this.lens = { x: c.position.x, y: c.position.y, z: c.position.z, yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y), fov: c.fov, focus: 0, stop: 2, pic: null, busy: false, done: false, was: {}, back }; this.dir.run([{ dur: 1e9, freeze: true, cam: (k) => { const l = this.lens!, cp = Math.cos(l.pitch); k.position.set(l.x, l.y, l.z); if (k.fov !== l.fov) { k.fov = l.fov; k.updateProjectionMatrix(); } k.lookAt(l.x + Math.sin(l.yaw) * cp, l.y + Math.sin(l.pitch), l.z + Math.cos(l.yaw) * cp); } }]); this.lensHelp();
  }
  private lensHelp(): void { const l = this.lens!, g = GLYPH[this.input.device], k = (a: string, b: string): string => `<kbd>${a}</kbd>${b}`; this.ui.caption(l.busy ? '<b>Setting up the shot</b>' : l.pic ? `<b>${l.done ? 'Finished' : 'Tracing light'}</b><span class="pc">${Math.min(100, Math.round((l.pic.samples / SPP) * 100))}%</span>${k(g.pass!, 'Save picture')}${k(g.shoot!, 'Move the camera')}` : `<b>Photo mode</b>${k(g.move!, 'Move')}${k(g.skill!, 'Look')}${k(`${g.jockey} ${g.sprint}`, 'Down, up')}${k(`${g.mod} ${g.finesse}`, 'Zoom')}${k(`${g.prev} ${g.next}`, `Blur ${['off', 'soft', 'medium', 'strong'][l.stop]}`)}${k(g.pass!, 'Take photo')}${k(g.pause!, 'Back')}`, 'view'); }
  private lensNav(n: Nav): void { const l = this.lens!; if (n === 'pause') { if (l.pic) this.retake(); else { this.lens = null; this.ui.caption('', ''); this.dir.stop(); this.squad.restore(); if (!this.viewer) this.ui.cinema(false); this.rig.cut(); this.sound.tick(); l.back(); } return; } if (!l.pic && (n === 'prev' || n === 'next')) { l.stop = Math.max(0, Math.min(3, l.stop + (n === 'next' ? 1 : -1))); this.sound.tick(); this.lensHelp(); } }
  private retake(): void { const l = this.lens!; l.pic?.dispose(); l.pic = null; l.done = false; this.sound.tick(); this.lensHelp(); }
  /** what the middle of the picture is pointing at */
  private focusAt(): number { const c = this.stage.camera, d = c.getWorldDirection(V); let best = 1e9, bd = 0.09; for (const v of this.squad.list.slice(0, this.squad.count)) { if (!v.model.root.visible) continue; for (const h of [1.6, 1.1, 0.5]) { V2.set(v.view.x, h, v.view.z).sub(c.position); const t = V2.dot(d), e = Math.sqrt(Math.max(0, V2.lengthSq() - t * t)); if (t > 0.4 && e / t < bd && e < 0.7) { bd = e / t; best = t - 0.12; } } } return best < 1e8 ? best : d.y < -0.02 ? Math.min(60, c.position.y / -d.y) : 30; }
  private lensStep(dt: number): void {
    const l = this.lens!, i = this.input, down = (k: 'pass' | 'shoot'): boolean => { const v = i[k], e = v && !l.was[k]; l.was[k] = v; return e; }, ok = down('pass'), no = down('shoot'); if (l.pic) { l.pic.step(dt); l.pic.show(); const p = Math.min(100, Math.round((l.pic.samples / SPP) * 100)); this.ui.percent(`${p}%`); if (!l.done && l.pic.samples >= SPP) { l.done = true; this.sound.ok(); this.lensHelp(); } if (no) this.retake(); else if (ok) this.savePhoto(); return; }
    if (l.busy) return; const s = Math.sin(l.yaw), c = Math.cos(l.yaw), v = dt * 5.5 * (l.fov / 40 + 0.25), m = this.mouse; l.yaw -= i.look.x * dt * 1.5 * (l.fov / 45) + m.x * 0.0035 * (l.fov / 45); l.pitch = Math.max(-1.35, Math.min(1.35, l.pitch + i.look.y * dt * 1.1 * (l.fov / 45) - m.y * 0.0035 * (l.fov / 45))); l.fov = Math.max(9, Math.min(80, l.fov * (1 + m.w * 0.0008) * (1 + ((i.mod ? 1 : 0) - (i.finesse ? 1 : 0)) * dt * 0.9))); m.x = m.y = m.w = 0;
    l.x = Math.max(-57, Math.min(57, l.x + (s * i.move.y - c * i.move.x) * v)); l.z = Math.max(-38.4, Math.min(41, l.z + (c * i.move.y + s * i.move.x) * v)); l.y = Math.max(0.12, Math.min(30, l.y + ((i.sprint ? 1 : 0) - (i.jockey ? 1 : 0)) * v * 0.6));
    if (ok) { l.busy = true; this.lensHelp(); setTimeout(() => { void this.expose(); }, 60); }
  }
  private mouse = { x: 0, y: 0, w: 0 };
  private async expose(): Promise<void> {
    const l = this.lens; if (!l) return; try { const { Photo: P } = await import('../render/photo'); const cv = this.stage.renderer.domElement; if (this.lens !== l) return; this.squad.cull(this.stage.camera); l.focus = this.focusAt(); l.pic = new P({ stage: this.stage, stadium: this.stadium, pitch: this.pitch, people: [...this.squad.list.slice(0, this.squad.count).map((v) => v.model), ...(this.squad.refs.on ? this.squad.refs.list.map((o) => o.model) : [])], ball: this.ball.mesh, props: [this.gates.group, ...this.squad.refs.props], mask: this.squad.asset.mask, hairMask: this.squad.asset.hairMask }, cv.width, cv.height, l.focus, [0, 0.012, 0.028, 0.06][l.stop]!); } catch (e) { console.error(e); this.ui.toast('This graphics card cannot trace photos'); } l.busy = false; this.lensHelp();
  }
  private savePhoto(): void { const cv = this.stage.renderer.domElement; this.lens!.pic!.show(); cv.toBlob((b) => { if (!b) { this.ui.toast('Could not save the picture'); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `football-${this.club.short}-${this.stadium.id}.png`.toLowerCase(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); this.ui.toast('Picture saved to your downloads'); }, 'image/png'); }
  private rain = new Rain(); private dressing = 0; private set = '';
  /** ground, time of day and weather. Training happens at home; a match goes where the menu says */
  async dress(): Promise<void> {
    const c = this.cfg, base = import.meta.env.BASE_URL + 'assets/', id: VenueId = c.venue === 'home' ? this.club.ground : c.venue, P = PRESETS[c.quality], key = `${id}/${c.time}/${c.weather}/${P.crowd}`; if (key === this.set) return; const n = ++this.dressing; this.set = key; this.ui.busy(true);
    try { await this.stadium.load(id, base, () => new CrowdArt(this.stage.renderer, this.squad.asset), P.crowd); if (n !== this.dressing) return; await this.stage.setMood(c.time, c.weather, this.stadium.bake, base); if (n !== this.dressing) return; } catch (e) { this.set = ''; if (this.ready) { this.ui.toast('Could not load the stadium. Check your connection'); return; } throw e; } finally { if (n === this.dressing) this.ui.busy(false); }
    this.pitch.look(this.stadium.A.mow, id === 'harbour' ? 0.85 : id === 'ironworks' ? 0.5 : 0.25); this.stadium.setClubs(this.club, this.rival); this.stadium.relight(); this.stadium.hide(false); this.stage.capture([this.squad.group, this.ball.mesh, this.marker, this.aimMark, this.litMark, this.arrow, this.gates.group, this.rain.group, ...this.rings]);
  }
  private applyClub(): void { this.squad.sync(this.world, this.us, this.them); this.kitKey = this.club.id; this.stadium.setClubs(this.club, this.rival); void this.dress(); this.ui.setPlayer(HERO.name, HERO.number, this.club); }
  private applySettings(): void {
    const c = this.cfg; if (this.session instanceof Match) this.session.switching = c.switching; if (this.stage.quality !== c.quality || !this.ready) { this.stage.setQuality(c.quality); const P = PRESETS[c.quality]; this.pitch.setBlades(P.blades); this.rain.setCount(P.rain); this.squad.px = P.kit; if (this.ready) { this.resquad(); void this.dress(); } this.ready = true; }
    this.input.deadzone = c.deadzone / 100; this.input.vibration = c.vibration; this.sound.volume(c.volume / 10); this.rig.height = c.camHeight; this.rig.zoom = c.camZoom; this.ui.hints = c.hints; this.world.passAssist = c.passAssist; this.world.shotAssist = c.shotAssist; if (this.mode !== 'menu') { this.rig.set(c.cam); this.ui.showHud(true); } if (!c.fps) this.ui.fps(null); save(c);
  }
  private resquad(): void { this.squad.sync(this.world, this.us, this.them, this.mt !== null); this.kitKey = ''; }
  private ready = false;
  private bind(): void {
    const i = this.input; this.ui.tick = (): void => this.sound.tick(); this.ui.okSound = (): void => this.sound.ok(); addEventListener('pointerdown', () => this.sound.start()); window.addEventListener('pointermove', (e: PointerEvent) => { if (this.lens && e.buttons) { this.mouse.x += e.movementX; this.mouse.y += e.movementY; } }); window.addEventListener('wheel', (e: WheelEvent) => { this.mouse.w += e.deltaY; }, { passive: true }); addEventListener('resize', () => this.stage.resize());
    i.onSwitch = (): void => { if (this.mode === 'session' && !this.paused) this.world.switchPlayer(); };
    i.onAny = (): void => this.sound.start(); i.onDevice = (d): void => this.ui.setDevice(d); i.onPad = (n): void => { this.ui.toast(n ? `${n} connected` : 'Controller disconnected'); if (!n && this.mode !== 'menu' && !this.paused) this.pause(); };
    i.onNav = (n): void => this.nav(n); document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode !== 'menu' && !this.paused) this.pause(); });
  }
  private nav(n: Nav): void {
    if (this.ui.open) { this.ui.nav(n); return; } if (this.lens) { this.lensNav(n); return; } if (this.viewer) { this.viewNav(n); return; } if (this.dir.busy) { if (n === 'ok' || n === 'back' || n === 'pause') { this.sound.tick(); this.dir.skip(); } return; }
    if (n === 'pause') this.pause(); else if (n === 'restart') { if (this.course) this.begin(this.course); else this.again(); } else if (n === 'prev' || n === 'next') { if (this.session instanceof School) { this.session.show(this.session.lesson.i + (n === 'next' ? 1 : -1)); this.sound.tick(); } else if (this.session instanceof Match && this.session.phase !== 'full') { const s = this.session.sides[0]; s.mind = Math.max(-1, Math.min(1, s.mind + (n === 'next' ? 1 : -1))); this.sound.tick(); this.ui.toast(`Mentality: ${MIND[s.mind + 1]}`); } } else if (n === 'camera') { const k = Object.keys(CAMERAS) as Array<keyof typeof CAMERAS>, c = k[(k.indexOf(this.cfg.cam as 'tele') + 1) % k.length]!; this.cfg.cam = c; this.applySettings(); this.ui.toast(`${CAMERAS[c]} camera`); }
  }
  /** one player standing on the grass, behind the menus */
  private idle(): void { const w = this.world; w.clear(); w.hasBall = false; hero(w, 19, 23, 0.35); this.squad.sync(w, this.us, this.them); this.ground(); }
  /** show the pitch the rules are using */ private ground(): void { const s = this.session instanceof SmallSided; this.pitch.small(s); this.ui.field(s); }

  // ---------- screens ----------
  private mainMenu(start = 0): void {
    this.cutOut(); this.mode = 'menu'; this.paused = false; this.course = null; this.session = null; this.game = null; this.foeKit = null; this.gates.set(null); this.input.menu = true; this.ui.showHud(false); this.ui.setClock(false); this.ui.setBoard(false); this.ui.setScore(false); this.ui.setCard(null); this.rig.set('hero'); this.rig.behind = null; this.dead = null; this.arrow.visible = false; this.idle(); this.rig.cut();
    this.ui.show({ brand: true, title: 'Football<br>Simulator', sub: `Training ground · ${this.club.name}`, start, items: [
      { label: 'Kick off', note: 'Eleven a side, full rules, against the computer', run: () => this.matchMenu() }, { label: 'Small-sided game', note: '1 v 1 or 3 v 3, three minutes, keepers in goal', run: () => this.sidedMenu() }, { label: 'Skill school', note: `24 moves, both feet · ${Object.values(this.cfg.skills).reduce((n, b) => n + (b & 1) + ((b >> 1) & 1), 0)}/48 learned`, run: () => this.school() },
      { label: 'Attack v defence', note: `${this.cfg.mates + 1} v ${this.cfg.defenders}${this.cfg.keeper ? ' and a keeper' : ''}`, run: () => this.attack() }, { label: 'Free training', note: 'You, a ball and the whole pitch', run: () => this.free() }, { label: 'Skill games', note: 'Finishing, passing, dribbling and pace', run: () => this.drills() },
      { label: 'Club and kit', note: this.club.name, run: () => this.clubs() }, { label: 'Controls', run: () => this.controls(() => this.mainMenu(7)) }, { label: 'Settings', run: () => this.settings(() => this.mainMenu(8)) } ] });
  }
  // ---------- the match ----------
  private get rival(): Club { const r = CLUBS.find((c) => c.id === this.cfg.rival); return r && r !== this.club ? r : CLUBS[(CLUBS.indexOf(this.club) + 1) % CLUBS.length]!; }
  private matchMenu(start = 9): void {
    const c = this.cfg, cyc = <T>(l: readonly T[], v: T, d: number): T => l[(l.indexOf(v) + d + l.length) % l.length]!, shape = (): string => c.shape || teamOf(this.club).formation, body = (): string => versus(teamOf(this.club), teamOf(this.rival), shape()), ch = (f: (d: number) => void) => (d: number): void => { f(d); save(c); this.ui.setBody(body()); };
    this.ui.show({ title: 'Kick off', body: body(), start, back: () => this.mainMenu(0), items: [
      { label: 'Your club', value: () => this.club.name, change: ch((d) => { c.club = cyc(CLUBS, this.club, d).id; c.shape = ''; c.venue = 'home'; if (c.rival === c.club) c.rival = cyc(CLUBS, this.club, 1).id; this.applyClub(); }) }, { label: 'Opponent', value: () => this.rival.name, change: ch((d) => { let r = cyc(CLUBS, this.rival, d); if (r === this.club) r = cyc(CLUBS, r, d); c.rival = r.id; this.applyClub(); }) },
      { label: 'Formation', value: shape, change: ch((d) => { c.shape = cyc(SHAPES, shape(), d); }) }, { label: 'Stadium', value: () => (c.venue === 'home' ? `${ARENAS[this.club.ground].name}` : ARENAS[c.venue].name), change: ch((d) => { const l = Object.keys(ARENAS) as VenueId[]; c.venue = cyc(l, c.venue === 'home' ? this.club.ground : c.venue, d); void this.dress(); }) }, { label: 'Time of day', value: () => ({ day: 'Day', dusk: 'Dusk', night: 'Night' })[c.time], change: ch((d) => { c.time = cyc(['day', 'dusk', 'night'] as const, c.time, d); void this.dress(); }) }, { label: 'Weather', value: () => (c.weather === 'rain' ? 'Rain' : 'Dry'), change: ch(() => { c.weather = c.weather === 'rain' ? 'clear' : 'rain'; void this.dress(); }) }, { label: 'Your strip', value: () => (c.away ? 'Away' : 'Home'), change: ch(() => { c.away = !c.away; this.applyClub(); }) }, { label: 'Difficulty', value: () => LEVELS[c.level]!.name, change: ch((d) => { c.level = Math.max(0, Math.min(4, c.level + d)); }) }, { label: 'Half length', value: () => `${c.half} minutes`, change: ch((d) => { c.half = cyc(HALVES, c.half, d); }) }, { label: 'Kick off', run: () => this.match() } ] });
  }
  private match(): void { const c = this.cfg, m = new Match({ home: this.club, away: this.rival, formation: c.shape || undefined, level: c.level, half: c.half }); m.switching = c.switching; this.foeKit = visitors(this.us, this.rival); this.kits = 0; this.cuts = 0; this.open(m); }
  private get mt(): Match | null { return this.session instanceof Match ? this.session : null; }
  private team(m: Match, back: () => void, start = 0): void {
    const w = this.world, side = document.createElement('canvas'), S = m.sides[0], men = (): typeof w.actors => w.actors.filter((a) => a.active && a.team === 0).sort((a, b) => a.slot - b.slot), list = men(), note = (a: (typeof w.actors)[number]): string => { const p = m.waiting(a.id); return p ? `${p.name} on` : ''; }; let lit = -1; const draw = (): void => board(side, this.club, S.formation, men(), lit, note), cyc = (d: number): string => SHAPES[(SHAPES.indexOf(S.formation) + d + SHAPES.length) % SHAPES.length]!, at = (k: number): void => this.team(m, back, k); draw();
    this.ui.show({ title: 'Team management', sub: `${MAX_SUBS - m.swaps} substitutions left. Changes happen at the next stoppage.`, style: 'pause', side, start, back, onSelect: (i) => { lit = list[i - 2]?.id ?? -1; draw(); }, items: [
      { label: 'Formation', value: () => S.formation, change: (d) => { m.reshape(w, 0, cyc(d)); this.cfg.shape = S.formation; save(this.cfg); draw(); } }, { label: 'Mentality', value: () => MIND[S.mind + 1]!, change: (d) => { S.mind = Math.max(-1, Math.min(1, S.mind + d)); } },
      ...list.map((a, i): Item => ({ label: `${a.role} &nbsp;${a.name}${m.booked(a.id) ? ' <span style="color:#ffd21f">▮</span>' : ''}`, note: m.waiting(a.id) ? `Off for ${m.waiting(a.id)!.name}. Choose again to undo` : undefined, right: fitBar(a.fit), run: () => { if (m.waiting(a.id)) { m.cancel(a.id); at(i + 2); } else this.bench(m, a.id, () => at(i + 2)); } })), { label: 'Back', run: back } ] });
  }
  private bench(m: Match, out: number, back: () => void): void {
    const a = this.world.actors[out]!, side = document.createElement('canvas'), men = this.world.actors.filter((q) => q.active && q.team === 0), free = m.bench[0].filter((p) => !m.coming(p) && (p.role === 'GK') === a.keeper), full = m.swaps >= MAX_SUBS; board(side, this.club, m.sides[0].formation, men, out, () => '');
    this.ui.show({ title: `${a.name} off`, sub: full ? 'All five substitutions have been used.' : `${a.role}, number ${a.number}. Who comes on?`, style: 'pause', side, back, items: [...(full ? [] : free.map((p): Item => ({ label: `${p.role} &nbsp;${p.name}`, note: a.keeper ? `Goalkeeping ${p.skill.keeping}` : `Pace ${p.skill.pace} · passing ${p.skill.passing} · shooting ${p.skill.shooting} · strength ${p.skill.strength}`, right: String(p.rating), run: () => { m.substitute(0, out, p); back(); } }))), { label: 'Back', run: back }] });
  }
  /** half time and full time */
  private breakTime(m: Match, start = 0): void {
    this.paused = true; this.input.menu = true; const full = m.phase === 'full', again = (): void => this.breakTime(m, 1), [a, b] = m.score2, key = `match${this.cfg.level}`; if (full && !m.o.robots && start === 0) { if (a > b) { this.cfg.best[key] = (this.cfg.best[key] ?? 0) + 1; save(this.cfg); } }
    this.ui.show({ title: full ? (a > b ? 'You win' : a < b ? 'You lose' : 'Draw') : 'Half time', sub: full ? `Full time · ${LEVELS[this.cfg.level]!.name} · ${this.cfg.best[key] ?? 0} won at this level` : undefined, style: 'pause', start, body: scoreline(m) + table(m), items: full ? [{ label: 'Play again', run: () => this.match() }, { label: 'Change teams', run: () => { this.mainMenu(0); this.matchMenu(0); } }, { label: 'Quit to menu', run: () => this.mainMenu() }] : [{ label: 'Second half', run: () => { m.second(this.world); this.resync(m); this.paused = false; this.ui.hide(); this.input.menu = false; this.rig.cut(); } }, { label: 'Team management', run: () => this.team(m, again) }, { label: 'Quit to menu', run: () => this.mainMenu() }] });
  }
  private resync(m: Match): void { this.kits = m.kits; this.cuts = m.cuts; this.resquad(); }
  private sidedMenu(start = 0): void { this.ui.show({ title: 'Small-sided game', sub: 'Three minutes on a short pitch. Most goals wins.', start, back: () => this.mainMenu(1), items: [{ label: '1 v 1', note: 'You against one defender, and a keeper to beat', run: () => this.sided(1) }, { label: '3 v 3', note: 'Two team-mates, throw-ins, corners and free kicks', run: () => this.sided(3) }] }); }
  private sided(n: 1 | 3): void { this.open(new SmallSided(n)); }
  private school(first?: number): void { this.open(new School(this.cfg.skills, first)); }
  private skillList(back: () => void, style: 'menu' | 'pause'): void { const d = this.input.device; this.ui.show({ title: 'Skill moves', sub: 'Up is the way your player faces. Swap left and right to go the other way.', style, back, body: `<div class="sk">${TRICKS.map((t) => `<div>${stars(t.stars)}<b>${t.name}</b>${gesture(t.g, d)}</div>`).join('')}</div>`, items: [{ label: 'Back', run: back }] }); }
  private drills(): void {
    const m = (k: string | null): string => `<span class="medal ${k ?? ''}"></span>`; this.ui.show({ title: 'Skill games', sub: 'Beat your best. Every game has bronze, silver and gold.', back: () => this.mainMenu(4), items: [...GAMES.map((q): Item => { const b = this.cfg.best[q.id]; return { label: q.name, note: q.blurb, right: b ? `${m(award(q, b))}${b}` : '', run: () => this.play1(q) }; }), ...COURSES.slice().sort((a, b) => +!!b.ball - +!!a.ball).map((c) => { const b = this.cfg.best[c.id]; return { label: c.name, note: c.blurb, right: b ? `<span class="medal ${medal(c, b) ?? ''}"></span>${fmt(b)}` : '', run: () => this.begin(c) }; })] });
  }
  private clubs(): void {
    const icon = (c: Club): HTMLCanvasElement => { const k = document.createElement('canvas'); k.width = k.height = 96; drawCrest(k.getContext('2d')!, c, 48, 48, 38); return k; }, was = this.cfg.club;
    this.ui.show({ title: 'Club and kit', sub: 'Invented clubs, familiar colours.', start: CLUBS.indexOf(this.club), back: () => { this.cfg.club = was; this.applyClub(); this.mainMenu(5); }, onSelect: (i) => { if (CLUBS[i]!.id !== this.cfg.club) { this.cfg.club = CLUBS[i]!.id; this.applyClub(); } }, items: CLUBS.map((c) => ({ label: c.name, note: c.city, icon: icon(c), run: () => { save(this.cfg); this.mainMenu(5); } })) });
  }
  private controls(back: () => void, style: 'menu' | 'pause' = 'menu'): void {
    const g = GLYPH[this.input.device], r = (a: string, ...k: string[]): string => `<tr><td>${a}</td><td>${k.map((q) => `<kbd>${q}</kbd>`).join('+ ')}</td></tr>`, h = (t: string): string => `<tr class="h"><td colspan="2">${t}</td></tr>`;
    this.ui.show({ title: 'Controls', sub: 'Hold a kick button to fill the bar, let go to strike.', style, back, body: `<div class="ctls"><table class="ctl">${h('With the ball')}${r('Ground pass', g.pass!)}${r('Driven pass', g.finesse!, g.pass!)}${r('Through ball', g.through!)}${r('Lobbed through ball', g.mod!, g.through!)}${r('Lob, or cross from wide', g.lob!)}${r('Shot, volley or header', g.shoot!)}${r('Low shot', g.shoot!, `${g.shoot} again`)}${r('Finesse', g.finesse!, g.shoot!)}${r('Chip', g.mod!, g.shoot!)}${r('Power shot', g.mod!, g.finesse!, g.shoot!)}${r('Skill moves', g.skill!)}${r('Knock the ball on', g.knock!)}</table><table class="ctl">${h('Without the ball')}${r('Standing tackle', g.shoot!)}${r('Slide tackle', g.lob!)}${r('Contain', `hold ${g.pass}`)}${r('Second man press', `hold ${g.finesse}`)}${r('Switch player', g.mod!)}${r('Switch towards', g.skill!)}${r('Mentality in a match', g.prev!, g.next!)}${h('Always')}${r('Move', g.move!)}${r('Sprint', g.sprint!)}${r('Shield or jockey', g.jockey!)}${r('Camera', g.camera!)}${r('Restart', g.restart!)}</table></div>`, items: [{ label: 'All skill moves', run: () => this.skillList(() => this.controls(back, style), style) }, { label: 'Back', run: back }] });
  }
  private settings(back: () => void, style: 'menu' | 'pause' = 'menu', start = 0): void {
    const c = this.cfg, Q: Quality[] = ['low', 'medium', 'high', 'ultra'], K = Object.keys(CAMERAS) as CamId[], cyc = <T>(l: T[], v: T, d: number): T => l[(l.indexOf(v) + d + l.length) % l.length]!, ch = (f: (d: number) => void) => (d: number): void => { f(d); this.applySettings(); }, num = (k: 'camHeight' | 'camZoom' | 'volume' | 'deadzone', lo: number, hi: number, st = 1) => ch((d) => { c[k] = Math.max(lo, Math.min(hi, c[k] + d * st)); }), yn = (b: boolean): string => (b ? 'On' : 'Off');
    const items: Item[] = [
      { label: 'Pass assist', value: () => ALN[c.passAssist], change: ch((d) => { c.passAssist = cyc(AL, c.passAssist, d); }) }, { label: 'Player switching', value: () => SW[c.switching], change: ch((d) => { c.switching = cyc(['auto', 'air', 'manual'] as const as unknown as Array<typeof c.switching>, c.switching, d); }) }, { label: 'Shot assist', value: () => ALN[c.shotAssist], change: ch((d) => { c.shotAssist = cyc(AL, c.shotAssist, d); }) },
      { label: 'Graphics quality', value: () => c.quality[0]!.toUpperCase() + c.quality.slice(1), change: ch((d) => { c.quality = cyc(Q, c.quality, d); }) }, { label: 'Camera', value: () => CAMERAS[c.cam as 'tele'], change: ch((d) => { c.cam = cyc(K, c.cam, d); }) },
      { label: 'Camera height', value: () => String(c.camHeight), change: num('camHeight', 0, 20) }, { label: 'Camera zoom', value: () => String(c.camZoom), change: num('camZoom', 0, 20) }, { label: 'Stick deadzone', value: () => `${c.deadzone}%`, change: num('deadzone', 4, 40, 2) },
      { label: 'Vibration', value: () => yn(c.vibration), change: ch(() => { c.vibration = !c.vibration; }) }, { label: 'Volume', value: () => String(c.volume), change: num('volume', 0, 10) }, { label: 'Goal replays', value: () => yn(c.replays), change: ch(() => { c.replays = !c.replays; }) }, { label: 'Cut-scenes', value: () => yn(c.scenes), change: ch(() => { c.scenes = !c.scenes; }) }, { label: 'Button hints', value: () => yn(c.hints), change: ch(() => { c.hints = !c.hints; }) }, { label: 'Frame rate counter', value: () => yn(c.fps), change: ch(() => { c.fps = !c.fps; }) }, { label: 'Back', run: back } ];
    this.ui.show({ title: 'Settings', style, back, items, start });
  }
  private free(): void { this.open(new FreePlay()); }
  private attack(): void { const c = this.cfg; this.open(new Attack({ mates: c.mates, defenders: c.defenders, keeper: c.keeper })); }
  private play1(q: Skillgame): void { this.open(q.make(), q); }
  private open(s: Session, q: Skillgame | null = null): void { this.course = null; this.gates.set(null); this.session = s; this.game = q; s.start(this.world); this.ground(); this.rig.wide = s instanceof Match ? 1.42 : 1; if (s instanceof Match) this.resync(s); else { this.foeKit = null; this.resquad(); } this.dead = null; this.rig.behind = null; this.play('session'); this.rig.cut(); if (s instanceof Match && this.cfg.scenes && !this.auto) { const go = (): void => { if (this.session === s) this.intro(s); }; void this.dress().then(go); } else this.sound.whistle(); }
  private again(): void { if (this.session instanceof Match) this.match(); else if (this.game) this.play1(this.game); else if (this.session instanceof SmallSided) this.sided(this.session.n); else if (this.session instanceof School) this.school(this.session.lesson.i); else if (this.session?.id === 'attack') this.attack(); else if (this.session) this.free(); }
  private begin(c: Course): void { this.course = c; this.session = null; this.ground(); this.game = null; this.next = 0; this.time = 0; this.running = false; this.done = 0; this.gates.set(c, 0); const w = this.world; w.clear(); const a = hero(w, c.start.x, c.start.z, c.start.face); w.hasBall = !!c.ball; if (c.ball) w.give(a); this.foeKit = null; this.resquad(); this.play('course'); this.rig.cut(); }
  private play(m: Mode): void { this.cutOut(); this.tape.clear(); this.fullIn = -1; this.mode = m; this.paused = false; this.ui.hide(); this.input.menu = false; this.ui.setClock(false); this.ui.setBoard(false); this.ui.setScore(false); this.ui.setCard(null); this.flick.reset(); this.hold = null; this.bo.set(0, 0, 0); this.ui.ballKeys = this.world.hasBall; this.ui.showHud(true); this.rig.set(this.cfg.cam); this.acc = 0; }
  private pause(start = 0): void {
    this.paused = true; this.input.menu = true; const resume = (): void => { if (this.changed) { this.changed = false; this.attack(); return; } this.paused = false; this.ui.hide(); this.input.menu = false; this.last = performance.now(); }, again = (): void => this.pause();
    this.ui.show({ title: 'Paused', style: 'pause', back: resume, start, items: [{ label: 'Resume', run: resume }, ...(this.world.hasBall ? [{ label: 'Instant replay', run: () => this.again2(() => this.pause(1)) }] : []), { label: 'Photo mode', run: () => this.photo(() => { this.input.menu = true; this.pause(this.world.hasBall ? 2 : 1); }) }, ...(this.mt ? [{ label: 'Team management', run: () => this.team(this.mt!, () => this.pause(3)) }, { label: 'Match facts', run: () => this.ui.show({ title: 'Match facts', style: 'pause', body: scoreline(this.mt!) + table(this.mt!), back: () => this.pause(4), items: [{ label: 'Back', run: () => this.pause(4) }] }) }] : []), ...(this.course ? [{ label: 'Restart', run: () => this.begin(this.course!) }] : [{ label: 'Restart', run: () => this.again() }]), ...(this.session?.id === 'attack' ? this.sides() : []), { label: 'Controls', run: () => this.controls(again, 'pause') }, { label: 'Skill moves', run: () => this.skillList(again, 'pause') }, { label: 'Settings', run: () => this.settings(again, 'pause') }, { label: 'Quit to menu', run: () => this.mainMenu() }] });
  }
  /** squad sizes; a change restarts the session */
  private sides(): Item[] {
    const c = this.cfg, ch = (f: (d: number) => void) => (d: number): void => { f(d); save(c); this.changed = true; }, cl = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v)); return [
      { label: 'Team-mates', value: () => String(c.mates), change: ch((d) => { c.mates = cl(c.mates + d, 0, 5); }) }, { label: 'Defenders', value: () => String(c.defenders), change: ch((d) => { c.defenders = cl(c.defenders + d, 0, 4); }) }, { label: 'Goalkeeper', value: () => (c.keeper ? 'On' : 'Off'), change: ch(() => { c.keeper = !c.keeper; }) } ];
  }
  private changed = false;
  private fullTime(m: SmallSided): void {
    const [a, b] = m.score2, l = m.result!.lines; this.paused = true; this.input.menu = true; this.sound.whistle(true); const c = this.club, k = this.rival, key = m.id + 'w'; if (a > b) { this.cfg.best[key] = (this.cfg.best[key] ?? 0) + 1; save(this.cfg); } const won = this.cfg.best[key] ?? 0;
    this.ui.show({ title: l[0]!, sub: `Full time · ${m.name} · ${won} won so far`, style: 'pause', body: `<div class="res">${a} – ${b}</div><p class="sub">${c.name} v ${k.name}</p><div class="ln">${[['Shots', `${m.shots[0]} – ${m.shots[1]}`], ['Tackles won', m.tackles], ['Skill moves', m.skills], ['Fouls', m.fouls]].map(([q, v]) => `<span>${q}</span><b>${v}</b>`).join('')}</div>`, back: () => { this.mainMenu(0); this.sidedMenu(m.n === 1 ? 0 : 1); }, items: [{ label: 'Play again', run: () => this.sided(m.n) }, { label: m.n === 1 ? 'Try 3 v 3' : 'Try 1 v 1', run: () => this.sided(m.n === 1 ? 3 : 1) }, { label: 'Quit to menu', run: () => this.mainMenu() }] });
  }
  private scored(): void {
    const q = this.game!, s = this.session!.result!.score, old = this.cfg.best[q.id], best = !old || s > old, m = award(q, s); if (best && s > 0) { this.cfg.best[q.id] = s; save(this.cfg); } this.paused = true; this.input.menu = true; this.sound.whistle(true);
    const nextUp = m === 'gold' ? 'Gold. Top of the class.' : `${(m === 'silver' ? q.gold : m === 'bronze' ? q.silver : q.bronze) - s} points off ${m === 'silver' ? 'gold' : m === 'bronze' ? 'silver' : 'bronze'}.`;
    this.ui.show({ title: q.name, style: 'pause', body: `<div class="res"><span class="medal ${m ?? ''}" style="width:3rem;height:3rem;margin-right:1.1rem"></span>${s}</div><p class="sub">${best && old ? `New best, up ${s - old}. ` : best ? '' : `Your best is ${old}. `}${nextUp}</p><p class="goals"><span><span class="medal gold"></span>${q.gold}</span><span><span class="medal silver"></span>${q.silver}</span><span><span class="medal bronze"></span>${q.bronze}</span></p>`, back: () => { this.mainMenu(4); this.drills(); }, items: [{ label: 'Try again', run: () => this.play1(q) }, { label: 'All skill games', run: () => { this.mainMenu(4); this.drills(); } }] });
  }
  private result(): void {
    const c = this.course!, t = this.time, old = this.cfg.best[c.id], best = !old || t < old, m = medal(c, t); if (best) { this.cfg.best[c.id] = t; save(this.cfg); } this.paused = true; this.input.menu = true;
    const nextUp = m === 'gold' ? 'Gold time. Nothing left to prove here.' : `${fmt(t - (m === 'silver' ? c.gold : m === 'bronze' ? c.silver : c.bronze))} s off ${m === 'silver' ? 'gold' : m === 'bronze' ? 'silver' : 'bronze'}.`;
    this.ui.show({ title: c.name, style: 'pause', body: `<div class="res"><span class="medal ${m ?? ''}" style="width:3rem;height:3rem;margin-right:1.1rem"></span>${fmt(t)}</div><p class="sub">${best && old ? `New best, ${fmt(old - t)} s faster. ` : best ? '' : `Your best is ${fmt(old!)}. `}${nextUp}</p><p class="goals"><span><span class="medal gold"></span>${fmt(c.gold)}</span><span><span class="medal silver"></span>${fmt(c.silver)}</span><span><span class="medal bronze"></span>${fmt(c.bronze)}</span></p>`, back: () => { this.mainMenu(4); this.drills(); }, items: [{ label: 'Try again', run: () => this.begin(c) }, { label: 'All skill games', run: () => { this.mainMenu(4); this.drills(); } }] });
  }

  // ---------- loop ----------
  private loop = (now: number): void => { this.frame(now); requestAnimationFrame(this.loop); };
  private frame(now: number): void { const raw = (now - this.last) / 1000; this.last = now; this.tick(Math.min(Math.max(raw, 0), 0.1), raw); }
  private readInput(dt: number): void {
    const i = this.input, u = this.rig.stickYaw, w = (x: number, y: number): [number, number] => [y * Math.sin(u) + x * Math.sin(u - Math.PI / 2), y * Math.cos(u) + x * Math.cos(u - Math.PI / 2)], [mx, mz] = w(i.move.x, i.move.y), [lx, lz] = w(i.look.x, i.look.y), p = this.world.user, look = Math.hypot(lx, lz) > 0.6 ? Math.atan2(lx, lz) : null, a = this.world.me;
    const on = this.world.owner === a.id, foe = this.world.owner !== null && this.world.actors[this.world.owner]!.team === 1, knock = i.finesse && look !== null, m = Math.hypot(lx, lz); let trick: Pad['trick'] = null;
    if (on && !knock) trick = this.flick.feed(m > 0.05 ? Math.atan2(lx, lz) : null, m, a.face, i.mod, dt); else this.flick.reset();
    // without the ball a flick changes to the player on that side
    if (foe && look !== null && !this.flicked && this.mode === 'session') this.world.switchTo(look); this.flicked = m > 0.35;
    if (this.dead && this.world.set && (i.shoot || a.charge?.b === 'shoot' || a.kick) && this.rig.behind) { const g = Math.atan2(this.world.attack(this.world.set.team) * GOAL.X - this.world.set.x, -this.world.set.z), an = g - i.move.x * 0.74; Object.assign(p, { mx: Math.sin(an), mz: Math.cos(an) }); } else Object.assign(p, { mx, mz });
    Object.assign(p, { sprint: i.sprint, jockey: i.jockey, face: on || foe ? null : look, pass: i.pass, through: i.through, lob: i.lob, shoot: i.shoot, finesse: i.finesse, mod: i.mod, flick: knock ? look : i.knock ? (Math.hypot(mx, mz) > 0.2 ? Math.atan2(mx, mz) : a.face) : null }); if (trick) p.trick = trick;
  }
  tick(dt: number, raw = dt): void {
    this.input.poll(dt); this.dir.tick(dt); const w = this.world, froze = this.dir.frozen, live = this.mode !== 'menu' && !this.paused && !froze; if (live) this.readInput(dt); else Object.assign(w.user, newPad()); if (this.auto && live) { this.autoT += dt; Object.assign(w.user, newPad(), this.auto(this.autoT)); }
    if (this.done > 0 && this.course) Object.assign(w.user, newPad());
    if (!this.paused && !froze) {
      this.acc += dt; while (this.acc >= STEP && !this.paused && !this.dir.frozen) {
        this.acc -= STEP; this.squad.before(w); Object.assign(this.pb, { x: w.ball.x, y: w.ball.y, z: w.ball.z }); w.step(STEP); const ev = w.events.splice(0); this.hear(ev); if (this.session && live) { this.session.step(w, STEP, ev); if (this.session.result) { if (this.session instanceof SmallSided) this.fullTime(this.session); else if (this.session instanceof Match) { this.sound.whistle(true); this.fullIn = 2.4; this.session.result = null; if (this.cfg.scenes && !this.auto) { const [p, q] = this.session.score2, k = w.actors.find((a) => a.active && !a.keeper && a.team === (q > p ? 1 : 0))!; this.roll(scenes.whistle(this.film, k.id)); } } else this.scored(); if (this.paused) break; } if (this.session instanceof Match) this.follow(this.session); } this.squad.after(w);
        if (Math.hypot(w.ball.x - this.pb.x, w.ball.z - this.pb.z) > 1) Object.assign(this.pb, { x: w.ball.x, y: w.ball.y, z: w.ball.z }); if (live && this.course) this.courseStep();
      }
      this.squad.update(w, this.acc / STEP, dt, (s, me) => { if (live) this.sound.step(me ? s : s * 0.45); }); if (this.squad.jumped) { this.squad.jumped = false; this.rig.cut(); this.squad.refs.jump(w); }
      if (this.done > 0 && (this.done -= dt) <= 0) this.result();
    }
    if (this.lens) { this.lensStep(raw); if (this.lens?.pic) return; } this.draw(dt, live, froze); if (live && w.hasBall) this.tape.write(dt, this.squad.poses, this.ball.mesh); this.squad.cull(this.stage.camera); this.stage.render(dt);
    if (this.cfg.fps) { this.frames++; this.fpsT += raw; if (this.fpsT > 0.5) { this.ui.fps(`${Math.round(this.frames / this.fpsT)} fps`); this.frames = 0; this.fpsT = 0; } }
  }
  private fullIn = -1;
  /** what the match wants shown */
  private follow(m: Match): void {
    const w = this.world; if (m.blow) { this.sound.whistle(m.blow === 2); m.blow = 0; } if (m.banner) { if (m.banner.tone === 'yellow' || m.banner.tone === 'red') { this.squad.refs.signal(m.banner.tone); if (this.cfg.scenes && !this.auto && !this.dir.busy) this.roll(scenes.booking(this.film)); } this.ui.lower(m.banner.text, m.banner.sub, m.banner.tone); this.input.rumble(0.3, 0.3, 90); m.banner = null; } if (m.kits !== this.kits) this.resync(m); else if (m.cuts !== this.cuts) { this.cuts = m.cuts; this.rig.cut(); this.squad.refs.jump(w); }
    if (m.phase === 'half' && !this.ui.open && this.fullIn < 0) { this.fullIn = 2; if (this.cfg.scenes && !this.auto) this.roll(scenes.whistle(this.film, w.controlled)); } if (this.fullIn >= 0 && (this.fullIn -= STEP) < 0) { this.fullIn = -1; this.cutOut(); this.breakTime(m); return; }
    // dead balls near goal are seen from behind the taker
    const s = w.set; if (s && this.dead && this.dead.set !== s) { this.dead = null; this.rig.behind = null; } if (s && !this.dead && (s.kind === 'penalty' || (s.kind === 'free' && s.team === 0 && Math.hypot(w.attack(0) * GOAL.X - s.x, s.z) < 31))) { this.dead = { t: 1.5, set: s }; this.rig.behind = { x: s.x, z: s.z, yaw: Math.atan2(w.attack(s.team) * GOAL.X - s.x, -s.z) }; }
    if (this.dead && !s && ((this.dead.t -= STEP) <= 0 || w.holder !== null)) { this.dead = null; this.rig.behind = null; }
  }
  /** sounds, rumble and net movement */
  private hear(ev: World['events']): void {
    const w = this.world, s = this.sound, b = w.ball; for (const e of ev) switch (e.type) {
      case 'kick': { const sh = ['shot', 'finesse', 'chip', 'low', 'power', 'header', 'volley'].includes(e.kick.kind), a = w.actors[e.by]; this.tape.mark({ kind: sh ? 'shot' : 'kick', x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, by: e.by }); if (sh && a) this.stadium.crowd?.cheer(a.team, 0.5); s.kick(e.speed); if (w.actors[e.by]?.team === 0) this.input.rumble(Math.min(1, e.speed / 32), 0.3, 70); break; }
      case 'touch': s.tap(e.speed); if (e.kind === 'first' && e.speed > 9) this.input.rumble(0, 0.35, 45); break;
      case 'save': s.gloves(); break; case 'tackle': s.tap(9); s.thump(0.6); this.input.rumble(0.5, 0.2, 90); break;
      case 'lunge': if (e.slide) s.slide(); else s.swish(); break; case 'barge': s.thump(0.5); if (e.by === w.controlled || e.on === w.controlled) this.input.rumble(0.35, 0.2, 80); break; case 'fall': s.thump(1); if (e.id === w.controlled) this.input.rumble(0.8, 0.4, 160); break;
      case 'foul': if (!this.mt) s.whistle(); break; case 'toss': s.swish(); if (e.kind === 'punt') s.kick(24); break; case 'trick': if (e.done && e.by === w.controlled) { this.input.rumble(0.15, 0.4, 60); if (this.session?.id !== 'school' && w.actors[e.by]!.team === 0) this.ui.trick(TRICKS.find((t) => t.id === e.id)!.name); if (this.session?.id === 'school') save(this.cfg); } break;
      case 'cant': { const t = TRICKS.find((q) => q.id === e.id)!; if (w.actors[e.by]!.team === 0) this.ui.toast(`${t.name} needs a ${t.stars}-star player`); break; } case 'goal': { s.whistle(true); this.input.rumble(0.9, 0.9, 380); this.tape.mark({ kind: 'goal', x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, by: e.by }); const t: 0 | 1 = w.attack(0) === e.side ? 0 : 1; this.stadium.crowd?.cheer(t, 1.15); if (this.mt && !this.auto && (this.cfg.scenes || this.cfg.replays)) this.celebrate(t, e.by); break; }
      case 'hit': if (e.hit === 'bounce') s.bounce(e.speed); else if (e.hit === 'post') { s.post(e.speed); this.input.rumble(0.8, 0.2, 90); } else if (e.hit === 'board') s.board(e.speed); else if (e.speed > 3 && performance.now() - this.netAt > 250) { this.netAt = performance.now(); s.net(e.speed); this.pitch.netHit(b.x, b.y, b.z, b.vx, b.vy, b.vz); this.tape.mark({ kind: 'net', x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, by: -1 }); } break;
    }
  }
  /** close-ups while they celebrate, then the goal again, then back for the kick-off */
  private celebrate(team: 0 | 1, by: number): void {
    const n = this.shots++, w = this.world, near = (): number => { const s = w.actors[by]; return s && s.team === team ? by : w.actors.filter((a) => a.active && a.team === team).sort((p, q) => w.dist(p, w.ball) - w.dist(q, w.ball))[0]!.id; }, l = this.cfg.scenes ? scenes.goal(this.film, near(), team, n, false) : [{ dur: 4.6 }]; this.ui.cinema(true); const end = (): void => { this.ui.cinema(false); this.ui.replayTag(false); if (!this.ui.open && !this.paused) this.input.menu = false; this.rig.cut(); };
    this.dir.run(l, () => { const r = this.cfg.replays ? scenes.goalReplay(this.film, by, n) : []; if (!r.length) { end(); return; } this.input.menu = true; this.ui.wipe(this.us); this.dir.run([{ dur: 0.3, cam: l[1]?.cam }, ...r], end); });
  }
  private netAt = 0; private cardUp = 0; private lead = 0;
  private draw(dt: number, live: boolean, froze = false): void {
    const w = this.world, me = w.controlled, v: MoveState = this.squad.list[me]!.view, k = this.acc / STEP, id = this.rig.id, close = id === 'hero' || id === 'pro', b = w.ball;
    if (froze) { this.film0(dt); return; } this.ball.mesh.visible = w.hasBall; const bx = lerp(this.pb.x, b.x, k), by = lerp(this.pb.y, b.y, k), bz = lerp(this.pb.z, b.z, k); if (w.holder !== null) this.squad.hands(w.holder, w.actors[w.holder]!, V); else V.set(bx, by, bz);
    // hand to air and back without a jump
    if (this.hold !== w.holder) { this.hold = w.holder; this.bo.copy(this.bs).sub(V); if (this.bo.length() > 1.1) this.bo.set(0, 0, 0); } this.bo.multiplyScalar(Math.pow(0.5, dt / 0.05)); V.add(this.bo); this.bs.copy(V); this.ball.update(b, V.x, V.y, V.z, this.paused || w.holder !== null ? 0 : dt);
    // the camera follows the ball, with the player pulling it a little
    const f = this.spot, q = w.hasBall && !close ? (this.mt ? (w.set ? 1 : 0.86) : 0.68) : 0; this.lead += ((q && this.session?.id !== 'passing' ? (this.mt ? 3.5 * (w.owner !== null ? w.attack(w.actors[w.owner]!.team) : 0) : w.owner !== null && w.actors[w.owner]!.team === 1 ? 1.5 : 5.5) * (this.mt ? 1 : this.session instanceof SmallSided ? 0.12 : Math.max(0, Math.min(1, (46 - bx) / 14))) : 0) - this.lead) * Math.min(1, dt * 1.6); f.x = lerp(v.x, bx, q) + this.lead; f.z = lerp(v.z, bz, q); if (w.set?.kind === 'corner') { f.x -= Math.sign(f.x) * 9; f.z *= f.z > 0 ? 0.42 : 0.3; } f.vx = lerp(v.vx, Math.max(-9, Math.min(9, b.vx)), q); f.vz = lerp(v.vz, Math.max(-9, Math.min(9, b.vz)), q); f.face = v.face; this.rig.update(f, dt);
    this.stage.focus(close ? v.x : f.x, close ? v.z : f.z, close ? 7 : 27); this.squad.feet(me, this.feet); this.pitch.update(dt, v.x, v.z, this.feet, close); this.rain.update(this.stage.camera, f.x, f.z); this.stadium.update(dt, this.stage.camera.position); this.gates.update(dt);
    const cine = this.dir.busy; const cam = this.stage.camera, tag = (m: THREE.Mesh, i: number, h: number): void => { this.squad.head(i, m.position); m.position.y += h; m.quaternion.copy(cam.quaternion); }, a = w.actors[me]!;
    this.marker.visible = live && !cine && id !== 'pro' && !this.rig.behind; this.ui.radarOn(!this.rig.behind); if (this.marker.visible) tag(this.marker, me, 0.52);
    // who the pass is meant for, while the bar fills
    let to = -1; const ch = a.charge; if (live && ch && ch.b !== 'shoot' && w.passAssist !== 'manual') { const m = pickMate(b, Math.hypot(w.user.mx, w.user.mz) > 0.25 ? Math.atan2(w.user.mx, w.user.mz) : a.face, askedDistance(ch.b === 'lob' ? 'lob' : 'ground', ch.t), w.actors.filter((o) => o.active && o.team === 0 && !o.keeper && o.id !== me), PASS_ASSIST[w.passAssist].cone); if (m) to = m.id; }
    // or who the switch button would give you
    let ghost = false; if (to < 0 && live && this.mt && !w.set && !w.dead && w.owner !== null && w.actors[w.owner]!.team === 1) { const n = w.nextUp(); if (n) { to = n.id; ghost = true; } } (this.aimMark.material as THREE.MeshBasicMaterial).opacity = ghost ? 0.45 : 0.85;
    this.aimMark.visible = to >= 0; if (to >= 0) tag(this.aimMark, to, 0.5);
    const st = w.set, aim = live && st && st.team === 0 && st.taker === me && w.holder === null; this.arrow.visible = !!aim; if (aim) { const L = 3.2 + (a.charge ? 3.4 * Math.min(1, a.charge.t) : 0), hd = this.dead && this.rig.behind && w.user.shoot ? this.rig.behind.yaw + Math.max(-0.3, Math.min(0.3, angDiff(Math.atan2(w.user.mx, w.user.mz), this.rig.behind.yaw) * 0.3)) : a.face; this.arrow.position.set(st.x + Math.sin(hd) * 0.4, 0.016, st.z + Math.cos(hd) * 0.4); this.arrow.rotation.y = hd; this.arrow.scale.set(1.5, 1, L); }
    const s = live || this.paused ? this.session : null, lit = s?.lit ?? null; this.litMark.visible = lit !== null; if (lit !== null) { const l = this.squad.list[lit]!.view, p = 1 + 0.1 * Math.sin(performance.now() / 130); this.litMark.position.set(l.x, 0.014, l.z); this.litMark.scale.set(p, 1, p); }
    this.rings.forEach((r, i) => { const t = s?.rings[i]; r.visible = !!t; if (t) { r.position.set(52.52, t.y, t.z); r.scale.setScalar((t.r / 0.62) * (1 + 0.25 * t.hit)); (r.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.45 + t.hit * 2; } });
    if (this.mode === 'menu') return; const pw = live ? w.power(a) : null; if (pw !== null) { V2.set(v.x, 0, v.z).project(cam); this.ui.power(pw, V2.x / 2 + 0.5, 0.5 - V2.y / 2); } else this.ui.power(null);
    if (this.lastMe !== a.id || this.kitKey !== a.name) { this.lastMe = a.id; this.kitKey = a.name; this.ui.setPlayer(a.name, a.number, this.club, w.hasBall ? a.stars : 0); } this.ui.situation(!this.mt ? '' : w.set ? (w.set.team === 0 ? w.set.kind : w.set.kind === 'penalty' ? 'dive' : '') : w.holder === me && a.keeper ? 'keeper' : ''); this.ui.defending(w.owner !== null && w.actors[w.owner]!.team === 1 && this.session?.id !== 'school'); this.ui.update(Math.hypot(v.vx, v.vz) * 3.6, v.energy);
    this.ui.drawRadar(w.actors.map((o, i) => ({ on: o.active, x: this.squad.list[i]!.view.x, z: this.squad.list[i]!.view.z, face: o.face, me: i === me, colour: this.squad.list[i]!.colour })).filter((o) => o.on), w.hasBall ? { x: bx, z: bz } : null, this.course?.gates ?? [], this.next);
    if (s) { for (const n of s.notes.splice(0)) { this.ui.call(n.text, n.sub, n.tone); if (n.text === 'Offside') this.squad.refs.signal('flag', b.x); else if (n.text === 'Free kick' || n.text === 'Penalty') this.squad.refs.signal('point', w.attack(this.mt?.nextTeam ?? 0)); } if (s instanceof SmallSided) this.ui.setScore(true, s.clock!, this.us, this.them, s.score2); else if (s instanceof Match) this.ui.setScore(true, s.clockText, this.us, this.them, s.score2, s.extra, [s.stats[0].red, s.stats[1].red]); else if (s instanceof School) { const l = s.lesson, up = ((this.rig.stickYaw - a.face) * 180) / Math.PI; this.ui.setCard(TRICKS[l.i]!, l.i, TRICKS.length, l.right, l.left, a.trick ? this.cardUp : (this.cardUp = Math.round(up / 90) * 90)); } else if (s.id !== 'free') this.ui.setBoard(true, s.name, s.big, s.small); }
    const c = this.course; if (c) { const t = this.cfg.best[c.id]; this.ui.setClock(true, this.time, `Gate <b>${Math.min(this.next, c.gates.length)}/${c.gates.length}</b><br>${t ? `Best <b>${fmt(t)}</b>` : `Gold <b>${fmt(c.gold)}</b>`}`); }
  }
  /** a picture that does not come from the running match */
  private film0(dt: number): void { const c = this.stage.camera, b = this.ball.mesh.position; this.rig.update(this.spot, dt); c.getWorldDirection(V); const d = V.y < -0.02 ? Math.min(60, c.position.y / -V.y) : 14, x = this.viewer || this.tape.n && this.ball.mesh.visible ? b.x : c.position.x + V.x * d, z = this.ball.mesh.visible ? b.z : c.position.z + V.z * d; this.stage.focus(x, z, 22); const D = 5 / (Math.hypot(V.x, V.z) || 1); this.pitch.update(dt, c.position.x + V.x * D, c.position.z + V.z * D, this.feet, c.position.y < 2.6); this.rain.update(c, x, z); this.stadium.update(dt, c.position); for (const m of [this.marker, this.aimMark, this.litMark, this.arrow]) m.visible = false; }
  private courseStep(): void {
    const c = this.course!, w = this.world, a = w.actors[0]!, p = this.squad.list[0]!.prev; if (this.done > 0) return; if (this.running) this.time += STEP; const g = c.gates[this.next];
    if (c.ball && (w.dead || (w.owner === null && Math.hypot(w.ball.vx, w.ball.vz) < 0.2 && w.dist(a, w.ball) > 6))) w.give(a);
    if (g && crossed(g, p.x, p.z, a.x, a.z) && (!c.ball || w.dist(a, w.ball) < 2.4)) { this.next++; this.running = true; this.gates.set(c, this.next); this.sound.gate(this.next); this.input.rumble(0.25, 0.5, 90); if (this.next === c.gates.length) { this.done = 1.4; this.sound.finish(); this.input.rumble(0.7, 0.7, 260); this.ui.flash(fmt(this.time)); } else if (this.next > 1) this.ui.flash(fmt(this.time)); }
  }
}
