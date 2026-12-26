import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { CLUBS, contrast, inAway, others, turf, visitors } from '../src/game/clubs';
import { ARENAS, build } from '../src/render/arena';
import { readBake } from '../src/render/baked';
import { lookOf } from '../src/game/looks';
import { teamOf } from '../src/game/teams';
import * as THREE from 'three';
import { NJ } from '../src/anim/motion';
import { Tape } from '../src/game/replay';

const file = (f: string): ArrayBuffer => { const b = readFileSync(`public/assets/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

describe('clubs and kits', () => {
  it('has 20 clubs with their own names, crests and colours', () => { expect(CLUBS.length).toBe(20); expect(new Set(CLUBS.map((c) => c.name)).size).toBe(20); expect(new Set(CLUBS.map((c) => c.short)).size).toBe(20); });
  it('never sends out two teams that look alike', () => { const bad: string[] = []; for (const a of CLUBS) for (const b of CLUBS) if (a !== b) { const k = contrast(a, visitors(a, b)); if (k < 0.2) bad.push(`${a.short}-${b.short} ${k.toFixed(2)}`); } expect(bad).toEqual([]); });
  it('keeps the referee apart from both teams and both keepers', () => { const bad: string[] = []; for (const a of CLUBS) for (const b of CLUBS) if (a !== b) { const v = visitors(a, b), [g0, g1, r] = others(a, v); const t = Math.min(contrast(a, r), contrast(v, r)), k = Math.min(contrast(g0, r), contrast(g1, r)); if (t < 0.2 || k < 0.12 || g0.shirt === r.shirt || g1.shirt === r.shirt) bad.push(`${a.short}-${b.short} ${t.toFixed(2)} ${k.toFixed(2)}`); } expect(bad).toEqual([]); });
});
it('has no away strip that hides against the grass', () => expect(CLUBS.filter((c) => turf(inAway(c))).map((c) => c.short)).toEqual([]));
describe('faces', () => {
  it('gives players varied but fixed looks', () => { const all = CLUBS.flatMap((c) => teamOf(c).players.map((p) => lookOf(c.id, p.name, p.number, p.role === 'GK'))); expect(new Set(all.map((l) => l.skin)).size).toBeGreaterThan(5); expect(new Set(all.map((l) => l.style)).size).toBeGreaterThan(4); expect(new Set(all.map((l) => l.boots)).size).toBeGreaterThan(4); const c = CLUBS[3]!.id; expect(lookOf(c, 'Test Man', 9)).toEqual(lookOf(c, 'Test Man', 9)); });
});
describe('stadiums', () => {
  for (const id of ['aurora', 'ironworks', 'harbour'] as const) it(`${id} has solid geometry and baked light`, () => { const s = build(ARENAS[id]); expect(s.H).toBeGreaterThan(3); const b = readBake(file(`light-${id}.bin`), s.H); expect(b).toBeTruthy(); });
  it('stays under the 40 MB download, even with every extra', () => { const d = (p: string): number => readdirSync(p, { withFileTypes: true }).reduce((a, f) => a + (f.isDirectory() ? d(`${p}/${f.name}`) : statSync(`${p}/${f.name}`).size), 0); expect(d('public') / 1e6).toBeLessThan(35); if (existsSync('dist')) expect(d('dist') / 1e6).toBeLessThan(40); });
});
describe('replays', () => {
  it('plays back the pose and ball it recorded, and forgets the oldest frames', () => {
    const t = new Tape(120, 2), P = new Float32Array(NJ * 3), G = new Float32Array(NJ * 4), ball = new THREE.Object3D(); for (let i = 0; i < NJ; i++) G[i * 4 + 3] = 1;
    for (let i = 1; i <= 240; i++) { P.fill(i / 60); ball.position.set(i / 60, 1, 0); t.write(1 / 60, [{ P, G, on: true }, { P, G, on: false }], ball); }
    expect(t.n).toBe(120); expect(t.to).toBeCloseTo(4, 3); expect(t.from).toBeGreaterThan(1.9); const f = t.at(3.008), Q = new Float32Array(NJ * 3), H = new Float32Array(NJ * 4), b = new THREE.Object3D(); expect(t.pose(0, f, Q, H)).toBe(true); expect(Q[0]).toBeCloseTo(3.008, 2); expect(H[3]).toBeCloseTo(1, 4); expect(t.pose(1, f, Q, H)).toBe(false); t.ballAt(f, b); expect(b.position.x).toBeCloseTo(3.008, 2);
  });
  it('cuts rather than slides when somebody is moved to a set piece', () => { const t = new Tape(60, 1), P = new Float32Array(NJ * 3), G = new Float32Array(NJ * 4).fill(0.5), b = new THREE.Object3D(); for (let i = 1; i <= 20; i++) { P.fill(i > 10 ? 9 : 0); t.write(1 / 60, [{ P, G, on: true }], b); } const Q = new Float32Array(NJ * 3), H = new Float32Array(NJ * 4); for (let k = 0; k < 60; k++) { t.pose(0, t.at(t.from + (k / 60) * (t.to - t.from)), Q, H); expect(Q[0] === 0 || Q[0] === 9).toBe(true); } });
});
