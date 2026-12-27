import { clamp } from '../core/math';
import { EASY, matchAI, NORMAL, passiveAI, RIVAL, trainingAI } from '../sim/ai';
import { GOAL } from '../sim/ball';
import { celebrate, CELEBRATIONS } from '../sim/duels';
import { FIELD } from '../sim/player';
import { TRICKS } from '../sim/tricks';
import { PRO, type Actor, type Skill, type World, type WorldEvent } from '../sim/world';

/** A training activity: sets out players, watches what happens and keeps score. No graphics in here, so it can be tested. */
export interface Note { text: string; sub?: string; tone?: 'good' | 'bad' }
export interface Result { score: number; lines: string[] }
export interface Session { readonly id: string; readonly name: string; /** seconds left, or null for no clock */ clock: number | null; big: string; small: string; /** team-mate to pass to, spots to aim for */ lit: number | null; rings: Array<{ y: number; z: number; r: number; hit: number }>; notes: Note[]; result: Result | null; /** goals for each side, in a game */ score2?: [number, number]; lesson?: Lesson; start(w: World): void; step(w: World, dt: number, ev: WorldEvent[]): void }
/** what the skill practice area is showing */
export interface Lesson { i: number; right: boolean; left: boolean; tone: 'ok' | 'no' | '' }
export interface AttackOptions { mates: number; defenders: number; keeper: boolean }
const R = Math.PI / 2, S = (o: Partial<Skill>): Skill => ({ ...PRO, ...o });
export const SQUAD: Array<{ name: string; number: number; stars: number; skill: Skill; home: [number, number] }> = [
  { name: 'Marquez', number: 10, stars: 5, skill: S({ pace: 90, acceleration: 88, agility: 87, passing: 88, shooting: 84, control: 90, weakFoot: 0.7 }), home: [24, 2] },
  { name: 'Okafor', number: 9, stars: 3, skill: S({ pace: 88, shooting: 89, passing: 74, strength: 84 }), home: [38, -2] },
  { name: 'Lindqvist', number: 7, stars: 4, skill: S({ pace: 92, acceleration: 91, control: 85, passing: 82, shooting: 78 }), home: [32, -19] },
  { name: 'Tanaka', number: 11, stars: 5, skill: S({ pace: 91, acceleration: 92, control: 87, passing: 84, shooting: 80 }), home: [32, 19] },
  { name: 'Duarte', number: 8, stars: 4, skill: S({ passing: 87, control: 85, shooting: 80 }), home: [18, -9] },
  { name: 'Brandt', number: 6, stars: 2, skill: S({ passing: 85, strength: 82 }), home: [16, 11] },
];
export const RIVALS: Array<{ name: string; number: number; home: [number, number] }> = [{ name: 'Varga', number: 4, home: [34, 1] }, { name: 'Costa', number: 5, home: [38, -7] }, { name: 'Hale', number: 2, home: [36, 10] }, { name: 'Ito', number: 3, home: [35, -16] }];
const RIVAL_SKILL = (i: number): Skill => S({ pace: 80 + i * 2, acceleration: 80, agility: 82, passing: 78, shooting: 74, control: 80, strength: 80 - i * 2 });
export const hero = (w: World, x: number, z: number, face: number): Actor => { const s = SQUAD[0]!; return w.add({ team: 0, x, z, face, name: s.name, number: s.number, skill: s.skill, stars: s.stars }); };
const guard = (w: World, skill = 78): Actor => w.add({ team: 1, x: GOAL.X - 1.2, z: 0, face: -R, keeper: true, name: 'Novak', number: 1, skill: S({ keeping: skill, agility: 84, acceleration: 84 }) });
export abstract class Base { clock: number | null = null; big = ''; small = ''; lit: number | null = null; rings: Session['rings'] = []; notes: Note[] = []; result: Result | null = null;
  private wait0 = -1;
  /** after a goal: the scorer picks a celebration with a kick button, or gets one at random */
  protected cheer(w: World, dt: number, goal: WorldEvent | null): void {
    if (goal && goal.type === 'goal') { const team = goal.side === w.attack(0) ? 0 : 1, by = w.actors[goal.by], a = by && by.team === team && !by.keeper ? by : w.nearest(team as 0 | 1, w.ball); if (!a) return; w.party = a.id; for (const q of w.actors) q.run = 0; w.take(a.id); this.wait0 = 0.95; }
    if (this.wait0 < 0 || w.party === null) return; this.wait0 -= dt; const a = w.actors[w.party]!, u = (w.ctl(a.id) ?? w.lead(a.team) ?? w.seats[0]!).pad, mine = w.human(a.team); if (mine && this.wait0 > 0.75) return; const n = !mine ? (this.wait0 < 0.3 ? 6 + Math.floor(w.rand() * 3) : -1) : u.pass ? 0 : u.shoot ? 3 : u.lob ? 7 : u.through ? 5 : this.wait0 < 0 ? Math.floor(w.rand() * CELEBRATIONS) : -1; if (n >= 0) { if (!a.dive && !a.down) celebrate(w, a, n); this.wait0 = -1; }
  }
}

