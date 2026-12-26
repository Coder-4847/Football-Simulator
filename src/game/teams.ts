import { mulberry } from '../core/math';
import { FORMATIONS, misfit, type Role } from '../sim/formation';
import { PRO, type Skill } from '../sim/world';
import type { Club } from './clubs';

export interface Player { name: string; number: number; role: Role; skill: Skill; stars: number; rating: number; strong: 0 | 1 }
export interface Team { club: Club; formation: string; rating: number; /** the first eleven follow the formation's slots, the rest sit on the bench */ players: Player[] }
/** strength and favourite shape of each invented club */
const FORM: Record<string, [number, string]> = { cot: [83, '4-2-3-1'], mer: [86, '4-3-3'], sky: [88, '4-3-3'], hig: [86, '4-3-3'], cas: [89, '4-3-3'], bar: [87, '4-3-3'], zeb: [83, '3-5-2'], wes: [82, '4-2-3-1'], par: [87, '4-3-3'], isa: [87, '4-2-3-1'], nav: [84, '4-3-3'], bis: [86, '3-5-2'], ams: [81, '4-3-3'], cly: [79, '4-3-3'], rib: [82, '4-4-2'], kin: [85, '4-2-3-1'], sev: [84, '4-3-3'], man: [84, '5-3-2'], lar: [78, '4-4-2'], bos: [80, '4-2-3-1'] };
const NAMES = 'Marquez Okafor Lindqvist Tanaka Duarte Brandt Varga Costa Hale Ito Moreau Petrov Adeyemi Kowal Santoro Vidal Hansen Nakata Osei Ferrer Keller Dubois Ramos Pinto Larsen Mbaye Conti Novak Reyes Silva Walsh Ortega Sato Bauer Rossi Eriksen Diallo Morita Jansen Carvalho Weiss Fontaine Bello Greco Nilsen Baptiste Horvat Mendes Sorensen Traoure Vance Quaye Ibarra Lund Marchetti Kessler Asante Romero Falk Yamada Bergman Toure Aydin Popov Rinaldi Soto Haddad Ekberg Castell Wren Mercer Fofana Zeman Leclair Barros Olsen Kato Navarro Draper Sissoko Amaral Vogt Pereda Holt Tamura Engel Coulter Benitez Sarr Lorenz'.split(' ');
const BENCH: Role[] = ['GK', 'CB', 'LB', 'DM', 'CM', 'RW', 'ST'];
/** what each position is good at, added to the club's level */
const BIAS: Record<string, Partial<Skill>> = {
  GK: { keeping: 0, agility: 0, acceleration: -3, passing: -10, shooting: -40, control: -14, pace: -14, strength: 0 }, CB: { strength: 7, pace: -5, passing: -4, shooting: -28, control: -7, agility: -8 }, LB: { pace: 4, stamina: 5, shooting: -18, strength: -4 }, LWB: { pace: 5, stamina: 7, shooting: -15, strength: -4 }, DM: { strength: 4, passing: 2, stamina: 5, shooting: -10, pace: -6 }, CM: { passing: 4, control: 2, stamina: 6, shooting: -4, pace: -4 }, AM: { passing: 5, control: 5, shooting: 1, strength: -8 }, LM: { pace: 5, control: 2, stamina: 4, shooting: -4, strength: -7 }, LW: { pace: 7, acceleration: 7, agility: 6, control: 5, shooting: 0, strength: -9 }, ST: { shooting: 6, pace: 4, strength: 3, passing: -6 },
};
const base = (r: Role): string => ({ RB: 'LB', RWB: 'LWB', RM: 'LM', RW: 'LW' } as Record<string, string>)[r] ?? r;
function player(r: () => number, role: Role, level: number, name: string, number: number): Player {
  const b = BIAS[base(role)]!, mine = level + (r() + r() - 1) * 5, one = (k: keyof Skill): number => Math.max(30, Math.min(97, Math.round(mine + ((b[k] as number | undefined) ?? 0) + (r() + r() - 1) * 5))), skill: Skill = { ...PRO, pace: one('pace'), acceleration: one('acceleration'), agility: one('agility'), stamina: one('stamina'), passing: one('passing'), shooting: one('shooting'), control: one('control'), strength: one('strength'), weakFoot: 0.35 + 0.5 * r(), keeping: role === 'GK' ? one('keeping') : 15 };
  const left = role[0] === 'L' ? r() < 0.8 : r() < 0.2, flair = { LW: 1.6, AM: 1.4, ST: 0.7, LM: 1, CM: 0.4, LB: 0.2, LWB: 0.4 }[base(role)] ?? -0.6; return { name, number, role, skill, stars: role === 'GK' ? 1 : Math.max(1, Math.min(5, Math.round(2 + flair + (mine - 82) * 0.13 + (r() - 0.5)))), rating: Math.round(mine), strong: left ? 0 : 1 };
}
const seedOf = (s: string): number => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const cache = new Map<string, Team>();
/** eighteen players, the same ones every time */
export function teamOf(club: Club): Team {
  const old = cache.get(club.id); if (old) return old; const [rating, formation] = FORM[club.id] ?? [80, '4-4-2'], r = mulberry(seedOf(club.id)), pool = NAMES.slice(); for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j]!, pool[i]!]; }
  const N: Partial<Record<Role, number[]>> = { GK: [1, 13], LB: [3, 12], LWB: [3], RB: [2], RWB: [2], CB: [5, 4, 15, 6], DM: [6, 16, 14], CM: [8, 18, 20], AM: [10], LM: [11], RM: [7], LW: [11], RW: [7, 17], ST: [9, 19, 21] }, used = new Set<number>(), num = (q: Role): number => { let n = (N[q] ?? []).find((k) => !used.has(k)) ?? 22; while (used.has(n)) n++; used.add(n); return n; };
  const roles = [...FORMATIONS[formation]!.map((s) => s.role), ...BENCH], team: Team = { club, formation, rating, players: roles.map((q, i) => player(r, q, rating - (i > 10 ? 5 : 0), pool[i]!, num(q))) }; cache.set(club.id, team); return team;
}
/** the squad with the chosen eleven (shirt numbers) at the front */
export function pickEleven(t: Team, nums?: number[]): Player[] | null {
  if (!nums) return null; const a = nums.map((n) => t.players.find((p) => p.number === n)); if (a.length !== 11 || a.some((p) => !p) || new Set(a).size !== 11 || a.filter((p) => p!.role === 'GK').length !== 1 || a[0]!.role !== 'GK') return null; return [...(a as Player[]), ...t.players.filter((p) => !a.includes(p))];
}
/** eighteen in order for this shape: the saved eleven if there is one, else the best fit */
export function lineFor(t: Team, shape: string, saved: Record<string, number[]> = {}): Player[] { const p = pickEleven(t, saved[`${t.club.id}/${shape}`]); return p ?? [...lineUp(t.players.slice(0, 11), shape), ...t.players.slice(11)]; }
/** puts the best-suited of the first eleven into the slots of another shape */
export function lineUp(eleven: Player[], formation: string): Player[] {
  const slots = FORMATIONS[formation]!, left = eleven.slice(), out: Player[] = []; const order = slots.map((_, i) => i).sort((a, b) => Number(slots[b]!.role === 'GK') - Number(slots[a]!.role === 'GK') || Math.abs(slots[b]!.side) - Math.abs(slots[a]!.side));
  for (const i of order) { const s = slots[i]!; let k = 0, c = 9; left.forEach((p, j) => { const e = misfit(p.role, s.role) - p.rating * 0.002; if (e < c) { c = e; k = j; } }); out[i] = left.splice(k, 1)[0]!; } return out;
}
