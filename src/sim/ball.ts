import { clamp } from '../core/math';
import { FIELD } from './player';

/** Match ball in SI units. Position is the centre; w is spin in rad/s. */
export interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number; wx: number; wy: number; wz: number; /** already through the goal mouth: the net holds it from the inside */ inNet: boolean }
export const R = 0.11, G = 9.81;
/** quadratic drag, rolling resistance on short grass, sliding grip, bounce */
const DRAG = 0.0125, ROLL = 0.75, GRIP = 0.42, BOUNCE = 0.6, INERTIA = 2 / 3;
export const GOAL = { X: 52.5, HALF: 3.66, H: 2.44, POST: 0.06, DEPTH: 2.1 };
/** swaps between the full pitch and a small-sided one marked out in the middle of it */
export function setField(small: boolean): void { Object.assign(FIELD, small ? { X: 22, Z: 14.5 } : { X: 52.5, Z: 34 }); Object.assign(GOAL, small ? { X: 22, HALF: 2.5, H: 2.1, DEPTH: 1.4 } : { X: 52.5, HALF: 3.66, H: 2.44, DEPTH: 2.1 }); }
export const BOARDS = { X: 57.8, Z: 39.0 };
export type Hit = 'bounce' | 'post' | 'net' | 'board';
export const newBall = (x = 0, z = 0): Ball => ({ x, y: R, z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, inNet: false });
export const speedOf = (b: Ball): number => Math.hypot(b.vx, b.vy, b.vz);

export function stepBall(b: Ball, dt: number, onHit?: (h: Hit, speed: number, side: number) => void, world = true): void {
  const v = Math.hypot(b.vx, b.vy, b.vz), grounded = b.y <= R + 0.002 && Math.abs(b.vy) < 0.35;
  if (v > 1e-6) {
    const k = DRAG * v; let ax = -k * b.vx, ay = -k * b.vy, az = -k * b.vz;
    // Magnus: lift grows with spin but saturates, as it does on a real ball
    const w = Math.hypot(b.wx, b.wy, b.wz);
    if (w > 0.5 && !grounded) { const cx = b.wy * b.vz - b.wz * b.vy, cy = b.wz * b.vx - b.wx * b.vz, cz = b.wx * b.vy - b.wy * b.vx, c = Math.hypot(cx, cy, cz), L = (0.053 * Math.min(0.24, (0.9 * R * w) / Math.max(v, 1)) * v * v) / Math.max(c, 1e-6); ax += cx * L; ay += cy * L; az += cz * L; }
    b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  }
  if (!grounded) { b.vy -= G * dt; const d = 1 - 0.12 * dt; b.wx *= d; b.wy *= d; b.wz *= d; }
  else {
    b.vy = 0; b.y = R;
    // slip velocity at the contact point decides between skidding and rolling
    const sx = b.vx + b.wz * R, sz = b.vz - b.wx * R, s = Math.hypot(sx, sz);
    if (s > 0.25) { const j = Math.min(GRIP * G * dt, s / (1 + 1 / INERTIA)), fx = (-sx / s) * j, fz = (-sz / s) * j; b.vx += fx; b.vz += fz; b.wz += fx / (INERTIA * R); b.wx -= fz / (INERTIA * R); }
    else { b.wx = b.vz / R; b.wz = -b.vx / R; }
    const h = Math.hypot(b.vx, b.vz), nh = Math.max(0, h - ROLL * dt), q = h > 1e-6 ? nh / h : 0; b.vx *= q; b.vz *= q; if (nh < 0.03) { b.vx = b.vz = 0; b.wx = b.wz = 0; } else { b.wx *= q; b.wz *= q; }
    // side spin makes a rolling ball drift, a little and then less
    if (Math.abs(b.wy) > 1) { const c = 0.0045 * b.wy * dt, vx = b.vx; b.vx += c * b.vz; b.vz -= c * vx; } b.wy *= 1 - 0.7 * dt;
  }
  const px = b.x; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.y < R) {
    b.y = R; const vn = -b.vy;
    if (vn > 0.35) {
      onHit?.('bounce', vn, 0); b.vy = vn * (BOUNCE - Math.min(0.14, vn * 0.009)); if (b.vy < 0.4) b.vy = 0;
      const sx = b.vx + b.wz * R, sz = b.vz - b.wx * R, s = Math.hypot(sx, sz);
      if (s > 0.02) { const j = Math.min(GRIP * 1.5 * vn, s / (1 + 1 / INERTIA)), fx = (-sx / s) * j, fz = (-sz / s) * j; b.vx += fx; b.vz += fz; b.wz += fx / (INERTIA * R); b.wx -= fz / (INERTIA * R); }
    } else b.vy = 0;
  }
  if (world) collide(b, px, dt, onHit);
}

