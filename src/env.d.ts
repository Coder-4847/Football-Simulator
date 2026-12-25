/// <reference types="vite/client" />
declare module 'n8ao' { import { Pass } from 'postprocessing'; import type { Camera, Scene } from 'three'; export class N8AOPostPass extends Pass { constructor(s: Scene, c: Camera, w: number, h: number); configuration: Record<string, number | boolean | string>; } }
