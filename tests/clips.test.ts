import { beforeAll, describe, expect, it } from 'vitest';
import { Animator } from '../src/anim/animator';
import type { MotionDB } from '../src/anim/motion';
import { SmallSided } from '../src/game/session';
import { matchAI, RIVAL } from '../src/sim/ai';
import { startDuel } from '../src/sim/duels';
import { newPad, World } from '../src/sim/world';
import { loadDB } from './helpers';

const DT = 1 / 120, pct = (l: number[], q: number): number => l.slice().sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))] ?? 0;
let db: MotionDB; beforeAll(() => { db = loadDB(); });
describe('clips', () => {
  it('there are over 250, and games really use a wide spread of them', () => {
    const seen = new Set<string>(), all = new Set(Array.from({ length: db.frames }, (_, f) => db.clip(f).name)); expect(all.size).toBeGreaterThan(250);
    for (const n of [3, 1] as const) for (const seed of [1, 2, 3]) { const s = new SmallSided(n, 100), w = new World(seed), ai = matchAI(RIVAL); s.start(w); const an = w.actors.map((a) => { const q = new Animator(db); q.teleport(a); return q; });
      for (let t = 0; t < 130 && !s.result; t += 2 * DT) { for (let k = 0; k < 2; k++) { Object.assign(w.user, newPad()); ai(w, w.me, DT); Object.assign(w.user, w.me.pad); w.step(DT); s.step(w, DT, w.events.splice(0)); } s.notes.length = 0; w.actors.forEach((a, i) => { an[i]!.update(a, a.skill, a.move, 2 * DT, { act: a.act, tap: a.tap, ready: a.keeper || w.holder === a.id, hold: (w.holder === a.id && !a.toss) || a.down !== null }); a.steps = an[i]!.steps; seen.add(db.clip(an[i]!.frame).name); }); } }
    console.log('clips in the file', all.size, 'seen in six short games', seen.size); expect(seen.size).toBeGreaterThan(200);
  }, 60000);
  it('a tackling boot reaches the ball', () => {
    for (const kind of ['stand', 'slide'] as const) { const G: number[] = []; for (let k = 0; k < 60; k++) { const w = new World(k + 1), a = w.add({ team: 0, x: 0, z: 0, face: Math.PI / 2 }); w.give(a); w.user.mx = 0.4 + (k % 3) * 0.3; for (let i = 0; i < 120 + k * 2; i++) { w.step(DT); w.events.length = 0; } const o = w.add({ team: 1, x: a.x + (kind === 'slide' ? 3 : 2), z: ((k % 5) - 2) * 0.12, face: -Math.PI / 2, vx: kind === 'slide' ? -4 : 0 }), an = new Animator(db); w.fresh(); an.teleport(o); startDuel(w, o, kind); let won = false, hits = an.hits, gap = -1; for (let t = 0; t < 1; t += 2 * DT) { w.step(DT); w.step(DT); if (w.events.some((e) => e.type === 'tackle')) won = true; w.events.length = 0; an.update(o, o.skill, o.move, 2 * DT, { act: o.act, tap: null, hold: o.down !== null }); if (an.hits > hits) { hits = an.hits; if (gap < 0) gap = an.gap; } } if (won && gap >= 0) G.push(gap); } console.log(kind, 'won', G.length, '/ 60, boot to ball cm median', (pct(G, 0.5) * 100).toFixed(1), 'p90', (pct(G, 0.9) * 100).toFixed(1), 'max', (pct(G, 1) * 100).toFixed(1)); expect(G.length).toBeGreaterThan(30); expect(pct(G, 0.9)).toBeLessThan(0.05); }
  });
});
