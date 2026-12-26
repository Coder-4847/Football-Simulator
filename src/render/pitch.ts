import * as THREE from 'three';
import { arena, arenaAll, LIGHT_GLSL, LU } from './light';

export const NOISE2 = /* glsl */`
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm2(vec2 p){return n2(p)*.5+n2(p*2.03+7.)*.25+n2(p*4.1+3.)*.125+n2(p*8.3)*.0625;}`;
/** which way the mower went: each stadium has its own pattern */
export const MOW = /* glsl */`uniform float uMow;
vec2 mow(vec2 p,float e){if(uMow<.5)return vec2(smoothstep(-e,e,sin(p.x/5.25*3.14159))*2.-1.,0.);if(uMow<1.5)return vec2(smoothstep(-e,e,sin(p.x/5.25*3.14159)),smoothstep(-e,e,sin(p.y/6.8*3.14159)))*2.-1.;return vec2(smoothstep(-e,e,sin(p.y/6.8*3.14159)),smoothstep(-e,e,sin((p.x+p.y)/7.4*3.14159))*.35)*1.4-.7;}`;
/** Regulation markings as a distance field, so lines stay crisp from any camera. */
export const LINES = /* glsl */`
float seg(float a,float lo,float hi){return max(lo-a,a-hi);}
float ln(float d,float w){float f=fwidth(d)*.75+.004;return 1.-smoothstep(w-f,w+f,abs(d));}
uniform float uSmall;
float covS(vec2 p){
  const float w=.05;vec2 a=abs(p);float m=0.;float bx=max(a.x-21.95,a.y-14.45);m=max(m,ln(bx,w));m=max(m,ln(p.x,w)*step(a.y,14.45));
  float r=length(p);m=max(m,ln(r-3.,w));m=max(m,1.-smoothstep(.09,.11+fwidth(r),r));
  float ar=length(vec2(max(21.95-a.x,0.),max(a.y-2.5,0.)))-6.;m=max(m,ln(ar,w)*step(a.x,21.95));
  float ps=length(vec2(a.x-14.,p.y));m=max(m,1.-smoothstep(.09,.11+fwidth(ps),ps));return m;}
float cov(vec2 p){if(uSmall>.5)return covS(p);
  const float w=.06;vec2 a=abs(p);float m=0.;
  float bx=max(a.x-52.44,a.y-33.94);m=max(m,ln(bx,w));
  m=max(m,ln(p.x,w)*step(a.y,33.94));
  float r=length(p);m=max(m,ln(r-9.15,w));m=max(m,1.-smoothstep(.11,.13+fwidth(r),r));
  float inside=step(a.x,52.44);
  float pb=max(35.94-a.x,a.y-20.1);m=max(m,ln(pb,w)*inside);
  float gb=max(46.94-a.x,a.y-9.1);m=max(m,ln(gb,w)*inside);
  float ps=length(vec2(a.x-41.5,p.y));m=max(m,1.-smoothstep(.11,.13+fwidth(ps),ps));
  m=max(m,ln(ps-9.15,w)*step(a.x,35.94));
  float c=length(a-vec2(52.44,33.94));m=max(m,ln(c-1.,w)*inside*step(a.y,33.94));
  return m;}`;

