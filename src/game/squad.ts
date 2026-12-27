import * as THREE from 'three';
import { bodyOf } from '../anim/body';
import { Animator } from '../anim/animator';
import { J, NJ, type MotionDB } from '../anim/motion';
import { angDiff, lerp } from '../core/math';
import { PlayerModel, type BodyAsset } from '../render/player';
import { stepPlayer, type MoveInput, type MoveState } from '../sim/player';
import { PRO, type Actor, type World } from '../sim/world';
import { others, type Club } from './clubs';
import { lookOf } from './looks';
import { Officials } from './officials';

const NONE = new Float32Array(NJ * 4);
interface Avatar { model: PlayerModel; anim: Animator; prev: MoveState; view: MoveState; planted: [boolean, boolean]; sweat: number; key: string; who: string; colour: string }
const copy = (s: MoveState): MoveState => ({ x: s.x, z: s.z, vx: s.vx, vz: s.vz, face: s.face, energy: s.energy });

/** Draws every simulated player: keeps models, animators and kits, and smooths 120 Hz simulation onto the display. */
export class Squad {
  readonly group = new THREE.Group(); list: Avatar[] = []; private n = 0; jumped = false; /** width of the shirt picture */ px = 1536; readonly refs: Officials;
  constructor(readonly asset: BodyAsset, readonly db: MotionDB) { this.refs = new Officials(asset, db); this.group.add(this.refs.group); }
  /** match models to the actors in the world. `foe` already wears the strip they play in */
  sync(w: World, club: Club, foe: Club, officials = false): void {
    this.n = w.actors.length; const [g0, g1, ref] = others(club, foe);
    w.actors.forEach((a, i) => {
      const kit = a.keeper ? (a.team ? g1 : g0) : a.team ? foe : club, who = `${officials ? (a.team ? foe : club).id.split('+')[0] : a.team ? 'foe' : 'us'}/${a.name}/${a.number}/${a.keeper}`, key = `${kit.id}/${kit.shirt}/${who}/${this.px}`; let v = this.list[i];
      if (v && v.key !== key && (v.who !== who || !v.key.endsWith(`/${this.px}`))) { v.model.dispose(); v.model = this.make(kit, a, officials ? (a.team ? foe : club).id : a.team ? 'foe' : 'us'); this.group.add(v.model.root); v.sweat = 0; v.key = key; v.who = who; }
      if (!v) { v = { model: this.make(kit, a, officials ? (a.team ? foe : club).id : a.team ? 'foe' : 'us'), anim: new Animator(this.db), prev: copy(a), view: copy(a), planted: [false, false], sweat: 0, key, who, colour: kit.shirt }; this.list[i] = v; this.group.add(v.model.root); }
      else if (v.key !== key) { v.model.setKit(kit, a.name, a.number); v.key = key; } v.colour = kit.shirt; v.prev = copy(a); v.view = copy(a); v.anim.teleport(a);
    });
    this.list.forEach((v, i) => { v.model.root.visible = i < this.n; }); this.refs.sync(officials, ref);
  }
  private make(kit: Club, a: Actor, club: string): PlayerModel { return new PlayerModel(this.asset, kit, a.name, a.number, lookOf(club, a.name, a.number, a.keeper), this.px); }
  /** everything the camera sees, for the replay tape: players first, officials last */
  get poses(): Array<{ P: Float32Array; G: Float32Array; on: boolean }> { const o: Array<{ P: Float32Array; G: Float32Array; on: boolean }> = []; for (let i = 0; i < 25; i++) { const v = this.list[i]; o.push({ P: v?.anim.P ?? NONE, G: v?.anim.G ?? NONE, on: i < this.n && !!this.vis[i] }); } if (this.refs.on) for (const r of this.refs.list) o.push({ P: r.P, G: r.G, on: true }); return o; }
  private vis = new Uint8Array(32); private rP = new Float32Array(NJ * 3); private rG = new Float32Array(NJ * 4);
  /** drive the bodies from somewhere else than the match */
  replay(pose: (i: number, P: Float32Array, G: Float32Array) => boolean, dt: number): void {
    for (let i = 0; i < this.n; i++) { const v = this.list[i]!, x = v.view.x, z = v.view.z; this.vis[i] = pose(i, this.rP, this.rG) ? 1 : 0; if (!this.vis[i]) continue; v.view.x = this.rP[0]!; v.view.z = this.rP[2]!; const d = Math.max(dt, 1e-3), vx = (v.view.x - x) / d, vz = (v.view.z - z) / d, k = Math.hypot(vx, vz) > 12 ? 0 : 1; v.model.update({ P: this.rP, G: this.rG }, vx * k, vz * k, Math.min(1, v.sweat * 1.6), dt); }
    this.refs.replay(pose, dt);
  }
  /** back to the match */
  restore(): void { for (let i = 0; i < this.n; i++) { const v = this.list[i]!; v.model.update(v.anim, 0, 0, Math.min(1, v.sweat * 1.6), 0); } }
  /** people walking about for a cut-scene */
  act(s: Array<{ s: MoveState; i: MoveInput }>, dt: number): void { const n = Math.max(1, Math.round(dt * 120)); for (let k = 0; k < this.n; k++) { const v = this.list[k]!, q = s[k]; this.vis[k] = q ? 1 : 0; if (!q) continue; for (let j = 0; j < n; j++) stepPlayer(q.s, PRO, q.i, dt / n); q.s.energy = 1; Object.assign(v.view, q.s); v.anim.update(q.s, PRO, q.i, dt, { act: null, tap: null, ready: false, hold: false }); v.model.update(v.anim, q.s.vx, q.s.vz, 0, dt); } }
  pose(k: number, s: MoveState): void { this.list[k]!.anim.teleport(s); }
  get count(): number { return this.n; }
  before(w: World): void { for (let i = 0; i < this.n; i++) Object.assign(this.list[i]!.prev, copy(w.actors[i]!)); }
  after(w: World): void { for (let i = 0; i < this.n; i++) { const a = w.actors[i]!, v = this.list[i]!; if (Math.hypot(a.x - v.prev.x, a.z - v.prev.z) > 0.6) { v.prev = copy(a); v.anim.teleport(a); this.jumped = true; } } }
  private fr = new THREE.Frustum(); private pm = new THREE.Matrix4(); private sp = new THREE.Sphere(new THREE.Vector3(), 4.5);
  /** players out of shot are not drawn */
  cull(c: THREE.Camera): void { c.updateMatrixWorld(); this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); this.refs.cull((x, z) => { this.sp.center.set(x, 1, z); return this.fr.intersectsSphere(this.sp); }); for (let i = 0; i < this.n; i++) { const v = this.list[i]!; this.sp.center.set(v.view.x, 1, v.view.z); v.model.root.visible = !!this.vis[i] && this.fr.intersectsSphere(this.sp); } }
  update(w: World, k: number, dt: number, step: (speed: number, me: boolean) => void): void {
    for (let i = 0; i < this.n; i++) {
      const a: Actor = w.actors[i]!; this.vis[i] = a.active ? 1 : 0; if (!a.active) continue; const v = this.list[i]!, p = v.prev, o = v.view; o.x = lerp(p.x, a.x, k); o.z = lerp(p.z, a.z, k); o.vx = lerp(p.vx, a.vx, k); o.vz = lerp(p.vz, a.vz, k); o.face = p.face + angDiff(a.face, p.face) * k; o.energy = a.energy;
      v.anim.update(o, a.skill, a.move, dt, bodyOf(w, a, a.keeper || w.holder === a.id, (w.holder === a.id && !a.toss) || a.down !== null)); a.steps = v.anim.steps; v.sweat += (1 - a.energy - v.sweat) * dt * 0.05; v.model.update(v.anim, o.vx, o.vz, Math.min(1, v.sweat * 1.6), dt);
      const s = Math.hypot(o.vx, o.vz); for (let f = 0; f < 2; f++) { const q = v.anim.planted[f]!; if (q && !v.planted[f] && s > 0.8) step(s, i === w.controlled); v.planted[f] = q; }
    } this.refs.update(w, dt);
  }
  /** where a held ball sits: between both hands, or in the throwing hand once the arm goes back */
  hands(i: number, a: Actor, o: THREE.Vector3): THREE.Vector3 {
    const v = this.list[i]!, P = v.anim.P, T = v.model.tall, q = a.toss; o.set((P[24]! + P[36]!) / 2, ((P[25]! + P[37]!) / 2) * T, (P[26]! + P[38]!) / 2).add(this.fwd(i, 0.07)); if (!q || q.kind === 'throwin') return o; const t = q.act.t;
    if (q.kind === 'punt') { const k = Math.max(0, Math.min(1, 1 - t / 0.26)); return o.lerp(this.t.set(q.act.x, q.act.y, q.act.z), k * k); }
    const h = (q.act.foot ? 12 : 8) * 3, e = h - 3, k = 1 - Math.max(0, Math.min(1, (t - 0.3) / 0.2)); this.t.set(P[h]! - P[e]!, P[h + 1]! - P[e + 1]!, P[h + 2]! - P[e + 2]!).normalize().multiplyScalar(0.15); this.t.x += P[h]!; this.t.y += P[h + 1]! * T; this.t.z += P[h + 2]!; return o.lerp(this.t, k * k * (3 - 2 * k));
  }
  private t = new THREE.Vector3(); private fwd(i: number, d: number): THREE.Vector3 { const y = this.list[i]!.anim.yaw; return this.t.set(Math.sin(y) * d, 0, Math.cos(y) * d); }
  feet(i: number, o: Float32Array): void { const P = this.list[i]!.anim.P; for (let f = 0; f < 2; f++) { const j = (f ? J.toeR : J.toeL) * 3; o[f * 2] = P[j + 1]! < 0.09 ? P[j]! : 1e4; o[f * 2 + 1] = P[j + 2]! - 0.05; } }
  head(i: number, o: THREE.Vector3): THREE.Vector3 { const P = this.list[i]!.anim.P, h = J.head * 3; return o.set(P[h]!, P[h + 1]! * this.list[i]!.model.tall, P[h + 2]!); }
}
