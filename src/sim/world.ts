import { angDiff, clamp, clamp01, lerp, mulberry, smooth } from '../core/math';
import { GOAL, kickBall, newBall, R, rollBall, setField, stepBall, type Ball, type Hit } from './ball';
import { downStep, duelStep, shoulders, showStep, startDuel, startToss, tossStep, type Down, type Duel, type Toss } from './duels';
import { isThrough, ruleFor, SHOT_ASSIST, shotRisk, SHOT_SPREAD, solvePass, solveShot, spread, strainOf, type AssistLevel, type Kick, type KickKind, type Mate, type PassKind, type ShotKind } from './kick';
import { confine, FIELD, JOG, noInput, stepPlayer, topSpeed, type Attributes, type MoveInput, type MoveState } from './player';
import { findSpace, runTime, type Foe, type Space } from './space';
import { askTrick, endTrick, sideFor, trickBall, trickBy, trickMove, trickWait, type Trick } from './tricks';

export interface Skill extends Attributes { passing: number; shooting: number; control: number; strength: number; weakFoot: number; keeping: number }
/** One virtual controller. The person on the sofa and the AI both fill in the same thing. */
export interface Pad { mx: number; mz: number; sprint: boolean; jockey: boolean; face: number | null; pass: boolean; through: boolean; lob: boolean; shoot: boolean; /** R1 / RB */ finesse: boolean; /** L1 / LB */ mod: boolean; /** right-stick push */ flick: number | null; /** a skill move read from the right stick; side 0 lets the left stick choose */ trick: { id: string; side: -1 | 0 | 1 } | null }
export const newPad = (): Pad => ({ mx: 0, mz: 0, sprint: false, jockey: false, face: null, pass: false, through: false, lob: false, shoot: false, finesse: false, mod: false, flick: null, trick: null });
export type Button = 'pass' | 'through' | 'lob' | 'shoot';
export const BUTTONS: Button[] = ['pass', 'through', 'lob', 'shoot'];
/** seconds to fill the bar */
export const CHARGE: Record<Button, number> = { pass: 0.85, through: 0.85, lob: 0.95, shoot: 0.95 };

export type ActKind = 'trap' | `sk:${string}` | 'tackle' | 'slide' | 'fall' | 'fallback' | 'getupf' | 'stumble' | 'barge' | 'throw' | 'bowl' | 'punt' | 'throwin' | 'cele' | 'sad' | 'pass' | 'shot' | 'finesse' | 'chip' | 'lob' | 'volley' | 'backheel' | 'header' | 'chest' | 'thigh' | 'dive' | 'catch' | 'scoop' | 'getup';
/** A body action with a moment of contact. The animation is timed so the boot meets the ball at `t` = 0. */
export interface Act { id: number; kind: ActKind; /** 0 left, 1 right */ foot: 0 | 1; /** seconds until contact; negative afterwards */ t: number; /** direction the ball is struck */ dir: number; /** kicks: the way the body will face at contact, and how hard, 0 to 1 */ face?: number; p?: number; /** and where the body will be */ rx?: number; rz?: number; /** where ball and body meet */ x: number; y: number; z: number; /** use exactly this foot */ fix?: boolean; /** part of the boot: s sole, i inside, o outside, t toe, h heel */ su?: string; /** clip number, entry speed, touch number */ n?: number; v?: number; key?: number }
/** a restart that has to be taken before anybody else may play: the taker stands `back` metres behind a still ball */
export type SetKind = 'kickoff' | 'throw' | 'corner' | 'goalkick' | 'free' | 'penalty';
export interface SetPiece { kind: SetKind; team: 0 | 1; taker: number; x: number; z: number; back: number; /** seconds since it was ready */ t: number; /** opponents stay this far away */ room: number }
interface Order { kind: KickKind; power: number; aim: number | null; age: number; low: boolean }
interface KickPlan { order: Order; act: Act; face: number; ox: number; oz: number; strike: 'foot' | 'volley' | 'header' | 'backheel'; incoming: number; /** last look taken */ set?: boolean }
interface TouchPlan { act: Act; kind: 'dribble' | 'first' | 'knock' | 'tackle'; dir: number | null }
export interface Dive { side: number; t: number; T: number; reach: number; y: number; z0: number; dz: number; caught: boolean; done: boolean }

export interface Actor extends MoveState {
  id: number; team: 0 | 1; keeper: boolean; name: string; number: number; skill: Skill; strong: 0 | 1; pad: Pad; /** what the body is really doing this step, after dribbling and kicking take over */ move: MoveInput;
  charge: { b: Button; t: number } | null; order: Order | null; kick: KickPlan | null; plan: TouchPlan | null; /** current whole-body action and current dribble touch, for the animator */ act: Act | null; tap: Act | null;
  /** cannot play the ball until this runs out */ off: number; follow: number; stun: number; last: number; held: Record<Button, boolean>; /** where the boots are about to be, from the animator; null when nobody is animating */ steps: Float32Array | null;
  /** AI memory */ home: { x: number; z: number }; think: number; mood: { mx: number; mz: number; sprint: boolean; jockey: boolean; face: number | null }; run: number; dive: Dive | null; seen: number; /** how this shot is being read: reaction delay and share of misjudgement, drawn once per shot */ read: { delay: number; err: number; spring: number } | null; active: boolean; /** skill level, 1 to 5 */ stars: number;
  /** a practice opponent: in the way, but never plays the ball */ passive?: boolean; trick: Trick | null; duel: Duel | null; down: Down | null; toss: Toss | null; /** celebrating or sulking */ show: { n: number; t: number; v: number; len: number } | null; /** sold a dummy: which way they are going */ bait: { t: number; x: number; z: number } | null; /** how many feints they have just seen */ wise: number; clash: number; /** off balance, cannot run flat out */ slow: number; /** AI: a button being held, seconds left */ press: { b: Button; t: number; aim: number; /** moving target */ to?: number; lead?: number; finesse?: boolean; mod?: boolean } | null; /** AI: the team-mate this pass is meant for */ meant: number | null; /** sent into space by a team-mate: where, for how long, and whether the ball has gone */ dash: { x: number; z: number; t: number; gone: boolean } | null; /** match fitness, 1 at kick-off: the most energy they can get back */ fit: number; /** match position */ slot: number; role: string; /** where the team wants them, and what for */ duty: { x: number; z: number; job: string; urge: number }; /** keeper: how long the ball has been in the hands */ grip: number;
}
export type WorldEvent = { type: 'kick'; by: number; kick: Kick; speed: number; strike: string } | { type: 'touch'; by: number; kind: string; speed: number } | { type: 'save'; by: number; held: boolean } | { type: 'goal'; side: number; by: number; speed: number } | { type: 'out'; by: number } | { type: 'tackle'; by: number; from: number } | { type: 'hit'; hit: Hit; speed: number; side: number } | { type: 'control'; id: number } | { type: 'trick'; by: number; id: string; side: number; done: boolean } | { type: 'cant'; by: number; id: string } | { type: 'fooled'; by: number; who: number } | { type: 'lunge'; by: number; slide: boolean } | { type: 'foul'; by: number; on: number; x: number; z: number; slide: boolean; back: boolean } | { type: 'fall'; id: number } | { type: 'barge'; by: number; on: number } | { type: 'toss'; by: number; kind: string };
export const PRO: Skill = { pace: 84, acceleration: 84, agility: 82, stamina: 82, passing: 82, shooting: 80, control: 83, strength: 74, weakFoot: 0.6, keeping: 20 };

/** ball position relative to the body at the moment of contact: sideways towards the kicking foot, forwards */
export const SPOT: Record<string, [number, number]> = { foot: [0.22, 0.32], shot: [0.24, 0.34], volley: [0.3, 0.44], header: [0, 0.2], backheel: [0.13, -0.2] };
/** half a ball and half a boot: from the middle of the foot to the middle of the ball */ const BOOT = 0.15;
/** a boot forecast: this many looks, this far apart in seconds */ export const STEPS = 18, STEP = 0.02;
/** where the middle of a boot at px, pz should be to push a ball at x, z towards dir: anywhere round the back of the ball will do, whichever is nearest */
export function meet(x: number, z: number, dir: number, px: number, pz: number): [number, number] { const u = dir + clamp(angDiff(Math.atan2(x - px, z - pz), dir), -1.05, 1.05); return [x - Math.sin(u) * BOOT, z - Math.cos(u) * BOOT]; }
/** most the ball may leave to one side of the way the body faces */ const TWIST = 0.42;
const TMIN: Record<KickKind, number> = { ground: 0.15, driven: 0.17, through: 0.15, lob: 0.24, cross: 0.26, lobthrough: 0.24, shot: 0.26, finesse: 0.27, chip: 0.25, low: 0.26, power: 0.52, header: 0.2, volley: 0.26 };
const PATH = 1 / 60, PATHN = 210, isShot = (k: KickKind): k is ShotKind => k === 'shot' || k === 'finesse' || k === 'chip' || k === 'low' || k === 'power' || k === 'header' || k === 'volley';
let ids = 0;
export const nextId = (): number => ++ids;

