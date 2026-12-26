import { beforeEach, describe, expect, it } from 'vitest';
import { CLUBS } from '../src/game/clubs';
import { Match, MAX_SUBS, type MatchOptions } from '../src/game/match';
import { lineUp, teamOf } from '../src/game/teams';
import { GOAL } from '../src/sim/ball';
import { LEVELS, offsideLine, xg } from '../src/sim/brain';
import { FORMATIONS, SHAPES } from '../src/sim/formation';
import { FIELD, noInput } from '../src/sim/player';
import { newPad, World, type WorldEvent } from '../src/sim/world';

const DT = 1 / 120; let w: World, m: Match, log: WorldEvent[];
const make = (o: Partial<MatchOptions> = {}, seed = 5): void => { w = new World(seed); m = new Match({ home: CLUBS[0]!, away: CLUBS[4]!, level: 2, half: 3, robots: true, ...o }); m.start(w); log = []; };
const run = (s: number, stop: () => boolean = () => false, before?: () => void): boolean => { for (let i = 0; i < s / DT; i++) { before?.(); w.step(DT); const ev = w.events.splice(0); log.push(...ev); m.step(w, DT, ev); if (stop()) return true; } return false; };
/** everybody out of the way, nobody thinking */
const clear = (): void => { w.ai = (_w, a) => { Object.assign(a.pad, newPad()); }; w.set = null; w.dead = false; m.phase = 'play'; for (const a of w.actors) { const d = w.attack(a.team); w.put(a, a.keeper ? -d * 51 : -d * (4 + a.slot), a.keeper ? 0 : -30 + a.slot * 5, d * Math.PI / 2); Object.assign(a.mood, noInput()); } };
const men = (t: number) => w.actors.filter((a) => a.team === t && !a.keeper);
const foul = (by: number, on: number, extra: Partial<WorldEvent & { type: 'foul' }> = {}): void => { const o = w.actors[on]!; const e: WorldEvent = { type: 'foul', by, on, x: o.x, z: o.z, slide: false, back: false, ...extra }; m.step(w, DT, [e]); };

describe('teams', () => {
  it('gives every club eighteen players with their own names and numbers', () => { for (const c of CLUBS) { const t = teamOf(c); expect(t.players).toHaveLength(18); expect(new Set(t.players.map((p) => p.number)).size).toBe(18); expect(new Set(t.players.map((p) => p.name)).size).toBe(18); expect(t.players[0]!.role).toBe('GK'); expect(teamOf(c)).toBe(t); } });
  it('fits an eleven into any shape and keeps the keeper in goal', () => { for (const f of SHAPES) { expect(FORMATIONS[f]).toHaveLength(11); const l = lineUp(teamOf(CLUBS[2]!).players.slice(0, 11), f); expect(new Set(l).size).toBe(11); expect(l[0]!.role).toBe('GK'); } });
  it('changes only thinking with difficulty', () => { for (let i = 1; i < 5; i++) { expect(LEVELS[i]!.react).toBeLessThan(LEVELS[i - 1]!.react); expect(LEVELS[i]!.calm).toBeGreaterThan(LEVELS[i - 1]!.calm); } const a = new Match({ home: CLUBS[0]!, away: CLUBS[1]!, level: 0, half: 3 }), b = new Match({ home: CLUBS[0]!, away: CLUBS[1]!, level: 4, half: 3 }); expect(a.squads[1].map((p) => p.skill)).toEqual(b.squads[1].map((p) => p.skill)); });
  it('knows a good chance from a poor one', () => { expect(xg(46, 0)).toBeGreaterThan(xg(35, 0)); expect(xg(40, 0)).toBeGreaterThan(xg(40, 15)); expect(xg(20, 0)).toBeLessThan(0.05); });
});

