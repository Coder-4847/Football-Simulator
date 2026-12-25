export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number): number => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** shortest signed angle from b to a */
export const angDiff = (a: number, b: number): number => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
/** frame-rate independent blend factor for a given half-life */
export const damp = (halfLife: number, dt: number): number => 1 - Math.pow(2, -dt / Math.max(halfLife, 1e-5));

// Quaternions are [x,y,z,w] inside flat arrays.
export type Arr = Float32Array | Float64Array | number[];
export function qmul(o: Arr, oi: number, a: Arr, ai: number, b: Arr, bi: number): void {
  const ax = a[ai]!, ay = a[ai + 1]!, az = a[ai + 2]!, aw = a[ai + 3]!, bx = b[bi]!, by = b[bi + 1]!, bz = b[bi + 2]!, bw = b[bi + 3]!;
  o[oi] = aw * bx + ax * bw + ay * bz - az * by;
  o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** o = conj(a) * b */
export function qimul(o: Arr, oi: number, a: Arr, ai: number, b: Arr, bi: number): void {
  const ax = -a[ai]!, ay = -a[ai + 1]!, az = -a[ai + 2]!, aw = a[ai + 3]!, bx = b[bi]!, by = b[bi + 1]!, bz = b[bi + 2]!, bw = b[bi + 3]!;
  o[oi] = aw * bx + ax * bw + ay * bz - az * by;
  o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qrot(o: Arr, oi: number, q: Arr, qi: number, x: number, y: number, z: number): void {
  const qx = q[qi]!, qy = q[qi + 1]!, qz = q[qi + 2]!, qw = q[qi + 3]!;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  o[oi] = x + qw * tx + qy * tz - qz * ty;
  o[oi + 1] = y + qw * ty + qz * tx - qx * tz;
  o[oi + 2] = z + qw * tz + qx * ty - qy * tx;
}
export function qnorm(q: Arr, i: number): void {
  const l = 1 / Math.hypot(q[i]!, q[i + 1]!, q[i + 2]!, q[i + 3]!);
  q[i]! *= l; q[i + 1]! *= l; q[i + 2]! *= l; q[i + 3]! *= l;
}
/** quaternion -> rotation vector (shortest arc) */
export function qlog(o: Arr, oi: number, q: Arr, qi: number): void {
  let x = q[qi]!, y = q[qi + 1]!, z = q[qi + 2]!, w = q[qi + 3]!;
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.hypot(x, y, z), k = s < 1e-7 ? 2 : (2 * Math.atan2(s, w)) / s;
  o[oi] = x * k; o[oi + 1] = y * k; o[oi + 2] = z * k;
}
/** rotation vector -> quaternion */
export function qexp(o: Arr, oi: number, x: number, y: number, z: number): void {
  const a = Math.hypot(x, y, z), k = a < 1e-7 ? 0.5 : Math.sin(a / 2) / a;
  o[oi] = x * k; o[oi + 1] = y * k; o[oi + 2] = z * k; o[oi + 3] = Math.cos(a / 2);
}
export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
