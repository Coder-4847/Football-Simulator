import { appendFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CLUBS } from '../src/game/clubs';
import { Match } from '../src/game/match';
import { World } from '../src/sim/world';

/**
 * Computer against computer, whole matches: two six-minute halves for ninety minutes on the clock.
 * A handful run with the other tests. For the full season: MATCHES=50 FIRST=0 npx vitest run league (and FIRST=50, 100, 150 alongside).
 */
const N = Number(process.env.MATCHES ?? 4), FIRST = Number(process.env.FIRST ?? 0), LEVEL = Number(process.env.LEVEL ?? 2), DT = 1 / 120;
it(`plays ${N} believable matches`, () => {
  const rows: number[][] = []; let worst = 0;
  for (let i = FIRST; i < FIRST + N; i++) {
    const w = new World(1000 + i), h = i % 9, m = new Match({ home: CLUBS[h]!, away: CLUBS[(h + 1 + (Math.floor(i / 9) % 8)) % 9]!, level: LEVEL, ownLevel: LEVEL, half: 6, robots: true }); m.start(w); let k = 0;
    for (; k < 120 * 1500 && m.phase !== 'full'; k++) { w.step(DT); const ev = w.events.splice(0); m.step(w, DT, ev); m.notes.length = 0; if (m.phase === 'half') m.second(w); }
    expect(m.phase, `match ${i} finishes`).toBe('full'); expect(w.actors.every((a) => Number.isFinite(a.x + a.z))).toBe(true); worst = Math.max(worst, m.stuck); const [a, b] = m.stats; rows.push([a.shots + b.shots, a.goals + b.goals, a.good + b.good, a.passes + b.passes, a.fouls + b.fouls, a.corners + b.corners, a.offsides + b.offsides, a.yellow + b.yellow, a.red + b.red, m.restarts.penalty ?? 0, a.target + b.target, a.tackles + b.tackles, a.subs + b.subs, m.stuck, k * DT / 60, a.shots, b.shots]);
  }
  if (process.env.OUT) appendFileSync(process.env.OUT, rows.map((r) => r.join(' ') + '\n').join('')); const avg = (c: number): number => rows.reduce((s, r) => s + r[c]!, 0) / rows.length, full = N >= 40, acc = avg(2) / avg(3);
  console.log(`shots per team ${(avg(0) / 2).toFixed(1)}, goals per match ${avg(1).toFixed(2)}, passes ${(100 * acc).toFixed(1)}%, longest still ball ${worst.toFixed(1)} s`);
  expect(acc).toBeGreaterThan(full ? 0.75 : 0.68); expect(acc).toBeLessThan(0.9); expect(avg(0) / 2).toBeGreaterThan(full ? 8 : 5); expect(avg(0) / 2).toBeLessThan(18); expect(avg(1)).toBeGreaterThan(full ? 2 : 0.4); expect(avg(1)).toBeLessThan(full ? 3.5 : 7); expect(worst).toBeLessThan(10);
}, 3600000);