describe('laws', () => {
  beforeEach(() => make());
  it('starts with a kick-off, both teams in their own half and opponents ten yards away', () => { expect(w.set!.kind).toBe('kickoff'); for (const a of w.actors) { if (a.id === w.set!.taker) continue; expect(a.x * w.attack(a.team)).toBeLessThan(0.5); if (a.team !== w.set!.team) expect(Math.hypot(a.x, a.z)).toBeGreaterThan(9); } expect(run(6, () => log.some((e) => e.type === 'kick'))).toBe(true); });
  it('gives the right restart when the ball goes out', () => {
    const go = (x: number, z: number, vx: number, vz: number, last: 0 | 1): string => { make(); clear(); w.drop(x, z, vx, vz); w.lastTeam = last; run(0.5, () => w.dead); run(9, () => !w.dead); return `${w.set?.kind}${w.set?.team}`; };
    expect(go(0, 33.8, 0, 9, 0)).toBe('throw1'); expect(go(0, -33.8, 0, -9, 1)).toBe('throw0'); expect(go(52.3, 12, 9, 0, 0)).toBe('goalkick1'); expect(go(52.3, 12, 9, 0, 1)).toBe('corner0'); expect(go(-52.3, -12, -9, 0, 0)).toBe('corner1');
  });
  it('flags the runner beyond the last man, and not the one level with him or in his own half', () => {
    const pass = (x: number, from = 0): string => { make(); clear(); const [a, b] = [men(0)[5]!, men(0)[9]!]; for (const d of men(1)) w.put(d, 25, d.z, -Math.PI / 2); w.put(a, from, 0, Math.PI / 2); w.put(b, x, 3, Math.PI / 2); w.give(a); m.step(w, DT, []); Object.assign(a.pad, newPad()); const at = (): void => { w.ai = (_q, c) => { Object.assign(c.pad, newPad()); if (c === a) { const an = Math.atan2(b.x - a.x, b.z - a.z); Object.assign(c.pad, { mx: Math.sin(an), mz: Math.cos(an), pass: w.time - t0 < 0.33 }); } if (c === b && w.owner === null) { const i = w.intercept(c), d = w.dist(c, i); Object.assign(c.pad, { mx: (i.x - c.x) / Math.max(d, 1), mz: (i.z - c.z) / Math.max(d, 1) }); } }; }; const t0 = w.time; at(); run(5, () => w.dead || w.owner === b.id || m.stats[0].offsides > 0); return m.stats[0].offsides ? 'offside' : w.owner === b.id ? 'fine' : 'none'; };
    expect(pass(27)).toBe('offside'); expect(pass(24.5)).toBe('fine'); expect(pass(-6, -24)).toBe('fine');
  });
  it('measures the line from the second-last defender or the ball', () => { clear(); men(1).forEach((d, i) => w.put(d, 20 + i, 0, 0)); w.ball.x = 0; expect(offsideLine(w, 0)).toBeCloseTo(29); w.ball.x = 40; expect(offsideLine(w, 0)).toBeCloseTo(40); });
  it('gives a penalty for a foul in the area and a free kick outside it', () => { clear(); const a = men(0)[8]!, d = men(1)[2]!; w.put(a, 44, 3, 0); foul(d.id, a.id); expect(run(9, () => !!w.set)).toBe(true); expect(w.set!.kind).toBe('penalty'); expect(w.set!.x).toBeCloseTo(GOAL.X - 11); const inside = w.actors.filter((q) => q.id !== w.set!.taker && !q.keeper && w.inBox(1, q.x, q.z)); expect(inside).toHaveLength(0); make(); clear(); const b = men(0)[8]!; w.put(b, 30, 3, 0); w.drop(-20, 0); foul(men(1)[2]!.id, b.id); run(9, () => !!w.set); expect(w.set!.kind).toBe('free'); expect(w.set!.team).toBe(0); });
  it('plays advantage while the fouled side keeps the ball, and comes back if they lose it', () => {
    clear(); w.put(men(1)[0]!, 42, 5, 0); const [a, b] = [men(0)[8]!, men(0)[7]!]; w.put(a, 20, 0, 0); w.put(b, 22, 3, Math.PI / 2); w.give(b); foul(men(1)[2]!.id, a.id); expect(w.dead).toBe(false); expect(run(2.5, () => m.notes.some((n) => n.text === 'Advantage'))).toBe(true); expect(w.dead).toBe(false);
    make(); clear(); w.put(men(1)[0]!, 42, 5, 0); const [c, d] = [men(0)[8]!, men(0)[7]!], t = men(1)[4]!; w.put(c, 20, 0, 0); w.put(d, 22, 3, Math.PI / 2); w.put(t, 24, 8, 0); w.give(d); foul(men(1)[2]!.id, c.id); run(0.3); w.give(t); run(0.2); expect(w.dead).toBe(true); expect(m.notes.some((n) => n.text === 'Free kick')).toBe(true);
  });
  it('books players, sends them off for a second yellow and plays on with ten', () => { clear(); let yellow = 0; const d = men(1)[4]!, a = men(0)[4]!; for (let i = 0; i < 80 && d.active; i++) { w.dead = false; m.phase = 'play'; w.put(a, -20, 0, 0); w.drop(40, 20); foul(d.id, a.id, { slide: true, back: true }); run(6, () => !!w.set); if (d.active && m.booked(d.id)) yellow = m.booked(d.id); clear(); } expect(yellow).toBe(1); expect(d.active).toBe(false); expect(m.stats[1].red).toBe(1); const l = w.actors.filter((q) => q.team === 1 && q.active); expect(l).toHaveLength(10); expect(new Set(l.map((q) => q.slot)).size).toBe(10); });
  it('sends a player off for denying a clear chance', () => { clear(); for (const d of men(1)) w.put(d, 0, d.z, 0); const a = men(0)[8]!; w.put(a, 30, 2, Math.PI / 2); w.drop(31, 2); foul(men(1)[3]!.id, a.id); run(6, () => !!w.set); expect(m.stats[1].red).toBe(1); });
});

