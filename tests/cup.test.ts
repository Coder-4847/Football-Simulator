import { describe, expect, it } from 'vitest';
import { alive, champion, groupTable, inGroups, mine, newCup, report, simulate, total, winner } from '../src/game/cup';
import { CLUBS } from '../src/game/clubs';
import { Match } from '../src/game/match';
import { World } from '../src/sim/world';
import { newPad } from '../src/sim/world';
import { mulberry } from '../src/core/math';

const STEP = 1 / 120;
describe('the cup', () => {
  for (const f of ['groups', 'knockout'] as const) it(`${f}: runs to one champion and survives being saved`, () => { for (let s = 1; s < 25; s++) { let c = newCup('cot', f, s); expect(new Set(c.clubs).size).toBe(16); expect(c.clubs).toContain('cot'); while (c.at < total(c)) { const m = mine(c); report(c, m ? [m.a === 'cot' ? 3 : 0, m.a === 'cot' ? 0 : 3] : undefined); c = JSON.parse(JSON.stringify(c)); } expect(champion(c)).toBe('cot'); } });
  it('puts a loser out and still finds a champion', () => { const c = newCup('mer', 'knockout', 5), m = mine(c)!; report(c, m.a === 'mer' ? [0, 1] : [1, 0]); expect(alive(c)).toBe(false); while (c.at < total(c)) report(c); expect(champion(c)).not.toBe('mer'); });
  it('sends the top two of each group on, and they never meet at once', () => { for (let s = 1; s < 20; s++) { const c = newCup('cot', 'groups', s); while (inGroups(c)) report(c); const q = c.rounds[3]!; expect(q.length).toBe(4); for (const t of q) expect(Math.floor(c.clubs.indexOf(t.a) / 4)).not.toBe(Math.floor(c.clubs.indexOf(t.b) / 4)); for (let g = 0; g < 4; g++) { const T = groupTable(c, g); expect(T.every((r) => r.p === 3)).toBe(true); expect(T[0]!.pts).toBeGreaterThanOrEqual(T[1]!.pts); } } });
  it('favours stronger clubs without making them certain', () => { const r = mulberry(3); let w = 0; for (let i = 0; i < 600; i++) { const t = { a: 'cas', b: 'lar', ...simulate('cas', 'lar', r, false) }; if (winner(t) === 'cas') w++; } expect(w / 600).toBeGreaterThan(0.65); expect(w / 600).toBeLessThan(0.95); });
});
describe('extra time and penalties', () => {
  it('knows when a shoot-out is settled', () => { expect(Match.settled([1, 1, 1], [0, 0, 0])).toBe(true); expect(Match.settled([1, 1, 1], [0, 0])).toBe(false); expect(Match.settled([1, 1, 1, 1, 1], [1, 1, 1, 1])).toBe(false); expect(Match.settled([1, 1, 1, 1, 1], [1, 1, 1, 1, 0])).toBe(true); expect(Match.settled([1, 1, 1, 1, 1, 0], [1, 1, 1, 1, 1])).toBe(false); });
  it('a level cup tie goes to extra time, then penalties, and somebody wins', () => {
    let kicks = 0, scored = 0; for (let s = 1; s <= 6; s++) { const w = new World(s), m = new Match({ home: CLUBS[0]!, away: CLUBS[s]!, level: 2, half: 2, robots: true, knockout: true }); m.start(w); const seen = new Set<number>(); let i = 0; for (; i < 120 * 60 * 12 && m.phase !== 'full'; i++) { if (m.half < 5 && m.t < 100) { m.t = 119; m.score2 = [1, 1]; } w.step(STEP); m.step(w, STEP, w.events.splice(0)); if (m.half < 5) m.score2 = [1, 1]; seen.add(m.half); if (m.phase === 'half') m.second(w); } expect([...seen]).toEqual([1, 2, 3, 4, 5]); expect(m.phase).toBe('full'); expect(m.winner).not.toBeNull(); expect(Match.settled(...m.pens)).toBe(true); kicks += m.pens.flat().length; scored += m.pens.flat().reduce((a, b) => a + b, 0); }
    console.log('pens', kicks, scored); expect(scored / kicks).toBeGreaterThan(0.5); expect(scored / kicks).toBeLessThan(0.95);
  });
});
describe('two people', () => {
  const play = (duo: 'versus' | 'coop', s: number): { w: World; m: Match; moved: [number, number] } => { const w = new World(s), m = new Match({ home: CLUBS[0]!, away: CLUBS[1]!, level: 2, half: 2, duo }); m.start(w); const moved: [number, number] = [0, 0]; for (let i = 0; i < 120 * 60; i++) { const t = i * STEP; w.seats.forEach((q, k) => { const a = w.actors[q.id]!; Object.assign(q.pad, newPad(), { mx: w.attack(q.team) * 0.8, mz: Math.sin(t * (1 + k)) * 0.6, sprint: t % 3 > 2, pass: (t + k * 0.6) % 1.6 > 1.35 }); moved[k]! += Math.hypot(a.vx, a.vz) * STEP; }); w.step(STEP); m.step(w, STEP, w.events.splice(0)); if (m.phase === 'half') m.second(w); expect(w.seats[0]!.id).not.toBe(w.seats[1]!.id); for (const q of w.seats) { const a = w.actors[q.id]!; expect(a.team).toBe(q.team); } } return { w, m, moved }; };
  for (const duo of ['versus', 'coop'] as const) it(`${duo}: both are always on a player of their own side, and both can play`, () => { const { w, m, moved } = play(duo, 3); expect(w.seats[1]!.team).toBe(duo === 'versus' ? 1 : 0); expect(moved[0]).toBeGreaterThan(60); expect(moved[1]).toBeGreaterThan(60); expect(m.t).toBeGreaterThan(20); expect(w.actors.length).toBe(22); });
});
