import type { AssistLevel } from '../sim/kick';
import type { CamId } from '../render/camera';
import type { Quality } from '../render/stage';
export interface Save { quality: Quality; cam: CamId; camHeight: number; camZoom: number; vibration: boolean; deadzone: number; volume: number; club: string; hints: boolean; fps: boolean; passAssist: AssistLevel; shotAssist: AssistLevel; mates: number; defenders: number; keeper: boolean; best: Record<string, number>; /** skill moves learned: 1 right, 2 left */ skills: Record<string, number>; rival: string; level: number; half: number; shape: string; switching: 'auto' | 'air' | 'manual' }
const DEF: Save = { quality: 'high', cam: 'tele', camHeight: 10, camZoom: 10, vibration: true, deadzone: 14, volume: 7, club: 'cot', hints: true, fps: false, passAssist: 'semi', shotAssist: 'semi', mates: 3, defenders: 2, keeper: true, best: {}, skills: {}, rival: 'mer', level: 1, half: 4, shape: '', switching: 'auto' }, KEY = 'football-sim-3d';
export function load(): Save { try { return { ...DEF, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>) }; } catch { return { ...DEF }; } }
export function save(s: Save): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }
