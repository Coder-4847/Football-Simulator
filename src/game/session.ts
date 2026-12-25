import { clamp } from '../core/math';
import { EASY, NORMAL, trainingAI } from '../sim/ai';
import { GOAL } from '../sim/ball';
import { PRO, type Actor, type Skill, type World, type WorldEvent } from '../sim/world';

/** A training activity: sets out players, watches what happens and keeps score. No graphics in here, so it can be tested. */
export interface Note { text: string; sub?: string; tone?: 'good' | 'bad' }
export interface Result { score: number; lines: string[] }
export interface Session { readonly id: string; readonly name: string; /** seconds left, or null for no clock */ clock: number | null; big: string; small: string; /** team-mate to pass to, spots to aim for */ lit: number | null; rings: Array<{ y: number; z: number; r: number; hit: number }>; notes: Note[]; result: Result | null; start(w: World): void; step(w: World, dt: number, ev: WorldEvent[]): void }
export interface AttackOptions { mates: number; defenders: number; keeper: boolean }
const R = Math.PI / 2, S = (o: Partial<Skill>): Skill => ({ ...PRO, ...o });
export const SQUAD: Array<{ name: string; number: number; skill: Skill; home: [number, number] }> = [
  { name: 'Marquez', number: 10, skill: S({ pace: 90, acceleration: 88, agility: 87, passing: 88, shooting: 84, control: 90, weakFoot: 0.7 }), home: [24, 2] },
  { name: 'Okafor', number: 9, skill: S({ pace: 88, shooting: 89, passing: 74, strength: 84 }), home: [38, -2] },
  { name: 'Lindqvist', number: 7, skill: S({ pace: 92, acceleration: 91, control: 85, passing: 82, shooting: 78 }), home: [32, -19] },
  { name: 'Tanaka', number: 11, skill: S({ pace: 91, acceleration: 92, control: 87, passing: 84, shooting: 80 }), home: [32, 19] },
  { name: 'Duarte', number: 8, skill: S({ passing: 87, control: 85, shooting: 80 }), home: [18, -9] },
  { name: 'Brandt', number: 6, skill: S({ passing: 85, strength: 82 }), home: [16, 11] },
];
export const RIVALS: Array<{ name: string; number: number; home: [number, number] }> = [{ name: 'Varga', number: 4, home: [34, 1] }, { name: 'Costa', number: 5, home: [38, -7] }, { name: 'Hale', number: 2, home: [36, 10] }, { name: 'Ito', number: 3, home: [35, -16] }];
export const hero = (w: World, x: number, z: number, face: number): Actor => { const s = SQUAD[0]!; return w.add({ team: 0, x, z, face, name: s.name, number: s.number, skill: s.skill }); };
const guard = (w: World, skill = 78): Actor => w.add({ team: 1, x: GOAL.X - 1.2, z: 0, face: -R, keeper: true, name: 'Novak', number: 1, skill: S({ keeping: skill, agility: 84, acceleration: 84 }) });
abstract class Base { clock: number | null = null; big = ''; small = ''; lit: number | null = null; rings: Session['rings'] = []; notes: Note[] = []; result: Result | null = null; }

/** The whole pitch, a ball and nobody in the way. */
export class FreePlay extends Base implements Session {
  readonly id = 'free'; readonly name = 'Free training'; private t = 0;
  start(w: World): void { w.clear(); w.give(hero(w, 0, 0, R)); }
  step(w: World, dt: number, ev: WorldEvent[]): void { for (const e of ev) { if (e.type === 'goal') this.notes.push({ text: 'Goal', sub: `${Math.round(e.speed * 3.6)} km/h`, tone: 'good' }); if (e.type === 'goal' || e.type === 'out') this.t = e.type === 'goal' ? 2 : 1.1; } if (w.dead && (this.t -= dt) <= 0) { const a = w.me; w.put(a, clamp(a.x, -44, 44), clamp(a.z, -28, 28), a.face); w.give(a); } }
}

