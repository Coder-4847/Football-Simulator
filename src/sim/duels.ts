import { angDiff, clamp, clamp01, lerp } from '../core/math';
import { kickBall, newBall, R, rollBall, solveFlight } from './ball';
import { FIELD, noInput } from './player';
import { endTrick } from './tricks';
import { nextId, type Act, type Actor, type World } from './world';

/** a standing or slide tackle that has been committed to */
export interface Duel { kind: 'stand' | 'slide'; act: Act; dir: number; t: number; T: number; /** where the boot is going, fixed soon after the start */ ax: number; az: number; v: number; ball: boolean; done: boolean }
/** on the floor: seconds since going down, when to start getting up, when it is over */
export interface Down { t: number; up: number; end: number; front: boolean; rising: boolean }
export interface Toss { kind: 'throw' | 'bowl' | 'punt' | 'throwin'; act: Act; to: number | null; dir: number; dist: number }

export const canDuel = (w: World, a: Actor): boolean => !a.duel && !a.down && !a.kick && !a.trick && !a.toss && a.stun <= 0 && !a.keeper && !w.dead && !w.set && w.holder === null && a.bait === null;
/** time constant of getting up to lunging speed (half in 45 ms) */ const LAG = 0.045 / Math.LN2;
/** where to put a boot: the ball if it can be reached, else straight ahead */
export function startDuel(w: World, a: Actor, kind: Duel['kind'], err = 0): void {
  if (!canDuel(w, a) || a.off > 0.4) return; const slide = kind === 'slide', reach = slide ? 1 : 0.8; let T = slide ? 0.3 : 0.2, [bx, by, bz] = w.at(T);
  // it takes a moment to get up to sliding speed: go to ground when the leg will get there with the ball, not before
  const along = (x: number, z: number): number => { const l = Math.hypot(x - a.x, z - a.z) || 1; return (a.vx * (x - a.x) + a.vz * (z - a.z)) / l; }, run = (v: number, s0: number, t: number): number => v * t - (v - s0) * LAG * (1 - Math.exp(-t / LAG));
  if (slide) while (T < 0.52 && Math.hypot(bx - a.x, bz - a.z) - reach > run(8, along(bx, bz), T)) { T += 0.02; [bx, by, bz] = w.at(T); }
  const sp = Math.hypot(a.vx, a.vz), stick = Math.hypot(a.pad.mx, a.pad.mz) > 0.3 ? Math.atan2(a.pad.mx, a.pad.mz) : null, to = Math.atan2(bx - a.x, bz - a.z), d = Math.hypot(bx - a.x, bz - a.z), far = slide ? 4.9 : 1.95;
  const seek = d < far && by < 0.6 && (stick === null || Math.abs(angDiff(to, stick)) < (d < 1.3 ? 2 : 1)); const dir = (seek ? to : stick ?? a.face) + err * 0.35, s0 = along(a.x + Math.sin(dir), a.z + Math.cos(dir)), q = LAG * (1 - Math.exp(-T / LAG)), v = slide ? (seek ? clamp((d - reach - s0 * q) / (T - q), 1.5, 8) : clamp(sp + 1, 5, 8)) : clamp((seek ? d - reach + 0.06 : 0.5) / T, 0, 4.6), l = slide ? Math.min(seek ? d : 9, run(v, s0, T) + reach) : Math.min(seek ? d : 9, v * T + reach);
  const foot = (seek ? (Math.abs(angDiff(to, a.face)) > 0.3 ? angDiff(to, a.face) < 0 : a.strong === 1) : a.strong === 1) ? 1 : 0, ax = a.x + Math.sin(dir) * l, az = a.z + Math.cos(dir) * l;
  a.plan = null; a.order = null; a.charge = null; a.tap = null; a.act = { id: nextId(), kind: kind === 'stand' ? 'tackle' : 'slide', foot, t: T, dir, x: ax, y: R, z: az }; a.duel = { kind, act: a.act, dir, t: 0, T, ax, az, v, ball: false, done: false }; w.events.push({ type: 'lunge', by: a.id, slide: kind === 'slide' });
}
export function duelStep(w: World, a: Actor, dt: number): void {
  const d = a.duel!, b = w.ball; d.t += dt; const slide = d.kind === 'slide', k = 1 - Math.pow(0.5, dt / 0.045); let v = d.v; if (slide) v = Math.max(0, d.t < d.T ? d.v : d.v - (d.t - d.T) * 8.5); else if (d.t > d.T) v = Math.max(0, 1.4 - (d.t - d.T) * 6);
  a.vx += (Math.sin(d.dir) * v - a.vx) * k; a.vz += (Math.cos(d.dir) * v - a.vz) * k; a.face += clamp(angDiff(d.dir, a.face), -9 * dt, 9 * dt); a.x += a.vx * dt; a.z += a.vz * dt; a.move = noInput();
  // the boot follows a small change of plan, not a big one
  if (d.t < d.T - 0.06) { const [x, , z] = w.at(d.T - d.t), dx = x - d.act.x, dz = z - d.act.z, l = Math.hypot(dx, dz), m = 1.3 * dt; if (l < 0.5 && l > 1e-3) { d.act.x += (dx / l) * Math.min(l, m); d.act.z += (dz / l) * Math.min(l, m); } }
  const open = w.set ? false : slide ? d.t >= d.T - 0.004 && d.t < d.T + 0.32 : d.t >= d.T && !d.done; if (open && !d.done) {
    const reach = slide ? 1 : 0, fx = slide ? a.x + Math.sin(d.dir) * reach : d.act.x, fz = slide ? a.z + Math.cos(d.dir) * reach : d.act.z, sx = slide ? a.x : fx, sz = slide ? a.z : fz, near = seg(sx, sz, fx, fz, b.x, b.z); const o = w.owner !== null ? w.actors[w.owner]! : null, foe = o && o.team !== a.team ? o : null;
    const man = slide ? w.actors.find((q) => q.active && q.team !== a.team && !q.down && !q.keeper && seg(sx, sz, fx, fz, q.x, q.z) < 0.34) : foe && Math.hypot(fx - foe.x, fz - foe.z) < 0.3 ? foe : undefined, shield = !!foe && w.dist(foe, a) < w.dist(b, a) - 0.12 && near > 0.12;
    // a slide that goes through the back of the man to get there is a foul, ball or no ball
    const along = (x: number, z: number): number => (x - a.x) * Math.sin(d.dir) + (z - a.z) * Math.cos(d.dir), through = slide && !!man && Math.abs(angDiff(d.dir, man.face)) < 1 && along(man.x, man.z) < along(b.x, b.z) - 0.2, steady = !!man && man.stun < 0.2;
    if (!through && near < (slide ? 0.36 : 0.33) && b.y < 0.55 && !(shield && !slide) && w.holder === null && !(w.big && !slide && foe && w.rand() < (Math.abs(angDiff(d.dir, foe.face)) < 1 ? 0.34 : 0.07) && (hitMan(w, a, foe, d), (d.done = true)))) { d.ball = d.done = true; win(w, a, d, foe); if (slide && man && steady && w.rand() < 0.6) tumble(w, man, d.dir); }
    else if (!d.done && man && (slide || shield)) { d.done = true; hitMan(w, a, man, d); }
    // a leg left hanging: eleven a side has a referee for that
    else if (!slide && w.big && !d.done) { const f = foe ?? w.actors.find((q) => q.active && q.team !== a.team && !q.down && !q.keeper && w.dist(q, b) < 1.2); if (f && Math.hypot(d.act.x - f.x, d.act.z - f.z) < 0.62 && w.rand() < 0.45) { d.done = true; hitMan(w, a, f, d); } }
    if (!slide) { d.done = true; if (!d.ball) a.stun = Math.max(a.stun, 0.55); }
  }
  if (d.t > d.T + (slide ? 0.62 : 0.24)) { a.duel = null; if (slide) { a.down = { t: 0, up: 0, end: 0.72, front: false, rising: false }; } }
}
function seg(ax: number, az: number, bx: number, bz: number, x: number, z: number): number { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l > 1e-6 ? clamp01(((x - ax) * dx + (z - az) * dz) / l) : 0; return Math.hypot(ax + dx * t - x, az + dz * t - z); }
function win(w: World, a: Actor, d: Duel, foe: Actor | null): void {
  const b = w.ball, slide = d.kind === 'slide', keep = !slide && w.rand() < 0.45 + (a.skill.control - 60) * 0.008, an = d.dir + w.gauss() * (keep ? 0.35 : 0.9), v = slide ? 6.5 : keep ? 2.4 : 4.6; rollBall(b, Math.sin(an) * v, Math.cos(an) * v); if (slide) b.vy = 1.2; w.fresh();
  if (foe) { rob(foe); foe.stun = 0.3; foe.off = 0.55; } w.owner = keep ? a.id : null; w.lastTeam = a.team; w.receiver = null; w.lastKick = null; a.off = keep ? 0.12 : slide ? 0.9 : 0.25; a.last = w.time; w.events.push({ type: 'tackle', by: a.id, from: foe?.id ?? -1 }); if (keep) w.take(a.id); if (foe && !foe.down && !slide && w.rand() < 0.45) stagger(w, foe, d.dir);
}
function hitMan(w: World, a: Actor, o: Actor, d: Duel): void {
  const run = Math.hypot(o.vx, o.vz), had = w.owner === o.id || w.dist(o, w.ball) < 1.6; if (d.kind === 'slide' || run > 3 || w.rand() < 0.3) tumble(w, o, d.dir); else stagger(w, o, d.dir); a.stun = Math.max(a.stun, 0.5); if (w.owner === o.id) w.owner = null; if (had || d.kind === 'slide') w.events.push({ type: 'foul', by: a.id, on: o.id, x: o.x, z: o.z, slide: d.kind === 'slide', back: Math.abs(angDiff(d.dir, o.face)) < 1 });
}
/** everything a player was about to do is off */
export function rob(o: Actor): void { endTrick(o); o.plan = null; o.kick = null; o.charge = o.order = null; o.duel = null; o.toss = null; if (o.tap && o.tap.t > 0) o.tap = null; }
/** knocked off the feet by a push along `dir` */
export function tumble(w: World, o: Actor, dir: number): void {
  if (o.down || o.dive) return; rob(o); const v = Math.hypot(o.vx, o.vz), front = v > 2 || Math.abs(angDiff(dir, o.face)) < 1.6, T = front ? 0.45 : 0.5; o.act = { id: nextId(), kind: front ? 'fall' : 'fallback', foot: 1, t: T, dir: o.face, x: o.x, y: 0, z: o.z }; o.down = { t: 0, up: T + 0.45 + 0.35 * w.rand(), end: 0, front, rising: false }; o.down.end = o.down.up + (front ? 0.95 : 1.05); w.events.push({ type: 'fall', id: o.id });
}
/** knocked off balance but still up */
export function stagger(w: World, o: Actor, dir: number): void { if (o.down || o.dive) return; rob(o); o.act = { id: nextId(), kind: 'stumble', foot: 1, t: 0.1, dir, x: o.x, y: 0, z: o.z }; o.slow = 0.75; o.stun = Math.max(o.stun, 0.22); void w; }
export function downStep(_w: World, a: Actor, dt: number): void {
  const d = a.down!; d.t += dt; const k = Math.pow(0.5, dt / (d.t < 0.3 ? 0.22 : 0.09)); a.vx *= k; a.vz *= k; a.x += a.vx * dt; a.z += a.vz * dt; a.move = noInput();
  if (!d.rising && d.t >= d.up) { d.rising = true; a.act = { id: nextId(), kind: d.front ? 'getupf' : 'getup', foot: a.act?.foot ?? 1, t: d.end - d.up, dir: a.face, x: a.x, y: 0, z: a.z }; } if (d.t >= d.end) { a.down = null; a.stun = 0; a.off = 0; }
}
/** two runners shoulder to shoulder */
export function shoulders(w: World, a: Actor, b: Actor): void {
  if (a.team === b.team || a.clash > 0 || b.clash > 0 || a.keeper || b.keeper || a.duel || b.duel || a.down || b.down) return; const va = Math.hypot(a.vx, a.vz), vb = Math.hypot(b.vx, b.vz); if (va < 2.6 || vb < 2.6) return; const side = Math.abs(Math.sin(angDiff(Math.atan2(b.x - a.x, b.z - a.z), Math.atan2(a.vx, a.vz)))), same = Math.cos(angDiff(Math.atan2(a.vx, a.vz), Math.atan2(b.vx, b.vz))); if (side < 0.55 || same < 0.3) return;
  a.clash = b.clash = 0.9; const p = clamp01(0.5 + (a.skill.strength - b.skill.strength) * 0.016 + (a.pad.jockey ? 0.16 : 0) - (b.pad.jockey ? 0.16 : 0)), won = w.rand() < p, hi = won ? a : b, lo = won ? b : a, dx = lo.x - hi.x, dz = lo.z - hi.z, l = Math.hypot(dx, dz) || 1, push = 1 + w.rand();
  lo.vx += (dx / l) * push; lo.vz += (dz / l) * push; lo.vx *= 0.82; lo.vz *= 0.82; if (hi.act === null && !hi.trick && !hi.kick) hi.act = { id: nextId(), kind: 'barge', foot: 1, t: 0.06, dir: hi.face, x: lo.x, y: 0, z: lo.z }; const bad = w.rand(); w.events.push({ type: 'barge', by: hi.id, on: lo.id });
  if (bad < 0.24) { const had = w.owner === lo.id; stagger(w, lo, Math.atan2(dx, dz)); if (had) { w.owner = null; lo.off = 0.35; } } else if (lo.act === null && !lo.trick && !lo.kick) lo.act = { id: nextId(), kind: 'barge', foot: 1, t: 0.06, dir: lo.face, x: hi.x, y: 0, z: hi.z };
}

