import { qrot, qmul, clamp } from '../core/math';

export interface Skeleton { parents: number[]; offsets: Float32Array; rest: number[][] }
export interface Clip { name: string; start: number; n: number; loop: boolean; tag: string; /** actions: frame of contact, frames of follow-through that must play, height and reach they were made for */ contact?: number; exit?: number; y?: number; r?: number; /** skill moves: entry speed */ v?: number; /** kicks and first touches: degrees off straight ahead the ball goes */ d?: number; /** kicks: how hard it looks, 0 to 1 */ p?: number; /** measured on loading, right-footed: middle of the boot at contact in the body's frame, and how the boot is travelling past the body */ at?: [number, number, number]; boot?: [number, number] }
export const NJ = 21, FEAT = 27, TRAJ = [12, 24, 42] as const; // frames ahead at 60 fps: 0.2 s, 0.4 s, 0.7 s
export const J = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, upL: 13, legL: 14, footL: 15, toeL: 16, upR: 17, legR: 18, footR: 19, toeR: 20 } as const;
const MIR = [0, 1, 2, 3, 4, 9, 10, 11, 12, 5, 6, 7, 8, 17, 18, 19, 20, 13, 14, 15, 16];

export function makeSkeleton(rest: number[][], parents: number[]): Skeleton {
  const offsets = new Float32Array(NJ * 3);
  for (let j = 0; j < NJ; j++) for (let k = 0; k < 3; k++) offsets[j * 3 + k] = rest[j]![k]! - (parents[j]! >= 0 ? rest[parents[j]!]![k]! : 0);
  return { parents, offsets, rest };
}

export interface Pose { q: Float32Array; hip: Float32Array }
export const newPose = (): Pose => ({ q: new Float32Array(NJ * 4), hip: new Float32Array(3) });

/** Forward kinematics into global positions + rotations. */
export function fk(sk: Skeleton, pose: Pose, P: Float32Array, G: Float32Array): void {
  for (let j = 0; j < NJ; j++) {
    const p = sk.parents[j]!;
    if (p < 0) { P.set(pose.hip, 0); for (let k = 0; k < 4; k++) G[k] = pose.q[k]!; continue; }
    qmul(G, j * 4, G, p * 4, pose.q, j * 4);
    qrot(P, j * 3, G, p * 4, sk.offsets[j * 3]!, sk.offsets[j * 3 + 1]!, sk.offsets[j * 3 + 2]!);
    P[j * 3]! += P[p * 3]!; P[j * 3 + 1]! += P[p * 3 + 1]!; P[j * 3 + 2]! += P[p * 3 + 2]!;
  }
}

/** Clip library + motion-matching index. Frame ids >= frames refer to the left/right mirrored copy. */
export class MotionDB {
  readonly frames: number; readonly fps: number; readonly clips: Clip[]; readonly clipOf: Uint16Array;
  readonly root: Float32Array; readonly hip: Float32Array; readonly contact: Uint8Array;
  private q: Int16Array;
  readonly feat: Float32Array; readonly mean = new Float32Array(FEAT); readonly scale = new Float32Array(FEAT);
  /** whole-body actions by kind; motion matching never picks these on its own */ readonly acts = new Map<string, Clip[]>();
  private ids: Int32Array; private lo: Float32Array; private hi: Float32Array; private static BLK = 24;
  /** blocks scanned by the last search (diagnostics) */ scanned = 0;

