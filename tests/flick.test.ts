import { expect, it } from 'vitest';
import { Flick, type Flicked } from '../src/input/flick';
import { TRICKS } from '../src/sim/tricks';
const swap = (g: string): string => g.replace(/[LR]/g, (c) => (c === 'L' ? 'R' : 'L')), REL: Record<string, number> = { F: 0, R: -Math.PI / 2, B: Math.PI, L: Math.PI / 2 };
/** plays a gesture the way a thumb would: ramps out, sweeps between directions, lets go */
function thumb(g: string, face: number, wob: number, hz: number): Flicked[] {
  const f = new Flick(TRICKS), lb = g.startsWith('+'), out: Flicked[] = [], dt = 1 / hz, feed = (a: number | null, m: number, t: number): void => { for (let i = 0; i < Math.max(1, Math.round(t / dt)); i++) { const r = f.feed(a === null ? null : face + a + wob, m, face, lb, dt); if (r) out.push(r); } };
  const s = g.replace('+', ''); let last: number | null = null; feed(null, 0, 0.1);
  for (const c of s) { if (c === '_') feed(last, 1, 0.3); else if (c === ',') { feed(last, 0.5, 0.017); feed(null, 0, 0.07); last = null; } else { const to = REL[c]!; if (last === null) { feed(to, 0.4, 0.017); feed(to, 1, 0.06); } else { let d = to - last; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; for (let k = 1; k <= 4; k++) feed(last + (d * k) / 4, 1, 0.017); feed(to, 1, 0.04); } last = to; } }
  feed(null, 0, 0.4); return out;
}
it('every gesture is read as its own move, on both sides, facing any way, with a sloppy thumb', () => {
  const bad: string[] = []; for (const t of TRICKS) { if (t.g.includes('SHOT')) continue; for (const [g, side] of [[t.g, 1], [swap(t.g), -1]] as const) for (const face of [0, 1.57, -2.2]) for (const wob of [-0.3, 0, 0.3]) for (const hz of [60, 144]) { const r = thumb(g, face, wob, hz), want = swap(t.g) === t.g ? 0 : side; if (r.length !== 1 || r[0]!.id !== t.id || r[0]!.side !== want) bad.push(`${t.id} ${g} wob ${wob} -> ${r.map((q) => q.id + q.side).join(' ') || 'nothing'}`); } }
  console.log(bad.slice(0, 20).join('\n')); expect(bad.length).toBe(0);
});
it('holding or stirring the stick does not fire twice', () => { const f = new Flick(TRICKS); let n = 0; for (let i = 0; i < 120; i++) if (f.feed(-Math.PI / 2, 1, 0, false, 1 / 60)) n++; expect(n).toBe(1); });
