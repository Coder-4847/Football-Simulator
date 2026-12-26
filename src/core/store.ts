import type { AssistLevel } from '../sim/kick';
import type { CamId } from '../render/camera';
import type { Quality } from '../render/stage';
import type { VenueId } from '../game/clubs';
import type { Time, Weather } from '../render/light';
import type { Cup } from '../game/cup';
import { KEYMAP, PADMAP, type KeyMap, type PadMap } from '../input/input';
export interface Save { quality: Quality; cam: CamId; camHeight: number; camZoom: number; vibration: boolean; deadzone: number; volume: number; club: string; hints: boolean; fps: boolean; passAssist: AssistLevel; shotAssist: AssistLevel; mates: number; defenders: number; keeper: boolean; best: Record<string, number>; /** skill moves learned: 1 right, 2 left */ skills: Record<string, number>; rival: string; level: number; half: number; shape: string; switching: 'auto' | 'air' | 'manual'; /** where, when and in what weather matches are played */ venue: 'home' | VenueId; time: Time; weather: Weather; /** play in the away strip */ away: boolean; replays: boolean; scenes: boolean; crowd: number; pad: PadMap; keys: KeyMap; /** lower the resolution to keep the frame rate */ adapt: boolean; /** cup rules in a friendly */ decide: boolean; /** elevens chosen by hand, by club and shape */ elevens: Record<string, number[]>; cup: Cup | null }
const DEF: Save = { quality: 'high', cam: 'tele', camHeight: 10, camZoom: 10, vibration: true, deadzone: 14, volume: 7, club: 'cot', hints: true, fps: false, passAssist: 'semi', shotAssist: 'semi', mates: 3, defenders: 2, keeper: true, best: {}, skills: {}, rival: 'mer', level: 1, half: 4, shape: '', switching: 'auto', venue: 'home', time: 'day', weather: 'clear', away: false, replays: true, scenes: true, crowd: 8, pad: PADMAP, keys: KEYMAP, adapt: true, decide: false, elevens: {}, cup: null }, KEY = 'football-sim-3d';
export function load(): Save { try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>; return { ...DEF, ...s, pad: { ...PADMAP, ...s.pad }, keys: { ...KEYMAP, ...s.keys } }; } catch { return { ...DEF }; } }
export function save(s: Save): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }
/** never played here before */
export const fresh = (): boolean => { try { return localStorage.getItem(KEY) === null; } catch { return true; } };
