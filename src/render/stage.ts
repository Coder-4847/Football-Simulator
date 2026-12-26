import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { BlendFunction, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, BloomEffect, VignetteEffect, HueSaturationEffect, BrightnessContrastEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

import { FLOOD_COL, FLOOD_POW, LU, MOODS, type Mood, type Time, type Weather } from './light';
import type { LightBake } from './stadium';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export interface Preset { scale: number; shadow: number; ao: boolean; bloom: boolean; msaa: number; blades: number; /** floodlights that throw shadows */ floods: number; /** share of the spectators drawn */ crowd: number; rain: number; kit: number }
export const PRESETS: Record<Quality, Preset> = {
  low: { scale: 0.75, shadow: 1024, ao: false, bloom: false, msaa: 0, blades: 0, floods: 1, crowd: 0.55, rain: 2500, kit: 768 },
  medium: { scale: 1, shadow: 2048, ao: false, bloom: true, msaa: 2, blades: 60000, floods: 2, crowd: 0.85, rain: 5000, kit: 1152 },
  high: { scale: 1, shadow: 4096, ao: true, bloom: true, msaa: 4, blades: 140000, floods: 3, crowd: 1, rain: 9000, kit: 1536 },
  ultra: { scale: 1.5, shadow: 4096, ao: true, bloom: true, msaa: 4, blades: 260000, floods: 4, crowd: 1, rain: 14000, kit: 2048 },
};
const FLOODS = [[0.62, 0.62, 0.5], [-0.62, 0.62, 0.5], [-0.62, 0.62, -0.5], [0.62, 0.62, -0.5]].map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize());

