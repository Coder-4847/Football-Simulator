/** Timed movement drills. A gate is a pair of poles; run between them in order. */
export interface Gate { x: number; z: number; /** direction of travel through the gate */ a: number; w: number }
export interface Course { id: string; name: string; blurb: string; start: { x: number; z: number; face: number }; gates: Gate[]; /** run it with the ball */ ball?: boolean; gold: number; silver: number; bronze: number }
const R = Math.PI / 2;
const slalom: Gate[] = Array.from({ length: 8 }, (_, i) => ({ x: -21 + i * 6.2, z: i % 2 ? 1.9 : -1.9, a: R, w: 2.6 }));
export const COURSES: Course[] = [
  { id: 'sprint', name: '40m Sprint', blurb: 'Straight-line pace. Hold sprint and time your first step.', start: { x: -23, z: 6, face: R }, gates: [{ x: -20, z: 6, a: R, w: 3 }, { x: 0, z: 6, a: R, w: 3 }, { x: 20, z: 6, a: R, w: 3 }], gold: 5.1, silver: 5.5, bronze: 6.3 },
  { id: 'slalom', name: 'Slalom', blurb: 'Weave through the poles. Too much sprint runs you wide.', start: { x: -26, z: -1.9, face: R }, gates: [...slalom, { x: 28.6, z: 0, a: R, w: 3 }], gold: 10, silver: 11.5, bronze: 14 },
  { id: 'cuts', name: 'Cut & Turn', blurb: 'Hard turns and hairpins. Release sprint early, then explode out.', start: { x: -18, z: 14, face: R }, gates: [{ x: -14, z: 14, a: R, w: 3 }, { x: 2, z: 14, a: R, w: 3 }, { x: 5, z: 10, a: Math.PI, w: 3 }, { x: -2, z: 6, a: -R, w: 3 }, { x: -12, z: 1, a: -R, w: 3 }, { x: -9, z: -6, a: R, w: 3 }, { x: 8, z: -6, a: R, w: 3 }, { x: 16, z: 0, a: 0, w: 3 }, { x: 10, z: 7, a: -R, w: 3 }], gold: 12.4, silver: 14, bronze: 17 },
  { id: 'dribble', name: 'Dribble Slalom', blurb: 'The slalom again, now with the ball. Small touches beat big ones.', ball: true, start: { x: -26, z: 0, face: R }, gates: [...Array.from({ length: 7 }, (_, i) => ({ x: -21 + i * 7, z: i % 2 ? 2.1 : -2.1, a: R, w: 3.2 })), { x: 28, z: 0, a: R, w: 3.4 }], gold: 12.6, silver: 14, bronze: 17 },
];
/** did the segment p->q pass forwards through the gate? */
export function crossed(g: Gate, px: number, pz: number, qx: number, qz: number): boolean {
  const fx = Math.sin(g.a), fz = Math.cos(g.a), d0 = (px - g.x) * fx + (pz - g.z) * fz, d1 = (qx - g.x) * fx + (qz - g.z) * fz;
  if (d0 >= 0 || d1 < 0) return false; const t = d0 / (d0 - d1), x = px + (qx - px) * t - g.x, z = pz + (qz - pz) * t - g.z; return Math.abs(x * fz - z * fx) <= g.w / 2;
}
export type Medal = 'gold' | 'silver' | 'bronze' | null;
export const medal = (c: Course, t: number): Medal => (t <= c.gold ? 'gold' : t <= c.silver ? 'silver' : t <= c.bronze ? 'bronze' : null);