/** The whole pitch, a ball and nobody in the way. */
export class FreePlay extends Base implements Session {
  readonly id = 'free'; readonly name = 'Free training'; private t = 0;
  start(w: World): void { w.clear(); w.give(hero(w, 0, 0, R)); }
  step(w: World, dt: number, ev: WorldEvent[]): void { for (const e of ev) { if (e.type === 'goal') this.notes.push({ text: 'Goal', sub: `${Math.round(e.speed * 3.6)} km/h`, tone: 'good' }); if (e.type === 'goal' || e.type === 'out') this.t = e.type === 'goal' ? 3.8 : 1.1; } this.cheer(w, dt, ev.find((e) => e.type === 'goal') ?? null); if (w.dead && (this.t -= dt) <= 0) { const a = w.me; w.put(a, clamp(a.x, -44, 44), clamp(a.z, -28, 28), a.face); w.give(a); } }
}

/** Your attack against defenders and a keeper. Each attack ends with a goal, a save, a loss or the ball going out. */
export class Attack extends Base implements Session {
  readonly id = 'attack'; readonly name = 'Attack v defence'; private wait = -1; private lost = 0; goals = 0; shots = 0; onTarget = 0; passes = 0; done = 0; private pending = false; private shotOut = false;
  constructor(readonly o: AttackOptions) { super(); }
  start(w: World): void {
    w.clear(); for (let i = 0; i <= this.o.mates; i++) { const s = SQUAD[i]!; w.add({ team: 0, x: s.home[0], z: s.home[1], face: R, name: s.name, number: s.number, stars: s.stars, skill: s.skill, home: { x: s.home[0], z: s.home[1] } }); }
    for (let i = 0; i < this.o.defenders; i++) { const s = RIVALS[i]!; w.add({ team: 1, x: s.home[0], z: s.home[1], face: -R, name: s.name, number: s.number, skill: S({ pace: 80, acceleration: 80, strength: 80, control: 74 }), home: { x: s.home[0], z: s.home[1] } }); }
    if (this.o.keeper) guard(w); w.ai = trainingAI(NORMAL); this.reset(w);
  }
  private reset(w: World): void { const flip = w.rand() < 0.5 ? -1 : 1; for (const a of w.actors) { if (a.keeper) w.put(a, GOAL.X - 1.2, 0, -R); else w.put(a, a.home.x + (w.rand() - 0.5) * 3 - (a.team === 0 ? 4 : 0), a.home.z * flip + (w.rand() - 0.5) * 3, a.team ? -R : R); } for (const a of w.actors) if (!a.keeper) a.home.z *= flip; w.give(w.actors[0]!); this.wait = -1; this.lost = 0; this.pending = this.shotOut = false; }
  private end(t: number, n?: Note): void { if (this.wait >= 0) return; this.wait = t; if (n) this.notes.push(n); }
  step(w: World, dt: number, ev: WorldEvent[]): void {
    for (const e of ev) {
      if (e.type === 'kick' && w.actors[e.by]!.team === 0) { if (w.lastKick?.shot) { this.shots++; this.shotOut = true; this.pending = false; } else { this.passes++; this.pending = true; } }
      else if (e.type === 'touch' && e.kind === 'first') { const a = w.actors[e.by]!; if (a.team === 0 && this.pending) this.done++; this.pending = false; this.shotOut = false; }
      else if (e.type === 'tackle') { this.pending = false; }
      else if (e.type === 'goal') { if (e.side > 0) { this.goals++; if (this.shotOut) this.onTarget++; const by = w.actors[e.by]; this.end(4, { text: 'Goal', sub: `${by ? `${by.name} · ` : ''}${Math.round(e.speed * 3.6)} km/h`, tone: 'good' }); } else this.end(2, { text: 'Own goal', tone: 'bad' }); }
      else if (e.type === 'save') { if (this.shotOut) { this.onTarget++; this.shotOut = false; this.notes.push({ text: 'Saved' }); } if (e.held) this.end(1.5); }
      else if (e.type === 'hit' && e.hit === 'post') this.notes.push({ text: 'Off the woodwork' });
      else if (e.type === 'out') this.end(1.3, { text: this.shotOut ? 'Wide' : 'Out of play' });
    }
    for (const e of ev) if (e.type === 'foul' && this.wait < 0) { const m = w.actors[e.by]!.team === 0; this.notes.push({ text: 'Foul', sub: m ? undefined : 'Another go', tone: 'bad' }); this.end(1.5); } this.cheer(w, dt, ev.find((e) => e.type === 'goal') ?? null);
    const o = w.owner !== null ? w.actors[w.owner]! : null; this.lost = o && o.team === 1 ? this.lost + dt : 0; if (this.lost > 1.6) this.end(0.7, { text: 'Possession lost', tone: 'bad' });
    if (this.wait >= 0 && (this.wait -= dt) < 0) this.reset(w);
    this.big = String(this.goals); this.small = `Shots <b>${this.shots}</b> · on target <b>${this.onTarget}</b><br>Passes <b>${this.done}/${this.passes}</b>`;
  }
}

