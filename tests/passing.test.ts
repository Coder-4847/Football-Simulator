import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { angDiff, mulberry } from '../src/core/math';
import { CLUBS } from '../src/game/clubs';
import { Match } from '../src/game/match';
import { powerFor, solvePass, THROUGH_ASSIST } from '../src/sim/kick';
import type { Foe } from '../src/sim/space';
import { NORMAL, trainingAI } from '../src/sim/ai';
import { GOAL, kickBall, newBall, stepBall } from '../src/sim/ball';
import { newPad, PRO, World, type Actor } from '../src/sim/world';

const S = 1 / 120, med = (l: number[]): number => l.slice().sort((a, b) => a - b)[l.length >> 1] ?? 0, say = (...a: unknown[]): void => { const s = a.join(' '); console.log(s); if (process.env.OUT) appendFileSync(process.env.OUT, `${s}\n`); };
type Kind = 'pass' | 'through' | 'lob through';
/** one pass to a team-mate on the move, played the way people play: stick and sprint stay held after the ball has gone */
function toRunner(kind: Kind, hold: number, space: boolean, after: 'sprint' | 'loose', n = 48) {
  let got = 0, kicks = 0; const speed: number[] = [], time: number[] = [], ball: number[] = [];
  for (let s = 0; s < n; s++) {
    const w = new World(s + 1), a = w.add({ team: 0, x: -5, z: 0, face: Math.PI / 2 }), ang = ((s % 8) - 3.5) * 0.22, d = 12 + (s % 6) * 3, run = ((s % 3) - 1) * 0.45, q = w.add({ team: 0, x: -5 + Math.cos(ang) * d, z: Math.sin(ang) * d, face: Math.PI / 2 - run }); w.ai = trainingAI(NORMAL); w.give(a);
    const drive = (): void => { if (q.dash) return; q.vx = Math.cos(run) * 6; q.vz = Math.sin(run) * 6; q.face = Math.PI / 2 - run; }; let kick = -1;
    for (let k = 0; k < 120 * 6; k++) {
      const t = k * S; if (kick < 0) drive(); const T = space ? 1.2 : 0.2, am = Math.atan2(q.x + q.vx * T - a.x, q.z + q.vz * T - a.z), f = Object.assign(w.user, newPad(), { mx: Math.sin(am), mz: Math.cos(am) });
      if (kick < 0) { f.mod = kind === 'lob through'; if (t > 0.1 && t < 0.1 + hold) f[kind === 'pass' ? 'pass' : 'through'] = true; } else if (after === 'sprint') { f.mx = Math.cos(run); f.mz = Math.sin(run); f.sprint = true; } else f.mx = f.mz = 0;
      const roll = Math.hypot(w.ball.vx, w.ball.vz); w.step(S); let done = false; for (const e of w.events.splice(0)) { if (e.type === 'kick' && kick < 0) { kick = k; kicks++; } else if (kick >= 0 && e.type === 'touch' && e.by === q.id) { done = true; if ((k - kick) * S < 4) { got++; time.push((k - kick) * S); speed.push(Math.hypot(q.vx, q.vz)); ball.push(roll); } } } if (done || w.dead) break;
    }
  }
  return { rate: got / n, kicks, speed: med(speed), time: med(time), ball: med(ball) };
}
describe('passes to a team-mate on the move', () => {
  it('reach an unmarked runner while the stick and sprint are held', () => {
    for (const kind of ['pass', 'through', 'lob through'] as const) { let sum = 0, n = 0; const sp: number[] = []; for (const space of [false, true]) for (const hold of [0.1, 0.25, 0.45]) { const r = toRunner(kind, hold, space, 'sprint'); sum += r.rate; n++; sp.push(r.speed); say('sprint held', kind, space ? 'at the space' : 'at the runner', 'hold', hold, 'reached', `${Math.round(r.rate * 100)}%`, 'after', `${r.time.toFixed(1)} s, runner ${r.speed.toFixed(1)} ball ${r.ball.toFixed(1)} m/s`); } expect(sum / n, kind).toBeGreaterThan(0.9); if (kind !== 'pass') expect(Math.min(...sp), kind).toBeGreaterThan(6); }
  }, 60000);
  it('and just as well with the stick let go', () => { for (const kind of ['pass', 'through', 'lob through'] as const) { const r = toRunner(kind, 0.25, false, 'loose'); say('stick released', kind, `${Math.round(r.rate * 100)}%`, 'after', r.time.toFixed(1), 's at', r.speed.toFixed(1), 'm/s'); expect(r.rate, kind).toBeGreaterThan(0.9); } }, 60000);
});

