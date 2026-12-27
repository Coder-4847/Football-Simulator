import { FIELD } from './player';
import { bowed, findSpace, laneOdds, type Foe } from './space';
import { angDiff, clamp, clamp01, lerp, smooth } from '../core/math';
import { GOAL, R, rollRun, rollSpeed, solveFlight, type Ball } from './ball';

/** Everything between "the player pressed a button" and "the ball leaves with this velocity". Pure functions: no randomness here. */
export type PassKind = 'ground' | 'driven' | 'through' | 'lobthrough' | 'lob' | 'cross';
export type ShotKind = 'shot' | 'finesse' | 'chip' | 'low' | 'power' | 'header' | 'volley';
export type KickKind = PassKind | ShotKind;
export type AssistLevel = 'assisted' | 'semi' | 'manual';
export interface AssistRule { cone: number; bend: number; close: number }
const D = Math.PI / 180;
/** cone: which team-mates count. bend: most the aim can turn. close: share of the power gap that is closed. */
export const PASS_ASSIST: Record<AssistLevel, AssistRule> = { assisted: { cone: 45 * D, bend: 28 * D, close: 0.92 }, semi: { cone: 34 * D, bend: 16 * D, close: 0.72 }, manual: { cone: 0, bend: 0, close: 0 } };
/** a ball into space has further to go from the man to the spot, so it is allowed to turn more. Still a hard limit. */
export const THROUGH_ASSIST: Record<AssistLevel, AssistRule> = { assisted: { cone: 60 * D, bend: 38 * D, close: 0.85 }, semi: { cone: 45 * D, bend: 24 * D, close: 0.5 }, manual: PASS_ASSIST.manual };
export const isThrough = (k: KickKind): k is 'through' | 'lobthrough' => k === 'through' || k === 'lobthrough';
export const ruleFor = (k: KickKind, l: AssistLevel): AssistRule => (isThrough(k) ? THROUGH_ASSIST : PASS_ASSIST)[l];
export const SHOT_ASSIST: Record<AssistLevel, { bend: number; close: number }> = { assisted: { bend: 12 * D, close: 0.6 }, semi: { bend: 5 * D, close: 0.25 }, manual: { bend: 0, close: 0 } };

export interface Mate { id: number; x: number; z: number; vx: number; vz: number; /** top speed */ top?: number; /** 0 marked, 1 free */ open?: number }
export interface Kick { kind: KickKind; vx: number; vy: number; vz: number; wx: number; wy: number; wz: number; /** direction asked for and direction given, before any human error */ asked: number; given: number; target: number | null; /** where it is meant to arrive */ tx: number; tz: number; time: number }

/** a lobbed through ball: enough to clear a head, flat enough to arrive while the run is still on */
export const LOFT = 31 * D;
const isAir = (k: PassKind): boolean => k === 'lob' || k === 'cross' || k === 'lobthrough';
/** metres the player asked for with this much of the bar */
export const askedDistance = (k: PassKind, p: number): number => (isAir(k) ? lerp(12, 58, clamp01(p)) : lerp(4, 42, Math.pow(clamp01(p), 1.3)));
/** and the other way round: the bar that asks for this distance */
export const powerFor = (air: boolean, d: number): number => (air ? clamp((d - 12) / 46, 0.02, 1) : Math.pow(clamp((d - 4) / 38, 0.004, 1), 1 / 1.3));
export const arrive = (k: PassKind, d: number): number => (k === 'driven' ? 12 : k === 'through' ? 6.5 : 7.8 + Math.min(4.6, d * 0.1 + Math.max(0, d - 12) * 0.16));

/** picks who the player most likely means: nearest to the aim first, then nearest to the asked distance */
export function pickMate(b: { x: number; z: number }, aim: number, want: number, mates: Mate[], cone: number, skip = -1): Mate | null {
  let best: Mate | null = null, bc = 1e9;
  for (const m of mates) { if (m.id === skip) continue; const dx = m.x - b.x, dz = m.z - b.z, d = Math.hypot(dx, dz); if (d < 2.5) continue; const t = 0.25 + d / 18, a = Math.min(Math.abs(angDiff(Math.atan2(dx, dz), aim)), Math.abs(angDiff(Math.atan2(dx + m.vx * t, dz + m.vz * t), aim)) + 0.03); if (a > cone) continue; const c = a / cone + 0.4 * Math.abs(Math.log(d / Math.max(want, 4))) + 0.3 * (1 - (m.open ?? 1)); if (c < bc) { bc = c; best = m; } }
  return best;
}

