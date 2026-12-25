import { describe, expect, it } from 'vitest';
import { angDiff } from '../src/core/math';
import { COURSES, crossed, medal, type Course } from '../src/game/courses';
import { kind, shapeStick } from '../src/input/input';
import { stepPlayer, type MoveState } from '../src/sim/player';
import { STAR } from './helpers';

/** A decent human line: aim through the gate towards the next one, ease off when the turn is sharp. */
function lap(c: Course, sharp: number): number {
  const s: MoveState = { ...c.start, vx: 0, vz: 0, energy: 1 }; let n = 0, t = 0, on = false;
  for (let k = 0; k < 120 * 60; k++) {
    const g = c.gates[n]!, fx = Math.sin(g.a), fz = Math.cos(g.a), d = (g.x - s.x) * fx + (g.z - s.z) * fz, side = Math.abs((s.x - g.x) * fz - (s.z - g.z) * fx);
    // line up in front of the gate first when approaching from the wrong side or a steep angle
    const back = d < 0.3 ? 2.2 : side > d * 1.3 ? Math.min(2, side * 0.5) : -0.5, q = c.gates[n + 1] ?? g, la = (s.x - g.x) * fz - (s.z - g.z) * fx, lb = (q.x - g.x) * fz - (q.z - g.z) * fx, e = Math.max(0.1, (q.x - g.x) * fx + (q.z - g.z) * fz), lat = Math.max(-g.w / 2 + 0.4, Math.min(g.w / 2 - 0.4, la + ((lb - la) * Math.max(d, 0)) / (Math.max(d, 0) + e))), tx = g.x - fx * back + fz * lat, tz = g.z - fz * back - fx * lat, w = Math.atan2(tx - s.x, tz - s.z), v = Math.hypot(s.vx, s.vz), off = v > 1 ? Math.abs(angDiff(w, Math.atan2(s.vx, s.vz))) : 0;
    const px = s.x, pz = s.z; stepPlayer(s, STAR, { mx: Math.sin(w), mz: Math.cos(w), sprint: off < sharp, jockey: false, face: null }, 1 / 120); if (on) t += 1 / 120;
    if (crossed(g, px, pz, s.x, s.z)) { on = true; if (++n === c.gates.length) return t; }
  }
  return Infinity;
}
describe('movement drills', () => {
  for (const c of COURSES.filter((q) => !q.ball)) it(`${c.name} can be completed and medals are fair`, () => {
    const best = Math.min(...[0.1, 0.2, 0.35, 0.5, 0.8, 1.2].map((s) => lap(c, s))); console.log(c.id, best.toFixed(2));
    expect(best).toBeLessThan(c.silver); expect(best).toBeGreaterThan(c.gold * 0.85); expect(c.gold).toBeLessThan(c.silver); expect(c.silver).toBeLessThan(c.bronze);
  });
  it('gates only count in the right direction and between the poles', () => {
    const g = { x: 0, z: 0, a: Math.PI / 2, w: 2 };
    expect(crossed(g, -1, 0, 1, 0)).toBe(true); expect(crossed(g, 1, 0, -1, 0)).toBe(false); expect(crossed(g, -1, 1.5, 1, 1.5)).toBe(false);
  });
  it('awards the right medal', () => { const c = COURSES[0]!; expect(medal(c, c.gold)).toBe('gold'); expect(medal(c, c.silver)).toBe('silver'); expect(medal(c, c.bronze + 1)).toBeNull(); });
});
describe('controllers', () => {
  it('recognises pads by name', () => { expect(kind('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)')).toBe('xbox'); expect(kind('DualSense Wireless Controller (Vendor: 054c)')).toBe('playstation'); expect(kind('Wireless Controller')).toBe('playstation'); expect(kind('8BitDo Pro 2')).toBe('xbox'); });
  it('ignores drift, reaches full tilt early and stays inside the circle', () => {
    expect(shapeStick(0.1, 0.05, 0.14)).toEqual({ x: 0, y: 0 }); expect(shapeStick(0.96, 0, 0.14).x).toBeCloseTo(1); const s = shapeStick(1, 1, 0.14); expect(Math.hypot(s.x, s.y)).toBeCloseTo(1);
  });
});
