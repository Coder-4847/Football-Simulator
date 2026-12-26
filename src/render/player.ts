import * as THREE from 'three';
import { KIT, kitCanvas } from './kit';
import { lumOf, type Club } from '../game/clubs';
import type { Look } from '../game/looks';
import { makeSkeleton, NJ, type Skeleton } from '../anim/motion';
import { arena } from './light';

type Part = 'skin' | 'eyes' | 'hair_short' | 'hair_crop' | 'hair_medium' | 'hair_afro' | 'hair_bun' | 'shirt' | 'shorts' | 'socks' | 'boots';
/** head shapes: how far each vertex moves */
interface Morph { ids: Uint16Array; pos: Int16Array; nor: Int8Array; scale: number }
export interface BodyAsset { sk: Skeleton; geo: Record<Part, THREE.BufferGeometry>; /** skin brightness and redness */ mask: THREE.Texture; /** brows, scalp, beard */ hairMask: THREE.Texture; shapes: string[]; morph: Partial<Record<Part, Morph>> }
/** what drives a model: joints in the world */
export interface Posed { P: Float32Array; G: Float32Array }

export function parseBody(buf: ArrayBuffer, mask: THREE.Texture, hairMask: THREE.Texture): BodyAsset {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = 4 + n, geo = {} as Record<Part, THREE.BufferGeometry>, morph: BodyAsset['morph'] = {}, M = h.morphs.length;
  for (const [k, p] of Object.entries(h.parts) as Array<[Part, Record<string, number>]>) {
    const g = new THREE.BufferGeometry(), c = p.n!, f = (k2: string, s: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(buf, o + p[k2]!, c * s), s);
    g.setAttribute('position', f('pos', 3)); g.setAttribute('normal', f('nor', 3)); g.setAttribute('uv', f('uv', 2)); g.setAttribute('skinWeight', f('sw', 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, o + p.si!, c * 4), 4)); g.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(buf, o + p.aux!, c * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, o + p.idx!, p.t! * 3), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2); geo[k] = g;
    if (p.mn) morph[k] = { ids: new Uint16Array(buf.slice(o + p.mi!, o + p.mi! + p.mn * 2)), pos: new Int16Array(buf.slice(o + p.mp!, o + p.mp! + M * p.mn * 6)), nor: new Int8Array(buf.slice(o + p.md!, o + p.md! + M * p.mn * 3)), scale: p.mscale! };
  }
  return { sk: makeSkeleton(h.rest, h.parents), geo, mask, hairMask, shapes: h.morphs, morph };
}
function shaped(a: BodyAsset, k: Part, w: Record<string, number>): THREE.BufferGeometry {
  const src = a.geo[k], m = a.morph[k], g = new THREE.BufferGeometry(); for (const n of Object.keys(src.attributes)) g.setAttribute(n, src.attributes[n]!); g.setIndex(src.index); g.boundingSphere = src.boundingSphere; if (!m) return g;
  const P = (src.attributes.position!.array as Float32Array).slice(), N = (src.attributes.normal!.array as Float32Array).slice(), n = m.ids.length; a.shapes.forEach((s, q) => { const v = w[s]; if (!v) return; const o = q * n * 3, e = v * m.scale, f = v / 127; for (let i = 0; i < n; i++) { const d = m.ids[i]! * 3, u = o + i * 3; for (let c = 0; c < 3; c++) { P[d + c]! += m.pos[u + c]! * e; N[d + c]! += m.nor[u + c]! * f; } } });
  for (let i = 0; i < n; i++) { const d = m.ids[i]! * 3, l = 1 / Math.max(1e-6, Math.hypot(N[d]!, N[d + 1]!, N[d + 2]!)); N[d]! *= l; N[d + 1]! *= l; N[d + 2]! *= l; } g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return g;
}
/** one person's head: their own face, eyes and hair */
export function headParts(a: BodyAsset, l: Look): { skin: THREE.BufferGeometry; eyes: THREE.BufferGeometry; hair: THREE.BufferGeometry | null } { return { skin: shaped(a, 'skin', l.face), eyes: shaped(a, 'eyes', l.face), hair: l.style === 'buzz' || l.style === 'bald' ? null : shaped(a, `hair_${l.style}`, l.face) }; }