/** Ten balls from around the box. Goals score, corners score more. */
export class Finishing extends Base implements Session {
  readonly id = 'finishing'; readonly name = 'Finishing'; ball = 0; score = 0; private wait = -1; private kicked = false; private t = 0; static readonly BALLS = 10; private streak = 0;
  private spots: Array<[number, number]> = [[34, 0], [36, -7], [36, 8], [31, 4], [38, -12], [33, -4], [39, 11], [30, -8], [35, 3], [28, 0]];
  start(w: World): void { w.clear(); hero(w, 30, 0, R); guard(w, 72); w.ai = trainingAI(EASY); this.rings = [[0.55, -2.95], [0.55, 2.95], [1.85, -2.95], [1.85, 2.95]].map(([y, z]) => ({ y: y!, z: z!, r: 0.62, hit: 0 })); this.next(w); }
  private next(w: World): void {
    if (this.ball >= Finishing.BALLS) { this.result = { score: this.score, lines: [`${this.ball} balls`] }; return; }
    const [x, z] = this.spots[this.ball]!, a = w.actors[0]!; this.ball++; this.wait = -1; this.kicked = false; this.t = 0; const face = Math.atan2(GOAL.X - x, -z); w.put(w.actors[1]!, GOAL.X - 1.2, 0, -R);
    // even balls arrive as a pass, for a first-time finish or a touch and shot
    if (this.ball % 2 === 0) { const s = z > 0 ? -1 : 1; w.put(a, x, z, face); w.drop(x + 3, z + s * 15, -2.2, -s * 11.5); w.controlled = 0; w.receiver = 0; } else { w.put(a, x - 5, z, face); w.give(a); }
  }
  step(w: World, dt: number, ev: WorldEvent[]): void {
    this.t += dt; for (const r of this.rings) r.hit = Math.max(0, r.hit - dt);
    for (const e of ev) {
      if (e.type === 'kick' && w.lastKick?.shot) this.kicked = true;
      if (this.wait >= 0) continue;
      if (e.type === 'goal') { const r = this.rings.find((q) => Math.hypot(q.y - w.ball.y, q.z - w.ball.z) < q.r); this.streak++; const p = (r ? 250 : 100) + (this.streak > 2 ? 50 : 0); if (r) r.hit = 1; this.score += p; this.wait = 1.5; this.notes.push({ text: `+${p}`, sub: r ? 'Corner' : `${Math.round(e.speed * 3.6)} km/h`, tone: 'good' }); }
      else if (e.type === 'out' || (e.type === 'save' && e.held)) { this.streak = 0; this.wait = 0.9; this.notes.push({ text: e.type === 'out' ? (this.kicked ? 'Wide' : 'Out') : 'Saved', tone: 'bad' }); }
      else if (e.type === 'save') { this.notes.push({ text: 'Parried' }); this.t = Math.max(this.t, 6); }
    }
    if (this.wait < 0 && this.t > 9) { this.streak = 0; this.wait = 0.4; this.notes.push({ text: this.kicked ? 'Kept out' : 'Too slow', tone: 'bad' }); } if (this.wait >= 0 && (this.wait -= dt) < 0) this.next(w);
    this.big = String(this.score); this.small = `Ball <b>${Math.min(this.ball, Finishing.BALLS)}/${Finishing.BALLS}</b><br>Goal <b>100</b> · corner <b>250</b>`;
  }
}