/** a person at the controls: their team, the player they have now and their buttons */
export interface Seat { team: 0 | 1; id: number; pad: Pad; swAt: number; swList: number[]; /** stick direction when the pass left: still held means "run on", not "leave it" */ carry: number | null; /** seconds spent pulling away from a pass */ pull: number; /** when the pass has to be met at the latest, so running on never becomes running away */ by: number }
const seat = (team: 0 | 1): Seat => ({ team, id: 0, pad: newPad(), swAt: -9, swList: [], carry: null, pull: 0, by: 0 });
export class World {
  readonly seats: Seat[] = [seat(0)];
  ball: Ball = newBall(); actors: Actor[] = []; owner: number | null = null; holder: number | null = null; receiver: number | null = null; time = 0; lastKick: { by: number; shot: boolean; at: number; kick: Kick; from: SetKind | null } | null = null; set: SetPiece | null = null; /** 1, or -1 after the teams change ends */ ends: 1 | -1 = 1; /** eleven a side: penalty areas count */ big = false; /** runners mind the offside line */ laws = false; /** who a through ball would find, and where, while the button is held */ spot: { by: number; to: number; x: number; z: number } | null = null; /** computer plays both sides */ robots = false; /** flagged offside: must leave the ball alone */ flagged = new Set<number>(); lastTeam: 0 | 1 = 0;
  passAssist: AssistLevel = 'semi'; shotAssist: AssistLevel = 'semi'; events: WorldEvent[] = []; dead = false; /** a real game: keepers play the ball out, throw-ins are taken */ flow = false; /** who is celebrating */ party: number | null = null; /** false for pure movement drills */ hasBall = true; /** AI for everyone the user is not controlling */ ai: ((w: World, a: Actor, dt: number) => void) | null = null;
  readonly path = new Float32Array(PATHN * 3); private pathAge = 9; private rnd: () => number; private pb: Ball = newBall(); private ghost: MoveState = { x: 0, z: 0, vx: 0, vz: 0, face: 0, energy: 1 };
  constructor(seed = 1) { this.rnd = mulberry(seed); setField(false); }

  add(o: Partial<Actor> & { team: 0 | 1; x: number; z: number }): Actor {
    const a: Actor = { vx: 0, vz: 0, face: 0, energy: 1, keeper: false, name: '', number: 0, skill: PRO, strong: 1, pad: newPad(), move: noInput(), charge: null, order: null, kick: null, plan: null, act: null, tap: null, off: 0, follow: 0, stun: 0, last: -9, held: { pass: false, through: false, lob: false, shoot: false }, steps: null, home: { x: o.x, z: o.z }, think: 0, mood: noInput(), run: 0, dive: null, seen: 0, read: null, active: true, stars: 3, trick: null, duel: null, down: null, toss: null, show: null, bait: null, wise: 0, clash: 0, slow: 0, press: null, grip: 0, meant: null, dash: null, fit: 1, slot: 0, role: '', duty: { x: o.x, z: o.z, job: '', urge: 0 }, ...o, id: this.actors.length };
    this.actors.push(a); return a;
  }
  rand(): number { return this.rnd(); }
  gauss(): number { return this.rnd() + this.rnd() + this.rnd() - 1.5; }
  /** the first person's player and buttons */
  get controlled(): number { return this.seats[0]!.id; } set controlled(v: number) { this.seats[0]!.id = v; }
  get user(): Pad { return this.seats[0]!.pad; }
  get me(): Actor { return this.actors[this.controlled]!; }
  /** a second person joins, for the other side or for ours */
  join(duo: 'versus' | 'coop' | undefined, id = 0): void { this.seats.length = 1; if (duo) { const s = seat(duo === 'versus' ? 1 : 0); s.id = id; this.seats.push(s); } }
  /** who is moving this player, if anybody */ ctl(id: number): Seat | null { if (this.robots) return null; for (const s of this.seats) if (s.id === id) return s; return null; }
  private seatOf(id: number): Seat | null { for (const s of this.seats) if (s.id === id) return s; return null; }
  human(team: number): boolean { return !this.robots && this.seats.some((s) => s.team === team); }
  /** the person on this team closest to a spot; whoever is on the ball is left alone if there is a choice */
  lead(team: number, to: { x: number; z: number } = this.ball, any = false): Seat | null { if (this.robots && !any) return null; let b: Seat | null = null, c = 1e9; for (const s of this.seats) if (s.team === team) { const a = this.actors[s.id], d = (a ? this.dist(a, to) : 500) + (any && (this.owner === s.id || this.holder === s.id) ? 1000 : 0); if (d < c) { c = d; b = s; } } return b; }
  private seatAt(a: Actor): void { if (this.seatOf(a.id)) return; const s = this.lead(a.team, a, true); if (s) s.id = a.id; }
  /** direction a team attacks along x */ attack(team: number): 1 | -1 { return (team === 0 ? this.ends : -this.ends) as 1 | -1; }
  /** inside the penalty area this team defends */ inBox(team: number, x: number, z: number): boolean { return x * -this.attack(team) > GOAL.X - 16.5 && Math.abs(z) < 20.16 && Math.abs(x) <= GOAL.X; }
  dist(a: { x: number; z: number }, b: { x: number; z: number }): number { return Math.hypot(a.x - b.x, a.z - b.z); }
  put(a: Actor, x: number, z: number, face: number): void { Object.assign(a, { x, z, face, vx: 0, vz: 0, charge: null, order: null, kick: null, plan: null, act: null, tap: null, off: 0, follow: 0, stun: 0, dive: null, seen: 0, read: null, run: 0, think: 0, last: -9, trick: null, duel: null, down: null, toss: null, show: null, bait: null, clash: 0, slow: 0, press: null, grip: 0, dash: null }); }
  /** dead ball at this player's feet */
  give(a: Actor): void { Object.assign(this.ball, newBall(a.x + Math.sin(a.face) * 0.45, a.z + Math.cos(a.face) * 0.45)); this.owner = a.id; this.holder = null; this.receiver = null; this.lastTeam = a.team; this.dead = false; this.party = null; this.lastKick = null; this.set = null; this.flagged.clear(); this.pathAge = 9; if (!a.keeper) this.seatAt(a); }
  /** a restart from a still ball */
  place(kind: SetKind, a: Actor, x: number, z: number, face: number, back: number, room: number): void { this.put(a, x - Math.sin(face) * back, z - Math.cos(face) * back, face); this.give(a); Object.assign(this.ball, newBall(x, z)); this.seatAt(a); this.set = { kind, team: a.team, taker: a.id, x, z, back, t: 0, room }; if (kind === 'throw') { this.hand(a); this.set = { kind, team: a.team, taker: a.id, x, z, back: 0, t: 0, room }; } }
  drop(x: number, z: number, vx = 0, vz = 0): void { Object.assign(this.ball, newBall(x, z)); if (vx || vz) rollBall(this.ball, vx, vz); this.owner = this.holder = this.receiver = null; this.dead = false; this.party = null; this.lastKick = null; this.set = null; this.flagged.clear(); this.pathAge = 9; }
  /** ball in this player's hands: the keeper, or a throw-in */
  hand(a: Actor): void { this.give(a); this.owner = null; this.holder = a.id; a.grip = 0; }

  /** empty the pitch for a new session */ clear(small = false): void { setField(small); this.actors.length = 0; this.seats.length = 1; this.controlled = 0; this.owner = this.holder = this.receiver = null; this.events.length = 0; this.lastKick = null; this.dead = false; this.flow = false; this.big = this.laws = false; this.spot = null; this.robots = false; this.ends = 1; this.set = null; this.flagged.clear(); this.party = null; this.hasBall = true; this.ai = null; this.ball = newBall(); this.pathAge = 9; }

  // ---------- prediction ----------
  /** the ball has just been touched: look again at where it is going */ fresh(): void { this.pathAge = 9; this.predict(); }
  private predict(): void { const b = this.pb; Object.assign(b, this.ball); for (let i = 0; i < PATHN; i++) { this.path[i * 3] = b.x; this.path[i * 3 + 1] = b.y; this.path[i * 3 + 2] = b.z; stepBall(b, PATH / 2); stepBall(b, PATH / 2); } this.pathAge = 0; }
  at(t: number): [number, number, number] { const f = clamp((t + this.pathAge) / PATH, 0, PATHN - 1.001), i = f | 0, k = f - i, p = this.path, g = (c: number): number => p[i * 3 + c]! * (1 - k) + p[i * 3 + 3 + c]! * k; return [g(0), g(1), g(2)]; }
  /** earliest point on the ball's path this player can reach, with the ball low enough to play */
  intercept(a: Actor, maxY = 1.3): { x: number; z: number; t: number } {
    const v = topSpeed(a.skill) * 0.86; for (let t = 0; t < 3.4; t += 0.05) { const [x, y, z] = this.at(t); if (y > maxY) continue; const lead = 0.35, px = a.x + a.vx * Math.min(t, lead), pz = a.z + a.vz * Math.min(t, lead), d = Math.max(0, Math.hypot(x - px, z - pz) - 0.35); if (d / v + (d > 0.4 ? 0.22 : 0) <= t) return { x, z, t }; }
    const [x, , z] = this.at(3.4); return { x, z, t: 3.4 };
  }
  nearest(team: 0 | 1, to: { x: number; z: number }, skip = -1): Actor | null { let b: Actor | null = null, d = 1e9; for (const a of this.actors) if (a.active && a.team === team && !a.keeper && a.id !== skip) { const e = this.dist(a, to); if (e < d) { d = e; b = a; } } return b; }
  pressure(a: Actor): number { let d = 9; for (const o of this.actors) if (o.active && o.team !== a.team) d = Math.min(d, this.dist(a, o)); return 1 - smooth(0.8, 2.6, d); }

