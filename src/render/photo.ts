import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { BVHShaderGLSL, FloatVertexAttributeTexture, MeshBVH, MeshBVHUniformStruct, SAH } from 'three-mesh-bvh';
import { mulberry } from '../core/math';
import { KIT } from './kit';
import { FLOOD_COL, FLOOD_POW, LU } from './light';
import { LINES, MOW, NOISE2, type Pitch } from './pitch';
import type { PlayerModel } from './player';
import type { Stadium } from './stadium';
import type { Stage } from './stage';

export interface PhotoSet { stage: Stage; stadium: Stadium; pitch: Pitch; people: PlayerModel[]; ball: THREE.Mesh | null; props: THREE.Object3D[]; mask: THREE.Texture; hairMask: THREE.Texture }
/** what a triangle is made of */
const T = { plain: 0, cloth: 1, skin: 2, ball: 3, crowd: 4, net: 5, board: 6, lamp: 7, seat: 8, glass: 9, eye: 10 } as const, KITS = 14, ROWS = 32;

/** Everything in shot as one list of triangles. */
class Soup {
  p: number[] = []; a0: number[] = []; a1: number[] = []; a2: number[] = []; idx: number[] = [];
  get n(): number { return this.p.length / 3; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, t: number, a: number, b: number, c: number, d: number, e = 0, f = 0, g = 0, h = 0): void { this.p.push(x, y, z); this.a0.push(nx, ny, nz, t); this.a1.push(a, b, c, d); this.a2.push(e, f, g, h); }
  tris(ix: ArrayLike<number> | null, n: number, o: number): void { if (ix) for (let i = 0; i < ix.length; i++) this.idx.push(o + ix[i]!); else for (let i = 0; i < n; i++) this.idx.push(o + i); }
}
const M = new THREE.Matrix4(), N3 = new THREE.Matrix3(), V = new THREE.Vector3(), N = new THREE.Vector3(), C = new THREE.Color();

