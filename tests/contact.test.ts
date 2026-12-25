import { beforeAll, describe, expect, it } from 'vitest';
import { Animator } from '../src/anim/animator';
import { J, NJ, type MotionDB } from '../src/anim/motion';
import { mulberry } from '../src/core/math';
import { NORMAL, trainingAI } from '../src/sim/ai';
import { PRO, World } from '../src/sim/world';
import { loadDB } from './helpers';

let db: MotionDB; beforeAll(() => { db = loadDB(); });
const pct = (l: number[], q: number): number => l.slice().sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))] ?? 0;
describe('boot meets ball', () => {
  it('kicks and dribble touches connect, and the ball leaves within one frame of contact', () => {
    const r = mulberry(2), G: Record<string, number[]> = {}, late: number[] = [], pops: number[] = [];
    for (let k = 0; k < 110; k++) {
      const w = new World(k + 1), a = w.add({ team: 0, x: 10, z: 0, face: Math.PI / 2 }), an = new Animator(db); w.add({ team: 0, x: 30, z: 8, face: 0 }); w.ai = trainingAI(NORMAL, true); w.give(a); an.teleport(a); let hits = 0, n = 0; const v = k % 3, d0 = r() * 6.28, d1 = d0 + (r() - 0.5) * 4, b = (['pass', 'shoot', 'through', 'lob', 'shoot'] as const)[k % 5]!, fin = k % 10 >= 5; let struck = -1, touch = -1; const last = new Float32Array(NJ * 3), vel = new Float32Array(NJ * 3);
      for (let t = 0; t < 2.6; t += 1 / 60) {
        const d = t < 1.1 ? d0 : d1; w.user.mx = v ? Math.sin(d) : t > 1.1 ? Math.sin(d) * 0.5 : 0; w.user.mz = v ? Math.cos(d) : t > 1.1 ? Math.cos(d) * 0.5 : 0; w.user.sprint = v === 2; w.user.finesse = fin; w.user[b] = t > 1.1 && t < 1.45;
        const act = a.act; a.swing = an.swing; w.step(1 / 120); w.step(1 / 120); an.update(a, a.skill, a.move, 1 / 60, a); if (w.events.some((e) => e.type === 'kick') && struck < 0) struck = t; w.events.length = 0;
        if (an.hits > hits) { hits = an.hits; const kind = a.kick || (act && act.t < 0.02 && act.t > -0.02 && a.tap?.t !== act.t && !(a.tap && Math.abs(a.tap.t) < 0.02)) ? (act?.kind ?? 'tap') : 'tap'; (G[kind] ??= []).push(an.gap); if (an.gap > 0.05 && process.env.V) console.log(kind, 'v', v, 'gap', an.gap.toFixed(2), 'spd', Math.hypot(a.vx, a.vz).toFixed(1), 'ball rel', ((x: number, z: number) => `${(x * Math.cos(a.face) - z * Math.sin(a.face)).toFixed(2)} ${(x * Math.sin(a.face) + z * Math.cos(a.face)).toFixed(2)}`)((kind === 'tap' ? a.tap : act)!.x - a.x, (kind === 'tap' ? a.tap : act)!.z - a.z), 'root', Math.hypot(an.x - a.x, an.z - a.z).toFixed(2), 'yaw', ((an.yaw - a.face) * 57).toFixed(0), 'foot', act?.foot); if (kind !== 'tap' && touch < 0) touch = t; }
        if (n++ > 4) for (const j of [J.head, 8, 12, J.toeL, J.toeR, 0]) { let q = 0; for (let c = 0; c < 3; c++) { const nv = (an.P[j * 3 + c]! - last[j * 3 + c]!) * 60; q += (nv - vel[j * 3 + c]!) ** 2; } pops.push(Math.sqrt(q)); }
        for (let c = 0; c < NJ * 3; c++) { vel[c] = (an.P[c]! - last[c]!) * 60; last[c] = an.P[c]!; }
      }
      if (struck >= 0 && touch >= 0) late.push(Math.abs(struck - touch) * 60);
    }
    for (const [k, l] of Object.entries(G)) console.log(k, 'n', l.length, 'gap cm median', (pct(l, 0.5) * 100).toFixed(1), 'p90', (pct(l, 0.9) * 100).toFixed(1), 'max', (pct(l, 1) * 100).toFixed(1));
    console.log('frames between boot contact and launch: max', pct(late, 1).toFixed(1), 'of', late.length, '| speed jump p99.9', pct(pops, 0.999).toFixed(1), 'max', pct(pops, 1).toFixed(1));
    expect(late.length).toBeGreaterThan(90); expect(pct(late, 1)).toBeLessThanOrEqual(1.01); for (const [k, l] of Object.entries(G)) expect(pct(l, 0.9), k).toBeLessThan(k === 'tap' ? 0.08 : 0.05);
  });
  it('keeper gets hands to the ball', () => {
    const g: number[] = []; for (let k = 0; k < 40; k++) { const w = new World(k + 5), a = w.add({ team: 0, x: 34, z: (k % 7) - 3, face: Math.PI / 2 }), q = w.add({ team: 1, x: 51, z: 0, face: -Math.PI / 2, keeper: true, skill: { ...PRO, keeping: 85 } }), an = new Animator(db); w.ai = trainingAI(NORMAL); w.give(a); an.teleport(q); const mid = Math.atan2(52.5 - a.x, -a.z) + ((k % 9) - 4) * 0.14; let saved = false, hits = 0;
      for (let t = 0; t < 2.4; t += 1 / 60) { w.user.mx = Math.sin(mid); w.user.mz = Math.cos(mid); w.user.shoot = t > 0.1 && t < 0.1 + 0.25 + (k % 4) * 0.1; w.step(1 / 120); w.step(1 / 120); an.update(q, q.skill, q.move, 1 / 60, { act: q.act, tap: null, ready: true }); if (w.events.some((e) => e.type === 'save')) saved = true; w.events.length = 0; if (an.hits > hits) { hits = an.hits; g.push(an.gap); } } void saved; }
    console.log('keeper n', g.length, 'median cm', (pct(g, 0.5) * 100).toFixed(1), 'p90', (pct(g, 0.9) * 100).toFixed(1)); expect(g.length).toBeGreaterThan(20); expect(pct(g, 0.5)).toBeLessThan(0.12);
  });
});