  // ---------- main step ----------
  step(dt: number): void {
    this.time += dt; this.pathAge += dt; if (this.hasBall && this.pathAge > 0.08) this.predict();
    for (const a of this.actors) if (a.active) {
      a.off -= dt; a.follow -= dt; a.stun -= dt; a.clash -= dt; a.slow -= dt; a.wise = Math.max(0, a.wise - dt * 0.12); if (a.bait && (a.bait.t -= dt) <= 0) a.bait = null; if (a.act) { a.act.t -= dt; if (a.act.t < -0.5 && !a.kick && !a.trick && !a.duel && !a.toss) a.act = null; } if (a.tap) { a.tap.t -= dt; if (a.tap.t < -0.3) a.tap = null; }
      const me = this.ctl(a.id); if (me) { Object.assign(a.pad, me.pad); me.pad.trick = null; a.dash = null; } else { this.ai?.(this, a, dt); if (a.dash) this.dash(a, dt); }
      if (this.hasBall) { this.buttons(a, dt); this.sendRunner(a); this.tryKick(a, dt); } this.movement(a, dt); if (this.hasBall) this.plays(a, dt);
    }
    if (this.set) this.standOff(dt); this.bump(); if (!this.hasBall) return; if (this.holder !== null) { const h = this.actors[this.holder]!, b = this.ball; Object.assign(b, { x: h.x + Math.sin(h.face) * 0.34, y: 1.12, z: h.z + Math.cos(h.face) * 0.34, vx: h.vx, vy: 0, vz: h.vz, wx: 0, wy: 0, wz: 0 }); this.pathAge = 9; return; }
    this.keepers(); if (this.holder !== null) return; this.bodies(dt);
    const was = this.ball.inNet, px = this.ball.x, pz = this.ball.z; stepBall(this.ball, dt, (hit, speed, side) => { this.pathAge = 9; this.events.push({ type: 'hit', hit, speed, side }); });
    const b = this.ball; if (!was && b.inNet) this.pathAge = 9;
    if (!this.dead) {
      const by = this.lastKick?.by ?? this.owner ?? -1;
      if (b.inNet && Math.abs(b.x) > GOAL.X + R) { this.dead = true; this.owner = null; this.events.push({ type: 'goal', side: Math.sign(b.x), by, speed: this.lastKick ? Math.hypot(this.lastKick.kick.vx, this.lastKick.kick.vy, this.lastKick.kick.vz) : Math.hypot(b.vx, b.vz) }); }
      else if ((Math.abs(b.x) > GOAL.X + R && Math.abs(px) <= GOAL.X + R) || (Math.abs(b.z) > FIELD.Z + R && Math.abs(pz) <= FIELD.Z + R)) { this.dead = true; this.owner = null; this.events.push({ type: 'out', by }); }
    }
    const o = this.owner !== null ? this.actors[this.owner]! : null; if (o && this.dist(o, b) > 4) this.owner = null;
  }

  /** nobody comes near a restart before it is taken */
  private standOff(dt: number): void {
    const s = this.set!; s.t += dt; if (s.kind !== 'throw' && Math.hypot(this.ball.x - s.x, this.ball.z - s.z) > 0.05) { Object.assign(this.ball, newBall(s.x, s.z)); this.owner = s.taker; this.pathAge = 9; } for (const a of this.actors) { if (!a.active || a.id === s.taker) continue; const foe = a.team !== s.team, r = foe ? s.room : s.kind === 'kickoff' ? 0 : 1.2; if (a.keeper && s.kind === 'penalty') continue; const dx = a.x - s.x, dz = a.z - s.z, d = Math.hypot(dx, dz) || 1; if (d < r) { const p = Math.min(r - d, 5 * dt); a.x += (dx / d) * p; a.z += (dz / d) * p; } }
  }
  /** how the taker waits: behind the ball, walking round it to change the angle */
  private address(a: Actor, dt: number): MoveInput {
    const s = this.set!, p = a.pad, k = this.kickAim(a, Math.hypot(p.mx, p.mz) > 0.3 ? Math.atan2(p.mx, p.mz) : a.face); a.face += clamp(angDiff(k, a.face), -2.4 * dt, 2.4 * dt); const lat = a.strong ? -0.22 : 0.22, sn = Math.sin(a.face), cs = Math.cos(a.face), x = s.x - sn * s.back + cs * lat, z = s.z - cs * s.back - sn * lat, q = Math.min(1, dt * 9), nx = (x - a.x) * q, nz = (z - a.z) * q; a.vx = nx / dt; a.vz = nz / dt; a.x += nx; a.z += nz; return { mx: clamp(a.vx / 3, -1, 1), mz: clamp(a.vz / 3, -1, 1), sprint: false, jockey: true, face: a.face };
  }
  /** a penalty taker always addresses the goal */
  private kickAim(a: Actor, d: number): number { const s = this.set!; if (s.kind !== 'penalty') return d; const g = Math.atan2(this.attack(a.team) * GOAL.X - s.x, -s.z); return g + clamp(angDiff(d, g), -0.25, 0.25); }

  // ---------- buttons ----------
  private buttons(a: Actor, dt: number): void {
    const p = a.pad, foe = this.owner !== null && this.actors[this.owner]!.team !== a.team;
    if (p.trick && this.owner === a.id && !this.set) { const q = p.trick; p.trick = null; askTrick(this, a, q.id, q.side || sideFor(a, trickBy(q.id))); } else if (p.trick) p.trick = null;
    if (this.dead) { for (const b of BUTTONS) a.held[b] = p[b]; a.charge = null; return; }
    for (const b of BUTTONS) {
      const down = p[b], was = a.held[b]; a.held[b] = down;
      if (down && !was) {
        // without the ball the same buttons win it back
        if (foe && !a.keeper && this.holder === null && !a.order) { if (b === 'shoot') startDuel(this, a, 'stand'); else if (b === 'lob') startDuel(this, a, 'slide'); continue; }
        if (b === 'pass' && a.charge?.b === 'shoot' && this.owner === a.id && !this.set) { const id = p.mod ? 'scoop' : 'fakeshot', d = trickBy(id); a.charge = null; askTrick(this, a, d.stars > a.stars ? 'fakeshot' : id, sideFor(a, d)); continue; }
        if (b === 'shoot' && ((a.order && isShot(a.order.kind)) || (a.kick && isShot(a.kick.order.kind)))) { const o = a.kick?.order ?? a.order!; if (o.kind === 'shot' || o.kind === 'finesse') o.kind = 'low'; } else if (!a.kick && !a.toss && !a.down && !a.duel) a.charge = { b, t: 0 }; }
    }
    const c = a.charge; if (!c) return;
    c.t += dt / CHARGE[c.b]; const full = c.t >= 1.12; if (p[c.b] && !full) return;
    const power = clamp01(c.t), aim = Math.hypot(p.mx, p.mz) > 0.25 ? Math.atan2(p.mx, p.mz) : null, dir = this.attack(a.team), wide = this.ball.x * dir > 26 && Math.abs(this.ball.z) > 13;
    const kind: KickKind = c.b === 'pass' ? (p.finesse ? 'driven' : 'ground') : c.b === 'through' ? (p.mod ? 'lobthrough' : 'through') : c.b === 'lob' ? (wide ? 'cross' : 'lob') : p.finesse && p.mod ? 'power' : p.finesse ? 'finesse' : p.mod ? 'chip' : 'shot';
    a.order = { kind, power, aim, age: 0, low: false }; a.charge = null;
  }
  power(a: Actor): number | null { return a.charge ? clamp01(a.charge.t) : null; }
  /** rough direction of the coming kick, for turning the body in time */
  private kickDir(a: Actor, o: Order): number { const s = this.attack(a.team), b = this.ball; if (isShot(o.kind)) { const mid = Math.atan2(s * GOAL.X - b.x, -b.z); if (o.aim === null) return mid; const off = angDiff(o.aim, mid); return Math.abs(off) < 1.4 ? mid + off * (this.shotAssist === 'manual' ? 1 : Math.min(1, ((GOAL.HALF / Math.max(6, this.dist({ x: s * GOAL.X, z: 0 }, b))) / SHOT_SPREAD) * 1.1)) : o.aim; } return o.aim ?? a.face; }

  /** where the ball will really go once assist has had its say, so the body can shape up for that and not for the stick */
  private aimed(a: Actor, o: Order): number { const raw = this.kickDir(a, o); if (isShot(o.kind)) return raw; const q = this.passOf(a, o, o.aim ?? a.face, false); return raw + angDiff(q.given, raw); }
  private passOf(a: Actor, o: Order, aim: number, head: boolean): Kick { const mine = !!this.seatOf(a.id); return solvePass(o.kind as PassKind, this.ball, aim, head ? o.power * 0.5 : o.power, this.mates(a, isThrough(o.kind), this.ctl(a.id) ? null : a.meant), ruleFor(o.kind, mine ? (this.robots ? 'assisted' : this.passAssist) : a.meant !== null ? 'assisted' : 'semi'), this.attack(a.team), this.foes(a.team)); }

