import * as THREE from 'three';
import { FLOOR } from './arena';
import { LU } from './light';
/** light that was path traced ahead of time, read back from textures */
export interface LightBake { stands: THREE.DataTexture; suns: THREE.DataTexture; floor: THREE.DataTexture; floorSun: THREE.DataTexture; /** open sky over the centre spot */ mid: number }
export function readBake(b: ArrayBuffer, H: number): LightBake {
  let o = 0; const tex = (w: number, h: number, c: 2 | 4): THREE.DataTexture => { const t = new THREE.DataTexture(new Uint8Array(b, o, w * h * c), w, h, c === 4 ? THREE.RGBAFormat : THREE.RGFormat); o += w * h * c; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
  const stands = tex(256, H, 4), suns = tex(256, H, 4), floor = tex(FLOOR.w, FLOOR.h, 4), floorSun = tex(FLOOR.sw, FLOOR.sh, 2); floor.wrapS = floorSun.wrapS = THREE.ClampToEdgeWrapping; const d = floor.image.data as Uint8Array, m = d[((FLOOR.h / 2) * FLOOR.w + FLOOR.w / 2) * 4]! / 255; return { stands, suns, floor, floorSun, mid: m * m };
}
export const bakedUniforms = (b: { stands: THREE.Texture; suns: THREE.Texture }): Record<string, THREE.IUniform> => ({ uB0: { value: b.stands }, uB1: { value: b.suns }, uAmb: LU.uAmb, uSunE: LU.uSunE, uFloodE: LU.uFloodE, uSunSel: LU.uSunSel, uSunW: LU.uSunW, uDark: LU.uDark, uTime: LU.uTime, uFogC: LU.uFogC, uFogR: LU.uFogR, uWet: LU.uWet });
/** light arriving at a point of the stands for a surface facing n */
export const BAKED_GLSL = /* glsl */`uniform sampler2D uB0,uB1;uniform vec3 uAmb,uSunE,uFloodE,uSunW,uFogC;uniform vec2 uSunSel,uFogR;uniform float uDark,uTime,uWet;varying float vFog;
vec3 baked(vec2 l,vec3 n){vec4 a=texture2D(uB0,l),b=texture2D(uB1,l);a*=a;b*=b;a.r=a.r*.86+.13;float vis=dot(b.rb,uSunSel),bnc=dot(b.ga,uSunSel)*.5;
return uAmb*a.r*(.78+.3*n.y)+uSunE*(vis*max(dot(n,uSunW),0.)*step(.001,uSunE.r)+bnc*vec3(.94,1.,.86))+uFloodE*a.g*.5*vec3(.93,1.,.9)*1.7+uDark*vec3(.105,.108,.118)*(.75+.35*n.y);}
void fogged(){gl_FragColor.rgb=mix(gl_FragColor.rgb,uFogC,smoothstep(uFogR.x,uFogR.y,vFog));}`;