/** Path traces the frozen frame: real sun, sky and floodlights, bounced light, depth of field. */
export class Photo {
  private mat: THREE.ShaderMaterial; private out: THREE.ShaderMaterial; private quad: FullScreenQuad; private rt: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]; private bvh = new MeshBVHUniformStruct(); private tex: THREE.Texture[] = []; samples = 0; private tile = 0; private tiles = 6; private burst = 1; triangles = 0; private geo: THREE.BufferGeometry;
  constructor(private s: PhotoSet, readonly w: number, readonly h: number, focus: number, aperture: number) {
    const cam = s.stage.camera, m = s.stage.mood, soup = new Soup(), params = new Float32Array(ROWS * 8 * 4); cam.updateMatrixWorld(); this.gather(soup, params); const g = (this.geo = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(soup.p), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(soup.idx), 1)); this.triangles = soup.idx.length / 3; const tree = new MeshBVH(g, { strategy: SAH, maxLeafSize: 2 } as never); this.bvh.updateFrom(tree);
    const at = (a: number[]): THREE.Texture => { const t = new FloatVertexAttributeTexture(); t.updateFrom(new THREE.BufferAttribute(new Float32Array(a), 4)); this.tex.push(t); return t; }, pt = new THREE.DataTexture(params, 8, ROWS, THREE.RGBAFormat, THREE.FloatType); pt.needsUpdate = true; this.tex.push(pt);
    const rt = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); this.rt = [rt(), rt()]; const fl = s.stage.dirs.slice(1), P = s.pitch.uniforms, sun = m.sun ? new THREE.Color(m.sunCol).multiplyScalar(m.sunPow) : new THREE.Color(0, 0, 0);
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, defines: { BVH_STACK_DEPTH: 48 }, uniforms: {
      bvh: { value: this.bvh }, uA0: { value: at(soup.a0) }, uA1: { value: at(soup.a1) }, uA2: { value: at(soup.a2) }, uPar: { value: pt }, uKits: { value: this.kits }, uMask: { value: s.mask }, uHm: { value: s.hairMask }, uArt: { value: s.stadium.art!.colour.texture }, uShape: { value: s.stadium.art!.shape.texture }, uBoard: { value: s.stadium.boardTex }, uSeat: { value: s.stadium.seatTex }, uSky: { value: s.stage.scene.background }, uTurn: { value: m.turn }, uEnv: { value: m.env }, uShow: { value: m.show }, uSunD: { value: s.stage.dirs[0]!.clone() }, uSunI: { value: sun }, uFl: { value: fl }, uFlI: { value: new THREE.Color(FLOOD_COL).multiplyScalar(m.flood * FLOOD_POW) }, uDark: LU.uDark, uWet: LU.uWet, uFogC: LU.uFogC, uFogR: LU.uFogR, uSmall: P.uSmall, uMow: P.uMow, uWorn: P.uWorn,
      uPrev: { value: null }, uN: { value: 0 }, uRes: { value: new THREE.Vector2(w, h) }, uCam: { value: cam.matrixWorld.clone() }, uProj: { value: cam.projectionMatrixInverse.clone() }, uFocus: { value: focus }, uAp: { value: aperture }, uScroll: { value: s.stadium.boardTex.offset.x } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: TRACE });
    this.out = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tMap: { value: null }, uSig: { value: 1 } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: DEVELOP }); this.quad = new FullScreenQuad(this.mat);
  }
  private kits!: THREE.DataArrayTexture;
  /** one more pass over part of the picture */
  step(dt: number): void {
    if (dt < 0.024 && this.burst < 24) this.burst++; else if (dt > 0.05 && this.burst > 1) this.burst = Math.max(1, Math.floor(this.burst / 2)); const r = this.s.stage.renderer, u = this.mat.uniforms, auto = r.autoClear; r.autoClear = false;
    for (let k = 0; k < this.burst; k++) { const [a, b] = this.rt, h = Math.ceil(this.h / this.tiles); u.uPrev!.value = a.texture; u.uN!.value = this.samples; this.quad.material = this.mat; b.scissorTest = true; b.scissor.set(0, this.tile * h, this.w, h); b.viewport.set(0, 0, this.w, this.h); r.setRenderTarget(b); this.quad.render(r); if (++this.tile >= this.tiles) { this.tile = 0; this.samples++; this.rt = [b, a]; } } r.setRenderTarget(null); r.autoClear = auto;
  }
  /** develops what has been gathered so far onto the canvas */
  show(): void { const r = this.s.stage.renderer; this.out.uniforms.tMap!.value = this.rt[0].texture; this.out.uniforms.uSig!.value = Math.min(0.5, 0.75 / Math.sqrt(Math.max(1, this.samples))); this.quad.material = this.out; r.setRenderTarget(null); this.quad.render(r); }
  dispose(): void { this.rt.forEach((t) => t.dispose()); this.tex.forEach((t) => t.dispose()); this.kits.dispose(); this.mat.dispose(); this.out.dispose(); this.quad.dispose(); this.geo.dispose(); (this.bvh as unknown as { dispose(): void }).dispose(); }

  private gather(o: Soup, par: Float32Array): void {
    const { stage, stadium, pitch, people, ball, props } = this.s, cam = stage.camera, eye = cam.position, fr = new THREE.Frustum().setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), ball3 = new THREE.Sphere(V, 1), see = (x: number, y: number, z: number, r: number): boolean => { ball3.center.set(x, y, z); ball3.radius = r; return fr.intersectsSphere(ball3); };
    // people in shot or close enough to throw a shadow into it, nearest first
    const at = (m: PlayerModel): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(m.still.bones[0]!).add(new THREE.Vector3(0, 0, 0)), list = people.filter((m) => m.root.visible).map((m) => ({ m, st: m.still, c: this.centre(m) })).filter((q) => see(q.c.x, 1, q.c.z, 5)).sort((a, b) => a.c.distanceTo(eye) - b.c.distanceTo(eye)); void at;
    const W = KIT.PX, H = Math.round(W / KIT.ASPECT), kits = new Uint8Array(Math.max(1, Math.min(KITS, list.length)) * W * H * 4), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', { willReadFrequently: true })!; list.slice(0, KITS).forEach((q, i) => { cx.drawImage(q.st.kit, 0, 0, W, H); kits.set(cx.getImageData(0, 0, W, H).data, i * W * H * 4); }); this.kits = new THREE.DataArrayTexture(kits, W, H, Math.max(1, Math.min(KITS, list.length))); this.kits.minFilter = this.kits.magFilter = THREE.LinearFilter; this.kits.needsUpdate = true;
    list.slice(0, ROWS).forEach((q, i) => this.person(o, q.st, i, par));
    if (ball?.visible) { ball.updateMatrixWorld(); const g = ball.geometry, P = g.attributes.position!, b = o.n; for (let i = 0; i < P.count; i++) { V.fromBufferAttribute(P, i); N.copy(V).normalize(); const r = N.clone(); V.applyMatrix4(ball.matrixWorld); N.transformDirection(ball.matrixWorld); o.v(V.x, V.y, V.z, N.x, N.y, N.z, T.ball, r.x, r.y, r.z, 0.4); } o.tris(g.index!.array, 0, b); }
    for (const r of [pitch.group, stadium.group, ...props]) { r.updateMatrixWorld(true); this.meshes(o, r); }
    stadium.crowd?.cards(eye, (x, y, z) => see(x, y, z, 1.6), (p, n, uv, t) => { const b = o.n; for (let i = 0; i < 4; i++) o.v(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!, n[0]!, n[1]!, n[2]!, T.crowd, t[0]!, t[1]!, t[2]!, 0.8, uv[i * 2]!, uv[i * 2 + 1]!); o.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); });
    if (eye.y < 4) this.grass(o, eye, cam.getWorldDirection(new THREE.Vector3()));
  }
  private centre(m: PlayerModel): THREE.Vector3 { const e = m.still.bones[0]!; return new THREE.Vector3(0, 0.98, 0).applyMatrix4(e); }
  /** a body in its pose, with the numbers the shader needs to colour it */
  private person(o: Soup, q: PlayerModel['still'], id: number, par: Float32Array): void {
    const l = q.look, lin = (c: string): [number, number, number] => { C.set(c); return [C.r, C.g, C.b]; }, row = id * 32, scalp = l.style === 'bald' ? 0.1 : l.style === 'buzz' ? 0.86 : l.style === 'crop' ? 0.92 : 0.97; par.set([...lin(l.skin), l.beard], row); par.set([...lin(l.hair), scalp], row + 4); par.set([...lin(q.club.trim), Math.min(id, KITS - 1)], row + 8); par.set([...lin(l.eyes), q.sweat], row + 12); par.set([q.long.r, q.long.g, q.long.b, l.sleeves ? 1 : 0], row + 16); par.set([...lin(l.gloves ?? '#ffffff'), l.gloves ? 1 : 0], row + 20); par.set(q.sleeve ? [q.sleeve.r, q.sleeve.g, q.sleeve.b, 1] : [0, 0, 0, 0], row + 24);
    const sock = lin(q.club.socks), trim = lin(q.club.trim), boot = lin(l.boots), acc = lin(l.bootAccent), hair = lin(l.hair);
    for (const [k, g] of q.parts) {
      const P = g.attributes.position!.array, Nn = g.attributes.normal!.array, U = g.attributes.uv!.array, A = g.attributes.aux!.array, I = g.attributes.skinIndex!.array, S = g.attributes.skinWeight!.array, n = P.length / 3, b0 = o.n; for (let i = 0; i < n; i++) {
        const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!, nx = Nn[i * 3]!, ny = Nn[i * 3 + 1]!, nz = Nn[i * 3 + 2]!, bd = k === 'hair' || k === 'eyes' ? 0 : l.build * 0.01 * Math.max(0, Math.min(1, (1.52 - y) / 0.08)) * Math.max(0, Math.min(1, (y - 0.07) / 0.23)), X = x + nx * bd, Y = y + ny * bd, Z = z + nz * bd; let px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0; for (let c = 0; c < 4; c++) { const w = S[i * 4 + c]!; if (!w) continue; const e = q.bones[I[i * 4 + c]!]!.elements; px += w * (e[0]! * X + e[4]! * Y + e[8]! * Z + e[12]!); py += w * (e[1]! * X + e[5]! * Y + e[9]! * Z + e[13]!); pz += w * (e[2]! * X + e[6]! * Y + e[10]! * Z + e[14]!); qx += w * (e[0]! * nx + e[4]! * ny + e[8]! * nz); qy += w * (e[1]! * nx + e[5]! * ny + e[9]! * nz); qz += w * (e[2]! * nx + e[6]! * ny + e[10]! * nz); }
        const h = 1 / (Math.hypot(qx, qy, qz) || 1), a = A[i * 4]! / 255, a1 = A[i * 4 + 1]! / 255, a2 = A[i * 4 + 2]! / 255; qx *= h; qy *= h; qz *= h;
        if (k === 'shirt' || k === 'shorts') o.v(px, py, pz, qx, qy, qz, T.cloth, x, y, z, id, a, k === 'shirt' ? a1 : a1 + 2, a2, nz); else if (k === 'skin') o.v(px, py, pz, qx, qy, qz, T.skin, x, y, z, id, U[i * 2]!, U[i * 2 + 1]!); else if (k === 'eyes') o.v(px, py, pz, qx, qy, qz, T.eye, 0, 0, 0, id, U[i * 2]!, U[i * 2 + 1]!, a);
        else { let c = sock, r = 0.9; if (k === 'socks') { if (a1 < 0.34 && a1 > 0.12) c = trim; } else if (k === 'boots') { r = 0.3; c = y < 0.014 || y > 0.108 ? acc : boot; const sw = y - 0.04 - 0.42 * (z - 0.02); if (Math.abs(sw) < 0.012 && z > 0 && z < 0.13) c = acc; } else { const f = 0.55 + 0.45 * Math.abs(Math.sin(x * 420 + z * 60) * Math.cos(y * 90)); c = [hair[0]! * f, hair[1]! * f, hair[2]! * f]; r = 0.8; } o.v(px, py, pz, qx, qy, qz, T.plain, c[0]!, c[1]!, c[2]!, r); }
      } o.tris(g.index!.array, 0, b0);
    }
  }
  private meshes(o: Soup, root: THREE.Object3D): void {
    root.traverseVisible((x) => {
      const m = x as THREE.Mesh; if (!m.isMesh || m.name === 'crowd' || m.name === 'flags' || !m.geometry || (m.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || (m as THREE.InstancedMesh).instanceMatrix?.count > 20000) return; const g = m.geometry, P = g.attributes.position!, Q = g.attributes.normal, U = g.attributes.uv, mats = Array.isArray(m.material) ? m.material : [m.material]; if (P.count === 4 && g.type === 'PlaneGeometry' && m.position.y === 0 && m.parent === this.s.pitch.group) return;
      if (m.name === 'stand' || m.name === 'seats') { const b = o.n, seat = m.name === 'seats', c = g.attributes[seat ? 'seat' : 'col']!, e = g.attributes[seat ? 'sc' : 'ex']!; for (let i = 0; i < P.count; i++) { const k = seat ? 0 : e.getZ(i); V.fromBufferAttribute(P, i); N.fromBufferAttribute(Q!, i); const t = seat ? T.seat : k === 3 ? T.board : k === 1 ? T.glass : T.plain; o.v(V.x, V.y, V.z, N.x, N.y, N.z, t, c.getX(i), c.getY(i), c.getZ(i), seat || k !== 4 ? 0.85 : 0.5, k === 3 ? e.getX(i) / 60 : e.getX(i), e.getY(i), k === 3 ? 1 : 0); } o.tris(g.index!.array, 0, b); return; }
      const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh) : null, parts = g.groups.length && mats.length > 1 ? g.groups : [{ start: 0, count: g.index ? g.index.count : P.count, materialIndex: 0 }];
      for (let k = 0; k < (inst ? inst.count : 1); k++) { if (inst) { inst.getMatrixAt(k, M); M.premultiply(m.matrixWorld); } else M.copy(m.matrixWorld); N3.getNormalMatrix(M); for (const pt of parts) {
        const mt = mats[pt.materialIndex ?? 0] as THREE.MeshStandardMaterial; if (!mt || mt.visible === false || mt.opacity === 0) continue; const net = !!mt.map && mt.transparent, led = !!mt.emissiveMap, lamp = m.name === 'lamps', see = mt.transparent && !net; if (see) continue; C.copy(mt.color ?? C.set('#fff')); if (inst?.instanceColor) { const q = new THREE.Color(); inst.getColorAt(k, q); C.multiply(q); } if (lamp) C.multiplyScalar(1.6); if (m.name === 'outside') C.multiplyScalar(1 - 0.9 * LU.uDark.value);
        const b = o.n, ix = g.index, map = new Map<number, number>(); for (let i = pt.start; i < pt.start + pt.count; i++) { const v = ix ? ix.getX(i) : i; let id = map.get(v); if (id === undefined) { id = o.n; map.set(v, id); V.fromBufferAttribute(P, v).applyMatrix4(M); if (Q) N.fromBufferAttribute(Q, v).applyMatrix3(N3).normalize(); else N.set(0, 1, 0); o.v(V.x, V.y, V.z, N.x, N.y, N.z, net ? T.net : led ? T.board : lamp ? T.lamp : T.plain, C.r, C.g, C.b, mt.roughness ?? 0.9, U ? U.getX(v) : 0, U ? U.getY(v) : 0); } o.idx.push(id); } void b; } }
    });
  }
  /** real blades where the lens can tell */
  private grass(o: Soup, eye: THREE.Vector3, d: THREE.Vector3): void {
    const r = mulberry(4), h = Math.hypot(d.x, d.z) || 1, dx = d.x / h, dz = d.z / h, n = 90000; for (let i = 0; i < n; i++) { const t = 0.35 + 8.5 * r() * r(), a = (r() - 0.5) * (1.5 * t + 1.2), x = eye.x + dx * t - dz * a, z = eye.z + dz * t + dx * a, g = r() * 6.283, H = (0.016 + 0.02 * r()) * (1 - smooth01((t - 6) / 3)), w = 0.0022, lx = (r() - 0.5) * 0.9 * H, lz = (r() - 0.5) * 0.9 * H, c = Math.cos(g) * w, s = Math.sin(g) * w; if (H < 0.004) continue; const b = o.n, k = 0.75 + 0.6 * r(), dry = r() > 0.95 ? 1 : 0; for (const [q, y] of [[-1, 0], [1, 0], [0, 1]] as const) o.v(x + c * q + lx * y, H * y, z + s * q + lz * y, -s / w, 0.7, c / w, T.plain, -1 - dry, k * (0.55 + 0.95 * y), 0, 0.55); o.idx.push(b, b + 1, b + 2); }
  }
}
const smooth01 = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

