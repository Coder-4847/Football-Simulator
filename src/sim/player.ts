import { angDiff, clamp, clamp01, lerp, smooth } from '../core/math';

/** What a controller asks of a player. Humans and (later) AI both go through this. */
export interface MoveInput { mx: number; mz: number; sprint: boolean; jockey: boolean; /** world angle to face while jockeying */ face: number | null; /** speed limit in m/s, e.g. with the ball at your feet */ cap?: number }
export const noInput = (): MoveInput => ({ mx: 0, mz: 0, sprint: false, jockey: false, face: null });

export interface Attributes { pace: number; acceleration: number; agility: number; stamina: number }

export interface MoveState { x: number; z: number; vx: number; vz: number; face: number; energy: number }

export const topSpeed = (a: Attributes): number => lerp(7.3, 9.4, clamp01((a.pace - 50) / 49));
export const JOG = 5.4, JOCKEY = 3.1, JOCKEY_FAST = 4.6;

/** Advances one player. World: x along the pitch, z across it, angle 0 faces +z and +90deg faces +x. */
export function stepPlayer(p: MoveState, a: Attributes, i: MoveInput, dt: number): void {
  const mag = clamp01(Math.hypot(i.mx, i.mz)), want = Math.atan2(i.mx, i.mz);
  const s = Math.hypot(p.vx, p.vz);
  const tired = lerp(0.86, 1, smooth(0, 0.35, p.energy));
  const vmax = Math.min(topSpeed(a) * tired, i.cap ?? 99);
  const agi = clamp01((a.agility - 50) / 49), acc = clamp01((a.acceleration - 50) / 49);

  if (i.jockey) {
    // square-on movement: quick feet, low top speed, body keeps facing the play
    const v = mag * (i.sprint ? JOCKEY_FAST : JOCKEY), k = lerp(10, 14, agi) * dt;
    const dx = Math.sin(want) * v * (mag > 0.05 ? 1 : 0) - p.vx, dz = Math.cos(want) * v * (mag > 0.05 ? 1 : 0) - p.vz, d = Math.hypot(dx, dz);
    const f = d > k ? k / d : 1;
    p.vx += dx * f; p.vz += dz * f;
    if (i.face !== null) p.face += clamp(angDiff(i.face, p.face), -7 * dt, 7 * dt);
  } else if (mag < 0.08) {
    const b = Math.min(s, lerp(6.5, 8.5, agi) * (0.55 + 0.45 * clamp01(s / 4)) * dt);
    if (s > 1e-4) { p.vx -= (p.vx / s) * b; p.vz -= (p.vz / s) * b; }
  } else {
    let target = i.sprint && mag > 0.5 ? vmax : lerp(1.2, Math.min(JOG, vmax), smooth(0.1, 0.95, mag));
    const h = s > 0.6 ? Math.atan2(p.vx, p.vz) : p.face;
    const turn = angDiff(want, h), at = Math.abs(turn);
    // you cannot carry sprint speed through a sharp cut: slow, plant, go
    if (s > 1.5) target = Math.min(target, lerp(vmax, lerp(1.0, 1.7, agi), smooth(0.45, 2.3, at)));
    const lat = lerp(9, 13, agi);
    const w = Math.min(lerp(8, 11, agi), lat / Math.max(s, 0.8));
    const nh = h + clamp(turn, -w * dt, w * dt);
    let ns = s;
    if (s < target) {
      const a0 = lerp(6.0, 8.2, acc) * (i.sprint ? 1 : 0.92), lim = i.sprint ? vmax * 1.04 : Math.max(target * 1.12, 2.5);
      ns = Math.min(target, s + a0 * Math.max(0.05, 1 - s / lim) * dt);
    } else ns = Math.max(target, s - lerp(8.5, 11.5, agi) * (at > 0.45 ? 1 : 0.5) * dt);
    p.vx = Math.sin(nh) * ns; p.vz = Math.cos(nh) * ns;
    const fr = lerp(9, 5.5, clamp01(s / 8)) * lerp(0.9, 1.2, agi);
    const fa = s > 0.6 ? nh : want;
    p.face += clamp(angDiff(fa, p.face), -fr * dt, fr * dt);
  }
  p.x += p.vx * dt; p.z += p.vz * dt;
  const e = Math.hypot(p.vx, p.vz) / vmax, sta = clamp01((a.stamina - 40) / 59);
  p.energy = clamp01(p.energy + (e > 0.72 ? -lerp(0.075, 0.038, sta) * smooth(0.7, 1, e) : lerp(0.055, 0.02, e / 0.72)) * dt);
}

/** half length and half width of the pitch in use */
export const FIELD = { X: 52.5, Z: 34 };
/** Keeps players inside the playing area plus run-off, sliding along the boards. */
export function confine(p: MoveState, mx = FIELD.X + 3.6, mz = FIELD.Z + 3.2): void {
  if (p.x > mx) { p.x = mx; p.vx = Math.min(0, p.vx); } else if (p.x < -mx) { p.x = -mx; p.vx = Math.max(0, p.vx); }
  if (p.z > mz) { p.z = mz; p.vz = Math.min(0, p.vz); } else if (p.z < -mz) { p.z = -mz; p.vz = Math.max(0, p.vz); }
}
