import * as THREE from 'three';
import { Animator } from '../anim/animator';
import { J, type MotionDB } from '../anim/motion';
import { angDiff, lerp } from '../core/math';
import { PlayerModel, type BodyAsset, type Look } from '../render/player';
import type { MoveState } from '../sim/player';
import type { Actor, World } from '../sim/world';
import { CLUBS, type Club } from './clubs';

const LOOKS: Look[] = [
  { skin: '#b98260', hair: '#17110d', boots: '#e9f23a', bootAccent: '#17181c' }, { skin: '#6f4630', hair: '#0f0b09', boots: '#ff5a2a', bootAccent: '#ffffff' }, { skin: '#e2b493', hair: '#9a713e', boots: '#f4f5f7', bootAccent: '#2a6df0' }, { skin: '#d6a783', hair: '#120e0c', boots: '#23d3c3', bootAccent: '#10151c' }, { skin: '#a06d4b', hair: '#1d130d', boots: '#f03a8c', bootAccent: '#ffffff' }, { skin: '#dba98a', hair: '#4a2f1c', boots: '#15161a', bootAccent: '#e6c14b' },
];
const lum = (h: string): THREE.Color => new THREE.Color(h);
/** a club whose shirt cannot be mistaken for ours */
export function rivalOf(c: Club): Club { const a = lum(c.shirt); let b = CLUBS[0]!, d = -1; for (const k of CLUBS) { const q = lum(k.shirt), e = Math.hypot(a.r - q.r, a.g - q.g, a.b - q.b) + (k.pattern === 'plain' ? 0.1 : 0); if (e > d) { d = e; b = k; } } return b; }
/** the visitors change when the shirts would clash */
export function awayKit(home: Club, away: Club): Club {
  const d = (a: string, b: string): number => { const p = lum(a).convertLinearToSRGB(), q = lum(b).convertLinearToSRGB(); return Math.hypot(p.r - q.r, p.g - q.g, p.b - q.b); }, far = (s: string): number => Math.min(d(s, home.shirt), home.pattern === 'plain' || home.pattern === 'centre' ? 9 : d(s, home.second) * 1.3); if (far(away.shirt) > 0.55) return away; const mix = [away.second, away.trim, '#f4f4f6', '#16181d', '#f0c63c'].sort((p, q) => far(q) - far(p)), s = far(away.second) > 0.6 ? away.second : mix[0]!, c = lum(s).convertLinearToSRGB(), dark = c.r * 0.3 + c.g * 0.59 + c.b * 0.11 < 0.5; return { ...away, id: away.id + 'alt', pattern: 'plain', shirt: s, second: s, trim: away.shirt, shorts: s, socks: s, number: dark ? '#ffffff' : '#14161b' };
}
const keeperKit = (c: Club): Club => ({ ...c, id: c.id + 'gk', pattern: 'plain', shirt: '#1d9a5f', second: '#157a49', trim: '#0d1210', shorts: '#12201a', socks: '#1d9a5f', number: '#ffffff' });

interface Avatar { model: PlayerModel; anim: Animator; prev: MoveState; view: MoveState; planted: [boolean, boolean]; sweat: number; key: string; colour: string }
const copy = (s: MoveState): MoveState => ({ x: s.x, z: s.z, vx: s.vx, vz: s.vz, face: s.face, energy: s.energy });