const TRACE = /* glsl */`precision highp float;precision highp int;precision highp isampler2D;precision highp usampler2D;precision highp sampler2DArray;
${BVHShaderGLSL.common_functions}${BVHShaderGLSL.bvh_struct_definitions}${BVHShaderGLSL.bvh_ray_functions}
uniform BVH bvh;uniform sampler2D uA0,uA1,uA2,uPar,uMask,uHm,uArt,uShape,uBoard,uSeat,uSky,uPrev;uniform sampler2DArray uKits;uniform float uTurn,uEnv,uShow,uDark,uWet,uWorn,uN,uFocus,uAp,uScroll;uniform vec3 uSunD,uSunI,uFl[4],uFlI,uFogC;uniform vec2 uFogR,uRes;uniform mat4 uCam,uProj;varying vec2 vUv;
float gPx=.01;${NOISE2}${LINES.replace(/fwidth\([a-z]+\)/g, 'gPx')}${MOW}
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
uint S;float rnd(){S=S*747796405u+2891336453u;uint w=((S>>((S>>28u)+4u))^S)*277803737u;w=(w>>22u)^w;return float(w)/4294967296.;}
vec3 lin(vec3 c){return mix(pow((c+.055)/1.055,vec3(2.4)),c/12.92,step(c,vec3(.04045)));}
vec3 sky(vec3 d){return min(textureLod(uSky,vec2((atan(d.z,d.x)+uTurn)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5),0.).rgb,vec3(6.));}
void basis(vec3 n,out vec3 a,out vec3 b){float s=n.z>=0.?1.:-1.,k=-1./(s+n.z),c=n.x*n.y*k;a=vec3(1.+s*n.x*n.x*k,s*c,-s*n.x);b=vec3(c,s+n.y*n.y*k,-n.y);}
vec3 cosine(vec3 n){vec3 a,b;basis(n,a,b);float r=sqrt(rnd()),t=6.2831853*rnd();return normalize(a*r*cos(t)+b*r*sin(t)+n*sqrt(max(0.,1.-r*r)));}
vec3 cone(vec3 n,float w){vec3 a,b;basis(n,a,b);float r=sqrt(rnd())*w,t=6.2831853*rnd();return normalize(n+a*r*cos(t)+b*r*sin(t));}
struct Hit{float t;vec3 n,g;vec4 a0,a1,a2;bool ground;};
float netHole(vec2 uv){vec2 p=fract(uv)*64.;float d=9.;vec2 e[7];
 e[0]=vec2(16,0);e[1]=vec2(48,0);e[2]=vec2(64,32);e[3]=vec2(48,64);e[4]=vec2(16,64);e[5]=vec2(0,32);e[6]=vec2(16,0);
 for(int i=0;i<6;i++){vec2 a=e[i],b=e[i+1]-a,q=p-a;d=min(d,length(q-b*clamp(dot(q,b)/dot(b,b),0.,1.)));}return d;}
/** nearest solid thing along a ray; holes in nets, crowd cards and seat rows are looked through */
bool scene(vec3 o,vec3 d,float far,bool any,out Hit h){
  float off=0.;h.ground=false;float tg=d.y<-1e-5?-o.y/d.y:1e9;vec3 gp=o+d*min(tg,1e5);if(tg<=1e-4||abs(gp.x)>85.||abs(gp.z)>65.)tg=1e9;
  for(int i=0;i<9;i++){uvec4 f=uvec4(0u);vec3 fn=vec3(0,1,0),bc=vec3(0);float side=1.,t=0.;vec3 p=o+d*off;bool ok=bvhIntersectFirstHit(bvh,p,d,f,fn,bc,side,t);t+=off;
    if(!ok||t>min(tg,far))break;h.a0=textureSampleBarycoord(uA0,bc,f.xyz);float ty=floor(h.a0.w+.5);
    bool solid=true;if(ty==4.||ty==5.||ty==8.){h.a2=textureSampleBarycoord(uA2,bc,f.xyz);if(ty==4.)solid=textureLod(uArt,h.a2.xy,0.).a>.45;else if(ty==5.)solid=netHole(h.a2.xy)<3.6;else{h.a1=textureSampleBarycoord(uA1,bc,f.xyz);float m=fract(h.a1.x)*h.a1.y;solid=m>1.1;if(solid){float q=fract((m-1.1)/.5);solid=min(q,1.-q)>.07;}}}
    if(solid){h.t=t;if(any)return true;h.a1=textureSampleBarycoord(uA1,bc,f.xyz);h.a2=textureSampleBarycoord(uA2,bc,f.xyz);h.g=fn*side;vec3 n=normalize(h.a0.xyz);if(ty==4.){vec4 s=textureLod(uShape,h.a2.xy,0.);vec2 q=s.xy/max(s.a,.01)*2.-1.;vec3 z=n,x=normalize(vec3(z.z,0.,-z.x));n=normalize(x*q.x+vec3(0,1,0)*q.y+z*sqrt(max(0.,1.-dot(q,q))));}
      if(dot(h.g,d)>0.)h.g=-h.g;if(ty!=4.&&dot(n,h.g)<0.)n=-n;if(dot(n,d)>-.02&&ty!=4.)n=normalize(n-d*(dot(n,d)+.02));h.n=n;return true;}
    off=t+.0012;}
  if(tg<far){h.t=tg;h.ground=true;h.n=h.g=vec3(0,1,0);return true;}return false;}
struct Mat{vec3 al,em;float ro,f0;};
Mat ground(vec3 w,vec3 V,float px){vec2 p=w.xz;gPx=px;Mat m;m.em=vec3(0.);m.f0=.03;vec2 mw=mow(p+.12*(n2(p*3.)-.5),.045);float lean=mw.x*V.z*.55+mw.y*V.x*.35+mw.x*.45+mw.y*.14;float big=fbm2(p*.09),mid=fbm2(p*.9+11.),fine=n2(p*vec2(26.,38.))*.6+n2(p*vec2(90.,130.))*.4,fd=1.-smoothstep(.012,.06,px);
  vec3 g=mix(vec3(.052,.132,.022),vec3(.082,.18,.03),clamp(.5+.36*lean+(big-.45)*.5+(mid-.45)*.35,0.,1.));g*=mix(1.,.62+.76*fine,.75*fd);g=mix(g,vec3(.17,.18,.055),smoothstep(.6,.95,mid)*.22);vec2 q=abs(p);
  float wear=smoothstep(7.,0.,length((q-vec2(49.5,0.))*vec2(1.3,1.)))*.75+smoothstep(4.,0.,length(p))*.3+smoothstep(2.2,0.,length(q-vec2(41.5,0.)))*.5+smoothstep(1.6,.0,abs(q.y-32.6))*smoothstep(46.,20.,q.x)*.45+smoothstep(26.,4.,length(p*vec2(.62,1.)))*.12;wear*=smoothstep(.3,.72,fbm2(p*1.7+5.))*(.35+1.3*uWorn);
  g=mix(g,vec3(.15,.15,.052),smoothstep(.42,.75,fbm2(p*.21+31.))*uWorn*.42);g=mix(g,mix(vec3(.17,.135,.07),vec3(.085,.062,.036),uWet),min(.85,wear*.7));float pud=uWet*smoothstep(.55,.8,fbm2(p*.33+17.)+wear*.12)*smoothstep(.35,.6,n2(p*2.1));g*=1.-.26*uWet-.22*pud;
  g=mix(g,vec3(.035,.09,.03)*(.9+.2*fine),smoothstep(4.4,4.45,max(q.x-52.5,q.y-34.)));float l=cov(p)*mix(1.,smoothstep(.12,.5,fine+.35),fd*.55);m.al=mix(g,vec3(.8,.82,.78)*(.8+.2*fine*fd),l*.94);m.ro=mix(.92,.5-.25*pud,uWet);m.f0=mix(.012,.03,uWet);return m;}
vec4 par(int c,float id){return texelFetch(uPar,ivec2(c,int(id+.5)),0);}
Mat material(inout Hit h,vec3 w,vec3 V,float px){
  Mat m;m.em=vec3(0.);m.f0=.04;m.ro=h.a1.w;m.al=h.a1.rgb;float ty=floor(h.a0.w+.5);
  if(h.ground)return ground(w,V,px);
  if(ty==0.){if(m.al.r<-.5){vec2 mw=mow(w.xz,.045);float lean=mw.x*V.z*.55+mw.y*V.x*.35+mw.x*.45+mw.y*.14;vec3 g=mix(vec3(.052,.132,.022),vec3(.082,.18,.03),clamp(.5+.36*lean,0.,1.));if(m.al.r<-1.5)g=vec3(.2,.2,.07);gPx=.004;g=mix(g*h.a1.g,vec3(.8,.82,.78)*(.6+.4*h.a1.g),cov(w.xz)*.9);m.al=g*(1.-.2*uWet);m.ro=mix(.6,.3,uWet);m.f0=.035;}return m;}
  if(ty==1.){vec3 r=h.a1.xyz;float id=h.a1.w;vec2 k=vec2(clamp(r.x/${KIT.W.toFixed(2)}+.5,.004,.996),(r.y-${KIT.Y0.toFixed(2)})/${KIT.H.toFixed(2)});bool bk=h.a2.w<0.;if(bk)k.x=1.-k.x;k.x=k.x*.5+(bk?.5:0.);vec4 tr=par(2,id),sl=par(6,id);vec3 c=lin(textureLod(uKits,vec3(k.x,1.-k.y,tr.w),0.).rgb);bool shorts=h.a2.y>1.5;float a1=shorts?h.a2.y-2.:h.a2.y;
    if(!shorts){if(sl.w>.5)c=mix(c,sl.rgb,smoothstep(.185,.2,abs(r.x)+(r.y-1.36)*.22));c=mix(c,tr.rgb,max(step(a1,.11),step(h.a2.x,.34)));float s=smoothstep(.02,.0,abs(a1-.13))+smoothstep(.03,.0,abs(h.a2.x-.38));c*=1.-.12*min(s,1.);float sw=par(3,id).w*smoothstep(.45,.75,n3(r*vec3(7.,4.,7.))+.35*smoothstep(1.1,1.4,r.y)-.2);c*=1.-.3*sw;}
    c*=1.-.28*uWet;m.al=c;m.ro=mix(.8,.45,uWet);m.f0=.03;float w0=n3(r*vec3(9.,5.,9.)+3.)*.6+n3(r*vec3(21.,9.,21.))*.4;vec3 e=vec3(.004,0.,0.);vec3 gd=vec3(n3((r+e.xyy)*vec3(9.,5.,9.)+3.),n3((r+e.yxy)*vec3(9.,5.,9.)+3.),n3((r+e.yyx)*vec3(9.,5.,9.)+3.))-n3(r*vec3(9.,5.,9.)+3.);h.n=normalize(h.n-gd*2.4*(w0*2.-1.>0.?1.:-1.));return m;}
  if(ty==2.){vec3 r=h.a1.xyz;float id=h.a1.w;vec4 tone=par(0,id),hr=par(1,id),lg=par(4,id),gl=par(5,id);vec3 mk=textureLod(uMask,h.a2.xy,0.).rgb,hm=textureLod(uHm,h.a2.xy,0.).rgb;vec3 c=tone.rgb*(.42+1.16*mk.r);c=mix(c,c*vec3(1.12,.66,.62),mk.g);float q=max(max(hm.r*.95,hm.g*hr.w),hm.b*smoothstep(0.,1.,tone.w*1.1)*.9);c=mix(c,hr.rgb,clamp(q,0.,.96));vec3 ap=vec3(abs(r.x),r.yz);float al=dot(ap-vec3(.39,1.257,.018),vec3(.503,-.481,.717));m.ro=mix(.5,.36,max(par(3,id).w*.8,uWet));if(ap.x>.17&&ap.y>.8){if(lg.w>.5&&al<.258){c=lg.rgb;m.ro=.85;}if(gl.w>.5&&al>.215&&ap.x>.42){c=al<.255?gl.rgb*.35:gl.rgb;m.ro=.8;}}m.al=c;return m;}
  if(ty==3.){vec3 o=normalize(h.a1.xyz);const float P=1.61803;float a=0.,b=0.;vec3 v[6];v[0]=vec3(0,1,P);v[1]=vec3(1,P,0);v[2]=vec3(P,0,1);v[3]=vec3(0,1,-P);v[4]=vec3(1,-P,0);v[5]=vec3(-P,0,1);for(int i=0;i<6;i++){float d=abs(dot(o,normalize(v[i])))*1.026;if(d>a){b=a;a=d;}else if(d>b)b=d;}float pa=a;vec3 u[10];u[0]=vec3(1,1,1);u[1]=vec3(1,1,-1);u[2]=vec3(1,-1,1);u[3]=vec3(-1,1,1);u[4]=vec3(0,1./P,P);u[5]=vec3(0,1./P,-P);u[6]=vec3(1./P,P,0);u[7]=vec3(1./P,-P,0);u[8]=vec3(P,0,1./P);u[9]=vec3(P,0,-1./P);for(int i=0;i<10;i++){float d=abs(dot(o,u[i]*.57735));if(d>a){b=a;a=d;}else if(d>b)b=d;}float pt=step(a-.0001,pa);vec3 c=mix(vec3(.93,.94,.95),vec3(.035,.04,.06),pt);c=mix(c,vec3(.57,.91,.055),pt*smoothstep(.978,.986,pa)*.95);c*=mix(.42,1.,smoothstep(0.,.012,a-b));m.al=c;m.ro=.35;return m;}
  if(ty==4.){vec4 c=textureLod(uArt,h.a2.xy,0.);vec3 a=c.rgb/max(c.a,.01);a*=a;float tn=textureLod(uShape,h.a2.xy,0.).b;m.al=a*mix(vec3(1.),h.a1.rgb,step(.5,tn))*.92;m.ro=.85;return m;}
  if(ty==5.){m.al=vec3(.85);m.ro=.9;return m;}
  if(ty==6.){float x=h.a2.z>.5?h.a2.x:h.a2.x+uScroll;m.em=textureLod(uBoard,vec2(x,clamp(h.a2.y,.03,.97)),0.).rgb*(.9-.3*uDark);m.al=vec3(0.);m.ro=.35;return m;}
  if(ty==7.){m.em=h.a1.rgb;m.al=vec3(.5);return m;}
  if(ty==8.){m.al=textureLod(uSeat,h.a2.xy,0.).rgb*(.72+.28*h.a1.z);m.ro=.5;return m;}
  if(ty==9.){vec2 g=vec2(fract(h.a2.x/3.2),fract(h.a2.y/3.1));float fr=step(.03,g.x)*step(g.x,.97);m.al=mix(vec3(.25),h.a1.rgb,fr);m.ro=fr>.5?.06:.7;m.em=fr*vec3(1.,.8,.55)*(.08+.4*uDark)*(.35+.65*h2(floor(vec2(h.a2.x/3.2,h.a2.y/3.1))));return m;}
  float r=length(h.a2.xy);vec3 e=vec3(.82,.79,.76)*(1.-.25*smoothstep(.5,1.,r)),ir=par(3,h.a1.w).rgb;e=mix(e,ir*(.75+.6*smoothstep(.2,.42,r))*(1.-.6*smoothstep(.39,.44,r)),smoothstep(.45,.41,r)*h.a2.z);e=mix(e,vec3(.01),smoothstep(.2,.17,r)*h.a2.z);m.al=e;m.ro=.06;return m;}
float ggx(float nh,float a){float d=nh*nh*(a*a-1.)+1.;return a*a/(3.14159*d*d);}
/** light arriving straight from a lamp or the sun */
vec3 direct(vec3 p,vec3 g,vec3 n,vec3 V,Mat m,vec3 L,vec3 I,float far){float nl=dot(n,L);if(nl<=0.||dot(g,L)<=0.)return vec3(0.);vec3 H=normalize(L+V);float a=max(m.ro*m.ro,.02),nv=max(dot(n,V),.05),F=m.f0+(1.-m.f0)*pow(1.-max(dot(V,H),0.),5.),k=a*.5,G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);vec3 f=m.al*(1.-F)*.31831+F*ggx(max(dot(n,H),0.),a)*G;Hit q;if(scene(p+g*.002,L,far,true,q))return vec3(0.);vec3 q3=f*nl*I;return q3*min(1.,5./max(5.,max(q3.r,max(q3.g,q3.b))));}
vec3 tame(vec3 c,float k){float m=max(c.r,max(c.g,c.b));return m>k?c*k/m:c;}
vec3 trace(vec3 o,vec3 d){
  vec3 T=vec3(1.),R=vec3(0.);float fogK=0.;for(int b=0;b<5;b++){Hit h;if(!scene(o,d,1e4,false,h)){vec3 e=T*sky(d)*(b==0?uShow:uEnv);R+=b==0?e:tame(e,1.6);break;}vec3 p=o+d*h.t,V=-d;Mat m=material(h,p,V,b==0?max(.0015,h.t*uProj[1][1]*2./uRes.y*(h.ground?1./max(.08,-d.y):1.)*.6):.05);
    if(b==0){fogK=smoothstep(uFogR.x,uFogR.y,h.t);}R+=b==0?m.em:tame(T*m.em,1.6);float on=smoothstep(60.,54.,abs(p.x))*smoothstep(43.,38.,abs(p.z));
    if(dot(uSunI,vec3(1.))>0.){vec3 e=T*direct(p,h.g,h.n,V,m,cone(uSunD,.009),uSunI,1e4);R+=b==0?e:tame(e,1.2);};if(uFlI.g>0.){int i=int(rnd()*3.999);vec3 e=T*direct(p,h.g,h.n,V,m,cone(uFl[i],.035),uFlI*4.*mix(.05,1.,on),24.);R+=b==0?e:tame(e,1.2);}
    R+=T*m.al*uDark*vec3(.10,.103,.112)*(1.-on)*(.75+.35*h.n.y);
    float a=m.ro*m.ro,F=m.f0+(1.-m.f0)*pow(1.-max(dot(h.n,V),0.),5.)*(1.-m.ro*.8),pS=clamp(F*2.,.04,.6);
    if(rnd()<pS){T*=F/pS;d=cone(reflect(d,h.n),a*1.2);if(dot(d,h.g)<=0.)break;}else{T*=m.al*(1.-F)/(1.-pS);d=cosine(h.n);if(dot(d,h.g)<=0.)d=normalize(d-2.*dot(d,h.g)*h.g);}
    o=p+h.g*.0015;if(b>1){float q=min(.95,max(T.r,max(T.g,T.b)));if(rnd()>q)break;T/=q;}}
  return mix(min(R,vec3(12.)),uFogC,fogK);}
void main(){ivec2 px=ivec2(gl_FragCoord.xy);S=uint(px.x)*1973u+uint(px.y)*9277u+uint(uN)*26699u+1u;rnd();S^=uint(uN)*7919u;rnd();
  vec2 j=vec2(rnd(),rnd())+vec2(rnd(),rnd())-1.;vec2 u=(vec2(px)+.5+j*.7)/uRes*2.-1.;vec4 q=uProj*vec4(u,1.,1.);vec3 dc=normalize(q.xyz/q.w);vec3 f=dc*(uFocus/-dc.z);float r=sqrt(rnd())*uAp,t=6.2831853*rnd();vec3 l=vec3(r*cos(t),r*sin(t),0.);vec3 o=(uCam*vec4(l,1.)).xyz,d=normalize((uCam*vec4(f-l,0.)).xyz);
  vec3 c=trace(o,d);if(any(isnan(c))||any(isinf(c)))c=vec3(0.);vec3 b=texelFetch(uPrev,px,0).rgb;gl_FragColor=vec4(mix(b,c,1./(uN+1.)),1.);}`;
