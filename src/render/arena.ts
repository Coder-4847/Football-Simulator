/**
 * Stadium shapes as plain numbers: no graphics in here, so the light baker can use the same walls as the game.
 * A stand is a profile swept along a rounded rectangle around the pitch. `s` runs clockwise seen from above, from the
 * middle of the far side; `off` goes outwards.
 */
export type Vec3 = [number, number, number];
export type Side = 'N' | 'E' | 'S' | 'W' | 'ring';
export interface Tier { side: Side; /** metres left out at each end */ inset?: number; off: number; y: number; rise: number; tread: number; rows: number; /** seated, or standing on a terrace */ terrace?: boolean; /** openings: middle, width, rows from the front */ gaps?: Array<[number, number, number]> }
export interface Roof { side: Side; inset?: number; off0: number; y0: number; off1: number; y1: number; thick: number; colour: Vec3; lamps: boolean; truss?: boolean; posts?: number }
export interface Wall { side: Side; inset?: number; off: number; y0: number; y1: number; colour: Vec3; kind: 'concrete' | 'glass' | 'brick' | 'led' | 'metal'; /** closes the back */ out?: boolean }
export interface Arena { id: string; name: string; place: string; seats: number; a: number; b: number; r: number; tiers: Tier[]; roofs: Roof[]; walls: Wall[]; pylons?: boolean; world: 'city' | 'town' | 'coast'; mow: number; /** how full and how loud */ fill: number }
const WHITE: Vec3 = [0.74, 0.76, 0.78], DARK: Vec3 = [0.05, 0.057, 0.068], GREY: Vec3 = [0.3, 0.31, 0.32], GLASS: Vec3 = [0.05, 0.075, 0.1], BRICK: Vec3 = [0.3, 0.115, 0.075], STEEL: Vec3 = [0.42, 0.45, 0.48], GREEN: Vec3 = [0.06, 0.17, 0.13];
const TUNNEL: [number, number, number] = [0, 5.4, 7];
export const ARENAS: Record<'aurora' | 'ironworks' | 'harbour', Arena> = {
  aurora: { id: 'aurora', name: 'Aurora Stadium', place: 'City bowl', seats: 74200, a: 62.4, b: 43.6, r: 13, mow: 1, world: 'city', fill: 0.95,
    tiers: [{ side: 'ring', off: 0, y: 1.15, rise: 0.38, tread: 0.82, rows: 23, gaps: [TUNNEL] }, { side: 'ring', off: 19.6, y: 12.6, rise: 0.52, tread: 0.8, rows: 11 }, { side: 'ring', off: 26.2, y: 21.6, rise: 0.62, tread: 0.78, rows: 25 }],
    roofs: [{ side: 'ring', off0: 5, y0: 43.5, off1: 47.5, y1: 47.5, thick: 1.3, colour: WHITE, lamps: true, truss: true }],
    walls: [{ side: 'ring', off: 0, y0: 0, y1: 1.15, colour: DARK, kind: 'metal' }, { side: 'ring', off: 19.4, y0: 8.6, y1: 11.5, colour: GLASS, kind: 'glass' }, { side: 'ring', off: 19.3, y0: 11.5, y1: 12.8, colour: DARK, kind: 'led' }, { side: 'ring', off: 28.6, y0: 17.4, y1: 20.4, colour: GLASS, kind: 'glass' }, { side: 'ring', off: 25.9, y0: 20.4, y1: 21.9, colour: WHITE, kind: 'concrete' }, { side: 'ring', off: 46.4, y0: 0, y1: 47, colour: GREY, kind: 'metal', out: true }] },
  ironworks: { id: 'ironworks', name: 'Ironworks Lane', place: 'Four stands and a roaring end', seats: 41500, a: 61.6, b: 42.8, r: 3, mow: 0, world: 'town', fill: 0.98,
    tiers: [{ side: 'N', off: 0, y: 1.1, rise: 0.4, tread: 0.8, rows: 21, gaps: [TUNNEL] }, { side: 'N', off: 15.4, y: 13.4, rise: 0.56, tread: 0.78, rows: 20 }, { side: 'S', off: 0, y: 1.1, rise: 0.4, tread: 0.8, rows: 21 }, { side: 'S', off: 15.4, y: 13.4, rise: 0.56, tread: 0.78, rows: 16 }, { side: 'E', off: 0, y: 1.1, rise: 0.47, tread: 0.78, rows: 46 }, { side: 'W', off: 0, y: 1.1, rise: 0.42, tread: 0.8, rows: 17 }, { side: 'W', off: 12.2, y: 11.6, rise: 0.56, tread: 0.78, rows: 15 }],
    roofs: [{ side: 'N', inset: -2, off0: 4.5, y0: 30.5, off1: 34, y1: 33.5, thick: 0.6, colour: STEEL, lamps: true, truss: true }, { side: 'S', inset: -2, off0: 5.5, y0: 28, off1: 31, y1: 31, thick: 0.6, colour: STEEL, lamps: true, truss: true }, { side: 'E', inset: -2, off0: 7, y0: 28.5, off1: 39, y1: 33, thick: 0.6, colour: STEEL, lamps: true, truss: true }, { side: 'W', inset: -2, off0: 6, y0: 25.5, off1: 27, y1: 28, thick: 0.6, colour: STEEL, lamps: true, truss: true }],
    walls: [...(['N', 'S', 'E', 'W'] as const).map((side): Wall => ({ side, off: 0, y0: 0, y1: 1.1, colour: DARK, kind: 'metal' })), ...(['N', 'S', 'W'] as const).flatMap((side): Wall[] => { const o = side === 'W' ? 12 : 15.2, y = side === 'W' ? 8.2 : 9.4, t = side === 'W' ? 10.5 : 12.2; return [{ side, off: o, y0: y, y1: t, colour: GLASS, kind: 'glass' }, { side, off: o - 0.1, y0: t, y1: t + 1.4, colour: DARK, kind: 'led' }]; }), { side: 'N', off: 32, y0: 0, y1: 32.5, colour: BRICK, kind: 'brick', out: true }, { side: 'S', off: 29, y0: 0, y1: 30, colour: BRICK, kind: 'brick', out: true }, { side: 'E', off: 37.3, y0: 0, y1: 32, colour: BRICK, kind: 'brick', out: true }, { side: 'W', off: 25, y0: 0, y1: 27, colour: BRICK, kind: 'brick', out: true }] },
  harbour: { id: 'harbour', name: 'Harbour Road', place: 'Small ground by the water', seats: 11800, a: 60.8, b: 42.2, r: 3, mow: 2, world: 'coast', pylons: true, fill: 0.9,
    tiers: [{ side: 'N', inset: 14, off: 0.4, y: 1.5, rise: 0.44, tread: 0.8, rows: 16, gaps: [TUNNEL] }, { side: 'S', inset: 2, off: 0, y: 0.6, rise: 0.24, tread: 0.62, rows: 7, terrace: true }, { side: 'E', inset: 6, off: 0, y: 0.6, rise: 0.27, tread: 0.55, rows: 18, terrace: true }, { side: 'W', inset: 20, off: 0, y: 0.8, rise: 0.36, tread: 0.8, rows: 8 }],
    roofs: [{ side: 'N', inset: 12.5, off0: 1.2, y0: 11.6, off1: 15.5, y1: 14, thick: 0.35, colour: GREEN, lamps: false, posts: 12 }, { side: 'E', inset: 5, off0: 0.8, y0: 8, off1: 11.5, y1: 9.8, thick: 0.3, colour: GREEN, lamps: false, posts: 9 }],
    walls: [{ side: 'N', inset: 14, off: 0.4, y0: 0, y1: 1.5, colour: WHITE, kind: 'concrete' }, { side: 'S', inset: 2, off: 0, y0: 0, y1: 0.9, colour: WHITE, kind: 'concrete' }, { side: 'E', inset: 6, off: 0, y0: 0, y1: 0.9, colour: WHITE, kind: 'concrete' }, { side: 'W', inset: 20, off: 0, y0: 0, y1: 0.9, colour: WHITE, kind: 'concrete' }, { side: 'N', inset: 14, off: 13.6, y0: 0, y1: 13.6, colour: GREEN, kind: 'metal', out: true }, { side: 'E', inset: 6, off: 10.6, y0: 0, y1: 9.6, colour: GREEN, kind: 'metal', out: true }] },
};