  private tryKick(a: Actor, dt: number): void {
    const o = a.order; if (!o || a.kick || a.stun > 0 || a.dive || a.duel || a.down || a.toss || a.show) return; o.age += dt; if (a.trick) { if (a.trick.act && !a.trick.out && o.age < 0.5) return; endTrick(a); }
    if (this.holder === a.id) { a.order = null; this.throwBy(a, o.aim ?? a.face, o.power, a.keeper && o.kind !== 'ground' && o.kind !== 'driven'); return; }
    const mine = this.owner === a.id || this.holder === a.id, coming = this.receiver === a.id || (this.owner === null && !this.dead); if (o.age > (mine ? 1.6 : coming ? 2.6 : 0.5) || this.dead) { a.order = null; return; }
    if (a.meant !== null && !this.ctl(a.id)) o.aim = this.lookFor(a);
    if (!mine && !coming) return; if (this.holder === a.id) this.holder = null; if ((a.passive || a.off > 0) && !mine) return;
    const dir = this.aimed(a, o), turn = angDiff(dir, a.face); let heel = false, face = dir - clamp(turn, -TWIST, TWIST); if (Math.abs(turn) > 2.35 && (o.kind === 'ground' || o.kind === 'driven') && Math.hypot(a.vx, a.vz) > 1) { heel = true; face = dir + Math.PI; }
    const need = Math.abs(angDiff(face, a.face)) / 14;
    for (let t = Math.max(TMIN[o.kind] - (o.kind === 'ground' ? 0.05 * (1 - smooth(0.3, 0.7, o.power)) : 0), need); t < 0.9; t += 0.015) {
      const [bx, by, bz] = this.at(t); const strike = by < 0.42 ? (heel ? 'backheel' : 'foot') : by < 1.12 ? 'volley' : by > 1.42 && by < 2.42 ? 'header' : null; if (!strike) continue; if (strike === 'header' && t < 0.3 && by > 1.8) continue; if (strike === 'volley' && heel) continue;
      // with more time the body comes round further
      if (!heel) face = dir - Math.sign(turn) * clamp(Math.abs(turn) - 14 * t, Math.min(Math.abs(turn), 0.26), TWIST);
      const px = a.x + a.vx * t, pz = a.z + a.vz * t, sn = Math.sin(face), cs = Math.cos(face), lat = (bx - px) * cs - (bz - pz) * sn; const foot: 0 | 1 = lat > (a.strong ? 0.2 : -0.2) ? 0 : 1, sp = SPOT[strike === 'foot' && isShot(o.kind) ? 'shot' : strike]!, rel = strike === 'header' || heel ? 0 : angDiff(dir, face), bt = strike === 'header' || heel ? 0 : BOOT, ox = (foot ? -sp[0] : sp[0]) + bt * Math.sin(rel), oz = sp[1] + bt * Math.cos(rel);
      const nx = bx - (ox * cs + oz * sn), nz = bz - (oz * cs - ox * sn), miss = Math.hypot(nx - px, nz - pz); if (miss > 0.5 * 24 * t * t + 0.14) continue;
      const kind: ActKind = strike === 'header' ? 'header' : strike === 'volley' ? 'volley' : strike === 'backheel' ? 'backheel' : o.kind === 'finesse' ? 'finesse' : o.kind === 'chip' ? 'chip' : isShot(o.kind) ? 'shot' : o.kind === 'lob' || o.kind === 'cross' || o.kind === 'lobthrough' ? 'lob' : 'pass';
      const b = this.ball, inc = mine && this.time - a.last < 1.2 ? 0 : Math.hypot(b.vx - a.vx, b.vz - a.vz); a.act = { id: ++ids, kind, foot, t, dir, face, p: isShot(o.kind) ? Math.max(0.6, o.power) : o.kind === 'driven' ? 0.9 : clamp01(0.15 + o.power), x: bx, y: by, z: bz }; a.kick = { order: o, act: a.act, face, ox, oz, strike, incoming: inc }; a.order = null; a.plan = null; a.tap = null; return;
    }
  }

  /** AI: where the team-mate this pass is for is now */
  private lookFor(a: Actor): number { const m = this.actors[a.meant!]!, b = this.ball, t = 0.3 + this.dist(m, b) / 16; return Math.atan2(m.x + m.vx * t * 0.8 - b.x, m.z + m.vz * t * 0.8 - b.z); }

  /** by hand: a throw-in, or the keeper's throw. The nearest team-mate in that direction gets it. */
  throwBy(a: Actor, dir: number, power: number, punt = false): void {
    if (punt) { const far = lerp(36, 64, power); let to: Actor | null = null, c = 0.6; for (const m of this.actors) if (m.active && m.team === a.team && !m.keeper && this.dist(a, m) > 28) { const e = Math.abs(angDiff(Math.atan2(m.x - a.x, m.z - a.z), dir)) + Math.abs(this.dist(a, m) - far) * 0.02; if (e < c) { c = e; to = m; } } startToss(this, a, 'punt', to ? Math.atan2(to.x - a.x, to.z - a.z) : dir, to ? clamp(this.dist(a, to), 32, 62) : far, to?.id ?? null); return; }
    const inn = !a.keeper, want = lerp(5, inn ? 18 : 32, power); let to: Actor | null = null, bc = 1.4; for (const m of this.actors) { if (!m.active || m.team !== a.team || m === a || m.keeper) continue; const d = this.dist(a, m), c = Math.abs(angDiff(Math.atan2(m.x - a.x, m.z - a.z), dir)) / 0.8 + 0.35 * Math.abs(Math.log(Math.max(d, 2) / want)); if (d > 1.5 && c < bc) { bc = c; to = m; } }
    const at = to ? Math.atan2(to.x + to.vx * 0.7 - a.x, to.z + to.vz * 0.7 - a.z) : dir; startToss(this, a, inn ? 'throwin' : want < 12 ? 'bowl' : 'throw', to ? at : dir, to ? clamp(this.dist(a, to), 3, inn ? 20 : 34) : want, to?.id ?? null);
  }

