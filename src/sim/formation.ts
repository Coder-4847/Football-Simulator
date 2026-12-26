/** Team shapes. depth: 0 the back line, 1 the front line. side: -1 left touchline, 1 right touchline, as the team attacks. */
export type Role = 'GK' | 'LB' | 'CB' | 'RB' | 'LWB' | 'RWB' | 'DM' | 'CM' | 'AM' | 'LM' | 'RM' | 'LW' | 'RW' | 'ST';
export interface Slot { role: Role; depth: number; side: number }
const s = (role: Role, depth: number, side: number): Slot => ({ role, depth, side }), GK = s('GK', 0, 0);
export const FORMATIONS: Record<string, Slot[]> = {
  '4-3-3': [GK, s('LB', 0.06, -0.8), s('CB', 0, -0.27), s('CB', 0, 0.27), s('RB', 0.06, 0.8), s('DM', 0.33, 0), s('CM', 0.52, -0.36), s('CM', 0.52, 0.36), s('LW', 0.9, -0.82), s('ST', 1, 0), s('RW', 0.9, 0.82)],
  '4-2-3-1': [GK, s('LB', 0.06, -0.8), s('CB', 0, -0.27), s('CB', 0, 0.27), s('RB', 0.06, 0.8), s('DM', 0.36, -0.25), s('DM', 0.36, 0.25), s('LW', 0.76, -0.82), s('AM', 0.72, 0), s('RW', 0.76, 0.82), s('ST', 1, 0)],
  '4-4-2': [GK, s('LB', 0.06, -0.8), s('CB', 0, -0.27), s('CB', 0, 0.27), s('RB', 0.06, 0.8), s('LM', 0.58, -0.82), s('CM', 0.45, -0.26), s('CM', 0.45, 0.26), s('RM', 0.58, 0.82), s('ST', 1, -0.22), s('ST', 0.94, 0.22)],
  '3-5-2': [GK, s('CB', 0, -0.48), s('CB', 0, 0), s('CB', 0, 0.48), s('LWB', 0.42, -0.9), s('DM', 0.34, 0), s('CM', 0.55, -0.34), s('CM', 0.55, 0.34), s('RWB', 0.42, 0.9), s('ST', 1, -0.22), s('ST', 0.94, 0.22)],
  '5-3-2': [GK, s('LWB', 0.1, -0.88), s('CB', 0, -0.42), s('CB', 0, 0), s('CB', 0, 0.42), s('RWB', 0.1, 0.88), s('CM', 0.42, -0.42), s('DM', 0.38, 0), s('CM', 0.42, 0.42), s('ST', 0.95, -0.22), s('ST', 0.95, 0.22)],
};
export const SHAPES = Object.keys(FORMATIONS);
/** how well a player from one position does in another: 0 at home, 1 a stranger */
const LINE: Record<Role, [number, number]> = { GK: [-9, 0], LB: [0, -1], CB: [0, 0], RB: [0, 1], LWB: [1, -1], RWB: [1, 1], DM: [1.4, 0], CM: [2, 0], AM: [2.8, 0], LM: [2.4, -1], RM: [2.4, 1], LW: [3.2, -1], RW: [3.2, 1], ST: [4, 0] };
export const misfit = (a: Role, b: Role): number => { const p = LINE[a], q = LINE[b]; return Math.min(1, Math.abs(p[0] - q[0]) * 0.28 + Math.abs(p[1] - q[1]) * (Math.abs(p[1] - q[1]) > 1 ? 0.12 : 0.3)); };
