import { angDiff, clamp, clamp01, lerp, smooth } from '../core/math';
import raw from './skills.json';
import { kickBall, R, rollBall } from './ball';
import { topSpeed } from './player';
import { nextId, type Act, type Actor, type World } from './world';

/** A skill move. The animation tools read the same table, so body, boots and ball always agree. See tools/skill_list.py for the columns. */
export interface TrickDef { id: string; name: string; stars: number; g: string; tip: string; k: Array<[number, number, number, 'L' | 'R', string, string?]>; b: number[][]; y: number[][]; x: number[]; fool?: [number, string]; ahead?: number; free?: number }
export const TRICKS = raw as unknown as TrickDef[];
export const trickBy = (id: string): TrickDef => TRICKS.find((t) => t.id === id)!;
/** a move in progress. side +1 is the version in the table, -1 its mirror image */
export interface Trick { def: TrickDef; side: 1 | -1; /** seconds since the start; not started while waiting */ t: number; wait: number; dir: number; s0: number; key: number; act: Act | null; tap: Act | null; exit: number; fooled: boolean; cx: number; cz: number; out: boolean }

const step3 = (u: number): number => u * u * (3 - 2 * u);
/** value i of [time, value...] rows, eased between them */
export function keys(k: number[][], t: number, i: number): number { if (t <= k[0]![0]!) return k[0]![i]!; for (let n = 1; n < k.length; n++) { const a = k[n - 1]!, b = k[n]!; if (t <= b[0]!) return a[i]! + (b[i]! - a[i]!) * step3((t - a[0]!) / (b[0]! - a[0]!)); } return k[k.length - 1]![i]!; }
export const lastTouch = (d: TrickDef): number => d.k[d.k.length - 1]![0];
/** body velocity along the starting heading and to its right (before mirroring) */
export function bodyVel(d: TrickDef, s0: number, t: number): [number, number] {
  const tl = lastTouch(d), tk = Math.min(t, tl); let f = keys(d.b, tk, 1) * s0 + keys(d.b, tk, 2), r = keys(d.b, tk, 3); const w = step3(clamp01((t - tl) / 0.16)), e = (d.x[0]! * Math.PI) / 180, v = d.x[1]! * s0 + d.x[2]!; r += (Math.sin(e) * v - r) * w; f += (Math.cos(e) * v - f) * w; return [r, f];
}
export function travel(d: TrickDef, s0: number, a: number, b: number): [number, number] { let r = 0, f = 0; const n = Math.max(1, Math.ceil((b - a) * 60)), h = (b - a) / n; for (let i = 0; i < n; i++) { const v = bodyVel(d, s0, a + (i + 0.5) * h); r += v[0] * h; f += v[1] * h; } return [r, f]; }
/** right-forward offset in the move's own axes to a world offset */
const world = (k: Trick, r: number, f: number): [number, number] => { const s = Math.sin(k.dir), c = Math.cos(k.dir), q = r * k.side; return [f * s - q * c, f * c + q * s]; };
const footOf = (k: Trick, f: 'L' | 'R'): 0 | 1 => ((f === 'R') === (k.side > 0) ? 1 : 0);
const TAIL = 0.24;

/** asks for a move; it begins as soon as the ball is in the right place. Returns false if this player cannot do it. */
export function askTrick(w: World, a: Actor, id: string, side: 1 | -1 = 1): boolean {
  const def = trickBy(id); if (!def || a.trick || a.kick || a.down || a.duel || w.owner !== a.id || w.dead) return false; if (def.stars > a.stars) { w.events.push({ type: 'cant', by: a.id, id }); return false; }
  a.charge = null; a.order = null; a.trick = { def, side, t: 0, wait: 0, dir: a.face, s0: 0, key: 0, act: null, tap: null, exit: 0, fooled: false, cx: 0, cz: 0, out: false }; return true;
}
/** for moves without a left and right on the stick: go the way the left stick points */
export function sideFor(a: Actor, d: TrickDef): 1 | -1 { const st = Math.hypot(a.pad.mx, a.pad.mz) > 0.3 ? angDiff(a.face, Math.atan2(a.pad.mx, a.pad.mz)) : 0, e = Math.sign(d.x[0]!) || 1; if (Math.abs(st) > 0.25 && Math.abs(st) < 2.9) return (Math.sign(st) * e) as 1 | -1; return a.strong ? 1 : -1; }

