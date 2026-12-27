import { angDiff, clamp, lerp, smooth } from '../core/math';
import { newBall, R, rollRun, stepBall, type Ball } from './ball';
import type { AssistRule, Mate, PassKind } from './kick';
import { FIELD } from './player';

/** Finds the ball behind: looks at the grass in the direction asked for, and who would get there first. */
export interface Foe { x: number; z: number; vx: number; vz: number; top: number; keeper: boolean }
export interface Space { mate: Mate; x: number; z: number; /** angle and distance from the ball */ dir: number; d: number; /** launch speed along the ground, or 0 in the air */ v: number; /** when the ball and the runner get there */ tb: number; tr: number; /** sideways bow of the path, metres at the middle */ bow: number; /** chance that it comes off, roughly */ odds: number; score: number }

/** seconds a player needs to get to a spot, from the way they are moving now */
export function runTime(m: { x: number; z: number; vx: number; vz: number; top?: number }, x: number, z: number, near = 0.4): number {
  const dx = x - m.x, dz = z - m.z, d = Math.max(0, Math.hypot(dx, dz) - near); if (d <= 0) return 0; const v = Math.hypot(m.vx, m.vz), l = Math.hypot(dx, dz), top = (m.top ?? 8.6) * 0.97, tau = top / 7, v0 = clamp((m.vx * dx + m.vz * dz) / l, 0, top), turn = v > 1 ? Math.abs(angDiff(Math.atan2(dx, dz), Math.atan2(m.vx, m.vz))) * Math.min(1, v / 5) * 0.16 : 0.08;
  let t = d / top; for (let i = 0; i < 6; i++) t = (d + (top - v0) * tau * (1 - Math.exp(-t / tau))) / top; return t + turn;
}
export const flightTime = (d: number): number => 0.75 + d * 0.0475;
const sig = (x: number, w: number): number => 1 / (1 + Math.exp(-x / w));
const OFF = [0, 0.17, -0.17, 0.34, -0.34, 0.5, -0.5, 0.67, -0.67, 0.84, -0.84, 1, -1];

/** launches worth trying for each distance, worked out once: firm finish first */
const ENDS = [11, 9.5, 8.5, 7.5, 6.5, 5.5, 4.5, 3.6], ROLLS = new Map<number, Array<{ v: number; t: number }>>();
const rolls = (d: number): Array<{ v: number; t: number }> => { let r = ROLLS.get(d); if (!r) ROLLS.set(d, (r = ENDS.map((e) => rollRun(0, d, e)))); return r; };
const WHEN = new Float32Array(10);
/** how comfortably the ball beats everybody else, along the way and at the end */
function clear(b: { x: number; z: number }, x: number, z: number, d: number, v: number, tb: number, tr: number, bow: number, air: boolean, foes: Foe[]): number {
  const ux = (x - b.x) / d, uz = (z - b.z) / d; let way = 9, end = 9; const meet = Math.max(tb, tr); for (let i = 1; i <= 9; i++) WHEN[i] = air ? (tb * i) / 9 : rollRun(v, (d * i) / 9).t;
  for (const f of foes) {
    const ex = f.x - x, ez = f.z - z, far = (meet + 1) * 9.5 + 1; if (ex * ex + ez * ez > far * far) continue; end = Math.min(end, runTime(f, x, z, f.keeper ? 1 : 0.7) + 0.16 - meet); const along = (f.x - b.x) * ux + (f.z - b.z) * uz; if (along < -4 || along > d + 16) continue;
    // a man standing right in front of the ball blocks it whatever the clock says
    if (!air && along > 0.2 && along < 4) { const side = Math.abs((f.x - b.x) * uz - (f.z - b.z) * ux); if (side < 0.55 + along * 0.12) way = Math.min(way, -0.15); }
    for (let i = 1; i <= 9; i++) { const s = (d * i) / 9; if (air && s < d * 0.86) continue; if (s < 1.2) continue; const t = WHEN[i]!, k = i / 9, o = bow * 4 * k * (1 - k), px = b.x + ux * s + uz * o, pz = b.z + uz * s - ux * o, qx = f.x - px, qz = f.z - pz, m = (t + 0.4) * 9.5 + 1; if (qx * qx + qz * qz > m * m) continue; way = Math.min(way, runTime(f, px, pz, f.keeper ? 0.9 : 0.75) + 0.14 - t); }
  }
  return sig(way, 0.13) * sig(end, 0.2);
}

/**
 * Every spot looked at already lies inside the assist limit, so the ball can be sent exactly there.
 * The button's power is how far in front of the runner it should go.
 */
