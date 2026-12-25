import { describe, expect, it } from 'vitest';
import { angDiff, mulberry } from '../src/core/math';
import { NORMAL, trainingAI } from '../src/sim/ai';
import { GOAL, R, speedOf } from '../src/sim/ball';
import { newPad, PRO, World, type Actor, type Button, type WorldEvent } from '../src/sim/world';

const DT = 1 / 120;
type Ev<T extends WorldEvent['type']> = Extract<WorldEvent, { type: T }>;
const solo = (seed = 1): { w: World; a: Actor } => { const w = new World(seed), a = w.add({ team: 0, x: 0, z: 0, face: Math.PI / 2 }); w.give(a); return { w, a }; };
function run(w: World, s: number, f?: (t: number) => void): WorldEvent[] { const ev: WorldEvent[] = []; for (let t = 0; t < s; t += DT) { f?.(t); w.step(DT); ev.push(...w.events); w.events.length = 0; } return ev; }
const stick = (w: World, a: number | null, m = 1, sprint = false): void => { w.user.mx = a === null ? 0 : Math.sin(a) * m; w.user.mz = a === null ? 0 : Math.cos(a) * m; w.user.sprint = sprint; };
const press = (w: World, b: Button, hold: number, t: number): void => { w.user[b] = t < hold; };

describe('dribbling', () => {
  for (const [name, sprint] of [['jog', false], ['sprint', true]] as const) it(`${name}: separate touches, ball loose in between, never lost in a straight line`, () => {
    const { w, a } = solo(); stick(w, Math.PI / 2, 1, sprint); let far = 0, sum = 0, n = 0; const ev = run(w, 5.5, () => { const d = w.dist(a, w.ball); far = Math.max(far, d); sum += d; n++; }).filter((e) => e.type === 'touch'); console.log(name, 'touches', ev.length, 'furthest', far.toFixed(2), 'mean', (sum / n).toFixed(2), 'speed', Math.hypot(a.vx, a.vz).toFixed(1));
    expect(w.owner).toBe(0); expect(ev.length).toBeGreaterThan(5); expect(ev.length).toBeLessThan(18); expect(far).toBeGreaterThan(sprint ? 1 : 0.6); expect(far).toBeLessThan(sprint ? 2.6 : 1.5);
  });
  it('keeps the ball through 90 s of random turns', () => {
    let lost = 0, far = 0; const gaps: number[] = []; for (const seed of [1, 2, 3]) { const { w, a } = solo(seed), r = mulberry(seed); let next = 0; run(w, 30, (t) => { if (t >= next) { next = t + 0.5 + r() * 1.5; const k = r(); stick(w, k < 0.12 ? null : r() * 6.28, k < 0.3 ? 0.5 : 1, r() < 0.35); if (Math.hypot(a.x, a.z) > 25) stick(w, Math.atan2(-a.x, -a.z)); } const d = w.dist(a, w.ball); gaps.push(d); far = Math.max(far, d); if (w.owner !== 0) lost++; }); } gaps.sort((x, y) => x - y); console.log('turns: median gap', gaps[gaps.length >> 1]!.toFixed(2), 'p95', gaps[Math.floor(gaps.length * 0.95)]!.toFixed(2), 'max', far.toFixed(2), 'lost steps', lost);
    expect(lost / gaps.length).toBeLessThan(0.02); expect(gaps[Math.floor(gaps.length * 0.95)]!).toBeLessThan(1.7);
  });
  it('stops the ball when the stick is let go', () => { const { w, a } = solo(); stick(w, Math.PI / 2); run(w, 2); stick(w, null); run(w, 1.6); expect(speedOf(w.ball)).toBeLessThan(0.6); expect(w.dist(a, w.ball)).toBeLessThan(1); });
});

