import * as THREE from 'three';
import { arena } from './light';
import { R, type Ball } from '../sim/ball';

/** The match ball: 32 stitched panels drawn in the shader, spinning exactly as the physics says. */
export class BallView {
  readonly mesh: THREE.Mesh; private q = new THREE.Quaternion(); private w = new THREE.Vector3(); private ua = { value: new THREE.Color('#c8f542') };
  constructor() {
    const P = (1 + Math.sqrt(5)) / 2, n = 1 / Math.hypot(1, P), v: string[] = [], f: string[] = [], i = 1 / P, m = 1 / Math.sqrt(3);
    for (const [a, b, c] of [[0, 1, P], [1, P, 0], [P, 0, 1], [0, 1, -P], [1, -P, 0], [-P, 0, 1]] as const) v.push(`vec3(${(a * n).toFixed(5)},${(b * n).toFixed(5)},${(c * n).toFixed(5)})`);
    for (const [a, b, c] of [[1, 1, 1], [1, 1, -1], [1, -1, 1], [-1, 1, 1], [0, i, P], [0, i, -P], [i, P, 0], [i, -P, 0], [P, 0, i], [P, 0, -i]] as const) f.push(`vec3(${(a * m).toFixed(5)},${(b * m).toFixed(5)},${(c * m).toFixed(5)})`);
    const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4 });
    mat.onBeforeCompile = (s): void => {
      s.uniforms.uAcc = this.ua; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
      const near = (l: string[], amp: string): string => l.map((x) => `{float d=abs(dot(o,${x}))*${amp};if(d>a){b=a;a=d;}else if(d>b)b=d;}`).join('');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;uniform vec3 uAcc;').replace('#include <color_fragment>', `#include <color_fragment>
        vec3 o=normalize(vO);float a=0.,b=0.;${near(v, '1.026')}float pa=a;${near(f, '1.')}float pent=step(a-.0001,pa);float seam=smoothstep(.0,.012,a-b);float px=length(fwidth(o))*.5;seam=mix(seam,1.,clamp(px*9.,0.,1.));
        float ring=smoothstep(.985,.975,a)*(1.-pent);vec3 c=mix(vec3(.93,.94,.95),vec3(.035,.04,.06),pent);c=mix(c,uAcc,pent*smoothstep(.978,.986,pa)*.95);c*=mix(.94,1.,ring);c*=mix(.42,1.,seam);diffuseColor.rgb=c;`);
    };
    arena(mat); this.mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true;
  }
  accent(c: string): void { this.ua.value.set(c); }
  update(b: Ball, x: number, y: number, z: number, dt: number): void {
    const m = this.mesh; m.position.set(x, y, z); const w = Math.hypot(b.wx, b.wy, b.wz); if (w > 0.01) { this.w.set(b.wx / w, b.wy / w, b.wz / w); this.q.setFromAxisAngle(this.w, Math.min(w * dt, 1.2)); m.quaternion.premultiply(this.q).normalize(); }
  }
}
