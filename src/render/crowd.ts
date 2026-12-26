import * as THREE from 'three';
import { fk, newPose, NJ } from '../anim/motion';
import { mulberry } from '../core/math';
import { lookOf } from '../game/looks';
import { BLOCK, gapAt, ruler, SEAT, strips, type Arena, type Track } from './arena';
import { LU } from './light';
import { BAKED_GLSL, bakedUniforms } from './baked';
import { headParts, type BodyAsset } from './player';

/** Spectators are photographed once from the players' own body at load time, then drawn as cards: people, poses and three angles. */
const FW = 64, FH = 112, LOOKS = 10, POSES = 5, YAWS = 3, COLS = POSES * YAWS, WIDE = 1.3, TALL = 2.275;
const turn = (q: Float32Array, j: number, x: number, y: number, z: number): void => { const e = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)); q.set([e.x, e.y, e.z, e.w], j * 4); };
/** arms: at rest, folded, clapping, one fist up, both up */
function poseOf(q: Float32Array, p: number, r: () => number): void {
  for (let j = 0; j < NJ; j++) q.set([0, 0, 0, 1], j * 4); turn(q, 4, 0.05 + r() * 0.1, (r() - 0.5) * 0.5, 0); const both = (f: (s: number, a: number, e: number) => void): void => { f(1, 6, 7); f(-1, 10, 11); };
  if (p === 0) both((s, a, e) => { turn(q, a, -0.35, 0, -0.55 * s); turn(q, e, -0.9, -0.5 * s, 0); }); else if (p === 1) both((s, a, e) => { turn(q, a, -0.45, 0, -0.62 * s); turn(q, e, -0.9, -1.35 * s, 0); }); else if (p === 2) both((s, a, e) => { turn(q, a, -0.95, 0, -0.42 * s); turn(q, e, -0.75, -0.95 * s, 0); }); else if (p === 3) { turn(q, 6, 0, 0, 1.95); turn(q, 7, -0.2, 0, 0.35); turn(q, 10, -0.4, 0, 0.6); turn(q, 11, -1, 0.6, 0); } else both((s, a, e) => { turn(q, a, 0, 0, (1.85 + 0.25 * r()) * s); turn(q, e, 0, 0, 0.3 * s); });
}
export class CrowdArt {
  readonly colour: THREE.WebGLRenderTarget; readonly shape: THREE.WebGLRenderTarget;
  constructor(gl: THREE.WebGLRenderer, a: BodyAsset) {
    const rt = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(FW * COLS, FH * LOOKS, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4, depthBuffer: true, anisotropy: 4 }); this.colour = rt(); this.shape = rt();
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-WIDE / 2, WIDE / 2, TALL - 0.02, -0.02, 0.1, 10); cam.position.set(0, 0, 5); const bones: THREE.Bone[] = [], inv: THREE.Matrix4[] = []; for (let j = 0; j < NJ; j++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; bones.push(b); const r = a.sk.rest[j]!; inv.push(new THREE.Matrix4().makeTranslation(-r[0]!, -r[1]!, -r[2]!)); } const skel = new THREE.Skeleton(bones, inv);
    const U = { uC: { value: new THREE.Color() }, uH: { value: new THREE.Color() }, uM: { value: a.mask }, uB: { value: a.hairMask }, uKind: { value: 0 }, uPass: { value: 0 }, uBeard: { value: 0 } };
    const mat = (kind: number, c: string, hair: string, beard = 0): THREE.ShaderMaterial => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, uKind: { value: kind }, uC: { value: new THREE.Color(c) }, uH: { value: new THREE.Color(hair) }, uBeard: { value: beard } },
      vertexShader: `#include <common>\n#include <skinning_pars_vertex>\nvarying vec3 vN,vR;varying vec2 vU;void main(){vU=uv;vR=position;vec3 objectNormal=normal;vec3 transformed=position;#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <skinning_vertex>\nvN=normalize(mat3(modelViewMatrix)*objectNormal);gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.);}`.replace(/(#include <[a-z_]+>)/g, '\n$1\n'),
      fragmentShader: `uniform vec3 uC,uH;uniform sampler2D uM,uB;uniform float uKind,uPass,uBeard;varying vec3 vN,vR;varying vec2 vU;void main(){vec3 c=uC;float tint=0.;vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.);
        if(uKind<.5){vec3 m=texture2D(uM,vU).rgb,h=texture2D(uB,vU).rgb;c=uC*(.42+1.16*m.r);c=mix(c,c*vec3(1.12,.66,.62),m.g);c=mix(c,uH,max(max(h.r,h.g),h.b*uBeard)*.9);if(vR.y<1.)c=vec3(.03,.035,.05);else if(abs(vR.x)>.2&&abs(vR.x)<.5&&vR.y<1.5){c=vec3(1.);tint=1.;}}else if(uKind<1.5){c=vec3(1.);tint=1.;c*=.86+.14*smoothstep(-.2,.6,n.y);}
        gl_FragColor=uPass<.5?vec4(sqrt(c),1.):vec4(n.xy*.5+.5,tint,1.);}` });
    const pose = newPose(), P = new Float32Array(NJ * 3), G = new Float32Array(NJ * 4), one = new THREE.Vector3(1, 1, 1), was = gl.getRenderTarget(), auto = gl.autoClear, cc = gl.getClearColor(new THREE.Color()), ca = gl.getClearAlpha(); gl.autoClear = false; gl.setClearColor(0x000000, 0); for (const t of [this.colour, this.shape]) { gl.setRenderTarget(t); gl.clear(); }
    for (let l = 0; l < LOOKS; l++) {
      const k = lookOf('fans', `f${l}`, l * 7 + 3), g = headParts(a, k), r = mulberry(l + 5), root = new THREE.Group(); scene.clear(); scene.add(root); const parts: Array<[THREE.BufferGeometry, THREE.ShaderMaterial]> = [[g.skin, mat(0, k.skin, k.hair, k.beard)], [g.eyes, mat(2, '#22160f', k.hair)], [a.geo.shirt, mat(1, '#fff', k.hair)], [a.geo.shorts, mat(2, '#10131a', k.hair)], [a.geo.socks, mat(2, '#10131a', k.hair)], [a.geo.boots, mat(2, '#1b1b1d', k.hair)]]; if (g.hair) parts.push([g.hair, mat(2, k.hair, k.hair)]);
      for (const [q, m] of parts) { const s = new THREE.SkinnedMesh(q, m); s.bind(skel, new THREE.Matrix4()); s.frustumCulled = false; root.add(s); }
      for (let p = 0; p < POSES; p++) { poseOf(pose.q, p, r); const h = a.sk.rest[0]!; pose.hip.set(h); fk(a.sk, pose, P, G); bones.forEach((b, j) => b.matrixWorld.compose(new THREE.Vector3(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]), new THREE.Quaternion(G[j * 4], G[j * 4 + 1], G[j * 4 + 2], G[j * 4 + 3]), one)); skel.update();
        for (let y = 0; y < YAWS; y++) { root.rotation.y = (y - 1) * 0.87; const vx = (p * YAWS + y) * FW, vy = l * FH; for (const [t, ps] of [[this.colour, 0], [this.shape, 1]] as const) { for (const [, m] of parts) m.uniforms.uPass!.value = ps; t.viewport.set(vx, vy, FW, FH); t.scissor.set(vx, vy, FW, FH); t.scissorTest = true; gl.setRenderTarget(t); gl.render(scene, cam); } } }
      for (const [, m] of parts) m.dispose(); g.skin.dispose(); g.eyes.dispose(); g.hair?.dispose();
    }
    for (const t of [this.colour, this.shape]) { t.scissorTest = false; t.viewport.set(0, 0, t.width, t.height); } gl.setRenderTarget(was); gl.autoClear = auto; gl.setClearColor(cc, ca);
  }
}