/** Draws every simulated player: keeps models, animators and kits, and smooths 120 Hz simulation onto the display. */
export class Squad {
  readonly group = new THREE.Group(); list: Avatar[] = []; private n = 0; jumped = false;
  constructor(private asset: BodyAsset, private db: MotionDB) {}
  /** match models to the actors in the world */
  sync(w: World, club: Club, foe: Club | null = null): void {
    const rival = foe ?? rivalOf(club); this.n = w.actors.length;
    w.actors.forEach((a, i) => {
      const kit = a.keeper ? (a.team ? keeperKit(rival) : { ...keeperKit(club), id: club.id + 'gk0', shirt: '#e08a1e', second: '#b96c10', socks: '#e08a1e' }) : a.team ? rival : club, key = `${kit.id}/${a.name}/${a.number}`; let v = this.list[i];
      if (!v) { v = { model: new PlayerModel(this.asset, kit, a.name, a.number, LOOKS[(i * 5 + (a.team ? 2 : 0)) % LOOKS.length]!, i === 0 ? 2048 : 1024), anim: new Animator(this.db), prev: copy(a), view: copy(a), planted: [false, false], sweat: 0, key, colour: kit.shirt }; this.list[i] = v; this.group.add(v.model.root); }
      else if (v.key !== key) { v.model.setKit(kit, a.name, a.number); v.key = key; } v.colour = kit.shirt; v.prev = copy(a); v.view = copy(a); v.anim.teleport(a);
    });
    this.list.forEach((v, i) => { v.model.root.visible = i < this.n; });
  }
  before(w: World): void { for (let i = 0; i < this.n; i++) Object.assign(this.list[i]!.prev, copy(w.actors[i]!)); }
  after(w: World): void { for (let i = 0; i < this.n; i++) { const a = w.actors[i]!, v = this.list[i]!; if (Math.hypot(a.x - v.prev.x, a.z - v.prev.z) > 0.6) { v.prev = copy(a); v.anim.teleport(a); this.jumped = true; } } }
  private fr = new THREE.Frustum(); private pm = new THREE.Matrix4(); private sp = new THREE.Sphere(new THREE.Vector3(), 4.5);
  /** players out of shot are not drawn */
  cull(w: World, c: THREE.Camera): void { c.updateMatrixWorld(); this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); for (let i = 0; i < this.n; i++) { const v = this.list[i]!; this.sp.center.set(v.view.x, 1, v.view.z); v.model.root.visible = w.actors[i]!.active && this.fr.intersectsSphere(this.sp); } }
  update(w: World, k: number, dt: number, step: (speed: number, me: boolean) => void): void {
    for (let i = 0; i < this.n; i++) {
      const a: Actor = w.actors[i]!; if (!a.active) continue; const v = this.list[i]!, p = v.prev, o = v.view; o.x = lerp(p.x, a.x, k); o.z = lerp(p.z, a.z, k); o.vx = lerp(p.vx, a.vx, k); o.vz = lerp(p.vz, a.vz, k); o.face = p.face + angDiff(a.face, p.face) * k; o.energy = a.energy;
      v.anim.update(o, a.skill, a.move, dt, { act: a.act, tap: a.tap, ready: a.keeper || w.holder === a.id, hold: (w.holder === a.id && !a.toss) || a.down !== null }); a.swing = v.anim.swing; v.sweat += (1 - a.energy - v.sweat) * dt * 0.05; v.model.update(v.anim, o.vx, o.vz, Math.min(1, v.sweat * 1.6), dt);
      const s = Math.hypot(o.vx, o.vz); for (let f = 0; f < 2; f++) { const q = v.anim.planted[f]!; if (q && !v.planted[f] && s > 0.8) step(s, i === w.controlled); v.planted[f] = q; }
    }
  }
  /** where a held ball sits: between both hands, or in the throwing hand once the arm goes back */
  hands(i: number, a: Actor, o: THREE.Vector3): THREE.Vector3 {
    const P = this.list[i]!.anim.P, q = a.toss; o.set((P[24]! + P[36]!) / 2, (P[25]! + P[37]!) / 2, (P[26]! + P[38]!) / 2).add(this.fwd(i, 0.07)); if (!q || q.kind === 'throwin') return o; const t = q.act.t;
    if (q.kind === 'punt') { const k = Math.max(0, Math.min(1, 1 - t / 0.26)); return o.lerp(this.t.set(q.act.x, q.act.y, q.act.z), k * k); }
    const h = (q.act.foot ? 12 : 8) * 3, e = h - 3, k = 1 - Math.max(0, Math.min(1, (t - 0.3) / 0.2)); this.t.set(P[h]! - P[e]!, P[h + 1]! - P[e + 1]!, P[h + 2]! - P[e + 2]!).normalize().multiplyScalar(0.15); this.t.x += P[h]!; this.t.y += P[h + 1]!; this.t.z += P[h + 2]!; return o.lerp(this.t, k * k * (3 - 2 * k));
  }
  private t = new THREE.Vector3(); private fwd(i: number, d: number): THREE.Vector3 { const y = this.list[i]!.anim.yaw; return this.t.set(Math.sin(y) * d, 0, Math.cos(y) * d); }
  feet(i: number, o: Float32Array): void { const P = this.list[i]!.anim.P; for (let f = 0; f < 2; f++) { const j = (f ? J.toeR : J.toeL) * 3; o[f * 2] = P[j + 1]! < 0.09 ? P[j]! : 1e4; o[f * 2 + 1] = P[j + 2]! - 0.05; } }
  head(i: number, o: THREE.Vector3): THREE.Vector3 { const P = this.list[i]!.anim.P, h = J.head * 3; return o.set(P[h]!, P[h + 1]!, P[h + 2]!); }
}
