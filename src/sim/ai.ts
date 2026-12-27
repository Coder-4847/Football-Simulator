import { angDiff, clamp, clamp01, lerp } from '../core/math';
import { GOAL } from './ball';
import { canDuel, despair, freeMate, keeperRelease, startDuel } from './duels';
import { FIELD } from './player';
import { askTrick, TRICKS } from './tricks';
import type { Actor, Button, World } from './world';

/** Fills the same pad a person would hold. Decisions come at human intervals, not every frame. */
export interface AiLevel { react: number; press: number; tackle: number }
export const EASY: AiLevel = { react: 0.32, press: 2.6, tackle: 0.8 }, NORMAL: AiLevel = { react: 0.22, press: 2.1, tackle: 0.9 };
export const go = (a: Actor, x: number, z: number, sprint: boolean, face: number | null, slack = 0.5): void => {
  const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz), p = a.mood; if (d < slack) { p.mx = p.mz = 0; p.sprint = false; p.jockey = true; p.face = face; return; } const s = clamp(d / 2.2, 0.3, 1), near = d < 4 && !sprint && face !== null; p.mx = (dx / d) * s; p.mz = (dz / d) * s; p.sprint = sprint && d > 2; p.jockey = near; p.face = near ? face : null;
};
export function trainingAI(level: AiLevel, still = false) {
  return (w: World, a: Actor, dt: number): void => {
    const p = a.pad, m = a.mood; a.think -= dt; Object.assign(p, { pass: false, through: false, lob: false, shoot: false, finesse: false, mod: false, flick: null, trick: null });
    if (w.dead && w.party !== null) { party(w, a); Object.assign(p, m); return; }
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
            if (o && step(w, a, o, level)) return void Object.assign(p, m);
            if (!o) { const i = w.intercept(a); if (i.t < 1.6 || w.lastTeam === 1) { go(a, i.x, i.z, true, look, 0.2); return void Object.assign(p, m); } }
            // jockey goal-side, step in when the ball gets away from the dribbler
            const t = o ?? b, away = Math.atan2(gx - t.x, -t.z), loose = o ? w.dist(o, b) > 1.15 : true, lunge = o && (loose || w.rand() < 0.1 * level.tackle), gap = lunge ? 0 : level.press, lead = 0.28, tx = b.x + (o?.vx ?? 0) * lead + Math.sin(away) * gap, tz = b.z + (o?.vz ?? 0) * lead + Math.cos(away) * gap; go(a, tx, tz, w.dist(a, { x: tx, z: tz }) > 2.5 || !!lunge, look, 0.25);
          } else { let near: Actor | null = null, d = 1e9; for (const q of w.actors) if (q.active && q.team === 0 && q.id !== w.owner) { const e = Math.hypot(q.x - a.home.x, q.z - a.home.z) + (w.actors.some((r) => r !== a && r.team === 1 && !r.keeper && w.dist(r, q) < w.dist(a, q)) ? 12 : 0); if (e < d) { d = e; near = q; } } if (near) go(a, lerp(near.x, gx, 0.16), lerp(near.z, 0, 0.16), w.dist(a, near) > 6, look, 0.9); }
        }
      }
    }
    Object.assign(p, m);
  };
}
/** team-mates run to the scorer, the others take it badly */
export function party(w: World, a: Actor): void { const s = w.actors[w.party!]!; if (a.id === s.id || a.show) return; if (a.team !== s.team) { if (!a.keeper && w.dist(a, s) < 14 && a.run !== -99) { a.run = -99; despair(w, a); } go(a, a.x, a.z, false, a.face); } else if (!a.keeper) go(a, s.x - Math.sin(s.face + a.id) * 1.3, s.z - Math.cos(s.face + a.id) * 1.3, w.dist(a, s) > 5, Math.atan2(s.x - a.x, s.z - a.z), 0.5); }
/** whether to go in for the ball now */
export function step(w: World, a: Actor, o: Actor, level: AiLevel): boolean {
  const b = w.ball, d = w.dist(a, b); if (!canDuel(w, a) || a.off > 0 || b.y > 0.6) return false; const loose = w.dist(o, b) > 1.05, goal = -w.attack(a.team) * GOAL.X, side = Math.abs(Math.abs(o.x - goal) - Math.abs(a.x - goal));
  if (d < 1.35 && w.rand() < (loose ? 0.5 : 0.07) * level.tackle * (o.trick ? 0.8 : 1)) { a.pad.mx = a.pad.mz = 0; startDuel(w, a, 'stand', w.gauss() * (1.7 - 0.4 * level.tackle)); return true; }
  // beaten and chasing: the last resort
  if (d > 1.3 && d < 2.7 && Math.abs(a.x - goal) > Math.abs(o.x - goal) + 0.4 && side > 0.4 && w.rand() < 0.035 * level.tackle) { a.pad.mx = a.pad.mz = 0; startDuel(w, a, 'slide', w.gauss() * 0.5); return true; } return false;
}
export interface MatchLevel extends AiLevel { flair: number; aim: number; calm: number }
export const RIVAL: MatchLevel = { react: 0.3, press: 1.9, tackle: 1.05, flair: 0.4, aim: 0.45, calm: 1 };
export const lane = (w: World, a: Actor, x: number, z: number, keeper = false): number => { const dx = x - a.x, dz = z - a.z, l = dx * dx + dz * dz; let m = 9; for (const o of w.actors) if (o.active && o.team !== a.team && !o.down && (keeper || !o.keeper)) { const t = clamp01(((o.x - a.x) * dx + (o.z - a.z) * dz) / l); m = Math.min(m, Math.hypot(a.x + dx * t - o.x, a.z + dz * t - o.z)); } return m; };
const hold = (a: Actor, b: Button, t: number, aim: number): void => { a.press = { b, t, aim }; };
/** plays a small-sided game for everybody the person is not controlling */
export function matchAI(level: MatchLevel) {
  return (w: World, a: Actor, dt: number): void => {
    const p = a.pad, m = a.mood; Object.assign(p, { pass: false, through: false, lob: false, shoot: false, finesse: false, mod: false, flick: null, trick: null }); a.think -= dt;
    if (w.dead) { if (w.party !== null) party(w, a); else if (!a.keeper) go(a, a.x, a.z, false, Math.atan2(w.ball.x - a.x, w.ball.z - a.z)); Object.assign(p, m); return; }
    if (a.keeper) { keeper(w, a, dt, level); Object.assign(p, m); return; }
    const b = w.ball, dir = w.attack(a.team), gx = dir * GOAL.X, look = Math.atan2(b.x - a.x, b.z - a.z);
    if (w.holder === a.id) { a.grip += dt; if (a.grip > 1.1) { const f = freeMate(w, a, 16); w.throwBy(a, f ? Math.atan2(f.m.x - a.x, f.m.z - a.z) : Math.atan2(-a.x, -a.z), f ? clamp01((f.d - 5) / 13) : 0.3); } return; }
    if (a.press) { const q = a.press; q.t -= dt; m.mx = Math.sin(q.aim); m.mz = Math.cos(q.aim); m.sprint = false; m.jockey = false; Object.assign(p, m); p[q.b] = q.t > 0; if (q.t < -0.05) a.press = null; return; }
    if (a.think <= 0) {
      a.think = level.react * lerp(0.6, 1.1, w.rand()) * (w.owner === a.id ? 0.7 : 1);
      if (w.owner === a.id) onBall(w, a, level, dir, gx);
      else {
        const o = w.owner !== null ? w.actors[w.owner]! : null, h = w.holder !== null ? w.actors[w.holder]! : null, team = o?.team ?? h?.team ?? w.lastTeam, mates = w.actors.filter((q) => q.active && q.team === a.team && !q.keeper);
        const near = mates.filter((q) => !q.down).sort((q, r) => w.dist(q, b) - w.dist(r, b)), user = a.team === 0;
        if (w.receiver === a.id || (!o && !h && near.filter((q) => !user || q.id !== w.controlled)[0] === a && (w.receiver === null || w.actors[w.receiver]!.team !== a.team) && (!user || w.dist(w.me, b) > w.dist(a, b)))) { const i = w.intercept(a); go(a, i.x, i.z, true, look, 0.25); }
        else if (team === a.team) support(w, a, mates, dir);
        else defend(w, a, level, o, near, dir);
      }
    }
    Object.assign(p, m);
  };
}
function onBall(w: World, a: Actor, level: MatchLevel, dir: number, gx: number): void {
  const d = Math.hypot(gx - a.x, a.z), g = Math.atan2(gx - a.x, -a.z); let foe: Actor | null = null, fd = 9; for (const o of w.actors) if (o.active && o.team !== a.team && !o.keeper && !o.down) { const e = w.dist(a, o), ahead = Math.cos(angDiff(Math.atan2(o.x - a.x, o.z - a.z), g)); if (ahead > -0.2 && e < fd) { fd = e; foe = o; } }
  if (a.trick) { a.mood.mx = Math.sin(g); a.mood.mz = Math.cos(g); return; }
  const open = lane(w, a, gx, a.z * 0.2); if ((d < 13 && open > 0.7 && w.rand() < 0.55) || (d < 7 && w.rand() < 0.6)) { const k = w.actors.find((o) => o.keeper && o.team !== a.team), s = k ? (k.z > a.z * 0.15 ? -1 : 1) : w.rand() < 0.5 ? -1 : 1, off = (w.rand() < level.aim ? 0.42 : 0.1) * s; hold(a, 'shoot', 0.2 + d * 0.018 + w.rand() * 0.12, g - off * dir); return; }
  const f = freeMate(w, a, 26), pr = fd < 2.6, pass = f && (pr ? f.open > 1.4 && w.rand() < 0.42 : f.open > 2.5 && (f.m.x - a.x) * dir > 2 && w.rand() < 0.12);
  if (pass) { const t = 0.4 + f.d * 0.04, x = f.m.x + f.m.vx * t, z = f.m.z + f.m.vz * t; hold(a, 'pass', clamp((f.d - 5) / 41, 0.02, 0.9) * 0.85 + 0.03, Math.atan2(x - a.x, z - a.z)); return; }
  if (foe && fd > 1.2 && fd < 3.6 && w.rand() < level.flair * 0.5) { const can = TRICKS.filter((t) => t.stars <= a.stars && Math.abs(t.x[0]!) < 70 && !t.free), t = can[Math.floor(w.rand() * can.length)]!, lat = angDiff(Math.atan2(foe.x - a.x, foe.z - a.z), a.face), away = lat > 0 ? 1 : -1; if (askTrick(w, a, t.id, ((Math.sign(t.x[0]!) || 1) * away) as 1 | -1)) return; }
  let veer = 0; if (foe && fd < 5) { const s = angDiff(Math.atan2(foe.x - a.x, foe.z - a.z), g); veer = -(Math.sign(s) || 1) * (0.95 - fd * 0.13); } const h = g + veer; if (Math.abs(a.z + Math.cos(h) * 3) > FIELD.Z - 1) veer = 0; a.mood.mx = Math.sin(g + veer); a.mood.mz = Math.cos(g + veer); a.mood.sprint = fd > 5 && d > 10; a.mood.jockey = false; a.mood.face = null;
  if (pr && fd < 1.3 && w.rand() < 0.25) a.mood.jockey = true;
}
/** two passing options, one ahead and one behind, on opposite sides */
function support(w: World, a: Actor, mates: Actor[], dir: number): void {
  const b = w.ball, on = w.owner ?? w.holder ?? w.receiver ?? w.controlled, free = mates.filter((q) => q.id !== on).sort((q, r) => (r.x - q.x) * dir), i = Math.max(0, free.indexOf(a)), s = b.z > 0 ? -1 : 1, ahead = i === 0 ? 8 : -4.5, side = i === 0 ? s : -s; a.run -= 0.2; if (a.run < -12 - w.rand() * 14) a.run = 1.2;
  const x = clamp(b.x + dir * (ahead + (a.run > 0 ? 5 : 0)), -FIELD.X + 3, FIELD.X - 3.5), z = clamp(b.z * 0.35 + side * (6.5 + Math.sin(w.time * 0.7 + a.id * 2) * 1.6), -FIELD.Z + 1.6, FIELD.Z - 1.6); let tx = x, tz = z; for (const o of w.actors) if (o.active && o.team !== a.team && !o.keeper) { const e = Math.hypot(o.x - x, o.z - z); if (e < 2.6) { tx += ((x - o.x) / (e || 1)) * (2.6 - e); tz += ((z - o.z) / (e || 1)) * (2.6 - e); } }
  go(a, tx, tz, a.run > 0 || Math.hypot(tx - a.x, tz - a.z) > 7, Math.atan2(b.x - a.x, b.z - a.z), 0.8);
}
/** seconds a defender has been waiting on a man who will not move, past the time they are willing to; kick-offs get longer */
export function patience(w: World, a: Actor, slow: boolean): number { if (!slow) a.grip = 0; else if (!a.grip) a.grip = w.time; return slow ? Math.max(0, w.time - a.grip - (Math.hypot(w.ball.x, w.ball.z) < 0.8 ? 5 : 1.4)) : 0; }
function defend(w: World, a: Actor, level: MatchLevel, o: Actor | null, near: Actor[], dir: number): void {
  const b = w.ball, own = -dir * GOAL.X, look = Math.atan2(b.x - a.x, b.z - a.z), auto = a.team === 1 ? near : near.filter((q) => q === a || q.id !== w.controlled), first = auto[0] === a && (a.team === 1 || a.id === w.controlled || w.user.finesse), t = o ?? b;
  if (first) {
    if (o && (a.team === 1 || a.id === w.controlled) && step(w, a, o, level)) return; const away = Math.atan2(own - t.x, -t.z), slow = o ? Math.hypot(o.vx, o.vz) < 1.4 : false, still = patience(w, a, slow), gap = o && w.dist(o, b) > 1.1 ? 0.3 : Math.max(0.75, level.press - 0.7 * still), x = b.x + (o?.vx ?? 0) * 0.28 + Math.sin(away) * gap, z = b.z + (o?.vz ?? 0) * 0.28 + Math.cos(away) * gap; go(a, x, z, w.dist(a, { x, z }) > 2.3, look, 0.2); return;
  }
  // pick up the most dangerous man nobody else has
  const foes = w.actors.filter((q) => q.active && q.team !== a.team && !q.keeper && q !== o).sort((q, r) => Math.hypot(q.x - own, q.z) - Math.hypot(r.x - own, r.z)), mine = near.filter((q) => q !== near[0] || a.team === 0).filter((q) => q.id !== (a.team === 0 ? w.controlled : -1)), man = foes[Math.max(0, mine.indexOf(a)) % Math.max(1, foes.length)];
  if (man) { const x = lerp(man.x, own, 0.2), z = lerp(man.z, 0, 0.2); go(a, x, z, w.dist(a, { x, z }) > 5, look, 0.7); } else { const x = lerp(t.x, own, 0.45), z = t.z * 0.5; go(a, x, z, w.dist(a, { x, z }) > 5, look, 0.7); }
}
/** stands in front of you and never tackles: something to try skills on */
export function passiveAI(w: World, a: Actor, _dt: number): void { const h = w.actors[0]!, b = w.ball, look = Math.atan2(b.x - a.x, b.z - a.z), f = angDiff(Math.atan2(a.x - h.x, a.z - h.z), h.face), d = w.dist(a, h), p = a.mood; Object.assign(a.pad, { pass: false, through: false, lob: false, shoot: false, flick: null, trick: null }); if (d > 7.5 || (Math.abs(f) > 1.7 && d > 2.2)) go(a, h.x + Math.sin(h.face) * 5, h.z + Math.cos(h.face) * 5, d > 9, look, 0.3); else { p.mx = p.mz = 0; p.jockey = true; p.sprint = false; p.face = look; } Object.assign(a.pad, p); }
/** a shot is coming: see it, judge it, go. True while the keeper is busy with it. */
export function readShot(w: World, a: Actor, dt: number, level: AiLevel): boolean {
  const own = -w.attack(a.team) * GOAL.X, b = w.ball, look = Math.atan2(b.x - a.x, b.z - a.z), inside = -Math.sign(own);
  // is something on its way in?
  const coming = w.owner === null && !w.dead && b.vx * inside < (w.big && w.lastKick?.shot ? -1.5 : -5); if (coming) {
    a.seen += dt; if (!a.read) { /* from close in the backswing already gives it away */ a.seen += 0.09 * clamp01((16 - Math.abs(b.x - own)) / 8); const k = lerp(1.35, 0.8, clamp01((a.skill.keeping - 55) / 40)), g = w.rand() + w.rand() + w.rand() - 1.5; a.read = { delay: level.react * lerp(0.6, 1.5, w.rand()) * k, err: g * (w.big ? 0.55 : 0.85) * k, spring: lerp(0.84, 1.08, w.rand()) }; }
    if (a.seen > a.read.delay) for (let t = 0; t < 1.6; t += 1 / 60) { const [x, y, z] = w.at(t); if ((x - a.x) * inside > 0.25) continue; if (Math.abs(z) > GOAL.HALF + 0.5 || y > GOAL.H + 0.35) break; const dz = Math.abs(z - a.z), k = 0.12 + dz * 0.2; if (t < k + 0.22) { w.save(a, z, y, Math.max(t, 0.14)); return true; } if (dz > 0.3) { go(a, a.x, z, false, look, 0.15); a.mood.jockey = true; a.mood.sprint = true; a.mood.face = look; return true; } break; }
  } else { a.seen = 0; a.read = null; }
  return false;
}
function keeper(w: World, a: Actor, dt: number, level: AiLevel): void {
  const own = -w.attack(a.team) * GOAL.X, b = w.ball, look = Math.atan2(b.x - a.x, b.z - a.z);
  if (a.dive || a.stun > 0) { go(a, a.x, a.z, false, look); return; }
  if (w.holder === a.id) { a.grip += dt; go(a, a.x, a.z, false, Math.atan2(-own, 0)); if (w.flow && a.grip > 1.1) keeperRelease(w, a); return; } a.grip = 0;
  if (readShot(w, a, dt, level)) return;
  const o = w.owner !== null ? w.actors[w.owner]! : null, d = Math.hypot(b.x - own, b.z), one = o && o.team !== a.team && d < 15 && !w.actors.some((q) => q.active && q.team === a.team && q !== a && w.dist(q, { x: own, z: 0 }) < d - 1), loose = !o && !w.dead && w.owner === null && d < 14 && Math.hypot(b.vx, b.vz) < 9 && !(w.flow && w.lastKick && w.actors[w.lastKick.by]!.team === a.team && w.receiver !== null), i = loose ? w.intercept(a) : null, rival = i ? Math.min(...w.actors.filter((q) => q.active && q.team !== a.team).map((q) => w.intercept(q).t)) : 0;
  if (i && i.t < rival - 0.05) { go(a, i.x, i.z, true, look, 0.2); return; }
  // stand on the line from ball to goal, further out when the ball is closer
  const ang = Math.atan2(b.x - own, b.z), out = one ? clamp(d * 0.5, 1.2, w.flow ? 4 : 7) : lerp(1.1, w.flow ? 2.4 : 4.2, clamp01((d - 8) / 40)), tx = own + Math.sin(ang) * out, tz = clamp(Math.cos(ang) * out * 1.05, 0.26 - GOAL.HALF, GOAL.HALF - 0.26); go(a, tx, tz, false, look, 0.14); a.mood.jockey = true; a.mood.face = look; if (w.dist(a, { x: tx, z: tz }) > 3) a.mood.sprint = true; if (Math.abs(angDiff(look, a.face)) > 2.5) a.mood.face = look;
}
