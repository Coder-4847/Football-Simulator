/** Path traces the light in each stadium ahead of time: open sky, sun, floodlight, and what bounces between grass, stands and roof. */
import { writeFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { ARENAS, build, FLOOR, STRIP, strips, SUNS, type Vec3 } from '../src/render/arena';
import { mulberry } from '../src/core/math';

const only = process.argv[2], RAYS = 320, GRASS = 0.14, r = mulberry(9), ray = new Ray(); let out: Buffer[] = [];
const push = (a: Uint8Array): void => { out.push(Buffer.from(a)); }, enc = (v: number, k: number): number => Math.round(255 * Math.sqrt(Math.max(0, Math.min(1, v / k))));
for (const A of Object.values(ARENAS)) {
  if (only && A.id !== only) continue; out = []; const t0 = Date.now(), { tr, low, high, H } = build(A), n0 = low.pos.length / 3, pos = new Float32Array([...low.pos, ...high.pos]), luv = [...low.luv, ...high.luv], col = [...low.col, ...high.col], idx = [...low.idx, ...high.idx.map((i) => i + n0)];
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(idx); const order = new Uint32Array(idx), bvh = new MeshBVH(g, { indirect: true });
  const W = STRIP.W, { list } = strips(A), N = W * H, M = FLOOR.w * FLOOR.h, P = new Float32Array((N + M) * 3), Q = new Float32Array((N + M) * 3);
  for (const s of list) for (let j = 0; j < s.n; j++) for (let i = 0; i < W; i++) {
    const k = j / (s.n - 1), u = ((i + 0.5) / W) * tr.L, o = ((s.v0 + j) * W + i) * 3; let off: number, y: number, n: Vec3; const p0 = tr.at(u, 0);
    if (s.kind === 'tier') { const t = A.tiers[s.i]!; off = t.off + k * t.rows * t.tread * 0.985; y = t.y + k * t.rows * t.rise + 0.75; n = [-p0.nx * 0.5, 0.866, -p0.nz * 0.5]; } else if (s.kind === 'roof') { const t = A.roofs[s.i]!; off = t.off0 + 0.3 + k * (t.off1 - t.off0 - 0.6); y = t.y0 + ((off - t.off0) / (t.off1 - t.off0)) * (t.y1 - t.y0) - 0.12; n = [0, -1, 0]; } else { const t = A.walls[s.i]!; off = t.off - 0.12; y = t.y0 + 0.06 + k * (t.y1 - t.y0 - 0.12); n = [-p0.nx, 0, -p0.nz]; }
    const p = tr.at(u, off); P.set([p.x, y, p.z], o); Q.set(n, o);
  }
  for (let j = 0; j < FLOOR.h; j++) for (let i = 0; i < FLOOR.w; i++) { const o = (N + j * FLOOR.w + i) * 3; P.set([((i + 0.5) / FLOOR.w) * 2 * FLOOR.X - FLOOR.X, 0.05, ((j + 0.5) / FLOOR.h) * 2 * FLOOR.Z - FLOOR.Z], o); Q.set([0, 1, 0], o); }
  // where does each point look? remember the surfaces once, then let light travel between them
  const T = N + M, hit = new Int32Array(T * RAYS), alb = new Float32Array(T).fill(GRASS), v = new Vector3(), bright = (c: number): number => col[c * 3]! * 0.3 + col[c * 3 + 1]! * 0.6 + col[c * 3 + 2]! * 0.1;
  const shoot = (o: number, d: Vector3): number => { ray.origin.set(P[o * 3]!, P[o * 3 + 1]!, P[o * 3 + 2]!); ray.direction.copy(d); const h = bvh.raycastFirst(ray, DoubleSide); if (d.y < 0) { const t = -ray.origin.y / d.y, x = ray.origin.x + d.x * t, z = ray.origin.z + d.z * t; if ((!h || h.distance > t) && t > 0) return Math.abs(x) < FLOOR.X && Math.abs(z) < FLOOR.Z ? N + Math.floor(((z + FLOOR.Z) / (2 * FLOOR.Z)) * FLOOR.h) * FLOOR.w + Math.floor(((x + FLOOR.X) / (2 * FLOOR.X)) * FLOOR.w) : -2; }
    if (!h) return -1; const f = h.faceIndex! * 3, a = order[f]!, b = order[f + 1]!, c = order[f + 2]!, q = [a, b, c]; let s = 0, u = 0, w = 0; for (const k of q) { const e = 1 / (0.05 + Math.hypot(pos[k * 3]! - h.point.x, pos[k * 3 + 1]! - h.point.y, pos[k * 3 + 2]! - h.point.z)); s += e; u += e * luv[k * 2]!; w += e * luv[k * 2 + 1]!; } const cell = Math.min(H - 1, Math.floor((w / s) * H)) * W + Math.min(W - 1, Math.floor((u / s) * W)); alb[cell] = Math.min(0.6, bright(a) * 1.1); return cell; };
  for (let o = 0; o < T; o++) { const nx = Q[o * 3]!, ny = Q[o * 3 + 1]!, nz = Q[o * 3 + 2]!; for (let k = 0; k < RAYS; k++) { const y = 1 - 2 * ((k + r()) / RAYS), a = r() * 6.2831853, q = Math.sqrt(1 - y * y); v.set(nx + q * Math.cos(a), ny + y, nz + q * Math.sin(a)); if (v.lengthSq() < 1e-6) v.set(nx, ny, nz); v.normalize(); hit[o * RAYS + k] = shoot(o, v); } }
  const sunVis = (S: Vec3, o: number, x?: number, z?: number): number => { let c = 0; for (let k = 0; k < 6; k++) { ray.origin.set(x ?? P[o * 3]!, x === undefined ? P[o * 3 + 1]! : 0.02, z ?? P[o * 3 + 2]!); ray.direction.set(S[0] + (r() - 0.5) * 0.016, S[1] + (r() - 0.5) * 0.016, S[2] + (r() - 0.5) * 0.016).normalize(); if (!bvh.raycastFirst(ray, DoubleSide)) c++; } return c / 6; };
  const solve = (own: Float32Array, sky: number): Float32Array => { let E = own.slice(); for (let it = 0; it < 4; it++) { const F = own.slice(); for (let o = 0; o < T; o++) { let s = 0; for (let k = 0; k < RAYS; k++) { const h = hit[o * RAYS + k]!; s += h === -1 ? sky : h === -2 ? 0.1 * sky : alb[h]! * E[h]!; } F[o]! += s / RAYS; } E = F; } return E; };
  const none = new Float32Array(T), sky = solve(none, 1), fl = new Float32Array(T); for (let o = N; o < T; o++) fl[o] = 1; for (const s of list) if (s.kind === 'tier') for (let j = 0; j < s.n; j++) for (let i = 0; i < W; i++) fl[(s.v0 + j) * W + i] = 0.045 * (1 - (0.6 * j) / s.n); const flood = solve(fl, 0);
  const suns = (['day', 'dusk'] as const).map((k) => { const S = SUNS[k], vis = new Float32Array(T), own = new Float32Array(T); for (let o = 0; o < T; o++) { vis[o] = sunVis(S, o); own[o] = vis[o]! * Math.max(0, Q[o * 3]! * S[0] + Q[o * 3 + 1]! * S[1] + Q[o * 3 + 2]! * S[2]); } const E = solve(own, 0); return { vis, b: E.map((e, o) => e - own[o]!) }; });
  const a0 = new Uint8Array(N * 4), a1 = new Uint8Array(N * 4), a2 = new Uint8Array(M * 4), a3 = new Uint8Array(FLOOR.sw * FLOOR.sh * 2);
  for (let o = 0; o < N; o++) { a0.set([enc(sky[o]!, 1), enc(flood[o]!, 0.5), 0, 255], o * 4); a1.set([enc(suns[0]!.vis[o]!, 1), enc(suns[0]!.b[o]!, 0.5), enc(suns[1]!.vis[o]!, 1), enc(suns[1]!.b[o]!, 0.5)], o * 4); }
  for (let q = 0; q < M; q++) { const o = N + q; a2.set([enc(sky[o]!, 1), enc(suns[0]!.b[o]!, 0.5), enc(suns[1]!.b[o]!, 0.5), 255], q * 4); }
  for (let j = 0; j < FLOOR.sh; j++) for (let i = 0; i < FLOOR.sw; i++) { const x = ((i + 0.5) / FLOOR.sw) * 2 * FLOOR.X - FLOOR.X, z = ((j + 0.5) / FLOOR.sh) * 2 * FLOOR.Z - FLOOR.Z; a3.set([Math.round(255 * sunVis(SUNS.day, 0, x, z)), Math.round(255 * sunVis(SUNS.dusk, 0, x, z))], (j * FLOOR.sw + i) * 2); }
  for (const a of [a0, a1, a2, a3]) push(a); const mid = N + (FLOOR.h / 2) * FLOOR.w + FLOOR.w / 2; let open = 0; for (let i = 0; i < a3.length; i += 2) open += a3[i]! / 255; console.log(A.id, 'triangles', idx.length / 3, 'texels', T, 'sky at the centre', sky[mid]!.toFixed(2), 'pitch in sun', (open / (a3.length / 2)).toFixed(2), `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  writeFileSync(`public/assets/light-${A.id}.bin`, Buffer.concat(out));
}
