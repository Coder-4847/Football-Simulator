import { angDiff, clamp, clamp01, lerp, smooth } from '../core/math';
import { go, party, patience, readShot, step, type AiLevel } from './ai';
import { GOAL, rollSpeed } from './ball';
import { freeMate, keeperRelease, startDuel } from './duels';
import { arrive as pace } from './kick';
import { FORMATIONS } from './formation';
import { askTrick, TRICKS } from './tricks';
import { CHARGE, type Actor, type Button, type World } from './world';

/**
 * Eleven-a-side football. Each team thinks a few times a second and hands everyone a duty; each player then acts on it
 * at their own human pace, through the same pad a person holds.
 */
export interface Level extends AiLevel { name: string; /** how often a feint is tried */ flair: number; /** corners rather than the middle of the goal */ aim: number; /** 0 picks almost at random between decent options, 1 always the best */ calm: number; /** chance of noticing each opponent and each run */ vision: number }
/** Difficulty changes how quickly and how well decisions are made. Nobody runs faster or kicks harder. */
export const LEVELS: Level[] = [
  { name: 'Amateur', react: 0.52, press: 3, tackle: 0.45, flair: 0.1, aim: 0.15, calm: 0.2, vision: 0.6 },
  { name: 'Semi-pro', react: 0.4, press: 2.5, tackle: 0.65, flair: 0.2, aim: 0.3, calm: 0.45, vision: 0.75 },
  { name: 'Professional', react: 0.3, press: 2.1, tackle: 0.85, flair: 0.35, aim: 0.45, calm: 0.7, vision: 0.88 },
  { name: 'World class', react: 0.23, press: 1.8, tackle: 1.05, flair: 0.5, aim: 0.6, calm: 0.85, vision: 0.95 },
  { name: 'Legendary', react: 0.17, press: 1.7, tackle: 1.15, flair: 0.6, aim: 0.75, calm: 1, vision: 1 },
];
export interface Side { formation: string; level: Level; /** -1 defensive, 0 balanced, 1 attacking */ mind: number }
interface Mind { next: number; presser: number; trigger: number; runAt: number; runs: Map<number, { kind: 'behind' | 'overlap' | 'check' | 'third'; until: number; u: number; v: number }>; chaser: number; chaseX: number; chaseZ: number; off: number; line: number; had: boolean }

// ---------- how good is it to have the ball here? (u: metres towards their goal from halfway, v: towards our right) ----------
/** chance of scoring with a shot from here */
export function xg(u: number, v: number): number { const x = Math.max(0.5, GOAL.X - u), d = Math.hypot(x, v), ang = Math.atan2(7.32 * x, Math.max(0.2, x * x + v * v - 13.4)); return clamp(1.1 * Math.exp(-d / 9) * Math.min(1, (ang < 0 ? Math.PI + ang : ang) / 0.6), 0, 0.85); }
export const threat = (u: number, v: number): number => 0.75 * xg(u, v) + 0.006 + 0.045 * smooth(-50, 48, u) * lerp(1, 0.6, clamp01(Math.abs(v) / 34));

const near = (w: World, a: Actor, foe: boolean): [Actor | null, number] => { let b: Actor | null = null, d = 99; for (const o of w.actors) if (o.active && o !== a && !o.keeper && !o.down && (o.team !== a.team) === foe) { const e = w.dist(a, o); if (e < d) { d = e; b = o; } } return [b, d]; };
/** the last line an attacker may stand on, as the attacking team sees it */
export function offsideLine(w: World, team: number): number { const d = w.attack(team); let a = -99, b = -99; for (const o of w.actors) if (o.active && o.team !== team) { const u = o.x * d; if (u > a) { b = a; a = u; } else if (u > b) b = u; } return Math.max(b, w.ball.x * d, 0); }
/** chance that a ball along the ground from the ball to (x, z) gets past everybody, and that the team-mate is first to it */
function laneChance(w: World, a: Actor, x: number, z: number, arrive: number, mate: Actor | null, see: number): number {
  const b = w.ball, dx = x - b.x, dz = z - b.z, l = Math.hypot(dx, dz) || 1, speed = Math.min(27, rollSpeed(l, arrive)) * 0.82; let p = 1; for (const o of w.actors) {
    if (!o.active || o.team === a.team || o.down || w.rand() > see) continue; const k = clamp01(((o.x + o.vx * 0.3 - b.x) * dx + (o.z + o.vz * 0.3 - b.z) * dz) / (l * l)), q = Math.hypot(b.x + dx * k - o.x - o.vx * 0.3, b.z + dz * k - o.z - o.vz * 0.3), tb = (k * l) / speed + 0.3, to = Math.max(0, q - 0.8) / 6.8 + 0.12; if (k * l < 0.8 && q > 0.8) continue; if (k * l < 3 && q < 1) p = Math.min(p, 0.25); p = Math.min(p, 1 / (1 + Math.exp(-(to - tb) / 0.13)));
  }
  if (mate) p *= lerp(0.55, 1, smooth(0.6, 3, Math.min(9, ...w.actors.filter((o) => o.active && o.team !== a.team && !o.keeper).map((o) => Math.hypot(o.x - x, o.z - z))))); return p * Math.exp(-((l / 62) ** 2));
}
const powerFor = (b: Button, d: number): number => (b === 'lob' ? clamp((d - 12) / 46, 0.02, 1) : Math.pow(clamp((d - 5) / 41, 0.004, 1), 1 / 1.15));
/** press a kick button for as long as the distance needs, following a moving target until it is let go */
function kick(a: Actor, b: Button, power: number, aim: number, o: { to?: number; lead?: number; finesse?: boolean; mod?: boolean } = {}): void { a.press = { b, t: Math.max(0.02, power * CHARGE[b]), aim, ...o }; a.meant = o.to ?? null; }

