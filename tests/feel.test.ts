import { beforeAll, describe, expect, it } from 'vitest';
import { Animator } from '../src/anim/animator';
import { J, NJ, type MotionDB } from '../src/anim/motion';
import { mulberry } from '../src/core/math';
import { noInput, stepPlayer, topSpeed, type MoveInput, type MoveState } from '../src/sim/player';
import { loadDB, STAR } from './helpers';

let db: MotionDB; beforeAll(() => { db = loadDB(); });
const start = (): MoveState => ({ x: 0, z: 0, vx: 0, vz: 0, face: 0, energy: 1 });

/** scripted stick input that exercises every kind of movement */
function script(t: number, r: () => number, hold: { t: number; i: MoveInput }): MoveInput {
  if (t >= hold.t) {
    const a = r() * Math.PI * 2, k = r(), m = k < 0.18 ? 0 : k < 0.3 ? 0.45 : 1;
    hold.i = { mx: Math.sin(a) * m, mz: Math.cos(a) * m, sprint: r() < 0.5, jockey: r() < 0.2, face: 0 }; hold.t = t + 0.35 + r() * 1.6;
  }
  return hold.i;
}

export function run(db: MotionDB, seconds: number, seed: number, input?: (t: number) => MoveInput) {
  const s = start(), an = new Animator(db), r = mulberry(seed), hold = { t: 0, i: noInput() }, dt = 1 / 60;
  an.teleport(s);
  let slideMax = 0, slideSum = 0, plants = 0, pop = 0, ms = 0; /* touching down / toeing off takes 2-3 frames; anything longer near the turf is a visible slide */ const runLen = [0, 0]; let skim = 0, ground = 0; const slides: number[] = [], pops: number[] = [];
  const at = [new Float32Array(2), new Float32Array(2)], was = [false, false], last = new Float32Array(NJ * 3), v = new Float32Array(NJ * 3); let n = 0, gap = 0, low = 0;
  for (let t = 0; t < seconds; t += dt) {
    const i = input ? input(t) : script(t, r, hold);
    stepPlayer(s, STAR, i, dt / 2); stepPlayer(s, STAR, i, dt / 2);
    const t0 = performance.now(); an.update(s, STAR, i, dt); ms += performance.now() - t0;
    gap = Math.max(gap, Math.hypot(an.x - s.x, an.z - s.z));
    for (let f = 0; f < 2; f++) {
      const j = f ? J.toeR : J.toeL, x = an.P[j * 3]!, z = an.P[j * 3 + 2]!; low = Math.min(low, an.P[j * 3 + 1]! - db.sk.rest[j]![1]!);
      if (an.planted[f]) { if (!was[f]) { at[f]![0] = x; at[f]![1] = z; plants++; slides.push(0); } else { const d = Math.hypot(x - at[f]![0]!, z - at[f]![1]!); slides[slides.length - 1] = Math.max(slides[slides.length - 1]!, d); slideMax = Math.max(slideMax, d); slideSum += d; } }
      const h = an.P[j * 3 + 1]! - db.sk.rest[j]![1]!, sp = Math.hypot(x - last[j * 3]!, z - last[j * 3 + 2]!) / dt;
      if (n > 3 && h < 0.012) { ground++; if (!an.planted[f] && sp > 0.6) { runLen[f]!++; if (runLen[f]! === 4) skim += 4; else if (runLen[f]! > 4) skim++; } else runLen[f] = 0; } else runLen[f] = 0;
      was[f] = an.planted[f]!;
    }
    // joint acceleration relative to the root: a pop is a spike
    if (n > 3) for (const j of [J.head, 8, 12, J.toeL, J.toeR, 0]) { const o = j * 3; let a = 0; for (let k = 0; k < 3; k++) { const nv = (an.P[o + k]! - last[o + k]!) / dt; a += (nv - v[o + k]!) ** 2; } pops.push(Math.sqrt(a)); pop = Math.max(pop, Math.sqrt(a)); }
    for (let k = 0; k < NJ * 3; k++) { v[k] = (an.P[k]! - last[k]!) / dt; last[k] = an.P[k]!; } n++;
  }
  slides.sort((a, b) => a - b); pops.sort((a, b) => a - b);
  return { slideMax, slide95: slides[Math.floor(slides.length * 0.95)] ?? 0, plants, pop, pop999: pops[Math.floor(pops.length * 0.999)] ?? 0, gap, low, ms: ms / n, trans: an.transitions / seconds, slip: skim / Math.max(1, ground), steps: an.slips / an.contacts, s, an };
}

describe('movement', () => {
  it('accelerates to top speed in a believable time', () => {
    const s = start(); let t = 0; const i = { ...noInput(), mz: 1, sprint: true };
    while (Math.hypot(s.vx, s.vz) < topSpeed(STAR) * 0.95 && t < 10) { stepPlayer(s, STAR, i, 1 / 120); t += 1 / 120; }
    expect(t).toBeGreaterThan(2.4); expect(t).toBeLessThan(4);
  });
  it('responds to the stick within 100 ms', () => {
    const s = start(); for (let k = 0; k < 12; k++) stepPlayer(s, STAR, { ...noInput(), mx: 1 }, 1 / 120);
    expect(s.vx).toBeGreaterThan(0.5);
  });
  it('cannot reverse a sprint instantly', () => {
    const s = start(); s.vz = 8.5; let t = 0;
    while (s.vz > -3 && t < 5) { stepPlayer(s, STAR, { ...noInput(), mz: -1, sprint: true }, 1 / 120); t += 1 / 120; }
    expect(t).toBeGreaterThan(0.7); expect(t).toBeLessThan(1.9);
  });
});

describe('animation', () => {
  it('keeps planted feet still through random play', () => {
    const res: ReturnType<typeof run>[] = [];
    for (const seed of [1, 2, 3]) {
      const r = run(db, 60, seed);
      console.log(JSON.stringify({ seed, slideMax: +r.slideMax.toFixed(4), slide95: +r.slide95.toFixed(4), plants: r.plants, slip: +r.slip.toFixed(3), steps: +r.steps.toFixed(3), pop: +r.pop.toFixed(2), pop999: +r.pop999.toFixed(2), gap: +r.gap.toFixed(3), low: +r.low.toFixed(3), ms: +r.ms.toFixed(3), trans: +r.trans.toFixed(1) }));
      res.push(r);
    }
    for (const r of res) {
      expect(r.slideMax).toBeLessThan(0.03); expect(r.slip).toBeLessThan(0.05); expect(r.plants).toBeGreaterThan(80); expect(r.ms).toBeLessThan(2);
    }
  });
});