/** Find the lit team-mate. Quick, clean passes build a streak. */
export class Passing extends Base implements Session {
  readonly id = 'passing'; readonly name = 'Passing'; score = 0; private streak = 0; private from = 0; private t = 0; override clock: number | null = 45;
  start(w: World): void { w.clear(); const P: Array<[number, number]> = [[-14, 0], [-1, -11], [13, -5], [12, 9], [-3, 13]]; P.forEach(([x, z], i) => { const s = SQUAD[i]!; w.add({ team: 0, x, z, face: Math.atan2(-x, -z), name: s.name, number: s.number, stars: s.stars, skill: s.skill, home: { x, z } }); }); w.ai = trainingAI(EASY, true); w.give(w.actors[0]!); this.pick(w); }
  private pick(w: World): void { this.from = w.controlled; let n = this.from; while (n === this.from || n === this.lit) n = Math.floor(w.rand() * w.actors.length); this.lit = n; this.t = 0; }
  step(w: World, dt: number, ev: WorldEvent[]): void {
    this.t += dt; this.clock = Math.max(0, this.clock! - dt);
    for (const e of ev) {
      if (e.type === 'touch' && e.kind === 'first' && e.by !== this.from) { if (e.by === this.lit) { this.streak++; const p = 10 * Math.min(5, this.streak) + (this.t < 2.2 ? 10 : 0); this.score += p; this.notes.push({ text: `+${p}`, sub: this.streak > 1 ? `${this.streak} in a row` : undefined, tone: 'good' }); } else { this.streak = 0; this.notes.push({ text: 'Wrong player', tone: 'bad' }); } this.pick(w); }
      if (e.type === 'goal' || e.type === 'out') { this.streak = 0; w.give(w.me); }
    }
    // a pass that dies or runs away comes back
    const b = w.ball; if (w.owner === null && (Math.abs(b.x) > 34 || Math.abs(b.z) > 28 || (Math.hypot(b.vx, b.vz) < 0.1 && b.y < 0.2 && this.t > 5))) { this.streak = 0; const a = w.me; w.put(a, a.home.x, a.home.z, Math.atan2(-a.home.x, -a.home.z)); w.give(a); this.from = w.controlled; this.t = 0; this.notes.push({ text: 'Overhit', tone: 'bad' }); }
    if (this.clock === 0) this.result = { score: this.score, lines: [] }; this.big = String(this.score); this.small = `Streak <b>${this.streak}</b><br>Time <b>${Math.ceil(this.clock!)}</b>`;
  }
}
/** One against one or three against three, keepers in goal, on a small pitch. */
export class SmallSided extends Base implements Session {
  readonly id: string; readonly name: string; override clock: number | null; score2: [number, number] = [0, 0]; shots: [number, number] = [0, 0]; tackles = 0; skills = 0; fouls = 0; restarts: Record<string, number> = {}; private wait = 0; private next: (() => void) | null = null; private idle = 0;
  constructor(readonly n: 1 | 3, readonly length = 180) { super(); this.id = `sided${n}`; this.name = n === 1 ? '1 v 1' : '3 v 3'; this.clock = length; }
  start(w: World): void {
    w.clear(true); w.flow = true; const H: Array<[number, number]> = this.n === 1 ? [[-4, 0]] : [[-3, 0], [-9, -6], [-9, 6]];
    H.forEach(([x, z], i) => { const s = SQUAD[[0, 2, 3][i]!]!; w.add({ team: 0, x, z, face: R, name: s.name, number: s.number, stars: s.stars, skill: s.skill, home: { x, z } }); }); H.forEach(([x, z], i) => { const s = RIVALS[i]!; w.add({ team: 1, x: -x, z: -z, face: -R, name: s.name, number: s.number, stars: 4 - i, skill: RIVAL_SKILL(i), home: { x: -x, z: -z } }); });
    for (const t of [0, 1] as const) w.add({ team: t, x: (t ? 1 : -1) * (GOAL.X - 1), z: 0, face: t ? -R : R, keeper: true, name: t ? 'Novak' : 'Reyes', number: 1, skill: S({ keeping: 77, agility: 84, acceleration: 84 }) }); w.ai = matchAI(RIVAL); this.kickoff(w, 0);
  }
  private field(w: World, t: number): Actor[] { return w.actors.filter((a) => a.team === t && !a.keeper); }
  /** everyone back to a sensible shape around the ball, opponents out of the way */
  private shape(w: World, x: number, z: number, team: 0 | 1, taker: Actor | null, room: number): void {
    for (const a of w.actors) { if (a === taker) continue; const d = w.attack(a.team); if (a.keeper) { w.put(a, -d * (GOAL.X - 1), 0, Math.atan2(d, 0)); continue; } let px = clamp(a.home.x * 0.7 + x * 0.6 + (a.team === team ? 0 : -d * 1.5), 3 - FIELD.X, FIELD.X - 3), pz = clamp(a.home.z * 0.8 + z * 0.4, 1.5 - FIELD.Z, FIELD.Z - 1.5); const q = Math.hypot(px - x, pz - z) || 1, need = a.team === team ? 3.5 : room; if (q < need) { px = clamp(x + ((px - x) / q) * need - (Math.abs(px - x) < 0.1 ? d * need : 0), 2 - FIELD.X, FIELD.X - 2); pz = clamp(z + ((pz - z) / q) * need - Math.sign(z) * (Math.abs(z) > FIELD.Z - 3 ? 1.5 : 0), 1 - FIELD.Z, FIELD.Z - 1); } w.put(a, px, pz, Math.atan2(x - px, z - pz)); }
  }
  private kickoff(w: World, team: 0 | 1): void { for (const a of w.actors) { const d = w.attack(a.team); if (a.keeper) w.put(a, -d * (GOAL.X - 1), 0, d * R); else w.put(a, a.home.x, a.home.z, d * R); } const k = this.field(w, team)[0]!; w.put(k, -w.attack(team) * 0.5, 0, w.attack(team) * R); if (team === 1) w.controlled = this.field(w, 0)[0]!.id; w.give(k); this.count('kick-off'); }
  private count(k: string): void { this.restarts[k] = (this.restarts[k] ?? 0) + 1; this.idle = 0; }
  private later(t: number, f: () => void, n?: Note): void { if (this.next) return; this.wait = t; this.next = f; if (n) this.notes.push(n); }
  private spot(w: World, team: 0 | 1, x: number, z: number, room: number, face: number, near = true): Actor { const l = this.field(w, team).sort((p, q) => (near ? w.dist(p, { x, z }) - w.dist(q, { x, z }) : 0)), a = l[0]!; this.shape(w, x, z, team, a, room); w.put(a, x - Math.sin(face) * 0.45, z - Math.cos(face) * 0.45, face); if (team === 1) w.take(w.nearest(0, { x, z })!.id); return a; }
  private out(w: World): void {
    const b = w.ball, side = Math.sign(b.x) || 1, team = (w.lastTeam ? 0 : 1) as 0 | 1, x = b.x, z = b.z; if (Math.abs(x) > FIELD.X + 0.05) {
      const att = side > 0 ? 0 : 1; if (w.lastTeam === att) this.later(1, () => { const k = w.actors.find((a) => a.keeper && a.team !== att)!; this.shape(w, side * (FIELD.X - 4), 0, k.team, null, 5); w.put(k, side * (GOAL.X - 1.6), 0, -side * R); w.hand(k); w.take(w.nearest(0, k)!.id); this.count('goal kick'); }, { text: 'Goal kick' });
      else this.later(1, () => { const s = Math.sign(z) || 1, cx = side * (FIELD.X - 0.3), cz = s * (FIELD.Z - 0.3); w.give(this.spot(w, att, cx, cz, 5, Math.atan2(-side * 0.9, -s))); this.count('corner'); }, { text: 'Corner' }); return; }
    const s = Math.sign(z), tx = clamp(x, 1.5 - FIELD.X, FIELD.X - 1.5); if (this.n === 1) this.later(0.9, () => { w.give(this.spot(w, team, tx, s * (FIELD.Z - 0.5), 4, w.attack(team) * R)); this.count('kick-in'); }, { text: 'Kick-in' });
    else this.later(0.9, () => { const a = this.spot(w, team, tx, s * (FIELD.Z + 0.25), 4, s > 0 ? Math.PI : 0); w.put(a, tx, s * (FIELD.Z + 0.25), s > 0 ? Math.PI : 0); w.hand(a); this.count('throw-in'); }, { text: 'Throw-in' });
  }
  step(w: World, dt: number, ev: WorldEvent[]): void {
    if (this.result) return; if (!w.dead) this.clock = Math.max(0, this.clock! - dt); const T = (id: number): 0 | 1 => w.actors[id]!.team;
    for (const e of ev) {
      if (e.type === 'kick' && w.lastKick?.shot) this.shots[T(e.by)]++; else if (e.type === 'tackle' && T(e.by) === 0) this.tackles++; else if (e.type === 'trick' && e.done && T(e.by) === 0) this.skills++; else if (e.type === 'save' && w.lastKick?.shot && T(e.by) !== T(w.lastKick.by)) this.notes.push({ text: e.held ? 'Saved' : 'Parried' });
      else if (e.type === 'goal') { const t = e.side > 0 ? 0 : 1; this.score2[t]++; this.next = null; const by = w.actors[e.by]; this.later(4.4, () => this.kickoff(w, t ? 0 : 1), { text: by && by.team !== t ? 'Own goal' : 'Goal', sub: `${by ? `${by.name} · ` : ''}${this.score2[0]}–${this.score2[1]}`, tone: t ? 'bad' : 'good' }); }
      else if (e.type === 'out') this.out(w); else if (e.type === 'hit' && e.hit === 'post') this.notes.push({ text: 'Off the woodwork' });
      else if (e.type === 'foul' && !w.dead && !this.next) { this.fouls++; w.dead = true; w.owner = null; const t = T(e.on), x = clamp(e.x, 3 - FIELD.X, FIELD.X - 3), z = clamp(e.z, 1 - FIELD.Z, FIELD.Z - 1); this.later(1.7, () => { w.give(this.spot(w, t, x, z, 4.5, Math.atan2(w.attack(t) * GOAL.X - x, -z))); this.count('free kick'); }, { text: 'Free kick', sub: `Foul by ${w.actors[e.by]!.name}`, tone: t ? 'bad' : 'good' }); }
    }
    this.cheer(w, dt, ev.find((e) => e.type === 'goal') ?? null);
    if (this.next && (this.wait -= dt) <= 0) { const f = this.next; this.next = null; f(); }
    // your throw, your time, but not all day
    if (w.holder !== null && !w.actors[w.holder]!.keeper && T(w.holder) === 0 && (this.idle += dt) > 7) { this.idle = 0; w.throwBy(w.actors[w.holder]!, w.actors[w.holder]!.face, 0.3); }
    // a ball nobody can win any more
    if (!w.dead && w.owner === null && w.holder === null && Math.hypot(w.ball.vx, w.ball.vz) < 0.2) { this.idle += dt; if (this.idle > 6) { this.idle = 0; w.give(w.me); } } else if (w.holder === null) this.idle = 0;
    if (this.clock === 0 && !(w.dead && this.next && w.party !== null)) { const [a, b] = this.score2; this.result = { score: a, lines: [a > b ? 'You win' : a < b ? 'You lose' : 'All square', `Shots ${this.shots[0]} – ${this.shots[1]}`, `Tackles won ${this.tackles}`, `Skill moves ${this.skills}`] }; }
  }
}