const DEVELOP = /* glsl */`uniform sampler2D tMap;uniform float uSig;varying vec2 vUv;
vec3 fit(vec3 v){return (v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);}
vec3 px(ivec2 q){return texelFetch(tMap,clamp(q,ivec2(0),textureSize(tMap,0)-1),0).rgb;}vec3 sq(vec3 c){return c/(.25+max(c.r,max(c.g,c.b)));}
void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec3 c=px(q),lo=vec3(1e6),hi=vec3(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){if(x==0&&y==0)continue;vec3 e=px(q+ivec2(x,y));lo=min(lo,e);hi=max(hi,e);}c=clamp(c,lo,hi);
vec3 m=sq(c),a=c;float w=1.,k=1./(uSig*uSig);for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){if(x==0&&y==0)continue;vec3 e=px(q+ivec2(x,y)),d=sq(e)-m;float g=exp(-dot(d,d)*k-float(x*x+y*y)*.22);a+=e*g;w+=g;}c=a/w/.6;
c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=fit(c);c=clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);
c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));float l=dot(c,vec3(.299,.587,.114));c=l+(c-l)*1.05;c=(c-.5)*1.06+.5;float d=distance(vUv,vec2(.5));c*=mix(1.,smoothstep(.8,.32*.799,d*(.32+.32)),.6);gl_FragColor=vec4(clamp(c,0.,1.),1.);}`;
