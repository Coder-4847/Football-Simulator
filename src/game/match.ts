import { angDiff, clamp, clamp01, lerp } from '../core/math';
import { Brain, LEVELS, offsideLine, xg, type Side } from '../sim/brain';
import { celebrate, despair } from '../sim/duels';
import { FORMATIONS, misfit } from '../sim/formation';
import { GOAL } from '../sim/ball';
import { FIELD, JOG } from '../sim/player';
import type { Actor, Seat, SetKind, World, WorldEvent } from '../sim/world';
import { Base, type Session } from './session';
import { lineFor, teamOf, type Player, type Team } from './teams';
import type { Club } from './clubs';

export interface MatchOptions { home: Club; away: Club; /** our shape */ formation?: string; /** 0 to 4 */ level: number; /** real minutes in a half */ half: number; /** computer against computer */ robots?: boolean; /** level of our side when the computer plays it */ ownLevel?: number; /** a second person: on the other side, or on ours */ duo?: 'versus' | 'coop'; /** cup tie: extra time and penalties if level */ knockout?: boolean; /** the other side's formation */ shape2?: string; /** chosen elevens, by club and shape */ elevens?: Record<string, number[]> }
/** where each period starts on the big clock and how long it lasts */
const FROM = [0, 0, 45, 90, 105, 120], SPAN = [0, 45, 45, 15, 15, 0];
export type Period = 1 | 2 | 3 | 4 | 5;
export interface Stats { shots: number; target: number; goals: number; passes: number; good: number; corners: number; fouls: number; offsides: number; yellow: number; red: number; tackles: number; saves: number; time: number; xg: number; subs: number }
export interface Moment { min: string; team: 0 | 1; kind: 'goal' | 'own' | 'pen' | 'yellow' | 'red' | 'sub'; name: string; with?: string }
export type SwitchMode = 'auto' | 'air' | 'manual';
const R90 = Math.PI / 2;
const zero = (): Stats => ({ shots: 0, target: 0, goals: 0, passes: 0, good: 0, corners: 0, fouls: 0, offsides: 0, yellow: 0, red: 0, tackles: 0, saves: 0, time: 0, xg: 0, subs: 0 }), other = (t: 0 | 1): 0 | 1 => (t ? 0 : 1);
interface Plan { kind: SetKind; team: 0 | 1; x: number; z: number; taker: number }
export const MAX_SUBS = 5;

