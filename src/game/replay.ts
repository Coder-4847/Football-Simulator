import type * as THREE from 'three';
import { NJ } from '../anim/motion';
import type { BallView } from '../render/ball';
import type { Squad } from './squad';

export interface Mark { t: number; kind: 'shot' | 'goal' | 'net' | 'kick'; x: number; y: number; z: number; vx: number; vy: number; vz: number; by: number }
const SLOTS = 28, NP = NJ * 3, NG = NJ * 4, B = 8;
/** The last dozen seconds of the match: every joint of every player, sixty times a second. */
export class Tape {
  private P: Float32Array; private G: Float32Array; private on: Uint8Array; private ball: Float32Array; private t: Float64Array; private head = 0; n = 0; now = 0; marks: Mark[] = [];
  constructor(readonly N = 840, readonly slots = SLOTS) { this.P = new Float32Array(N * slots * NP); this.G = new Float32Array(N * slots * NG); this.on = new Uint8Array(N * slots); this.ball = new Float32Array(N * B); this.t = new Float64Array(N); }
  clear(): void { this.n = this.head = 0; this.marks = []; }
  get from(): number { return this.n ? this.t[(this.head - this.n + this.N) % this.N]! : this.now; }
  get to(): number { return this.n ? this.t[(this.head - 1 + this.N) % this.N]! : this.now; }
  mark(m: Omit<Mark, 't'>): void { this.marks.push({ ...m, t: this.now }); if (this.marks.length > 60) this.marks.shift(); }
  /** seconds pass and, sixty times a second, a frame is kept */
  write(dt: number, poses: Array<{ P: Float32Array; G: Float32Array; on: boolean }>, b: THREE.Object3D): void {
    this.now += dt; if (this.n && this.now - this.to < 1 / 62) return; const h = this.head, S = this.slots; this.t[h] = this.now; for (let i = 0; i < S; i++) { const q = poses[i]; this.on[h * S + i] = q?.on ? 1 : 0; if (q?.on) { this.P.set(q.P, (h * S + i) * NP); this.G.set(q.G, (h * S + i) * NG); } }
    this.ball.set([b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w, b.visible ? 1 : 0], h * B); this.head = (h + 1) % this.N; this.n = Math.min(this.N, this.n + 1);
  }
  /** the two frames around a moment and how far between them it is */
  at(t: number): [number, number, number] {
    let lo = 0, hi = this.n - 1; const i = (k: number): number => (this.head - this.n + k + 2 * this.N) % this.N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.t[i(m)]! <= t) lo = m; else hi = m; } const a = i(lo), b = i(hi), d = this.t[b]! - this.t[a]!; return [a, b, d > 0 ? Math.max(0, Math.min(1, (t - this.t[a]!) / d)) : 0];
  }
  /** joints of one player at a moment; false when they are not on the pitch */
  pose(s: number, f: [number, number, number], P: Float32Array, G: Float32Array): boolean {
    const [a, b, k0] = f, S = this.slots, i = (a * S + s), j = (b * S + s); if (!this.on[i]) return false; const jump = !this.on[j] || Math.hypot(this.P[i * NP]! - this.P[j * NP]!, this.P[i * NP + 2]! - this.P[j * NP + 2]!) > 0.7, k = jump ? 0 : k0, A = this.P, Q = this.G;
    for (let q = 0; q < NP; q++) P[q] = A[i * NP + q]! + (A[(jump ? i : j) * NP + q]! - A[i * NP + q]!) * k; for (let q = 0; q < NG; q += 4) { const x = i * NG + q, y = (jump ? i : j) * NG + q; let d = 0; for (let c = 0; c < 4; c++) d += Q[x + c]! * Q[y + c]!; const s2 = d < 0 ? -1 : 1; let l = 0; for (let c = 0; c < 4; c++) { const v = Q[x + c]! * (1 - k) + Q[y + c]! * s2 * k; G[q + c] = v; l += v * v; } l = 1 / Math.sqrt(l || 1); for (let c = 0; c < 4; c++) G[q + c]! *= l; } return true;
  }
  ballAt(f: [number, number, number], b: THREE.Object3D): void { const [a, c, k0] = f, A = this.ball, i = a * B, j = c * B, k = Math.hypot(A[i]! - A[j]!, A[i + 2]! - A[j + 2]!) > 1.5 ? 0 : k0; b.position.set(A[i]! + (A[j]! - A[i]!) * k, A[i + 1]! + (A[j + 1]! - A[i + 1]!) * k, A[i + 2]! + (A[j + 2]! - A[i + 2]!) * k); b.quaternion.set(A[i + 3]!, A[i + 4]!, A[i + 5]!, A[i + 6]!); b.visible = A[i + 7]! > 0; }
  /** puts everybody where they were */
  show(t: number, dt: number, squad: Squad, ball: BallView): void {
    const f = this.at(t); this.ballAt(f, ball.mesh); squad.replay((i, P, G) => this.pose(i, f, P, G), dt);
  }
}