/** before the first touch: wait for the ball to roll into place. Returns true once the move has begun. */
export function trickWait(w: World, a: Actor, dt: number): boolean {
  const k = a.trick!; if (k.t > 0 || k.act) return true; if (w.owner !== a.id) { a.trick = null; return false; }
  const v = Math.hypot(a.vx, a.vz), s0 = Math.min(v, 5.7), T = k.def.k[0]![0], h = v > 0.8 ? Math.atan2(a.vx, a.vz) : a.face; k.dir = h; k.wait += dt;
  const [r, f] = travel(k.def, s0, 0, T), [ox, oz] = world(k, r + k.def.k[0]![1], f + k.def.k[0]![2]), [bx, by, bz] = w.at(T), ex = bx - a.x - ox, ez = bz - a.z - oz, e = Math.hypot(ex, ez), lim = (k.wait < 0.22 ? 1.5 : k.wait < 0.45 ? 2.4 : k.wait < 0.7 ? 3.4 : k.wait < 0.9 ? 4.6 : 6.2) * T; if (k.wait > 0.25) a.pad.sprint = false;
  if (by > 0.35 || e > lim || Math.abs(angDiff(h, a.face)) > 0.7) { if (k.wait > 1.15) a.trick = null; return false; }
  k.s0 = s0; k.cx = ex / T; k.cz = ez / T; a.plan = null; const tl = lastTouch(k.def); k.act = a.act = { id: nextId(), kind: `sk:${k.def.id}`, foot: k.side > 0 ? 1 : 0, t: tl + TAIL, dir: h, x: a.x, y: 0, z: a.z, v: s0 }; w.events.push({ type: 'trick', by: a.id, id: k.def.id, side: k.side, done: false }); return true;
}
/** scripted movement, once the move has begun */
export function trickMove(w: World, a: Actor, dt: number): void {
  const k = a.trick!, d = k.def, tl = lastTouch(d), [r, f] = bodyVel(d, k.s0, k.t + dt / 2), [vx, vz] = world(k, r, f), first = d.k[0]![0], c = k.t < first ? 1 : 0; k.t += dt; const g = 1 - clamp01((k.t - tl) / 0.12), e = k.exit * (1 - g), cs = Math.cos(e), sn = Math.sin(e);
  let nx = vx + k.cx * c, nz = vz + k.cz * c; if (e) { const x = nx * cs + nz * sn, z = nz * cs - nx * sn; nx = x; nz = z; } const m = Math.hypot(nx, nz), top = topSpeed(a.skill); if (m > top) { nx *= top / m; nz *= top / m; }
  const b = 1 - Math.pow(0.5, dt / 0.03); a.vx += (nx - a.vx) * b; a.vz += (nz - a.vz) * b; a.x += a.vx * dt; a.z += a.vz * dt; a.face += angDiff(k.dir - ((keys(d.y, k.t, 1) * Math.PI) / 180) * k.side + e, a.face) * (1 - Math.pow(0.5, dt / 0.025)); const v = Math.hypot(a.vx, a.vz); a.move = { mx: a.vx / 5.4, mz: a.vz / 5.4, sprint: v > 5.6, jockey: false, face: null };
}
/** touches, in step with the boots */
export function trickBall(w: World, a: Actor, dt: number): void {
  const k = a.trick!, d = k.def, b = w.ball, tl = lastTouch(d); if (w.owner !== a.id || w.dead || b.y > 0.7 && !k.out) { endTrick(a); return; }
  const n = d.k[k.key];
  if (n) {
    const due = n[0] - k.t; const prev = k.key ? d.k[k.key - 1]! : null, carry = prev?.[5] === 'c';
    if (carry) { const p = where(k, a, n), u = step3(clamp01((k.t - prev![0]) / (n[0] - prev![0]))), q = where(k, a, prev!), tx = q[0] + (p[0] - q[0]) * u, tz = q[1] + (p[1] - q[1]) * u; if (Math.hypot(b.x - tx, b.z - tz) > 0.5) { endTrick(a); return; } const vx = (tx - b.x) / dt, vz = (tz - b.z) / dt, m = Math.min(1, 14 / Math.max(1, Math.hypot(vx, vz))); rollBall(b, vx * m, vz * m); w.fresh(); if (k.tap) { k.tap.t = Math.max(k.tap.t, 0); k.tap.x = b.x + b.vx * dt; k.tap.z = b.z + b.vz * dt; k.tap.y = R; } }
    if (due <= 0.12 && !(carry && prev![3] === n[3]) && (!k.tap || k.tap.key !== k.key)) { const [x, , z] = w.at(Math.max(0, due)); k.tap = a.tap = { id: nextId(), kind: 'pass', foot: footOf(k, n[3]), t: Math.max(due, 0.001), dir: k.dir, x, y: R, z, fix: true, su: n[4], key: k.key }; }
    if (k.tap && k.tap.key === k.key) { if (due > 0) { const [x, y, z] = w.at(due); k.tap.x = x; k.tap.y = y; k.tap.z = z; } k.tap.dir = heading(w, a, k); }
    if (due <= dt * 0.5) { if (w.dist(a, b) > 1.35) { endTrick(a); return; } touch(w, a, k); }
  }
  if (!k.fooled && d.fool && k.t >= d.fool[0] - 0.05) { k.fooled = true; bait(w, a, k); }
  if (k.t >= tl + TAIL) endTrick(a);
}
export function endTrick(a: Actor): void { const k = a.trick; a.trick = null; if (k?.act && a.act === k.act && !k.out) a.act = null; if (k?.tap && a.tap === k.tap && k.tap.t > 0) a.tap = null; }
/** where a table key sits in the world, measured from where the body is now */
function where(k: Trick, a: Actor, n: TrickDef['k'][number]): [number, number] { const [r, f] = k.t < n[0] ? travel(k.def, k.s0, k.t, n[0]) : [0, 0], [x, z] = world(k, r + n[1], f + n[2]); return [a.x + x, a.z + z]; }
function heading(_w: World, a: Actor, k: Trick): number { const n = k.def.k[k.key + 1]; if (!n) return k.dir - ((k.def.x[0]! * Math.PI) / 180) * k.side; const c = k.def.k[k.key]!, p = where(k, a, n), q = where(k, a, c); return Math.atan2(p[0] - q[0], p[1] - q[1]); }
function touch(w: World, a: Actor, k: Trick): void {
  const d = k.def, b = w.ball, n = d.k[k.key + 1], ctl = clamp01((a.skill.control - 40) / 55); k.key++; w.events.push({ type: 'touch', by: a.id, kind: 'trick', speed: 4 }); a.last = w.time;
  if (n) { if (d.k[k.key - 1]![5] === 'c') return; const p = where(k, a, n), t = Math.max(0.05, n[0] - k.t), dx = p[0] - b.x, dz = p[1] - b.z, l = Math.hypot(dx, dz), v = l / t + 0.375 * t; rollBall(b, (dx / (l || 1)) * v, (dz / (l || 1)) * v); w.fresh(); return; }
  // the way out: the left stick can bend it, the move decides the rest
  const mag = Math.hypot(a.pad.mx, a.pad.mz), out = k.dir - ((d.x[0]! * Math.PI) / 180) * k.side, st = Math.atan2(a.pad.mx, a.pad.mz); let h = out, ve = d.x[1]! * k.s0 + d.x[2]!;
  if (d.free) { k.out = true; if (mag < 0.2) { rollBall(b, 0, 0); w.fresh(); done(w, a, k); return; } h = st; const v = 2.6; rollBall(b, Math.sin(h) * v, Math.cos(h) * v); w.fresh(); done(w, a, k); return; }
  if (mag > 0.3) h = out + clamp(angDiff(st, out), -0.7, 0.7); const hard = 0.03 + 0.05 * smooth(3.5, 5.7, k.s0) + 0.025 * Math.max(0, d.stars - 2); h += w.gauss() * hard * lerp(1.6, 0.4, ctl); k.exit = angDiff(h, out); if (mag < 0.2) ve *= 0.75;
  const up = d.x[3] ?? 0, v = up > 3 ? ve * 0.98 + 0.5 : ve + (d.ahead ?? 0.85); if (up) kickBall(b, Math.sin(h) * v, up, Math.cos(h) * v, 0, 0, 0); else rollBall(b, Math.sin(h) * v, Math.cos(h) * v); w.fresh(); k.out = true; done(w, a, k);
}
function done(w: World, a: Actor, k: Trick): void { a.off = Math.max(a.off, 0.1); w.events.push({ type: 'trick', by: a.id, id: k.def.id, side: k.side, done: true }); }
/** defenders in front may buy the feint: the closer to the right distance, and the less they have seen of it, the better it sells */
function bait(w: World, a: Actor, k: Trick): void {
  for (const o of w.actors) {
    if (!o.active || o.team === a.team || o.keeper && k.def.fool![1] !== 'F' || o.down || o.duel || (o.team === 0 && o.id === w.controlled)) continue; const d = w.dist(a, o), at = Math.abs(angDiff(Math.atan2(o.x - a.x, o.z - a.z), k.dir)); if (d < 0.85 || d > 3.6 || at > 1.3) continue;
    const p = clamp01(0.5 + 0.07 * k.def.stars + 0.2 * smooth(1.0, 1.9, d) * (1 - smooth(2.7, 3.6, d)) + (a.skill.control - 80) * 0.008 - o.wise * 0.22 - (o.keeper ? 0.35 : 0)); o.wise = Math.min(3, o.wise + 1); if (w.rand() > p) continue;
    const s = k.def.fool![1], side = (s === 'R' ? 1 : s === 'L' ? -1 : 0) * k.side; o.bait = { t: 0.36 + 0.14 * w.rand(), x: side ? -Math.cos(k.dir) * side : 0, z: side ? Math.sin(k.dir) * side : 0 }; w.events.push({ type: 'fooled', by: a.id, who: o.id });
  }
}
