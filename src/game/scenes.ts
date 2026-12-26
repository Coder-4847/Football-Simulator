import { noInput, type MoveInput, type MoveState } from '../sim/player';
import type { World } from '../sim/world';
import type { BallView } from '../render/ball';
import type { Pitch } from '../render/pitch';
import type { Stadium } from '../render/stadium';
import { closeUp, dolly, angle, goalClips, pace, type Step } from './director';
import type { Tape } from './replay';
import type { Squad } from './squad';

export interface Set { world: World; squad: Squad; ball: BallView; tape: Tape; pitch: Pitch; stadium: Stadium; /** words over the picture */ say: (html: string, kind: string) => void; tag: (on: boolean) => void }
type Walker = { s: MoveState; i: MoveInput };
const man = (x: number, z: number, face: number, v = 0): Walker => ({ s: { x, z, vx: 0, vz: Math.cos(face) * v, face, energy: 1 }, i: { ...noInput(), mx: Math.sin(face) * v, mz: Math.cos(face) * v } });

/** plays part of the tape */
export function clip(g: Set, from: number, to: number, cam: Step['cam'], speed: (t: number) => number, wipe = true): Step {
  let at = from; const nets = g.tape.marks.filter((m) => m.kind === 'net' && m.t > from && m.t < to), fired = new Set0(); const len = (): number => { let t = from, n = 0; while (t < to && n < 6000) { t += speed(t) / 60; n++; } return n / 60; };
  return { dur: len(), freeze: true, wipe, cam, enter: () => { at = from; g.tag(true); g.tape.show(at, 1 / 60, g.squad, g.ball); }, tick: (_t, dt) => { const d = dt * speed(at); at = Math.min(to, at + d); for (const m of nets) if (at >= m.t && !fired.has(m.t)) { fired.add(m.t); g.pitch.netHit(m.x, m.y, m.z, m.vx, m.vy, m.vz); } g.tape.show(at, Math.max(d, 1e-4), g.squad, g.ball); }, leave: () => { g.tag(false); g.squad.restore(); } };
}
class Set0 { private l: number[] = []; has(n: number): boolean { return this.l.includes(n); } add(n: number): void { this.l.push(n); } }

export function goal(g: Set, scorer: number, team: 0 | 1, n: number, replays: boolean): Step[] {
  const at = (): { x: number; z: number; yaw: number } => { const v = g.squad.list[scorer]!; return { x: v.view.x, z: v.view.z, yaw: v.anim.yaw }; }, sg = n % 2 ? 0.55 : -0.6, fans = g.stadium.fanSpot(team), l: Step[] = [{ dur: 1.15 }, { dur: 2.5, cam: closeUp(at, 4.1, 33, sg) }, { dur: 0.95, cam: dolly(fans.pos, [fans.pos[0]! + 1.2, fans.pos[1]! + 0.3, fans.pos[2]!], fans.look, fans.look, 1, 24, 22) }];
  // the clips are cut when they are needed, once the tape has the whole goal
  if (replays) l.push({ dur: 0.01, freeze: true, wipe: true }); return l;
}
export function goalReplay(g: Set, scorer: number, n: number): Step[] { return goalClips(g.tape, scorer, n).map((c) => clip(g, c.from, c.to, angle(c.angle, g.ball.mesh, c.m, c.s), (t) => pace(t, c.hit, c.end, c.slow))); }

export function kickoff(g: Set, title: string, teams: [string, string]): Step[] {
  const w = g.world, S = g.squad, home = w.actors.filter((a) => a.active && a.team === 0), away = w.actors.filter((a) => a.active && a.team === 1); let men: Walker[] = [], refs: Walker[] = [];
  const place = (f: (k: number, t: 0 | 1) => Walker, r: (k: number) => Walker): void => { men = []; for (const [l, t] of [[home, 0], [away, 1]] as const) l.forEach((a, k) => { men[a.id] = f(k, t); S.pose(a.id, men[a.id]!.s); }); refs = [0, 1, 2].map(r); refs.forEach((q, k) => S.refs.pose(k, q.s)); }, go = (_t: number, dt: number): void => { S.act(men, dt); S.refs.act(refs, dt); }, warm = (n: number): void => { for (let i = 0; i < n; i++) go(0, 1 / 60); };
  const row = (): void => { place((k, t) => man((t ? 1 : -1) * (2.5 + k * 0.92), -12, 0), (k) => man((k ? (k === 1 ? 1 : -1) : 0) * 0.95, -12, 0)); warm(50); }; const V = 0.31;
  return [
    { dur: 5.4, freeze: true, cam: dolly([-34, 31, 36], [16, 17, 26], [14, 0, -14], [2, 3, -34], 5.4, 50, 42), enter: () => { g.ball.mesh.visible = false; place((k, t) => man(t ? 1.25 : -1.25, -43.5 - k * 1.3, 0), () => man(0, -41.5, 0)); warm(20); g.say(title, 'title'); }, tick: go },
    { dur: 6, freeze: true, wipe: true, cam: dolly([3.3, 1.25, -27.5], [2.3, 1.45, -23.5], [0, 1.35, -42], [-0.2, 1.25, -34], 6, 34), enter: () => { g.say('', ''); place((k, t) => man(t ? 1.2 : -1.2, -41.6 - k * 1.28, 0, V), (k) => man((k ? (k === 1 ? 1 : -1) : 0) * 0.95, -39.6, 0, V)); warm(40); }, tick: go },
    { dur: 4.4, freeze: true, cam: dolly([-12.4, 1.62, -8.9], [-3.2, 1.62, -8.9], [-12.0, 1.5, -12], [-2.8, 1.5, -12], 4.4, 36), enter: () => { row(); g.say(teams[0], 'squad'); }, tick: go },
    { dur: 4.4, freeze: true, cam: dolly([3.2, 1.62, -8.9], [12.4, 1.62, -8.9], [2.8, 1.5, -12], [12.0, 1.5, -12], 4.4, 36), enter: () => g.say(teams[1], 'squad away'), tick: go, leave: () => g.say('', '') },
  ];
}
/** the referee's book */
export function booking(g: Set): Step[] { const r = (): { x: number; z: number; yaw: number } => { const o = g.squad.refs.list[0]!; return { x: o.s.x, z: o.s.z, yaw: o.anim.yaw }; }; return [{ dur: 2.3, cam: closeUp(r, 4.4, 33, 0.35, 1.6, 1.45) }]; }
/** walking off at half time and full time */
export function whistle(g: Set, who: number): Step[] { const v = (): { x: number; z: number; yaw: number } => { const q = g.squad.list[who]!; return { x: q.view.x, z: q.view.z, yaw: q.anim.yaw }; }; return [{ dur: 2.6, cam: closeUp(v, 5.2, 34, 0.5, 1.5, 1.15) }]; }
/** the last few seconds again, with the viewer choosing the camera */
export function again(g: Set, a: () => { from: number; to: number }): { m: { x: number; z: number }; s: number; from: number; to: number } { const { from, to } = a(), m = g.tape.marks.filter((q) => (q.kind === 'shot' || q.kind === 'kick') && q.t > from).pop() ?? { x: g.ball.mesh.position.x, z: g.ball.mesh.position.z }; return { m, s: Math.sign(m.x) || 1, from, to: Math.min(to, g.tape.to) }; }