const NOISE = /* glsl */`
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 bump(vec3 N,vec3 vp,float h,float s){vec3 dx=dFdx(vp),dy=dFdy(vp);float a=dFdx(h),b=dFdy(h);vec3 r1=cross(dy,N),r2=cross(N,dx);float d=dot(dx,r1);vec3 g=sign(d)*(a*r1+b*r2);return normalize(abs(d)*N-s*g);}
`;
type Uni = Record<string, THREE.IUniform>;
function patch(m: THREE.MeshPhysicalMaterial, u: Uni, frag: { color: string; normal?: string; rough?: string }, vert = ''): void {
  m.onBeforeCompile = (s): void => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aux;varying vec4 vAux;varying vec3 vRest,vRestN;varying vec2 vUv0;uniform vec3 uFlow;uniform float uTime,uBuild,uGlove;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvAux=aux;vRest=position;vRestN=normal;vUv0=uv;{float bd=smoothstep(1.52,1.44,position.y)*smoothstep(.07,.3,position.y);transformed+=normal*uBuild*.010*bd*(1.+.7*smoothstep(.25,.0,abs(position.y-1.12)));if(uGlove>.5&&abs(position.x)>.4){float al=dot(vec3(abs(position.x),position.yz)-vec3(.39,1.257,.018),vec3(.503,-.481,.717));transformed+=normal*.0055*smoothstep(.225,.25,al);}}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${vert}`);
    const decl = Object.keys(u).filter((k) => !['uFlow', 'uTime', 'uBuild', 'uGlove'].includes(k)).map((k) => { const v = u[k]!.value; return `uniform ${v instanceof THREE.Color || v instanceof THREE.Vector3 ? 'vec3' : v instanceof THREE.Texture ? 'sampler2D' : 'float'} ${k};`; }).join('');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vAux;varying vec3 vRest,vRestN;varying vec2 vUv0;${decl}${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${frag.color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${frag.rough ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${frag.normal ?? ''}`);
  };
  m.customProgramCacheKey = (): string => frag.color + vert; arena(m);
}
const FLUTTER = (amt: string): string => /* glsl */`{float l=${amt};float w=sin(uTime*23.+position.y*31.+position.x*17.)*.5+sin(uTime*37.+position.x*41.)*.35;transformed+=uFlow*l*(1.+.35*w)+normalize(objectNormal)*l*length(uFlow)*w*.35;}`;