  // ---------- moving ----------
  private movement(a: Actor, dt: number): void {
    const p = a.pad, k = a.kick; let m: MoveInput = { mx: p.mx, mz: p.mz, sprint: p.sprint, jockey: p.jockey, face: p.face };
    if (a.dive) { this.diveMove(a, dt); a.move = noInput(); return; } if (a.down) { downStep(this, a, dt); confine(a); return; } if (a.show) { showStep(this, a, dt); confine(a); return; } if (a.duel) { duelStep(this, a, dt); confine(a); return; } if (a.toss) { tossStep(this, a, dt); return; }
    if (a.trick && !k && (trickWait(this, a, dt) || a.trick?.act)) { trickMove(this, a, dt); confine(a); return; }
    if (this.set?.taker === a.id && this.holder !== a.id && !k) { a.move = this.address(a, dt); return; }
    if (this.holder === a.id && (!a.keeper || this.seatOf(a.id))) { const f = Math.hypot(p.mx, p.mz) > 0.3 ? Math.atan2(p.mx, p.mz) : a.face; a.vx = a.vz = 0; a.face += clamp(angDiff(f, a.face), -4 * dt, 4 * dt); a.move = noInput(); return; }
    if (k) {
      // arrive with the ball exactly at the striking foot
      const t = Math.max(k.act.t, dt), [bx, , bz] = this.at(t), sn = Math.sin(k.face), cs = Math.cos(k.face), nx = bx - (k.ox * cs + k.oz * sn), nz = bz - (k.oz * cs - k.ox * sn); k.act.x = bx; k.act.z = bz; if (t < 0.075 && !k.set && k.strike !== 'backheel' && k.strike !== 'header') { k.set = true; k.act.dir = this.aimed(a, k.order); }
      let ax = (2 * (nx - a.x - a.vx * t)) / (t * t), az = (2 * (nz - a.z - a.vz * t)) / (t * t); const l = Math.hypot(ax, az), lim = 32; if (l > lim) { ax *= lim / l; az *= lim / l; } k.act.rx = a.x + a.vx * t + 0.5 * ax * t * t; k.act.rz = a.z + a.vz * t + 0.5 * az * t * t; a.vx += ax * dt; a.vz += az * dt; const v = Math.hypot(a.vx, a.vz), vm = topSpeed(a.skill); if (v > vm) { a.vx *= vm / v; a.vz *= vm / v; }
      a.face += clamp(angDiff(k.face, a.face), -14 * dt, 14 * dt); a.x += a.vx * dt; a.z += a.vz * dt; a.move = { mx: a.vx / JOG, mz: a.vz / JOG, sprint: v > 5.6, jockey: false, face: null }; return;
    }
    if (a.stun > 0) m = { ...noInput() };
    else if (a.follow > 0) { const v = Math.hypot(a.vx, a.vz), s = clamp01(v / JOG) * 0.8; m = { mx: v > 0.4 ? (a.vx / v) * s : 0, mz: v > 0.4 ? (a.vz / v) * s : 0, sprint: false, jockey: false, face: null }; }
    else if (a.bait) m = { mx: a.bait.x, mz: a.bait.z, sprint: false, jockey: !a.bait.x && !a.bait.z, face: a.face };
    else if (this.hasBall && this.owner === a.id) m = this.dribble(a, m);
    else if (this.ctl(a.id) && p.pass && this.owner !== null && this.actors[this.owner]!.team !== a.team && !a.keeper) m = this.contain(a, m);
    else if (this.ctl(a.id) && this.hasBall && this.owner === null && !this.dead && !this.flagged.has(a.id)) m = this.meet(a, m, dt);
    if (a.slow > 0) m = { ...m, cap: Math.min(m.cap ?? 9, 3.4) };
    a.move = m; stepPlayer(a, a.skill, m, dt); if (a.energy > a.fit) a.energy = a.fit; confine(a);
  }
  /** hold pass to shadow the player on the ball: goal side, a stride and a half off, square on */
  contain(a: Actor, m: MoveInput): MoveInput {
    const o = this.actors[this.owner!]!, gx = -this.attack(a.team) * GOAL.X, an = Math.atan2(gx - o.x, -o.z), tx = o.x + o.vx * 0.3 + Math.sin(an) * 1.7 + m.mx * 0.8, tz = o.z + o.vz * 0.3 + Math.cos(an) * 1.7 + m.mz * 0.8, dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), s = clamp01(d / 1.2), near = this.dist(a, o) < 4.5; return { mx: d > 0.12 ? (dx / d) * s : 0, mz: d > 0.12 ? (dz / d) * s : 0, sprint: d > (near ? 1 : 2), jockey: near, face: Math.atan2(this.ball.x - a.x, this.ball.z - a.z) };
  }
  /** steer so the ball stays in front of the feet; the stick still decides where to go */
  private dribble(a: Actor, m: MoveInput): MoveInput {
    const mag = Math.hypot(m.mx, m.mz), [bx, , bz] = this.at(0.08), rx = bx - a.x, rz = bz - a.z, dist = Math.hypot(rx, rz), cap = m.sprint ? topSpeed(a.skill) * lerp(0.88, 0.95, clamp01((a.skill.control - 50) / 45)) : 5;
    if (m.jockey) {
      // shield: put the body between ball and nearest opponent
      const o = this.nearest(a.team ? 0 : 1, a), face = o && this.dist(o, a) < 5 ? Math.atan2(a.x - o.x, a.z - o.z) : mag > 0.2 ? Math.atan2(m.mx, m.mz) : a.face; return { mx: m.mx, mz: m.mz, sprint: false, jockey: true, face, cap: 2.6 };
    }
    if (mag < 0.1) { if (dist < 0.95) return { ...noInput() }; const s = clamp01(dist / 1.6); return { mx: (rx / dist) * s, mz: (rz / dist) * s, sprint: dist > 2.5, jockey: false, face: null, cap }; }
    const dx = m.mx / mag, dz = m.mz / mag, f = rx * dx + rz * dz, l = rx * dz - rz * dx; let wx = dx, wz = dz;
    // the ball is running away from the new direction: go and get it first
    const away = (this.ball.vx * rx + this.ball.vz * rz) / Math.max(dist, 0.1), chase = dist > 0.8 && (f / dist < 0.6 || dist > 1.7) && away > -1; if (chase) { const [cx, , cz] = this.at(clamp(dist * 0.22, 0.15, 0.6)), ex = cx - a.x, ez = cz - a.z, q = Math.hypot(ex, ez) || 1; return { mx: ex / q, mz: ez / q, sprint: away > 4 || dist > 1.6, jockey: false, face: null, cap: topSpeed(a.skill) }; }
    if (f < 0.12 && dist > 0.35) { const tx = rx - dx * 0.3, tz = rz - dz * 0.3, q = Math.hypot(tx, tz) || 1; wx = tx / q; wz = tz / q; } else { const c = clamp(l * 1.5 / Math.max(0.6, f), -1.1, 1.1); wx = dx + dz * c; wz = dz - dx * c; const q = Math.hypot(wx, wz); wx /= q; wz /= q; }
    return { mx: wx * mag, mz: wz * mag, sprint: m.sprint, jockey: false, face: null, cap };
  }
  /** walk, jog or sprint onto a loose ball or a pass. A pushed stick takes over a loose ball; a pass is met whatever the stick does, unless it clearly pulls away. */
  meet(a: Actor, m: MoveInput, dt = 0): MoveInput {
    const mine = this.receiver === a.id, mag = Math.hypot(m.mx, m.mz), hd = a.order || a.charge ? 2.3 : 1.3, stick = mag > 0.25 ? Math.atan2(m.mx, m.mz) : null; let i = this.intercept(a, hd);
    if (!mine) { const dx = i.x - a.x, dz = i.z - a.z, d = Math.hypot(dx, dz); if (mag < 0.1 || d > 6 || (Math.abs(angDiff(Math.atan2(dx, dz), Math.atan2(m.mx, m.mz))) > 1.35 && i.t > 0.45)) return m; }
    else {
      const s = this.ctl(a.id); if (s) { if (!s.by) { const k = this.lastKick; s.by = Math.max(this.time + i.t + 0.7, k && !k.shot ? this.due() : 0); }
        if (s.carry !== null && (stick === null || Math.abs(angDiff(stick, s.carry)) > 0.7)) s.carry = null;
        // pushing the other way for a moment is how people turn; keeping it up while the ball is still far off means "let it go"
        const away = stick !== null && s.carry === null && i.t > 0.5 && Math.abs(angDiff(Math.atan2(i.x - a.x, i.z - a.z), stick)) > 1.9 && !(this.lastKick && !this.lastKick.shot && Math.abs(angDiff(Math.atan2(this.lastKick.kick.tx - a.x, this.lastKick.kick.tz - a.z), stick)) < 1.7) && !this.catches(a, stick); s.pull = away ? s.pull + dt : Math.max(0, s.pull - dt * 2); if (s.pull > 0.45) { s.pull = 9; return m; }
      }
      if (i.t < 3.3) i = stick !== null && s ? this.stride(a, i, stick, hd, s.by - this.time) : this.onto(a, i, hd);
    }
    const dx = i.x - a.x, dz = i.z - a.z, d = Math.hypot(dx, dz), v0 = Math.hypot(a.vx, a.vz);
    // already on the spot: wait for it, or if running keep the stride and let it come into the path
    if (d < 0.45) { if (stick !== null && i.t < 0.3 && v0 > 2) return { mx: a.vx / v0, mz: a.vz / v0, sprint: v0 > JOG, jockey: false, face: null, cap: Math.max(2, v0) }; return { mx: 0, mz: 0, sprint: false, jockey: true, face: Math.atan2(this.ball.x - a.x, this.ball.z - a.z) }; }
    const v = d / Math.max(0.15, i.t - 0.05), s = v > 5.4 || (!mine && mag > 0.1 && m.sprint), k = s ? 1 : clamp(v / JOG + 0.12, 0.3, 1); return { mx: (dx / d) * k, mz: (dz / d) * k, sprint: s, jockey: false, face: null, cap: mine && stick !== null ? Math.max(3, v * (v > v0 ? 1.25 : 1.04)) : undefined };
  }
  /** when the last pass was meant to be met */ private due(): number { const k = this.lastKick; return k ? k.at + k.kick.time + 0.12 : 0; }
  /** a man already on the run goes on to the ball in front of him instead of turning back for it */
  onto(a: Actor, i: { x: number; z: number; t: number }, maxY = 1.3): { x: number; z: number; t: number } { return this.receiver === a.id && Math.hypot(a.vx, a.vz) > 2.5 ? this.stride(a, i, Math.atan2(a.vx, a.vz), maxY, this.due() - this.time) : i; }
  /** would running this way still meet the ball? */
  private catches(a: Actor, dir: number): boolean { for (let t = 0.3; t < 2.6; t += 0.15) { const [x, y, z] = this.at(t); if (y < 1.3 && Math.hypot(a.x + Math.sin(dir) * 6.5 * t - x, a.z + Math.cos(dir) * 6.5 * t - z) < 1.6) return true; } return false; }
  /** of all the places the pass could be met, the one that suits the way the stick is pushed, as long as nobody nips in first */
  private stride(a: Actor, i: { x: number; z: number; t: number }, stick: number, maxY: number, last: number): { x: number; z: number; t: number } {
    const sx = Math.sin(stick), sz = Math.cos(stick), v = topSpeed(a.skill) * 0.86; let best = i, bs = (i.x - a.x) * sx + (i.z - a.z) * sz, foes: Actor[] | null = null;
    // come short for a pass to feet when somebody is near; a ball in behind was already judged safe, so keep running
    const lk = this.lastKick, room = lk && !lk.shot && isThrough(lk.kick.kind) ? 0.1 : 0.45;
    for (let t = i.t + 0.1; t < Math.min(3.4, last); t += 0.1) {
      const [x, y, z] = this.at(t); if (y > maxY || Math.abs(x) > FIELD.X - 0.6 || Math.abs(z) > FIELD.Z - 0.4) break; const [px, , pz] = this.at(t - 0.1); if (Math.hypot(x - px, z - pz) < 0.25) break; if (Math.hypot(x - a.x, z - a.z) / v > t) continue;
      foes ??= this.actors.filter((o) => o.active && o.team !== a.team && !o.down && this.dist(o, a) < 26); if (foes.some((o) => runTime({ x: o.x, z: o.z, vx: o.vx, vz: o.vz, top: topSpeed(o.skill) }, x, z, 0.8) < t + room)) break;
      const s = (x - a.x) * sx + (z - a.z) * sz - (t - i.t) * 1.6; if (s > bs + 0.15) { bs = s; best = { x, z, t }; }
    } return best;
  }

  // ---------- balls into space ----------
  /** team-mates as the pass solver sees them; nobody offside for a ball in behind */
  mates(a: Actor, through: boolean, only: number | null = null): Mate[] {
    const d = this.attack(a.team), line = through && (this.big || this.laws) ? this.line(a.team) + 0.1 : 99, o: Mate[] = []; for (const m of this.actors) { if (!m.active || m.team !== a.team || m.id === a.id || m.down || (only !== null ? m.id !== only : m.keeper) || m.x * d > line) continue; const n = this.nearest(a.team ? 0 : 1, m); o.push({ id: m.id, x: m.x, z: m.z, vx: m.vx, vz: m.vz, top: topSpeed(m.skill), open: n ? smooth(0.8, 4, this.dist(n, m)) : 1 }); } return o;
  }
  foes(team: number): Foe[] { return this.actors.filter((o) => o.active && o.team !== team && !o.down).map((o) => ({ x: o.x, z: o.z, vx: o.vx, vz: o.vz, top: topSpeed(o.skill), keeper: o.keeper })); }
  /** the last line an attacker may stand on, as the attacking team sees it */
  line(team: number): number { const d = this.attack(team); let a = -99, b = -99; for (const o of this.actors) if (o.active && o.team !== team) { const u = o.x * d; if (u > a) { b = a; a = u; } else if (u > b) b = u; } return Math.max(b, this.ball.x * d, 0); }
  /** where a through ball would go if the button were let go now */
  preview(a: Actor): Space | null { const c = a.charge, o = a.order ?? a.kick?.order, lob = c ? a.pad.mod : o?.kind === 'lobthrough', p = a.pad, aim = c ? (Math.hypot(p.mx, p.mz) > 0.25 ? Math.atan2(p.mx, p.mz) : a.face) : (o?.aim ?? a.face), k = lob ? 'lobthrough' : 'through', r = ruleFor(k, this.ctl(a.id) ? this.passAssist : 'assisted'); return r.bend ? findSpace(k, this.ball, aim, c ? clamp01(c.t) : (o?.power ?? 0.3), this.mates(a, true, this.ctl(a.id) ? null : a.meant), r, this.attack(a.team), this.foes(a.team)) : null; }
  /** holding the through button is a signal: the runner goes before the ball does */
  private sendRunner(a: Actor): void {
    const o = a.order ?? a.kick?.order; if (!(a.charge?.b === 'through' || (o && isThrough(o.kind))) || this.owner !== a.id || this.set) { if (this.spot?.by === a.id) this.spot = null; return; } if (this.time < this.sentAt) return; this.sentAt = this.time + 0.08; const s = this.preview(a); this.spot = s ? { by: a.id, to: s.mate.id, x: s.x, z: s.z } : null; if (!s) return; const r = this.actors[s.mate.id]!; if (this.seatOf(r.id)) return; r.dash = { x: s.x, z: s.z, t: 0.3, gone: false };
  }
  private sentAt = 0;
  /** run into the space, holding the line until the ball has been played */
  private dash(a: Actor, dt: number): void {
    const q = a.dash!, p = a.pad, d = this.attack(a.team); q.t -= dt; if (q.t <= 0 || this.dead || this.owner === a.id || (this.owner !== null && this.actors[this.owner]!.team !== a.team)) { a.dash = null; return; } let mx = q.x - a.x, mz = q.z - a.z; const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l; if (l < 1) return;
    if (!q.gone && (this.big || this.laws)) { const room = this.line(a.team) - 0.3 - (a.x + a.vx * 0.22) * d; if (room < 1.5 && mx * d > 0) { mx = d * clamp(room * 0.6, -0.4, 1) * Math.abs(mx); const k = Math.hypot(mx, mz) || 1; if (k > 1) { mx /= k; mz /= k; } } }
    Object.assign(p, { mx, mz, sprint: true, jockey: false, face: null });
  }

  // ---------- touching ----------
  private plays(a: Actor, dt: number): void {
    if (this.set && this.set.taker !== a.id) { a.kick = null; a.plan = null; a.order = null; if (a.trick) endTrick(a); return; }
    const k = a.kick; if (k) { if (k.act.t <= 0) this.strike(a, k); return; } if (this.set?.taker === a.id) return;
    if (a.trick?.act) { trickBall(this, a, dt); return; }
    const pl = a.plan; if (pl) { if (pl.act.t <= dt * 0.5) { a.plan = null; this.touch(a, pl); } return; }
    if (a.passive || (this.flagged.has(a.id) && !this.ctl(a.id)) || a.off > 0 || a.stun > 0 || a.dive || a.duel || a.down || a.toss || a.show || a.bait || this.dead || this.holder !== null || a.keeper) return;
    const own = this.owner === a.id, LEAD = 0.11, [bx, by, bz] = this.at(LEAD), px = a.x + a.vx * LEAD, pz = a.z + a.vz * LEAD, rx = bx - px, rz = bz - pz, dist = Math.hypot(rx, rz), since = this.time - a.last, b = this.ball;
    if (own) {
      // a move that is still waiting for the ball to come right may take one more touch
      if ((a.trick && (a.trick.act || a.trick.wait < 0.3)) || dist > 0.8 || by > 0.5) return; const mag = Math.hypot(a.pad.mx, a.pad.mz), dir = a.pad.jockey ? a.face : mag > 0.1 ? Math.atan2(a.pad.mx, a.pad.mz) : null, bv = Math.hypot(b.vx, b.vz);
      if (a.pad.flick !== null && since > 0.2) { this.planTouch(a, 'knock', LEAD, a.pad.flick); return; }
      if (dir === null) { if (bv > 0.5 && since > 0.16) this.planTouch(a, 'dribble', LEAD, null); return; }
      const f = rx * Math.sin(dir) + rz * Math.cos(dir), turned = bv > 0.7 && Math.abs(angDiff(Math.atan2(b.vx, b.vz), dir)) > 0.38, gap = a.pad.sprint && !a.pad.jockey ? 0.5 : 0.3, want = turned ? since > 0.17 : since > gap && f < 0.7, slow = bv < 0.6 && since > 0.12, body = f < 0.2 && since > 0.14;
      // choose the stride that brings a boot to the ball, sooner if the ball has to change direction
      if (want || slow || body) { const n = this.pick(a, this.push(a, dir), turned || body ? 0.9 : 0.35, LEAD); if (!n) this.planTouch(a, 'dribble', LEAD, dir); else if (n.t < 0.2) this.planTouch(a, 'dribble', n.t, dir, n.foot); }
      return;
    }
    const o = this.owner !== null ? this.actors[this.owner]! : null; if (o && o.team === a.team) return;
    if (o) { if (dist < 0.72 && by < 0.5 && (this.ctl(a.id) ? a.pad.jockey || a.pad.pass : !o.trick && this.dist(o, b) > 0.8) && since > 0.5) this.planTouch(a, 'tackle', LEAD, null); return; }
    if (a.order || a.charge) { if (by < 0.45 && dist < 0.5 && a.charge && this.receiver !== a.id) this.planTouch(a, 'first', LEAD, null); return; }
    if (this.lastKick && this.lastKick.by === a.id && this.time - this.lastKick.at < 0.4) return;
    // a high ball needs a longer look
    for (const t of [LEAD, 0.16, 0.22, 0.3]) { const [x, y, z] = this.at(t), d = Math.hypot(x - a.x - a.vx * t, z - a.z - a.vz * t); if (y > 1.5 || (y > 0.5 && t < 0.15) || (y <= 0.5 && t > LEAD && !(a.steps && Math.hypot(a.vx, a.vz) < 4.2)) || (y > 0.5 && t > 0.25)) continue; if (d < (y > 0.5 ? 0.5 : 0.7)) { if (y <= 0.5 && a.steps) { const go = this.push(a, null), set = Math.hypot(a.vx, a.vz) < 4.2 ? this.pick(a, go, 0.6, LEAD, true) : null, calm = !!set && set.e < 0.3, n = calm ? set : this.pick(a, go, 0.6, LEAD); if (n && n.t < (calm ? 0.31 : 0.2)) this.planTouch(a, 'first', n.t, null, n.foot, calm); else if (n && n.t < 0.35) return; else this.planTouch(a, 'first', t, null); } else this.planTouch(a, 'first', t, null); return; } }
  }
  /** the way the ball has to be pushed so that it ends up going along dir: against its own pace when it is arriving */
  private push(a: Actor, dir: number | null): number { const b = this.ball, mag = Math.hypot(a.pad.mx, a.pad.mz), d = dir ?? (mag > 0.1 ? Math.atan2(a.pad.mx, a.pad.mz) : a.face), v = dir === null && mag <= 0.1 ? 0.3 : Math.hypot(a.vx, a.vz) + 1.2; return Math.atan2(Math.sin(d) * v - b.vx, Math.cos(d) * v - b.vz); }
  /** which boot can play the ball, and when: the smallest reach wins, and waiting costs `rush` metres a second */
  private pick(a: Actor, dir: number, rush: number, from: number, slow = false): { t: number; foot: 0 | 1; e: number } | null {
    const q = a.steps; if (!q) return null; const sn = Math.sin(a.face), cs = Math.cos(a.face); let b: { t: number; foot: 0 | 1; e: number } | null = null, c = 9;
    for (let i = Math.ceil(from / STEP - 0.01); i < STEPS; i++) { const t = i * STEP, [x, y, z] = this.at(t); if (y > 0.45) continue; const px = a.x + a.vx * t, pz = a.z + a.vz * t; for (const foot of [0, 1] as const) { const k = i * 6 + foot * 3, u = slow ? (foot ? -0.2 : 0.2) : q[k]!, v = slow ? 0.33 : q[k + 1]!, fx = px + u * cs + v * sn, fz = pz + v * cs - u * sn, m = meet(x, z, dir, fx, fz), e = Math.hypot(m[0] - fx, m[1] - fz), s = e + (slow ? 0 : q[k + 2]! * 0.15) + (t - from) * rush; if (s < c) { c = s; b = { t, foot, e }; } } } return b;
  }
  private planTouch(a: Actor, kind: TouchPlan['kind'], t: number, dir: number | null, boot?: 0 | 1, calm = false): void {
    const [x, y, z] = this.at(t), px = a.x + a.vx * t, pz = a.z + a.vz * t, lat = (x - px) * Math.cos(a.face) - (z - pz) * Math.sin(a.face), foot: 0 | 1 = boot ?? this.pick(a, this.push(a, dir), 9, t)?.foot ?? (lat > 0 ? 0 : 1);
    const act: Act = { id: ++ids, kind: y > 0.9 ? 'chest' : y > 0.5 ? 'thigh' : 'pass', foot, t, dir: this.push(a, dir), x, y, z }; a.plan = { act, kind, dir };
    // at walking pace a first touch is an action of its own; on the run it is part of the stride
    if (calm && y <= 0.5) { act.kind = 'trap'; act.face = a.face; act.p = 0.1; }
    if (y > 0.5 || act.kind === 'trap') a.act = act; else a.tap = act;
  }
  private touch(a: Actor, pl: TouchPlan): void {
    const b = this.ball, s = a.skill, ctl = clamp01((s.control - 40) / 55), dist = this.dist(a, b); if (dist > 1.05 || b.y > 1.65 || this.holder !== null) return;
    const prev = this.owner !== null ? this.actors[this.owner]! : null; if (pl.kind === 'dribble' && prev !== a) return;
    if (pl.kind === 'tackle') {
      a.off = 0.95; if (!prev || prev.team === a.team) return; const bd = this.dist(prev, b), shield = this.dist(prev, a) < dist, p = clamp01((bd > 0.6 ? 0.8 : 0.34) - (shield ? 0.3 : 0) + (s.strength - prev.skill.strength) * 0.004 + (prev.pad.sprint ? 0.12 : 0));
      if (this.rnd() < p) { const d = a.face + this.gauss() * 0.5; rollBall(b, Math.sin(d) * 4.2, Math.cos(d) * 4.2); prev.off = 0.5; prev.stun = 0.18; prev.plan = null; endTrick(prev); prev.charge = prev.order = null; this.owner = a.id; this.lastTeam = a.team; a.off = 0.12; a.last = this.time; this.pathAge = 9; this.events.push({ type: 'tackle', by: a.id, from: prev.id }); } else a.stun = 0.35; return;
    }
    const mag = Math.hypot(a.pad.mx, a.pad.mz), dir = pl.kind === 'knock' ? pl.dir : a.pad.jockey && pl.kind !== 'first' ? a.face : mag > 0.1 ? Math.atan2(a.pad.mx, a.pad.mz) : null, sprint = a.pad.sprint && !a.pad.jockey && !a.charge && !a.order, rel = Math.hypot(b.vx - a.vx, b.vy * 0.6, b.vz - a.vz), first = pl.kind === 'first', knock = pl.kind === 'knock';
    // meet the ball again a stride or two from now
    const g = this.ghost; Object.assign(g, { x: a.x, z: a.z, vx: a.vx, vz: a.vz, face: a.face, energy: a.energy }); const tau = knock ? 1.05 : first ? 0.55 : a.charge && dir !== null ? 0.34 : dir === null ? 0.45 : sprint ? 0.62 : a.pad.jockey ? 0.5 : 0.44, inp: MoveInput = dir === null ? noInput() : { mx: Math.sin(dir) * (knock ? 1 : mag), mz: Math.cos(dir) * (knock ? 1 : mag), sprint: sprint || knock, jockey: a.pad.jockey, face: a.face, cap: knock ? 99 : sprint ? topSpeed(s) * 0.92 : a.pad.jockey ? 2.6 : 5 };
    for (let i = 0; i < tau * 60; i++) stepPlayer(g, s, inp, 1 / 60);
    const hd = dir ?? a.face, ahead = knock ? 0.9 : a.charge && dir !== null && !first ? 0.42 : sprint && dir !== null ? 0.98 : dir === null ? 0.4 : 0.46; let vx = (g.x + Math.sin(hd) * ahead - b.x) / tau, vz = (g.z + Math.cos(hd) * ahead - b.z) / tau; let v = Math.hypot(vx, vz) + 0.42 * tau, an = Math.atan2(vx, vz);
    // how clean is it? pace of the ball, height, body shape, a defender on your back, running flat out
    const hard = first ? 0.6 * smooth(7, 26, rel) + 0.2 * smooth(1.2, 2.8, Math.abs(angDiff(Math.atan2(b.x - a.x, b.z - a.z), a.face))) + 0.18 * smooth(0.3, 1.2, b.y) + 0.15 * this.pressure(a) + 0.12 * smooth(5, 8.5, Math.hypot(a.vx, a.vz)) : 0.05 + 0.1 * smooth(5, 9, Math.hypot(a.vx, a.vz));
    const loose = hard * lerp(1.15, 0.4, ctl); an += this.gauss() * (0.03 + loose * 0.75); v *= 1 + this.gauss() * (0.05 + loose * 0.4); vx = Math.sin(an) * v; vz = Math.cos(an) * v; if (first) { vx += b.vx * loose * 0.3; vz += b.vz * loose * 0.3; }
    if (dir === null && Math.hypot(vx, vz) < 0.5 && b.y < 0.3) vx = vz = 0;
    if (b.y > 0.5) kickBall(b, a.vx * 0.55 + vx * 0.4, 0.7, a.vz * 0.55 + vz * 0.4); else { const y = b.y; rollBall(b, vx, vz); b.y = y; }
    a.last = this.time; this.owner = a.id; this.lastTeam = a.team; this.receiver = null; this.pathAge = 9; this.events.push({ type: 'touch', by: a.id, kind: pl.kind, speed: first ? rel : v }); if (first) this.take(a.id);
  }
  take(id: number, any = false, by?: Seat): void { const a = this.actors[id]!; if (this.seatOf(id) || (a.keeper && !any)) return; const s = by ?? this.lead(a.team, a, true); if (!s) return; const o = this.actors[s.id]!; o.charge = null; o.order = null; s.id = id; const u = s.pad; Object.assign(a.held, { pass: u.pass, through: u.through, lob: u.lob, shoot: u.shoot }); this.events.push({ type: 'control', id }); }
  /** switch to the team-mate in a direction, seen from the player you have */
  switchTo(dir: number, s: Seat = this.seats[0]!): void { const o = this.actors[s.id]!; if (this.owner === s.id || this.holder === s.id) return; let b: Actor | null = null, c = 1.1; for (const m of this.actors) { if (!m.active || m.team !== s.team || m.keeper || this.seatOf(m.id)) continue; const e = Math.abs(angDiff(Math.atan2(m.x - o.x, m.z - o.z), dir)) + this.dist(m, o) * 0.012; if (e < c) { c = e; b = m; } } if (b) this.take(b.id, false, s); }
  /** who the switch button would pick: soonest to the ball, goal side first. Quick repeated presses go down the list. */
  nextUp(fresh?: boolean, s: Seat = this.seats[0]!): Actor | null { fresh ??= this.time - s.swAt > 0.9;
    const [bx, , bz] = this.at(0.3), g = -this.attack(s.team) * GOAL.X, bd = Math.hypot(bx - g, bz), skip = new Set([...(fresh ? [] : s.swList), ...this.seats.map((q) => q.id)]); let b: Actor | null = null, c = 1e9;
    for (const m of this.actors) { if (!m.active || m.team !== s.team || m.keeper || skip.has(m.id)) continue; const d = Math.hypot(m.x - bx, m.z - bz), e = d + (Math.hypot(m.x - g, m.z) > bd + 1 ? 4 : 0) + (m.down ? 12 : 0); if (e < c) { c = e; b = m; } } return b;
  }
  /** nearest useful team-mate, for the switch button */
  switchPlayer(s: Seat = this.seats[0]!): void { if (this.big) { if (this.owner === s.id || this.holder === s.id || this.set?.taker === s.id) return; const fresh = this.time - s.swAt > 0.9, n = this.nextUp(fresh, s); if (fresh) s.swList = []; s.swList.push(s.id); s.swAt = this.time; if (n) this.take(n.id, false, s); return; } const i = this.at(0.4), n = this.nearest(0, { x: i[0], z: i[2] }, this.controlled); if (n && this.owner !== this.controlled) this.take(n.id); }

  private strike(a: Actor, k: KickPlan): void {
    a.kick = null; const b = this.ball, sn = Math.sin(a.face), cs = Math.cos(a.face), ex = a.x + k.ox * cs + k.oz * sn, ez = a.z + k.oz * cs - k.ox * sn, miss = Math.hypot(b.x - ex, b.z - ez); const other = this.owner !== null && this.owner !== a.id;
    if (miss > 0.55 || other || this.holder !== null || this.dead) { a.follow = 0.25; a.off = 0.2; return; }
    const o = k.order, mine = !!this.seatOf(a.id); if (a.meant !== null && !this.ctl(a.id) && o.kind !== 'through' && o.kind !== 'lobthrough') o.aim = this.lookFor(a); const s = a.skill, side = this.attack(a.team), shot = isShot(o.kind), head = k.strike === 'header', vol = k.strike === 'volley', foot = k.act.foot; let q: Kick;
    if (shot) { const kind: ShotKind = head ? 'header' : vol && o.kind === 'shot' ? 'volley' : (o.kind as ShotKind); q = solveShot(kind, b, o.aim, o.power, side, SHOT_ASSIST[mine ? this.shotAssist : 'semi'], s.shooting, this.shotAssist === 'manual' && mine, this.set?.kind === 'free' ? 1.22 : 1); }
    else { q = this.passOf(a, o, o.aim ?? a.face, head); a.meant = null; if (k.strike === 'backheel') { const v = Math.hypot(q.vx, q.vz), f = Math.min(1, 13 / Math.max(v, 1)); q.vx *= f; q.vz *= f; q.wx *= f; q.wz *= f; } }
    const run = Math.hypot(a.vx, a.vz), st = strainOf({ twist: k.strike === 'backheel' ? 1.1 : angDiff(q.given, a.face), pressure: this.pressure(a), weak: !head && foot !== a.strong, weakSkill: s.weakFoot, incoming: k.incoming, run, height: head ? 0.35 : b.y, over: (o.kind === 'power' ? 0.12 : 0) + (shot ? 0.3 * smooth(0.88, 1, o.power) + (head ? 0 : shotRisk(o.power, Math.hypot(side * GOAL.X - b.x, b.z), q.kind as ShotKind)) : 0) + miss * 0.3 }), sd = spread(st, shot ? s.shooting : s.passing) * (shot ? 1.7 : 1);
    const e = this.gauss() * sd, c = Math.cos(e), n = Math.sin(e), vx = q.vx * c + q.vz * n, vz = q.vz * c - q.vx * n, lift = shot && !head ? this.gauss() * sd * 0.75 * Math.hypot(q.vx, q.vz) : 0, w = 1 - Math.abs(this.gauss()) * st * 0.12; kickBall(b, vx * w, q.vy * w + lift, vz * w, q.wx, q.wy, q.wz);
    const from = this.set?.kind ?? null; this.set = null; a.follow = shot ? 0.26 : 0.16; a.off = from ? 1.2 : 0.42; a.last = this.time; this.owner = null; this.lastTeam = a.team; this.pathAge = 9; this.predict(); this.lastKick = { by: a.id, shot, at: this.time, kick: q, from }; this.events.push({ type: 'kick', by: a.id, kick: q, speed: Math.hypot(b.vx, b.vy, b.vz), strike: k.strike });
    this.receiver = null; if (!shot) { let r = q.target; if (r === null) { let bt = 3.2; for (const m of this.actors) if (m.active && m.team === a.team && !m.keeper && m.id !== a.id) { const i = this.intercept(m); if (i.t < bt) { bt = i.t; r = m.id; } } } this.receiver = r; if (r !== null && isThrough(o.kind) && !head) this.actors[r]!.dash = { x: q.tx, z: q.tz, t: 0.35, gone: true }; const s = this.seatOf(a.id); if (s) { s.carry = Math.hypot(a.pad.mx, a.pad.mz) > 0.3 ? Math.atan2(a.pad.mx, a.pad.mz) : null; s.pull = 0; s.by = 0; } if (r !== null && s) this.take(r, false, s); }
  }

  // ---------- bodies ----------
  private bump(): void {
    const A = this.actors; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const a = A[i]!, b = A[j]!; if (!a.active || !b.active) continue; if (a.down || b.down || a.duel?.kind === 'slide' || b.duel?.kind === 'slide') continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d > 0.62 || d < 1e-5) continue; shoulders(this, a, b); const u = dx / d, w = dz / d, sa = a.skill.strength * (this.owner === a.id && a.pad.jockey ? 1.7 : 1), sb = b.skill.strength * (this.owner === b.id && b.pad.jockey ? 1.7 : 1), k = sb / (sa + sb), p = 0.62 - d; a.x -= u * p * k; a.z -= w * p * k; b.x += u * p * (1 - k); b.z += w * p * (1 - k); const rv = (b.vx - a.vx) * u + (b.vz - a.vz) * w; if (rv < 0) { a.vx += u * rv * k; a.vz += w * rv * k; b.vx -= u * rv * (1 - k); b.vz -= w * rv * (1 - k); } }
  }
  /** a struck ball that runs into somebody comes off them */
  private bodies(_dt: number): void {
    const b = this.ball; if (this.owner !== null || this.set || b.y > 1.85) return; for (const a of this.actors) { if (!a.active || a.off > 0 || a.kick || a.plan || a.dive || a.down || a.duel || (a.keeper && !this.dead)) continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d > 0.3 || d < 1e-5) continue; const u = dx / d, w = dz / d, vn = (b.vx - a.vx) * u + (b.vz - a.vz) * w; b.x = a.x + u * 0.3; b.z = a.z + w * 0.3; if (vn < 0) { b.vx -= 1.35 * vn * u; b.vz -= 1.35 * vn * w; b.wx = b.wy = b.wz = 0; this.pathAge = 9; this.events.push({ type: 'touch', by: a.id, kind: 'block', speed: -vn }); this.lastTeam = a.team; } }
  }

  // ---------- goalkeeper ----------
  /** commits to a save: hands get to the ball at time T if it is within reach */
  save(a: Actor, z: number, y: number, T: number): void {
    // straight shots are easy to read; the further the dive, the more a misjudgement shows
    const q = a.read, d0 = z - a.z, dz = d0 + (q ? q.err * clamp((Math.abs(d0) - 0.35) / 1.4, 0, 1.15) * lerp(1.1, 0.62, smooth(0.35, 1, T)) : 0), k = lerp(0.8, 1.12, clamp01((a.skill.keeping - 50) / 45)), reach = (1.2 + clamp((T - 0.1) * 6.2, 0, 1.95)) * k * (q?.spring ?? 1), side = Math.sign(dz) || 1, stay = Math.abs(dz) < 0.62; const go = clamp(Math.abs(dz), 0, reach); a.dive = { side, t: 0, T, reach: go, y: clamp(y, 0.15, 2.6 - Math.max(0, go - 1) * 0.35), z0: a.z, dz: stay ? dz : side * Math.max(0, go - 0.92), caught: false, done: false };
    const own = -this.attack(a.team); a.act = { id: ++ids, kind: stay ? (y < 0.6 ? 'scoop' : 'catch') : 'dive', foot: side * own > 0 ? 0 : 1, t: T, dir: a.face, x: a.x + Math.sin(a.face) * 0.35, y: a.dive.y, z: a.z + side * go };
  }
  private diveMove(a: Actor, dt: number): void {
    const d = a.dive!; d.t += dt; const stay = a.act?.kind !== 'dive' && Math.abs(d.reach) < 0.62, u = clamp01(d.t / Math.max(0.1, d.T)), end = stay ? 0.55 : 1.0; a.vx *= 1 - 6 * dt; a.x += a.vx * dt; const z = d.z0 + d.dz * smooth(0, 1, u) + (stay ? 0 : d.side * 0.35 * smooth(d.T, d.T + 0.45, d.t)); a.vz = (z - a.z) / dt; a.z = z;
    if (d.t > d.T + end) { a.vz = 0; a.vx = 0; a.dive = null; if (!stay) { a.stun = 1.15; a.act = { id: ++ids, kind: 'getup', foot: a.act?.foot ?? 0, t: 1.1, dir: a.face, x: a.x, y: 0, z: a.z }; } }
  }
  private keepers(): void {
    const b = this.ball; for (const a of this.actors) {
      if (!a.active || !a.keeper || this.dead || this.set) continue; const d = a.dive; if (!d && this.big && !this.inBox(a.team, b.x, b.z)) continue;
      if (d && !d.done) {
        const hz = a.z + d.side * Math.max(0, d.reach - Math.abs(a.z - d.z0)) * clamp01(d.t / d.T), near = Math.abs(b.x - a.x) < 0.45; const miss = Math.hypot(b.z - hz, (b.y - d.y) * 0.8); if (!near || miss > 0.46) continue;
        d.done = true; if (miss > 0.33 && !(this.big && this.rnd() < 0.6)) { // fingertips: takes some pace off and pushes it wider, which is not always enough
          b.vx *= 0.74; b.vy = b.vy * 0.7 + 0.8; b.vz += d.side * (1.2 + 2.2 * this.rnd()); b.wx = b.wy = b.wz = 0; a.off = 0.3; this.lastTeam = a.team; this.pathAge = 9; this.events.push({ type: 'touch', by: a.id, kind: 'tip', speed: 8 }); continue; }
         const v = Math.hypot(b.vx, b.vy, b.vz), hold = this.rnd() < clamp01(1.25 - v / 26 - d.reach * 0.22 - (miss > 0.33 ? 1 : 0)); this.lastTeam = a.team; this.owner = null;
        if (hold) { d.caught = true; this.holder = a.id; b.vx = b.vy = b.vz = 0; } else { const out = this.attack(a.team); kickBall(b, out * Math.abs(b.vx) * 0.22 + out * 1.5, 1.5 + Math.abs(b.vy) * 0.3 + (d.y > 1.6 ? 2.5 : 0), d.side * (3.5 + v * 0.16) + b.vz * 0.2); if (d.y > 1.9 && Math.abs(b.z) < 3) b.vx = -out * 3; }
        a.off = 0.5; this.receiver = null; this.pathAge = 9; this.events.push({ type: 'save', by: a.id, held: hold });
      } else if (!d && a.stun <= 0 && a.off <= 0 && this.owner === null && b.y < (this.big ? 2.35 : 1.5) && this.dist(a, b) < 0.75) { this.holder = a.id; this.lastTeam = a.team; this.receiver = null; this.events.push({ type: 'save', by: a.id, held: true }); }
      else if (!d && a.stun <= 0 && this.owner !== null && this.actors[this.owner]!.team !== a.team && b.y < 0.6 && this.dist(a, b) < 0.8 && this.dist(this.actors[this.owner]!, b) > 0.45 && !this.actors[this.owner]!.trick) { this.owner = null; this.holder = a.id; this.lastTeam = a.team; this.events.push({ type: 'save', by: a.id, held: true }); }
    }
  }
}