function rod(b: Ball, ax: number, ay: number, az: number, bx: number, by: number, bz: number, hit?: (h: Hit, s: number, side: number) => void): void {
  const dx = bx - ax, dy = by - ay, dz = bz - az, t = clamp(((b.x - ax) * dx + (b.y - ay) * dy + (b.z - az) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  const nx = b.x - ax - dx * t, ny = b.y - ay - dy * t, nz = b.z - az - dz * t, d = Math.hypot(nx, ny, nz), m = R + GOAL.POST;
  if (d >= m || d < 1e-6) return;
  const ux = nx / d, uy = ny / d, uz = nz / d; b.x += ux * (m - d); b.y += uy * (m - d); b.z += uz * (m - d);
  const vn = b.vx * ux + b.vy * uy + b.vz * uz; if (vn < 0) { const j = -1.72 * vn; b.vx += ux * j; b.vy += uy * j; b.vz += uz * j; if (vn < -0.6) hit?.('post', -vn, Math.sign(ax)); }
}
function collide(b: Ball, px: number, dt: number, hit?: (h: Hit, s: number, side: number) => void): void {
  const { X, HALF, H, POST, DEPTH } = GOAL, s = Math.sign(b.x) || 1, ax = Math.abs(b.x), hz = HALF + POST;
  if (ax > X - 1.5 && ax < X + DEPTH + 1 && Math.abs(b.z) < HALF + 1 && b.y < H + 1) {
    for (const z of [-hz, hz]) rod(b, s * X, 0, z, s * X, H + POST, z, hit);
    rod(b, s * X, H + POST, -hz, s * X, H + POST, hz, hit);
    if (!b.inNet && Math.abs(px) <= X && ax > X && Math.abs(b.z) < HALF && b.y < H) b.inNet = true;
    if (b.inNet && ax < X - R) b.inNet = false;
    // the net gives, then drags the ball to a stop
    const soft = (pen: number, get: () => number, set: (v: number) => void, dir: number): void => {
      if (pen <= 0) return; const v = get(), out = v * dir; if (out > 1.5) hit?.('net', out, s);
      set(v - dir * (pen * 45 + Math.max(0, out) * Math.min(100, 62 + pen * 60)) * dt); const f = 1 - 9 * dt; b.vx *= f; b.vy *= f; b.vz *= f;
    };
    if (b.inNet) {
      soft(ax + R - (X + DEPTH), () => b.vx, (v) => { b.vx = v; }, s); soft(b.z + R - HALF, () => b.vz, (v) => { b.vz = v; }, 1); soft(-b.z + R - HALF, () => b.vz, (v) => { b.vz = v; }, -1); soft(b.y + R - H, () => b.vy, (v) => { b.vy = v; }, 1);
    } else if (ax > X + 0.05 && ax < X + DEPTH + R && Math.abs(b.z) < HALF + R && b.y < H + R) {
      // side, back or top netting from the outside
      const dz = HALF + R - Math.abs(b.z), dx = X + DEPTH + R - ax, dy = H + R - b.y, m = Math.min(dz, dx, dy);
      if (m === dz) { const q = Math.sign(b.z); if (b.vz * q < 0) { hit?.('net', -b.vz * q, s); b.vz *= -0.12; } b.z += q * dz; } else if (m === dx) { if (b.vx * s < 0) { hit?.('net', -b.vx * s, s); b.vx *= -0.12; } b.x += s * dx; } else { if (b.vy < 0) { hit?.('net', -b.vy, s); b.vy *= -0.12; } b.y += dy; b.vx += s * 1.5 * dt; }
      b.vx *= 1 - 3 * dt; b.vz *= 1 - 3 * dt;
    }
  }
  if (Math.abs(b.x) > BOARDS.X - R && b.y < 1.05) { const q = Math.sign(b.x); if (b.vx * q > 0) { hit?.('board', b.vx * q, q); b.vx *= -0.45; } b.x = q * (BOARDS.X - R); }
  if (Math.abs(b.z) > BOARDS.Z - R && b.y < 1.05) { const q = Math.sign(b.z); if (b.vz * q > 0) { hit?.('board', b.vz * q, q); b.vz *= -0.45; } b.z = q * (BOARDS.Z - R); }
  b.x = clamp(b.x, -75, 75); b.z = clamp(b.z, -55, 55);
}

/** launch speed for a rolling ball that must still be moving at `vf` after `d` metres (exact for this drag model) */
export const rollSpeed = (d: number, vf: number): number => Math.sqrt((vf * vf + ROLL / DRAG) * Math.exp(2 * DRAG * d) - ROLL / DRAG);
/** after d metres: how long it took and how fast it still is (exact). Give the finishing speed instead to get the launch. */
const KR = Math.sqrt(DRAG * ROLL), KS = Math.sqrt(DRAG / ROLL);
export function rollRun(v0: number, d: number, end?: number): { v: number; t: number } { const v = end !== undefined ? rollSpeed(d, end) : v0, e2 = end !== undefined ? end * end : (v * v + ROLL / DRAG) * Math.exp(-2 * DRAG * d) - ROLL / DRAG; if (e2 <= 0) return { v: end !== undefined ? v : 0, t: 9 }; const e = Math.sqrt(e2); return { v: end !== undefined ? v : e, t: (Math.atan(v * KS) - Math.atan(e * KS)) / KR }; }
/** how far a ball rolled at v travels before it is down to vf */
export const rollDistance = (v: number, vf: number): number => Math.log((v * v + ROLL / DRAG) / (vf * vf + ROLL / DRAG)) / (2 * DRAG);
export function kickBall(b: Ball, vx: number, vy: number, vz: number, wx = 0, wy = 0, wz = 0): void { b.vx = vx; b.vy = vy; b.vz = vz; b.wx = wx; b.wy = wy; b.wz = wz; }
/** give a ground ball natural rolling spin so it does not skid */
export function rollBall(b: Ball, vx: number, vz: number): void { kickBall(b, vx, 0, vz, vz / R, 0, -vx / R); b.y = R; }

/** Finds the launch that carries the ball from b to a height ty above (tx, tz). `elev` fixed solves for speed; `speed` fixed solves for elevation. */
export interface Launch { vx: number; vy: number; vz: number; t: number; ok: boolean }
export function solveFlight(b: Ball, tx: number, ty: number, tz: number, by: { elev?: number; speed?: number }, spin: (ux: number, uz: number) => [number, number, number]): Launch {
  const dx = tx - b.x, dz = tz - b.z, D = Math.max(0.5, Math.hypot(dx, dz)), base = Math.atan2(dx, dz); let yaw = base, el = by.elev ?? 0.12, sp = by.speed ?? Math.sqrt((G * D) / Math.max(0.2, Math.sin(2 * (by.elev ?? 0.6)))) * 1.12, t = 0, ok = false;
  const c: Ball = newBall();
  for (let it = 0; it < 14; it++) {
    const ux = Math.sin(yaw), uz = Math.cos(yaw), [wx, wy, wz] = spin(ux, uz); Object.assign(c, b, { inNet: false }); kickBall(c, ux * Math.cos(el) * sp, Math.sin(el) * sp, uz * Math.cos(el) * sp, wx, wy, wz); t = 0;
    let along = 0, down = false; while (t < 5) { stepBall(c, 1 / 120, () => { down = true; }, false); t += 1 / 120; along = (c.x - b.x) * Math.sin(base) + (c.z - b.z) * Math.cos(base); if (along >= D) break; if (by.elev !== undefined && (down || (c.vy < 0 && c.y <= Math.max(ty, R)))) break; if (Math.hypot(c.vx, c.vz) < 0.3) break; }
    const side = (c.x - b.x) * Math.cos(base) - (c.z - b.z) * Math.sin(base), ey = c.y - ty; yaw -= Math.atan2(side, Math.max(along, 1));
    if (by.elev !== undefined) { const short = D - along - (along >= D - 0.05 ? ey / Math.max(0.25, Math.tan(Math.abs(Math.atan2(c.vy, Math.hypot(c.vx, c.vz))))) : 0); ok = Math.abs(short) < 0.25; sp *= 1 + clamp((0.5 * short) / D, -0.25, 0.25); }
    else { ok = Math.abs(ey) < 0.06 && along >= D - 0.1; el = clamp(el - clamp(ey / D, -0.2, 0.2) * 0.95, -0.05, 1.1); }
    if (ok && Math.abs(side) < 0.06 && it > 2) break;
  }
  return { vx: Math.sin(yaw) * Math.cos(el) * sp, vy: Math.sin(el) * sp, vz: Math.cos(yaw) * Math.cos(el) * sp, t, ok };
}
