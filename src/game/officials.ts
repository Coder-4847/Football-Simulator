import * as THREE from 'three';
import { Animator } from '../anim/animator';
import { fk, newPose, NJ, type MotionDB, type Pose } from '../anim/motion';
import { clamp } from '../core/math';
import { PlayerModel, type BodyAsset } from '../render/player';
import { noInput, stepPlayer, type MoveInput, type MoveState } from '../sim/player';
import { offsideLine } from '../sim/brain';
import { PRO, type World } from '../sim/world';
import type { Club } from './clubs';
import { lookOf } from './looks';

export type Sign = 'yellow' | 'red' | 'point' | 'flag';
interface Official { model: PlayerModel; anim: Animator; s: MoveState; i: MoveInput; P: Float32Array; G: Float32Array; raise: number; want: number; sign: Sign | null; t: number; aim: number; dash: boolean }
const E = new THREE.Euler(), Q = new THREE.Quaternion(), A = new THREE.Quaternion();
/** A referee and two assistants. They keep up with play and signal decisions the match has already made; they take no part in the game itself. */
export class Officials {
  readonly group = new THREE.Group(); list: Official[] = []; on = false; private bent: Pose = newPose(); private card: THREE.Mesh; private flags: THREE.Mesh[] = []; private kit = '';
  constructor(private asset: BodyAsset, private db: MotionDB) {
    this.card = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.105, 0.003), new THREE.MeshStandardMaterial({ roughness: 0.5 })); this.card.visible = false; this.group.add(this.card);
    for (let k = 0; k < 2; k++) { const g = new THREE.PlaneGeometry(0.36, 0.3, 6, 3).translate(0.18, 0.42, 0), stick = new THREE.CylinderGeometry(0.007, 0.007, 0.62, 6).translate(0, 0.27, 0), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: k ? '#ffd21f' : '#ff5a1f', side: THREE.DoubleSide, roughness: 0.8 })); const a = g.attributes.position!; for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 15) * 0.03); g.computeVertexNormals(); m.add(new THREE.Mesh(stick, new THREE.MeshStandardMaterial({ color: '#d8d8d2' }))); m.castShadow = true; this.flags.push(m); this.group.add(m); }
  }
  get props(): THREE.Object3D[] { return [this.card, ...this.flags]; }
  sync(on: boolean, kit: Club): void {
    this.on = on; this.group.visible = on; if (!on) return; if (this.list.length && this.kit !== kit.shirt) { this.list.forEach((o) => o.model.dispose()); this.list = []; } this.kit = kit.shirt;
    if (!this.list.length) for (let k = 0; k < 3; k++) { const s: MoveState = { x: k ? (k === 1 ? 20 : -20) : -8, z: k ? (k === 1 ? 35.4 : -35.4) : -9, vx: 0, vz: 0, face: k === 1 ? Math.PI : 0, energy: 1 }, model = new PlayerModel(this.asset, { ...kit, crest: { ...kit.crest } }, '', 0, { ...lookOf('officials', `ref${k}`, k * 3 + 1), sleeves: false, boots: '#17181c', bootAccent: '#d8dade' }, 512); this.list.push({ model, anim: new Animator(this.db), s, i: noInput(), P: new Float32Array(NJ * 3), G: new Float32Array(NJ * 4), raise: 0, want: 0, sign: null, t: 0, aim: 0, dash: false }); this.group.add(model.root); this.list[k]!.anim.teleport(s); }
  }
  /** x: where on the pitch it happened, or the direction for a pointing arm */
  signal(k: Sign, x = 0): void { if (!this.on || !this.list.length) return; const o = k === 'flag' ? this.list[x >= 0 ? 1 : 2]! : this.list[0]!; if (o.sign === 'yellow' || o.sign === 'red') return; o.sign = k; o.t = k === 'point' ? 1.5 : 2.4; o.aim = x; if (k === 'yellow' || k === 'red') (this.card.material as THREE.MeshStandardMaterial).color.set(k === 'red' ? '#d9101c' : '#ffdf1a'); }
  /** where they stand when play has jumped */
  jump(w: World): void { this.list.forEach((o, k) => { const [x, z] = this.goal(w, k); Object.assign(o.s, { x, z, vx: 0, vz: 0 }); o.anim.teleport(o.s); }); }
  private goal(w: World, k: number): [number, number] {
    const b = w.ball; if (k) { const sd = k === 1 ? 1 : -1, team = w.attack(0) === sd ? 0 : 1, line = offsideLine(w, team); const c = w.set?.kind === 'corner' && b.z * sd > 0 && b.x * sd > 0; return [sd * clamp(Math.max(line, b.x * sd, 0.5), 0.5, c ? 47 : 52), sd * (w.set?.kind === 'throw' && b.z * sd > 0 ? 36.4 : 35.4)]; }
    const d = w.lastTeam === 0 ? w.attack(0) : w.attack(1); return [clamp(b.x - d * 9, -44, 44), clamp(b.z * 0.72 + (b.x * d > 25 ? -6 : -9), -29, 29)];
  }
  update(w: World, dt: number): void {
    if (!this.on) return; const b = w.ball; this.list.forEach((o, k) => {
      const s = o.s, [x, z] = this.goal(w, k); let dx = x - s.x, dz = z - s.z; const d = Math.hypot(dx, dz); if (!k) for (const a of w.actors) if (a.active) { const ax = s.x - a.x, az = s.z - a.z, r = Math.hypot(ax, az); if (r < 2.4) { dx += (ax / (r || 1)) * (2.4 - r) * 4; dz += (az / (r || 1)) * (2.4 - r) * 4; } }
      const l = Math.hypot(dx, dz), go = l > (Math.hypot(s.vx, s.vz) > 0.5 ? 0.7 : k ? 0.9 : 2.2), look = Math.atan2(b.x - s.x, b.z - s.z), i = o.i; o.dash = d > (o.dash ? 5 : 9); const m = Math.min(1, 0.3 + d * 0.11); i.mx = go ? (dx / l) * m : 0; i.mz = go ? (dz / l) * m : 0; i.sprint = o.dash && go; i.jockey = !o.dash && d < 7; i.face = k ? (k === 1 ? Math.PI : 0) : look; if (o.sign && o.sign !== 'point' && !k) { i.mx = i.mz = 0; }
      if (k && d > 7) { i.jockey = false; i.face = null; } const n = Math.max(1, Math.round(dt * 120)); for (let q = 0; q < n; q++) stepPlayer(s, PRO, i, dt / n); s.energy = 1; if (k) s.z += (z - s.z) * Math.min(1, dt * 2);
      o.anim.update(s, PRO, i, dt, { act: null, tap: null, ready: false, hold: false }); o.t -= dt; if (o.t <= 0) o.sign = null; o.want = o.sign ? 1 : 0; o.raise += (o.want - o.raise) * Math.min(1, dt * 7); this.arm(o, k); o.model.update(o, s.vx, s.vz, 0, dt);
    }); const r = this.list[0]!, up = r.sign === 'yellow' || r.sign === 'red'; this.card.visible = up && r.raise > 0.3; if (this.card.visible) this.hold(this.card, r, 0.09);
    this.flags.forEach((f, k) => this.hold(f, this.list[k + 1]!, 0.05));
  }
  replay(pose: (i: number, P: Float32Array, G: Float32Array) => boolean, dt: number): void { if (!this.on) return; this.card.visible = false; this.list.forEach((o, k) => { if (pose(25 + k, o.P, o.G)) { o.model.update(o, 0, 0, 0, dt); } }); this.flags.forEach((f, k) => this.hold(f, this.list[k + 1]!, 0.05)); }
  /** walk them somewhere for a cut-scene */
  act(s: Array<{ s: MoveState; i: MoveInput }>, dt: number): void { if (!this.on) return; const n = Math.max(1, Math.round(dt * 120)); this.list.forEach((o, k) => { const q = s[k]!; for (let j = 0; j < n; j++) stepPlayer(q.s, PRO, q.i, dt / n); q.s.energy = 1; Object.assign(o.s, q.s); o.anim.update(o.s, PRO, q.i, dt, { act: null, tap: null, ready: false, hold: false }); o.raise = 0; o.sign = null; this.arm(o, k); o.model.update(o, o.s.vx, o.s.vz, 0, dt); }); this.card.visible = false; this.flags.forEach((f, k) => this.hold(f, this.list[k + 1]!, 0.05)); }
  pose(k: number, s: MoveState): void { const o = this.list[k]; if (o) { Object.assign(o.s, s); o.anim.teleport(o.s); } }
  /** put a prop in the right hand */
  private hold(m: THREE.Mesh, o: Official, d: number): void { const P = o.P; m.position.set(P[36]!, P[37]!, P[38]!); A.set(o.G[48]!, o.G[49]!, o.G[50]!, o.G[51]!); const v = new THREE.Vector3(P[36]! - P[33]!, P[37]! - P[34]!, P[38]! - P[35]!).normalize(); m.position.addScaledVector(v, d); Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v); m.quaternion.copy(Q).multiply(A.setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.anim.yaw + (m === this.card ? 0 : Math.PI / 2))); }
  /** bends the right arm on top of whatever the body is doing */
  private arm(o: Official, k: number): void {
    const p = this.bent, a = o.anim; p.q.set(a.pose.q); p.hip.set(a.pose.hip); const w = o.raise; if (w > 0.01) { const set = (j: number, x: number, y: number, z: number): void => { Q.set(p.q[j * 4]!, p.q[j * 4 + 1]!, p.q[j * 4 + 2]!, p.q[j * 4 + 3]!).slerp(A.setFromEuler(E.set(x, y, z)), w); p.q.set([Q.x, Q.y, Q.z, Q.w], j * 4); }, side = o.sign === 'point' || (!o.sign && !k && !this.card.visible); if (side) { const rel = Math.atan2(o.aim || 1, 0) - a.yaw; set(10, -1.1, Math.sin(rel) * 0.6, 0.2); set(11, 0, 0, 0); } else { set(10, -0.25, 0, -2.25); set(11, 0, 0, -0.15); } }
    fk(this.asset.sk, p, o.P, o.G);
  }
  cull(f: (x: number, z: number) => boolean): void { for (const o of this.list) o.model.root.visible = this.on && f(o.P[0]!, o.P[2]!); }
}