/** the line the stands follow */
export class Track {
  readonly L: number; private seg: number[];
  constructor(readonly a: number, readonly b: number, readonly r: number) { const h = a - r, v = 2 * (b - r), c = (Math.PI / 2) * r; this.seg = [h, c, v, c, 2 * h, c, v, c, h]; this.L = this.seg.reduce((p, q) => p + q, 0); }
  /** point, outward direction, and how much wider the line gets per metre outwards */
  at(s: number, off: number): { x: number; z: number; nx: number; nz: number; k: number } {
    const { a, b, r } = this, mk = (x: number, z: number, nx: number, nz: number, k: number): { x: number; z: number; nx: number; nz: number; k: number } => ({ x: x + nx * off, z: z + nz * off, nx, nz, k }); let q = Math.max(0, Math.min(this.L, s)), i = 0; while (i < 8 && q > this.seg[i]!) q -= this.seg[i++]!;
    const arc = (cx: number, cz: number, t0: number): ReturnType<typeof mk> => { const t = t0 + q / r, n = Math.sin(t), m = -Math.cos(t); return mk(cx + n * r, cz + m * r, n, m, 1 / r); };
    switch (i) { case 0: return mk(q, -b, 0, -1, 0); case 1: return arc(a - r, -(b - r), 0); case 2: return mk(a, -(b - r) + q, 1, 0, 0); case 3: return arc(a - r, b - r, Math.PI / 2); case 4: return mk(a - r - q, b, 0, 1, 0); case 5: return arc(-(a - r), b - r, Math.PI); case 6: return mk(-a, b - r - q, -1, 0, 0); case 7: return arc(-(a - r), -(b - r), Math.PI * 1.5); default: return mk(-(a - r) + q, -b, 0, -1, 0); }
  }
  /** pieces of the line for a side; the far side wraps through zero */
  spans(side: Side, inset = 0): Array<[number, number]> {
    const [h, c, v] = this.seg as [number, number, number], L = this.L; switch (side) { case 'ring': return [[0, L]]; case 'N': return [[L - h + inset, L], [0, h - inset]]; case 'E': return [[h + c + inset, h + c + v - inset]]; case 'S': return [[h + 2 * c + v + inset, h + 2 * c + v + 2 * h - inset]]; case 'W': return [[L - h - c - v + inset, L - h - c - inset]]; }
  }
  /** cuts a span into pieces short enough for the corners to look round */
  cuts(s0: number, s1: number, step = 5): number[] {
    const out = [s0]; let q = 0; for (let i = 0; i < 9; i++) { const l = this.seg[i]!, n = i % 2 ? Math.max(4, Math.ceil(l / (this.r * 0.14))) : Math.ceil(l / step); for (let j = 1; j <= n; j++) { const s = q + (l * j) / n; if (s > s0 + 0.01 && s < s1 - 0.01) out.push(s); } q += l; } out.push(s1); return out;
  }
  /** near touchline, corners included: whatever is high here would be in the way of the television camera */
  near(s: number): boolean { const [h, c, v] = this.seg as [number, number, number], q = h + c + v; return s > q + 0.01 && s < q + 2 * c + 2 * h - 0.01; }
}
/** rows of the light texture per tier, roof and wall */
export const STRIP = { tier: 16, roof: 4, wall: 4, W: 256 };
export interface Strip { v0: number; n: number; kind: 'tier' | 'roof' | 'wall'; i: number }
export function strips(A: Arena): { list: Strip[]; H: number } { const list: Strip[] = []; let v = 0; A.tiers.forEach((_, i) => { list.push({ v0: v, n: STRIP.tier, kind: 'tier', i }); v += STRIP.tier; }); A.roofs.forEach((_, i) => { list.push({ v0: v, n: STRIP.roof, kind: 'roof', i }); v += STRIP.roof; }); A.walls.forEach((_, i) => { list.push({ v0: v, n: STRIP.wall, kind: 'wall', i }); v += STRIP.wall; }); return { list, H: v }; }

