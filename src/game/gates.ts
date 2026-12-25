import * as THREE from 'three';
import type { Course } from './courses';
/** Pole pairs with a lit strip on the turf for the next gate. */
export class GateView {
  readonly group = new THREE.Group(); private t = 0; private strip: THREE.Mesh; private mats: THREE.MeshStandardMaterial[] = []; private id = '';
  constructor() { const g = new THREE.PlaneGeometry(1, 0.9); g.rotateX(-Math.PI / 2); this.strip = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#c8f542', transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); this.strip.position.y = 0.012; }
  set(c: Course | null, next = 0): void {
    if (!c) { this.group.clear(); this.id = ''; this.mats = []; return; }
    if (this.id !== c.id) {
      this.group.clear(); this.mats = []; this.id = c.id; const pole = new THREE.CylinderGeometry(0.018, 0.018, 1.6, 10), foot = new THREE.CylinderGeometry(0.05, 0.13, 0.05, 16), ball = new THREE.SphereGeometry(0.035, 12, 8);
      for (const g of c.gates) { const m = new THREE.MeshStandardMaterial({ color: '#ff5a1f', roughness: 0.45, emissive: '#c8f542', emissiveIntensity: 0 }); this.mats.push(m); for (const s of [-1, 1]) { const x = g.x + Math.cos(g.a) * s * g.w * 0.5, z = g.z - Math.sin(g.a) * s * g.w * 0.5; for (const [q, y] of [[pole, 0.8], [foot, 0.025], [ball, 1.62]] as const) { const k = new THREE.Mesh(q, m); k.position.set(x, y, z); k.castShadow = true; k.receiveShadow = true; this.group.add(k); } } }
      this.group.add(this.strip);
    }
    this.mats.forEach((m, i) => { m.color.set(i < next ? '#8b939c' : i === next ? '#c8f542' : '#ff5a1f'); m.emissiveIntensity = i === next ? 0.35 : 0; }); const g = c.gates[next]; this.strip.visible = !!g; if (g) { this.strip.position.set(g.x, 0.012, g.z); this.strip.rotation.y = g.a; this.strip.scale.set(g.w - 0.2, 1, 1); }
  }
  update(dt: number): void { this.t += dt; (this.strip.material as THREE.MeshBasicMaterial).opacity = 0.32 + 0.14 * Math.sin(this.t * 5); }
}