/** clear metres either side of the straight line to a spot */
const gapTo = (w: World, o: Actor, x: number, z: number, lead = 0.4): number => { const dx = x - o.x, dz = z - o.z, l = dx * dx + dz * dz; let g = 9; for (const q of w.actors) if (q.active && q.team !== o.team && !q.keeper) { const px = q.x + q.vx * lead, pz = q.z + q.vz * lead, t = Math.max(0, Math.min(1, ((px - o.x) * dx + (pz - o.z) * dz) / l)); g = Math.min(g, Math.hypot(o.x + dx * t - px, o.z + dz * t - pz)); } return g; };
/** drops into real matches at the moment a sensible pass is on, plays it as a person would and sees who gets it */
function inMatches(b: 'pass' | 'through', seeds: number, from = 0) {
  const R = { n: 0, ours: 0, meant: 0, foe: 0, keeper: 0, out: 0, off: 0, lag: [] as number[] };
  for (let s = from + 1; s <= from + seeds; s++) {
    const w = new World(s), m = new Match({ home: CLUBS[s % 20]!, away: CLUBS[(s + 7) % 20]!, level: 2, half: 4, robots: true }); m.start(w); let t0 = 5 + (s % 9) * 2, tries = 0; const r = mulberry(s);
    for (let i = 0; i < 120 * 60 && tries < 6; i++) {
      w.step(S); m.step(w, S, w.events.splice(0)); const o = w.owner !== null ? w.actors[w.owner]! : null; if (w.time < t0 || !o || o.keeper || o.kick || o.order || o.charge || w.set || m.phase !== 'play' || w.pressure(o) > 0.35) continue; const T = o.team, d = w.attack(T); if (o.x * d < -30 || o.x * d > 28) continue;
      const line = Math.max(w.ball.x * d, 0, ...w.actors.filter((q) => q.active && q.team !== T).map((q) => q.x * d).sort((p, q) => q - p).slice(1, 2)), look = b === 'pass' ? 0.5 : 1.1, c = w.actors.filter((q) => q.active && q.team === T && q !== o && !q.keeper && q.x * d < line && w.dist(q, o) > 8 && w.dist(q, o) < (b === 'pass' ? 26 : 30) && gapTo(w, o, q.x + q.vx * look, q.z + q.vz * look) > 2.4 && (b === 'pass' || (q.vx * d > 1.5 && q.x * d > line - 16 && q.x * d > o.x * d + 2 && gapTo(w, o, q.x + d * 8, q.z + q.vz) > 1.8))); if (!c.length) continue; c.sort((p, q) => q.x * d - p.x * d); const q = c[0]!;
      tries++; const far = w.dist(o, q), hold = b === 'pass' ? 0.85 * powerFor(false, far) * (0.7 + 0.6 * r()) : 0.12 + 0.3 * r(); w.robots = false; w.seats[0]!.team = T; w.controlled = o.id; let info = ''; let kicked = -1, end = ''; const aim = (): number => Math.atan2(q.x + q.vx * look * 0.6 - o.x, q.z + q.vz * look * 0.6 - o.z); let a = aim();
      for (let k = 0; k < 660 && !end; k++) {
        if (k * S < hold) a = aim(); Object.assign(w.user, newPad(), kicked < 0 ? { mx: Math.sin(a), mz: Math.cos(a), [b]: k * S < hold } : { mx: d, sprint: true }); w.step(S); const ev = w.events.splice(0);
        for (const e of ev) { if (e.type === 'kick' && e.by === o.id && kicked < 0) { kicked = k; info = `far ${far.toFixed(0)} bent ${(angDiff(e.kick.given, e.kick.asked) * 57).toFixed(0)} went ${Math.hypot(e.kick.tx - o.x, e.kick.tz - o.z).toFixed(0)}`; R.lag.push(k * S - hold); } else if (kicked >= 0 && !end) { if ((e.type === 'touch' || e.type === 'save' || e.type === 'kick') && e.by !== o.id) { const t = w.actors[e.by]!; end = t.team !== T ? (t.keeper ? 'keeper' : 'foe') : t === q ? 'meant' : 'ours'; } else if (e.type === 'out') end = 'out'; } }
        const off = m.stats[T].offsides; m.step(w, S, ev); if (m.stats[T].offsides > off) end = 'off'; if (kicked < 0 && w.owner !== o.id) break;
      }
      if (kicked >= 0) { R.n++; if (end === 'meant') { R.meant++; R.ours++; } else if (end === 'ours') R.ours++; else if (end === 'foe') R.foe++; else if (end === 'keeper') R.keeper++; else if (end === 'off') R.off++; else R.out++; if (process.env.DBG) say(b, s, end || 'nobody', info, `after ${(w.time - w.lastKick!.at).toFixed(1)}`); } w.seats[0]!.team = 0; t0 = w.time + 1; w.robots = true;
    }
  }
  return R;
}
describe('the strike', () => {
  it('a short pass leaves within 0.15 s of letting go', () => { const L: number[] = []; for (let s = 0; s < 60; s++) { const w = new World(s + 1), a = w.add({ team: 0, x: 0, z: 0, face: Math.PI / 2 }); w.give(a); const t0 = 0.6 + (s % 20) * 0.03, d = Math.PI / 2 + ((s % 5) - 2) * 0.3; for (let k = 0; k < 240 && L.length <= s; k++) { const t = k * S; Object.assign(w.user, newPad(), { mx: s % 2 ? Math.sin(d) : 0, mz: s % 2 ? Math.cos(d) : 0, pass: t > t0 && t < t0 + 0.15 }); w.step(S); if (w.events.splice(0).some((e) => e.type === 'kick')) L.push(t - t0 - 0.15); } } say('short pass: release to ball', Math.round(med(L) * 1000), 'ms'); expect(L.length).toBe(60); expect(med(L)).toBeLessThan(0.15); });
  it('a through ball over 20 m is there in under 2.2 s and never bends past its limit', () => {
    const r = mulberry(21), foe = (): Foe => ({ x: (r() - 0.5) * 90, z: (r() - 0.5) * 60, vx: (r() - 0.5) * 10, vz: (r() - 0.5) * 10, top: 8.6, keeper: false }); let n = 0, bowed = 0; const slow: number[] = [];
    for (let k = 0; k < 10000; k++) { const lv = k % 2 ? 'semi' : 'assisted', b = newBall((r() - 0.5) * 70, (r() - 0.5) * 50), aim = r() * 6.283 - Math.PI, m = Array.from({ length: 5 }, (_, id) => ({ id, x: b.x + (r() - 0.5) * 50, z: b.z + (r() - 0.5) * 40, vx: r() * 8, vz: (r() - 0.5) * 6, top: 8.8 })), q = solvePass(k % 5 ? 'through' : 'lobthrough', b, aim, r(), m, THROUGH_ASSIST[lv], 1, Array.from({ length: 6 }, foe)); expect(Math.abs(angDiff(q.given, aim))).toBeLessThanOrEqual(THROUGH_ASSIST[lv].bend + 1e-9); if (q.target === null || q.kind !== 'through') continue; n++; if (q.wy) bowed++;
      const d = Math.hypot(q.tx - b.x, q.tz - b.z), x0 = b.x, z0 = b.z; if (Math.abs(d - 20) > 1.5) continue; kickBall(b, q.vx, 0, q.vz, q.wx, q.wy, q.wz); let t = 0; while (Math.hypot(b.x - x0, b.z - z0) < d - 0.6 && t < 6) { stepBall(b, S); t += S; } slow.push(t); if (q.wy) expect(Math.hypot(b.x - q.tx, b.z - q.tz)).toBeLessThan(1.6); }
    say('through balls', n, 'curled', bowed, '20 m takes', med(slow).toFixed(2), 's'); expect(med(slow)).toBeLessThan(2.2); expect(bowed).toBeGreaterThan(5);
  });
});
describe('passes in a real match', () => {
  for (const [b, need] of [['pass', 0.8], ['through', 0.6]] as const) it(`${b}: most get there when the lane is open`, () => { const r = inMatches(b, +(process.env.N ?? (b === 'pass' ? 20 : 34)), +(process.env.FROM ?? 0)); say('match', b, JSON.stringify({ ...r, lag: undefined }), 'kept', `${Math.round((100 * r.ours) / r.n)}%`, 'release to ball', `${Math.round(med(r.lag) * 1000)} ms`); expect(r.n).toBeGreaterThan(20); expect(r.ours / r.n).toBeGreaterThan(need); }, 100000);
});