export interface Geo { pos: number[]; nor: number[]; luv: number[]; col: number[]; /** walls: metres along, metres up, kind */ ex: number[]; idx: number[] }
export const newGeo = (): Geo => ({ pos: [], nor: [], luv: [], col: [], ex: [], idx: [] });
const KIND = { concrete: 0, glass: 1, brick: 2, led: 3, metal: 4 } as const;
function quad(g: Geo, p: Vec3[], n: Vec3, l: Array<[number, number]>, c: Vec3, ex: Vec3[]): void { const o = g.pos.length / 3; for (let i = 0; i < 4; i++) { g.pos.push(...p[i]!); g.nor.push(...n); g.luv.push(...l[i]!); g.col.push(...c); g.ex.push(...(ex[i] ?? [0, 0, 0])); } g.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
export const gapAt = (t: Tier, tr: Track, s: number, row: number): boolean => (t.gaps ?? []).some(([m, w, n]) => row < n && Math.abs(((s - m + tr.L * 1.5) % tr.L) - tr.L / 2) < w / 2);
/** distance along the middle row, so that blocks of seats have even width; one table per tier */
export function ruler(tr: Track, t: Tier): (s: number) => number { const m = t.off + (t.rows * t.tread) / 2, N = 1024, a = new Float64Array(N + 1); for (let i = 1; i <= N; i++) a[i] = a[i - 1]! + (tr.L / N) * (1 + tr.at(((i - 0.5) * tr.L) / N, 0).k * m); return (s) => { const f = (Math.max(0, Math.min(tr.L, s)) / tr.L) * N, i = Math.min(N - 1, Math.floor(f)); return a[i]! + (a[i + 1]! - a[i]!) * (f - i); }; }
export const BLOCK = 13.5, SEAT = 0.5;

/** everything solid. `high` receives the parts that hide for the match camera */
export function build(A: Arena): { tr: Track; low: Geo; high: Geo; H: number } {
  const tr = new Track(A.a, A.b, A.r), low = newGeo(), high = newGeo(), { list, H } = strips(A), W = tr.L;
  const V = (s: number, off: number, y: number): Vec3 => { const p = tr.at(s, off); return [p.x, y, p.z]; };
  for (const st of list) {
    const lv = (k: number): number => (st.v0 + 0.5 + Math.max(0, Math.min(1, k)) * (st.n - 1)) / H, uv = (s: number, k: number): [number, number] => [s / W, lv(k)];
    if (st.kind === 'tier') {
      const t = A.tiers[st.i]!, conc: Vec3 = t.terrace ? [0.36, 0.36, 0.35] : [0.27, 0.275, 0.28];
      for (const [s0, s1] of tr.spans(t.side, t.inset)) {
        let c = tr.cuts(s0, s1); if (t.gaps) for (const [m, w] of t.gaps) for (const e of [m - w / 2, m + w / 2]) { const q = (e + tr.L) % tr.L; if (q > s0 && q < s1) c.push(q); } c = c.sort((p, q) => p - q);
        for (let i = 0; i + 1 < c.length; i++) {
          const a = c[i]!, b = c[i + 1]!, mid = (a + b) / 2, g = t.y > 9 && tr.near(mid) ? high : low, n = tr.at(mid, 0);
          for (let r = 0; r < t.rows; r++) { if (gapAt(t, tr, mid, r)) continue; const y = t.y + r * t.rise, o = t.off + r * t.tread, k0 = r / t.rows, k1 = (r + 1) / t.rows, under = r === 0 ? (t.y > 9 ? 0.9 : t.y) : t.rise;
            quad(g, [V(a, o, y), V(b, o, y), V(b, o, y - under), V(a, o, y - under)], [-n.nx, 0, -n.nz], [uv(a, k0), uv(b, k0), uv(b, k0), uv(a, k0)], conc, []); quad(g, [V(a, o + t.tread, y), V(b, o + t.tread, y), V(b, o, y), V(a, o, y)], [0, 1, 0], [uv(a, k1), uv(b, k1), uv(b, k0), uv(a, k0)], conc, []); }
        }
        // closed ends, and the sides of a tunnel mouth
        const cap = (s: number, r0: number, r1: number, sg: number): void => { const q = tr.at(s, 0), nn: Vec3 = [-q.nz * -sg, 0, q.nx * -sg]; for (let r = r0; r < r1; r++) { const y = t.y + r * t.rise, o = t.off + r * t.tread, lo = t.y > 9 ? y - 2.2 : 0; quad(t.y > 9 && tr.near(s) ? high : low, [V(s, o, y), V(s, o + t.tread, y), V(s, o + t.tread, lo), V(s, o, lo)], nn, [uv(s, r / t.rows), uv(s, r / t.rows), uv(s, 0), uv(s, 0)], [0.24, 0.245, 0.25], []); } };
        if (t.side !== 'ring') { if (s0 > 0.01) cap(s0, 0, t.rows, -1); if (s1 < tr.L - 0.01) cap(s1, 0, t.rows, 1); }
        for (const [m, w, n] of t.gaps ?? []) for (const e of [-1, 1]) { const q = (m + (e * w) / 2 + tr.L) % tr.L; if (q > s0 && q < s1) cap(q, 0, n, -e); }
      }
    } else if (st.kind === 'roof') {
      const t = A.roofs[st.i]!; for (const [s0, s1] of tr.spans(t.side, t.inset)) { const c = tr.cuts(Math.max(0, s0), Math.min(tr.L, s1)); for (let i = 0; i + 1 < c.length; i++) { const a = c[i]!, b = c[i + 1]!, g = tr.near((a + b) / 2) ? high : low, n = tr.at((a + b) / 2, 0), T = t.thick, w0 = t.off0, w1 = t.off1; quad(g, [V(a, w0, t.y0), V(b, w0, t.y0), V(b, w1, t.y1), V(a, w1, t.y1)], [0, -1, 0], [uv(a, 0), uv(b, 0), uv(b, 1), uv(a, 1)], t.colour, []); quad(g, [V(a, w1, t.y1 + T), V(b, w1, t.y1 + T), V(b, w0, t.y0 + T), V(a, w0, t.y0 + T)], [0, 1, 0], [uv(a, 1), uv(b, 1), uv(b, 0), uv(a, 0)], t.colour, []); quad(g, [V(a, w0, t.y0 + T), V(b, w0, t.y0 + T), V(b, w0, t.y0), V(a, w0, t.y0)], [-n.nx, 0, -n.nz], [uv(a, 0), uv(b, 0), uv(b, 0), uv(a, 0)], t.colour, []); } }
    } else {
      const t = A.walls[st.i]!; for (const [s0, s1] of tr.spans(t.side, t.inset)) { const c = tr.cuts(s0, s1); let run = 0; for (let i = 0; i + 1 < c.length; i++) { const a = c[i]!, b = c[i + 1]!, m = (a + b) / 2, g = t.y0 > 7 || (t.out && t.y1 > 14) ? (tr.near(m) ? high : low) : low, n = tr.at(m, 0), e0 = run; run += (b - a) * (1 + n.k * t.off); if (t.off < 1 && Math.abs(((m + tr.L / 2) % tr.L) - tr.L / 2) < 2.7 && t.side !== 'S' && t.side !== 'E' && t.side !== 'W') continue; const K = KIND[t.kind];
        quad(g, [V(a, t.off, t.y1), V(b, t.off, t.y1), V(b, t.off, t.y0), V(a, t.off, t.y0)], [-n.nx, 0, -n.nz], [uv(a, 1), uv(b, 1), uv(b, 0), uv(a, 0)], t.colour, t.kind === 'led' ? [[e0, 1, K], [run, 1, K], [run, 0, K], [e0, 0, K]] : [[e0, t.y1, K], [run, t.y1, K], [run, t.y0, K], [e0, t.y0, K]]); if (t.out) quad(g, [V(b, t.off + 0.3, t.y1), V(a, t.off + 0.3, t.y1), V(a, t.off + 0.3, t.y0), V(b, t.off + 0.3, t.y0)], [n.nx, 0, n.nz], [uv(b, 1), uv(a, 1), uv(a, 0), uv(b, 0)], t.colour, [[run, t.y1, K], [e0, t.y1, K], [e0, t.y0, K], [run, t.y0, K]]); } }
    }
  }
  return { tr, low, high, H };
}
/** towards the sun, in the afternoon and in the evening */
const unit = (x: number, y: number, z: number): Vec3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
export const SUNS: Record<'day' | 'dusk', Vec3> = { day: unit(0.3, 0.743, 0.6), dusk: unit(-0.62, 0.27, 0.6) };
/** area covered by the baked pitch light */
export const FLOOR = { X: 64, Z: 46, w: 64, h: 48, sw: 512, sh: 368 };
