import { angDiff, clamp, damp, qexp, qimul, qlog, qmul, qnorm, qrot } from '../core/math';
import { FEAT, fk, J, newPose, NJ, TRAJ, type MotionDB, type Pose } from './motion';
import { meet, STEP, STEPS, type Act } from '../sim/world';
import { stepPlayer, type Attributes, type MoveInput, type MoveState } from '../sim/player';

const Y = (o: Float32Array, a: number): void => { o[0] = 0; o[1] = Math.sin(a / 2); o[2] = 0; o[3] = Math.cos(a / 2); };

export interface Body { act: Act | null; tap: Act | null; ready?: boolean; /** stay in the last frame: ball in the hands, or flat on the grass */ hold?: boolean; /** what the player is watching, normally the ball */ eye?: { x: number; y: number; z: number } | null; /** body contact: push on the player, world x and z, 0 to 1 */ push?: [number, number] | null }
const NOBODY: Body = { act: null, tap: null };
const HANDS = new Set(['dive', 'catch', 'scoop']), HEADS = new Set(['header', 'nod']), BOOTS = new Set(['pass', 'shot', 'finesse', 'chip', 'lob', 'volley', 'trap', 'backheel', 'punt', 'tackle', 'slide']);
/** off the feet, or free to wander from the simulated spot */
const FLOOR = new Set(['dive', 'slide', 'fall', 'fallback', 'getup', 'getupf']), LOOSE = new Set(['fall', 'fallback', 'getup', 'getupf', 'stumble', 'cele', 'sad']);
const BALL = 0.11, BOOT = 0.15, DEG = 180 / Math.PI, DROP = 2;

/** how far to turn a swing (boot speed bx, bz past the body) so that, with the body's own speed added, the boot travels along dir */
function turnTo(dir: number, face: number, bx: number, bz: number, vx: number, vz: number): number { const side = vx * Math.cos(dir) - vz * Math.sin(dir), r = Math.max(1, Math.hypot(bx, bz)); return angDiff(dir + Math.asin(clamp(-side / r, -0.8, 0.8)), face + Math.atan2(bx, bz)); }

/** Turns a moving player into a pose: motion matching + inertialised transitions + foot locking. */
export class Animator {
  frame = 0; frac = 0;
  /** final pose: hips in world space, local joint rotations */
  readonly pose: Pose = newPose();
  readonly P = new Float32Array(NJ * 3); readonly G = new Float32Array(NJ * 4);
  x = 0; z = 0; yaw = 0;
  readonly planted = [false, false];
  transitions = 0; cost = 0;
  private src = newPose(); private tmp = newPose();
  private off = new Float32Array(NJ * 3); private vel = new Float32Array(NJ * 3); private hipOff = new Float32Array(3); private hipVel = new Float32Array(3);
  private prevQ = new Float32Array(NJ * 4); private prevHip = new Float32Array(3); private curQ = new Float32Array(NJ * 4); private curHip = new Float32Array(3); private lastDt = 1 / 60; private warm = 0;
  private timer = 0; private lastWant = new Float32Array(3); private rate = 1;
  private lock = [new Float32Array(3), new Float32Array(3)]; private lockOff = [new Float32Array(3), new Float32Array(3)]; private locked = [false, false]; private broken = [false, false];
  /** action being played: contact frame, first frame it may hand back to movement */ private go: { id: number; kind: string; contact: number; exit: number; end: number; foot: 0 | 1; /** a kick that is lined up: boot at contact in the body's frame, how far its swing has to be turned, and what the run-up could not make up */ aim: { x: number; y: number; z: number; bx: number; bz: number; turn: number; ex: number; ey: number; ez: number } | null } | null = null; private slack = 0; private lastAct = 0; private stance = false;
  private reachO = new Float32Array(3); private reachT = 9; private reachFoot = 0; private reachId = 0; private lift = 0;
  /** gap between boot, head or hands and the ball at the last contact (diagnostics) */ gap = 0; hits = 0; /** how far the boot had to be bent off its clip to get there */ bent = 0;
  private rv = new Float32Array(3); private query = new Float32Array(FEAT); private ghost: MoveState = { x: 0, z: 0, vx: 0, vz: 0, face: 0, energy: 1 };
  private qa = new Float32Array(4); private qb = new Float32Array(4); private v3 = new Float32Array(3);

  constructor(readonly db: MotionDB) { const o = db.sk.offsets, l = (j: number): number => Math.hypot(o[j * 3]!, o[j * 3 + 1]!, o[j * 3 + 2]!); this.reach = (l(J.legL) + l(J.footL)) * 0.9985; const c = db.clips.find((k) => k.tag === 'idle') ?? db.clips[0]!; this.frame = c.start + 10; }

  teleport(s: MoveState): void { this.x = s.x; this.z = s.z; this.yaw = s.face; this.warm = 0; this.locked = [false, false]; this.off.fill(0); this.vel.fill(0); this.hipOff.fill(0); this.hipVel.fill(0); this.lockOff.forEach((l) => l.fill(0)); this.timer = 0; this.go = null; this.reachT = 9; this.lift = 0; this.stance = false; }