export function findSpace(kind: PassKind, b: Ball | { x: number; z: number }, aim: number, power: number, mates: Mate[], rule: AssistRule, attack: number, foes: Foe[]): Space | null {
  const air = kind === 'lobthrough', want = lerp(4.5, air ? 24 : 20, power), strict = 1.25 - 0.8 * rule.close, all: Space[] = [];
  for (const m of mates) {
    const v = Math.hypot(m.vx, m.vz), md = Math.hypot(m.x - b.x, m.z - b.z), ma = Math.atan2(m.x - b.x, m.z - b.z); if (md < 3) continue; const goal = (attack * Math.PI) / 2, going = v > 2 ? Math.atan2(m.vx, m.vz) : goal, back = Math.abs(angDiff(going, goal)) > 1.7, off0 = Math.abs(angDiff(ma, aim)); if (off0 > rule.bend + 0.75) continue;
    for (const o of OFF) {
      const dir = aim + o * rule.bend, sx = Math.sin(dir), sz = Math.cos(dir);
      for (let d = air ? 15 : 7; d <= (air ? 50 : 42); d += 1.5) {
        const x = b.x + sx * d, z = b.z + sz * d; if (Math.abs(x) > FIELD.X - 3 || Math.abs(z) > FIELD.Z - 1.6) break;
        const rx = x - m.x, rz = z - m.z, lead = Math.hypot(rx, rz); if (lead < 2.5 || lead > 27) continue; const ra = Math.atan2(rx, rz), turn = Math.abs(angDiff(ra, back ? goal : going)), up = Math.abs(angDiff(ra, goal)); if (turn > 1.1 || up > 1.45) continue;
        const tr = runTime(m, x, z); let v0 = 0, tb = 0, late = 0;
        if (air) { tb = flightTime(d); late = tr - tb < -0.15 ? -0.15 - tr + tb : Math.max(0, tr - tb - 0.45); }
        else { for (const r of rolls(d)) { v0 = r.v; tb = r.t; if (tb >= tr - 0.12) break; } late = Math.abs(tb - tr) < 0.15 ? 0 : tb > tr ? (tb - tr) * 2 : tr - tb; if (v0 > 26) continue; }
        // a run is worth more than a jog
        const slow = Math.max(0, 7 - lead / Math.max(tb, tr)); const base = -slow * 0.12 - late * 0.9 - tb * 0.13 - turn * 0.25 - Math.abs(o) * 0.16 - off0 * 0.35 - Math.abs(lead - want) * 0.03 * strict + ((x - b.x) * attack) * 0.008 - (Math.abs(z) > FIELD.Z - 4 ? 0.15 : 0); all.push({ mate: m, x, z, dir, d, v: v0, tb, tr, bow: 0, odds: 0, score: base });
      }
    }
  }
  all.sort((p, q) => q.score - p.score); let best: Space | null = null; const top = all.slice(0, 48);
  for (const s of top) { if (best && s.score + 1.7 < best.score) break; s.odds = clear(b, s.x, s.z, s.d, s.v, s.tb, s.tr, 0, air, foes) * (1 - smooth(0.5, 1.6, Math.abs(s.tb - s.tr))); const sc = s.score + 1.7 * s.odds; if (!best || sc > best.score) { best = { ...s, score: sc }; } }
  // round the defender rather than through him
  if (best && !air && best.odds < 0.6) for (const s of top.slice(0, 24)) for (const g of [0.045, -0.045]) { const bow = g * s.d, q = clear(b, s.x, s.z, s.d, s.v, s.tb, s.tr, bow, false, foes) * (1 - smooth(0.5, 1.6, Math.abs(s.tb - s.tr))), sc = s.score + 1.7 * q - 0.1; if (q > best.odds + 0.08 && sc > best.score && Math.abs(angDiff(s.dir + Math.atan(4 * g), aim)) < rule.bend) best = { ...s, bow, odds: q, score: sc }; }
  return best;
}

/** chance that a pass along the ground gets past everybody */
export function laneOdds(b: { x: number; z: number }, x: number, z: number, v: number, foes: Foe[]): number { const d = Math.hypot(x - b.x, z - b.z); if (d < 2) return 1; const t = rollRun(v, d).t; return clear(b, x, z, d, v, t, t, 0, false, foes); }
/** launch for a rolling ball that bows round and still arrives on the spot */
export function bowed(b: Ball, s: Space): { vx: number; vz: number; wy: number; dir: number } {
  const c = newBall(), side = Math.sign(s.bow), wy = -side * 62; let yaw = s.dir + Math.atan((4 * s.bow) / s.d), v = s.v * 1.03; const ux = Math.sin(s.dir), uz = Math.cos(s.dir);
  for (let it = 0; it < 7; it++) { Object.assign(c, b, { y: R, vx: Math.sin(yaw) * v, vy: 0, vz: Math.cos(yaw) * v, inNet: false }); c.wx = c.vz / R; c.wz = -c.vx / R; c.wy = wy; let al = 0, la = 0, t = 0; while (al < s.d && t < 5) { stepBall(c, 1 / 60, undefined, false); t += 1 / 60; al = (c.x - b.x) * ux + (c.z - b.z) * uz; la = (c.x - b.x) * uz - (c.z - b.z) * ux; if (Math.hypot(c.vx, c.vz) < 0.5) break; } yaw -= Math.atan2(la, Math.max(al, 1)); v *= clamp(t / s.tb, 0.9, 1.1); if (Math.abs(la) < 0.1 && it > 1) break; }
  return { vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v, wy, dir: yaw };
}