describe('running a match', () => {
  it('makes changes at the next stoppage and never more than five', () => { make(); const p = m.bench[0].filter((q) => q.role !== 'GK'); expect(m.substitute(0, 5, p[0]!)).toBe(true); const old = w.actors[5]!.name; expect(m.waiting(5)).toBe(p[0]); run(1); expect(w.actors[5]!.name).toBe(old); w.dead = false; w.set = null; m.phase = 'play'; w.drop(0, 33.9, 0, 9); run(10, () => m.stats[0].subs === 1); expect(w.actors[5]!.name).toBe(p[0]!.name); expect(w.actors[5]!.fit).toBeGreaterThan(0.99); let n = 1; for (let i = 1; i < 6; i++) if (m.substitute(0, 5 + i, p[i]!)) n++; expect(n).toBe(MAX_SUBS); expect(m.bench[0]).not.toContain(p[0]); });
  it('keeps every slot filled when the shape changes', () => { make(); for (const f of SHAPES) { m.reshape(w, 0, f); expect(new Set(w.actors.filter((a) => a.team === 0).map((a) => a.slot)).size).toBe(11); } });
  it('turns round at half time and ends at full time', () => { make({ half: 0.5 }); expect(run(200, () => m.phase === 'half')).toBe(true); m.second(w); expect(w.attack(0)).toBe(-1); expect(w.set!.team).toBe(1); for (const a of w.actors) if (a.id !== w.set!.taker) expect(a.x * w.attack(a.team)).toBeLessThan(0.5); expect(run(200, () => m.phase === 'full')).toBe(true); expect(m.result).not.toBeNull(); });
  it('counts a goal for the side attacking that end, in both halves', () => { make(); clear(); w.drop(51.6, 2.6, 14, 0); w.lastTeam = 0; run(1, () => w.dead); expect(m.score2).toEqual([1, 0]); make(); m.phase = 'half'; m.second(w); clear(); for (const a of w.actors) w.put(a, 0, -30 + a.id * 2, 0); w.drop(51.6, 2.6, 14, 0); run(1, () => w.dead); expect(m.score2).toEqual([0, 1]); });
  it('scores most penalties but not all of them', () => { let g = 0; const N = 40; for (let i = 0; i < N; i++) { make({}, 900 + i); clear(); w.ai = m.brain.ai; const a = men(0)[8]!; w.put(a, 44, 0, 0); foul(men(1)[1]!.id, a.id); run(9, () => !!w.set); run(5, () => !w.set); run(1.6, () => w.dead || w.holder !== null); if (m.score2[0]) g++; expect(Math.abs(w.actors[11]!.x)).toBeLessThan(GOAL.X + 0.6); } expect(g / N).toBeGreaterThan(0.6); expect(g / N).toBeLessThan(0.92); }, 30000);
  it('lets you switch player by button, by direction and automatically', () => {
    make({ robots: false }); clear(); const o = men(1)[5]!, a = men(0)[2]!, b = men(0)[3]!; w.put(o, 0, 0, -Math.PI / 2); w.put(a, -6, 1, 0); w.put(b, -9, -6, 0); w.controlled = men(0)[9]!.id; w.put(w.me, 25, 20, 0); w.give(o); w.switchPlayer(); expect(w.controlled).toBe(a.id); w.switchPlayer(); expect(w.controlled).not.toBe(a.id); w.controlled = a.id; w.switchTo(Math.atan2(b.x - a.x, b.z - a.z)); expect(w.controlled).toBe(b.id);
    const far = men(0)[9]!; w.controlled = far.id; m.switching = 'manual'; run(1.5); expect(w.controlled).toBe(far.id); m.switching = 'auto'; run(1.5); expect(w.controlled).not.toBe(far.id);
  });
  it('gives you the keeper when he has the ball, and an outfield player after the throw', () => { make({ robots: false }); clear(); const k = w.actors[0]!; w.drop(k.x + 3, k.z, -7, 0); expect(run(2, () => w.holder === k.id)).toBe(true); run(0.1); expect(w.controlled).toBe(k.id); Object.assign(w.user, { mx: 1, mz: 0, pass: true }); run(0.2); w.user.pass = false; expect(run(2, () => w.holder === null)).toBe(true); run(0.1); expect(w.me.keeper).toBe(false); });
  it('does not let a tackle disturb a ball that is waiting to be kicked', () => { make({ robots: false }); clear(); const a = men(1)[5]!, me = men(0)[4]!; w.put(a, 10, 0, 0); w.place('free', a, 10, 0, -Math.PI / 2, 1.6, 9.15); w.put(me, 8.6, 0, Math.PI / 2); w.controlled = me.id; Object.assign(w.user, { mx: 1, shoot: true }); run(0.2); w.user.shoot = false; Object.assign(w.user, { lob: true }); run(1); expect(Math.hypot(w.ball.x - 10, w.ball.z)).toBeLessThan(0.05); expect(w.owner).toBe(a.id); });
  it('never sticks when the person playing does nothing at all', () => { make({ robots: false, half: 1, level: 1 }); m.switching = 'auto'; run(150, () => m.phase === 'half'); expect(w.actors.every((a) => Number.isFinite(a.x) && Math.abs(a.x) <= FIELD.X + 4)).toBe(true); });
});