  constructor(buf: ArrayBuffer, readonly sk: Skeleton) {
    const hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    this.frames = h.frames; this.fps = h.fps; this.clips = h.clips;
    const n = this.frames; let o = 4 + hl;
    const pad = (b: number): number => (b + 3) & ~3;
    const r = new Int16Array(buf, o, n * 3); o += pad(n * 6);
    const hp = new Int16Array(buf, o, n * 3); o += pad(n * 6);
    this.q = new Int16Array(buf, o, n * NJ * 4); o += pad(n * NJ * 8);
    this.contact = new Uint8Array(buf, o, n * 2);
    this.root = new Float32Array(n * 3); this.hip = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) { this.root[i] = (r[i]! / 32767) * h.rootScale[i % 3]; this.hip[i] = (hp[i]! / 32767) * h.hipScale; }
    this.clipOf = new Uint16Array(n);
    this.clips.forEach((c, i) => this.clipOf.fill(i, c.start, c.start + c.n));
    for (const c of this.clips) if (c.tag.startsWith('act:')) { const k = c.tag.slice(4), l = this.acts.get(k); if (l) l.push(c); else this.acts.set(k, [c]); }
    this.feat = new Float32Array(n * 2 * FEAT);
    this.buildFeatures();
    this.strikes(); const ids: number[] = [];
    for (const c of this.clips) if (!c.tag.startsWith('act:')) for (let f = 0; f < (c.loop ? c.n : c.n - 16); f += 2) ids.push(c.start + f);
    const k = ids.length; for (let i = 0; i < k; i++) ids.push(ids[i]! + n);
    this.ids = Int32Array.from(ids);
    const B = MotionDB.BLK, nb = Math.ceil(ids.length / B);
    this.lo = new Float32Array(nb * FEAT).fill(1e9); this.hi = new Float32Array(nb * FEAT).fill(-1e9);
    ids.forEach((id, i) => { const b = ((i / B) | 0) * FEAT; for (let d = 0; d < FEAT; d++) { const v = this.feat[id * FEAT + d]!; if (v < this.lo[b + d]!) this.lo[b + d] = v; if (v > this.hi[b + d]!) this.hi[b + d] = v; } });
  }

  private strikes(): void {
    const p = newPose(), P = new Float32Array(NJ * 3), G = new Float32Array(NJ * 4), r = new Float32Array(3), mid = (f: number): [number, number, number] => { this.sample(f, 0, p); fk(this.sk, p, P, G); return [0, 1, 2].map((k) => (P[J.footR * 3 + k]! + P[J.toeR * 3 + k]!) / 2) as [number, number, number]; };
    for (const c of this.clips) if (c.contact !== undefined && c.contact > 1 && c.contact < c.n - 2) { const f = c.start + c.contact, a = mid(f - 1), b = mid(f + 1); c.at = mid(f); this.rootVel(f, r); c.boot = [((b[0] - a[0]) * this.fps) / 2 + r[2]! * c.at[2], ((b[2] - a[2]) * this.fps) / 2 - r[2]! * c.at[0]]; }
  }
  clip(id: number): Clip { return this.clips[this.clipOf[id % this.frames]!]!; }
  /** frame `d` steps later in the same clip (wrapping loops, clamping one-shots) */
  step(id: number, d: number): number {
    const m = id >= this.frames ? this.frames : 0, c = this.clip(id), l = id - m - c.start + d;
    return m + c.start + (c.loop ? ((l % c.n) + c.n) % c.n : clamp(l, 0, c.n - 1));
  }
  remaining(id: number): number { const c = this.clip(id); return c.loop ? 1e9 : c.start + c.n - 1 - (id % this.frames); }
  /** root velocity in the character frame: sideways, forward, yaw rate */
  rootVel(id: number, o: Float32Array): void { const f = (id % this.frames) * 3, s = id >= this.frames ? -1 : 1; o[0] = this.root[f]! * s; o[1] = this.root[f + 1]!; o[2] = this.root[f + 2]! * s; }
  /** how the root is speeding up in the body's frame: sideways, forward */
  rootAcc(id: number, o: Float32Array): Float32Array { const a = this.step(id, -4), b = this.step(id, 4), c = this.clip(id), n = c.loop ? 8 : Math.max(1, b - a), A = this.acc; this.rootVel(a, A); const x = A[0]!, z = A[1]!; this.rootVel(b, A); const dx = ((A[0]! - x) * this.fps) / n, dz = ((A[1]! - z) * this.fps) / n; this.rootVel(id, A); o[0] = dx + A[1]! * A[2]!; o[1] = dz - A[0]! * A[2]!; return o; }
  private acc = new Float32Array(3);
  inContact(id: number, right: number): boolean { const m = id >= this.frames; return this.contact[(id % this.frames) * 2 + (m ? 1 - right : right)]! > 0; }

  /** pose at a fractional frame */
  sample(id: number, frac: number, out: Pose): void {
    const a = id % this.frames, b = this.step(id, 1) % this.frames, m = id >= this.frames, q = this.q;
    for (let j = 0; j < NJ; j++) {
      const s = m ? MIR[j]! : j, ai = (a * NJ + s) * 4, bi = (b * NJ + s) * 4, o = j * 4;
      let d = 0; for (let k = 0; k < 4; k++) d += q[ai + k]! * q[bi + k]!;
      const w1 = 1 - frac, w2 = d < 0 ? -frac : frac;
      const x = q[ai]! * w1 + q[bi]! * w2; let y = q[ai + 1]! * w1 + q[bi + 1]! * w2, z = q[ai + 2]! * w1 + q[bi + 2]! * w2; const w = q[ai + 3]! * w1 + q[bi + 3]! * w2;
      if (m) { y = -y; z = -z; }
      const l = 1 / Math.hypot(x, y, z, w); out.q[o] = x * l; out.q[o + 1] = y * l; out.q[o + 2] = z * l; out.q[o + 3] = w * l;
    }
    for (let k = 0; k < 3; k++) out.hip[k] = this.hip[a * 3 + k]! * (1 - frac) + this.hip[b * 3 + k]! * frac;
    if (m) out.hip[0]! *= -1;
  }

  /** middle of each boot in the body's frame, left then right, for every captured frame */ private mids!: Float32Array;
  /** sideways, height and forward of a boot at a frame */
  boot(id: number, right: number, o: Float32Array | number[]): void { const m = id >= this.frames, k = (id % this.frames) * 6 + (m ? 1 - right : right) * 3; o[0] = m ? -this.mids[k]! : this.mids[k]!; o[1] = this.mids[k + 1]!; o[2] = this.mids[k + 2]!; }

  private buildFeatures(): void {
    const n = this.frames, F = this.feat, pose = newPose(), P = new Float32Array(NJ * 3), G = new Float32Array(NJ * 4), feet = new Float32Array(n * 6), mids = (this.mids = new Float32Array(n * 6)), rv = new Float32Array(3);
    for (let f = 0; f < n; f++) { this.sample(f, 0, pose); fk(this.sk, pose, P, G); for (let k = 0; k < 3; k++) { feet[f * 6 + k] = P[J.toeL * 3 + k]!; feet[f * 6 + 3 + k] = P[J.toeR * 3 + k]!; mids[f * 6 + k] = (P[J.toeL * 3 + k]! + P[J.footL * 3 + k]!) / 2; mids[f * 6 + 3 + k] = (P[J.toeR * 3 + k]! + P[J.footR * 3 + k]!) / 2; } }
    for (let f = 0; f < n; f++) {
      const o = f * FEAT, c = this.clip(f); let x = 0, z = 0, a = 0, id = f, t = 0;
      for (let s = 1; s <= TRAJ[2]; s++) {
        this.rootVel(id, rv); const sn = Math.sin(a), cs = Math.cos(a);
        x += (rv[0]! * cs + rv[1]! * sn) / this.fps; z += (rv[1]! * cs - rv[0]! * sn) / this.fps;
        if (c.loop || this.remaining(id) > 1) a += rv[2]! / this.fps;
        id = this.step(id, 1);
        if (s === TRAJ[t]) { F[o + t * 4] = x; F[o + t * 4 + 1] = z; F[o + t * 4 + 2] = Math.sin(a); F[o + t * 4 + 3] = Math.cos(a); t++; }
      }
      const b = this.step(f, 1), p = this.step(f, -1), span = c.loop ? 2 : Math.max(1, (b - p)); this.rootVel(f, rv);
      for (let k = 0; k < 6; k++) { F[o + 12 + k] = feet[f * 6 + k]!; F[o + 18 + k] = ((feet[b * 6 + k]! - feet[p * 6 + k]!) * this.fps) / span; }
      F[o + 24] = rv[0]!; F[o + 25] = rv[1]!; F[o + 26] = rv[2]!;
      const m = (f + n) * FEAT;
      for (let k = 0; k < 3; k++) { F[m + k * 4] = -F[o + k * 4]!; F[m + k * 4 + 1] = F[o + k * 4 + 1]!; F[m + k * 4 + 2] = -F[o + k * 4 + 2]!; F[m + k * 4 + 3] = F[o + k * 4 + 3]!; }
      for (const g of [12, 18]) for (let k = 0; k < 3; k++) { const s = k === 0 ? -1 : 1; F[m + g + k] = s * F[o + g + 3 + k]!; F[m + g + 3 + k] = s * F[o + g + k]!; }
      F[m + 24] = -rv[0]!; F[m + 25] = rv[1]!; F[m + 26] = -rv[2]!;
    }
    // normalise per feature group so weights are comparable; actions do not count towards the statistics
    const use: number[] = []; for (const c of this.clips) if (!c.tag.startsWith('act:')) for (let f = 0; f < c.n; f++) use.push(c.start + f, c.start + f + n);
    const groups: Array<[number[], number]> = [[[0, 1, 4, 5, 8, 9], 1.5], [[2, 3, 6, 7, 10, 11], 1.25], [[12, 13, 14, 15, 16, 17], 0.8], [[18, 19, 20, 21, 22, 23], 1.0], [[24, 25], 1.3], [[26], 0.35]];
    for (const [g, w] of groups) {
      let sd = 0;
      for (const d of g) { let m = 0, v = 0; for (const f of use) m += F[f * FEAT + d]!; m /= use.length; for (const f of use) v += (F[f * FEAT + d]! - m) ** 2; this.mean[d] = m; sd += Math.sqrt(v / use.length) / g.length; }
      for (const d of g) this.scale[d] = w / (sd * Math.sqrt(g.length));
    }
    for (let f = 0; f < n * 2; f++) for (let d = 0; d < FEAT; d++) F[f * FEAT + d] = (F[f * FEAT + d]! - this.mean[d]!) * this.scale[d]!;
  }

  cost(id: number, q: Float32Array): number { let s = 0; const o = id * FEAT; for (let d = 0; d < FEAT; d++) { const e = this.feat[o + d]! - q[d]!; s += e * e; } return s; }

  /** nearest frame to a normalised query, pruned with per-block bounding boxes */
  search(q: Float32Array, bestId: number, best: number): [number, number] {
    const B = MotionDB.BLK, ids = this.ids, F = this.feat, lo = this.lo, hi = this.hi; this.scanned = 0;
    for (let b = 0, nb = lo.length / FEAT; b < nb; b++) {
      let s = 0; const bo = b * FEAT;
      for (let d = 0; d < FEAT && s < best; d++) { const v = q[d]!, l = lo[bo + d]!, u = hi[bo + d]!; if (v < l) s += (l - v) * (l - v); else if (v > u) s += (v - u) * (v - u); }
      if (s >= best) continue;
      this.scanned++;
      for (let i = b * B, e = Math.min(i + B, ids.length); i < e; i++) {
        const o = ids[i]! * FEAT; let c = 0;
        for (let d = 0; d < FEAT && c < best; d++) { const x = F[o + d]! - q[d]!; c += x * x; }
        if (c < best) { best = c; bestId = ids[i]!; }
      }
    }
    return [bestId, best];
  }
}
