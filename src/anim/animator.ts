import { angDiff, clamp, damp, qexp, qimul, qlog, qmul, qnorm, qrot } from '../core/math';
import { FEAT, fk, J, newPose, NJ, TRAJ, type MotionDB, type Pose } from './motion';
import { stepPlayer, type Attributes, type MoveInput, type MoveState } from '../sim/player';

const Y = (o: Float32Array, a: number): void => { o[0] = 0; o[1] = Math.sin(a / 2); o[2] = 0; o[3] = Math.cos(a / 2); };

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
  private rv = new Float32Array(3); private query = new Float32Array(FEAT); private ghost: MoveState = { x: 0, z: 0, vx: 0, vz: 0, face: 0, energy: 1 };
  private qa = new Float32Array(4); private qb = new Float32Array(4); private v3 = new Float32Array(3);

  constructor(readonly db: MotionDB) { const o = db.sk.offsets, l = (j: number): number => Math.hypot(o[j * 3]!, o[j * 3 + 1]!, o[j * 3 + 2]!); this.reach = (l(J.legL) + l(J.footL)) * 0.9985; const c = db.clips.find((k) => k.tag === 'idle') ?? db.clips[0]!; this.frame = c.start + 10; }

  teleport(s: MoveState): void { this.x = s.x; this.z = s.z; this.yaw = s.face; this.warm = 0; this.locked = [false, false]; this.off.fill(0); this.vel.fill(0); this.hipOff.fill(0); this.hipVel.fill(0); this.lockOff.forEach((l) => l.fill(0)); this.timer = 0; }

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

  update(s: MoveState, a: Attributes, i: MoveInput, dt: number): void {
    if (dt <= 0) return;
    const db = this.db;
    // ---- playback, time-warped a little to agree with the simulated speed ----
    db.rootVel(this.frame, this.rv);
    const cv = Math.hypot(this.rv[0]!, this.rv[1]!), sv = Math.hypot(s.vx, s.vz);
    const want = cv > 0.7 && sv > 0.5 ? clamp(sv / cv, 0.72, 1.3) : 1;
    this.rate += (want - this.rate) * damp(0.04, dt);
    this.frac += dt * db.fps * this.rate; const adv = Math.floor(this.frac); this.frac -= adv; this.frame = db.step(this.frame, adv);
    // ---- match ----
    this.timer -= dt;
    const w = this.lastWant, chg = Math.abs(i.mx - w[0]!) + Math.abs(i.mz - w[1]!) + Math.abs((i.sprint ? 1 : 0) + (i.jockey ? 2 : 0) - w[2]!);
    const ending = db.remaining(this.frame) < 6;
    if (this.timer <= 0 || chg > 0.5 || ending) {
      w[0] = i.mx; w[1] = i.mz; w[2] = (i.sprint ? 1 : 0) + (i.jockey ? 2 : 0); this.timer = 0.1;
      this.buildQuery(s, a, i);
      const cur = ending ? 1e9 : db.cost(this.frame, this.query) * 0.88 - 0.01;
      const [id, c] = db.search(this.query, this.frame, cur); this.cost = c;
      // jumping a couple of frames inside the same clip only adds noise
      const same = db.clipOf[id % db.frames] === db.clipOf[this.frame % db.frames] && (id >= db.frames) === (this.frame >= db.frames);
      if (id !== this.frame && !(same && !ending && Math.abs(id - this.frame) < 10)) { this.transition(id); }
    }
    db.sample(this.frame, this.frac, this.src);
    // ---- root: the clip's own root motion, pulled gently onto the simulation ----
    db.rootVel(this.frame, this.rv);
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), r = this.rate;
    const ax = (this.rv[0]! * cs + this.rv[1]! * sn) * r, az = (this.rv[1]! * cs - this.rv[0]! * sn) * r;
    let dx = this.x + ax * dt - s.x, dz = this.z + az * dt - s.z; const sp = Math.hypot(s.vx, s.vz), still = clamp(1 - sp / 1.2, 0, 1), k = 1 - damp(0.07 + still * still * 1.5, dt); dx *= k; dz *= k;
    const dl = Math.hypot(dx, dz), lim = 0.16 + 0.14 * still; if (dl > lim) { dx *= lim / dl; dz *= lim / dl; }
    this.x = s.x + dx; this.z = s.z + dz;
    let dy = angDiff(this.yaw + this.rv[2]! * r * dt, s.face) * (1 - damp(0.08, dt)); dy = clamp(dy, -0.45, 0.45); this.yaw = s.face + dy;
    // ---- inertialisation: decay the offset left by the last transition ----
    const h = 0.085, y = (2 * 0.6931) / h, e = Math.exp(-y * dt), out = this.tmp;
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
    fk(db.sk, p, this.P, this.G);
    this.feet(dt);
  }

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
  private feet(dt: number): void {
    const P = this.P, rest = this.db.sk.rest, toeY = rest[J.toeL]![1]!, ankY = rest[J.footL]![1]!;
    let drop = 0;
    for (let s = 0; s < 2; s++) {
      const toe = s ? J.toeR : J.toeL, ank = s ? J.footR : J.footL, up = s ? J.upR : J.upL, L = this.lock[s]!, O = this.lockOff[s]!, c = this.db.inContact(this.frame, s);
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
    // sink fast enough to hold the plant, rise slowly
    this.hipDrop = drop > this.hipDrop ? drop : this.hipDrop + (drop - this.hipDrop) * damp(0.06, dt);
    if (this.hipDrop > 1e-4) { this.pose.hip[1]! -= this.hipDrop; for (let j = 0; j < NJ; j++) P[j * 3 + 1]! -= this.hipDrop; }
    for (let s = 0; s < 2; s++) {
      const toe = s ? J.toeR : J.toeL, ank = s ? J.footR : J.footL, O = this.lockOff[s]!, ty = P[toe * 3 + 1]! + this.hipDrop;
      // settle onto the turf when planted, never sink through it
      // a swinging foot clears the grass by an amount that grows with speed
      const s0x = this.rv[0]!, s0z = this.rv[1]! * (this.db.inContact(this.frame, s) ? 0 : 1);
      const lift = this.stepT[s]! > 0 ? Math.sin(Math.PI * clamp(this.stepT[s]! / 0.17, 0, 1)) * 0.06 : 0;
      const gy = this.locked[s] ? toeY - ty : Math.max(lift, toeY - ty + Math.max(lift, clamp(Math.hypot(s0x, s0z) * 0.004, 0, 0.016))); O[1]! += (gy - O[1]!) * damp(0.012, dt); if (ty + O[1]! < toeY - 0.006) O[1] = toeY - 0.006 - ty;
      const ny = Math.max(P[ank * 3 + 1]! + this.hipDrop + O[1]!, ankY - 0.012);
      if (this.hipDrop > 1e-4 || Math.abs(O[0]!) + Math.abs(O[2]!) + Math.abs(ny - P[ank * 3 + 1]!) > 1e-4) this.legIK(s, P[ank * 3]! + O[0]!, ny, P[ank * 3 + 2]! + O[2]!);
    }
  }

  /** two-bone IK keeping the current knee plane and foot orientation */
  private legIK(s: number, tx: number, ty: number, tz: number): void {
    const u = s ? J.upR : J.upL, P = this.P, G = this.G, q = this.pose.q, off = this.db.sk.offsets, len = (j: number): number => Math.hypot(off[j * 3]!, off[j * 3 + 1]!, off[j * 3 + 2]!);
    const L1 = len(u + 1), L2 = len(u + 2), hx = P[u * 3]!, hy = P[u * 3 + 1]!, hz = P[u * 3 + 2]!;
    let dx = tx - hx, dy = ty - hy, dz = tz - hz; const D = Math.hypot(dx, dy, dz), d = clamp(D, 0.2, (L1 + L2) * 0.9995); dx /= D; dy /= D; dz /= D;
    let kx = P[(u + 1) * 3]! - hx, ky = P[(u + 1) * 3 + 1]! - hy, kz = P[(u + 1) * 3 + 2]! - hz; let m = kx * dx + ky * dy + kz * dz; kx -= dx * m; ky -= dy * m; kz -= dz * m; let l = 1;
    // hinge axis keeps the knee pointing the right way when the leg is nearly straight
    qrot(this.v3, 0, G, u * 4, 1, 0, 0); const ax = this.v3[0]!, ay = this.v3[1]!, az = this.v3[2]!;
    kx += (dy * az - dz * ay) * 0.07; ky += (dz * ax - dx * az) * 0.07; kz += (dx * ay - dy * ax) * 0.07; m = kx * dx + ky * dy + kz * dz; kx -= dx * m; ky -= dy * m; kz -= dz * m; l = Math.hypot(kx, ky, kz);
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
    qrot(this.v3, 0, G, (u + 2) * 4, off[(u + 3) * 3]!, off[(u + 3) * 3 + 1]!, off[(u + 3) * 3 + 2]!); P[(u + 3) * 3] = ex + this.v3[0]!; P[(u + 3) * 3 + 1] = ey + this.v3[1]!; P[(u + 3) * 3 + 2] = ez + this.v3[2]!;
  }
  /** rotate joint j so its global direction a becomes b */
  private aim(j: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, s = Math.hypot(cx, cy, cz), c = ax * bx + ay * by + az * bz, an = Math.atan2(s, c), G = this.G, pr = this.db.sk.parents[j]!;
    if (s > 1e-9) { qexp(this.qa, 0, (cx / s) * an, (cy / s) * an, (cz / s) * an); const t = new Float32Array(4); qmul(t, 0, this.qa, 0, G, j * 4); G.set(t, j * 4); }
    qimul(this.pose.q, j * 4, G, pr * 4, G, j * 4); qnorm(this.pose.q, j * 4);
  }
}
