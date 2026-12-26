/** Reads skill moves from the right stick. Directions are relative to where the player faces: F B L R, '_' for a hold, ',' for letting go in between, a leading '+' with LB held. */
export interface Move { id: string; g: string }
export interface Flicked { id: string; side: -1 | 0 | 1 }
const DIRS = ['F', 'R', 'B', 'L'] as const, swap = (g: string): string => g.replace(/[LR]/g, (c) => (c === 'L' ? 'R' : 'L')), Q = Math.PI / 2;
const IN = 0.62, OUT = 0.34, HOLD = 0.2, AGAIN = 0.16, TURN = 0.1;
export class Flick {
  private book = new Map<string, Flicked>(); private s = ''; private cur = -1; private base = 0; private still = 0; private up = 0; private spent = false;
  constructor(moves: Move[]) { for (const m of moves) { if (m.g.includes('SHOT')) continue; const w = swap(m.g); if (w === m.g) this.book.set(m.g, { id: m.id, side: 0 }); else { this.book.set(m.g, { id: m.id, side: 1 }); this.book.set(w, { id: m.id, side: -1 }); } } }
  private longer(s: string): boolean { for (const k of this.book.keys()) if (k.length > s.length && k.startsWith(s)) return true; return false; }
  private fire(s: string): Flicked | null { this.spent = true; this.s = ''; return this.book.get(s) ?? null; }
  reset(): void { this.s = ''; this.cur = -1; this.spent = true; this.up = 0; }
  /** angle: world direction of the stick or null when centred, m: how far it is pushed, face: where the player faces, lb: modifier */
  feed(angle: number | null, m: number, face: number, lb: boolean, dt: number): Flicked | null {
    const down = angle !== null && m > (this.cur >= 0 ? OUT : IN);
    if (!down) {
      if (this.cur >= 0) { this.cur = -1; this.up = 0; if (this.spent) return null; const t = this.s; if (!this.longer(t + ',')) return this.fire(t); this.s = t + ','; return null; }
      this.up += dt; if (this.s && this.up > AGAIN) { const t = this.s.slice(0, -1); this.s = ''; return this.book.get(t) ?? null; } if (!this.s) this.spent = false; return null;
    }
    if (!this.s && this.cur < 0) { this.base = face; this.spent = false; if (lb) this.s = '+'; }
    // world angles grow to the left of the player, sectors run clockwise
    let rel = (this.base - angle!) / Q; rel = ((rel % 4) + 4) % 4; const near = Math.round(rel) % 4; let sec = this.cur; const off = this.cur < 0 ? 9 : Math.abs(((rel - this.cur + 6) % 4) - 2); if (off > 0.6) sec = near;
    if (sec !== this.cur) { this.cur = sec; this.still = 0; if (this.spent) return null; this.s += DIRS[sec]!; if (!this.book.has(this.s) && !this.longer(this.s)) { const t = this.s.slice(0, -1); return this.fire(this.book.has(t) ? t : '+' === t ? '' : this.s.slice(-1) === t.slice(-1) ? t : ''); } if (this.book.has(this.s) && !this.longer(this.s)) return this.fire(this.s); return null; }
    this.still += dt; if (this.spent) return null; const t = this.s;
    if (this.still > HOLD && this.book.has(t + '_')) return this.fire(t + '_'); if (this.still > (this.book.has(t + '_') ? 9 : t.replace('+', '').length > 1 ? TURN : HOLD + 0.1) && this.book.has(t)) return this.fire(t); return null;
  }
}
