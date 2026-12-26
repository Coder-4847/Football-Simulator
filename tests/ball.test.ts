import { describe, expect, it } from 'vitest';
import { mulberry } from '../src/core/math';
import { GOAL, newBall, R, rollBall, rollDistance, rollSpeed, solveFlight, speedOf, stepBall, type Hit } from '../src/sim/ball';

const DT = 1 / 120;
describe('ball physics', () => {
  it('rolls as far as the closed form says, and slows like a real pass', () => {
    for (const d of [8, 20, 35]) { const b = newBall(-20); rollBall(b, rollSpeed(d, 5), 0); while (b.x < -20 + d) stepBall(b, DT); expect(speedOf(b)).toBeCloseTo(5, 0); }
    expect(rollDistance(12, 0)).toBeGreaterThan(30); expect(rollDistance(12, 0)).toBeLessThan(80);
  });
  it('bounces lower each time and comes to rest', () => {
    const b = newBall(); b.y = 3; const tops: number[] = []; let up = false; for (let t = 0; t < 12; t += DT) { const v = b.vy; stepBall(b, DT); if (up && v > 0 && b.vy <= 0) tops.push(b.y); up = b.vy > 0; }
    expect(tops[0]).toBeGreaterThan(0.75); expect(tops[0]).toBeLessThan(1.5); for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeLessThan(tops[i - 1]!); expect(speedOf(b)).toBeLessThan(0.01);
  });
  it('swerves with side spin and lifts with back spin', () => {
    const go = (wy: number, wz: number): [number, number] => { const b = newBall(); Object.assign(b, { vx: 24, vy: 6, wy, wz }); let z = 0, x = 0; while (b.y > R + 0.001 || b.vy > 0) { stepBall(b, DT, undefined, false); z = b.z; x = b.x; if (x > 90) break; } return [z, x]; };
    const [z0, x0] = go(0, 0); expect(Math.abs(z0)).toBeLessThan(0.01); expect(go(50, 0)[0]).toBeLessThan(-1.2); expect(go(-50, 0)[0]).toBeGreaterThan(1.2); expect(go(0, 40)[1]).toBeGreaterThan(x0 + 1.5);
  });
  it('solves flights to within half a metre', () => {
    for (const d of [15, 30, 50]) { const b = newBall(-25, 4), f = solveFlight(b, -25 + d, R, -6, { elev: 0.7 }, () => [0, 0, 0]); Object.assign(b, f); let px = 0, pz = 0, hit = false; while (!hit) { px = b.x; pz = b.z; stepBall(b, DT, () => { hit = true; }, false); } expect(Math.hypot(px - (-25 + d), pz + 6)).toBeLessThan(0.6); }
  });
  it('hits the post and comes back; nestles in the net', () => {
    const hits: Hit[] = [], b = newBall(40, 0); Object.assign(b, { z: GOAL.HALF + 0.06, vx: 25, y: 1, vy: 1 }); for (let i = 0; i < 90; i++) stepBall(b, DT, (h) => hits.push(h)); expect(hits).toContain('post'); expect(b.vx).toBeLessThan(0);
    const c = newBall(40, 1); Object.assign(c, { vx: 30, vy: 2.5 }); for (let i = 0; i < 600; i++) stepBall(c, DT); expect(c.inNet).toBe(true); expect(c.x).toBeGreaterThan(GOAL.X); expect(c.x).toBeLessThan(GOAL.X + GOAL.DEPTH + 0.1); expect(speedOf(c)).toBeLessThan(0.3);
  });
  it('never escapes the net or leaves the ground in 3000 random shots', () => {
    const r = mulberry(5); for (let k = 0; k < 3000; k++) { const s = r() < 0.5 ? -1 : 1, b = newBall(s * (30 + r() * 20), (r() - 0.5) * 30), v = 12 + r() * 25, a = Math.atan2(s * 52.5 - b.x, (r() - 0.5) * 9 - b.z), e = r() * 0.35; Object.assign(b, { vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: Math.sin(e) * v, wy: (r() - 0.5) * 100 }); let was = false; for (let i = 0; i < 260; i++) { stepBall(b, DT); expect(b.y).toBeGreaterThanOrEqual(R - 1e-6); if (b.inNet && Math.abs(b.x) > GOAL.X + 0.5) was = true; if (was && b.inNet) { if (Math.abs(b.x) > GOAL.X + GOAL.DEPTH + 0.7 || Math.abs(b.z) > GOAL.HALF + 0.7) throw new Error(`escaped ${b.x} ${b.z}`); } } }
  }, 20000);
});