/** Your attack against defenders and a keeper. Each attack ends with a goal, a save, a loss or the ball going out. */
export class Attack extends Base implements Session {
  readonly id = 'attack'; readonly name = 'Attack v defence'; private wait = -1; private lost = 0; private held = 0; goals = 0; shots = 0; onTarget = 0; passes = 0; done = 0; private pending = false; private shotOut = false;
  constructor(readonly o: AttackOptions) { super(); }
  start(w: World): void {
    w.clear(); for (let i = 0; i <= this.o.mates; i++) { const s = SQUAD[i]!; w.add({ team: 0, x: s.home[0], z: s.home[1], face: R, name: s.name, number: s.number, skill: s.skill, home: { x: s.home[0], z: s.home[1] } }); }
    for (let i = 0; i < this.o.defenders; i++) { const s = RIVALS[i]!; w.add({ team: 1, x: s.home[0], z: s.home[1], face: -R, name: s.name, number: s.number, skill: S({ pace: 80, acceleration: 80, strength: 80, control: 74 }), home: { x: s.home[0], z: s.home[1] } }); }
    if (this.o.keeper) guard(w); w.ai = trainingAI(NORMAL); this.reset(w);
  }
  private reset(w: World): void { const flip = w.rand() < 0.5 ? -1 : 1; for (const a of w.actors) { if (a.keeper) w.put(a, GOAL.X - 1.2, 0, -R); else w.put(a, a.home.x + (w.rand() - 0.5) * 3 - (a.team === 0 ? 4 : 0), a.home.z * flip + (w.rand() - 0.5) * 3, a.team ? -R : R); } for (const a of w.actors) if (!a.keeper) a.home.z *= flip; w.give(w.actors[0]!); this.wait = -1; this.lost = this.held = 0; this.pending = this.shotOut = false; }
  private end(t: number, n?: Note): void { if (this.wait >= 0) return; this.wait = t; if (n) this.notes.push(n); }
  step(w: World, dt: number, ev: WorldEvent[]): void {
    for (const e of ev) {
      if (e.type === 'kick' && w.actors[e.by]!.team === 0) { if (w.lastKick?.shot) { this.shots++; this.shotOut = true; this.pending = false; } else { this.passes++; this.pending = true; } }
      else if (e.type === 'touch' && e.kind === 'first') { const a = w.actors[e.by]!; if (a.team === 0 && this.pending) this.done++; this.pending = false; this.shotOut = false; }
      else if (e.type === 'tackle') { this.pending = false; }
      else if (e.type === 'goal') { if (e.side > 0) { this.goals++; if (this.shotOut) this.onTarget++; const by = w.actors[e.by]; this.end(2.8, { text: 'Goal', sub: `${by?.name ?? ''} · ${Math.round(e.speed * 3.6)} km/h`, tone: 'good' }); } else this.end(2, { text: 'Own goal', tone: 'bad' }); }
      else if (e.type === 'save') { if (this.shotOut) { this.onTarget++; this.shotOut = false; this.notes.push({ text: 'Saved' }); } if (e.held) this.end(1.5); }
      else if (e.type === 'hit' && e.hit === 'post') this.notes.push({ text: 'Off the woodwork' });
      else if (e.type === 'out') this.end(1.3, { text: this.shotOut ? 'Wide' : 'Out of play' });
    }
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
  start(w: World): void { w.clear(); const P: Array<[number, number]> = [[-14, 0], [-1, -11], [13, -5], [12, 9], [-3, 13]]; P.forEach(([x, z], i) => { const s = SQUAD[i]!; w.add({ team: 0, x, z, face: Math.atan2(-x, -z), name: s.name, number: s.number, skill: s.skill, home: { x, z } }); }); w.ai = trainingAI(EASY, true); w.give(w.actors[0]!); this.pick(w); }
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
export interface Skillgame { id: string; name: string; blurb: string; make: () => Session; gold: number; silver: number; bronze: number }
export const GAMES: Skillgame[] = [
  { id: 'finishing', name: 'Finishing', blurb: 'Ten balls, one keeper. Corners are worth more.', make: () => new Finishing(), gold: 1600, silver: 1000, bronze: 450 },
  { id: 'passing', name: 'Passing', blurb: 'Find the lit team-mate for 45 seconds. Streaks pay.', make: () => new Passing(), gold: 700, silver: 450, bronze: 220 },
];
export const award = (g: Skillgame, s: number): 'gold' | 'silver' | 'bronze' | null => (s >= g.gold ? 'gold' : s >= g.silver ? 'silver' : s >= g.bronze ? 'bronze' : null);
