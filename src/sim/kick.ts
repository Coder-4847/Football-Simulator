import { FIELD } from './player';
import { angDiff, clamp, clamp01, lerp, smooth } from '../core/math';
import { GOAL, R, rollSpeed, solveFlight, type Ball } from './ball';

/** Everything between "the player pressed a button" and "the ball leaves with this velocity". Pure functions: no randomness here. */
export type PassKind = 'ground' | 'driven' | 'through' | 'lobthrough' | 'lob' | 'cross';
export type ShotKind = 'shot' | 'finesse' | 'chip' | 'low' | 'power' | 'header' | 'volley';
export type KickKind = PassKind | ShotKind;
export type AssistLevel = 'assisted' | 'semi' | 'manual';
export interface AssistRule { cone: number; bend: number; close: number }
const D = Math.PI / 180;
/** cone: which team-mates count. bend: most the aim can turn. close: share of the power gap that is closed. */
export const PASS_ASSIST: Record<AssistLevel, AssistRule> = { assisted: { cone: 45 * D, bend: 25 * D, close: 0.85 }, semi: { cone: 30 * D, bend: 10 * D, close: 0.4 }, manual: { cone: 0, bend: 0, close: 0 } };
export const SHOT_ASSIST: Record<AssistLevel, { bend: number; close: number }> = { assisted: { bend: 12 * D, close: 0.6 }, semi: { bend: 5 * D, close: 0.25 }, manual: { bend: 0, close: 0 } };

export interface Mate { id: number; x: number; z: number; vx: number; vz: number }
export interface Kick { kind: KickKind; vx: number; vy: number; vz: number; wx: number; wy: number; wz: number; /** direction asked for and direction given, before any human error */ asked: number; given: number; target: number | null; /** where it is meant to arrive */ tx: number; tz: number; time: number }

const isAir = (k: PassKind): boolean => k === 'lob' || k === 'cross' || k === 'lobthrough';
/** metres the player asked for with this much of the bar */
export const askedDistance = (k: PassKind, p: number): number => (isAir(k) ? lerp(12, 58, clamp01(p)) : lerp(5, 46, Math.pow(clamp01(p), 1.15)));
export const arrive = (k: PassKind, d: number): number => (k === 'driven' ? 11.5 : k === 'through' ? 4 : 6.2 + Math.min(2.8, d * 0.09));
const rollTime = (v0: number, d: number): number => d / Math.max(1, v0 * 0.78);

/** picks who the player most likely means: nearest to the aim first, then nearest to the asked distance */
export function pickMate(b: { x: number; z: number }, aim: number, want: number, mates: Mate[], cone: number, skip = -1): Mate | null {
  let best: Mate | null = null, bc = 1e9;
  for (const m of mates) { if (m.id === skip) continue; const dx = m.x - b.x, dz = m.z - b.z, d = Math.hypot(dx, dz); if (d < 2.5) continue; const a = Math.abs(angDiff(Math.atan2(dx, dz), aim)); if (a > cone) continue; const c = a / cone + 0.45 * Math.abs(Math.log(d / Math.max(want, 4))); if (c < bc) { bc = c; best = m; } }
  return best;
}

export function solvePass(kind: PassKind, b: Ball, aim: number, power: number, mates: Mate[], rule: AssistRule, attack = 1): Kick {
  const want = askedDistance(kind, power), m = rule.bend > 0 ? pickMate(b, aim, want, mates, rule.cone) : null; let dir = aim, dist = want, air = isAir(kind), elev = kind === 'cross' ? lerp(24, 34, 1 - power) * D : kind === 'lobthrough' ? 36 * D : lerp(46, 34, power) * D;
  if (m) {
    // where will they be when it gets there? lead the run, more so for a through ball
    let tx = m.x, tz = m.z; const v = Math.hypot(m.vx, m.vz), thru = kind === 'through' || kind === 'lobthrough';
    for (let i = 0; i < 4; i++) {
      const d = Math.hypot(tx - b.x, tz - b.z), t = air ? 0.6 + d * 0.042 : rollTime(rollSpeed(d, arrive(kind, d)), d);
      if (thru) { const run = v > 1.5 ? Math.atan2(m.vx, m.vz) : (attack * Math.PI) / 2, lead = clamp(v, 3.5, 6.5) * t + lerp(2, 5, power); tx = clamp(m.x + Math.sin(run) * lead, -FIELD.X + 1.5, FIELD.X - 1.5); tz = clamp(m.z + Math.cos(run) * lead, -FIELD.Z + 1, FIELD.Z - 1); } else { tx = m.x + m.vx * t * 0.9; tz = m.z + m.vz * t * 0.9; }
    }
    const ideal = Math.atan2(tx - b.x, tz - b.z), id = Math.hypot(tx - b.x, tz - b.z); dir = aim + clamp(angDiff(ideal, aim), -rule.bend, rule.bend); dist = lerp(want, id, rule.close);
  }
  const ux = Math.sin(dir), uz = Math.cos(dir), tx = b.x + ux * dist, tz = b.z + uz * dist, out: Kick = { kind, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, asked: aim, given: dir, target: m?.id ?? null, tx, tz, time: 0 };
  if (air) {
    // back spin holds a lob up; a cross also bends away from the keeper
    const curl = kind === 'cross' ? Math.sign(b.z || 1) * -attack * 22 : 0, back = kind === 'cross' ? 10 : 22, spin = (x: number, z: number): [number, number, number] => [-z * back, curl, x * back], f = solveFlight(b, tx, kind === 'cross' ? 1.7 : kind === 'lob' ? 0.9 : R, tz, { elev }, spin);
    [out.wx, out.wy, out.wz] = spin(ux, uz); out.vx = f.vx; out.vy = f.vy; out.vz = f.vz; out.time = f.t;
  } else { const v = Math.min(27, rollSpeed(dist, arrive(kind, dist))); out.vx = ux * v; out.vz = uz * v; out.wx = out.vz / R; out.wz = -out.vx / R; out.vy = kind === 'driven' ? 0.55 : 0; out.time = rollTime(v, dist); }
  return out;
}