/** Renderer, daylight, shadows and the film pipeline. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.1, 600); /** the sun when there is one, and four floodlights */ readonly lamps: THREE.DirectionalLight[] = []; readonly dirs: THREE.Vector3[] = []; private bases: THREE.Matrix4[] = []; mood: Mood = MOODS['day-clear']; private skies = new Map<string, THREE.DataTexture>(); private envRT: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null; quality: Quality = 'high'; private bloom: BloomEffect | null = null;
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.toneMapping = THREE.NoToneMapping;
    for (let i = 0; i < 5; i++) { const l = new THREE.DirectionalLight('#fff', 0), c = l.shadow.camera; c.near = 1; c.far = 120; l.shadow.bias = -0.00025; l.shadow.normalBias = 0.012; l.shadow.radius = i ? 3.2 : 1.6; l.visible = false; this.lamps.push(l); this.dirs.push(new THREE.Vector3(0, 1, 0)); this.bases.push(new THREE.Matrix4()); this.scene.add(l, l.target); }
    this.scene.fog = new THREE.Fog('#c9d8e6', 120, 420);
  }
  private async loadSky(url: string): Promise<THREE.DataTexture> {
    const old = this.skies.get(url); if (old) return old; const t = await new HDRLoader().setDataType(THREE.FloatType).loadAsync(url), d = t.image.data as Float32Array;
    // the sun disc is handled by the directional light; keep it out of the ambient
    for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i]!, d[i + 1]!, d[i + 2]!); if (m > 6) { const k = 6 / m; d[i]! *= k; d[i + 1]! *= k; d[i + 2]! *= k; } } t.mapping = THREE.EquirectangularReflectionMapping; this.skies.set(url, t); return t;
  }
  /** time of day and weather; the stadium's baked light comes with it */
  async setMood(time: Time, weather: Weather, bake: LightBake, base: string): Promise<void> {
    const m = MOODS[`${time}-${weather}`], sky = await this.loadSky(base + m.sky), f = this.scene.fog as THREE.Fog; this.mood = m; this.scene.background = sky; this.scene.backgroundIntensity = m.show; this.scene.backgroundRotation.set(0, m.turn, 0);
    f.color.set(m.fog); f.near = m.wet ? 50 : 130; f.far = m.fogFar; const L = LU, D = this.dirs, sun = m.sun ? new THREE.Vector3(...m.sun) : null; D[0]!.copy(sun ?? FLOODS[0]!); for (let i = 0; i < 4; i++) D[i + 1]!.copy(FLOODS[i]!);
    this.lamps.forEach((l, i) => { l.color.set(i ? FLOOD_COL : m.sunCol); l.intensity = i ? m.flood * FLOOD_POW : m.sunPow; l.visible = l.intensity > 0.01; this.bases[i]!.lookAt(D[i]!, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); }); this.shadows();
    L.uPSun.value = bake.floorSun; L.uPLow.value = bake.floor; L.uMid.value = bake.mid; L.uSunSel.value.set(m.baked ? 0 : 1, m.baked ? 1 : 0); L.uSunW.value.copy(D[0]!); L.uHasSun.value = sun ? 1 : 0; L.uWet.value = m.wet; L.uDark.value = m.dark; L.uFogC.value.set(m.fog); L.uFogR.value.set(f.near, f.far);
    L.uAmb.value.setRGB(...m.amb).multiplyScalar(m.env); L.uSunE.value.set(m.sunCol).multiplyScalar(m.sunPow / Math.PI); L.uFloodE.value.set(FLOOD_COL).multiplyScalar((m.flood * FLOOD_POW * 4 * 0.62) / Math.PI); if (this.bloom) { this.bloom.intensity = 0.35 + 0.45 * m.dark; }
  }
  /** what the middle of the pitch sees, stands and all, becomes the ambient light and the reflections */
  capture(hide: THREE.Object3D[]): void {
    const m = this.mood, was = hide.map((o) => o.visible), pm = new THREE.PMREMGenerator(this.renderer), fog = this.scene.fog; hide.forEach((o) => (o.visible = false)); this.scene.fog = null; this.scene.backgroundIntensity = m.env; this.scene.environment = null; const rt = pm.fromScene(this.scene, 0, 0.5, 900, { size: 128, position: new THREE.Vector3(0, 1.6, 0) } as never); this.envRT?.dispose(); this.envRT = rt; this.scene.environment = rt.texture; this.scene.environmentIntensity = 1; this.scene.backgroundIntensity = m.show; this.scene.fog = fog; hide.forEach((o, i) => (o.visible = was[i]!)); pm.dispose();
  }
  private shadows(): void { const p = PRESETS[this.quality], sun = this.mood.sunPow > 0; this.lamps.forEach((l, i) => { const on = l.visible && (i === 0 ? true : i <= (sun ? Math.max(1, p.floods - 2) : p.floods)), px = i ? Math.min(2048, p.shadow) : p.shadow; l.castShadow = on; if (l.shadow.mapSize.x !== px) { l.shadow.mapSize.set(px, px); l.shadow.map?.dispose(); l.shadow.map = null; } }); }
  /** share of the full resolution in use */ sharp = 1; private ft = 0; private fn = 0; private good = 0; private trust = 6;
  private ratio(): number { return Math.min(window.devicePixelRatio * PRESETS[this.quality].scale, 2) * this.sharp; }
  /** drops the resolution when frames run late, and tries more again after a calm spell; a step that fails makes it wait longer */
  adapt(sec: number): void {
    if (sec > 0.25) return; this.ft += sec; if (++this.fn < 40) return; const ms = (this.ft / this.fn) * 1000; this.good = ms < 17.6 ? this.good + this.ft : 0; this.ft = this.fn = 0; if (ms > 19.5 && this.sharp > 0.56) { if (this.raised) this.trust = Math.min(90, this.trust * 2); this.raised = false; this.sharpen(Math.max(0.55, this.sharp * (ms > 28 ? 0.8 : 0.9))); } else if (this.sharp < 1 && this.good > this.trust) { this.raised = true; this.good = 0; this.sharpen(Math.min(1, this.sharp * 1.09)); }
  }
  private raised = false;
  sharpen(k: number): void { if (k === this.sharp) return; this.sharp = k; this.renderer.setPixelRatio(this.ratio()); this.resize(); }
  /** a first guess from the name of the graphics card */
  suggest(): Quality { const g = this.renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); return /swiftshader|llvmpipe|basic render|software/i.test(n) ? 'low' : /mali|adreno|powervr|intel(?!.*\barc\b)|radeon\(tm\) (graphics|vega)/i.test(n) ? 'medium' : 'high'; }
  setQuality(q: Quality): void {
    this.quality = q; this.sharp = 1; this.good = 0; const p = PRESETS[q], r = this.renderer; r.setPixelRatio(this.ratio()); this.shadows();
    this.composer?.dispose(); const c = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: Math.min(p.msaa, r.capabilities.maxSamples) }); c.addPass(new RenderPass(this.scene, this.camera));
    if (p.ao) { const ao = new N8AOPostPass(this.scene, this.camera, 1, 1); ao.configuration.aoRadius = 0.6; ao.configuration.distanceFalloff = 0.6; ao.configuration.intensity = 2.4; ao.configuration.halfRes = q !== 'ultra'; ao.configuration.gammaCorrection = false; c.addPass(ao); }
    this.bloom = p.bloom ? new BloomEffect({ intensity: 0.35 + 0.45 * this.mood.dark, luminanceThreshold: 1.1, luminanceSmoothing: 0.3, mipmapBlur: true, radius: 0.6 }) : null;
    const fx = [...(this.bloom ? [this.bloom] : []), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), new HueSaturationEffect({ saturation: 0.04 }), new BrightnessContrastEffect({ contrast: 0.05 }), new VignetteEffect({ darkness: 0.32, offset: 0.32, blendFunction: BlendFunction.NORMAL })];
    c.addPass(new EffectPass(this.camera, ...fx)); c.addPass(new EffectPass(this.camera, new SMAAEffect())); this.composer = c; this.resize();
  }
  resize(): void { const w = window.innerWidth, h = window.innerHeight; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h, false); this.composer?.setSize(w, h, false); }
  /** keep the shadow map tight around the action and snapped to texels so edges do not crawl */
  focus(x: number, z: number, r: number): void {
    this.lamps.forEach((l, i) => {
      if (!l.visible || !l.castShadow) { l.position.copy(this.dirs[i]!).multiplyScalar(60); l.target.position.set(0, 0, 0); return; } const c = l.shadow.camera; if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); } const B = this.bases[i]!;
      const t = (2 * r) / l.shadow.mapSize.x, v = new THREE.Vector3(x, 0, z), inv = B.clone().invert(); v.applyMatrix4(inv); v.x = Math.round(v.x / t) * t; v.y = Math.round(v.y / t) * t; v.applyMatrix4(B); l.target.position.copy(v); l.position.copy(v).addScaledVector(this.dirs[i]!, 60);
    });
  }
  render(dt: number): void { LU.uTime.value += dt; this.composer!.render(dt); }
}