export class Brain {
  private minds: [Mind, Mind] = [0, 1].map(() => ({ next: 0, presser: -1, trigger: 0, runAt: 0, runs: new Map(), chaser: -1, chaseX: 0, chaseZ: 0, off: 0, line: 0, had: false })) as unknown as [Mind, Mind]; private held = 0; private who = -1;
  constructor(readonly sides: [Side, Side]) {}
  reset(): void { for (const m of this.minds) { m.next = 0; m.runs.clear(); m.presser = m.chaser = -1; m.runAt = 0; } }
  readonly ai = (w: World, a: Actor, dt: number): void => {
    const p = a.pad, m = a.mood, L = this.sides[a.team].level, T = this.minds[a.team]; Object.assign(p, { pass: false, through: false, lob: false, shoot: false, finesse: false, mod: false, flick: null, trick: null }); a.think -= dt;
    if (w.owner !== this.who) { this.who = w.owner ?? -1; this.held = w.time; }
    const look = Math.atan2(w.ball.x - a.x, w.ball.z - a.z);
    if (w.dead) { a.press = null; if (w.party !== null) party(w, a); else if (a.keeper && !a.duty.job) go(a, a.x, a.z, false, look); else go(a, a.duty.x, a.duty.z, w.dist(a, a.duty) > 9 && a.duty.urge > 0.5, look, 0.6); Object.assign(p, m); return; }
    if (w.set) { if (w.set.taker === a.id) { this.restart(w, a, dt, L); return; } if (a.keeper && w.set.kind === 'penalty') go(a, a.x, a.z, false, look); else go(a, a.duty.x, a.duty.z, w.dist(a, a.duty) > 6, look, 0.5); Object.assign(p, m); return; }
    if (w.time >= T.next) { T.next = w.time + 0.2; this.team(w, a.team, T); }
    if (a.press) { this.push(w, a, dt); return; }
    if (a.keeper) { this.keeper(w, a, dt, L); if (a.press) this.push(w, a, 0); else Object.assign(p, m); return; }
    if (a.think <= 0) { a.think = L.react * lerp(0.65, 1.2, w.rand()) * (w.owner === a.id ? 0.75 : 1); if (w.owner === a.id) this.carry(w, a, L, T); else if (!this.air(w, a, L)) this.duty(w, a, L, T, look); }
    if (!a.press) Object.assign(p, m);
  };
  /** hold the button, keep the aim on the target, let go */
  private push(w: World, a: Actor, dt: number): void {
    const q = a.press!, p = a.pad, m = a.mood; if (w.owner !== a.id && w.holder !== a.id && w.owner !== null) { a.press = null; Object.assign(p, m); return; } q.t -= dt; if (q.to !== undefined) { const o = w.actors[q.to]!, l = q.lead ?? 0; q.aim = Math.atan2(o.x + o.vx * l - w.ball.x, o.z + o.vz * l - w.ball.z); }
    m.mx = Math.sin(q.aim); m.mz = Math.cos(q.aim); m.sprint = false; m.jockey = false; m.face = null; Object.assign(p, m); p[q.b] = q.t > 0; p.finesse = !!q.finesse; p.mod = !!q.mod; if (q.t < -0.04) { a.press = null; a.think = 0.25; }
  }

