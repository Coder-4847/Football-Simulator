import * as THREE from 'three';
import { FLOOR, SUNS, type Vec3 } from './arena';

export type Time = 'day' | 'dusk' | 'night';
export type Weather = 'clear' | 'rain';
/** one kind of light over the ground */
export interface Mood { sky: string; /** size of the sky in the picture and as a light */ show: number; env: number; /** average brightness of the sky as a light, matching the file */ amb: Vec3; sun: Vec3 | null; sunCol: string; sunPow: number; /** turns the picture so its sun sits where ours does */ turn: number; flood: number; fog: string; fogFar: number; baked: 0 | 1; wet: number; dark: number }
const turnTo = (s: Vec3, x: number, z: number): number => Math.atan2(z, x) - Math.atan2(s[2], s[0]);
export const MOODS: Record<`${Time}-${Weather}`, Mood> = {
  'day-clear': { sky: 'sky.hdr', show: 0.9, env: 1.0, amb: [0.39, 0.457, 0.672], sun: SUNS.day, sunCol: '#fff1dc', sunPow: 3.7, turn: turnTo(SUNS.day, 0.826, 0.563), flood: 0, fog: '#c9d8e6', fogFar: 620, baked: 0, wet: 0, dark: 0 },
  'dusk-clear': { sky: 'sky-dusk.hdr', show: 0.36, env: 0.3, amb: [1.03, 1.03, 1.47], sun: SUNS.dusk, sunCol: '#ff9a52', sunPow: 3.1, turn: turnTo(SUNS.dusk, 0.771, 0.637), flood: 0.62, fog: '#d9a58a', fogFar: 640, baked: 1, wet: 0, dark: 0.55 },
  'night-clear': { sky: 'sky-night.hdr', show: 0.045, env: 0.02, amb: [0.646, 0.632, 0.634], sun: null, sunCol: '#fff', sunPow: 0, turn: 0, flood: 1, fog: '#0b1018', fogFar: 700, baked: 0, wet: 0, dark: 1 },
  'day-rain': { sky: 'sky-rain.hdr', show: 0.5, env: 0.46, amb: [1.5, 1.48, 1.49], sun: null, sunCol: '#fff', sunPow: 0, turn: 0, flood: 0.3, fog: '#aab3bb', fogFar: 330, baked: 0, wet: 1, dark: 0.25 },
  'dusk-rain': { sky: 'sky-rain.hdr', show: 0.16, env: 0.15, amb: [1.5, 1.48, 1.6], sun: null, sunCol: '#fff', sunPow: 0, turn: 1.4, flood: 0.8, fog: '#4d5866', fogFar: 330, baked: 1, wet: 1, dark: 0.8 },
  'night-rain': { sky: 'sky-rain.hdr', show: 0.006, env: 0.009, amb: [1.5, 1.48, 1.49], sun: null, sunCol: '#fff', sunPow: 0, turn: 0, flood: 1, fog: '#10161f', fogFar: 330, baked: 0, wet: 1, dark: 1 },
};
export const FLOOD_COL = '#f3f7ff', FLOOD_POW = 1.42;

/** shared by every material in the scene */
export const LU = {
  uPSun: { value: null as THREE.Texture | null }, uPLow: { value: null as THREE.Texture | null }, uSunSel: { value: new THREE.Vector2(1, 0) }, uSunW: { value: new THREE.Vector3(0, 1, 0) }, uHasSun: { value: 0 }, uMid: { value: 1 }, uWet: { value: 0 },
  // for things lit by hand: stands, crowd and grass blades
  uAmb: { value: new THREE.Color() }, uSunE: { value: new THREE.Color() }, uFloodE: { value: new THREE.Color() }, uDark: { value: 0 }, uTime: { value: 0 }, uFogC: { value: new THREE.Color() }, uFogR: { value: new THREE.Vector2(120, 600) },
};
export const LIGHT_GLSL = /* glsl */`uniform sampler2D uPSun,uPLow;uniform vec2 uSunSel;uniform vec3 uSunW;uniform float uHasSun,uMid,uWet;
vec2 arenaUv(vec2 p){return p/vec2(${(2 * FLOOR.X).toFixed(1)},${(2 * FLOOR.Z).toFixed(1)})+.5;}
float arenaSun(vec3 w){if(uHasSun<.5)return 1.;vec2 u=arenaUv(w.xz-uSunW.xz*(max(w.y,0.)/uSunW.y));if(any(greaterThan(abs(u-.5),vec2(.5))))return 1.;return dot(texture2D(uPSun,u).rg,uSunSel);}
float arenaSky(vec3 w){vec2 u=clamp(arenaUv(w.xz),.01,.99);float s=texture2D(uPLow,u).r;return mix(s*s/uMid,1.,smoothstep(0.,14.,w.y)*.3)*(1.+.85*uHasSun*uSunSel.x*(1.-arenaSun(w)));}`;

const B = THREE.ShaderChunk; let ready = false;
/** standard materials learn where the stands throw their shadow and how much sky each spot sees */
function teach(): void {
  if (ready) return; ready = true; const dir = 'directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\t#endif'; if (!B.lights_fragment_begin.includes(dir)) throw new Error('three.js light chunk changed');
  B.lights_fragment_begin = B.lights_fragment_begin.replace('IncidentLight directLight;', '#ifdef ARENA\nvec3 arenaW=cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz;\n#endif\nIncidentLight directLight;').replace(dir, `${dir}\n\t\t#if defined(ARENA) && UNROLLED_LOOP_INDEX == 0\n\t\tdirectLight.color*=arenaSun(arenaW);\n\t\t#endif`);
  B.lights_fragment_maps = `${B.lights_fragment_maps}\n#if defined(ARENA) && defined(USE_ENVMAP) && defined(STANDARD)\n{float ak=arenaSky(arenaW);iblIrradiance*=ak;radiance*=mix(ak,1.,.5);}\n#endif`;
}
/** call on every standard material that lives inside the ground */
export function arena<T extends THREE.Material>(m: T): T {
  teach(); m.defines = { ...(m.defines ?? {}), ARENA: '' }; const old = m.onBeforeCompile, own = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey.bind(m) : (): string => old.toString(); m.customProgramCacheKey = (): string => `arena${own()}`; m.onBeforeCompile = (s, r): void => { old.call(m, s, r); for (const k of ['uPSun', 'uPLow', 'uSunSel', 'uSunW', 'uHasSun', 'uMid', 'uWet'] as const) s.uniforms[k] = LU[k]; s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${LIGHT_GLSL}`); }; return m;
}
/** for everything in a group that has not been told yet */
export function arenaAll(g: THREE.Object3D): void { g.traverse((o) => { const m = (o as THREE.Mesh).material; for (const k of Array.isArray(m) ? m : m ? [m] : []) if (k instanceof THREE.MeshStandardMaterial && !('ARENA' in (k.defines ?? {}))) arena(k); }); }
