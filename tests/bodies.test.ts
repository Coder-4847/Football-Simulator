import { appendFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Animator } from '../src/anim/animator';
import { bodyOf } from '../src/anim/body';
import { J, type MotionDB } from '../src/anim/motion';
import { angDiff } from '../src/core/math';
import { CLUBS } from '../src/game/clubs';
import { Match } from '../src/game/match';
import { World } from '../src/sim/world';
import { loadDB } from './helpers';

let db: MotionDB; beforeAll(() => { db = loadDB(); });
const pct = (l: number[], q: number): number => l.slice().sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))] ?? 0, D = 180 / Math.PI;
const say = (...a: unknown[]): void => { console.log(...a); if (process.env.OUT) appendFileSync(process.env.OUT, a.join(' ') + '\n'); };
type P2 = [number, number];
/** real matches between computer teams, every player animated, and what the bodies did when the ball was played */
function watch(seeds: number[], secs: number) {
  const R = { body: [] as number[], swing: [] as number[], kickBend: [] as number[], tapBend: [] as number[], root: [] as number[], lag: [] as number[], gap: [] as number[], clips: new Map<string, number>(), frames: 0, trans: 0, fast: 0, fastTrans: 0, slip: 0, ground: 0, why: [] as string[], drop: [] as number[] };
  for (const s of seeds) {
    const w = new World(s), m = new Match({ home: CLUBS[s % 20]!, away: CLUBS[(s + 4) % 20]!, level: 2, half: 4, robots: true }); m.start(w); const A = w.actors.map((a) => { const q = new Animator(db); q.teleport(a); return q; }), hits = A.map(() => 0), was: P2[][] = A.map(() => [[0, 0], [0, 0]]), run = A.map(() => [0, 0]);
    const mid = (q: Animator, f: number): P2 => { const j = f ? J.footR : J.footL; return [(q.P[j * 3]! + q.P[j * 3 + 3]!) / 2, (q.P[j * 3 + 2]! + q.P[j * 3 + 5]!) / 2]; };
    for (let i = 0; i < 60 * secs; i++) {
      const K0: any[] = []; const K: Array<{ by: number; dir: number; foot: number; kind: string }> = [];
      for (let j = 0; j < 2; j++) { w.step(1 / 120); const ev = w.events.splice(0); K0.push(...ev.filter((e) => e.type === 'touch')); for (const e of ev) if (e.type === 'kick' && (e.strike === 'foot' || e.strike === 'volley')) K.push({ by: e.by, dir: Math.atan2(w.ball.vx, w.ball.vz), foot: w.actors[e.by]!.act?.foot ?? 1, kind: w.actors[e.by]!.act?.kind ?? '' }); m.step(w, 1 / 120, ev); }
      w.actors.forEach((a, k) => {
        if (!a.active || a.keeper) return; const q = A[k]!, t0 = q.transitions, h0 = q.P[1]!, sp = Math.hypot(a.vx, a.vz); for (const f of [0, 1]) was[k]![f] = mid(q, f); q.update(a, a.skill, a.move, 1 / 60, bodyOf(w, a, false, a.down !== null)); a.steps = q.steps; if (i > 5 && m.phase === 'play' && !a.down && !a.duel && a.act?.kind !== 'getup' && a.act?.kind !== 'getupf' && a.act?.kind !== 'cele') R.drop.push(Math.abs(q.P[1]! - h0) * 60);
        if (m.phase === 'play') { R.frames++; R.trans += q.transitions - t0; if (sp > 6) { R.fast++; R.fastTrans += q.transitions - t0; } for (const f of [0, 1]) { const j = f ? J.toeR : J.toeL, h = q.P[j * 3 + 1]! - db.sk.rest[j]![1]!, n = mid(q, f), v = Math.hypot(n[0] - was[k]![f]![0], n[1] - was[k]![f]![1]) * 60; if (h < 0.012) { R.ground++; if (!q.planted[f] && v > 0.6) { run[k]![f]!++; if (run[k]![f]! > 3) R.slip++; } else run[k]![f] = 0; } else run[k]![f] = 0; } }
        const hit = K.find((e) => e.by === k); if (q.hits > hits[k]!) { hits[k] = q.hits; const kick = !!a.act && Math.abs(a.act.t) < 0.03 && !!hit; (kick ? R.kickBend : R.tapBend).push(q.bent * 100); if (process.env.TAPS && !kick) { const e = K0.find((e: any) => e.by === k); say('TAP', (q.bent * 100).toFixed(0), e?.kind ?? '-', a.trick ? 'trick' : '', db.clip(q.frame).name, 'v', sp.toFixed(1), 'lat/fwd', (((a.tap?.x ?? 0) - a.x) * Math.cos(a.face) - ((a.tap?.z ?? 0) - a.z) * Math.sin(a.face)).toFixed(2), (((a.tap?.x ?? 0) - a.x) * Math.sin(a.face) + ((a.tap?.z ?? 0) - a.z) * Math.cos(a.face)).toFixed(2)); } if (kick) R.gap.push(q.gap * 100); }
        if (!hit) return; const n = mid(q, hit.foot), o = was[k]![hit.foot]!, dx = n[0] - o[0], dz = n[1] - o[1], b = Math.abs(angDiff(hit.dir, q.yaw)) * D, c = Math.abs(angDiff(hit.dir, Math.atan2(dx, dz))) * D, name = db.clip(q.frame).name; R.clips.set(name, (R.clips.get(name) ?? 0) + 1); R.body.push(b); R.root.push(Math.hypot(q.x - a.x, q.z - a.z) * 100); R.lag.push(Math.abs(angDiff(q.yaw, a.face)) * D);
        if (Math.hypot(dx, dz) > 0.02) R.swing.push(c); R.why.push(`${hit.kind} ${name} foot ${hit.foot} ball-body ${(angDiff(hit.dir, q.yaw) * D).toFixed(0)} ball-swing ${(angDiff(hit.dir, Math.atan2(dx, dz)) * D).toFixed(0)} boot ${(Math.hypot(dx, dz) * 60).toFixed(1)} m/s bend ${(q.bent * 100).toFixed(0)} yaw-face ${(angDiff(q.yaw, a.face) * D).toFixed(0)} v ${sp.toFixed(1)}`);
      });
    }
  }
  return R;
}
describe('bodies match the ball', () => {
  it('in real matches', () => {
    const R = watch((process.env.SEEDS ?? '3,8,5,12,7,14,9,17').split(',').map(Number), +(process.env.SECS ?? 60)), q = (n: string, l: number[], u: string): void => say(n, 'n', l.length, 'p50', pct(l, 0.5).toFixed(1), 'p90', pct(l, 0.9).toFixed(1), u); if (process.env.WHY) R.why.forEach((l) => say(l));
    q('ball v body', R.body, 'deg'); q('ball v swing', R.swing, 'deg'); q('leg bend, kicks', R.kickBend, 'cm'); q('leg bend, touches', R.tapBend, 'cm'); q('body v simulated spot', R.root, 'cm'); q('body v simulated facing', R.lag, 'deg'); q('gap to ball, kicks', R.gap, 'cm');
    say('hips up and down, m/s: 99.9% under', pct(R.drop, 0.999).toFixed(2), 'worst', Math.max(...R.drop.slice(0, 1e5)).toFixed(2));
    say('switches a second', ((R.trans / R.frames) * 60).toFixed(2), 'running fast', ((R.fastTrans / R.fast) * 60).toFixed(2), '| sliding feet %', ((100 * R.slip) / R.ground).toFixed(2), '| kick clips used', R.clips.size);
    if (process.env.SEEDS) return; // a part of the sample is only for looking at
    expect(R.body.length).toBeGreaterThan(100); expect(R.tapBend.length).toBeGreaterThan(200);
    // the boot swings the way the ball goes and the body is turned to it
    expect(pct(R.swing, 0.9)).toBeLessThan(20); expect(pct(R.body, 0.9)).toBeLessThan(35);
    // the clip already brings the boot to the ball; the leg is only corrected a little
    expect(pct(R.kickBend, 0.5)).toBeLessThan(8); expect(pct(R.tapBend, 0.5)).toBeLessThan(15); expect(pct(R.gap, 0.95)).toBeLessThan(5);
    // smooth: few changes of clip, no skating, no jolts
    expect((R.trans / R.frames) * 60).toBeLessThan(2.5); expect(R.slip / R.ground).toBeLessThan(0.02); expect(pct(R.drop, 0.999)).toBeLessThan(3); expect(R.clips.size).toBeGreaterThan(40);
  }, 120000);
});