/** shots with nobody pressing, picked the way people pick them: a side, a bit of power, never twice the same */
function shots(dist: number, n: number, foe: boolean, keeping = 84): { goal: number; save: number; miss: number } {
  const o = { goal: 0, save: 0, miss: 0 }, r = mulberry(dist * 7 + (foe ? 1 : 0)); for (let s = 0; s < n; s++) { const w = new World(s + 1), an = (r() - 0.5) * 1.2, x = GOAL.X - dist * Math.cos(an), z = dist * Math.sin(an), a = w.add({ team: 0, x: x - 2, z, face: Math.PI / 2, skill: { ...PRO, shooting: 82 } }); w.add({ team: 1, x: 51.3, z: 0, face: -Math.PI / 2, keeper: true, skill: { ...PRO, keeping } }); w.ai = trainingAI(NORMAL); if (foe) w.add({ team: 1, x: x - 1.6, z: z + 0.9, face: Math.PI / 2, passive: true }); w.give(a); const mid = Math.atan2(GOAL.X - x, -z), off = (r() < 0.5 ? -1 : 1) * (0.25 + r() * 0.45), hold = 0.18 + r() * 0.34 + dist * 0.004; let end = '';
    for (let k = 0; k < 480 && !end; k++) { const t = k * S; Object.assign(w.user, newPad(), { mx: Math.sin(t > 0.3 ? mid + off : Math.PI / 2), mz: Math.cos(t > 0.3 ? mid + off : Math.PI / 2), shoot: t > 0.35 && t < 0.35 + hold }); w.step(S); for (const e of w.events.splice(0)) if (!end && (e.type === 'goal' || e.type === 'save' || e.type === 'out')) end = e.type; } if (end === 'goal') o.goal++; else if (end === 'save') o.save++; else o.miss++; } return { goal: o.goal / n, save: o.save / n, miss: o.miss / n };
}
describe('shots against a good keeper', () => {
  it('get harder with distance and with somebody on your back', () => { const g: number[] = []; for (const d of [8, 12, 16, 21, 27]) { const r = shots(d, 160, false), p = shots(d, 160, true); g.push(r.goal); say('shots', d, 'm: in', Math.round(r.goal * 100), 'saved', Math.round(r.save * 100), 'missed', Math.round(r.miss * 100), '| pressed: in', Math.round(p.goal * 100), 'saved', Math.round(p.save * 100), 'missed', Math.round(p.miss * 100)); if (d <= 21) expect(p.goal).toBeLessThan(r.goal); } expect(g[2]).toBeGreaterThan(0.25); expect(g[2]).toBeLessThan(0.45); for (let i = 1; i < g.length; i++) expect(g[i]).toBeLessThan(g[i - 1]!); expect(g[0]).toBeLessThan(0.85); expect(g[4]).toBeGreaterThan(0.02); }, 100000);
});