export function solvePass(kind: PassKind, b: Ball, aim: number, power: number, mates: Mate[], rule: AssistRule, attack = 1, foes: Foe[] = []): Kick {
  if (isThrough(kind) && rule.bend > 0) {
    const s = findSpace(kind, b, aim, power, mates, rule, attack, foes); if (s) {
      const out: Kick = { kind, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, asked: aim, given: s.dir, target: s.mate.id, tx: s.x, tz: s.z, time: Math.max(s.tb, s.tr) }, ux = Math.sin(s.dir), uz = Math.cos(s.dir);
      if (kind === 'lobthrough') { const spin = (x: number, z: number): [number, number, number] => [-z * 26, 0, x * 26], f = solveFlight(b, s.x, R, s.z, { elev: LOFT }, spin); [out.wx, out.wy, out.wz] = spin(ux, uz); out.vx = f.vx; out.vy = f.vy; out.vz = f.vz; return out; }
      if (s.bow) { const q = bowed(b, s); if (Math.abs(angDiff(q.dir, aim)) <= rule.bend) { out.given = q.dir; out.vx = q.vx; out.vz = q.vz; out.wx = q.vz / R; out.wz = -q.vx / R; out.wy = q.wy; return out; } }
      out.vx = ux * s.v; out.vz = uz * s.v; out.wx = out.vz / R; out.wz = -out.vx / R; return out;
    }
  }
  const want = askedDistance(kind, power), m = rule.bend > 0 ? pickMate(b, aim, want, mates, rule.cone) : null; let dir = aim, dist = want, air = isAir(kind), elev = kind === 'cross' ? lerp(24, 34, 1 - power) * D : kind === 'lobthrough' ? 36 * D : lerp(46, 34, power) * D;
  if (m) {
    // where will they be when it gets there? lead the run, more so for a through ball
    let tx = m.x, tz = m.z; const v = Math.hypot(m.vx, m.vz), thru = kind === 'through' || kind === 'lobthrough';
    for (let i = 0; i < 4; i++) {
      const d = Math.hypot(tx - b.x, tz - b.z), t = air ? 0.6 + d * 0.042 : rollRun(0, d, arrive(kind, d)).t;
      if (thru) { const run = v > 1.5 ? Math.atan2(m.vx, m.vz) : (attack * Math.PI) / 2, lead = clamp(v, 2, 6) * t * 0.8 + lerp(1, 4, power); tx = m.x + Math.sin(run) * lead; tz = m.z + Math.cos(run) * lead; } else { tx = clamp(m.x + m.vx * t * 0.9, 2 - FIELD.X, FIELD.X - 2); tz = clamp(m.z + m.vz * t * 0.9, 1.8 - FIELD.Z, FIELD.Z - 1.8); if (Math.abs(m.z) > FIELD.Z - 1.8) tz = m.z; }
    }
    const ideal = Math.atan2(tx - b.x, tz - b.z), id = Math.hypot(tx - b.x, tz - b.z); dir = aim + clamp(angDiff(ideal, aim), -rule.bend, rule.bend); dist = lerp(want, id, rule.close);
  }
  const ux = Math.sin(dir), uz = Math.cos(dir), tx = b.x + ux * dist, tz = b.z + uz * dist, out: Kick = { kind, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, asked: aim, given: dir, target: m?.id ?? null, tx, tz, time: 0 };
  if (air) {
    // back spin holds a lob up; a cross also bends away from the keeper
    const curl = kind === 'cross' ? Math.sign(b.z || 1) * -attack * 22 : 0, back = kind === 'cross' ? 10 : 22, spin = (x: number, z: number): [number, number, number] => [-z * back, curl, x * back], f = solveFlight(b, tx, kind === 'cross' ? 1.7 : kind === 'lob' ? 0.9 : R, tz, { elev }, spin);
    [out.wx, out.wy, out.wz] = spin(ux, uz); out.vx = f.vx; out.vy = f.vy; out.vz = f.vz; out.time = f.t;
  } else {
    // a closing gap wants a firmer ball
    let end = arrive(kind, dist); if (m && foes.length) { let bo = 0; const e0 = end; for (const k of [0, 1.6, 3.2]) { const o = laneOdds(b, tx, tz, Math.min(27, rollSpeed(dist, e0 + k)), foes) - k * 0.02; if (o > bo + 0.04) { bo = o; end = e0 + k; } } }
    const v = Math.min(27, rollSpeed(dist, end)); out.vx = ux * v; out.vz = uz * v; out.wx = out.vz / R; out.wz = -out.vx / R; out.vy = kind === 'driven' ? 0.55 : 0; out.time = rollRun(v, dist).t; }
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
export const shotSpeed = (kind: ShotKind, p: number, skill: number): number => { const s = lerp(0.88, 1.06, clamp01((skill - 40) / 55)), v = lerp(14.5, 31, Math.pow(clamp01(p), 0.7)); return s * (kind === 'finesse' ? v * 0.84 : kind === 'power' ? 27 + 8 * p : kind === 'low' ? v * 0.96 : kind === 'header' ? lerp(8, 16, p) : kind === 'volley' ? v * 0.95 : v); };
export function shotHeight(kind: ShotKind, p: number, d: number): number { const far = clamp(d / 18, 0.55, 1.5); if (kind === 'low') return 0.18 + 0.25 * p; if (kind === 'power') return 0.5 + 1.1 * p; if (kind === 'header') return 0.4 + 1.9 * p; return 0.16 + 3.6 * Math.pow(clamp01(p), 2.3) * far; }
export function solveShot(kind: ShotKind, b: Ball, stick: number | null, power: number, side: number, rule: { bend: number; close: number }, skill: number, manual = false, pace = 1): Kick {
  const gx = side * GOAL.X, d = Math.hypot(gx - b.x, b.z), raw = manual && stick !== null ? stick : (shotAim(b, stick, side) ?? stick!), out: Kick = { kind, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, asked: raw, given: raw, target: null, tx: gx, tz: 0, time: 0 };
  const facing = Math.sin(raw) * side > 0.2; let dir = raw, y = shotHeight(kind, power, d), z = 0;
  if (facing) {
    const zAt = b.z + Math.cos(raw) * ((gx - b.x) / Math.sin(raw)), lim = GOAL.HALF - 0.38, ideal = Math.atan2(gx - b.x, clamp(zAt, -lim, lim) - b.z); dir = raw + clamp(angDiff(ideal, raw), -rule.bend, rule.bend); z = b.z + Math.cos(dir) * ((gx - b.x) / Math.sin(dir)); const top = GOAL.H - 0.3; if (y > top) y = lerp(y, top, rule.close);
  } else { z = b.z + Math.cos(dir) * 22; }
  out.given = dir; const ux = Math.sin(dir), uz = Math.cos(dir), tx = facing ? gx : b.x + ux * 22, sp = shotSpeed(kind, power, skill) * pace;
  // finesse curls away from the middle and back towards the far post
  const far = Math.sign(z - b.z * 0.5) || 1, curl = kind === 'finesse' ? 58 * far * side : kind === 'shot' ? 9 * far * side : 0, back = kind === 'chip' ? 26 : kind === 'finesse' ? 12 : kind === 'low' ? -18 : kind === 'power' || kind === 'volley' ? -10 : lerp(8, -16, smooth(0.35, 0.8, power)), spin = (x: number, w: number): [number, number, number] => [-w * back, curl, x * back];
  const f = kind === 'chip' ? solveFlight(b, tx - side * 0.1, 0.7 + 1.1 * power, z, { elev: lerp(48, 38, smooth(8, 28, d)) * D }, spin) : solveFlight(b, tx, Math.max(R + 0.02, y), z, { speed: sp }, spin);
  [out.wx, out.wy, out.wz] = spin(ux, uz); out.vx = f.vx; out.vy = f.vy; out.vz = f.vz; out.time = f.t; out.tx = tx; out.tz = z; return out;
}

/** Visible causes of a bad kick. Everything is 0 for a composed, balanced strike. */
export interface Strain { /** radians between where the body faces and where the ball goes */ twist: number; /** opponent closeness 0..1 */ pressure: number; weak: boolean; weakSkill: number; /** speed of the ball relative to the player for a first-time hit */ incoming: number; run: number; height: number; over: number }
export const strainOf = (s: Strain): number => 0.55 * smooth(0.7, 2.2, Math.abs(s.twist)) + 0.28 * s.pressure + (s.weak ? 0.3 * (1 - s.weakSkill) : 0) + 0.5 * smooth(5, 24, s.incoming) + 0.22 * smooth(4.5, 8.5, s.run) + 0.25 * clamp01(s.height) + s.over;
/** what a shot risks before anything goes wrong: more the harder and the further it is hit */
export const shotRisk = (p: number, d: number, kind: ShotKind): number => 0.1 + 0.16 * smooth(0.45, 0.95, p) + 0.12 * smooth(10, 30, d) + (kind === 'finesse' ? -0.05 : kind === 'low' ? -0.03 : kind === 'chip' ? 0.05 : 0);
/** spread in radians (about one standard deviation) */
export const spread = (strain: number, skill: number): number => (0.45 + 7.5 * strain) * D * lerp(1.5, 0.55, clamp01((skill - 40) / 55));