export class Pitch {
  readonly group = new THREE.Group(); private blades: THREE.InstancedMesh | null = null; private bladeMat!: THREE.ShaderMaterial;
  readonly uniforms = { uTime: { value: 0 }, uSmall: { value: 0 }, uMow: { value: 0 }, uWorn: { value: 0.5 } }; private full = new THREE.Group(); private mini = new THREE.Group();
  constructor() {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
    mat.onBeforeCompile = (s): void => {
      s.uniforms.uSmall = this.uniforms.uSmall; s.uniforms.uMow = this.uniforms.uMow; s.uniforms.uWorn = this.uniforms.uWorn; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;uniform float uWorn;${NOISE2}${LINES}${MOW}float gGrass,gPud;`)
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          vec2 p=vW.xz;float dist=length(vW-cameraPosition),px=max(fwidth(p.x),fwidth(p.y));
          // mown bands: grass bent toward or away from the viewer reflects differently
          vec2 mw=mow(p+.12*(n2(p*3.)-.5),.045);
          vec3 V=normalize(cameraPosition-vW);float lean=mw.x*V.z*.55+mw.y*V.x*.35+mw.x*.45+mw.y*.14;
          float big=fbm2(p*.09),mid=fbm2(p*.9+11.),fine=n2(p*vec2(26.,38.))*.6+n2(p*vec2(90.,130.))*.4;
          float fd=1.-smoothstep(.012,.06,px);
          vec3 a=vec3(.052,.132,.022),b=vec3(.082,.180,.030);
          vec3 g=mix(a,b,clamp(.5+.36*lean+(big-.45)*.5+(mid-.45)*.35,0.,1.));
          g*=mix(1.,.62+.76*fine,.75*fd);g=mix(g,vec3(.17,.18,.055),smoothstep(.6,.95,mid)*.22);
          // goalmouths and centre get worn
          vec2 q=abs(p);float wear=smoothstep(7.,0.,length((q-vec2(49.5,0.))*vec2(1.3,1.)))*.75+smoothstep(4.,0.,length(p))*.3+smoothstep(2.2,0.,length(q-vec2(41.5,0.)))*.5+smoothstep(1.6,.0,abs(q.y-32.6))*smoothstep(46.,20.,q.x)*.45+smoothstep(26.,4.,length(p*vec2(.62,1.)))*.12;wear*=smoothstep(.3,.72,fbm2(p*1.7+5.))*(.35+1.3*uWorn);
          g=mix(g,vec3(.15,.15,.052),smoothstep(.42,.75,fbm2(p*.21+31.))*uWorn*.42);vec3 soil=mix(vec3(.17,.135,.07),vec3(.085,.062,.036),uWet);g=mix(g,soil,min(.85,wear*.7));
          gPud=uWet*smoothstep(.55,.8,fbm2(p*.33+17.)+wear*.12)*smoothstep(.35,.6,n2(p*2.1));g*=1.-.26*uWet-.22*gPud;
          float outf=max(q.x-52.5,q.y-34.);float turf=smoothstep(4.4,4.45,max(q.x-52.5,q.y-34.));g=mix(g,vec3(.035,.09,.03)*(0.9+.2*fine),turf);
          float l=cov(p);float chalk=.80+.2*fine*fd;l*=mix(1.,smoothstep(.12,.5,fine+.35),fd*.55);
          g=mix(g,vec3(.80,.82,.78)*chalk,l*.94);gGrass=1.-l;
          diffuseColor.rgb=g;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor=mix(roughnessFactor,.58-.2*gPud,uWet);`)
        .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
          {float k=(1.-.55*uWet)*(1.-.7*gPud)*(1.-smoothstep(.01,.05,max(fwidth(vW.x),fwidth(vW.z))))*.5;vec2 e=vec2(n2(vW.xz*vec2(60.,85.))-.5,n2(vW.zx*vec2(60.,85.)+9.)-.5);normal=normalize(normal+mat3(viewMatrix)*vec3(e.x,0.,e.y)*k);}`);
    };
    const g = new THREE.PlaneGeometry(170, 130); g.rotateX(-Math.PI / 2); arena(mat); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.group.add(m);
    this.goals(this.full, 52.5, 7.32, 2.44, 2.1); this.goals(this.mini, 22, 5, 2.1, 1.4); this.flags(this.full, 52.5, 34); this.flags(this.mini, 22, 14.5); this.group.add(this.full, this.mini); arenaAll(this.full); arenaAll(this.mini); this.small(false);
  }
  /** mowing pattern and how tired the grass is */
  look(mow: number, worn: number): void { this.uniforms.uMow.value = mow; this.uniforms.uWorn.value = worn; }
  /** the small-sided pitch is chalked out in the middle of the big one */
  small(on: boolean): void { this.uniforms.uSmall.value = on ? 1 : 0; this.mini.visible = on; this.full.visible = !on; }

  private uNet = { value: new THREE.Vector4(0, -50, 0, 0) }; private uPush = { value: new THREE.Vector3() }; private push = new THREE.Vector3(); private netT = 0;
  netHit(x: number, y: number, z: number, vx: number, vy: number, vz: number): void { this.uNet.value.set(x, y, z, 0); const k = 0.021; this.push.set(vx * k, vy * k * 0.7, vz * k).clampLength(0, 0.55); this.netT = 0; }
  private stepNet(dt: number): void { this.netT += dt; const t = this.netT, e = Math.exp(-t * 3.4) * (t < 0.07 ? t / 0.07 : Math.cos((t - 0.07) * 13)); this.uPush.value.copy(this.push).multiplyScalar(e); this.uNet.value.w = t * 16; }

  private goals(into: THREE.Group, X: number, W: number, H: number, D: number): void {
    const white = new THREE.MeshStandardMaterial({ color: '#f4f5f6', roughness: 0.35, metalness: 0.1 }), grey = new THREE.MeshStandardMaterial({ color: '#9aa0a8', roughness: 0.5, metalness: 0.4 });
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); for (const [a, b, d, e] of [[16, 0, 48, 0], [16, 64, 48, 64], [0, 32, 16, 0], [0, 32, 16, 64], [64, 32, 48, 0], [64, 32, 48, 64]] as const) { x.moveTo(a, b); x.lineTo(d, e); } x.stroke();
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
    const net = new THREE.MeshStandardMaterial({ map: t, alphaMap: null, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9, color: '#ffffff', opacity: 0.85 });
    // the net bulges where the ball is and shivers after a hit
    net.onBeforeCompile = (s): void => { s.uniforms.uNet = this.uNet; s.uniforms.uPush = this.uPush; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uNet;uniform vec3 uPush;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{vec3 wp=(modelMatrix*vec4(position,1.)).xyz;float d=length(wp-uNet.xyz);vec3 q=uPush*(exp(-d*d*1.1)+.22*exp(-d*d*.12)*sin(d*3.2-uNet.w));transformed+=inverse(mat3(modelMatrix))*q;}'); };
    const R = 0.06;
    for (const s of [-1, 1]) {
      const G = new THREE.Group(); const cyl = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material): void => { const l = a.distanceTo(b), k = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 14), m); k.position.copy(a).add(b).multiplyScalar(0.5); k.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); k.castShadow = true; k.receiveShadow = true; G.add(k); };
      const V = (a: number, b: number, d: number): THREE.Vector3 => new THREE.Vector3(a, b, d);
      for (const z of [-1, 1]) { cyl(V(0, 0, z * (W / 2 + R)), V(0, H + R, z * (W / 2 + R)), R, white); cyl(V(D, 0, z * (W / 2 + 0.3)), V(D, H + 0.25, z * (W / 2 + 0.3)), 0.035, grey); }
      cyl(V(0, H + R, -(W / 2 + 2 * R)), V(0, H + R, W / 2 + 2 * R), R, white);
      // slightly sagging net surfaces
      const surf = (f: (u: number, v: number) => THREE.Vector3, us: number, vs: number): void => { const n = 14, pos: number[] = [], uv: number[] = [], idx: number[] = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const p = f(i / n, j / n); pos.push(p.x, p.y, p.z); uv.push((i / n) * us, (j / n) * vs); } for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const k = new THREE.Mesh(g, net); k.renderOrder = 2; G.add(k); };
      const sag = (u: number, v: number): number => Math.sin(Math.PI * u) * Math.sin(Math.PI * v), k = 7.5;
      surf((u, v) => V(D * v, H - 0.02 - 0.14 * sag(u, v), (u - 0.5) * (W + 0.02)), W * k, D * k);
      surf((u, v) => V(D - 0.12 * sag(u, v), H * (1 - v), (u - 0.5) * W), W * k, H * k);
      for (const z of [-1, 1]) surf((u, v) => V(D * u, H * (1 - v), z * (W / 2 - 0.08 * sag(u, v))), D * k, H * k);
      G.position.x = s * X; if (s < 0) G.rotation.y = Math.PI; into.add(G);
    }
  }
  private flags(into: THREE.Group, X: number, Z: number): void {
    const pole = new THREE.MeshStandardMaterial({ color: '#f5f5f0', roughness: 0.5 }), fl = new THREE.MeshStandardMaterial({ color: '#ff5a1f', roughness: 0.8, side: THREE.DoubleSide });
    for (const x of [-1, 1]) for (const z of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.55, 8), pole); p.position.set(x * X, 0.775, z * Z); p.castShadow = true; const g = new THREE.PlaneGeometry(0.42, 0.3, 8, 4), a = g.attributes.position!; for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 14) * 0.035); g.computeVertexNormals(); const f = new THREE.Mesh(g, fl); f.position.set(x * X + 0.22, 1.38, z * Z); f.castShadow = true; into.add(p, f); }
  }

  /** Real blade geometry in a patch that follows the camera target; used for close-up cameras. */
  setBlades(count: number): void {
    if (this.blades) { this.group.remove(this.blades); this.blades.geometry.dispose(); this.bladeMat.dispose(); this.blades = null; } if (!count) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.7, 0.5, 0, 0.7, 0.5, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    this.bladeMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...this.uniforms, ...LU, uC: { value: new THREE.Vector2() }, uR: { value: 5.5 }, uFoot: { value: [new THREE.Vector2(), new THREE.Vector2()] }, },
      vertexShader: /* glsl */`${NOISE2}${LINES.replace(/fwidth\([a-z]+\)/g, '.01')}${MOW}${LIGHT_GLSL}uniform vec3 uAmb,uSunE,uFloodE;uniform vec2 uC;uniform float uR,uTime;uniform vec2 uFoot[2];varying vec3 vC;varying float vH;
        void main(){vec2 s=instanceMatrix[3].xz;vec2 w=mod(s*uR*2.-uC+uR,uR*2.)-uR+uC;float d=length(w-uC)/uR;float k=h2(floor(w*200.)),k2=h2(floor(w*200.)+9.);float a=k*6.283;
        vec2 mw=mow(w,.045);float band=mw.x,bz=mw.y;
        float H=(.020+.016*k2)*smoothstep(1.,.75,d);float press=1.;for(int i=0;i<2;i++)press=min(press,smoothstep(.02,.12,length(w-uFoot[i])));H*=mix(.25,1.,press);
        float t=position.y;vec2 ln=vec2(bz*.3,band*.55)+vec2(cos(a),sin(a))*.55+vec2(sin(uTime*1.7+w.x*2.),cos(uTime*1.3+w.y*2.))*.06;
        vec3 p=vec3(w.x,0.,w.y)+vec3(cos(a),0.,sin(a))*position.x*.0021*(1.-t*.5)+vec3(ln.x*t*t,t,ln.y*t*t)*H;
        float c=cov(w);float big=fbm2(w*.09),mid=fbm2(w*.9+11.);vec3 V=normalize(cameraPosition-p);float lean=band*V.z*.55+bz*V.x*.35+band*.45+bz*.14;vec3 g=mix(vec3(.052,.132,.022),vec3(.082,.180,.030),clamp(.5+.36*lean+(big-.45)*.5+(mid-.45)*.35,0.,1.));g*=.75+.6*k;g=mix(g,vec3(.2,.2,.07),step(.93,k2)*.6);
        vC=mix(g*mix(.55,1.5,t),vec3(.8,.82,.78),c*.9)*(1.-.2*uWet)*(uAmb*arenaSky(p)+uSunE*uSunW.y*arenaSun(p)*uHasSun+uFloodE)*1.7;vH=t;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: /* glsl */`varying vec3 vC;varying float vH;void main(){gl_FragColor=vec4(vC,1.);}` });
    const m = new THREE.InstancedMesh(g, this.bladeMat, count), M = new THREE.Matrix4(); for (let i = 0; i < count; i++) { M.setPosition(Math.random(), 0, Math.random()); m.setMatrixAt(i, M); } m.frustumCulled = false; this.blades = m; this.group.add(m);
  }
  update(dt: number, x: number, z: number, feet: Float32Array, close: boolean): void {
    this.stepNet(dt);
    this.uniforms.uTime.value += dt; if (!this.blades) return; this.blades.visible = close; const u = this.bladeMat.uniforms; u.uC!.value.set(x, z); u.uFoot!.value[0].set(feet[0]!, feet[1]!); u.uFoot!.value[1].set(feet[2]!, feet[3]!);
  }
}