// ---------- by hand ----------
/** throw, roll or punt the ball that is in the hands */
export function startToss(w: World, a: Actor, kind: Toss['kind'], dir: number, dist: number, to: number | null): void { if (a.toss || w.holder !== a.id || a.dive || a.down) return; a.order = a.charge = null; const T = kind === 'throwin' ? 0.6 : 0.55; a.act = { id: nextId(), kind, foot: a.strong, t: T, dir, x: a.x, y: 1, z: a.z }; a.toss = { kind, act: a.act, to, dir, dist }; }
export function tossStep(w: World, a: Actor, dt: number): void {
  const q = a.toss!, T = q.act; a.vx *= 1 - 5 * dt; a.vz *= 1 - 5 * dt; if (q.kind === 'punt' && T.t < 0.4) { a.vx += Math.sin(q.dir) * 8 * dt; a.vz += Math.cos(q.dir) * 8 * dt; } a.x += a.vx * dt; a.z += a.vz * dt; a.face += clamp(angDiff(q.dir, a.face), -7 * dt, 7 * dt); a.move = noInput(); if (w.holder !== a.id) { a.toss = null; return; }
  const s = Math.sin(a.face), c = Math.cos(a.face), lat = a.strong ? -1 : 1; if (q.kind === 'punt') { T.x = a.x + s * 0.62 + c * 0.17 * lat; T.z = a.z + c * 0.62 - s * 0.17 * lat; T.y = 0.5; } if (T.t > 0) return;
  const b = w.ball, h = q.kind === 'throw' ? [0.3, 1.95, 0.35] : q.kind === 'bowl' ? [0.28, 0.45, 0.45] : q.kind === 'throwin' ? [0, 2.05, 0.3] : [0.17, 0.5, 0.62]; Object.assign(b, newBall(a.x + s * h[2]! + c * h[0]! * lat, a.z + c * h[2]! - s * h[0]! * lat)); b.y = h[1]!; const tx = a.x + Math.sin(q.dir) * q.dist, tz = a.z + Math.cos(q.dir) * q.dist, e = w.gauss() * 0.03;
  if (q.kind === 'bowl') { const v = Math.sqrt(4 * 4 + 2 * 0.95 * q.dist) * 1.06; rollBall(b, Math.sin(q.dir + e) * v, Math.cos(q.dir + e) * v); b.y = h[1]!; } else { const L = solveFlight(b, tx, q.kind === 'punt' ? 0.2 : 0.5, tz, { elev: q.kind === 'punt' ? 0.72 : q.kind === 'throwin' ? 0.42 : lerp(0.18, 0.5, clamp01(q.dist / 34)) }, () => [0, 0, 0]), k = 1 + w.gauss() * 0.04; kickBall(b, (L.vx * Math.cos(e) + L.vz * Math.sin(e)) * k, L.vy, (L.vz * Math.cos(e) - L.vx * Math.sin(e)) * k); }
  w.set = null; w.holder = null; w.owner = null; w.lastTeam = a.team; w.receiver = q.to; w.lastKick = null; a.toss = null; a.off = 0.7; a.follow = 0.25; w.fresh(); w.events.push({ type: 'toss', by: a.id, kind: q.kind }); if (q.to !== null) w.take(q.to, false, w.seats.find((s) => s.id === a.id));
}
/** picks a team-mate in space, further away counts less; null when nobody is free */
export function freeMate(w: World, a: Actor, max = 40): { m: Actor; d: number; open: number } | null {
  let best: { m: Actor; d: number; open: number } | null = null, bs = 0; for (const m of w.actors) { if (!m.active || m.team !== a.team || m === a || m.keeper || m.down) continue; const d = w.dist(a, m); if (d < 3 || d > max) continue; let open = 6; for (const o of w.actors) if (o.active && o.team !== a.team) open = Math.min(open, w.dist(m, o), seg(a.x, a.z, m.x, m.z, o.x, o.z) * 1.6 + (w.dist(a, o) < 1 ? 2 : 0)); const s = open - d * 0.05 + m.x * w.attack(a.team) * 0.03 + 1; if (s > bs) { bs = s; best = { m, d, open }; } } return best;
}
export function keeperRelease(w: World, a: Actor): void {
  const f = freeMate(w, a, FIELD.X * 1.3), dir = w.attack(a.team); if (f && f.open > 1.7) { const t = 0.35 + f.d * 0.05, tx = f.m.x + f.m.vx * t, tz = f.m.z + f.m.vz * t; startToss(w, a, f.d < 13 ? 'bowl' : f.d < 30 ? 'throw' : 'punt', Math.atan2(tx - a.x, tz - a.z), Math.hypot(tx - a.x, tz - a.z), f.m.id); return; }
  const z = (w.rand() - 0.5) * FIELD.Z, x = a.x + dir * Math.min(38, FIELD.X * 1.25), m = w.nearest(a.team, { x, z }); startToss(w, a, 'punt', Math.atan2(x - a.x, z - a.z), Math.hypot(x - a.x, z - a.z), m?.id ?? null);
}
/** forward speed a celebration needs under it, by clip number */
const PARTY = [5, 0, 0.6, 0, 0, 0, 0, 4.2, 2.4], PLEN = [2.1, 3.4, 2.1, 1.3, 2.5, 1.4, 1.2, 2.6, 2.2];
export const CELEBRATIONS = PARTY.length;
export function celebrate(w: World, a: Actor, n: number): void { if (a.down || a.show) return; rob(a); const i = clamp(n | 0, 0, PARTY.length - 1); a.act = { id: nextId(), kind: 'cele', foot: 1, t: i === 0 ? 0.3 : 0.04, dir: a.face, x: a.x, y: 0, z: a.z, n: i }; a.show = { n: i, t: 0, v: PARTY[i]!, len: PLEN[i]! }; void w; }
export function despair(w: World, a: Actor): void { if (a.down || a.show || a.dive) return; rob(a); a.act = { id: nextId(), kind: 'sad', foot: 1, t: 0.04, dir: a.face, x: a.x, y: 0, z: a.z, n: Math.floor(w.rand() * 4) }; a.show = { n: -1, t: 0, v: 0, len: 2.4 }; }
export function showStep(_w: World, a: Actor, dt: number): void { const s = a.show!; s.t += dt; const v = s.n === 0 ? Math.max(0, 5 - s.t * 3.6) : s.v, k = 1 - Math.pow(0.5, dt / 0.12); if (s.n === 7) a.face += Math.sin(s.t * 2.6) * 0.75 * dt; a.vx += (Math.sin(a.face) * v - a.vx) * k; a.vz += (Math.cos(a.face) * v - a.vz) * k; a.x += a.vx * dt; a.z += a.vz * dt; a.move = noInput(); if (s.t > s.len) a.show = null; }
