import { describe, expect, it } from 'vitest';
import { crossed, COURSES } from '../src/game/courses';
import { Attack, Behind, Finishing, FreePlay, hero, Passing, type Session } from '../src/game/session';
import { newPad, World, type Actor, type Pad } from '../src/sim/world';

const DT = 1 / 120;
function run(s: Session, secs: number, play: (w: World, t: number) => Partial<Pad>, seed = 3): { w: World; notes: string[]; t: number; ev: Record<string, number> } {
  const ev: Record<string, number> = {}, w = new World(seed), notes: string[] = []; s.start(w); let t = 0; for (; t < secs && !s.result; t += DT) { Object.assign(w.user, newPad(), play(w, t)); w.step(DT); const E = w.events.splice(0); for (const e of E) { const k = e.type === 'touch' ? `${e.kind}${w.actors[e.by]!.team}` : 'by' in e && e.by >= 0 ? `${e.type}${w.actors[e.by]!.team}` : e.type; ev[k] = (ev[k] ?? 0) + 1; } s.step(w, DT, E); for (const n of s.notes.splice(0)) notes.push(n.text); for (const a of w.actors) if (!Number.isFinite(a.x + a.z + w.ball.x)) throw new Error('lost a number'); } return { w, notes, t, ev };
}
const count = (n: string[]): string => JSON.stringify(n.reduce<Record<string, number>>((o, k) => ({ ...o, [k]: (o[k] ?? 0) + 1 }), {}));
/** a plain player: carries towards goal, veers from defenders, passes under pressure, aims for corners */
const striker = (w: World, t: number): Partial<Pad> => {
  const a = w.me, g = Math.atan2(52.5 - a.x, -a.z); if (w.owner !== a.id) { if (w.owner !== null || w.receiver !== null) return {}; const i = w.intercept(a), d = Math.atan2(i.x - a.x, i.z - a.z); return { mx: Math.sin(d), mz: Math.cos(d), sprint: true }; }
  const range = Math.hypot(52.5 - a.x, a.z), foe = w.actors.filter((o) => o.team === 1 && !o.keeper).sort((p, q) => w.dist(a, p) - w.dist(a, q))[0], fd = foe ? w.dist(a, foe) : 99;
  if (range < 20 || a.charge?.b === 'shoot') { const d = g + (Math.floor(t / 4) % 2 ? 0.52 : -0.52); return { mx: Math.sin(d), mz: Math.cos(d), shoot: (a.charge?.t ?? 0) < 0.5 }; }
  const m = w.actors.filter((o) => o.team === 0 && o.id !== a.id && w.dist(a, o) > 5).map((o) => ({ o, s: o.x * 0.3 + Math.min(8, ...w.actors.filter((q) => q.team === 1).map((q) => { const dx = o.x - a.x, dz = o.z - a.z, k = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(a.x + dx * k - q.x, a.z + dz * k - q.z) * 2; })) })).sort((p, q) => q.s - p.s)[0]?.o;
  if (m && (fd < 5 || a.charge)) { const d = Math.atan2(m.x - a.x, m.z - a.z); return { mx: Math.sin(d), mz: Math.cos(d), pass: (a.charge?.t ?? 0) < 0.22 }; }
  const veer = foe && fd < 7 ? (Math.sin(Math.atan2(foe.x - a.x, foe.z - a.z) - g) > 0 ? -0.8 : 0.8) : 0; return { mx: Math.sin(g + veer), mz: Math.cos(g + veer), sprint: fd > 7 };
};
describe('training modes', () => {
  it('attack v defence keeps restarting and counts goals', () => { const s = new Attack({ mates: 3, defenders: 2, keeper: true }), r = run(s, 240, striker); console.log('events', JSON.stringify(r.ev)); console.log('attack: goals', s.goals, 'shots', s.shots, 'on target', s.onTarget, count(r.notes)); expect(s.shots).toBeGreaterThan(8); expect(s.goals).toBeGreaterThan(0); expect(s.onTarget).toBeLessThanOrEqual(s.shots); });
  it('attack works with every squad size', () => { for (const mates of [0, 5]) for (const defenders of [0, 4]) for (const keeper of [true, false]) { const s = new Attack({ mates, defenders, keeper }); run(s, 25, striker); expect(s.shots + s.passes).toBeGreaterThanOrEqual(0); } });
  it('finishing always reaches the end', () => { for (const play of [striker, (): Partial<Pad> => ({})]) { const s = new Finishing(), r = run(s, 150, play); console.log('finishing', s.result?.score, 'in', r.t.toFixed(0), 's', count(r.notes)); expect(s.result).not.toBeNull(); } });
  it('passing: aiming at the lit player scores', () => {
    const s = new Passing(), r = run(s, 60, (w, t) => { const a = w.me, m = w.actors[s.lit!]!; if (w.owner !== a.id || a.id === s.lit) return {}; const d = Math.atan2(m.x - a.x, m.z - a.z); return { mx: Math.sin(d) * 0.9, mz: Math.cos(d) * 0.9, pass: t % 0.7 < 0.2 }; }); console.log('passing', s.result?.score, count(r.notes)); expect(s.result).not.toBeNull(); expect(s.score).toBeGreaterThan(200);
  });
  it('in behind: through balls beat the back line and it always ends', () => {
    const play = (bad: boolean) => (w: World): Partial<Pad> => { const a = w.me; if (a.id !== 0) return w.owner === a.id ? striker(w, 1) : { mx: 1, sprint: true }; if (bad) return {}; const room = (q: Actor): number => Math.min(...w.actors.filter((o) => o.team === 1 && !o.keeper).map((o) => Math.abs(o.z - q.z))), m = room(w.actors[1]!) > room(w.actors[2]!) ? w.actors[1]! : w.actors[2]!, d = Math.atan2(m.x + 5 - a.x, m.z - a.z); return { mx: Math.sin(d), mz: Math.cos(d), through: (a.charge?.t ?? 0) < 0.35 }; };
    for (const bad of [false, true]) { const s = new Behind(), r = run(s, 170, play(bad)); console.log('in behind', s.result?.score, 'in', r.t.toFixed(0), 's', count(r.notes)); expect(s.result).not.toBeNull(); if (bad) expect(s.score).toBe(0); else expect(s.score).toBeGreaterThan(900); }
  });
  it('free training gives the ball back after it leaves the pitch', () => { const s = new FreePlay(), r = run(s, 30, (w, t) => (t < 8 ? { mx: 1, sprint: true, pass: t % 2 < 0.5 } : {})); expect(r.w.dead).toBe(false); });
  it('dribble slalom can be finished with the ball and its medals are fair', () => {
    const c = COURSES.find((q) => q.ball)!, times: string[] = []; let best = 99, plain = 99;
    for (const sprint of [0, 0.35, 0.7]) for (const past of [0.2, 0.5, 0.8, 1.2]) for (const cut of [0, 0.5, 0.9]) {
      const w = new World(1), a = hero(w, c.start.x, c.start.z, c.start.face); w.give(a); let n = 0, t = 0;
      for (; t < 40 && n < c.gates.length; t += DT) { const g = c.gates[n]!, x = a.x, z = a.z, side = n < 7 ? -Math.sign(g.z) * cut : 0, tx = g.x + past - a.x, tz = g.z + side - a.z, l = Math.hypot(tx, tz); Object.assign(w.user, newPad(), { mx: tx / l, mz: tz / l, sprint: t % 1 < sprint }); w.step(DT); w.events.length = 0; if (crossed(g, x, z, a.x, a.z) && w.dist(a, w.ball) < 2.4) n++; else if (a.x > g.x + 1.6) break; }
      if (n === c.gates.length) { times.push(t.toFixed(1)); best = Math.min(best, t); if (!sprint) plain = Math.min(plain, t); }
    }
    console.log('dribble slalom: best', best.toFixed(1), 'no sprint', plain.toFixed(1), 'finished', times.length, '/ 36, gold', c.gold); expect(plain).toBeLessThan(c.bronze); expect(best).toBeLessThan(c.gold); expect(best).toBeGreaterThan(c.gold * 0.8);
  });
});
