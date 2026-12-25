import * as THREE from 'three';
import { KIT, kitCanvas } from './kit';
import type { Club } from '../game/clubs';
import { makeSkeleton, NJ, type Skeleton } from '../anim/motion';
import type { Animator } from '../anim/animator';

type Part = 'skin' | 'eyes' | 'hair' | 'shirt' | 'shorts' | 'socks' | 'boots';
export interface BodyAsset { sk: Skeleton; geo: Record<Part, THREE.BufferGeometry>; mask: THREE.Texture }
export interface Look { skin: string; hair: string; boots: string; bootAccent: string }

export function parseBody(buf: ArrayBuffer, mask: THREE.Texture): BodyAsset {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = 4 + n, geo = {} as Record<Part, THREE.BufferGeometry>;
  for (const [k, p] of Object.entries(h.parts) as Array<[Part, Record<string, number>]>) {
    const g = new THREE.BufferGeometry(), c = p.n!, f = (k2: string, s: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(buf, o + p[k2]!, c * s), s);
    g.setAttribute('position', f('pos', 3)); g.setAttribute('normal', f('nor', 3)); g.setAttribute('uv', f('uv', 2)); g.setAttribute('skinWeight', f('sw', 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, o + p.si!, c * 4), 4)); g.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(buf, o + p.aux!, c * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, o + p.idx!, p.t! * 3), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2); geo[k] = g;
  }
  return { sk: makeSkeleton(h.rest, h.parents), geo, mask };
}

const NOISE = /* glsl */`
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 bump(vec3 N,vec3 vp,float h,float s){vec3 dx=dFdx(vp),dy=dFdy(vp);float a=dFdx(h),b=dFdy(h);vec3 r1=cross(dy,N),r2=cross(N,dx);float d=dot(dx,r1);vec3 g=sign(d)*(a*r1+b*r2);return normalize(abs(d)*N-s*g);}
`;
type Uni = Record<string, THREE.IUniform>;
function patch(m: THREE.MeshPhysicalMaterial, u: Uni, frag: { color: string; normal?: string; rough?: string }, vert = ''): void {
  m.onBeforeCompile = (s): void => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aux;varying vec4 vAux;varying vec3 vRest,vRestN;varying vec2 vUv0;uniform vec3 uFlow;uniform float uTime;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvAux=aux;vRest=position;vRestN=normal;vUv0=uv;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${vert}`);
    const decl = Object.keys(u).filter((k) => k !== 'uFlow' && k !== 'uTime').map((k) => { const v = u[k]!.value; return `uniform ${v instanceof THREE.Color || v instanceof THREE.Vector3 ? 'vec3' : v instanceof THREE.Texture ? 'sampler2D' : 'float'} ${k};`; }).join('');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vAux;varying vec3 vRest,vRestN;varying vec2 vUv0;${decl}${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${frag.color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${frag.rough ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${frag.normal ?? ''}`);
  };
  m.customProgramCacheKey = (): string => frag.color + vert;
}
const FLUTTER = (amt: string): string => /* glsl */`{float l=${amt};float w=sin(uTime*23.+position.y*31.+position.x*17.)*.5+sin(uTime*37.+position.x*41.)*.35;transformed+=uFlow*l*(1.+.35*w)+normalize(objectNormal)*l*length(uFlow)*w*.35;}`;