interface Chunk { mesh: THREE.Mesh; tint: THREE.InstancedBufferAttribute; seeds: Float32Array; side: Float32Array; n: number }
/** everybody in the seats: about as many people as the ground holds */
export class Crowd {
  readonly low = new THREE.Group(); readonly high = new THREE.Group(); private chunks: Chunk[] = []; people = 0; private u = { uCheer: { value: new THREE.Vector2() }, uShow: { value: 1 } }; private mat: THREE.ShaderMaterial; private goal: [number, number] = [0, 0];
  constructor(art: CrowdArt, A: Arena, tr: Track, bake: { stands: THREE.Texture; suns: THREE.Texture }, share: number) {
    const card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), H = strips(A).H, r = mulberry(31), bins = new Map<string, number[][]>();
    A.tiers.forEach((t, ti) => {
      const m = ruler(tr, t), v0 = strips(A).list.find((q) => q.kind === 'tier' && q.i === ti)!.v0; for (const [s0, s1] of tr.spans(t.side, t.inset)) for (let row = 0; row < t.rows; row++) {
        const off = t.off + row * t.tread + 0.34, y = t.y + row * t.rise; let s = s0 + 0.25; while (s < s1 - 0.2) {
          const w = 1 + tr.at(s, 0).k * off, step = (t.terrace ? 0.46 + 0.2 * r() : SEAT) / w, blk = m(s) / BLOCK, f = blk - Math.floor(blk), here = s; s += step; if (f * BLOCK < 1.15 || gapAt(t, tr, here, row)) continue;
          // the visitors sit together in one corner; a thin line of empty seats keeps them apart
          const u = here / tr.L, away = u > 0.29 && u < 0.36 && A.id !== 'harbour' ? 1 : A.id === 'harbour' && t.side === 'W' ? 1 : 0; if (!away && u > 0.281 && u < 0.369 && A.id !== 'harbour') continue; if (r() > A.fill * (0.93 + 0.09 * Math.sin(blk * 1.7 + ti)) || r() > share) continue;
          const p = tr.at(here, off), hi = t.y > 9 && tr.near(here), key = `${hi ? 'h' : 'l'}${ti}/${Math.floor(u * 12)}`; let b = bins.get(key); if (!b) bins.set(key, (b = [])); b.push([p.x + (r() - 0.5) * 0.06, y, p.z + (r() - 0.5) * 0.06, u, (v0 + 0.5 + ((row + 0.5) / t.rows) * 15) / H, r(), away, t.terrace ? 1 : 0, Math.atan2(-p.nx, -p.nz)]);
        }
      }
    });
    this.mat = new THREE.ShaderMaterial({ uniforms: { ...bakedUniforms(bake), ...this.u, uArt: { value: art.colour.texture }, uShape: { value: art.shape.texture } }, side: THREE.DoubleSide,
      vertexShader: /* glsl */`attribute vec4 iP;attribute vec4 iL;attribute vec4 iT;attribute vec2 iF;uniform float uTime;uniform vec2 uCheer;varying vec2 vU,vL;varying vec3 vT,vW;varying float vA,vS;varying float vFog;
        void main(){float sd=iP.w,ch=iL.w>.5?uCheer.y:uCheer.x;vec3 to=cameraPosition-iP.xyz;float cy=atan(to.x,to.z);float rel=mod(cy-iF.x+9.42478,6.28318)-3.14159;
          float yaw=clamp(floor(-rel/.87+.5),-1.,1.);float up=step(sd*.93+.05,ch),t=uTime*(1.1+.5*fract(sd*17.));float slow=floor(uTime*.11+sd*13.);float idle=fract(sd*7.13+slow*.37);
          float pose=idle<.62?0.:idle<.9?1.:2.;if(up>.5){float q=fract(sd*31.+floor(uTime*.7+sd*5.)*.41);pose=q<.55?4.:q<.75?3.:2.;}float look=floor(fract(sd*91.7)*${LOOKS}.);
          float stand=max(up,iF.y);float hop=up*abs(sin(t*5.2+sd*40.))*.16*ch;float big=.93+.12*fract(sd*53.);
          vec3 R=normalize(vec3(to.z,0.,-to.x));vec3 w=iP.xyz+R*position.x*${WIDE}*big+vec3(0.,position.y*${TALL}*big-.52*(1.-stand)+hop+.012*sin(t*1.3+sd*50.),0.);w.x+=.02*sin(t+sd*60.);
          vU=vec2((pose*${YAWS}.+yaw+1.+clamp(uv.x,.012,.988))/${COLS}.,(look+clamp(uv.y,.006,.994))/${LOOKS}.);vL=iL.xy;vT=iT.rgb;vW=w;vA=cy;vS=sd;vec4 mv=viewMatrix*vec4(w,1.);vFog=-mv.z;gl_Position=projectionMatrix*mv;}`,
      fragmentShader: /* glsl */`uniform sampler2D uArt,uShape;varying vec2 vU,vL;varying vec3 vT,vW;varying float vA,vS;${BAKED_GLSL}
        void main(){vec4 c=texture2D(uArt,vU);if(c.a<.45)discard;vec3 al=c.rgb/c.a;al*=al;vec4 sh=texture2D(uShape,vU);sh/=max(sh.a,.01);vec2 q=sh.xy*2.-1.;vec3 n=vec3(q,sqrt(max(0.,1.-dot(q,q))));float s=sin(vA),k=cos(vA);n=vec3(n.x*k+n.z*s,n.y,-n.x*s+n.z*k);
          al=mix(al,al*vT,step(.5,sh.b));vec3 L=baked(vL,n);float fl=step(.99985,fract(sin(vS*91.+floor(uTime*3.+vS*20.))*4375.85))*uDark;gl_FragColor=vec4(al*L*.92+fl*vec3(1.6,1.7,2.)*smoothstep(.55,.75,c.g),1.);fogged();}` });
    for (const [key, l] of bins) {
      const n = l.length, g = new THREE.InstancedBufferGeometry(), P = new Float32Array(n * 4), L = new Float32Array(n * 4), T = new Uint8Array(n * 4), F = new Float32Array(n * 2), box = new THREE.Box3(), v = new THREE.Vector3(); l.forEach((q, i) => { P.set([q[0]!, q[1]!, q[2]!, q[5]!], i * 4); L.set([q[3]!, q[4]!, 0, q[6]!], i * 4); F.set([q[8]!, q[7]!], i * 2); box.expandByPoint(v.set(q[0]!, q[1]!, q[2]!)); });
      g.index = card.index; g.setAttribute('position', card.attributes.position!); g.setAttribute('uv', card.attributes.uv!); g.setAttribute('iP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('iL', new THREE.InstancedBufferAttribute(L, 4)); const tint = new THREE.InstancedBufferAttribute(T, 4, true); g.setAttribute('iT', tint); g.setAttribute('iF', new THREE.InstancedBufferAttribute(F, 2)); g.instanceCount = n; g.boundingSphere = box.expandByScalar(2).getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, this.mat); mesh.name = 'crowd'; (key[0] === 'h' ? this.high : this.low).add(mesh); this.chunks.push({ mesh, tint, seeds: Float32Array.from(l, (q) => q[5]!), side: Float32Array.from(l, (q) => q[6]!), n }); this.people += n;
    }
  }
  /** club colours for the regulars, everyday clothes for the rest */
  dress(home: { shirt: string; second: string; trim: string }, away: { shirt: string; second: string; trim: string }): void {
    const c = (h: string): number[] => { const k = new THREE.Color(h); return [k.r, k.g, k.b]; }, sets = [home, away].map((k) => [c(k.shirt), c(k.shirt), c(k.second), c(k.trim)]), plain = ['#15171c', '#1e2430', '#3a3f49', '#5b616b', '#8b9097', '#a3a7ad', '#27364f', '#4a3a2c', '#5a2327', '#2f4436', '#7d7363', '#101114'].map(c);
    for (const k of this.chunks) { const T = k.tint.array as Uint8Array; for (let i = 0; i < k.n; i++) { const q = (k.seeds[i]! * 977) % 1, z = (k.seeds[i]! * 3571) % 1, fan = q < (k.side[i] ? 0.8 : 0.6), l = fan ? sets[k.side[i]!]! : plain, col = l[Math.floor(z * l.length)]!, d = 0.55 + 0.33 * ((k.seeds[i]! * 131) % 1); T.set([Math.min(255, col[0]! * d * 235 + 4), Math.min(255, col[1]! * d * 235 + 4), Math.min(255, col[2]! * d * 235 + 4), 255], i * 4); } k.tint.needsUpdate = true; }
  }
  /** the same people as plain triangles, for the photo renderer */
  cards(eye: THREE.Vector3, see: (x: number, y: number, z: number) => boolean, add: (p: number[], n: number[], uv: number[], tint: number[]) => void): void {
    const fr = (x: number): number => x - Math.floor(x), T = LU.uTime.value, ch = this.u.uCheer.value; for (const c of this.chunks) { if (!c.mesh.parent?.visible) continue; const g = c.mesh.geometry, P = g.attributes.iP!.array, F = g.attributes.iF!.array, C = c.tint.array; for (let i = 0; i < c.n; i++) {
      const x = P[i * 4]!, y = P[i * 4 + 1]!, z = P[i * 4 + 2]!, sd = P[i * 4 + 3]!; if (!see(x, y + 0.8, z)) continue; const k = c.side[i] ? ch.y : ch.x, dx = eye.x - x, dz = eye.z - z, l = Math.hypot(dx, dz) || 1, cy = Math.atan2(dx, dz), rel = ((((cy - F[i * 2]! + 9.42478) % 6.28318) + 6.28318) % 6.28318) - 3.14159, yaw = Math.max(-1, Math.min(1, Math.floor(-rel / 0.87 + 0.5))), up = sd * 0.93 + 0.05 <= k, idle = fr(sd * 7.13 + Math.floor(T * 0.11 + sd * 13) * 0.37); let pose = idle < 0.62 ? 0 : idle < 0.9 ? 1 : 2; if (up) { const q = fr(sd * 31 + Math.floor(T * 0.7 + sd * 5) * 0.41); pose = q < 0.55 ? 4 : q < 0.75 ? 3 : 2; }
      const look = Math.floor(fr(sd * 91.7) * LOOKS), big = 0.93 + 0.12 * fr(sd * 53), st = up || F[i * 2 + 1]! > 0.5 ? 1 : 0, y0 = y - 0.52 * (1 - st) + (up ? Math.abs(Math.sin(T * 5.2 + sd * 40)) * 0.16 * k : 0), hw = (WIDE * big) / 2, h = TALL * big, rx = (dz / l) * hw, rz = (-dx / l) * hw, u0 = (pose * YAWS + yaw + 1 + 0.012) / COLS, u1 = (pose * YAWS + yaw + 1.988) / COLS, v0 = (look + 0.006) / LOOKS, v1 = (look + 0.994) / LOOKS;
      add([x - rx, y0, z - rz, x + rx, y0, z + rz, x + rx, y0 + h, z + rz, x - rx, y0 + h, z - rz], [dx / l, 0, dz / l], [u0, v0, u1, v0, u1, v1, u0, v1], [C[i * 4]! / 255, C[i * 4 + 1]! / 255, C[i * 4 + 2]! / 255]); } }
  }
  /** noise from a side: 0 quiet, 1 a goal */
  cheer(side: 0 | 1, k: number): void { this.goal[side] = Math.max(this.goal[side], k); }
  update(dt: number): void { for (const i of [0, 1] as const) { const v = this.u.uCheer.value, t = Math.min(1, this.goal[i]); if (i) v.y += (t - v.y) * Math.min(1, dt * 5); else v.x += (t - v.x) * Math.min(1, dt * 5); this.goal[i] = Math.max(0.03, this.goal[i] - dt * (this.goal[i] > 0.6 ? 0.075 : 0.11)); } }
  dispose(): void { for (const c of this.chunks) c.mesh.geometry.dispose(); this.mat.dispose(); }
}
