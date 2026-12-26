import { clamp } from '../core/math';
export type Device = 'keyboard' | 'xbox' | 'playstation';
export type Nav = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'pause' | 'camera' | 'restart' | 'prev' | 'next' | 'extra';
export interface Stick { x: number; y: number }

/** Radial deadzone with an outer lip, so slow walking and full tilt are both easy to hit. */
export function shapeStick(x: number, y: number, dead: number): Stick {
  const m = Math.hypot(x, y); if (m <= dead) return { x: 0, y: 0 };
  const k = clamp((m - dead) / (0.94 - dead), 0, 1) / m; return { x: x * k, y: y * k };
}
const NAVKEYS: Record<string, Nav> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back', KeyI: 'extra' };
export class Input {
  device: Device = 'keyboard'; deadzone = 0.14; vibration = true;
  /** football buttons, already mapped from pad or keys */ pass = false; through = false; lob = false; shoot = false; finesse = false; mod = false; knock = false;
  onSwitch: () => void = () => {}; private blocked = new Set<string>(); private wasMenu = true;
  move: Stick = { x: 0, y: 0 }; look: Stick = { x: 0, y: 0 }; sprint = false; jockey = false;
  onNav: (n: Nav) => void = () => {}; onDevice: (d: Device) => void = () => {}; onPad: (name: string | null) => void = () => {}; onAny: () => void = () => {};
  /** true while menus own the input */ menu = true;
  private keys = new Set<string>(); private prev: boolean[] = []; private hold: { n: Nav | null; t: number } = { n: null, t: 0 }; private pad = -1;
  constructor() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      this.setDevice('keyboard'); const first = !this.keys.has(e.code); this.keys.add(e.code); if (first) this.onAny();
      if (this.menu) { const n = NAVKEYS[e.code]; if (n && (first || !['ok', 'back', 'extra'].includes(n))) this.onNav(n); }
      else if (first) { if (e.code === 'Escape' || e.code === 'KeyP') this.onNav('pause'); if (e.code === 'KeyV') this.onNav('camera'); if (e.code === 'KeyR') this.onNav('restart'); if (e.code === 'Comma') this.onNav('prev'); if (e.code === 'Period') this.onNav('next'); }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code)); window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('gamepadconnected', (e) => { const g = (e as GamepadEvent).gamepad; this.pad = g.index; this.setDevice(kind(g.id)); this.onPad(kind(g.id) === 'playstation' ? 'PlayStation controller' : 'Controller'); });
    window.addEventListener('gamepaddisconnected', (e) => { if ((e as GamepadEvent).gamepad.index === this.pad) { this.pad = -1; this.prev = []; this.setDevice('keyboard'); this.onPad(null); } });
  }
  private setDevice(d: Device): void { if (d !== this.device) { this.device = d; this.onDevice(d); } }
  rumble(strong: number, weak: number, ms: number): void { if (!this.vibration || this.device === 'keyboard') return; const g = this.current() as (Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } }) | null; g?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); }
  private current(): Gamepad | null { const l = navigator.getGamepads?.() ?? []; if (this.pad >= 0 && l[this.pad]) return l[this.pad]!; for (const g of l) if (g?.connected && g.mapping === 'standard') { this.pad = g.index; return g; } for (const g of l) if (g?.connected) { this.pad = g.index; return g; } return null; }
  poll(dt: number): void {
    const k = this.keys, a = (...c: string[]): number => (c.some((x) => k.has(x)) ? 1 : 0); let x = a('KeyD') - a('KeyA'), y = a('KeyW') - a('KeyS'); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } const slow = a('AltLeft', 'KeyX') ? 0.5 : 1; x *= slow; y *= slow;
    let sp = !!a('ShiftLeft', 'ShiftRight'), jk = !!a('KeyC'); const B: Record<string, boolean> = { pass: !!a('KeyJ'), through: !!a('KeyI'), lob: !!a('KeyL'), shoot: !!a('KeyK'), finesse: !!a('KeyE'), mod: !!a('KeyQ'), knock: !!a('KeyF') }; /* the arrow keys are the skill stick */ let lx = a('ArrowRight') - a('ArrowLeft'), ly = a('ArrowUp') - a('ArrowDown'); if (lx && ly) { lx *= Math.SQRT1_2; ly *= Math.SQRT1_2; } const g = this.current();
    if (g) {
      const s = shapeStick(g.axes[0] ?? 0, -(g.axes[1] ?? 0), this.deadzone), r = shapeStick(g.axes[2] ?? 0, -(g.axes[3] ?? 0), this.deadzone), b = g.buttons.map((q) => q.pressed || q.value > 0.35);
      if (s.x || s.y || r.x || r.y || b.some((v, i) => v && !this.prev[i])) this.setDevice(kind(g.id));
      if (this.device !== 'keyboard') { if (s.x || s.y || !l) { x = s.x; y = s.y; } lx = r.x; ly = r.y; sp = sp || !!b[7]; jk = jk || !!b[6]; B.pass ||= !!b[0]; B.shoot ||= !!b[1]; B.lob ||= !!b[2]; B.through ||= !!b[3]; B.mod ||= !!b[4]; B.finesse ||= !!b[5]; }
      const edge = (i: number): boolean => !!b[i] && !this.prev[i]; if (b.some((v, i) => v && !this.prev[i])) this.onAny();
      if (this.menu) {
        if (edge(0)) this.onNav('ok'); if (edge(1)) this.onNav('back'); if (edge(9)) this.onNav('back'); if (edge(3)) this.onNav('extra');
        const n: Nav | null = b[12] || s.y > 0.6 ? 'up' : b[13] || s.y < -0.6 ? 'down' : b[14] || s.x < -0.6 ? 'left' : b[15] || s.x > 0.6 ? 'right' : null;
        if (n !== this.hold.n) { this.hold = { n, t: 0.38 }; if (n) this.onNav(n); } else if (n && (this.hold.t -= dt) <= 0) { this.hold.t = 0.11; this.onNav(n); }
      } else { if (edge(9)) this.onNav('pause'); if (edge(8)) this.onNav('camera'); if (edge(12)) this.onNav('restart'); if (edge(14)) this.onNav('prev'); if (edge(15)) this.onNav('next'); }
      this.prev = b;
    }
    // a button still held from the menu does nothing until it is let go
    if (this.menu || this.wasMenu) for (const k2 in B) if (B[k2]) this.blocked.add(k2); this.wasMenu = this.menu; for (const k2 of [...this.blocked]) if (!B[k2]) this.blocked.delete(k2); else B[k2] = false;
    if (B.mod && !this.mod) this.onSwitch(); Object.assign(this, B);
    this.move = { x, y }; this.look = { x: lx, y: ly }; this.sprint = sp; this.jockey = jk;
  }
}
export const kind = (id: string): Device => (/xbox|xinput|045e/i.test(id) ? 'xbox' : /054c|sony|playstation|dualsense|dualshock|wireless controller/i.test(id) ? 'playstation' : 'xbox');
export const GLYPH: Record<Device, Record<string, string>> = {
  keyboard: { move: 'W A S D', sprint: 'Shift', jockey: 'C', walk: 'X', pass: 'J', shoot: 'K', lob: 'L', through: 'I', finesse: 'E', mod: 'Q', knock: 'F', skill: 'Arrows', prev: ',', next: '.', pause: 'Esc', camera: 'V', ok: 'Enter', back: 'Esc', restart: 'R', nav: '↑ ↓' },
  xbox: { move: 'LS', sprint: 'RT', jockey: 'LT', walk: 'LS half', pass: 'A', shoot: 'B', lob: 'X', through: 'Y', finesse: 'RB', mod: 'LB', knock: 'RB + RS', skill: 'RS', prev: 'D-pad ←', next: 'D-pad →', pause: 'Menu', camera: 'View', ok: 'A', back: 'B', restart: 'D-pad ↑', nav: 'LS' },
  playstation: { move: 'L stick', sprint: 'R2', jockey: 'L2', walk: 'L stick half', pass: '✕', shoot: '○', lob: '□', through: '△', finesse: 'R1', mod: 'L1', knock: 'R1 + R stick', skill: 'R stick', prev: 'D-pad ←', next: 'D-pad →', pause: 'Options', camera: 'Create', ok: '✕', back: '○', restart: 'D-pad ↑', nav: 'L stick' },
};
