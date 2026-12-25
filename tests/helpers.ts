import { readFileSync } from 'node:fs';
import { makeSkeleton, MotionDB } from '../src/anim/motion';
const ab = (p: string): ArrayBuffer => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
export function loadDB(): MotionDB {
  const p = ab('public/assets/player.bin'), n = new DataView(p).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(p, 4, n)));
  return new MotionDB(ab('public/assets/motion.bin'), makeSkeleton(h.rest, h.parents));
}
export const STAR = { pace: 90, acceleration: 88, agility: 86, stamina: 84 };