/**
 * Shooting. The stick picks a spot across the goal mouth: straight at goal is the middle, about 40 degrees off is a post, more is wide.
 * Power is height and pace. Assist may turn the shot by a few degrees towards the frame and never more.
 */
export const SHOT_SPREAD = 40 * D;
export function shotAim(b: { x: number; z: number }, stick: number | null, side: number): number | null {
  const gx = side * GOAL.X, mid = Math.atan2(gx - b.x, -b.z); if (stick === null) return mid; const off = angDiff(stick, mid); if (Math.abs(off) > 80 * D) return null;
  const z = -Math.sign(side) * (off / SHOT_SPREAD) * (GOAL.HALF - 0.45); return Math.atan2(gx - b.x, z - b.z);
}
export const shotSpeed = (kind: ShotKind, p: number, skill: number): number => { const s = lerp(0.88, 1.06, clamp01((skill - 40) / 55)), v = lerp(15.5, 30, Math.pow(clamp01(p), 0.75)); return s * (kind === 'finesse' ? v * 0.84 : kind === 'power' ? 27 + 8 * p : kind === 'low' ? v * 0.96 : kind === 'header' ? lerp(8, 16, p) : kind === 'volley' ? v * 0.95 : v); };
export function shotHeight(kind: ShotKind, p: number, d: number): number { const far = clamp(d / 18, 0.55, 1.5); if (kind === 'low') return 0.18 + 0.25 * p; if (kind === 'power') return 0.5 + 1.1 * p; if (kind === 'header') return 0.4 + 1.9 * p; return 0.16 + 3.7 * Math.pow(clamp01(p), 1.9) * far; }
export function solveShot(kind: ShotKind, b: Ball, stick: number | null, power: number, side: number, rule: { bend: number; close: number }, skill: number, manual = false, pace = 1): Kick {
  const gx = side * GOAL.X, d = Math.hypot(gx - b.x, b.z), raw = manual && stick !== null ? stick : (shotAim(b, stick, side) ?? stick!), out: Kick = { kind, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, asked: raw, given: raw, target: null, tx: gx, tz: 0, time: 0 };
  const facing = Math.sin(raw) * side > 0.2; let dir = raw, y = shotHeight(kind, power, d), z = 0;
  if (facing) {
    const zAt = b.z + Math.cos(raw) * ((gx - b.x) / Math.sin(raw)), lim = GOAL.HALF - 0.38, ideal = Math.atan2(gx - b.x, clamp(zAt, -lim, lim) - b.z); dir = raw + clamp(angDiff(ideal, raw), -rule.bend, rule.bend); z = b.z + Math.cos(dir) * ((gx - b.x) / Math.sin(dir)); const top = GOAL.H - 0.3; if (y > top) y = lerp(y, top, rule.close);
  } else { z = b.z + Math.cos(dir) * 22; }
  out.given = dir; const ux = Math.sin(dir), uz = Math.cos(dir), tx = facing ? gx : b.x + ux * 22, sp = shotSpeed(kind, power, skill) * pace;
  // finesse curls away from the middle and back towards the far post
  const far = Math.sign(z - b.z * 0.5) || 1, curl = kind === 'finesse' ? 58 * far * side : kind === 'shot' ? 9 * far * side : 0, back = kind === 'chip' ? 26 : kind === 'finesse' ? 12 : kind === 'low' ? -18 : 6, spin = (x: number, w: number): [number, number, number] => [-w * back, curl, x * back];
  const f = kind === 'chip' ? solveFlight(b, tx - side * 0.1, 0.7 + 1.1 * power, z, { elev: lerp(48, 38, smooth(8, 28, d)) * D }, spin) : solveFlight(b, tx, Math.max(R + 0.02, y), z, { speed: sp }, spin);
  [out.wx, out.wy, out.wz] = spin(ux, uz); out.vx = f.vx; out.vy = f.vy; out.vz = f.vz; out.time = f.t; out.tx = tx; out.tz = z; return out;
}

/** Visible causes of a bad kick. Everything is 0 for a composed, balanced strike. */
export interface Strain { /** radians between where the body faces and where the ball goes */ twist: number; /** opponent closeness 0..1 */ pressure: number; weak: boolean; weakSkill: number; /** speed of the ball relative to the player for a first-time hit */ incoming: number; run: number; height: number; over: number }
export const strainOf = (s: Strain): number => 0.55 * smooth(0.7, 2.2, Math.abs(s.twist)) + 0.28 * s.pressure + (s.weak ? 0.3 * (1 - s.weakSkill) : 0) + 0.5 * smooth(5, 24, s.incoming) + 0.22 * smooth(4.5, 8.5, s.run) + 0.25 * clamp01(s.height) + s.over;
/** spread in radians (about one standard deviation) */
export const spread = (strain: number, skill: number): number => (0.45 + 7.5 * strain) * D * lerp(1.5, 0.55, clamp01((skill - 40) / 55));
