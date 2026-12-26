import { describe, expect, it } from 'vitest';
import { canBind, GLYPH, KEYMAP, PADMAP, rebind, relabel } from '../src/input/input';
import { CLUBS } from '../src/game/clubs';
import { lineFor, teamOf } from '../src/game/teams';
import { FORMATIONS } from '../src/sim/formation';

describe('button changes', () => {
  it('swap instead of leaving an action without a button', () => { const m = rebind(PADMAP, 'shoot', PADMAP.lob); expect(m.shoot).toBe(PADMAP.lob); expect(m.lob).toBe(PADMAP.shoot); expect(new Set(Object.values(m)).size).toBe(8); const k = rebind(KEYMAP, 'pass', 'KeyZ'); expect(k.pass).toBe('KeyZ'); expect(new Set(Object.values(k)).size).toBe(Object.keys(KEYMAP).length); });
  it('keep pause, camera and the menu keys out of reach', () => { for (const v of [8, 9, 12, 15, 'Escape', 'Enter', 'KeyV', 'F5']) expect(canBind(v)).toBe(false); for (const v of [0, 7, 10, 'KeyZ', 'Space', 'ControlLeft']) expect(canBind(v)).toBe(true); });
  it('rename every hint', () => { relabel(rebind(PADMAP, 'shoot', 2), rebind(KEYMAP, 'shoot', 'Space')); expect(GLYPH.xbox.shoot).toBe('X'); expect(GLYPH.playstation.lob).toBe('○'); expect(GLYPH.keyboard.shoot).toBe('Space'); relabel(PADMAP, KEYMAP); expect(GLYPH.xbox.shoot).toBe('B'); expect(GLYPH.keyboard.move).toBe('W A S D'); });
});
describe('saved elevens', () => {
  it('are used in order for their own shape only, and ignored when broken', () => { const t = teamOf(CLUBS[0]!), f = t.formation, base = lineFor(t, f), n = base.slice(0, 11).map((p) => p.number), swap = n.slice(); swap[3] = base[12]!.number; const own = lineFor(t, f, { [`${t.club.id}/${f}`]: swap }); expect(own[3]).toBe(base[12]); expect(new Set(own).size).toBe(base.length); const other = Object.keys(FORMATIONS).find((q) => q !== f)!; expect(lineFor(t, other, { [`${t.club.id}/${f}`]: swap })[0]!.role).toBe('GK'); for (const bad of [[1, 2], swap.map(() => 1), [n[1]!, n[0]!, ...n.slice(2)]]) expect(lineFor(t, f, { [`${t.club.id}/${f}`]: bad })).toEqual(base); });
});
