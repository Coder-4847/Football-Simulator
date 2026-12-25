import { angDiff, clamp, clamp01, lerp } from '../core/math';
import { GOAL } from './ball';
import type { Actor, World } from './world';

/** Fills the same pad a person would hold. Decisions come at human intervals, not every frame. */
export interface AiLevel { react: number; press: number; tackle: number }
export const EASY: AiLevel = { react: 0.32, press: 2.6, tackle: 0.8 }, NORMAL: AiLevel = { react: 0.22, press: 1.9, tackle: 1.5 };
const go = (a: Actor, x: number, z: number, sprint: boolean, face: number | null, slack = 0.5): void => {
  const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz), p = a.mood; if (d < slack) { p.mx = p.mz = 0; p.sprint = false; p.jockey = true; p.face = face; return; } const s = clamp(d / 2.2, 0.3, 1), near = d < 4 && !sprint && face !== null; p.mx = (dx / d) * s; p.mz = (dz / d) * s; p.sprint = sprint && d > 2; p.jockey = near; p.face = near ? face : null;
};
export function trainingAI(level: AiLevel, still = false) {
  return (w: World, a: Actor, dt: number): void => {
    const p = a.pad, m = a.mood; a.think -= dt; Object.assign(p, { pass: false, through: false, lob: false, shoot: false, finesse: false, mod: false, flick: null });
    if (a.keeper) { keeper(w, a, dt, level); Object.assign(p, m); return; }
    if (a.think <= 0) {
      a.think = a.team === 0 ? 0.16 : level.react * lerp(0.7, 1.2, w.rand()); const b = w.ball, look = Math.atan2(b.x - a.x, b.z - a.z), dir = w.attack(a.team);
      if (w.dead) { go(a, a.home.x, a.home.z, false, look, 1.5); }
      else if (a.team === 0) {
        // support: hold the width, drift with the ball, now and then break in behind
        if (w.receiver === a.id || (w.owner === null && w.lastTeam === 0 && w.nearest(0, b, w.controlled)?.id === a.id && w.dist(a, b) < 6 && w.receiver === null)) { const i = w.intercept(a); go(a, i.x, i.z, true, look, 0.3); }
        else if (still) go(a, a.home.x, a.home.z, false, look);
        else {
          a.run -= 0.16; if (a.run < -3 - w.rand() * 5 && w.owner === w.controlled && a.x * dir > b.x * dir - 6 && a.x * dir < 40) a.run = 1.7;
          const line = Math.min(46, Math.max(...w.actors.filter((o) => o.active && o.team !== a.team && !o.keeper).map((o) => o.x * dir), b.x * dir, 20) - 0.6), push = clamp((b.x * dir - 22) * 0.55, -14, 16);
          if (a.run > 0) go(a, dir * Math.min(line + 3, a.x * dir + 9), a.z * 0.82, true, null); else { const x = dir * Math.min(line, a.home.x * dir + push), z = a.home.z + clamp((b.z - a.home.z) * 0.12, -4, 4); go(a, x, z, w.dist(a, { x, z }) > 9, look, 1.2); }
        }
      } else {
        const o = w.owner !== null ? w.actors[w.owner]! : null, gx = -dir * GOAL.X;
        if (o?.id === a.id) { go(a, a.x + dir * 8, a.z * 1.1, true, null); a.pad.lob = false; }
        else {
          const first = w.nearest(1, b)?.id === a.id;
          if (first) {
            if (!o) { const i = w.intercept(a); if (i.t < 1.6 || w.lastTeam === 1) { go(a, i.x, i.z, true, look, 0.2); return void Object.assign(p, m); } }
            // jockey goal-side, step in when the ball gets away from the dribbler
            const t = o ?? b, away = Math.atan2(gx - t.x, -t.z), loose = o ? w.dist(o, b) > 0.75 : true, lunge = o && (loose || w.rand() < 0.1 * level.tackle), gap = lunge ? 0 : level.press, lead = 0.28, tx = b.x + (o?.vx ?? 0) * lead + Math.sin(away) * gap, tz = b.z + (o?.vz ?? 0) * lead + Math.cos(away) * gap; go(a, tx, tz, w.dist(a, { x: tx, z: tz }) > 2.5 || !!lunge, look, 0.25);
          } else { let near: Actor | null = null, d = 1e9; for (const q of w.actors) if (q.active && q.team === 0 && q.id !== w.owner) { const e = Math.hypot(q.x - a.home.x, q.z - a.home.z) + (w.actors.some((r) => r !== a && r.team === 1 && !r.keeper && w.dist(r, q) < w.dist(a, q)) ? 12 : 0); if (e < d) { d = e; near = q; } } if (near) go(a, lerp(near.x, gx, 0.16), lerp(near.z, 0, 0.16), w.dist(a, near) > 6, look, 0.9); }
        }
      }
    }
    Object.assign(p, m);
  };
}
function keeper(w: World, a: Actor, dt: number, level: AiLevel): void {
  const own = -w.attack(a.team) * GOAL.X, b = w.ball, look = Math.atan2(b.x - a.x, b.z - a.z), inside = -Math.sign(own);
  if (a.dive || a.stun > 0) { go(a, a.x, a.z, false, look); return; }
  if (w.holder === a.id) { go(a, a.x, a.z, false, Math.atan2(-own, 0)); return; }
  // is something on its way in?
  const coming = w.owner === null && !w.dead && b.vx * inside < -5; if (coming) {
    a.seen += dt; if (!a.read) { const k = lerp(1.35, 0.8, clamp01((a.skill.keeping - 55) / 40)), g = w.rand() + w.rand() + w.rand() - 1.5; a.read = { delay: level.react * lerp(0.6, 1.5, w.rand()) * k, err: g * 0.85 * k, spring: lerp(0.84, 1.08, w.rand()) }; }
    if (a.seen > a.read.delay) for (let t = 0; t < 1.6; t += 1 / 60) { const [x, y, z] = w.at(t); if ((x - a.x) * inside > 0.25) continue; if (Math.abs(z) > GOAL.HALF + 0.5 || y > GOAL.H + 0.35) break; const dz = Math.abs(z - a.z), k = 0.12 + dz * 0.2; if (t < k + 0.22) { w.save(a, z, y, Math.max(t, 0.14)); return; } if (dz > 0.3) { go(a, a.x, z, false, look, 0.15); a.mood.jockey = true; a.mood.sprint = true; a.mood.face = look; return; } break; }
  } else { a.seen = 0; a.read = null; }
  const o = w.owner !== null ? w.actors[w.owner]! : null, d = Math.hypot(b.x - own, b.z), one = o && o.team !== a.team && d < 15 && !w.actors.some((q) => q.active && q.team === a.team && q !== a && w.dist(q, { x: own, z: 0 }) < d - 1), loose = !o && !w.dead && w.owner === null && d < 14 && Math.hypot(b.vx, b.vz) < 9, i = loose ? w.intercept(a) : null, rival = i ? Math.min(...w.actors.filter((q) => q.active && q.team !== a.team).map((q) => w.intercept(q).t)) : 0;
  if (i && i.t < rival - 0.05) { go(a, i.x, i.z, true, look, 0.2); return; }
  // stand on the line from ball to goal, further out when the ball is closer
  const ang = Math.atan2(b.x - own, b.z), out = one ? clamp(d * 0.5, 1.2, 7) : lerp(1.1, 4.2, clamp01((d - 8) / 40)), tx = own + Math.sin(ang) * out, tz = clamp(Math.cos(ang) * out * 1.05, -3.4, 3.4); go(a, tx, tz, false, look, 0.14); a.mood.jockey = true; a.mood.face = look; if (w.dist(a, { x: tx, z: tz }) > 3) a.mood.sprint = true; if (Math.abs(angDiff(look, a.face)) > 2.5) a.mood.face = look;
}
