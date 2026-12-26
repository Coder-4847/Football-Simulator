import { mulberry } from '../core/math';
import { CLUBS } from './clubs';
import { teamOf } from './teams';

/** a played tie: goals, and penalties if it needed them */
export interface Tie { a: string; b: string; s?: [number, number]; p?: [number, number] }
export type Format = 'groups' | 'knockout';
export interface Cup { format: Format; clubs: string[]; me: string; seed: number; rounds: Tie[][]; at: number }
export interface Row { id: string; p: number; w: number; d: number; l: number; f: number; a: number; pts: number }
const PAIRS = [[[0, 1], [2, 3]], [[0, 2], [3, 1]], [[3, 0], [1, 2]]] as const;

/** sixteen clubs, ours included; the strongest are kept apart */
export function newCup(me: string, format: Format, seed: number): Cup {
  const r = mulberry(seed), rest = CLUBS.map((c) => c.id).filter((c) => c !== me); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rest[i], rest[j]] = [rest[j]!, rest[i]!]; }
  const all = [me, ...rest.slice(0, 15)].sort((a, b) => rate(b) - rate(a)), pots = [0, 1, 2, 3].map((k) => all.slice(k * 4, k * 4 + 4)); for (const p of pots) for (let i = 3; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j]!, p[i]!]; }
  const clubs = [0, 1, 2, 3].flatMap((g) => pots.map((p) => p[g]!)), c: Cup = { format, clubs, me, seed, rounds: [], at: 0 };
  c.rounds.push(format === 'groups' ? groupRound(c, 0) : [0, 1, 2, 3].flatMap((g) => { const o = clubs.slice(g * 4, g * 4 + 4); return [{ a: o[0]!, b: o[3]! }, { a: o[1]!, b: o[2]! }]; })); return c;
}
const rate = (id: string): number => teamOf(CLUBS.find((c) => c.id === id)!).rating;
const groupRound = (c: Cup, n: number): Tie[] => [0, 1, 2, 3].flatMap((g) => PAIRS[n]!.map(([x, y]) => ({ a: c.clubs[g * 4 + x]!, b: c.clubs[g * 4 + y]! })));
export const total = (c: Cup): number => (c.format === 'groups' ? 6 : 4);
/** may this round end level? */
export const inGroups = (c: Cup, n = c.at): boolean => c.format === 'groups' && n < 3;
export const roundName = (c: Cup, n = c.at): string => (inGroups(c, n) ? `Group match ${n + 1}` : ['Final', 'Semi-final', 'Quarter-final', 'Round of 16'][total(c) - 1 - n]!);
export const mine = (c: Cup): Tie | null => (c.at < c.rounds.length ? (c.rounds[c.at]!.find((t) => !t.s && (t.a === c.me || t.b === c.me)) ?? null) : null);
export const winner = (t: Tie): string | null => (!t.s ? null : t.s[0] !== t.s[1] ? (t.s[0] > t.s[1] ? t.a : t.b) : t.p ? (t.p[0] > t.p[1] ? t.a : t.b) : null);
export function groupTable(c: Cup, g: number): Row[] {
  const l = c.clubs.slice(g * 4, g * 4 + 4), T = new Map(l.map((id) => [id, { id, p: 0, w: 0, d: 0, l: 0, f: 0, a: 0, pts: 0 } as Row])); for (const t of c.rounds.slice(0, 3).flat()) { const x = T.get(t.a), y = T.get(t.b); if (!x || !y || !t.s) continue; for (const [q, f, a] of [[x, t.s[0], t.s[1]], [y, t.s[1], t.s[0]]] as const) { q.p++; q.f += f; q.a += a; if (f > a) { q.w++; q.pts += 3; } else if (f === a) { q.d++; q.pts++; } else q.l++; } }
  return [...T.values()].sort((x, y) => y.pts - x.pts || y.f - y.a - (x.f - x.a) || y.f - x.f || rate(y.id) - rate(x.id) || (x.id < y.id ? -1 : 1));
}
/** a likely score for a match nobody plays */
export function simulate(a: string, b: string, r: () => number, level: boolean): Pick<Tie, 's' | 'p'> {
  const d = (rate(a) - rate(b)) * 0.055, goals = (m: number): number => { let k = 0, p = r(); const e = Math.exp(-m); while (p > e && k < 9) { k++; p *= r(); } return k; }, s: [number, number] = [goals(1.4 * Math.exp(d)), goals(1.25 * Math.exp(-d))]; if (s[0] !== s[1] || level) return { s };
  const p: [number, number] = [3 + Math.floor(r() * 3), 3 + Math.floor(r() * 3)]; if (p[0] === p[1]) p[r() < 0.5 ? 0 : 1] += p[0] === 5 ? -1 : 1; return { s, p };
}
/** our result goes in, everybody else plays, and the next round is drawn */
export function report(c: Cup, s?: [number, number], p?: [number, number]): void {
  const now = c.rounds[c.at]!, m = mine(c), r = mulberry(c.seed + 7919 * (c.at + 1)); if (m && s) { m.s = s; if (p) m.p = p; } for (const t of now) if (!t.s) Object.assign(t, simulate(t.a, t.b, r, inGroups(c))); c.at++; if (c.at >= total(c)) return;
  if (inGroups(c)) c.rounds.push(groupRound(c, c.at)); else if (c.format === 'groups' && c.at === 3) { const G = [0, 1, 2, 3].map((g) => groupTable(c, g)), q = (g: number, i: number): string => G[g]![i]!.id; c.rounds.push([{ a: q(0, 0), b: q(1, 1) }, { a: q(2, 0), b: q(3, 1) }, { a: q(1, 0), b: q(0, 1) }, { a: q(3, 0), b: q(2, 1) }]); }
  else { const w = now.map((t) => winner(t)!); c.rounds.push(Array.from({ length: w.length / 2 }, (_, i) => ({ a: w[i * 2]!, b: w[i * 2 + 1]! }))); }
}
/** still in it? */
export const alive = (c: Cup): boolean => c.at < total(c) && !!mine(c);
export const champion = (c: Cup): string | null => (c.at >= total(c) ? winner(c.rounds[total(c) - 1]![0]!) : null);
