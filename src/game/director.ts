import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Mark, Tape } from './replay';

export interface Step { dur: number; /** the match stands still meanwhile */ freeze?: boolean; cam?: (c: THREE.PerspectiveCamera, t: number, dt: number) => void; enter?: () => void; leave?: () => void; tick?: (t: number, dt: number) => void; /** a swipe hides the cut into this step */ wipe?: boolean }
/** Plays a list of shots over or instead of the match. */
export class Director {
  private list: Step[] = []; cur: Step | null = null; private t = 0; private done: (() => void) | null = null; onWipe: () => void = () => {}; private pend = 0;
  get busy(): boolean { return !!this.cur; }
  get frozen(): boolean { return !!this.cur?.freeze; }
  run(l: Step[], done: () => void = () => {}): void { this.stop(); this.list = l.slice(); this.done = done; this.next(); }
  private next(): void { this.cur?.leave?.(); this.cur = this.list.shift() ?? null; this.t = 0; this.pend = 0; if (this.cur) this.cur.enter?.(); else { const d = this.done; this.done = null; d?.(); } }
  /** straight to the end */
  skip(): void { if (!this.cur) return; this.list = []; this.next(); }
  /** forget everything, without the ending */
  stop(): void { const c = this.cur; this.cur = null; this.list = []; this.done = null; c?.leave?.(); }
  tick(dt: number): void { const c = this.cur; if (!c) return; this.t += dt; c.tick?.(Math.min(this.t, c.dur), dt); const n = this.list[0]; if (n?.wipe && !this.pend && this.t > c.dur - 0.3) { this.pend = 1; this.onWipe(); } if (this.t >= c.dur) this.next(); }
  camera(c: THREE.PerspectiveCamera, dt: number): boolean { if (!this.cur?.cam) return false; this.cur.cam(c, this.t, dt); return true; }
}

const L = new THREE.Vector3(), fov = (c: THREE.PerspectiveCamera, f: number): void => { if (Math.abs(c.fov - f) > 0.01) { c.fov = f; c.updateProjectionMatrix(); } }, fit = (d: number, h: number): number => clamp((2 * Math.atan(h / 2 / Math.max(1, d)) * 180) / Math.PI, 6, 62);
export type Angle = 'gantry' | 'goal' | 'low' | 'side' | 'crane' | 'chase';
export const ANGLES: Record<Angle, string> = { gantry: 'Gantry', side: 'Touchline', low: 'Low', goal: 'Behind the goal', crane: 'Crane', chase: 'Follow' };
/** a replay camera. `m` is the shot it was made for, `s` the goal it went to */
export function angle(id: Angle, ball: THREE.Object3D, m: { x: number; z: number }, s: number): Step['cam'] {
  const look = new THREE.Vector3(), pos = new THREE.Vector3(), z0 = Math.sign(m.z) || 1; let first = true; return (c, _t, dt) => {
    const b = ball.position, k = first ? 1 : damp(id === 'chase' ? 0.16 : 0.07, dt); look.lerp(L.set(b.x, Math.max(0.6, b.y * 0.8 + 0.35), b.z), k); const p = L; let f = 34, h = 0;
    switch (id) {
      case 'gantry': p.set(look.x * 0.86, 13, 36.5); h = 13; break; case 'side': p.set(clamp(m.x + s * 3, -46, 46), 2, z0 * 35.6); h = 7.5; break; case 'low': p.set(m.x - s * 5.5, 0.75, clamp(m.z + z0 * 4.6, -36, 36)); f = 40; break;
      case 'goal': p.set(s * 57, 2.75, -z0 * 2.6); f = 46; break; case 'crane': p.set(s * 59.5, 8.5, z0 * 3); h = 11; break; case 'chase': { const d = Math.hypot(b.x - pos.x, b.z - pos.z) || 1; p.set(first ? b.x - s * 6 : b.x + ((pos.x - b.x) / d) * 6, 1.7, first ? b.z + 2 : b.z + ((pos.z - b.z) / d) * 6); f = 42; break; } }
    pos.lerp(p, k); if (id === 'low' || id === 'goal') pos.copy(p); c.position.copy(pos); fov(c, h ? fit(pos.distanceTo(look), h) : f); c.lookAt(look); first = false; };
}
/** slow through the strike and again as it crosses the line */
export const pace = (t: number, hit: number, end: number, slow: number): number => lerp(1, slow, Math.max(1 - smooth(0.12, 0.42, Math.abs(t - hit)), 1 - smooth(0.12, 0.45, Math.abs(t - end))));
/** the clips for a goal: once from the gantry, then up close in slow motion */
export function goalClips(tape: Tape, by: number, n: number): Array<{ from: number; to: number; hit: number; end: number; angle: Angle; slow: number; s: number; m: Mark }> {
  const g = tape.marks.filter((q) => q.kind === 'goal').pop(); if (!g) return []; const m = tape.marks.filter((q) => (q.kind === 'shot' || q.kind === 'kick') && q.t <= g.t && (by < 0 || q.by === by)).pop() ?? { ...g, t: g.t - 1 }, s = Math.sign(g.x) || 1, near: Angle[] = [['goal', 'low', 'crane'], ['low', 'side', 'goal'], ['crane', 'goal', 'side'], ['side', 'low', 'crane']][n % 4]! as Angle[], c = (a: Angle, b0: number, b1: number, slow: number): { from: number; to: number; hit: number; end: number; angle: Angle; slow: number; s: number; m: Mark } => ({ from: Math.max(tape.from + 0.05, m.t - b0), to: Math.min(tape.to, g.t + b1), hit: m.t, end: g.t, angle: a, slow, s, m }); return [c('gantry', 3.2, 0.7, 0.8), c(near[0]!, 0.9, 0.8, 0.3), ...(n % 2 ? [c(near[1]!, 0.7, 0.9, 0.35)] : [])];
}
export interface Subject { x: number; z: number; yaw: number }
/** hand-held, walking backwards in front of somebody */
export function closeUp(who: () => Subject, dist = 3.6, f = 34, side = 0.5, h = 1.55, aim = 1.3): Step['cam'] {
  const pos = new THREE.Vector3(), look = new THREE.Vector3(); let first = true; return (c, t, dt) => { const w = who(), a = w.yaw + side; L.set(w.x + Math.sin(a) * dist, h + 0.03 * Math.sin(t * 1.7), w.z + Math.cos(a) * dist); L.x = clamp(L.x, -56.5, 56.5); L.z = clamp(L.z, -38, 38); pos.lerp(L, first ? 1 : damp(0.3, dt)); look.lerp(L.set(w.x + 0.03 * Math.sin(t * 2.3), aim, w.z), first ? 1 : damp(0.09, dt)); first = false; c.position.copy(pos); fov(c, f); c.lookAt(look); };
}
/** a move between two points looking from one thing to another */
export function dolly(a: number[], b: number[], la: number[], lb: number[], dur: number, f0: number, f1 = f0): Step['cam'] { return (c, t) => { const k = smooth(0, 1, clamp(t / dur, 0, 1) * 0.5 + 0.25) * 1.45 - 0.225; c.position.set(lerp(a[0]!, b[0]!, k), lerp(a[1]!, b[1]!, k), lerp(a[2]!, b[2]!, k)); fov(c, lerp(f0, f1, k)); c.lookAt(lerp(la[0]!, lb[0]!, k), lerp(la[1]!, lb[1]!, k), lerp(la[2]!, lb[2]!, k)); }; }