/** A complete rendered footballer driven by an Animator. */
export class PlayerModel {
  readonly root = new THREE.Group(); private bones: THREE.Bone[] = []; private skel: THREE.Skeleton;
  private flow = new THREE.Vector3(); private uFlow = { value: this.flow }; private uTime = { value: 0 }; private kitTex: THREE.CanvasTexture; private rest: number[][];
  private uTrim = { value: new THREE.Color() }; private uSock = { value: new THREE.Color() }; private uSleeve = { value: new THREE.Color() }; private uHasSleeve = { value: 0 }; private uSweat = { value: 0 };
  private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1); private fv = new THREE.Vector3(); private uBuild = { value: 0 }; private mats: THREE.Material[] = []; private own: THREE.BufferGeometry[] = []; readonly tall: number; private up = new THREE.Matrix4();

  constructor(a: BodyAsset, club: Club, name: string, number: number, private look: Look, private px = 1536) {
    this.tall = look.tall; this.up.makeScale(1, look.tall, 1); this.uBuild.value = look.build;
    this.rest = a.sk.rest; const inv: THREE.Matrix4[] = [];
    for (let j = 0; j < NJ; j++) { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; this.bones.push(b); const r = this.rest[j]!; inv.push(new THREE.Matrix4().makeTranslation(-r[0]!, -r[1]!, -r[2]!)); }
    this.skel = new THREE.Skeleton(this.bones, inv);
    this.kitTex = new THREE.CanvasTexture(document.createElement('canvas')); this.setKit(club, name, number);
    const base: Uni = { uFlow: this.uFlow, uTime: this.uTime, uBuild: this.uBuild, uGlove: { value: look.gloves ? 1 : 0 } }, C = (c: string): { value: THREE.Color } => ({ value: new THREE.Color(c) });
    const kitUni: Uni = { ...base, uKit: { value: this.kitTex }, uTrim: this.uTrim, uSleeve: this.uSleeve, uHasSleeve: this.uHasSleeve, uSweat: this.uSweat };
    const sample = /* glsl */`vec2 k=vec2(clamp(vRest.x/${KIT.W.toFixed(2)}+.5,.004,.996),(vRest.y-${KIT.Y0.toFixed(2)})/${KIT.H.toFixed(2)});vec2 dx=dFdx(k)*vec2(.5,1.),dy=dFdy(k)*vec2(.5,1.);bool bk=vRestN.z<0.;if(bk)k.x=1.-k.x;k.x=k.x*.5+(bk?.5:0.);vec3 kc=textureGrad(uKit,k,dx,dy).rgb;`;
    const cloth = (scale: string): string => /* glsl */`{float w=n3(vRest*vec3(9.,5.,9.)+3.)*.6+n3(vRest*vec3(21.,9.,21.)+vAux.xyz)*.4;float r1=1.-abs(w*2.-1.);normal=bump(normal,-vViewPosition,r1*${scale},1.);float d=length(vViewPosition);if(d<7.){vec2 t=vRest.xy*900.;normal=bump(normal,-vViewPosition,sin(t.x)*sin(t.y)*.00012*smoothstep(7.,2.,d),1.);}}`;
    const mat = (p: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial => new THREE.MeshPhysicalMaterial({ roughness: 0.7, metalness: 0, ...p });
    const cl = { roughness: 0.78, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffffff').multiplyScalar(0.25), side: THREE.DoubleSide };
    const shirt = mat(cl); patch(shirt, kitUni, {
      color: sample + /* glsl */`if(uHasSleeve>.5){float ar=smoothstep(.185,.2,abs(vRest.x)+(vRest.y-1.36)*.22);kc=mix(kc,uSleeve,ar);}
        float cu=step(vAux.y,.11),co=step(vAux.x,.34);kc=mix(kc,uTrim,max(cu,co));float sew=smoothstep(.02,.0,abs(vAux.y-.13))+smoothstep(.03,.0,abs(vAux.x-.38))+smoothstep(.05,.0,abs(vAux.z-.25));kc*=1.-.12*min(sew,1.);
        float sw=uSweat*smoothstep(.45,.75,n3(vRest*vec3(7.,4.,7.))+.35*smoothstep(1.1,1.4,vRest.y)-.2);kc*=1.-.3*sw;kc*=1.-.3*uWet*(.5+.5*n3(vRest*6.));if(!gl_FrontFacing)kc*=.45;diffuseColor.rgb=kc;`, normal: cloth('.011'), rough: `roughnessFactor=mix(roughnessFactor,.42,uWet*.8);`,
    }, FLUTTER('smoothstep(1.28,.95,position.y)*(1.-smoothstep(.2,.26,abs(position.x)))+.55*smoothstep(.24,.34,abs(position.x))'));
    const shorts = mat(cl); patch(shorts, kitUni, { color: sample + `float cu=smoothstep(.02,.0,abs(vAux.y-.14));kc*=1.-.14*cu-.28*uWet;if(!gl_FrontFacing)kc*=.4;diffuseColor.rgb=kc;`, normal: cloth('.010'), rough: `roughnessFactor=mix(roughnessFactor,.42,uWet*.8);` }, FLUTTER('smoothstep(.92,.68,position.y)*.9'));
    const socks = mat({ roughness: 0.9 }); patch(socks, { ...base, uSock: this.uSock, uTrim: this.uTrim }, { color: `float b=step(vAux.y,.34)*step(.12,vAux.y);diffuseColor.rgb=mix(uSock,uTrim,b)*(.93+.07*sin(vRest.y*1400.));`, normal: `{float d=length(vViewPosition);normal=bump(normal,-vViewPosition,sin(atan(vRest.x,vRest.z)*160.)*.0002*smoothstep(8.,2.,d),1.);}` });
    const boots = mat({ roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 }); patch(boots, { ...base, uB: C(look.boots), uA: C(look.bootAccent) }, { color: `float sole=step(vRest.y,.014);float sw=smoothstep(.006,.0,abs(vRest.y-.03-.42*(vRest.z-.02)))+smoothstep(.006,.0,abs(vRest.y-.05-.42*(vRest.z-.02)));vec3 bc=mix(uB,uA,clamp(sw*step(.0,vRest.z)*step(vRest.z,.13)+sole+step(.108,vRest.y),0.,1.));float lace=step(.05,vRest.y)*step(.04,vRest.z)*step(vRest.z,.12)*step(abs(abs(vRest.x)-.207),.012)*step(.5,fract(vRest.z*70.));bc=mix(bc,uA,lace);diffuseColor.rgb=bc;` });
    const scalp = look.style === 'bald' ? 0.1 : look.style === 'buzz' ? 0.86 : look.style === 'crop' ? 0.92 : 0.97, skin = mat({ roughness: 0.52, sheen: 0.25, sheenColor: new THREE.Color(0.5, 0.22, 0.16), sheenRoughness: 0.45 }); patch(skin, { ...base, uMask: { value: a.mask }, uHm: { value: a.hairMask }, uTone: C(look.skin), uHair: C(look.hair), uScalp: { value: scalp }, uBeard: { value: look.beard }, uSweat: this.uSweat, uLong: { value: look.sleeves ? 1 : 0 }, uGl: { value: look.gloves ? 1 : 0 }, uGc: C(look.gloves ?? '#fff'), uSleeve: this.uLongC }, {
      color: `vec3 mk=texture2D(uMask,vUv0).rgb,hm=texture2D(uHm,vUv0).rgb;vec3 sc=uTone*(.42+1.16*mk.r);sc=mix(sc,sc*vec3(1.12,.66,.62),mk.g);float hr=max(max(hm.r*.95,hm.g*uScalp),hm.b*smoothstep(0.,1.,uBeard*1.1)*(.75+.5*n3(vRest*900.)*step(.02,uBeard)));sc=mix(sc,uHair,clamp(hr,0.,.96));
        vec3 ap=vec3(abs(vRest.x),vRest.yz);float al=dot(ap-vec3(.39,1.257,.018),vec3(.503,-.481,.717));float wear=0.;if(ap.x>.17&&ap.y>.8){if(uLong>.5&&al<.258){sc=uSleeve*(1.-.12*smoothstep(.245,.258,al));wear=1.;}if(uGl>.5&&al>.215&&ap.x>.42){float pal=step(.0,vRestN.x*sign(vRest.x)*-.5+vRestN.z*-.6-.2);sc=mix(uGc,vec3(.93),pal*.8);sc*=al<.255?.35:1.-.3*step(.8,fract(al*34.))*(1.-pal);wear=1.;}}diffuseColor.rgb=sc;`,
      rough: `roughnessFactor=mix(mix(.56+.2*hm.g,.34,min(1.,uSweat*.8+uWet*.75)),.82,wear);`, normal: `{float d=length(vViewPosition);if(d<5.)normal=bump(normal,-vViewPosition,n3(vRest*700.)*.00009*smoothstep(5.,1.,d),1.);}`,
    });
    const hair = mat({ roughness: 0.62, transparent: false, alphaToCoverage: true, alphaTest: 0.35, sheen: 0.4, sheenColor: new THREE.Color(0.2, 0.18, 0.16) }); patch(hair, { ...base, uHair: C(look.hair), uCurl: { value: look.curl } }, { color: `float st=n3(vec3(vRest.x*420.,vRest.y*90.,vRest.z*60.));float cu=n3(vRest*150.);float cl=n3(vRest*vec3(230.,230.,230.));st=mix(st,cl,uCurl);diffuseColor.rgb=uHair*(.55+.9*st*cu)*(1.-.25*uWet);diffuseColor.a=smoothstep(.0,.55,vAux.x+.55*(mix(cu,cl,uCurl)-.5));`, normal: `normal=bump(normal,-vViewPosition,n3(vRest*170.)*(.004+.004*uCurl)+n3(vec3(vRest.x*420.,vRest.y*90.,vRest.z*60.))*.002,1.);` });
    const eyes = mat({ roughness: 0.08, clearcoat: 1 }); patch(eyes, { ...base, uIris: C(look.eyes) }, { color: `float r=length(vUv0);vec3 e=vec3(.82,.79,.76)*(1.-.25*smoothstep(.5,1.,r));e=mix(e,uIris*(.75+.6*smoothstep(.2,.42,r))*(1.-.6*smoothstep(.39,.44,r)),smoothstep(.45,.41,r)*vAux.x);e=mix(e,vec3(.01),smoothstep(.2,.17,r)*vAux.x);diffuseColor.rgb=e;` });
    const hd = headParts(a, look), set: Array<[string, THREE.BufferGeometry, THREE.Material]> = [['skin', hd.skin, skin], ['eyes', hd.eyes, eyes], ['shirt', a.geo.shirt, shirt], ['shorts', a.geo.shorts, shorts], ['socks', a.geo.socks, socks], ['boots', a.geo.boots, boots]]; if (hd.hair) set.push(['hair', hd.hair, hair]); this.own = [hd.skin, hd.eyes, ...(hd.hair ? [hd.hair] : [])]; this.mats = [skin, eyes, hair, shirt, shorts, socks, boots];
    for (const [k, g, mt] of set) { const m = new THREE.SkinnedMesh(g, mt); m.bind(this.skel, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = k !== 'eyes'; m.receiveShadow = true; m.name = k; this.root.add(m); }
  }
  private uLongC = { value: new THREE.Color() };
  /** the body as it stands, for the photo renderer */
  get still(): { look: Look; club: Club; kit: HTMLCanvasElement; long: THREE.Color; sleeve: THREE.Color | null; parts: Array<[string, THREE.BufferGeometry]>; bones: THREE.Matrix4[]; sweat: number } { this.skel.update(); return { look: this.look, club: this.club, kit: this.kitTex.image as HTMLCanvasElement, long: this.uLongC.value, sleeve: this.uHasSleeve.value ? this.uSleeve.value : null, parts: this.root.children.map((m) => [m.name, (m as THREE.Mesh).geometry]), bones: this.bones.map((b, i) => b.matrixWorld.clone().multiply(this.skel.boneInverses[i]!)), sweat: this.uSweat.value }; }
  private club!: Club;
  dispose(): void { this.root.removeFromParent(); this.own.forEach((g) => g.dispose()); this.mats.forEach((m) => m.dispose()); this.kitTex.dispose(); this.skel.dispose(); }

  setKit(c: Club, name: string, number: number): void {
    this.club = c;
    this.kitTex.dispose(); this.kitTex.image = kitCanvas(c, name, number, this.px); this.kitTex.colorSpace = THREE.SRGBColorSpace; this.kitTex.anisotropy = 8; this.kitTex.generateMipmaps = true; this.kitTex.needsUpdate = true;
    this.uTrim.value.set(c.trim); this.uSock.value.set(c.socks); this.uSleeve.value.set(c.second); this.uLongC.value.set(c.pattern === 'sleeves' ? c.second : c.shirt); if (lumOf(c.shirt) > 0.5) this.uLongC.value.multiplyScalar(0.92); this.uHasSleeve.value = c.pattern === 'sleeves' ? 1 : 0;
  }

  update(an: Posed, vx: number, vz: number, sweat: number, dt: number): void {
    for (let j = 0; j < NJ; j++) {
      const b = this.bones[j]!, i = j * 3, k = j * 4; this.p.set(an.P[i]!, an.P[i + 1]!, an.P[i + 2]!); this.q.set(an.G[k]!, an.G[k + 1]!, an.G[k + 2]!, an.G[k + 3]!); b.matrixWorld.compose(this.p, this.q, this.one).premultiply(this.up);
    }
    // loose cloth trails behind the body and swings past when they stop or turn
    const h = Math.min(dt, 0.05), F = this.flow, W = this.fv; for (let n = 0; n < 2; n++) { const d = h / 2; W.x += ((-vx * 0.0056 - F.x) * 210 - W.x * 15) * d; W.z += ((-vz * 0.0056 - F.z) * 210 - W.z * 15) * d; F.x += W.x * d; F.z += W.z * d; } const l = Math.hypot(F.x, F.z); if (l > 0.055) { F.x *= 0.055 / l; F.z *= 0.055 / l; } F.y = Math.min(l, 0.055) * 0.16;
    this.uTime.value += dt; this.uSweat.value = sweat;
  }
}
