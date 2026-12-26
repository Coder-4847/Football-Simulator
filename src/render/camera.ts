import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math';

export const CAMERAS = { tele: 'Tele Broadcast', broadcast: 'Broadcast', coop: 'Co-op', end: 'End to End', pro: 'Pro' } as const;
export type CamId = keyof typeof CAMERAS | 'hero';
export interface CamTarget { x: number; z: number; vx: number; vz: number; face: number }

/** Touchline cameras in the style of a TV gantry: high, long-lens, leading the play. */
export class CameraRig {
  id: CamId = 'tele'; height = 10; zoom = 10; private f = new THREE.Vector3(); private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private yaw = 0; private snap = true; private t = 0;
  /** eleven a side needs more grass in shot */ wide = 1; /** behind a dead ball, looking at goal */ behind: { x: number; z: number; yaw: number } | null = null; private wasBehind = false;
  constructor(private cam: THREE.PerspectiveCamera) {}
  set(id: CamId): void { if (id !== this.id) { this.id = id; this.snap = true; } }
  /** somebody else is holding the camera; true when they moved it */ shot: ((c: THREE.PerspectiveCamera, dt: number) => boolean) | null = null;
  cut(): void { this.snap = true; }
  /** direction that "up" on the stick means, as a world angle */
  get stickYaw(): number { if (this.behind) return this.behind.yaw; return this.id === 'end' ? Math.PI / 2 : this.id === 'pro' ? this.yaw : Math.PI; }
  update(p: CamTarget, dt: number): void {
    if (this.shot?.(this.cam, dt)) { this.snap = true; return; } this.t += dt; if (!!this.behind !== this.wasBehind) { this.wasBehind = !!this.behind; this.snap = true; }
    if (this.behind) { const b = this.behind, s = Math.sin(b.yaw), c = Math.cos(b.yaw); this.cam.position.set(b.x - s * 7.4 + c * 0.5, 2.5, b.z - c * 7.4 - s * 0.5); if (Math.abs(this.cam.fov - 32) > 1e-3) { this.cam.fov = 32; this.cam.updateProjectionMatrix(); } this.look.set(b.x + s * 9, 1, b.z + c * 9); this.cam.lookAt(this.look); return; }
    const lead = this.id === 'hero' ? 0 : 0.55, fx = clamp(p.x + p.vx * lead, -52, 52), fz = clamp(p.z + p.vz * lead * 0.7, -34, 34), k = this.snap ? 1 : damp(0.28, dt);
    this.f.x += (fx - this.f.x) * k; this.f.z += (fz - this.f.z) * k; const h = this.height / 10, z = lerp(1.35, 0.65, this.zoom / 20), P = this.pos, L = this.look; let fov = 26;
    switch (this.id) {
      case 'tele': if (this.wide > 1) { P.set(this.f.x * 0.92, 11 + 9.5 * h, this.f.z * 0.78 + 36); L.set(this.f.x, 0.4, this.f.z * 0.94 + 0.8); } else { P.set(this.f.x * 0.9, 6 + 7.5 * h, this.f.z * 0.72 + 33); L.set(this.f.x, 0.9, this.f.z - 0.4); } fov = 21.5 * z * (this.wide > 1 ? 1.24 : 1); break;
      case 'broadcast': P.set(this.f.x * 0.72, 8 + 7 * h, 54); L.set(this.f.x, 0, this.f.z * 0.85); fov = 21 * z * lerp(1, this.wide, 0.5); break;
      case 'coop': P.set(this.f.x * 0.9, 17 + 9 * h, this.f.z * 0.6 + 37); L.set(this.f.x, 0, this.f.z * 0.9 - 1); fov = 29 * z * lerp(1, this.wide, 0.4); break;
      case 'end': P.set(this.f.x - 25, 8 + 6 * h, this.f.z * 0.8); L.set(this.f.x + 3, 0.3, this.f.z * 0.95); fov = 30 * z; break;
      case 'pro': { const d = Math.atan2(Math.sin(p.face - this.yaw), Math.cos(p.face - this.yaw)); this.yaw += d * (this.snap ? 1 : damp(0.55, dt)); const s = Math.sin(this.yaw), c = Math.cos(this.yaw); P.set(p.x - s * 5.4, 1.4 + 1.1 * h, p.z - c * 5.4); L.set(p.x + s * 4, 1.1, p.z + c * 4); fov = 46 * z; break; }
      case 'hero': { const a = 0.55 + Math.sin(this.t * 0.16) * 0.42; P.set(p.x + Math.sin(a) * 4.6 - 0.8, 1.15, p.z + Math.cos(a) * 4.6); L.set(p.x - 0.78, 0.98, p.z + 0.1); fov = 31; break; }
    }
    this.cam.position.copy(P); if (Math.abs(this.cam.fov - fov) > 1e-3) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); } this.cam.lookAt(L); this.snap = false;
  }
}