  private buildQuery(s: MoveState, a: Attributes, i: MoveInput): void {
    const g = this.ghost, q = this.query, db = this.db; Object.assign(g, s);
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); let t = 0;
    for (let f = 1; f <= TRAJ[2]; f++) {
      stepPlayer(g, a, i, 1 / 60);
      if (f === TRAJ[t]) { const dx = g.x - this.x, dz = g.z - this.z, da = g.face - this.yaw; q[t * 4] = dx * cs - dz * sn; q[t * 4 + 1] = dx * sn + dz * cs; q[t * 4 + 2] = Math.sin(da); q[t * 4 + 3] = Math.cos(da); t++; }
    }
    for (let d = 0; d < 12; d++) q[d] = (q[d]! - db.mean[d]!) * db.scale[d]!;
    const o = this.frame * FEAT; for (let d = 12; d < FEAT; d++) q[d] = db.feat[o + d]!;
    // blend the real body velocity in, so the match follows what the player is doing
    const vx = s.vx * cs - s.vz * sn, vz = s.vx * sn + s.vz * cs;
    q[24] = 0.5 * q[24]! + 0.5 * (vx - db.mean[24]!) * db.scale[24]!; q[25] = 0.5 * q[25]! + 0.5 * (vz - db.mean[25]!) * db.scale[25]!;
  }

  /** where both boots are going to be: per STEP seconds, for left then right, sideways and forward of the body and whether it stands on the grass. Touches are planned around this. */
  readonly steps = new Float32Array(STEPS * 6);
  private look(): void { const o = this.steps, r = this.v3, db = this.db; for (let i = 0; i < STEPS; i++) { const f = db.step(this.frame, Math.round(i * STEP * db.fps * this.rate + this.frac)); for (let s = 0; s < 2; s++) { db.boot(f, s, r); const k = i * 6 + s * 3; o[k] = r[0]!; o[k + 1] = r[2]!; o[k + 2] = db.inContact(f, s) ? 1 : 0; } } }

  /** starts, times and ends whole-body actions; returns true while one owns the body */
  private action(s: MoveState, body: Body, i: MoveInput, dt: number): boolean {
    const db = this.db, act = body.act, g = this.go;
    if (act && act.id !== this.lastAct) {
      const kind = act.kind === 'header' && act.y < 1.86 ? 'nod' : act.kind, list = db.acts.get(kind);
      if (!list) this.lastAct = act.id;
      else {
        let best = -1, bc = 1e9, clip = list[0]!; const sk = kind.startsWith('sk:'), rise = kind.startsWith('getup'); const lead = Math.max(0, Math.round(act.t * db.fps)), sp = Math.hypot(s.vx, s.vz), sided = BOOTS.has(kind) || kind === 'dive' || kind === 'thigh' || rise || sk || kind === 'throw' || kind === 'bowl';
        for (const c of act.n !== undefined ? [list[act.n % list.length]!] : list) for (const m of act.n !== undefined ? [0] : sided ? [act.foot ? 0 : db.frames] : [0, db.frames]) {
          const f = c.start + Math.max(0, c.contact! - lead) + m; db.rootVel(c.start + Math.max(0, c.contact! - 8) + m, this.rv); let e = Math.abs(Math.hypot(this.rv[0]!, this.rv[1]!) - sp) * 0.45;
          if (sk) e = Math.abs((c.v ?? 0) - (act.v ?? 0)); else if (c.y !== undefined) e = Math.abs(c.y - act.y) * 2 + (c.r ? Math.abs(c.r - Math.hypot(act.x - s.x, act.z - s.z)) * 0.8 : 0); else { const x = f * FEAT, y = this.frame * FEAT; let d = 0; for (let k = 12; k < 24; k++) d += (db.feat[x + k]! - db.feat[y + k]!) ** 2; e += Math.sqrt(d) * 0.3; }
          // the kick that already goes that way, about that hard; a little chance so the same pass does not always look the same
          if (act.face !== undefined && c.boot) e += (kind === 'trap' ? e * 0.8 + Math.abs(angDiff(act.dir - act.face, (m ? -c.d! : c.d!) / DEG)) * 0.8 : Math.abs(turnTo(act.dir, act.face, m ? -c.boot[0] : c.boot[0], c.boot[1], s.vx, s.vz)) * 2.6) + (c.p !== undefined && act.p !== undefined ? Math.abs(c.p - act.p) * 0.6 : 0) + (((act.id * 7919 + c.start) % 97) / 97) * 0.22;
          if (e < bc) { bc = e; best = f; clip = c; }
        }
        // more warning than the clip has run-up: keep moving until it is time
        if (lead <= clip.contact! + 2 || rise || LOOSE.has(kind)) { this.lastAct = act.id; const m = best >= db.frames ? db.frames : 0; this.transition(best); this.go = { id: act.id, kind, contact: m + clip.start + clip.contact!, exit: m + clip.start + clip.contact! + clip.exit!, end: m + clip.start + clip.n - 2, foot: act.foot, aim: act.face !== undefined && clip.at ? { x: m ? -clip.at[0] : clip.at[0], y: clip.at[1], z: clip.at[2], bx: m ? -clip.boot![0] : clip.boot![0], bz: clip.boot![1], turn: 0, ex: 0, ey: 0, ez: 0 } : null }; this.stance = false; }
      }
    }
    const p = this.go; if (!p) return false; void g;
    const left = p.contact - this.frame - this.frac, t = act && act.id === p.id ? act.t : 0;
    if (left > 0.5 && !(act && act.id === p.id)) { this.go = null; return false; }
    /* after this step exactly as much of the run-up must be left as there is time */ this.rate = act && act.id === p.id && left > -1 && t > -0.03 && !LOOSE.has(p.kind) ? clamp((left - t * db.fps) / (dt * db.fps), 0.3, 2.2) : 1; this.frac += dt * db.fps * this.rate; const adv = Math.floor(this.frac); this.frac -= adv; this.frame = db.step(this.frame, adv);
    const moving = Math.hypot(i.mx, i.mz) > 0.15; if (body.hold && !p.kind.startsWith('getup') && this.frame >= p.end - 1) { this.frame = p.end - 1; this.frac = 0; return true; }
    if (this.frame >= p.end || (this.frame >= p.exit && moving && !body.hold)) { this.go = null; return false; }
    return true;
  }

  update(s: MoveState, a: Attributes, i: MoveInput, dt: number, body: Body = NOBODY): void {
    if (dt <= 0) return; { const u = body.push, e = damp(u ? 0.05 : 0.16, dt); for (let c = 0; c < 2; c++) this.shove[c]! += ((u ? u[c]! * 0.16 : 0) - this.shove[c]!) * e; }
    const db = this.db, was = !!this.go; let busy = this.action(s, body, i, dt);
    if (!busy && body.ready && Math.hypot(s.vx, s.vz) < 0.35 && Math.hypot(i.mx, i.mz) < 0.1) { const c = db.acts.get('ready')?.[0]; if (c) { if (!this.stance) { this.stance = true; this.transition(c.start); } this.frac += dt * db.fps; const n = Math.floor(this.frac); this.frac -= n; this.frame = db.step(this.frame, n); this.rate = 1; busy = true; } } else if (this.stance && !busy) { this.stance = false; this.timer = 0; }
    const leaving = !busy && db.clip(this.frame).tag.startsWith('act:'); if (was && !busy) this.timer = 0;
    if (!busy) {
    // ---- playback, time-warped a little to agree with the simulated speed ----
    db.rootVel(this.frame, this.rv);
    const cv = Math.hypot(this.rv[0]!, this.rv[1]!), sv = Math.hypot(s.vx, s.vz);
    const want = cv > 0.7 && sv > 0.5 ? clamp(sv / cv, 0.72, 1.3) : 1;
    this.rate += (want - this.rate) * damp(0.04, dt);
    this.frac += dt * db.fps * this.rate; const adv = Math.floor(this.frac); this.frac -= adv; this.frame = db.step(this.frame, adv);
    // ---- match ----
    this.timer -= dt;
    const w = this.lastWant, chg = Math.abs(i.mx - w[0]!) + Math.abs(i.mz - w[1]!) + Math.abs((i.sprint ? 1 : 0) + (i.jockey ? 2 : 0) - w[2]!);
    const ending = leaving || db.remaining(this.frame) < 6;
    if (this.timer <= 0 || chg > 0.5 || ending) {
      w[0] = i.mx; w[1] = i.mz; w[2] = (i.sprint ? 1 : 0) + (i.jockey ? 2 : 0); this.timer = 0.3;
      this.buildQuery(s, a, i);
      const cur = ending ? 1e9 : db.cost(this.frame, this.query) * 0.48 - 0.02;
      const [id, c] = db.search(this.query, this.frame, cur); this.cost = c;
      // jumping a couple of frames inside the same clip only adds noise
      const same = db.clipOf[id % db.frames] === db.clipOf[this.frame % db.frames] && (id >= db.frames) === (this.frame >= db.frames);
      if (id !== this.frame && !(same && !ending && Math.abs(id - this.frame) < 10)) { this.transition(id); }
    }
    }
    db.sample(this.frame, this.frac, this.src);
    // ---- root: the clip's own root motion, pulled gently onto the simulation ----
    db.rootVel(this.frame, this.rv);
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), r = this.rate;
    const ax = (this.rv[0]! * cs + this.rv[1]! * sn) * r, az = (this.rv[1]! * cs - this.rv[0]! * sn) * r;
    let dx = this.x + ax * dt - s.x, dz = this.z + az * dt - s.z; const sp = Math.hypot(s.vx, s.vz), still = clamp(1 - sp / 1.2, 0, 1), k = 1 - damp(this.go && LOOSE.has(this.go.kind) ? 1.2 : 0.07 + still * still * 1.5, dt); dx *= k; dz *= k; const aim = this.lineUp(s, body, dt); if (aim) { dx += (aim[0] - dx) * aim[2]; dz += (aim[1] - dz) * aim[2]; }
    const dl = Math.hypot(dx, dz); let lim = this.go && LOOSE.has(this.go.kind) ? 1.2 : this.go?.kind.startsWith('sk:') ? 0.07 : this.go && BOOTS.has(this.go.kind) && this.frame <= this.go.contact ? 0.05 + 0.11 * clamp((this.go.contact - this.frame) / 12, 0, 1) : 0.16 + 0.14 * still; this.slack = Math.max(0, this.slack - dt * 0.7); if (aim) lim = this.slack = 0.34; else lim = Math.max(lim, this.slack); if (dl > lim) { dx *= lim / dl; dz *= lim / dl; }
    this.x = s.x + dx; this.z = s.z + dz;
    let dy = angDiff(this.yaw + this.rv[2]! * r * dt, s.face) * (1 - damp(aim ? 0.04 : 0.08, dt)); dy = clamp(dy, -0.45, 0.45); this.yaw = s.face + dy;
    // ---- inertialisation: decay the offset left by the last transition ----
    const h = this.go?.aim && this.frame < this.go.contact ? 0.05 : 0.085, y = (2 * 0.6931) / h, e = Math.exp(-y * dt), out = this.tmp;
    for (let j = 0; j < NJ; j++) {
      const o = j * 3;
      for (let c = 0; c < 3; c++) { const j1 = this.vel[o + c]! + this.off[o + c]! * y; this.off[o + c] = e * (this.off[o + c]! + j1 * dt); this.vel[o + c] = e * (this.vel[o + c]! - j1 * y * dt); }
      qexp(this.qa, 0, this.off[o]!, this.off[o + 1]!, this.off[o + 2]!); qmul(out.q, j * 4, this.qa, 0, this.src.q, j * 4);
    }
    for (let c = 0; c < 3; c++) { const j1 = this.hipVel[c]! + this.hipOff[c]! * y; this.hipOff[c] = e * (this.hipOff[c]! + j1 * dt); this.hipVel[c] = e * (this.hipVel[c]! - j1 * y * dt); out.hip[c] = this.src.hip[c]! + this.hipOff[c]!; }
    this.prevQ.set(this.curQ); this.prevHip.set(this.curHip); this.curQ.set(out.q); this.curHip.set(out.hip); this.lastDt = dt; this.warm++;
    // ---- to world ----
    const p = this.pose; p.q.set(out.q); Y(this.qa, this.yaw); qmul(p.q, 0, this.qa, 0, out.q, 0);
    const c2 = Math.cos(this.yaw), s2 = Math.sin(this.yaw); p.hip[0] = this.x + out.hip[0]! * c2 + out.hip[2]! * s2; p.hip[1] = out.hip[1]!; p.hip[2] = this.z + out.hip[2]! * c2 - out.hip[0]! * s2;
    this.lean(s, dt); this.rise(body, dt); fk(db.sk, p, this.P, this.G); this.watch(body, dt);
    this.feet(dt, body); this.sank = false; this.reachBall(body, dt); if (!this.sank && this.sunk > 0) this.rest(dt); this.look();
  }

  private wasV = [0, 0]; private wasR = [0, 0]; private tilt = [0, 0]; private look2 = [0, 0]; private shove = [0, 0]; /** how far leaning dipped each toe */ private dip = [0, 0];
  /** the body banks with the turn and rocks back to brake: whatever the clip does not already show of what the player is really doing */
  private lean(s: MoveState, dt: number): void {
    const p = this.pose, cs = Math.cos(this.yaw), sn = Math.sin(this.yaw), ax = clamp((s.vx - this.wasV[0]!) / dt, -14, 14), az = clamp((s.vz - this.wasV[1]!) / dt, -14, 14); this.wasV[0] = s.vx; this.wasV[1] = s.vz;
    const c = this.db.rootAcc(this.frame, this.v3), k = this.go ? 0.35 : 1, sx = (ax * cs - az * sn - c[0]!) * k, sz = (ax * sn + az * cs - c[1]!) * k, T = this.tilt, e = damp(0.1, dt); T[0]! += (clamp(sx * 0.022, -0.17, 0.17) - T[0]!) * e; T[1]! += (clamp(sz * 0.016, -0.12, 0.11) - T[1]!) * e;
    const B = this.shove, wx = T[0]! + B[0]! * cs - B[1]! * sn, wz = T[1]! + B[0]! * sn + B[1]! * cs; this.dip[0] = this.dip[1] = 0; if (this.warm < 3 || (this.go && FLOOR.has(this.go.kind)) || Math.hypot(wx, wz) < 1e-3) return;
    // tip about the feet: right-handed about the axis lying across the lean
    fk(this.db.sk, p, this.P, this.G); const yl = this.P[J.toeL * 3 + 1]!, yr = this.P[J.toeR * 3 + 1]!, lx = wx * cs + wz * sn, lz = wz * cs - wx * sn; qexp(this.qa, 0, lz, 0, -lx); const r = new Float32Array(4); qmul(r, 0, this.qa, 0, p.q, 0); p.q.set(r, 0); const h = p.hip[1]!; p.hip[0]! += Math.sin(lx) * h; p.hip[2]! += Math.sin(lz) * h; p.hip[1]! *= Math.cos(Math.hypot(lx, lz)); fk(this.db.sk, p, this.P, this.G); this.dip[0] = yl - this.P[J.toeL * 3 + 1]!; this.dip[1] = yr - this.P[J.toeR * 3 + 1]!;
  }
  /** eyes on the ball: the head does most of it, the shoulders come round a little, and everything stays within what a neck can do */
  private watch(body: Body, dt: number): void {
    const G = this.G, P = this.P, L = this.look2, f = this.v3; let wy = 0, wp = 0; const busy = this.go && (LOOSE.has(this.go.kind) || FLOOR.has(this.go.kind) || HANDS.has(this.go.kind) || this.go.kind.startsWith('sk:')), e = body.eye;
    qrot(f, 0, G, J.head * 4, 0, 0, 1); const hy = Math.atan2(f[0]!, f[2]!), hp = Math.asin(clamp(f[1]!, -1, 1));
    if (e && !busy) {
      const dx = e.x - P[J.head * 3]!, dz = e.z - P[J.head * 3 + 2]!, d = Math.hypot(dx, dz), rel = angDiff(Math.atan2(dx, dz), this.yaw); if (d > 0.25) { const a = Math.abs(rel), give = a > 2.1 ? clamp((Math.PI - a) / 1.04, 0, 1) : 1, near = 0.55 + 0.45 * clamp((45 - d) / 30, 0, 1); wy = clamp(angDiff(this.yaw + clamp(rel, -1.25, 1.25), hy) * give * near, -1.1, 1.1); }
      wp = clamp(Math.atan2(e.y - P[J.head * 3 + 1]! - 0.1, Math.max(d, 0.7)) * 0.8 - hp, -0.45, 0.5);
    }
    const k = damp(0.11, dt); L[0]! += (wy - L[0]!) * k; L[1]! += (wp - L[1]!) * k; if (Math.abs(L[0]!) + Math.abs(L[1]!) < 4e-3) return;
    for (const [j, y, q] of [[J.chest, 0.22, 0], [J.neck, 0.33, 0.4], [J.head, 0.45, 0.6]] as const) { this.twist(j, L[0]! * y, L[1]! * q); fk(this.db.sk, this.pose, P, G); }
  }
  /** turn a joint about the upright axis, then nod it about its own sideways axis */
  private twist(j: number, yaw: number, nod: number): void {
    const G = this.G, pr = this.db.sk.parents[j]!, a = this.yaw + this.look2[0]!, t = new Float32Array(4), u = new Float32Array(4); Y(this.qa, yaw); qmul(t, 0, this.qa, 0, G, j * 4); if (nod) { qexp(this.qa, 0, -nod * Math.cos(a), 0, nod * Math.sin(a)); qmul(u, 0, this.qa, 0, t, 0); t.set(u); } qimul(this.pose.q, j * 4, G, pr * 4, t, 0); qnorm(this.pose.q, j * 4);
  }

  /** plans the last steps of a kick so the standing foot lands beside the ball: where the body should be against the simulated spot, and how much of the way to go now */
  private lineUp(s: MoveState, body: Body, dt: number): [number, number, number] | null {
    const g = this.go, a = body.act; if (!g && body.tap && body.tap.t > 0) return this.lineTap(s, body.tap, dt); if (!g?.aim || !a || a.id !== g.id || a.t <= 0) return null; const m = g.aim, f = a.face!, sn = Math.sin(f), cs = Math.cos(f), t = a.t, tx = a.x - Math.sin(a.dir) * BOOT - (m.x * cs + m.z * sn), tz = a.z - Math.cos(a.dir) * BOOT - (m.z * cs - m.x * sn); let ex = tx - (a.rx ?? s.x + s.vx * t), ez = tz - (a.rz ?? s.z + s.vz * t); const l = Math.hypot(ex, ez), c = l > 0.3 ? 0.3 / l : 1;
    m.ex = ex * (1 - c); m.ez = ez * (1 - c); m.ey = Math.max(0.055, a.y - 0.02) - m.y; m.turn = g.kind === 'trap' ? 0 : clamp(turnTo(a.dir, f, m.bx * this.rate, m.bz * this.rate, s.vx, s.vz), -0.8, 0.8); ex *= c; ez *= c; return [ex, ez, clamp((dt * 4) / Math.max(t, dt), 0, 1)];
  }
  /** the same for a touch, but only a little: the stride is shifted so the boot comes to the ball */
  private lineTap(s: MoveState, a: Act, dt: number): [number, number, number] | null {
    const db = this.db, r = this.v3, t = a.t; db.boot(db.step(this.frame, Math.round(t * db.fps * this.rate + this.frac)), a.foot, r); const sn = Math.sin(s.face), cs = Math.cos(s.face), px = s.x + s.vx * t + r[0]! * cs + r[2]! * sn, pz = s.z + s.vz * t + r[2]! * cs - r[0]! * sn, q = meet(a.x, a.z, a.dir, px, pz); let ex = q[0] - px, ez = q[1] - pz; const l = Math.hypot(ex, ez), c = l > 0.2 ? 0.2 / l : 1; ex *= c; ez *= c; return [ex, ez, clamp((dt * 2) / Math.max(t, dt), 0, 1)];
  }
  /** the swing of a lined-up kick, turned about the ball so the boot travels the way the ball will go */
  private swingThrough(a: Act, g: NonNullable<typeof this.go>): void {
    const m = g.aim!, P = this.P, G = this.G, s = g.foot, an = s ? J.footR : J.footL, toe = an + 1, t = a.t, u = clamp(Math.abs(t) / (t > 0 ? 0.24 : 0.3), 0, 1), w = (1 - u) * (1 - u) * (1 + 2 * u), v = clamp(Math.abs(t) / (t > 0 ? 0.2 : 0.16), 0, 1), k = 1 - v * v * (3 - 2 * v);
    const cs = Math.cos(this.yaw), sn = Math.sin(this.yaw), px = this.x + m.x * cs + m.z * sn, pz = this.z + m.z * cs - m.x * sn, q = m.turn * w, cq = Math.cos(q), sq = Math.sin(q), dx = (P[an * 3]! + P[toe * 3]!) / 2 - px, dz = (P[an * 3 + 2]! + P[toe * 3 + 2]!) / 2 - pz, oy = m.ey * k; let ox = dx * cq + dz * sq - dx + m.ex * k, oz = dz * cq - dx * sq - dz + m.ez * k;
    // through the ball itself the boot runs dead along the line the ball will take
    const da = Math.sin(a.dir), db = Math.cos(a.dir), h = clamp((Math.abs(t) - 0.02) / (t > 0 ? 0.1 : 0.06), 0, 1); let side = ((px + dx + ox - a.x) * db - (pz + dz + oz - a.z) * da) * (1 - h * h * (3 - 2 * h)); /* the ball has been nicked away: swing at nothing rather than chase it */ side *= clamp((0.85 - Math.abs(side)) / 0.3, 0, 1); ox -= side * db; oz += side * da;
    Y(this.qa, q); const r = new Float32Array(4); for (const j of [an, toe]) { qmul(r, 0, this.qa, 0, G, j * 4); G.set(r, j * 4); }
    this.stretch(s, P[an * 3]! + ox, Math.max(P[an * 3 + 1]! + oy, 0.06), P[an * 3 + 2]! + oz);
    if (t <= 0.004 && this.hitId !== a.id) { this.bent = Math.hypot(m.ex, m.ey, m.ez, side); this.touchGap(a, an, toe); }
    for (let c = 0; c < 3; c++) { this.boot[c] = P[an * 3 + c]!; this.boot[3 + c] = P[toe * 3 + c]!; }
  }
  /** how far the hips have gone down for a stretch: they go down and come up like a body, not in one frame */ private sunk = 0; private sank = false;
  private stretch(s: number, gx: number, gy: number, gz: number): void {
    // sink into the stretch when the ball is at the edge of reach
    const P = this.P, u = s ? J.upR : J.upL, h2 = (gx - P[u * 3]!) ** 2 + (gz - P[u * 3 + 2]!) ** 2, R2 = this.reach * this.reach * 0.995, sink = (this.sunk = Math.min(clamp(P[u * 3 + 1]! - gy - Math.sqrt(Math.max(0.04, R2 - h2)), 0, this.go?.aim ? 0.12 : 0.07), this.sunk + 1.3 * this.lastDt)); this.sank = true;
    if (sink > 1e-3) { const other = s ? J.footL : J.footR, ou = s ? J.upL : J.upR, ox = P[other * 3]!, oy = P[other * 3 + 1]!, oz = P[other * 3 + 2]!; this.pose.hip[1]! -= sink; for (let j = 0; j < NJ; j++) P[j * 3 + 1]! -= sink; this.limb(ou, ox, oy, oz, true); }
    this.limb(u, gx, gy, gz, true);
  }
  /** the way back up */
  private rest(dt: number): void { const P = this.P, k = (this.sunk = Math.max(0, this.sunk - 1.1 * dt)); if (!k) return; const L = [J.footL, J.footR].map((f) => [P[f * 3]!, P[f * 3 + 1]!, P[f * 3 + 2]!]); this.pose.hip[1]! -= k; for (let j = 0; j < NJ; j++) P[j * 3 + 1]! -= k; [J.upL, J.upR].forEach((u, i) => this.limb(u, L[i]![0]!, L[i]![1]!, L[i]![2]!, true)); }
  /** at 20 m/s a boot crosses the ball between two frames, so check everything it swept */
  private touchGap(a: Act, an: number, toe: number): void { const P = this.P; this.hitId = a.id; this.hits++; let q = 9; const B = this.boot, S = B.slice(); for (let u = 0; u <= 8; u++) { for (let c = 0; c < 3; c++) { S[c] = B[c]! + (P[an * 3 + c]! - B[c]!) * (u / 8); S[3 + c] = B[3 + c]! + (P[toe * 3 + c]! - B[3 + c]!) * (u / 8); } q = Math.min(q, segment(S, 0, 1, a.x, a.y, a.z)); } this.gap = Math.max(0, q - BALL - 0.045); }

  /** lift or sink the whole body so a header meets the ball */
  private rise(body: Body, dt: number): void {
    const g = this.go, a = body.act; if (g && a && a.id === g.id && HEADS.has(g.kind) && a.t > 0 && a.t < 0.3) { fk(this.db.sk, this.pose, this.P, this.G); const ahead = this.db.step(g.contact, 0), hip = this.db.hip[(ahead % this.db.frames) * 3 + 1]!, brow = hip + (g.kind === 'nod' ? 0.74 : 0.7), want = clamp(a.y - brow, g.kind === 'nod' ? -0.2 : -0.4, g.kind === 'nod' ? 0.03 : 0.25); this.lift += (want - this.lift) * damp(0.05, dt); } else if (this.lift) { this.lift *= 1 - damp(0.09, dt); if (Math.abs(this.lift) < 1e-3) this.lift = 0; }
    if (this.lift) this.pose.hip[1]! += this.lift;
  }
  /** bends the striking leg (or the arms) so it truly meets the ball, then lets go smoothly */
  private reachBall(body: Body, dt: number): void {
    const g = this.go, act = body.act; if (g?.aim && act && act.id === g.id && !HEADS.has(g.kind)) { this.reachT = 9; if (act.t > -0.3) this.swingThrough(act, g); return; }
    const P = this.P, O = this.reachO, a = act && g && act.id === g.id && (BOOTS.has(g.kind) || HANDS.has(g.kind)) ? act : body.tap; if (a && a.id !== this.reachId && a.t < (a === body.tap ? 0.16 : 0.12)) { this.reachId = a.id; this.reachT = 0; this.reachFoot = a.foot;
    }
    if (this.reachT > 1) return; const hands = !!g && HANDS.has(g.kind) && act?.id === this.reachId;
    if (hands) {
      const w = act!.t > 0 ? 1 - clamp(act!.t / 0.16, 0, 1) : 1 - clamp((-act!.t - 0.05) / 0.2, 0, 1); if (w <= 0) { this.reachT = 9; return; } const k = w * w * (3 - 2 * w), sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
      for (let s = 0; s < 2; s++) { const h = s ? 12 : 8, side = s ? -0.1 : 0.1, dive = g!.kind === 'dive', tx = act!.x + (dive ? 0 : cs * side) - sn * 0.06, ty = act!.y + (dive ? (s === g!.foot ? -0.09 : 0.09) : 0), tz = act!.z + (dive ? 0 : -sn * side) - cs * 0.06; if (Math.hypot(tx - P[h * 3]!, ty - P[h * 3 + 1]!, tz - P[h * 3 + 2]!) < 0.75) this.limb(s ? 10 : 6, P[h * 3]! + (tx - P[h * 3]!) * k, P[h * 3 + 1]! + (ty - P[h * 3 + 1]!) * k, P[h * 3 + 2]! + (tz - P[h * 3 + 2]!) * k, false); }
      if (act!.t <= 0 && this.hitId !== act!.id) { this.hitId = act!.id; this.hits++; this.gap = Math.max(0, Math.min(...[8, 12].map((h) => Math.hypot(P[h * 3]! - act!.x, P[h * 3 + 1]! - act!.y, P[h * 3 + 2]! - act!.z))) - BALL - 0.1); }
      return;
    }
    const s = this.reachFoot, an = s ? J.footR : J.footL, toe = an + 1, mx = (P[an * 3]! + P[toe * 3]!) / 2, my = (P[an * 3 + 1]! + P[toe * 3 + 1]!) / 2, mz = (P[an * 3 + 2]! + P[toe * 3 + 2]!) / 2, live = a && a.id === this.reachId; let k = 1;
    if (live && a!.t > -0.004) {
      const tap = a === body.tap, span = tap ? 0.16 : 0.1, d = BALL + 0.04, sole = a!.su === 's', at = tap && !a!.fix && !a!.su ? meet(a!.x, a!.z, a!.dir, mx, mz) : [a!.x - Math.sin(a!.dir) * d, a!.z - Math.cos(a!.dir) * d], tx = sole ? a!.x : at[0]!, ty = sole ? a!.y + d : Math.max(0.055, a!.y - 0.02), tz = sole ? a!.z : at[1]!; k = 1 - clamp(a!.t / span, 0, 1); k = tap ? k * k * (3 - 2 * k) : k * k; let ox = (tx - mx) * k, oy = (ty - my) * k, oz = (tz - mz) * k; const l = Math.hypot(ox, oy, oz), lim = tap ? 0.8 : 0.62; if (l > lim) { ox *= lim / l; oy *= lim / l; oz *= lim / l; } O[0] = ox; O[1] = oy; O[2] = oz; this.reachT = 0; this.bent = l;
    } else if (this.reachT === 0 && !live) { this.reachT = 9; return; } else { this.reachT += dt; const e = 1 - damp(0.045, dt); O[0]! *= e; O[1]! *= e; O[2]! *= e; if (Math.hypot(O[0]!, O[1]!, O[2]!) < 0.004) { this.reachT = 9; return; } }
    this.stretch(s, P[an * 3]! + O[0]!, Math.max(P[an * 3 + 1]! + O[1]!, 0.06), P[an * 3 + 2]! + O[2]!);
    if (live && a!.t <= 0.004 && this.hitId !== a!.id) this.touchGap(a!, an, toe);
    for (let c = 0; c < 3; c++) { this.boot[c] = P[an * 3 + c]!; this.boot[3 + c] = P[toe * 3 + c]!; }
  }
  private hitId = 0; /** last frame's ankle and toe of the striking boot: at 20 m/s it crosses the ball between two frames */ private boot = new Float32Array(6);

  private transition(id: number): void {
    const db = this.db, dst = this.tmp, dst2 = newPose(); this.transitions++;
    db.sample(id, 0, dst); db.sample(db.step(id, 1), 0, dst2);
    if (this.warm > 1) {
      for (let j = 0; j < NJ; j++) {
        // offset = displayed * inverse(new)
        for (let c = 0; c < 3; c++) this.qb[c] = -dst.q[j * 4 + c]!; this.qb[3] = dst.q[j * 4 + 3]!;
        qmul(this.qa, 0, this.curQ, j * 4, this.qb, 0); qlog(this.off, j * 3, this.qa, 0);
        // velocity difference
        for (let c = 0; c < 3; c++) this.qb[c] = -this.prevQ[j * 4 + c]!; this.qb[3] = this.prevQ[j * 4 + 3]!;
        qmul(this.qa, 0, this.curQ, j * 4, this.qb, 0); qlog(this.v3, 0, this.qa, 0);
        const v0 = this.v3[0]! / this.lastDt, v1 = this.v3[1]! / this.lastDt, v2 = this.v3[2]! / this.lastDt;
        for (let c = 0; c < 3; c++) this.qb[c] = -dst.q[j * 4 + c]!; this.qb[3] = dst.q[j * 4 + 3]!;
        qmul(this.qa, 0, dst2.q, j * 4, this.qb, 0); qlog(this.v3, 0, this.qa, 0);
        this.vel[j * 3] = clamp(v0 - this.v3[0]! * db.fps, -12, 12); this.vel[j * 3 + 1] = clamp(v1 - this.v3[1]! * db.fps, -12, 12); this.vel[j * 3 + 2] = clamp(v2 - this.v3[2]! * db.fps, -12, 12);
      }
      for (let c = 0; c < 3; c++) { this.hipOff[c] = this.curHip[c]! - dst.hip[c]!; this.hipVel[c] = clamp((this.curHip[c]! - this.prevHip[c]!) / this.lastDt - (dst2.hip[c]! - dst.hip[c]!) * db.fps, -2, 2); }
    }
    this.frame = id; this.frac = 0;
  }

  /** corrective step in progress: seconds left per foot */ private stepT = [0, 0];
  private hipDrop = 0; private reach: number;
  /** contact frames where the lock had to give up (diagnostics) */ slips = 0; contacts = 0;
  private feet(dt: number, body: Body = NOBODY): void {
    const P = this.P, rest = this.db.sk.rest, toeY = rest[J.toeL]![1]!, ankY = rest[J.footL]![1]!;
    let drop = 0;
    for (let s = 0; s < 2; s++) {
      const toe = s ? J.toeR : J.toeL, ank = s ? J.footR : J.footL, up = s ? J.upR : J.upL, L = this.lock[s]!, O = this.lockOff[s]!, use = (body.tap && body.tap.id === this.reachId && this.reachFoot === s && body.tap.t > -0.06) || (this.go && BOOTS.has(this.go.kind) && this.go.foot === s && this.frame < this.go.contact + 12) || (!!this.go && FLOOR.has(this.go.kind) && (!this.go.kind.startsWith('getup') || this.frame < this.go.contact - 25)), c = !use && this.db.inContact(this.frame, s);
      const tx = P[toe * 3]!, ty = P[toe * 3 + 1]!, tz = P[toe * 3 + 2]!;
      if (this.stepT[s]! > 0) this.stepT[s]! -= dt; if (!c || this.stepT[s]! <= 0) this.broken[s] = false; if (c) this.contacts++;
      if (c && !this.locked[s] && !this.broken[s]) { L[0] = tx + O[0]!; L[2] = tz + O[2]!; this.locked[s] = true; }
      if (this.locked[s]) {
        const ox = L[0]! - tx, oz = L[2]! - tz;
        // how far must the pelvis sink for this leg to reach its plant?
        const hx = P[ank * 3]! + ox - P[up * 3]!, hz = P[ank * 3 + 2]! + oz - P[up * 3 + 2]!, flat = hx * hx + hz * hz, R = this.reach, ay = Math.max(P[ank * 3 + 1]! + toeY - ty, ankY - 0.012);
        const need = flat < R * R ? P[up * 3 + 1]! - ay - Math.sqrt(R * R - flat) : 1;
        if (!c || Math.hypot(ox, oz) > 0.34 || need > 0.1) { this.locked[s] = false; this.broken[s] = c; if (c) this.stepT[s] = 0.17; } else drop = Math.max(drop, need);
        O[0] = ox; O[2] = oz;
      }
      if (!this.locked[s]) { const k = 1 - damp(this.stepT[s]! > 0 ? 0.032 : 0.045, dt); O[0]! *= k; O[2]! *= k; if (c) this.slips++; }
      this.planted[s] = this.locked[s]!;
    }
    // sink quickly to hold the plant, but never in one jerk; rise slowly
    this.hipDrop = drop > this.hipDrop ? Math.min(drop, this.hipDrop + DROP * dt) : this.hipDrop + (drop - this.hipDrop) * damp(0.06, dt);
    if (this.hipDrop > 1e-4) { this.pose.hip[1]! -= this.hipDrop; for (let j = 0; j < NJ; j++) P[j * 3 + 1]! -= this.hipDrop; }
    for (let s = 0; s < 2; s++) {
      const toe = s ? J.toeR : J.toeL, ank = s ? J.footR : J.footL, O = this.lockOff[s]!, ty = P[toe * 3 + 1]! + this.hipDrop;
      // settle onto the turf when planted, never sink through it
      // a swinging foot clears the grass by an amount that grows with speed
      const s0x = this.rv[0]!, s0z = this.rv[1]! * (this.db.inContact(this.frame, s) ? 0 : 1);
      const lift = this.stepT[s]! > 0 ? Math.sin(Math.PI * clamp(this.stepT[s]! / 0.17, 0, 1)) * 0.06 : 0;
      const gy = this.locked[s] ? toeY - ty : Math.max(lift, this.dip[s]!, toeY - ty + Math.max(lift, clamp(Math.hypot(s0x, s0z) * 0.004, 0, 0.016))); O[1]! += (gy - O[1]!) * damp(0.012, dt); if (ty + O[1]! < toeY - 0.006) O[1] = toeY - 0.006 - ty;
      const ny = Math.max(P[ank * 3 + 1]! + this.hipDrop + O[1]!, ankY - 0.012);
      if (this.hipDrop > 1e-4 || Math.abs(O[0]!) + Math.abs(O[2]!) + Math.abs(ny - P[ank * 3 + 1]!) > 1e-4) this.legIK(s, P[ank * 3]! + O[0]!, ny, P[ank * 3 + 2]! + O[2]!);
    }
  }

  private legIK(s: number, tx: number, ty: number, tz: number): void { this.limb(s ? J.upR : J.upL, tx, ty, tz, true); }
  /** two-bone IK keeping the current knee or elbow plane and foot or hand orientation */
  private limb(u: number, tx: number, ty: number, tz: number, leg: boolean): void {
    const P = this.P, G = this.G, q = this.pose.q, off = this.db.sk.offsets, len = (j: number): number => Math.hypot(off[j * 3]!, off[j * 3 + 1]!, off[j * 3 + 2]!);
    const L1 = len(u + 1), L2 = len(u + 2), hx = P[u * 3]!, hy = P[u * 3 + 1]!, hz = P[u * 3 + 2]!;
    let dx = tx - hx, dy = ty - hy, dz = tz - hz; const D = Math.hypot(dx, dy, dz), d = clamp(D, 0.2, (L1 + L2) * 0.9995); dx /= D; dy /= D; dz /= D;
    let kx = P[(u + 1) * 3]! - hx, ky = P[(u + 1) * 3 + 1]! - hy, kz = P[(u + 1) * 3 + 2]! - hz; let m = kx * dx + ky * dy + kz * dz; kx -= dx * m; ky -= dy * m; kz -= dz * m; let l = 1;
    // hinge axis keeps the knee pointing the right way when the leg is nearly straight
    qrot(this.v3, 0, G, u * 4, 1, 0, 0); const ax = this.v3[0]!, ay = this.v3[1]!, az = this.v3[2]!;
    const hg = leg ? 0.07 : 0; kx += (dy * az - dz * ay) * hg; ky += (dz * ax - dx * az) * hg - (leg ? 0 : 0.03); kz += (dx * ay - dy * ax) * hg; m = kx * dx + ky * dy + kz * dz; kx -= dx * m; ky -= dy * m; kz -= dz * m; l = Math.hypot(kx, ky, kz);
    kx /= l; ky /= l; kz /= l;
    const ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
    const nx = hx + (dx * ca + kx * sa) * L1, ny = hy + (dy * ca + ky * sa) * L1, nz = hz + (dz * ca + kz * sa) * L1, ex = hx + dx * d, ey = hy + dy * d, ez = hz + dz * d;
    const footG = G.slice((u + 2) * 4, (u + 2) * 4 + 4);
    this.aim(u, P[(u + 1) * 3]! - hx, P[(u + 1) * 3 + 1]! - hy, P[(u + 1) * 3 + 2]! - hz, nx - hx, ny - hy, nz - hz);
    qmul(G, (u + 1) * 4, G, u * 4, q, (u + 1) * 4);
    qrot(this.v3, 0, G, (u + 1) * 4, off[(u + 2) * 3]!, off[(u + 2) * 3 + 1]!, off[(u + 2) * 3 + 2]!);
    this.aim(u + 1, this.v3[0]!, this.v3[1]!, this.v3[2]!, ex - nx, ey - ny, ez - nz);
    // foot keeps its global orientation
    G.set(footG, (u + 2) * 4); qimul(q, (u + 2) * 4, G, (u + 1) * 4, G, (u + 2) * 4); qnorm(q, (u + 2) * 4);
    P[(u + 1) * 3] = nx; P[(u + 1) * 3 + 1] = ny; P[(u + 1) * 3 + 2] = nz; P[(u + 2) * 3] = ex; P[(u + 2) * 3 + 1] = ey; P[(u + 2) * 3 + 2] = ez;
    if (leg) qrot(this.v3, 0, G, (u + 2) * 4, off[(u + 3) * 3]!, off[(u + 3) * 3 + 1]!, off[(u + 3) * 3 + 2]!); if (leg) { P[(u + 3) * 3] = ex + this.v3[0]!; P[(u + 3) * 3 + 1] = ey + this.v3[1]!; P[(u + 3) * 3 + 2] = ez + this.v3[2]!; }
  }
  /** rotate joint j so its global direction a becomes b */
  private aim(j: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, s = Math.hypot(cx, cy, cz), c = ax * bx + ay * by + az * bz, an = Math.atan2(s, c), G = this.G, pr = this.db.sk.parents[j]!;
    if (s > 1e-9) { qexp(this.qa, 0, (cx / s) * an, (cy / s) * an, (cz / s) * an); const t = new Float32Array(4); qmul(t, 0, this.qa, 0, G, j * 4); G.set(t, j * 4); }
    qimul(this.pose.q, j * 4, G, pr * 4, G, j * 4); qnorm(this.pose.q, j * 4);
  }
}

/** distance from a point to the boot, taken as the line from ankle to toes */
function segment(P: Float32Array, a: number, b: number, x: number, y: number, z: number): number { const ax = P[a * 3]!, ay = P[a * 3 + 1]!, az = P[a * 3 + 2]!, dx = P[b * 3]! - ax, dy = P[b * 3 + 1]! - ay, dz = P[b * 3 + 2]! - az, t = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1); return Math.hypot(ax + dx * t - x, ay + dy * t - y, az + dz * t - z); }
