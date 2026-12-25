import { describe, expect, it } from 'vitest';
import { angDiff, clamp01, mulberry } from '../src/core/math';
import { GOAL, newBall, stepBall } from '../src/sim/ball';
import { PASS_ASSIST, SHOT_ASSIST, solvePass, solveShot, strainOf, spread, type AssistLevel, type Mate, type PassKind, type ShotKind } from '../src/sim/kick';

const DEG = Math.PI / 180;
describe('passing assist', () => {
  it('never bends the aim past its cap in 10,000 random passes', () => {
    const r = mulberry(11), kinds: PassKind[] = ['ground', 'driven', 'through', 'ground', 'through'], air: PassKind[] = ['lob', 'cross', 'lobthrough']; let bent = 0, worst = 0;
    for (let k = 0; k < 10000; k++) {
      const lv: AssistLevel = (['semi', 'semi', 'assisted', 'manual'] as const)[k % 4]!, rule = PASS_ASSIST[lv], b = newBall((r() - 0.5) * 90, (r() - 0.5) * 60), mates: Mate[] = Array.from({ length: 6 }, (_, id) => ({ id, x: (r() - 0.5) * 100, z: (r() - 0.5) * 64, vx: (r() - 0.5) * 14, vz: (r() - 0.5) * 14 }));
      const q = solvePass(k % 40 === 0 ? air[(k / 40) % 3]! : kinds[k % 5]!, b, r() * 6.283 - Math.PI, r(), mates, rule), d = Math.abs(angDiff(q.given, q.asked)); expect(d).toBeLessThanOrEqual(rule.bend + 1e-9); if (lv === 'semi') { worst = Math.max(worst, d); if (d > 0.01) bent++; }
      if (q.kind !== 'lob' && q.kind !== 'cross' && q.kind !== 'lobthrough') expect(Math.abs(angDiff(Math.atan2(q.vx, q.vz), q.given))).toBeLessThan(1e-6);
    }
    expect(worst).toBeGreaterThan(9 * DEG); expect(bent).toBeGreaterThan(500);
  });
  it('sends the ball exactly where you aim when nobody is there', () => {
    const r = mulberry(3), mates: Mate[] = [{ id: 0, x: 20, z: 0, vx: 0, vz: 0 }];
    for (let k = 0; k < 400; k++) { const aim = (35 + r() * 290) * DEG + Math.PI / 2, b = newBall(), q = solvePass('ground', b, aim, 0.5, mates, PASS_ASSIST.semi); expect(q.target).toBeNull(); Object.assign(b, { vx: q.vx, vz: q.vz, wx: q.wx, wz: q.wz }); for (let i = 0; i < 90; i++) stepBall(b, 1 / 120); expect(Math.abs(angDiff(Math.atan2(b.x, b.z), aim))).toBeLessThan(0.5 * DEG); }
  });
  it('closes 40% of the power gap, no more', () => {
    const m: Mate[] = [{ id: 0, x: 30, z: 0, vx: 0, vz: 0 }], v = (p: number, l: AssistLevel): number => solvePass('ground', newBall(), Math.PI / 2, p, m, PASS_ASSIST[l]).vx; expect(v(0.1, 'manual')).toBeLessThan(v(0.1, 'semi')); expect(v(0.1, 'semi')).toBeLessThan(v(0.1, 'assisted')); expect(v(1, 'semi')).toBeLessThan(v(1, 'manual'));
  });
  it('lobs land near the man', () => {
    const m: Mate[] = [{ id: 0, x: 32, z: 4, vx: 0, vz: 0 }], q = solvePass('lob', newBall(), Math.atan2(32, 4), 0.45, m, PASS_ASSIST.semi), b = newBall(); Object.assign(b, { vx: q.vx, vy: q.vy, vz: q.vz, wx: q.wx, wy: q.wy, wz: q.wz }); let hit = false; while (!hit) stepBall(b, 1 / 120, () => { hit = true; }); expect(Math.hypot(b.x - 32, b.z - 4)).toBeLessThan(6);
  });
});
const flyTo = (kind: ShotKind, x: number, z: number, stick: number | null, p: number, lv: AssistLevel = 'semi'): { y: number; z: number; v: number } => { const b = newBall(x, z), q = solveShot(kind, b, stick, p, 1, SHOT_ASSIST[lv], 80, lv === 'manual'); Object.assign(b, { vx: q.vx, vy: q.vy, vz: q.vz, wx: q.wx, wy: q.wy, wz: q.wz }); const v = Math.hypot(q.vx, q.vy, q.vz); for (let i = 0; i < 480 && b.x < GOAL.X; i++) stepBall(b, 1 / 120, undefined, false); return { y: b.y, z: b.z, v }; };
describe('shooting', () => {
  it('assist never turns a shot past its cap', () => {
    const r = mulberry(8); for (let k = 0; k < 1500; k++) { const lv = (['semi', 'assisted', 'manual'] as const)[k % 3]!, b = newBall(20 + r() * 28, (r() - 0.5) * 50), q = solveShot((['shot', 'finesse', 'chip', 'low', 'power'] as const)[k % 5]!, b, r() * Math.PI, r(), 1, SHOT_ASSIST[lv], 80, lv === 'manual'); expect(Math.abs(angDiff(q.given, q.asked))).toBeLessThanOrEqual(SHOT_ASSIST[lv].bend + 1e-9); }
  });
  it('power sets height: tap low, medium in the net, full bar over', () => {
    const lo = flyTo('shot', 34, 0, Math.PI / 2, 0.15), mid = flyTo('shot', 34, 0, Math.PI / 2, 0.55), hi = flyTo('shot', 34, 0, Math.PI / 2, 1); console.log(lo, mid, hi); expect(lo.y).toBeLessThan(0.6); expect(mid.y).toBeGreaterThan(0.7); expect(mid.y).toBeLessThan(2.3); expect(hi.y).toBeGreaterThan(2.6);
  });
  it('the stick picks the corner, and too much puts it wide', () => {
    const at = (deg: number): number => flyTo('shot', 34, 0, (90 - deg) * DEG, 0.45).z; expect(Math.abs(at(0))).toBeLessThan(0.3); expect(at(35)).toBeGreaterThan(2); expect(at(35)).toBeLessThan(3.6); expect(at(-35)).toBeLessThan(-2); expect(at(75)).toBeGreaterThan(3.8);
  });
  it('finesse, chip and low shots arrive where they should', () => {
    const f = flyTo('finesse', 34, 8, 110 * DEG, 0.5), c = flyTo('chip', 36, 0, Math.PI / 2, 0.4), l = flyTo('low', 34, 0, 70 * DEG, 0.6); console.log(f, c, l); expect(Math.abs(f.z)).toBeLessThan(3.6); expect(f.y).toBeLessThan(2.4); expect(c.y).toBeLessThan(2.4); expect(l.y).toBeLessThan(0.6);
  });
  it('a balanced strike is accurate; a stretched one is not', () => {
    const s0 = strainOf({ twist: 0.2, pressure: 0, weak: false, weakSkill: 0.6, incoming: 0, run: 3, height: 0, over: 0 }), s1 = strainOf({ twist: 2, pressure: 1, weak: true, weakSkill: 0.4, incoming: 18, run: 8, height: 0.5, over: 0 }); expect(spread(s0, 85)).toBeLessThan(0.6 * DEG); expect(spread(s1, 85)).toBeGreaterThan(5 * DEG); expect(clamp01(s0)).toBe(s0);
  });
});
