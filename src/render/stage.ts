import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { BlendFunction, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, BloomEffect, VignetteEffect, HueSaturationEffect, BrightnessContrastEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
interface Preset { scale: number; shadow: number; ao: boolean; bloom: boolean; msaa: number; blades: number }
export const PRESETS: Record<Quality, Preset> = {
  low: { scale: 0.75, shadow: 1024, ao: false, bloom: false, msaa: 0, blades: 0 },
  medium: { scale: 1, shadow: 2048, ao: false, bloom: true, msaa: 2, blades: 60000 },
  high: { scale: 1, shadow: 4096, ao: true, bloom: true, msaa: 4, blades: 140000 },
  ultra: { scale: 1.5, shadow: 4096, ao: true, bloom: true, msaa: 4, blades: 260000 },
};
export const SUN = new THREE.Vector3(0.553, 0.743, 0.377).normalize();

/** Renderer, daylight, shadows and the film pipeline. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.1, 600); readonly sun = new THREE.DirectionalLight('#fff1dc', 4.1);
  private composer: EffectComposer | null = null; quality: Quality = 'high'; private sunBasis = new THREE.Matrix4();
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.toneMapping = THREE.NoToneMapping;
    this.sun.castShadow = true; const c = this.sun.shadow.camera; c.near = 1; c.far = 120; this.sun.shadow.bias = -0.00025; this.sun.shadow.normalBias = 0.012; this.sun.shadow.radius = 1.6; this.scene.add(this.sun, this.sun.target);
    this.scene.fog = new THREE.Fog('#c9d8e6', 120, 420); this.sunBasis.lookAt(SUN, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  }
  async loadSky(url: string): Promise<void> {
    const t = await new HDRLoader().setDataType(THREE.FloatType).loadAsync(url), d = t.image.data as Float32Array;
    // the sun disc is handled by the directional light; keep it out of the ambient
    for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i]!, d[i + 1]!, d[i + 2]!); if (m > 6) { const k = 6 / m; d[i]! *= k; d[i + 1]! *= k; d[i + 2]! *= k; } }
    t.mapping = THREE.EquirectangularReflectionMapping; const pm = new THREE.PMREMGenerator(this.renderer); this.scene.environment = pm.fromEquirectangular(t).texture; this.scene.environmentIntensity = 0.62; this.scene.background = t; this.scene.backgroundIntensity = 0.85; pm.dispose();
  }
  setQuality(q: Quality): void {
    this.quality = q; const p = PRESETS[q], r = this.renderer; r.setPixelRatio(Math.min(window.devicePixelRatio * p.scale, 2)); this.sun.shadow.mapSize.set(p.shadow, p.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.composer?.dispose(); const c = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: Math.min(p.msaa, r.capabilities.maxSamples) }); c.addPass(new RenderPass(this.scene, this.camera));
    if (p.ao) { const ao = new N8AOPostPass(this.scene, this.camera, 1, 1); ao.configuration.aoRadius = 0.6; ao.configuration.distanceFalloff = 0.6; ao.configuration.intensity = 2.4; ao.configuration.halfRes = q !== 'ultra'; ao.configuration.gammaCorrection = false; c.addPass(ao); }
    const fx = [...(p.bloom ? [new BloomEffect({ intensity: 0.35, luminanceThreshold: 1.1, luminanceSmoothing: 0.3, mipmapBlur: true, radius: 0.6 })] : []), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), new HueSaturationEffect({ saturation: 0.04 }), new BrightnessContrastEffect({ contrast: 0.05 }), new VignetteEffect({ darkness: 0.32, offset: 0.32, blendFunction: BlendFunction.NORMAL })];
    c.addPass(new EffectPass(this.camera, ...fx)); c.addPass(new EffectPass(this.camera, new SMAAEffect())); this.composer = c; this.resize();
  }
  resize(): void { const w = window.innerWidth, h = window.innerHeight; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h, false); this.composer?.setSize(w, h, false); }
  /** keep the shadow map tight around the action and snapped to texels so edges do not crawl */
  focus(x: number, z: number, r: number): void {
    const c = this.sun.shadow.camera; if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); }
    const t = (2 * r) / this.sun.shadow.mapSize.x, v = new THREE.Vector3(x, 0, z), inv = this.sunBasis.clone().invert(); v.applyMatrix4(inv); v.x = Math.round(v.x / t) * t; v.y = Math.round(v.y / t) * t; v.applyMatrix4(this.sunBasis); this.sun.target.position.copy(v); this.sun.position.copy(v).addScaledVector(SUN, 60);
  }
  render(dt: number): void { this.composer!.render(dt); }
}