/** A complete rendered footballer driven by an Animator. */
export class PlayerModel {
  readonly root = new THREE.Group(); private bones: THREE.Bone[] = []; private skel: THREE.Skeleton;
  private flow = new THREE.Vector3(); private uFlow = { value: this.flow }; private uTime = { value: 0 }; private kitTex: THREE.CanvasTexture; private rest: number[][];
  private uTrim = { value: new THREE.Color() }; private uSock = { value: new THREE.Color() }; private uSleeve = { value: new THREE.Color() }; private uHasSleeve = { value: 0 }; private uSweat = { value: 0 };
  private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);

  constructor(a: BodyAsset, club: Club, name: string, number: number, look: Look, private px = 2048) {
    this.rest = a.sk.rest; const inv: THREE.Matrix4[] = [];
    for (let j = 0; j < NJ; j++) { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; this.bones.push(b); const r = this.rest[j]!; inv.push(new THREE.Matrix4().makeTranslation(-r[0]!, -r[1]!, -r[2]!)); }
    this.skel = new THREE.Skeleton(this.bones, inv);
    this.kitTex = new THREE.CanvasTexture(document.createElement('canvas')); this.setKit(club, name, number);
    const base: Uni = { uFlow: this.uFlow, uTime: this.uTime }, C = (c: string): { value: THREE.Color } => ({ value: new THREE.Color(c) });
    const kitUni: Uni = { ...base, uKit: { value: this.kitTex }, uTrim: this.uTrim, uSleeve: this.uSleeve, uHasSleeve: this.uHasSleeve, uSweat: this.uSweat };
    const sample = /* glsl */`vec2 k=vec2(clamp(vRest.x/${KIT.W.toFixed(2)}+.5,.004,.996),vRest.y/${KIT.H.toFixed(2)});vec2 dx=dFdx(k)*vec2(.5,1.),dy=dFdy(k)*vec2(.5,1.);bool bk=vRestN.z<0.;if(bk)k.x=1.-k.x;k.x=k.x*.5+(bk?.5:0.);vec3 kc=textureGrad(uKit,k,dx,dy).rgb;`;
    const cloth = (scale: string): string => /* glsl */`{float w=n3(vRest*vec3(9.,5.,9.)+3.)*.6+n3(vRest*vec3(21.,9.,21.)+vAux.xyz)*.4;float r1=1.-abs(w*2.-1.);normal=bump(normal,-vViewPosition,r1*${scale},1.);float d=length(vViewPosition);if(d<7.){vec2 t=vRest.xy*900.;normal=bump(normal,-vViewPosition,sin(t.x)*sin(t.y)*.00012*smoothstep(7.,2.,d),1.);}}`;
    const mat = (p: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial => new THREE.MeshPhysicalMaterial({ roughness: 0.7, metalness: 0, ...p });
    const cl = { roughness: 0.78, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffffff').multiplyScalar(0.25), side: THREE.DoubleSide };
    const shirt = mat(cl); patch(shirt, kitUni, {
      color: sample + /* glsl */`if(uHasSleeve>.5){float ar=smoothstep(.185,.2,abs(vRest.x)+(vRest.y-1.36)*.22);kc=mix(kc,uSleeve,ar);}
        float cu=step(vAux.y,.11),co=step(vAux.x,.34);kc=mix(kc,uTrim,max(cu,co));float sew=smoothstep(.02,.0,abs(vAux.y-.13))+smoothstep(.03,.0,abs(vAux.x-.38))+smoothstep(.05,.0,abs(vAux.z-.25));kc*=1.-.12*min(sew,1.);
        float sw=uSweat*smoothstep(.45,.75,n3(vRest*vec3(7.,4.,7.))+.35*smoothstep(1.1,1.4,vRest.y)-.2);kc*=1.-.3*sw;if(!gl_FrontFacing)kc*=.45;diffuseColor.rgb=kc;`, normal: cloth('.011'),
    }, FLUTTER('smoothstep(1.28,.95,position.y)*(1.-smoothstep(.2,.26,abs(position.x)))+.55*smoothstep(.24,.34,abs(position.x))'));
    const shorts = mat(cl); patch(shorts, kitUni, { color: sample + `float cu=smoothstep(.02,.0,abs(vAux.y-.14));kc*=1.-.14*cu;if(!gl_FrontFacing)kc*=.4;diffuseColor.rgb=kc;`, normal: cloth('.010') }, FLUTTER('smoothstep(.92,.68,position.y)*.9'));
    const socks = mat({ roughness: 0.9 }); patch(socks, { ...base, uSock: this.uSock, uTrim: this.uTrim }, { color: `float b=step(vAux.y,.34)*step(.12,vAux.y);diffuseColor.rgb=mix(uSock,uTrim,b)*(.93+.07*sin(vRest.y*1400.));`, normal: `{float d=length(vViewPosition);normal=bump(normal,-vViewPosition,sin(atan(vRest.x,vRest.z)*160.)*.0002*smoothstep(8.,2.,d),1.);}` });
    const boots = mat({ roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 }); patch(boots, { ...base, uB: C(look.boots), uA: C(look.bootAccent) }, { color: `float sole=step(vRest.y,.014);float sw=smoothstep(.006,.0,abs(vRest.y-.03-.42*(vRest.z-.02)))+smoothstep(.006,.0,abs(vRest.y-.05-.42*(vRest.z-.02)));vec3 bc=mix(uB,uA,clamp(sw*step(.0,vRest.z)*step(vRest.z,.13)+sole+step(.108,vRest.y),0.,1.));float lace=step(.05,vRest.y)*step(.04,vRest.z)*step(vRest.z,.12)*step(abs(abs(vRest.x)-.207),.012)*step(.5,fract(vRest.z*70.));bc=mix(bc,uA,lace);diffuseColor.rgb=bc;` });
    const skin = mat({ roughness: 0.52, sheen: 0.25, sheenColor: new THREE.Color(0.5, 0.22, 0.16), sheenRoughness: 0.45 }); patch(skin, { ...base, uMask: { value: a.mask }, uTone: C(look.skin), uHair: C(look.hair), uSweat: this.uSweat }, {
      color: `vec3 mk=texture2D(uMask,vUv0).rgb;vec3 sc=uTone*(.42+1.16*mk.r);sc=mix(sc,sc*vec3(1.12,.66,.62),mk.g);diffuseColor.rgb=mix(sc,uHair,mk.b*.94);`,
      rough: `roughnessFactor=mix(.56+.2*mk.b,.36,uSweat*.8);`, normal: `{float d=length(vViewPosition);if(d<5.)normal=bump(normal,-vViewPosition,n3(vRest*700.)*.00009*smoothstep(5.,1.,d),1.);}`,
    });
    const hair = mat({ roughness: 0.62, transparent: false, alphaToCoverage: true, alphaTest: 0.35, sheen: 0.4, sheenColor: new THREE.Color(0.2, 0.18, 0.16) }); patch(hair, { ...base, uHair: C(look.hair) }, { color: `float st=n3(vec3(vRest.x*420.,vRest.y*90.,vRest.z*60.));float cu=n3(vRest*150.);diffuseColor.rgb=uHair*(.55+.9*st*cu);diffuseColor.a=smoothstep(.0,.55,vAux.x+.55*(cu-.5));`, normal: `normal=bump(normal,-vViewPosition,n3(vRest*170.)*.004+n3(vec3(vRest.x*420.,vRest.y*90.,vRest.z*60.))*.002,1.);` });
    const eyes = mat({ roughness: 0.08, clearcoat: 1 }); patch(eyes, { ...base }, { color: `float r=length(vUv0);vec3 e=vec3(.82,.79,.76)*(1.-.25*smoothstep(.5,1.,r));e=mix(e,vec3(.20,.105,.05),smoothstep(.45,.41,r)*vAux.x);e=mix(e,vec3(.01),smoothstep(.2,.17,r)*vAux.x);diffuseColor.rgb=e;` });
    const M: Record<Part, THREE.Material> = { skin, eyes, hair, shirt, shorts, socks, boots };
    for (const k of Object.keys(M) as Part[]) { const m = new THREE.SkinnedMesh(a.geo[k], M[k]); m.bind(this.skel, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = k !== 'eyes'; m.receiveShadow = true; m.name = k; this.root.add(m); }
  }

  setKit(c: Club, name: string, number: number): void {
    this.kitTex.dispose(); this.kitTex.image = kitCanvas(c, name, number, this.px); this.kitTex.colorSpace = THREE.SRGBColorSpace; this.kitTex.anisotropy = 8; this.kitTex.generateMipmaps = true; this.kitTex.needsUpdate = true;
    this.uTrim.value.set(c.trim); this.uSock.value.set(c.socks); this.uSleeve.value.set(c.second); this.uHasSleeve.value = c.pattern === 'sleeves' ? 1 : 0;
  }

  update(an: Animator, vx: number, vz: number, sweat: number, dt: number): void {
    for (let j = 0; j < NJ; j++) {
      const b = this.bones[j]!, i = j * 3, k = j * 4; this.p.set(an.P[i]!, an.P[i + 1]!, an.P[i + 2]!); this.q.set(an.G[k]!, an.G[k + 1]!, an.G[k + 2]!, an.G[k + 3]!); b.matrixWorld.compose(this.p, this.q, this.one);
    }
    // loose cloth trails behind the body
    const f = Math.min(1, dt * 9); this.flow.x += (-vx * 0.0052 - this.flow.x) * f; this.flow.z += (-vz * 0.0052 - this.flow.z) * f; this.flow.y = Math.hypot(this.flow.x, this.flow.z) * 0.16;
    this.uTime.value += dt; this.uSweat.value = sweat;
  }
}