/** Every skill move, one at a time, against somebody who only stands there. */
export class School extends Base implements Session {
  readonly id = 'school'; readonly name = 'Skill school'; lesson: Lesson = { i: 0, right: false, left: false, tone: '' }; private t = -1; private lost = 0; /** moves learned: bit 1 right, bit 2 left */ constructor(readonly known: Record<string, number>, first?: number) { super(); const i = first ?? TRICKS.findIndex((t) => (known[t.id] ?? 0) < 3); this.show(Math.max(0, i)); }
  show(i: number): void { const n = TRICKS.length, k = ((i % n) + n) % n, b = this.known[TRICKS[k]!.id] ?? 0; this.lesson = { i: k, right: !!(b & 1), left: !!(b & 2), tone: '' }; this.t = -1; }
  start(w: World): void { w.clear(); const a = hero(w, -6, 0, R), s = RIVALS[0]!; w.add({ team: 1, x: 0, z: 0, face: -R, name: s.name, number: s.number, skill: RIVAL_SKILL(0), passive: true }); w.ai = passiveAI; w.give(a); }
  step(w: World, dt: number, ev: WorldEvent[]): void {
    const l = this.lesson, d = TRICKS[l.i]!; this.cheer(w, dt, ev.find((e) => e.type === 'goal') ?? null); for (const e of ev) {
      if (e.type === 'trick' && e.done && e.by === 0) { if (e.id === d.id) { if (e.side > 0) l.right = true; else l.left = true; l.tone = 'ok'; const was = this.known[d.id] ?? 0; this.known[d.id] = was | (e.side > 0 ? 1 : 2); this.notes.push({ text: l.right && l.left ? 'Both feet' : e.side > 0 ? 'Right foot' : 'Left foot', sub: d.name, tone: 'good' }); if (l.right && l.left && was < 3) this.t = 1.5; } else { const o = TRICKS.find((t) => t.id === e.id)!; l.tone = 'no'; this.notes.push({ text: o.name }); } }
      if (e.type === 'out' || e.type === 'goal') this.lost = e.type === 'goal' ? -2.6 : 0.4;
    }
    if (this.t > 0 && (this.t -= dt) <= 0) this.show(l.i + 1); const a = w.actors[0]!; if (w.owner !== 0 || w.dead) this.lost += dt; else this.lost = 0;
    if (this.lost > 1.4 && (w.dead || w.owner === 1 || Math.hypot(w.ball.vx, w.ball.vz) < 0.4 || w.dist(a, w.ball) > 12)) { this.lost = 0; if (a.show) a.show = null; w.put(a, clamp(a.x, -34, 34), clamp(a.z, -22, 22), a.face); w.give(a); }
    this.big = String(Object.values(this.known).reduce((n, b) => n + (b & 1) + ((b >> 1) & 1), 0)); this.small = `of ${TRICKS.length * 2}, both feet`;
  }
}
/** Ten runs at a back line. Pick the moment and the space, not the man. */
export class Behind extends Base implements Session {
  readonly id = 'behind'; readonly name = 'In behind'; ball = 0; score = 0; private wait = -1; private t = 0; private got = false; private edge = 99; private streak = 0; static readonly BALLS = 10;
  start(w: World): void {
    w.clear(); w.laws = true; hero(w, 14, 0, R); for (const [i, z] of [[1, -7], [2, 9]] as const) { const s = SQUAD[i]!; w.add({ team: 0, x: 28, z, face: R, name: s.name, number: s.number, stars: s.stars, skill: s.skill, home: { x: 28, z } }); }
    RIVALS.slice(0, 3).forEach((s) => w.add({ team: 1, x: 31, z: s.home[1], face: -R, name: s.name, number: s.number, skill: S({ pace: 80, acceleration: 80 }), home: { x: 31, z: s.home[1] } })); guard(w, 74); w.ai = trainingAI(EASY, true); this.next(w);
  }
  private next(w: World): void {
    if (this.ball >= Behind.BALLS) { this.result = { score: this.score, lines: [] }; return; } this.ball++; this.wait = -1; this.t = 0; this.got = false; const r = (n: number): number => (w.rand() - 0.5) * n, s = w.rand() < 0.5 ? -1 : 1, x = 30 + r(5); w.controlled = 0; w.put(w.actors[0]!, x - 17 + r(4), s * (2 + r(12)), R);
    /* one runner has room, the other is covered */ const c = w.rand() < 0.5 ? -1 : 1; [[-8, 1], [8, 2]].forEach(([z, i]) => { const a = w.actors[i!]!; w.put(a, x - 1.2 + r(1), s * z! + r(3), R); a.home = { x: a.x, z: a.z }; }); [[c * 1, 3], [c * 9, 4], [c * -15, 5]].forEach(([z, i]) => { const a = w.actors[i!]!; w.put(a, x + r(0.6), s * z! + r(3), -R); a.home = { x: a.x, z: a.z }; }); w.put(w.actors[6]!, GOAL.X - 2, 0, -R); w.give(w.actors[0]!);
  }
  private over(t: number, text: string, sub?: string): void { this.streak = 0; this.wait = t; this.notes.push({ text, sub, tone: 'bad' }); }
  step(w: World, dt: number, ev: WorldEvent[]): void {
    this.t += dt; for (const e of ev) {
      if (this.wait >= 0) break; if (e.type === 'kick') this.edge = w.line(0);
      if (e.type === 'kick' && !w.lastKick?.shot && w.receiver !== null && w.actors[w.receiver]!.x > w.line(0) + 0.12) this.over(1.1, 'Offside', 'They went too early');
      else if (e.type === 'touch' && e.kind === 'first' && e.by < 3 && e.by > 0 && !this.got) { const a = w.actors[e.by]!, v = Math.hypot(a.vx, a.vz), past = a.x > this.edge + 1; this.got = true; if (past) { this.streak++; const p = 100 + (v > 5.5 ? 50 : 0) + (this.streak > 2 ? 50 : 0); this.score += p; this.notes.push({ text: `+${p}`, sub: v > 5.5 ? 'In stride' : 'In behind', tone: 'good' }); } else this.notes.push({ text: 'To feet', sub: 'Aim for the grass beyond them' }); }
      else if (e.type === 'goal') { this.score += 100; this.wait = 1.3; this.notes.push({ text: '+100', sub: 'Goal', tone: 'good' }); }
      else if (e.type === 'out') { if (this.got) this.wait = 0.8; else this.over(0.9, 'Out'); } else if ((e.type === 'save' && e.held) || (e.type === 'touch' && w.actors[e.by]!.team === 1 && w.owner === e.by)) { if (this.got) this.wait = 0.9; else this.over(0.9, e.type === 'save' ? 'Keeper got there first' : 'Cut out'); }
    }
    if (this.wait < 0 && this.t > (this.got ? 14 : 9)) { if (this.got) this.wait = 0.3; else this.over(0.5, 'Too slow'); } if (this.wait >= 0 && (this.wait -= dt) < 0) this.next(w);
    this.big = String(this.score); this.small = `Ball <b>${Math.min(this.ball, Behind.BALLS)}/${Behind.BALLS}</b><br>Behind <b>100</b> · goal <b>+100</b>`;
  }
}
export interface Skillgame { id: string; name: string; blurb: string; make: () => Session; gold: number; silver: number; bronze: number }
export const GAMES: Skillgame[] = [
  { id: 'finishing', name: 'Finishing', blurb: 'Ten balls, one keeper. Corners are worth more.', make: () => new Finishing(), gold: 1600, silver: 1000, bronze: 450 },
  { id: 'passing', name: 'Passing', blurb: 'Find the lit team-mate for 45 seconds. Streaks pay.', make: () => new Passing(), gold: 900, silver: 600, bronze: 300 },
  { id: 'behind', name: 'In behind', blurb: 'Ten through balls past a back line. One runner is free, one is not.', make: () => new Behind(), gold: 2200, silver: 1600, bronze: 900 },
];
export const award = (g: Skillgame, s: number): 'gold' | 'silver' | 'bronze' | null => (s >= g.gold ? 'gold' : s >= g.silver ? 'silver' : s >= g.bronze ? 'bronze' : null);
