import type { Actor, World } from '../sim/world';
import type { Body } from './animator';

/** everything the animator needs to know about what a player is doing, watching and leaning on */
export function bodyOf(w: World, a: Actor, ready: boolean, hold: boolean): Body {
  let px = 0, pz = 0;
  // shoulder to shoulder: lean into the other player, or be rocked away by someone much stronger
  if (!a.down && !a.dive && !a.keeper) for (const o of w.actors) {
    if (o === a || !o.active || o.down || o.team === a.team) continue; const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz); if (d > 0.95 || d < 0.05) continue;
    const k = Math.min(1, (0.95 - d) / 0.4) * Math.min(1, Math.hypot(a.vx, a.vz) / 2.5) * (a.skill.strength < o.skill.strength - 12 ? -0.7 : 1) / d; px += dx * k; pz += dz * k;
  }
  const mine = w.holder === a.id; return { act: a.act, tap: a.tap, ready, hold, eye: mine ? null : w.ball, push: px || pz ? [px, pz] : null };
}