describe('kicking', () => {
  it('a tapped pass leaves quickly and goes where it was aimed', () => {
    const { w } = solo(); run(w, 0.3); const aim = Math.PI / 2 - 0.4; stick(w, aim); let at = -1; const ev = run(w, 1.2, (t) => { press(w, 'pass', 0.2, t); }); void at; const k = ev.find((e): e is Ev<'kick'> => e.type === 'kick')!; expect(k).toBeTruthy(); at = w.lastKick!.at; expect(at).toBeLessThan(0.3 + 0.2 + 0.32); expect(Math.abs(angDiff(Math.atan2(k.kick.vx, k.kick.vz), aim))).toBeLessThan(0.001);
  });
  it('kicks work in every direction, standing, jogging and sprinting', () => {
    let kicks = 0, tries = 0, slow = 0; const r = mulberry(4), lag: number[] = []; for (let k = 0; k < 300; k++) { const { w } = solo(k + 1), run0 = r() * 6.28, v = k % 3; stick(w, v ? run0 : null, 1, v === 2); run(w, 0.8 + r()); stick(w, r() * 6.28, 1, v === 2); const b = (['pass', 'through', 'shoot', 'lob'] as const)[k % 4]!; const t0 = w.time + 0.3; tries++; run(w, 1.7, (t) => press(w, b, 0.3, t)); if (w.lastKick) { kicks++; lag.push(w.lastKick.at - t0); if (w.lastKick.at - t0 > 0.6) slow++; } } lag.sort((a, b) => a - b); console.log('kicks', kicks, '/', tries, 'delay median', lag[lag.length >> 1]!.toFixed(2), 'p90', lag[Math.floor(lag.length * 0.9)]!.toFixed(2), 'slow', slow);
    expect(kicks / tries).toBeGreaterThan(0.97); expect(lag[lag.length >> 1]!).toBeLessThan(0.36);
  });
  it('team-mates come to meet the pass and control passes to them', () => {
    let got = 0; for (let k = 0; k < 40; k++) { const { w } = solo(k + 1), an = (k / 40) * 6.28, d = 10 + (k % 5) * 6, m = w.add({ team: 0, x: Math.sin(an) * d, z: Math.cos(an) * d, face: an + Math.PI }); w.ai = trainingAI(NORMAL, true); stick(w, an); run(w, 0.4); stick(w, an); let done = false; run(w, 4, (t) => { press(w, 'pass', 0.2 + d * 0.012, t); if (t > 0.6) stick(w, null); if (w.owner === m.id) done = true; }); if (done && w.controlled === m.id) got++; } console.log('received', got, '/ 40'); expect(got).toBeGreaterThan(36);
  });
  it('first-time shots, volleys and headers happen when the ball arrives in the air', () => {
    const seen: Record<string, number> = {}; for (let k = 0; k < 60; k++) { const w = new World(k + 1), a = w.add({ team: 0, x: 40, z: 0, face: Math.PI / 2 }); w.drop(36, -22); Object.assign(w.ball, { vx: 2 + (k % 3), vz: 14 + (k % 5), vy: 5 + (k % 8) * 0.8 }); w.lastKick = null; stick(w, Math.PI / 2, 0); run(w, 3, (t) => { w.user.shoot = t > 0.2 && t < 0.6; }); void a; const s = w.lastKick as unknown as { kick: { kind: string } } | null; const n = s?.kick.kind ?? 'none'; seen[n] = (seen[n] ?? 0) + 1; } console.log('air', JSON.stringify(seen)); expect(seen.header ?? 0).toBeGreaterThan(3); expect(seen.volley ?? 0).toBeGreaterThan(3);
  });
});

describe('goalkeeper', () => {
  it('saves some, not all, and corners beat the middle', () => {
    const go = (deg: number, p: number, n = 60): { goal: number; save: number; miss: number } => { const o = { goal: 0, save: 0, miss: 0 }; for (let k = 0; k < n; k++) { const w = new World(k + 100), a = w.add({ team: 0, x: 35 + (k % 3), z: -4 + (k % 9), face: Math.PI / 2 }); w.add({ team: 1, x: 51, z: 0, face: -Math.PI / 2, keeper: true, skill: { ...PRO, keeping: 80 } }); w.ai = trainingAI(NORMAL); w.give(a); const mid = Math.atan2(GOAL.X - a.x, -a.z); stick(w, mid - (deg * Math.PI) / 180); const ev = run(w, 2.6, (t) => { w.user.shoot = t > 0.2 && t < 0.2 + p * 0.95; }); if (ev.some((e) => e.type === 'goal')) o.goal++; else if (ev.some((e) => e.type === 'save')) o.save++; else o.miss++; } return o; };
    const mid = go(0, 0.4), cor = go(34, 0.55), corL = go(-34, 0.55), wild = go(38, 1); console.log('middle', mid, 'corner', cor, corL, 'overhit', wild); expect(mid.save).toBeGreaterThan(mid.goal); expect(cor.goal).toBeGreaterThan(mid.goal); expect(cor.save).toBeGreaterThan(3); expect(wild.miss).toBeGreaterThan(20);
  });
});
void newPad; void R;