  // ---------- the team ----------
  private team(w: World, t: 0 | 1, T: Mind): void {
    const dir = w.attack(t), b = w.ball, S = this.sides[t], F = FORMATIONS[S.formation]!, all = w.actors.filter((a) => a.active && a.team === t && !a.keeper), user = t === 0 && !w.robots, o = w.owner !== null ? w.actors[w.owner]! : null, h = w.holder !== null ? w.actors[w.holder]! : null, rc = w.receiver !== null ? w.actors[w.receiver]! : null, poss = (o ?? h ?? rc)?.team ?? w.lastTeam, bu = b.x * dir, bv = b.z * dir;
    if (T.had !== (poss === t)) { T.had = poss === t; T.runs.clear(); T.runAt = w.time + 0.25; T.trigger = poss === t ? 0 : bu > 5 ? w.time + 2.4 : 0; }
    // who goes for a ball that nobody has
    T.chaser = -1; let best = 9; if (!o && !h) { for (const a of all) { if (w.flagged.has(a.id) || a.down) continue; const i = w.intercept(a), e = i.t - (w.receiver === a.id ? 0.35 : 0) - (T.presser === a.id ? 0.1 : 0) + (user && a.id === w.controlled ? 0.1 : 0); if (e < best) { best = e; T.chaser = a.id; T.chaseX = i.x; T.chaseZ = i.z; } } }
    if (poss === t) this.attack(w, t, T, all, F, S, o ?? h, bu, bv, dir); else this.defend(w, t, T, all, F, S, o, bu, bv, dir, user);
    if (T.chaser >= 0) { const c = w.actors[T.chaser]!; c.duty = { x: T.chaseX, z: T.chaseZ, job: 'chase', urge: 1 }; if (w.receiver === c.id && c.think > 0.12) c.think = 0.12; }
  }
  private attack(w: World, t: 0 | 1, T: Mind, all: Actor[], F: (typeof FORMATIONS)[string], S: Side, on: Actor | null, bu: number, bv: number, dir: number): void {
    const off = (T.off = offsideLine(w, t)), line = clamp(bu - 25 + S.mind * 3, -36, 4), front = Math.max(line + 20, Math.min(off - 0.8, clamp(bu + 19, -8, 44))), cu = on ? on.x * dir : bu, cv = on ? on.z * dir : bv;
    for (const [id, r] of T.runs) if (r.until < w.time) T.runs.delete(id);
    if (on && !on.keeper && w.time > T.runAt) this.newRun(w, T, all, F, S, on, cu, cv, off, dir);
    // someone in front of goal when the ball is wide
    const wide = cu > 26 && Math.abs(cv) > 12, sg = Math.sign(cv) || 1, SP: Array<[number, number]> = wide ? [[46, sg * 2.5], [44.5, -sg * 5.5], [40, -sg * 0.5], [33, sg * 3]] : [], box = new Map<number, [number, number]>(); if (wide) { const L = all.filter((a) => a !== on && F[a.slot]!.depth > 0.4).sort((a, c) => c.x * dir - a.x * dir); for (const s of SP) { let k: Actor | null = null, d = 32; for (const a of L) if (!box.has(a.id)) { const e = Math.hypot(a.x * dir - s[0], a.z * dir - s[1]); if (e < d) { d = e; k = a; } } if (k) box.set(k.id, [Math.min(s[0], Math.max(off - 0.4, cu - 0.6)), s[1]]); } }
    const spots: Array<[number, number]> = []; const helpers = all.filter((a) => a !== on).sort((a, c) => Math.hypot(a.x * dir - cu, a.z * dir - cv) - Math.hypot(c.x * dir - cu, c.z * dir - cv)).slice(0, 3);
    for (const a of all) {
      if (a === on) { spots.push([cu, cv]); continue; } const s = F[a.slot]!; let dep = s.depth, sd = s.side; const back = s.depth < 0.2 && Math.abs(s.side) > 0.6; if (back) { const same = s.side * bv > 0; dep += bu > -8 ? (same ? 0.42 : 0.2) : 0.12; if (!same && bu > 5) sd *= 0.62; }
      let u = lerp(line, front, dep), v = sd * 32 + bv * 0.14 * (1 - Math.abs(sd)), job = 'shape', urge = 0.35; const r = T.runs.get(a.id), bx = box.get(a.id);
      if (r) { u = r.u; v = r.v; job = r.kind; urge = 1; if (r.kind === 'behind' || r.kind === 'third') { const au = a.x * dir; if (!w.flagged.size && au > off + 0.5 && w.owner !== null) { u = off - 1; job = 'shape'; T.runs.delete(a.id); } } }
      else if (bx) { [u, v] = bx; job = 'box'; urge = 0.9; }
      else {
        // close enough to help: offer an angle; then look around for the best patch of grass
        const k = helpers.indexOf(a); if (k >= 0 && on) { const hu = cu + (s.depth > 0.4 ? 7 : -7), hv = cv + (Math.sign(v - cv) || 1) * 11; u = lerp(u, hu, 0.5); v = lerp(v, hv, 0.45); job = 'support'; urge = 0.5; }
        let bs = -9, bu2 = u, bv2 = v; for (const [du, dv] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [4, -4], [-4, 4], [-4, -4]] as const) { const x = Math.min(u + du, off - 0.8), z = clamp(v + dv, -32, 32); let sc = -Math.hypot(du, dv) * 0.05; for (const q of w.actors) if (q.active && q.team !== t && !q.keeper) { const e = Math.hypot(q.x * dir - x, q.z * dir - z); if (e < 7) sc -= (7 - e) * 0.16; if (on) { const lx = x - cu, lz = z - cv, l2 = lx * lx + lz * lz || 1, tt = clamp01(((q.x * dir - cu) * lx + (q.z * dir - cv) * lz) / l2), f = Math.hypot(cu + lx * tt - q.x * dir, cv + lz * tt - q.z * dir); if (f < 2.2) sc -= (2.2 - f) * 0.5; } } for (const [pu, pv] of spots) { const e = Math.hypot(pu - x, pv - z); if (e < 9) sc -= (9 - e) * 0.2; } const cur = Math.hypot(a.x * dir - x, a.z * dir - z); sc -= cur * 0.012; if (sc > bs) { bs = sc; bu2 = x; bv2 = z; } } u = bu2; v = bv2;
      }
      if (job !== 'behind' && job !== 'third') u = Math.min(u, Math.max(off - 0.6, cu - 0.5)); spots.push([u, v]); a.duty = { x: clamp(u, -50, 51) * dir, z: clamp(v, -32.8, 32.8) * dir, job, urge };
    }
  }
  /** picks somebody to make a run */
  private newRun(w: World, T: Mind, all: Actor[], F: (typeof FORMATIONS)[string], S: Side, on: Actor, cu: number, cv: number, off: number, dir: number): void {
    T.runAt = w.time + lerp(1.1, 0.55, S.level.vision) * lerp(0.7, 1.4, w.rand()) - S.mind * 0.15; const c: Array<{ a: Actor; kind: 'behind' | 'overlap' | 'check' | 'third'; s: number; u: number; v: number }> = [], fwd = F[on.slot]?.depth ?? 0;
    for (const a of all) { if (a === on || T.runs.has(a.id) || a.energy < 0.35 || a.down || w.flagged.has(a.id)) continue; const s = F[a.slot]!, u = a.x * dir, v = a.z * dir, d = Math.hypot(u - cu, v - cv);
      if (s.depth > 0.65 && off < 45 && u < off + 0.3 && u > off - 11 && d < 38) c.push({ a, kind: 'behind', s: 1 + w.rand(), u: Math.min(off + 14, 47), v: v * 0.72 + cv * 0.08 }); if (s.depth < 0.6 && Math.abs(s.side) > 0.7 && s.side * cv > 0 && Math.abs(cv) > 14 && cu > -12 && u < cu + 3 && d < 24) c.push({ a, kind: 'overlap', s: 1.1 + w.rand(), u: cu + 12, v: Math.sign(cv) * 31 });
      if (s.depth > 0.65 && d > 14 && d < 34 && u > cu + 8) c.push({ a, kind: 'check', s: 0.6 + w.rand(), u: lerp(u, cu, 0.42), v: lerp(v, cv, 0.35) }); if (fwd > 0.75 && s.depth > 0.4 && s.depth < 0.8 && u < off && off < 45 && d < 24) c.push({ a, kind: 'third', s: 1 + w.rand(), u: Math.min(off + 11, 46), v: v * 0.75 + 3 * Math.sign(v - cv) }); }
    c.sort((p, q) => q.s - p.s); const r = c[0]; if (r) T.runs.set(r.a.id, { kind: r.kind, until: w.time + (r.kind === 'overlap' ? 2.8 : 1.9), u: r.u, v: r.v });
  }
  private defend(w: World, t: 0 | 1, T: Mind, all: Actor[], F: (typeof FORMATIONS)[string], S: Side, o: Actor | null, bu: number, bv: number, dir: number, user: boolean): void {
    const b = w.ball, tx = o ? o.x : b.x + b.vx * 0.5, tz = o ? o.z : b.z + b.vz * 0.5, up = o ? near(w, o, true)[1] : 9;
    // press when it is on: a heavy touch, a man facing his own goal, or one stuck on the touchline
    if (o && ((w.dist(o, b) > 1.7 && up < 7) || (Math.cos(angDiff(o.face, Math.atan2(dir, 0))) > 0.6 && up < 6 && bu < 34) || (Math.abs(b.z) > 28 && up < 7))) T.trigger = Math.max(T.trigger, w.time + 1.3); const hot = w.time < T.trigger, deep = bu < -34;
    const line = deep ? clamp(bu - 2, -47.5, -36) : clamp(bu - 20 + S.mind * 3 - (up > 4.5 && bu < 12 ? 3 : 0) + (hot ? 2 : 0), -40, 0 + S.mind * 3); T.line += (line - T.line) * 0.5; const ln = T.line, front = ln + (deep ? 17 : 27), slot = (a: Actor): [number, number] => { const s = F[a.slot]!; return [lerp(ln, front, s.depth), clamp(s.side * (deep ? 20 : 25) + bv * (deep ? 0.32 : 0.4), -31, 31)]; };
    // nearest free man goes, the next one covers behind
    const free = all.filter((a) => !a.down && a.id !== T.chaser), tt = (a: Actor): number => Math.hypot(a.x + a.vx * 0.3 - tx, a.z + a.vz * 0.3 - tz) + (a.x * dir > bu + 1.5 ? 2.5 : 0) - (a.id === T.presser ? 1.6 : 0), by = free.slice().sort((p, q) => tt(p) - tt(q)); let pr = by[0] ?? null, cov = by[1] ?? null; if (user && pr && pr.id !== w.controlled && by.findIndex((a) => a.id === w.controlled) === 1 && !w.user.finesse && w.dist(w.me, b) < 7) cov = pr; if (user && pr?.id === w.controlled && w.user.finesse && cov) cov.duty.job = 'press2'; T.presser = pr?.id ?? -1;
    const jobs = new Set<number>(), goalX = -GOAL.X; if (pr) { const high = bu > 2 && !hot && S.mind < 1; pr.duty = { x: tx, z: tz, job: high ? 'shadow' : 'press', urge: 1 }; jobs.add(pr.id); }
    if (cov && cov !== pr) { const an = Math.atan2(goalX - bu, -bv * 0.7), g = hot ? 4 : 6; if (!(user && pr?.id === w.controlled && w.user.finesse)) cov.duty = { x: (bu + Math.sin(an) * g) * dir, z: clamp(bv + Math.cos(an) * g + (cov.z * dir > bv ? 1.5 : -1.5), -32, 32) * dir, job: 'cover', urge: 0.7 }; else cov.duty = { x: tx, z: tz, job: 'press', urge: 1 }; if (cov.id !== w.controlled || !user) jobs.add(cov.id); }
    // everybody else keeps the shape and picks up whoever is in their patch, most dangerous first
    const rest = all.filter((a) => !jobs.has(a.id)), taken = new Map<number, Actor>(), men = w.actors.filter((q) => q.active && q.team !== t && !q.keeper && q !== o).sort((p, q) => threat(-q.x * dir, q.z * dir) - threat(-p.x * dir, p.z * dir));
    for (const q of men) { const qu = q.x * dir, qv = q.z * dir; let k: Actor | null = null, d = qu < -30 ? 16 : 11; for (const a of rest) { if (taken.has(a.id) || (user && a.id === w.controlled)) continue; const [u, v] = slot(a), e = Math.hypot(u - qu, v - qv) * 0.6 + Math.hypot(a.x - q.x, a.z - q.z) * 0.5; if (e < d) { d = e; k = a; } } if (k) taken.set(k.id, q); }
    for (const a of rest) { let [u, v] = slot(a), job = 'zone', urge = 0.35; const q = taken.get(a.id), backline = F[a.slot]!.depth < 0.2; if (q) { const qu = q.x * dir + q.vx * dir * 0.35, qv = q.z * dir + q.vz * dir * 0.35, tight = clamp01(smooth(0, -40, qu) + (hot ? 0.2 : 0)), an = Math.atan2(goalX - qu, -qv), g = lerp(4.2, 1.1, tight), k = lerp(0.3, 0.95, tight), mu = qu + Math.sin(an) * g, mv = qv + Math.cos(an) * g; u = lerp(u, mu, k); v = lerp(v, mv, k); job = 'mark'; urge = lerp(0.4, 0.85, tight);
        // hold the line for offside, but go with a runner when the man on the ball has time to find them
        const runs = q.vx * -dir > 3.2; if (backline) { if (runs && qu < ln + 5) { u = Math.min(u, qu - 1.5); job = 'track'; urge = 1; } else u = Math.max(u, ln - 1); } } else if (backline) u = Math.max(u, ln - 0.5); a.duty = { x: clamp(u, -50.5, 50) * dir, z: clamp(v, -32, 32) * dir, job, urge }; }
  }

  // ---------- one player, no ball ----------
  private duty(w: World, a: Actor, L: Level, T: Mind, look: number): void {
    if (a.off > 0.6 && w.owner !== null) { go(a, a.x, a.z, false, look); } const d = a.duty, far = w.dist(a, d); if (w.flagged.has(a.id)) { go(a, a.x - w.attack(a.team) * 3, a.z, false, look); return; }
    if (d.job === 'chase') { const i = w.intercept(a, 1.9); go(a, i.x, i.z, i.t < 3 && w.dist(a, i) > 1.2, look, 0.25); return; }
    if (d.job === 'press' || d.job === 'shadow') { this.press(w, a, L, d.job === 'shadow'); return; }
    const spd = d.urge > 0.95 ? 1.5 : lerp(15, 4.5, d.urge) * lerp(1.7, 1, clamp01((a.energy - 0.2) / 0.5)); go(a, d.x, d.z, far > spd, d.job === 'behind' || d.job === 'third' || d.job === 'overlap' ? null : look, d.job === 'mark' ? 0.4 : 0.9); void T;
  }
  /** close down the man on the ball: goal side, a stride off, then in when the moment is right */
  private press(w: World, a: Actor, L: Level, shadow: boolean): void {
    const o = w.owner !== null ? w.actors[w.owner]! : null, b = w.ball, own = -w.attack(a.team) * GOAL.X, look = Math.atan2(b.x - a.x, b.z - a.z), mate = a.team === 0 && !w.robots; if (!o || o.team === a.team) { const i = w.receiver !== null ? w.intercept(w.actors[w.receiver]!) : w.intercept(a), an = Math.atan2(own - i.x, -i.z); go(a, i.x + Math.sin(an) * 1.6, i.z + Math.cos(an) * 1.6, w.dist(a, i) > 3, look, 0.4); return; }
    if (!shadow && step(w, a, o, { ...L, tackle: L.tackle * (mate ? 0.35 : w.dist(o, b) > 1.05 ? 0.7 : 0.35) })) return;
    // beaten: go to ground, or let them go
    const gd = Math.hypot(own - a.x, a.z) - Math.hypot(own - o.x, o.z), bd = w.dist(a, b); if (!shadow && !mate && gd > 0.3 && bd > 1.2 && bd < 2.8 && !w.inBox(a.team, b.x, b.z) && w.rand() < 0.2) { a.pad.mx = a.pad.mz = 0; startDuel(w, a, 'slide', w.gauss() * 0.5); return; } const an = Math.atan2(own - o.x, -o.z), slow = Math.hypot(o.vx, o.vz) < 1.4, still = patience(w, a, slow), gap = shadow ? 4.5 : w.dist(o, b) > 1.1 ? 0.3 : Math.max(0.75, L.press - 0.8 * still), x = b.x + o.vx * 0.28 + Math.sin(an) * gap, z = b.z + o.vz * 0.28 + Math.cos(an) * gap; go(a, x, z, w.dist(a, { x, z }) > (shadow ? 7 : 2.4), look, 0.2);
  }
  /** a ball in the air: get the head to it if it can be reached */
  private air(w: World, a: Actor, L: Level): boolean {
    const b = w.ball; if (w.lastKick?.shot && w.time - w.lastKick.at < (w.actors[w.lastKick.by]!.team === a.team ? 1.1 : 0.3 + L.react)) return false; if (w.owner !== null || w.holder !== null || (b.y < 0.9 && b.vy < 2) || w.dist(a, b) > 24 || w.flagged.has(a.id) || a.order || a.charge || a.kick) return false; const dir = w.attack(a.team), u = a.x * dir;
    for (let t = 0.28; t < 0.95; t += 0.09) { const [x, y, z] = w.at(t); if (y < 1.35 || y > 2.35) continue; const d = Math.hypot(x - a.x - a.vx * t * 0.7, z - a.z - a.vz * t * 0.7); if (d > 0.5 + 2.6 * t) continue;
      if (u > 39.5 && Math.abs(a.z) < 10) { const g = Math.atan2(dir * GOAL.X - x, -z), s = w.rand() < 0.5 ? 1 : -1; kick(a, 'shoot', 0.25 + 0.3 * w.rand(), g + s * (w.rand() < L.aim ? 0.42 : 0.15)); a.press!.t = 0.05 + 0.1 * w.rand(); return true; }
      if (near(w, a, true)[1] > 2.4 && !(u > 39.5 && Math.abs(a.z) < 10)) return false; if (u < -22) { kick(a, 'lob', 0.08, Math.atan2(dir, (Math.sign(a.z) || 1) * 0.7)); return true; } const f = freeMate(w, a, 16); if (f && f.open > 3.4) { kick(a, 'pass', 0.12, 0, { to: f.m.id, lead: 0.4 }); return true; } }
    return false;
  }

  // ---------- one player, with the ball ----------
  private carry(w: World, a: Actor, L: Level, T: Mind): void {
    const m = a.mood, dir = w.attack(a.team), u = a.x * dir, v = a.z * dir, [foe, fd] = near(w, a, true), g = Math.atan2(dir * GOAL.X - a.x, -a.z), pr = 1 - smooth(1.4, 4.5, fd), held = w.time - this.held, S = this.sides[a.team], off = offsideLine(w, a.team); if (a.trick) { m.mx = Math.sin(g); m.mz = Math.cos(g); return; } if (a.kick || a.order || a.charge) return;
    const loss = (pu: number, pv: number): number => 0.03 + 0.8 * threat(-pu, pv), noise = (): number => (1 - L.calm) * 0.018 * w.gauss(); let best = -9, act: (() => void) | null = null; const offer = (s: number, f: () => void): void => { const q = s + noise(); if (q > best) { best = q; act = f; } };
    // shoot
    const d = Math.hypot(GOAL.X - u, v), q = xg(u, v); if (d < 31 && Math.abs(v) < 24) { let blk = 1; for (const o of w.actors) if (o.active && o.team !== a.team && !o.keeper && !o.down) { const dx = dir * GOAL.X - a.x, dz = -a.z * 0.85, l2 = dx * dx + dz * dz, k = ((o.x - a.x) * dx + (o.z - a.z) * dz) / l2; if (k > 0.02 && k < 0.8) { const e = Math.hypot(a.x + dx * k - o.x, a.z + dz * k - o.z); blk = Math.min(blk, lerp(0.32, 1, smooth(0.35, 1.6, e))); } } const val = (q + 0.075 * smooth(33, 23, d)) * blk * (1 - 0.25 * pr) * SHOOT + 0.004; offer(val, () => { const k = w.actors.find((o) => o.keeper && o.team !== a.team), s = k ? (k.z > a.z * 0.15 ? -1 : 1) : w.rand() < 0.5 ? 1 : -1, aim = g - (w.rand() < L.aim ? 0.44 : 0.18 + 0.12 * w.rand()) * s * dir, fin = d > 14 && d < 25 && w.rand() < 0.45; kick(a, 'shoot', clamp(0.26 + d * 0.016 + 0.17 * w.gauss(), 0.2, 0.85), aim, { finesse: fin }); }); }
    // pass
    for (const o of w.actors) {
      if (!o.active || o.team !== a.team || o === a || o.keeper || o.down || w.rand() > L.vision + 0.1) continue; const ou = o.x * dir, dd = w.dist(a, o); if (dd < 4 || dd > 58 || ou > off + 0.15) continue; const t = 0.5 + dd / 15, x = o.x + o.vx * Math.min(t, 1.3) * 0.85, z = o.z + o.vz * Math.min(t, 1.3) * 0.85, pu = x * dir, pv = z * dir, turn = Math.abs(angDiff(Math.atan2(x - a.x, z - a.z), a.face)), hard = (1 - 0.16 * pr) * (1 - 0.1 * smooth(1.2, 2.8, turn));
      const back = 0.001 * clamp((pu - u) / 10, -2, 2), soft = laneChance(w, a, x, z, pace('ground', dd), o, L.vision), firm = dd > 9 ? laneChance(w, a, x, z, 11.5, o, L.vision) * 0.94 : 0, p = Math.max(soft, firm) * hard; offer(p * (threat(pu, pv) + KEEP) - (1 - p) * loss(pu, pv) + back, () => kick(a, 'pass', powerFor('pass', w.dist(w.ball, { x, z })), 0, { to: o.id, lead: (firm > soft ? 0.35 + dd / 19 : 0.4 + dd / 14) * 0.85, finesse: firm > soft }));
      const run = o.vx * dir; if (run > 2.6 && ou > u - 4 && dd < 36 && pu > -20) { const lead = 0.55 + dd / 14, rx = o.x + o.vx * lead * 1.0 + dir * 3, rz = o.z + o.vz * lead; if (Math.abs(rx) < 48.5 && Math.abs(rz) < 32) { const lob = dd > 22, p2 = (lob ? 0.62 : laneChance(w, a, rx, rz, 4, null, L.vision)) * hard * smooth(-0.9, 0.9, Math.min(...w.actors.filter((e) => e.active && e.team !== a.team).map((e) => Math.hypot(e.x + e.vx * 0.5 - rx, e.z + e.vz * 0.5 - rz) / (e.keeper ? 6.5 : 7.2))) - Math.hypot(o.x - rx, o.z - rz) / 8.2 + 0.25); offer(p2 * (threat(rx * dir, rz * dir) * 1.12 + KEEP) - (1 - p2) * loss(rx * dir, rz * dir) * 0.8, () => { kick(a, 'through', powerFor('pass', w.dist(w.ball, { x: rx, z: rz })), Math.atan2(rx - a.x, rz - a.z), { mod: lob }); a.meant = o.id; }); } }
      if (dd > 24) { const e = Math.min(9, ...w.actors.filter((r) => r.active && r.team !== a.team).map((r) => Math.hypot(r.x - x, r.z - z))), p3 = lerp(0.1, 0.66, smooth(2, 9, e)) * hard * lerp(1, 0.8, smooth(30, 55, dd)); offer(p3 * (threat(pu, pv) + KEEP) - (1 - p3) * loss(pu, pv) - 0.002, () => kick(a, 'lob', powerFor('lob', dd), 0, { to: o.id, lead: 0.9 })); }
    }
    // cross
    if (u > 27 && Math.abs(v) > 13) { let n = 0, to: Actor | null = null, bo = -9; for (const o of w.actors) if (o.active && o.team === a.team && o !== a && o.x * dir > 34 && Math.abs(o.z) < 12) { n++; const e = near(w, o, true)[1] + w.rand() * 2; if (e > bo) { bo = e; to = o; } } if (n) { const t2 = to!, p = clamp01(0.16 + 0.05 * n + 0.04 * bo) * (1 - 0.2 * pr); offer(p * 0.24 + 0.01 - (1 - p) * 0.012, () => kick(a, 'lob', powerFor('lob', w.dist(w.ball, t2)), 0, { to: t2.id, lead: 0.7 })); } }
    // run with it
    let rs = -9, rh = g, room = 0; for (const h0 of [0, 0.45, -0.45, 0.9, -0.9, 1.45, -1.45, 2.4, -2.4]) { const h = g + h0, sx = Math.sin(h), sz = Math.cos(h); let clear = 11; for (const o of w.actors) if (o.active && o.team !== a.team && !o.down) { const dx = o.x + o.vx * 0.4 - a.x, dz = o.z + o.vz * 0.4 - a.z, along = dx * sx + dz * sz, side = Math.abs(dx * sz - dz * sx); if (along > -0.6 && along < 11 && side < 1.6 + along * 0.32) clear = Math.min(clear, Math.max(0, Math.hypot(dx, dz) - 0.8)); } const e = Math.min(6, clear), nx = a.x + sx * e, nz = a.z + sz * e; if (Math.abs(nz) > 32.5 || Math.abs(nx) > 51) continue; const pk = clamp01(0.4 + 0.54 * smooth(0.6, 7, clear)) * (1 - 0.35 * pr), sc = pk * (threat(nx * dir, nz * dir) + KEEP) - (1 - pk) * loss(u, v) - 0.006 * Math.max(0, held - 0.9) - Math.abs(angDiff(h, a.face)) * 0.0012; if (sc > rs) { rs = sc; rh = h; room = clear; } }
    offer(rs, () => {
      if (foe && fd > 1.3 && fd < 3.6 && w.rand() < L.flair * 0.16 && u > 0) { const can = TRICKS.filter((t) => t.stars <= a.stars && Math.abs(t.x[0]!) < 70 && !t.free), t = can[Math.floor(w.rand() * can.length)]!, lat = angDiff(Math.atan2(foe.x - a.x, foe.z - a.z), a.face), s = lat > 0 ? 1 : -1; if (askTrick(w, a, t.id, ((Math.sign(t.x[0]!) || 1) * s) as 1 | -1)) return; }
      m.mx = Math.sin(rh); m.mz = Math.cos(rh); m.sprint = room > 7 && a.energy > 0.3 && fd > 3; m.jockey = fd < 1.3 && room < 2 && w.rand() < 0.4; m.face = null; });
    // get rid of it
    if (u < -30 && pr > 0.5) offer(-0.02 - 0.03 * (1 - pr), () => kick(a, 'lob', 0.75, Math.atan2(dir, (Math.sign(a.z) || 1) * 0.6)));
    (act as (() => void) | null)?.(); void S; void T;
  }

  // ---------- restarts ----------
  private restart(w: World, a: Actor, dt: number, L: Level): void {
    const s = w.set!, p = a.pad, m = a.mood, dir = w.attack(a.team); Object.assign(m, { mx: 0, mz: 0, sprint: false, jockey: false, face: null }); if (a.press) { this.push(w, a, dt); return; } Object.assign(p, m); if (a.toss || a.kick || a.order || s.t < 1.1 + (a.id % 5) * 0.18 || a.think > 0) return; a.think = 0.3;
    if (s.kind === 'throw') { const f = freeMate(w, a, 20); w.throwBy(a, f ? Math.atan2(f.m.x - a.x, f.m.z - a.z) : Math.atan2(dir, -Math.sign(a.z)), f ? clamp01((f.d - 5) / 13) : 0.5); return; }
    const u = s.x * dir, d = Math.hypot(dir * GOAL.X - s.x, s.z), g = Math.atan2(dir * GOAL.X - s.x, -s.z); if (s.kind === 'penalty') { const k = w.rand() < 0.5 ? 1 : -1; kick(a, 'shoot', 0.36 + 0.2 * w.rand(), g + k * lerp(0.44, 0.66, w.rand())); return; }
    if (s.kind === 'free' && d < 28 && Math.abs(s.z) < 17 && w.rand() < 0.75) { const k = w.rand() < 0.5 ? 1 : -1; kick(a, 'shoot', clamp(0.42 + (d - 18) * 0.012 + 0.05 * w.gauss(), 0.3, 0.62), g + k * 0.42, { finesse: true }); return; }
    if ((s.kind === 'corner' && w.rand() < 0.85) || (s.kind === 'free' && u > 12)) { const c = w.actors.filter((o) => o.active && o.team === a.team && o !== a && !o.keeper && o.x * dir > 36 && Math.abs(o.z) < 13), o = c[Math.floor(w.rand() * c.length)]; if (o) { kick(a, 'lob', powerFor('lob', w.dist(s, o)), 0, { to: o.id, lead: 0.2 }); return; } }
    let bs = -9, bo: Actor | null = null; for (const o of w.actors) { if (!o.active || o.team !== a.team || o === a || o.keeper) continue; const dd = w.dist(s, o); if (dd < 5 || dd > 34) continue; const c = laneChance(w, a, o.x, o.z, 5.5, o, L.vision), sc = c + 0.004 * (o.x * dir - u) * (s.kind === 'kickoff' ? -1 : 1); if (c > 0.72 && sc > bs) { bs = sc; bo = o; } }
    if (bo) { kick(a, 'pass', powerFor('pass', w.dist(s, bo)), 0, { to: bo.id, lead: 0.5 }); return; } let far: Actor | null = null, fb = -9; for (const o of w.actors) if (o.active && o.team === a.team && !o.keeper && o !== a) { const dd = w.dist(s, o); if (dd < 24 || dd > 56) continue; const e = near(w, o, true)[1] + w.rand() * 3 + (o.x * dir - u) * 0.03; if (e > fb) { fb = e; far = o; } } if (far) kick(a, 'lob', powerFor('lob', w.dist(s, far)), 0, { to: far.id, lead: 0.4 }); else kick(a, 'pass', 0.2, Math.atan2(dir * 0.2, -Math.sign(s.z) || 1));
  }

  // ---------- goalkeeper ----------
  private keeper(w: World, a: Actor, dt: number, L: Level): void {
    const dir = w.attack(a.team), own = -dir * GOAL.X, b = w.ball, look = Math.atan2(b.x - a.x, b.z - a.z), m = a.mood; if (a.dive || a.stun > 0) { go(a, a.x, a.z, false, look); return; }
    if (w.holder === a.id) { a.grip += dt; go(a, a.x, a.z, false, Math.atan2(dir, 0)); if (a.grip > 1.3 && !a.toss) keeperRelease(w, a); return; } a.grip = 0; if (a.kick || a.order || a.charge) return;
    if (w.lastKick?.shot !== false || b.vx * -dir > 14) { if (readShot(w, a, dt, { ...L, react: L.react * 0.5 })) return; } else a.read = null;
    const o = w.owner !== null ? w.actors[w.owner]! : null, d = Math.hypot(b.x - own, b.z), mine = o ? o.team === a.team : false;
    // sweep up behind the defence, or come for a cross
    if (!o && !(w.receiver !== null && w.actors[w.receiver]!.team === a.team)) { const i = w.intercept(a, 2.25), home = Math.hypot(i.x - own, i.z), box = w.inBox(a.team, i.x, i.z); let riv = 9; for (const q of w.actors) if (q.active && !q.keeper) { const e = w.intercept(q, q.team === a.team ? 0.6 : 1.9).t + (q.team === a.team ? 0.25 : 0); if (e < riv) riv = e; } const high = w.at(Math.min(i.t, 2))[1] > 1.2, lim = high ? 9 : 27; if (home < lim && i.t < riv - (box ? 0.12 : 0.3) && i.t < 2.6) { go(a, i.x, i.z, true, look, 0.15); if (!box && w.dist(a, b) < 2.4 && b.y < 1) kick(a, 'lob', 0.7, Math.atan2(dir, Math.sign(a.z) || 1)); else if (high && i.t < 0.4 && w.dist(a, i) < 1 && box) w.save(a, w.at(i.t)[2], w.at(i.t)[1], Math.max(0.15, i.t)); return; } }
    // one against one: narrow the angle
    const alone = o && !mine && d < 24 && Math.abs(b.z) < 16 && !w.actors.some((q) => q.active && q.team === a.team && q !== a && !q.down && (q.x - b.x) * -dir > 0.5 && Math.abs(q.z - b.z * 0.6) < 5), ang = Math.atan2(b.x - own, b.z), out = alone ? clamp(d * 0.48, 1.2, 9) : mine ? lerp(3, 12, clamp01((d - 25) / 60)) : lerp(1.1, 6.5, clamp01((d - 14) / 55)), tx = own + Math.sin(ang) * out, tz = clamp(Math.cos(ang) * out * 1.05, 0.26 - GOAL.HALF, GOAL.HALF - 0.26);
    go(a, tx, tz, false, look, 0.14); m.jockey = true; m.face = look; if (w.dist(a, { x: tx, z: tz }) > 2.5) m.sprint = true;
  }
}
/** what keeping the ball is worth on its own, and how eager players are to shoot. Tuned on whole matches. */
const KEEP = 0.05, SHOOT = 3.3;