/** Eleven against eleven under the laws of the game. No graphics in here. */
export class Match extends Base implements Session {
  readonly id = 'match'; readonly name = 'Match'; readonly teams: [Team, Team]; readonly squads: [Player[], Player[]]; readonly bench: [Player[], Player[]]; readonly brain: Brain; readonly sides: [Side, Side]; score2: [number, number] = [0, 0]; stats: [Stats, Stats] = [zero(), zero()]; story: Moment[] = [];
  /** 1 and 2, extra time 3 and 4, penalties 5 */ half: Period = 1; /** seconds played in this half */ t = 0; readonly len: number; added = 0; private lost = 0; phase: 'play' | 'stop' | 'half' | 'full' = 'play'; switching: SwitchMode = 'auto';
  /** goes up when somebody's shirt changes, so the picture can follow */ kits = 0; /** goes up when players are moved in one jump */ cuts = 0; banner: { text: string; sub: string; tone: string } | null = null; restarts: Record<string, number> = {}; /** longest time the ball has sat still with nobody on it */ stuck = 0; private still = 0; private ax = 0; private az = 0;
  /** the referee's whistle: 1 short, 2 long */ blow: 0 | 1 | 2 = 0; private plan: Plan | null = null; private wait = 0; private walked = 0; private after: (() => void) | null = null; private adv: { t: number; plan: Plan; by: number; card: 0 | 1 | 2 } | null = null; private cautions = new Map<number, number>(); private book: Array<{ id: number; card: 1 | 2 }> = []; private pass: { by: number; at: number } | null = null; private shotBy: Actor | null = null; private counted = false; private suspects = new Set<number>(); private swap: Array<{ team: 0 | 1; out: number; in: Player }> = []; private quiet = 0; private scorer: number | null = null; private helper: number | null = null; private touched: number[] = [];
  constructor(readonly o: MatchOptions) {
    super(); this.teams = [teamOf(o.home), teamOf(o.away)]; const f0 = o.formation ?? this.teams[0].formation, f1 = o.shape2 ?? this.teams[1].formation, p0 = lineFor(this.teams[0], f0, o.elevens), p1 = lineFor(this.teams[1], f1, o.duo === 'versus' ? o.elevens : undefined); this.squads = [p0.slice(0, 11), p1.slice(0, 11)]; this.bench = [p0.slice(11), p1.slice(11)]; this.len = o.half * 60;
    this.sides = [{ formation: f0, level: LEVELS[o.robots ? (o.ownLevel ?? o.level) : 2]!, mind: 0 }, { formation: f1, level: LEVELS[o.duo === 'versus' ? 2 : o.level]!, mind: 0 }]; this.brain = new Brain(this.sides);
  }
  /** minutes on the big clock */
  get minute(): number { return FROM[this.half]! + (this.t / this.len) * 45; }
  /** real seconds in this period */ private get plen(): number { return (this.len * SPAN[this.half]!) / 45; }
  get time(): string { const top = FROM[this.half]! + SPAN[this.half]!, m = this.minute; return this.half === 5 ? '120' : m >= top ? `${top}+${Math.floor(m - top) + 1}` : `${Math.floor(m) + 1}`; }
  get swaps(): number { return this.stats[0].subs + this.swap.filter((s) => s.team === 0).length; }
  /** mm:ss, with stoppage time shown on its own */
  get clockText(): string { if (this.half === 5) return 'PENS'; const m = Math.min(this.minute, FROM[this.half]! + SPAN[this.half]!), s = Math.floor(m * 60); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
  get extra(): string { if (this.half === 5) return `<span>${this.dots(0)}</span><span>${this.dots(1)}</span>`; const o = this.minute - FROM[this.half]! - SPAN[this.half]!; return this.added && o > 0 ? `+${this.added}` : ''; }
  start(w: World): void {
    w.clear(); w.flow = true; w.big = true; w.robots = !!this.o.robots; for (const t of [0, 1] as const) this.squads[t].forEach((p, i) => { const a = w.add({ team: t, x: 0, z: 0 }); this.dress(a, p, i); }); w.controlled = 9; w.join(this.o.duo, this.o.duo === 'versus' ? 20 : 10); w.ai = this.brain.ai; this.kickoff(w, 0); this.cuts++;
  }
  private dress(a: Actor, p: Player, slot: number): void { Object.assign(a, { name: p.name, number: p.number, skill: p.skill, stars: p.stars, strong: p.strong, role: p.role, slot, keeper: FORMATIONS[this.sides[a.team].formation]![slot]!.role === 'GK', fit: 1, energy: 1 }); }
  private men(w: World, t: 0 | 1, keeper = false): Actor[] { return w.actors.filter((a) => a.active && a.team === t && (keeper || !a.keeper)); }
  /** new shape, straight away: everybody left on the pitch takes the slot that suits them */
  reshape(w: World, t: 0 | 1, f: string): void {
    this.sides[t].formation = f; const slots = FORMATIONS[f]!, men = this.men(w, t); let use = slots.map((_, i) => i).filter((i) => i > 0); while (use.length > men.length) { const c = use.filter((i) => slots[i]!.role !== 'ST'); const k = c.reduce((p, q) => (slots[q]!.depth >= slots[p]!.depth ? q : p), c[0] ?? use[0]!); use = use.filter((i) => i !== k); }
    use.sort((a, b) => Math.abs(slots[b]!.side) - Math.abs(slots[a]!.side)); for (const i of use) { let k = 0, c = 9; men.forEach((a, j) => { const e = misfit(a.role as Player['role'], slots[i]!.role) + Math.abs(a.slot - i) * 1e-3; if (e < c) { c = e; k = j; } }); men.splice(k, 1)[0]!.slot = i; } this.brain.reset();
  }
  /** ask for a change; it happens at the next stoppage */
  substitute(team: 0 | 1, out: number, inn: Player): boolean {
    const n = this.stats[team].subs + this.swap.filter((s) => s.team === team).length; this.swap = this.swap.filter((s) => { if (s.out !== out && s.in !== inn) return true; return false; }); if (n >= MAX_SUBS || !this.bench[team].includes(inn)) return false; this.swap.push({ team, out, in: inn }); return true;
  }
  waiting(out: number): Player | null { return this.swap.find((s) => s.out === out)?.in ?? null; }
  /** two players change places on the pitch */ swapSlots(a: Actor, b: Actor): void { if (!a.keeper && !b.keeper && a.team === b.team) [a.slot, b.slot] = [b.slot, a.slot]; }
  coming(p: Player): boolean { return this.swap.some((s) => s.in === p); }
  cancel(out: number): void { this.swap = this.swap.filter((s) => s.out !== out); }
  private changes(w: World): void {
    if (!this.swap.length) return; for (const s of this.swap) { const a = w.actors[s.out]!; if (!a.active) continue; const old = this.squads[s.team].findIndex((p) => p.name === a.name && p.number === a.number); this.story.push({ min: this.time, team: s.team, kind: 'sub', name: s.in.name, with: a.name }); this.notes.push({ text: s.in.name, sub: `on for ${a.name}` }); if (old >= 0) this.squads[s.team][old] = s.in; this.bench[s.team] = this.bench[s.team].filter((p) => p !== s.in); this.dress(a, s.in, a.slot); this.cautions.delete(a.id); this.stats[s.team].subs++; this.lost += 8; this.kits++; }
    this.swap = [];
  }
  /** the computer freshens things up in the second half */
  private bossTeam(w: World, t: 0 | 1): void {
    if (this.half < 2 || this.half > 4 || this.stats[t].subs >= MAX_SUBS - 1 || this.minute < 58 || w.rand() < 0.4) return; const tired = this.men(w, t).filter((a) => a.fit < 0.84).sort((p, q) => p.fit - q.fit); let n = 0; for (const a of tired) { if (n >= 2) break; const c = this.bench[t].filter((p) => p.role !== 'GK' && !this.coming(p)).sort((p, q) => misfit(p.role, a.role as Player['role']) - misfit(q.role, a.role as Player['role']))[0]; if (c && misfit(c.role, a.role as Player['role']) < 0.6 && this.substitute(t, a.id, c)) n++; }
  }

  // ---------- where everybody stands ----------
  private spotOf(w: World, a: Actor, p: Plan): [number, number] {
    const d = w.attack(a.team), s = FORMATIONS[this.sides[a.team].formation]![a.slot]!, mine = a.team === p.team, bu = p.x * d, bv = p.z * d; if (a.keeper) return [-(GOAL.X - (mine ? clamp((bu + 40) * 0.12, 1.5, 9) : 1)), 0];
    if (p.kind === 'kickoff') return [Math.min(-1.2, lerp(-34, mine ? -1.4 : -2, s.depth) - (!mine && s.depth > 0.8 && Math.abs(s.side) < 0.3 ? 9 : 0)), s.side * 25 + (s.depth > 0.85 && Math.abs(s.side) < 0.1 && mine ? 4 : 0)];
    const rank = (l: Actor[]): number => l.filter((q) => q.id !== p.taker).sort((x, y) => FORMATIONS[this.sides[x.team].formation]![y.slot]!.depth - FORMATIONS[this.sides[x.team].formation]![x.slot]!.depth || x.id - y.id).indexOf(a), k = rank(this.men(w, a.team)), sg = Math.sign(bv) || 1;
    if (p.kind === 'penalty') return mine ? [bu - 9.8 - (k % 3) * 1.4, (k - 4) * 3.1] : [-(GOAL.X - 17.6 - (k % 3) * 1.3), (k - 4.5) * 3 + 1.2];
    if (p.kind === 'corner' || (p.kind === 'free' && (mine ? bu : -bu) > 24 && Math.abs(bv) > 14)) {
      if (mine) { const B: Array<[number, number]> = [[47, sg * 2], [44.5, -sg * 5], [42.5, 0.5], [44, sg * 6.5], [39.5, -sg * 3], [33, sg * 4], [31, -sg * 9], [p.kind === 'corner' ? 43 : 30, sg * (p.kind === 'corner' ? 24 : 6)], [4, sg * 9], [2, -sg * 9]]; return B[k] ?? [0, 0]; }
      const B: Array<[number, number]> = [[-12, 3], [-32, sg * 6], [-36, -sg * 5], [-40, sg * 0.5], [-49.5, sg * 3.2], [-47.8, sg * 1.2], [-45.7, -sg * 5], [-43.8, 0.4], [-45.2, sg * 6], [-47, -sg * 1.5]]; return B[k] ?? [-40, 0];
    }
    if (p.kind === 'free' && !mine && Math.hypot(GOAL.X + bu, bv) < 31) { // the wall
      const n = Math.hypot(GOAL.X + bu, bv) < 25 ? 4 : 3, w0 = Math.atan2(-GOAL.X - bu, 1.6 * sg - bv); if (k >= 2 && k < 2 + n) { const o = (k - 2 - (n - 1) / 2) * 0.62; return [bu + Math.sin(w0) * 9.3 + Math.cos(w0) * o, bv + Math.cos(w0) * 9.3 - Math.sin(w0) * o]; } }
    if (p.kind === 'goalkick') { if (mine) return s.depth < 0.12 ? [Math.abs(s.side) < 0.5 ? -44 : -30, s.side * (Math.abs(s.side) < 0.5 ? 52 : 38)] : [lerp(-24, 16, s.depth), s.side * 28]; return [lerp(-10, 31, s.depth), s.side * 25]; }
    const line = mine ? clamp(bu - 22, -38, 6) : clamp(bu - 17, -41, 2); let u = lerp(line, line + (mine ? 36 : 29), s.depth), v = clamp(s.side * 26 + bv * 0.36, -32.5, 32.5); if (p.kind === 'throw') { v = lerp(v, bv, 0.28); if (mine && k >= 0) { const near = this.men(w, a.team).filter((q) => q.id !== p.taker).sort((x, y) => w.dist(x, p) - w.dist(y, p)).indexOf(a); if (near < 3) { u = bu + [3, 9, -6][near]!; v = bv - Math.sign(bv) * [8, 5, 7][near]!; } } } return [clamp(u, -47, 46), v];
  }
  private arrange(w: World, p: Plan): void {
    const room = p.kind === 'throw' ? 2.5 : 9.3; for (const a of w.actors) { if (!a.active) continue; if (a.id === p.taker) { a.duty = { x: p.x, z: p.z, job: 'take', urge: 1 }; continue; } const d = w.attack(a.team); let [u, v] = this.spotOf(w, a, p); const pu = p.x * d, pv = p.z * d;
      // leave a clear sight of goal at our own free kicks
      if (p.kind === 'free' && a.team === p.team && !a.keeper && u > pu + 1 && Math.hypot(GOAL.X - pu, pv) < 33) { const mid = pv * (1 - (u - pu) / (GOAL.X - pu)); if (Math.abs(v - mid) < 5.5) v = mid + 5.5 * (v >= mid ? 1 : -1); }
      const e = Math.hypot(u - p.x * d, v - p.z * d); if (a.team !== p.team && e < room && p.kind !== 'corner' && !(a.keeper && p.kind === 'penalty')) { const k = (room + 0.3) / Math.max(e, 0.1); u = p.x * d + (u - p.x * d) * k; v = p.z * d + (v - p.z * d) * k; } a.duty = { x: clamp(u, -52, 52) * d, z: clamp(v, -33, 33) * d, job: 'set', urge: 0.8 }; }
    // stay onside
    if (p.kind !== 'corner' && p.kind !== 'throw' && p.kind !== 'goalkick') { const d = w.attack(p.team); let a2 = [0, 0]; const l = this.men(w, other(p.team), true).map((q) => q.duty.x * d).sort((x, y) => y - x); a2 = [Math.max(l[1] ?? 0, p.x * d, 0), 0]; for (const a of this.men(w, p.team)) if (a.duty.x * d > a2[0]! - 0.5 && a.id !== p.taker) a.duty.x = (a2[0]! - 0.7) * d; }
  }
  private stop(w: World, wait: number, p: Plan | null, n?: { text: string; sub?: string; tone?: 'good' | 'bad' }): void { w.dead = true; w.set = null; w.flagged.clear(); this.suspects.clear(); this.pass = null; this.adv = null; this.phase = 'stop'; this.wait = wait; this.walked = 0; this.plan = p; if (n) this.notes.push(n); this.ledger(w); if (p) { for (const t of [1, 0] as const) if (!w.human(t)) this.bossTeam(w, t); this.arrange(w, p); } }
  /** cards come out once play has stopped */
  private ledger(w: World): void {
    for (const c of this.book.splice(0)) { const a = w.actors[c.id]!; if (!a.active) continue; const n = (this.cautions.get(a.id) ?? 0) + 1, red = c.card === 2 || n > 1; this.cautions.set(a.id, n); const S = this.stats[a.team]; this.lost += 6; this.wait = Math.max(this.wait, 2.6); if (!red || n > 1) S.yellow++; if (red) S.red++; this.story.push({ min: this.time, team: a.team, kind: red ? 'red' : 'yellow', name: a.name }); this.banner = { text: a.name, sub: red ? (c.card === 2 ? 'Red card' : 'Second yellow, sent off') : 'Yellow card', tone: red ? 'red' : 'yellow' };
      if (red) { a.active = false; const s = w.seats.find((q) => q.id === a.id), m = s && w.nearest(s.team, a); if (m) w.take(m.id, false, s); this.reshape(w, a.team, this.sides[a.team].formation); if (this.plan?.taker === a.id) this.plan.taker = w.nearest(a.team, this.plan)!.id; } }
  }
  /** who the next restart belongs to */ get nextTeam(): 0 | 1 { return this.plan?.team ?? 0; }
  booked(id: number): number { return this.cautions.get(id) ?? 0; }
  private best(w: World, t: 0 | 1, f: (a: Actor) => number): Actor { return this.men(w, t).reduce((p, q) => (f(q) > f(p) ? q : p)); }
  private kickoff(w: World, team: 0 | 1): void { const k = this.best(w, team, (a) => FORMATIONS[this.sides[team].formation]![a.slot]!.depth - Math.abs(FORMATIONS[this.sides[team].formation]![a.slot]!.side)); this.plan = { kind: 'kickoff', team, x: 0, z: 0, taker: k.id }; this.arrange(w, this.plan); this.restart(w, true); }
  /** the ball is put down and everybody is where they should be */
  private restart(w: World, jump: boolean): void {
    const p = this.plan!, a = w.actors[p.taker]!, d = w.attack(p.team); this.plan = null; this.phase = 'play'; this.changes(w); w.party = null; for (const q of w.actors) { q.show = null; q.run = 0; q.press = null; q.think = 0.2 + 0.3 * w.rand(); q.seen = 0; q.read = null; if (jump && q.active && q !== a) w.put(q, q.duty.x, q.duty.z, Math.atan2(p.x - q.duty.x, p.z - q.duty.z)); }
    const face = p.kind === 'throw' ? (p.z > 0 ? Math.PI : 0) : p.kind === 'corner' ? Math.atan2(GOAL.X * d - 7 * d - p.x, -p.z) : p.kind === 'kickoff' ? Math.atan2(-d, 0.6) : p.kind === 'goalkick' ? Math.atan2(d, 0) : Math.atan2(d * GOAL.X - p.x, -p.z), back = p.kind === 'kickoff' ? 0.6 : p.kind === 'penalty' ? 2.4 : p.kind === 'throw' ? 0 : 1.6;
    w.place(p.kind, a, p.x, p.z, face, back, p.kind === 'throw' ? 2 : 9.15); const o = other(p.team); if (w.human(o)) { const n = w.nearest(o, p); if (n) w.take(n.id); } if (jump) this.cuts++; if (p.kind === 'kickoff' || p.kind === 'penalty') this.blow = 1; this.brain.reset(); this.restarts[p.kind] = (this.restarts[p.kind] ?? 0) + 1; this.quiet = 0; this.touched = []; this.shotBy = null; this.counted = true;
  }
  private award(w: World, kind: SetKind, team: 0 | 1, x: number, z: number): Plan {
    const by = kind === 'goalkick' ? w.actors.find((a) => a.active && a.keeper && a.team === team) : kind === 'penalty' ? this.best(w, team, (a) => a.skill.shooting) : kind === 'corner' ? this.best(w, team, (a) => a.skill.passing + (a.role === 'CB' ? -20 : 0)) : kind === 'free' && x * w.attack(team) > 15 ? this.best(w, team, (a) => a.skill.passing + a.skill.shooting) : undefined; return { kind, team, x, z, taker: (by ?? this.men(w, team).filter((a) => !a.down).sort((p, q) => w.dist(p, { x, z }) - w.dist(q, { x, z }))[0] ?? this.men(w, team)[0]!).id };
  }

  // ---------- laws ----------
  private out(w: World): void {
    const b = w.ball, side = Math.sign(b.x) || 1, team = other(w.lastTeam); if (Math.abs(b.x) > FIELD.X + 0.05) { const att: 0 | 1 = w.attack(0) === side ? 0 : 1, s = Math.sign(b.z) || 1; if (w.lastTeam === att) this.stop(w, 1.3, this.award(w, 'goalkick', other(att), side * (FIELD.X - 5.5), s * 5), { text: 'Goal kick' }); else { this.stats[att].corners++; this.stop(w, 1.5, this.award(w, 'corner', att, side * (FIELD.X - 0.35), s * (FIELD.Z - 0.35)), { text: 'Corner' }); } return; }
    const s = Math.sign(b.z); this.stop(w, 0.7, this.award(w, 'throw', team, clamp(b.x, 1 - FIELD.X, FIELD.X - 1), s * (FIELD.Z + 0.25)));
  }
  private foul(w: World, e: WorldEvent & { type: 'foul' }): void {
    const by = w.actors[e.by]!, on = w.actors[e.on]!, t = on.team, d = w.attack(t), S = this.stats[by.team]; S.fouls++; const box = w.inBox(by.team, e.x, e.z), clear = on.x * d > 12 && Math.abs(on.z) < 24 && this.men(w, by.team).filter((q) => q !== by && q.x * d > on.x * d).length === 0 && w.dist(on, w.ball) < 3;
    const r = w.rand(), card: 0 | 1 | 2 = clear && !box ? 2 : clear || r < (e.slide ? 0.24 : 0.05) + (e.back ? 0.16 : 0) ? (e.slide && e.back && r < 0.012 ? 2 : 1) : 0, x = clamp(e.x, 1 - FIELD.X, FIELD.X - 1), z = clamp(e.z, 1 - FIELD.Z, FIELD.Z - 1), p = box ? this.award(w, 'penalty', t, d * (GOAL.X - 11), 0) : this.award(w, 'free', t, x, z);
    const o = w.owner !== null ? w.actors[w.owner]! : null, near = o ?? this.men(w, t).concat(this.men(w, by.team)).filter((a) => !a.down && a !== by).sort((q, k) => w.dist(q, w.ball) - w.dist(k, w.ball))[0]; if (!box && near && near.team === t && x * d > -10 && w.dist(near, w.ball) < 5 && card < 2) { this.adv = { t: 1.8, plan: p, by: by.id, card }; return; } this.whistle(w, p, by, card);
  }
  private whistle(w: World, p: Plan, by: Actor, card: 0 | 1 | 2): void { if (card) this.book.push({ id: by.id, card }); this.blow = 1; const pen = p.kind === 'penalty'; if (pen) this.lost += 15; this.stop(w, pen ? 2.6 : 1.7, p, { text: pen ? 'Penalty' : 'Free kick', sub: `Foul by ${by.name}`, tone: p.team ? 'bad' : 'good' }); }
  /** remembers who was beyond the last man when the ball was played */
  private flags(w: World, by: Actor, target: number | null): void {
    this.suspects.clear(); w.flagged.clear(); const d = w.attack(by.team), line = offsideLine(w, by.team); for (const a of this.men(w, by.team)) if (a !== by && a.x * d > line + 0.12) { this.suspects.add(a.id); if (a.id !== target) w.flagged.add(a.id); }
  }
  private offside(w: World, a: Actor): void { this.blow = 1; this.stats[a.team].offsides++; this.stop(w, 1.6, this.award(w, 'free', other(a.team), clamp(a.x, -51, 51), clamp(a.z, -33, 33)), { text: 'Offside', sub: a.name, tone: a.team ? 'good' : 'bad' }); }

  // ---------- counting ----------
  private touchBy(w: World, a: Actor): boolean {
    if (this.suspects.size) { if (this.suspects.has(a.id)) { this.offside(w, a); return true; } if (a.team !== w.actors[[...this.suspects][0]!]!.team) { this.suspects.clear(); w.flagged.clear(); } }
    if (this.pass && a.id !== this.pass.by) { const f = w.actors[this.pass.by]!; if (f.team === a.team) { this.stats[f.team].good++; } this.pass = null; } if (this.touched[this.touched.length - 1] !== a.id) { this.touched.push(a.id); if (this.touched.length > 4) this.touched.shift(); } if (!a.keeper) this.shotBy = null; return false;
  }
  private target(): void { if (this.shotBy && !this.counted) { this.stats[this.shotBy.team].target++; this.counted = true; } }
  private goal(w: World, e: WorldEvent & { type: 'goal' }): void {
    const t: 0 | 1 = w.attack(0) === e.side ? 0 : 1, by = w.actors[e.by], own = !!by && by.team !== t, pen = w.lastKick?.from === 'penalty', a = by ?? this.men(w, t)[0]!; if (!own) this.target(); this.score2[t]++; this.stats[t].goals++; const pre = this.touched.filter((i) => i !== a.id && w.actors[i]!.team === t).pop(); this.scorer = a.id; this.helper = !own && !pen && pre !== undefined ? pre : null; this.story.push({ min: this.time, team: t, kind: own ? 'own' : pen ? 'pen' : 'goal', name: a.name, with: this.helper !== null ? w.actors[this.helper]!.name : undefined }); this.lost += 20;
    const k = this.best(w, other(t), (q) => FORMATIONS[this.sides[q.team].formation]![q.slot]!.depth - Math.abs(FORMATIONS[this.sides[q.team].formation]![q.slot]!.side)); this.stop(w, 5.2, { kind: 'kickoff', team: other(t), x: 0, z: 0, taker: k.id }, { text: own ? 'Own goal' : 'Goal', sub: `${a.name} ${this.time}′${this.helper !== null ? ` · assist ${w.actors[this.helper]!.name}` : ''}`, tone: t ? 'bad' : 'good' });
  }

  // ---------- every step ----------
  step(w: World, dt: number, ev: WorldEvent[]): void {
    if (this.phase === 'half' || this.phase === 'full') return; if (this.half === 5) { this.shootout(w, dt, ev); return; } const live = this.phase === 'play';
    if (live) { this.t += dt; if (w.set && (w.set.t > 4 || w.set.kind === 'penalty' || w.set.kind === 'kickoff')) this.t -= dt; const h = w.owner !== null ? w.actors[w.owner]!.team : w.holder !== null ? w.actors[w.holder]!.team : w.lastTeam; this.stats[h].time += dt; const g = dt / (this.len * 2); for (const a of w.actors) if (a.active) { const s = Math.hypot(a.vx, a.vz) / JOG; a.fit = Math.max(0.35, a.fit - g * (a.keeper ? 0.05 : lerp(0.34, 0.16, clamp01((a.skill.stamina - 60) / 35)) * (0.5 + 0.9 * s))); } }
    if (live) for (const e of ev) {
      if (e.type === 'touch') { const a = w.actors[e.by]!; if (e.kind === 'tip') { this.target(); this.stats[a.team].saves++; } if (this.touchBy(w, a)) break; }
      else if (e.type === 'save') { const a = w.actors[e.by]!, s = this.shotBy; if (s && s.team !== a.team && w.lastKick?.shot) { if (!this.counted) { this.stats[a.team].saves++; this.target(); this.notes.push({ text: e.held ? 'Saved' : 'Parried' }); } } if (this.touchBy(w, a)) break; if (e.held) { this.shotBy = null; if (w.human(a.team)) w.take(a.id, true); } }
      else if (e.type === 'kick') { const a = w.actors[e.by]!; if (this.touchBy(w, a)) break; const S = this.stats[a.team], from = w.lastKick?.from ?? null, k = { shot: ['shot', 'finesse', 'chip', 'low', 'power', 'header', 'volley'].includes(e.kick.kind), from }; if (k.shot) { S.shots++; S.xg += k.from === 'penalty' ? 0.77 : xg(a.x * w.attack(a.team), a.z); this.shotBy = a; this.counted = false; if (k.from === 'penalty') this.guess(w, a); } else { const clear = e.kick.kind === 'lob' && (e.strike === 'header' || (a.x * w.attack(a.team) < -30 && w.pressure(a) > 0.3)); /* a hoof or a headed clearance is not a pass */ if (!clear) { S.passes++; this.pass = { by: a.id, at: w.time }; } }
        if (k.from !== 'corner' && k.from !== 'goalkick' && k.from !== 'throw') this.flags(w, a, w.receiver); else { this.suspects.clear(); w.flagged.clear(); } }
      else if (e.type === 'toss') { const a = w.actors[e.by]!; this.touchBy(w, a); this.stats[a.team].passes++; this.pass = { by: a.id, at: w.time }; if (e.kind !== 'throwin') this.flags(w, a, w.receiver); const s = w.ctl(a.id); if (s) { const n = w.receiver !== null ? w.actors[w.receiver]! : w.nearest(a.team, w.ball)!; w.take(n.id, false, s); } }
      else if (e.type === 'tackle') { const a = w.actors[e.by]!; this.stats[a.team].tackles++; if (this.touchBy(w, a)) break; }
      else if (e.type === 'hit' && e.hit === 'post') { this.notes.push({ text: 'Off the woodwork' }); }
      else if (e.type === 'goal') { this.goal(w, e); break; } else if (e.type === 'out') { if (this.adv) { const v = this.adv; this.whistle(w, v.plan, w.actors[v.by]!, v.card); } else this.out(w); break; } else if (e.type === 'foul') { if (!this.adv) { this.foul(w, e); if (this.phase !== 'play') break; } }
    }
    if (this.phase === 'play') {
      // the intended man is beyond the line and about to play it
      if (this.suspects.size && w.owner !== null && this.suspects.has(w.owner)) this.offside(w, w.actors[w.owner]!);
      const v = this.adv; if (v) { v.t -= dt; const o = w.owner !== null ? w.actors[w.owner]!.team : w.holder !== null ? w.actors[w.holder]!.team : null; if (o !== null && o !== v.plan.team) this.whistle(w, v.plan, w.actors[v.by]!, v.card); else if (v.t <= 0) { if (v.card) this.book.push({ id: v.by, card: v.card as 1 | 2 }); this.adv = null; this.notes.push({ text: 'Advantage', sub: 'Play on' }); } }
      this.quiet += dt; if (!w.robots) for (const s of w.seats) this.control(w, s); this.watch(w, dt); this.whistleTime(w);
    }
    this.cheer(w, dt, ev.find((e) => e.type === 'goal') ?? null); if (this.phase === 'stop') this.pausePlay(w, dt); void this.scorer;
  }
  private pausePlay(w: World, dt: number): void {
    this.wait -= dt; if (this.after) { if (this.wait <= 0) { const f = this.after; this.after = null; f(); } return; } const p = this.plan; if (!p || this.wait > 0) return; const a = w.actors[p.taker]!; this.walked += dt;
    // throw-ins and quick free kicks are walked to; bigger moments cut straight to the ball
    const walk = p.kind === 'throw' || p.kind === 'goalkick' || (p.kind === 'free' && p.x * w.attack(p.team) < 15); if (walk && !this.swap.length && !this.banner) { if (w.dist(a, p) < 1.7) { this.restart(w, false); return; } if (this.walked < 3) return; } this.restart(w, true);
  }
  /** half time and full time wait for an attack to break down */
  private whistleTime(w: World): void {
    const span = SPAN[this.half]!, len = this.plen; if (this.t < len) return; if (this.added === 0) this.added = Math.max(1, Math.min(6, Math.round((this.lost / this.len) * 45 * 0.25))); const over = ((this.t - len) / len) * span; if (over < this.added) return; const o = w.owner !== null ? w.actors[w.owner]! : null, hot = Math.abs(w.ball.x) > 24 || w.set?.kind === 'penalty' || w.set?.kind === 'corner'; if (hot && over < this.added + 2 && (o || w.set || w.lastKick?.shot)) return; if (w.set?.kind === 'penalty') return;
    this.blow = 2; w.dead = true; w.set = null; w.flagged.clear(); this.adv = null; this.suspects.clear(); this.pass = null; const [x, y] = this.score2; if (this.half === 1 || this.half === 3 || (this.o.knockout && x === y)) this.phase = 'half'; else this.end(w);
  }
  /** over: 0 or 1 for the side that won, null for a draw */
  get winner(): 0 | 1 | null { const [a, b] = this.score2, [p, q] = this.pens.map((l) => l.filter(Boolean).length) as [number, number]; return a > b ? 0 : b > a ? 1 : this.half === 5 && p !== q ? (p > q ? 0 : 1) : null; }
  private end(w: World): void {
    const v = this.winner, a = v === 0 ? 1 : 0, b = v === 1 ? 1 : 0; { this.phase = 'full'; this.result = { score: this.score2[0], lines: [a > b ? 'You win' : a < b ? 'You lose' : 'Draw'] }; for (const q of w.actors) if (q.active && !q.keeper && q.team === (a > b ? 1 : 0) && a !== b) despair(w, q); }
  }
  /** the next period: teams change ends, or line up for penalties */
  second(w: World): void { if (this.phase !== 'half') return; this.half = (this.half + 1) as Period; this.t = 0; this.added = 0; this.lost = 0; for (const a of w.actors) a.energy = a.fit = Math.min(1, a.fit + 0.06); if (this.half === 5) { this.spots(w); return; } w.ends = this.half % 2 ? 1 : -1; this.kickoff(w, this.half % 2 ? 0 : 1); }
  /** what comes after this whistle */ get nextUp(): string { return this.half === 1 ? 'Second half' : this.half === 2 ? 'Extra time' : this.half === 3 ? 'Extra time, second half' : 'Penalties'; }

  // ---------- penalties ----------
  /** 1 scored, 0 missed */ readonly pens: [number[], number[]] = [[], []]; private first: 0 | 1 = 0; private pk: { t: number; by: number; phase: 'aim' | 'fly' | 'over' } | null = null;
  private dots(t: 0 | 1): string { const l = this.pens[t], n = Math.max(5, this.pens[0].length, this.pens[1].length); return Array.from({ length: n }, (_, i) => (l[i] === undefined ? '·' : l[i] ? '●' : '○')).join(''); }
  /** enough kicks left to change the result? */
  static settled(a: number[], b: number[]): boolean { const s = (l: number[]): number => l.reduce((p, q) => p + q, 0), x = s(a), y = s(b), n = Math.max(5, a.length, b.length); return a.length >= 5 && b.length >= 5 ? a.length === b.length && x !== y : x > y + n - b.length || y > x + n - a.length; }
  private spots(w: World): void { this.first = w.rand() < 0.5 ? 0 : 1; this.phase = 'play'; w.ai = (q, a, dt): void => { const me = this.pk && (a.id === this.pk.by || (a.keeper && a.team !== q.actors[this.pk.by]!.team)); if (me && this.pk!.phase === 'aim') this.brain.ai(q, a, dt); else { a.pad.mx = a.pad.mz = 0; a.pad.pass = a.pad.shoot = a.pad.lob = a.pad.through = a.pad.sprint = false; } }; for (const t of [0, 1] as const) this.men(w, t).forEach((a, i) => w.put(a, t ? 1.4 : -1.4, (i - 4.5) * 1.1, R90)); this.nextPen(w); }
  private nextPen(w: World): void {
    const n = this.pens[0].length + this.pens[1].length, t = (n % 2 ? other(this.first) : this.first), l = this.men(w, t).sort((a, b) => b.skill.shooting - a.skill.shooting || a.id - b.id), a = l[this.pens[t].length % l.length]!; w.ends = t === 0 ? 1 : -1; const old = this.pk && w.actors[this.pk.by]!; if (old) w.put(old, old.team ? 1.4 : -1.4, (this.men(w, old.team).indexOf(old) - 4.5) * 1.1, R90);
    for (const k of w.actors) if (k.active && k.keeper) w.put(k, k.team === t ? GOAL.X - 3 : GOAL.X - 0.35, k.team === t ? 24 : 0, -R90); w.party = null; w.lastKick = null; w.place('penalty', a, GOAL.X - 11, 0, R90, 2.4, 9.15); for (const s of w.seats) if (s.team !== t && w.ctl(s.id)) { const m = this.men(w, s.team)[0]!; if (!w.seats.some((q) => q.id === m.id)) s.id = m.id; } this.pk = { t: 0, by: a.id, phase: 'aim' }; this.blow = 1; this.cuts++; this.brain.reset();
  }
  private shootout(w: World, dt: number, ev: WorldEvent[]): void {
    const k = this.pk!, a = w.actors[k.by]!, t = a.team; k.t += dt; if (k.phase === 'over') { if (k.t < 2.4) return; if (Match.settled(this.pens[0], this.pens[1])) { this.blow = 2; this.end(w); } else this.nextPen(w); return; }
    let out: number | null = null, how = 'Missed'; for (const e of ev) { if (e.type === 'kick' && k.phase === 'aim') { k.phase = 'fly'; k.t = 0; this.guess(w, a); } else if (k.phase === 'fly' && out === null) { if (e.type === 'goal') { out = 1; how = 'Scored'; } else if (e.type === 'save' && e.held) { out = 0; how = 'Saved'; } else if (e.type === 'out') out = 0; else if (e.type === 'touch' && e.by === a.id) out = 0; else if (e.type === 'touch' || e.type === 'save') this.parry = true; } }
    if (out === null && k.phase === 'fly' && (k.t > 2.6 || (k.t > 0.6 && Math.hypot(w.ball.vx, w.ball.vz) < 1.2))) out = 0; if (out === null) return; if (!out && this.parry) how = 'Saved'; this.parry = false; w.dead = true; this.pens[t].push(out); k.phase = 'over'; k.t = 0; this.notes.push({ text: how, sub: `${a.name} · ${this.pens[0].filter(Boolean).length} – ${this.pens[1].filter(Boolean).length} on penalties`, tone: (out === 1) === (t === 0) ? 'good' : 'bad' }); if (out) celebrate(w, a, 6 + Math.floor(w.rand() * 3)); else despair(w, a);
  }
  private parry = false;
  /** the keeper picks a side for a penalty: a hunch, or your stick */
  private guess(w: World, by: Actor): void {
    const k = w.actors.find((a) => a.active && a.keeper && a.team !== by.team); if (!k) return; const seat = w.lead(k.team), own = !!seat, s = seat && Math.abs(seat.pad.mz) > 0.4 ? Math.sign(seat.pad.mz) : [-1, 1, -1, 1, 0][Math.floor(w.rand() * 5)]!, [, y, z] = w.at(0.42), right = s === 0 ? Math.abs(z) < 1.2 : Math.sign(z) === s; const late = Math.abs(z) > 1.9 && w.rand() < (own ? 0.25 : 0.5) ? 0.7 : 0.96; k.read = null; w.save(k, right ? z * late : s * 2.4, right ? y : 0.8, 0.44);
  }
  /** who the person is playing as */
  private control(w: World, seat: Seat): void {
    const me = w.actors[seat.id]!, b = w.ball, T = seat.team; if (me.keeper && w.holder !== me.id && !w.set && !me.toss && !me.kick) { const n = w.nearest(T, b); if (n) w.take(n.id, false, seat); return; } if (this.switching === 'manual' || w.set || w.owner === me.id || w.holder === me.id || w.receiver === me.id || this.quiet < 0.8) return;
    if (this.touched.length && w.owner !== null && w.actors[w.owner]!.team === T && !w.actors[w.owner]!.keeper) { if (w.lead(T, w.actors[w.owner]!) === seat && !w.ctl(w.owner)) { w.take(w.owner, false, seat); this.quiet = 0; } return; }
    // never pull a player out of a challenge
    if (me.duel || me.order || me.charge || w.dist(me, b) < 7) return; const loose = w.owner === null; if (this.switching === 'air' && !(loose && b.y > 1)) return; const n = w.nextUp(true, seat); if (n && !(w.seats.length > 1 && w.seats[0]!.team === w.seats[1]!.team && w.lead(T) !== seat) && w.dist(n, b) < w.dist(me, b) - (loose ? 5 : 9)) { w.take(n.id, false, seat); this.quiet = 0; }
  }
  /** a ball that nobody can or will play */
  private watch(w: World, dt: number): void { const b = w.ball, waiting = !w.robots && ((!!w.set && w.human(w.set.team)) || (w.owner !== null && !!w.ctl(w.owner)) || (w.holder !== null && !!w.ctl(w.holder))); if (waiting || Math.hypot(b.x - this.ax, b.z - this.az) > 2.5) { this.still = 0; this.ax = b.x; this.az = b.z; } else { this.still += dt; this.stuck = Math.max(this.stuck, this.still); } }
}
void angDiff;
