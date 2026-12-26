import { clamp } from '../core/math';
export type Device = 'keyboard' | 'xbox' | 'playstation';
export type Nav = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'pause' | 'camera' | 'restart' | 'prev' | 'next' | 'extra';
export interface Stick { x: number; y: number }

/** Radial deadzone with an outer lip, so slow walking and full tilt are both easy to hit. */
export function shapeStick(x: number, y: number, dead: number): Stick {
  const m = Math.hypot(x, y); if (m <= dead) return { x: 0, y: 0 };
  const k = clamp((m - dead) / (0.94 - dead), 0, 1) / m; return { x: x * k, y: y * k };
}
const NAVKEYS: Record<string, Nav> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back', KeyI: 'extra', KeyQ: 'prev', KeyE: 'next' };
export type Action = 'pass' | 'through' | 'lob' | 'shoot' | 'finesse' | 'mod' | 'sprint' | 'jockey';
export type KeyAction = Action | 'knock' | 'walk' | 'up' | 'down' | 'left' | 'right';
export type PadMap = Record<Action, number>; export type KeyMap = Record<KeyAction, string>;
export const PADMAP: PadMap = { pass: 0, shoot: 1, lob: 2, through: 3, mod: 4, finesse: 5, jockey: 6, sprint: 7 };
export const KEYMAP: KeyMap = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', pass: 'KeyJ', shoot: 'KeyK', lob: 'KeyL', through: 'KeyI', mod: 'KeyQ', finesse: 'KeyE', sprint: 'ShiftLeft', jockey: 'KeyC', knock: 'KeyF', walk: 'KeyX' };
/** keys the game keeps for itself */ const TAKEN = new Set(['Escape', 'Enter', 'Backspace', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyV', 'KeyR', 'KeyP', 'Comma', 'Period']), PADTAKEN = new Set([8, 9, 12, 13, 14, 15, 16]);
export const canBind = (v: string | number): boolean => (typeof v === 'number' ? !PADTAKEN.has(v) && v < 12 : !TAKEN.has(v) && !/^(F\d+|Meta|Context|AltGr)/.test(v));
/** puts a button on an action; whatever had it takes the old one */
export function rebind<K extends string, V>(m: Record<K, V>, k: NoInfer<K>, v: NoInfer<V>): Record<K, V> { const n = { ...m }, had = (Object.keys(m) as K[]).find((q) => q !== k && m[q] === v); if (had) n[had] = m[k]; n[k] = v; return n; }
/** where one person's input comes from: whatever was used last, the keyboard, or one controller */
export type Source = 'any' | 'keyboard' | number;
const KICKS = ['pass', 'through', 'lob', 'shoot', 'finesse', 'mod', 'knock'] as const;

/** one person's sticks and football buttons */
export class Hand {
  pass = false; through = false; lob = false; shoot = false; finesse = false; mod = false; knock = false; move: Stick = { x: 0, y: 0 }; look: Stick = { x: 0, y: 0 }; sprint = false; jockey = false; source: Source | null = null; onSwitch: () => void = () => {}; private blocked = new Set<string>(); private wasMenu = true;
  protected accept(B: Record<string, boolean>, move: Stick, look: Stick, sprint: boolean, jockey: boolean, menu: boolean): void {
    // a button still held from the menu does nothing until it is let go
    if (menu || this.wasMenu) for (const k in B) if (B[k]) this.blocked.add(k); this.wasMenu = menu; for (const k of [...this.blocked]) if (!B[k]) this.blocked.delete(k); else B[k] = false;
    if (B.mod && !this.mod) this.onSwitch(); Object.assign(this, B); this.move = move; this.look = look; this.sprint = sprint; this.jockey = jockey;
  }
  take(r: Raw, menu: boolean): void { this.accept(r.B, { x: r.x, y: r.y }, { x: r.lx, y: r.ly }, r.sp, r.jk, menu); }
}
interface Raw { x: number; y: number; lx: number; ly: number; sp: boolean; jk: boolean; B: Record<string, boolean> }
const blank = (): Raw => ({ x: 0, y: 0, lx: 0, ly: 0, sp: false, jk: false, B: Object.fromEntries(KICKS.map((k) => [k, false])) });

export class Input extends Hand {
  device: Device = 'keyboard'; deadzone = 0.14; vibration = true; /** the second person, when there is one */ readonly second = new Hand(); padMap: PadMap = { ...PADMAP }; keyMap: KeyMap = { ...KEYMAP };
  onNav: (n: Nav, from: Source) => void = () => {}; onDevice: (d: Device) => void = () => {}; onPad: (name: string | null, index: number) => void = () => {}; onAny: () => void = () => {};
  /** the next button or key goes here instead of to the game */ capture: ((v: string | number, d: Device) => void) | null = null;
  /** true while menus own the input */ menu = true;
  private keys = new Set<string>(); private prev = new Map<number, boolean[]>(); private hold = new Map<number, { n: Nav | null; t: number }>(); private pad = -1;
  constructor() {
    super(); this.source = 'any'; window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault(); const first = !this.keys.has(e.code); this.keys.add(e.code); if (first) this.onAny(); if (this.capture) { if (first) { const f = this.capture; this.capture = null; f(e.code, 'keyboard'); } return; }
      if (this.source === 'any' || this.source === 'keyboard' || this.menu) this.setDevice('keyboard'); const nav = (n: Nav): void => this.onNav(n, 'keyboard');
      if (this.menu) { const n = NAVKEYS[e.code]; if (n && (first || !['ok', 'back', 'extra', 'prev', 'next'].includes(n))) nav(n); }
      else if (first) { if (e.code === 'Escape' || e.code === 'KeyP') nav('pause'); if (e.code === 'KeyV') nav('camera'); if (e.code === 'KeyR') nav('restart'); if (e.code === 'Comma') nav('prev'); if (e.code === 'Period') nav('next'); }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code)); window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('gamepadconnected', (e) => { const g = (e as GamepadEvent).gamepad; if (this.source === 'any') { this.pad = g.index; this.setDevice(kind(g.id)); } this.onPad(kind(g.id) === 'playstation' ? 'PlayStation controller' : 'Controller', g.index); });
    window.addEventListener('gamepaddisconnected', (e) => { const i = (e as GamepadEvent).gamepad.index; this.prev.delete(i); if (this.source !== 'any' ? this.source === i || this.second.source === i : i === this.pad) { if (i === this.pad) this.pad = -1; if (this.source === 'any') this.setDevice('keyboard'); this.onPad(null, i); } });
  }
  private setDevice(d: Device): void { if (d !== this.device) { this.device = d; this.onDevice(d); } }
  /** controllers plugged in now */
  pads(): Gamepad[] { const l = [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g?.connected), s = l.filter((g) => g.mapping === 'standard'); return s.length ? s : l; }
  /** hand out the devices; without a second one everything belongs to the first person */
  seat(a: Source, b: Source | null): void { this.source = a; this.second.source = b; const g = typeof a === 'number' ? this.pads().find((p) => p.index === a) : null; if (a === 'keyboard') this.setDevice('keyboard'); else if (g) this.setDevice(kind(g.id)); }
  rumble(strong: number, weak: number, ms: number, who = 0): void { if (!this.vibration) return; const src = who ? this.second.source : this.source, g = (src === 'any' ? (this.device === 'keyboard' ? null : this.current()) : this.pads().find((p) => p.index === src)) as (Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } }) | null | undefined; g?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); }
  private current(): Gamepad | null { const l = this.pads(), g = l.find((q) => q.index === this.pad) ?? l[0] ?? null; if (g) this.pad = g.index; return g; }
  private keyboard(): Raw {
    const k = this.keys, m = this.keyMap, a = (...c: string[]): number => (c.some((x) => k.has(x) || (x === 'ShiftLeft' && k.has('ShiftRight'))) ? 1 : 0), r = blank(); let x = a(m.right) - a(m.left), y = a(m.up) - a(m.down); const l = Math.hypot(x, y), slow = a('AltLeft', m.walk) ? 0.5 : 1; if (l > 1) { x /= l; y /= l; }
    /* the arrow keys are the skill stick */ let lx = a('ArrowRight') - a('ArrowLeft'), ly = a('ArrowUp') - a('ArrowDown'); if (lx && ly) { lx *= Math.SQRT1_2; ly *= Math.SQRT1_2; } for (const b of KICKS) r.B[b] = !!a(m[b]); return Object.assign(r, { x: x * slow, y: y * slow, lx, ly, sp: !!a(m.sprint), jk: !!a(m.jockey) });
  }
  private gamepad(g: Gamepad, b: boolean[]): Raw { const m = this.padMap, s = shapeStick(g.axes[0] ?? 0, -(g.axes[1] ?? 0), this.deadzone), q = shapeStick(g.axes[2] ?? 0, -(g.axes[3] ?? 0), this.deadzone), r = blank(); for (const k of KICKS) if (k !== 'knock') r.B[k] = !!b[m[k]]; return Object.assign(r, { x: s.x, y: s.y, lx: q.x, ly: q.y, sp: !!b[m.sprint], jk: !!b[m.jockey] }); }
  poll(dt: number): void {
    const key = this.keyboard(), seen = new Map<number, Raw>(); for (const g of this.pads()) {
      const b = g.buttons.map((q) => q.pressed || q.value > 0.35), was = this.prev.get(g.index) ?? [], r = this.gamepad(g, b), edge = (i: number): boolean => !!b[i] && !was[i], hit = b.findIndex((v, i) => v && !was[i]); seen.set(g.index, r); this.prev.set(g.index, b); if (hit >= 0) this.onAny();
      if (this.capture) { if (hit >= 0) { const f = this.capture; this.capture = null; f(hit, kind(g.id)); } continue; }
      if (hit >= 0 || r.x || r.y || r.lx || r.ly) { if (this.source === 'any') this.pad = g.index; if (this.source === 'any' || this.source === g.index || this.menu) this.setDevice(kind(g.id)); } const nav = (n: Nav): void => this.onNav(n, g.index);
      if (this.menu) {
        if (edge(0)) nav('ok'); if (edge(1) || edge(9)) nav('back'); if (edge(3)) nav('extra'); if (edge(4)) nav('prev'); if (edge(5)) nav('next');
        const n: Nav | null = b[12] || r.y > 0.6 ? 'up' : b[13] || r.y < -0.6 ? 'down' : b[14] || r.x < -0.6 ? 'left' : b[15] || r.x > 0.6 ? 'right' : null, h = this.hold.get(g.index) ?? { n: null, t: 0 }; this.hold.set(g.index, h);
        if (n !== h.n) { h.n = n; h.t = 0.38; if (n) nav(n); } else if (n && (h.t -= dt) <= 0) { h.t = 0.11; nav(n); }
      } else { if (edge(9)) nav('pause'); if (edge(8)) nav('camera'); if (edge(12)) nav('restart'); if (edge(14)) nav('prev'); if (edge(15)) nav('next'); }
    }
    const from = (s: Source | null): Raw => { if (s === null) return blank(); if (s === 'keyboard') return key; if (s !== 'any') return seen.get(s) ?? blank(); const g = this.device === 'keyboard' ? null : seen.get(this.current()?.index ?? -1); if (!g) return key; const r: Raw = { ...g, sp: g.sp || key.sp, jk: g.jk || key.jk, B: { ...g.B } }; for (const k of KICKS) r.B[k] ||= key.B[k]!; if (!g.x && !g.y) { r.x = key.x; r.y = key.y; } return r; };
    this.take(from(this.source), this.menu); this.second.take(from(this.second.source), this.menu);
  }
}
export const kind = (id: string): Device => (/xbox|xinput|045e/i.test(id) ? 'xbox' : /054c|sony|playstation|dualsense|dualshock|wireless controller/i.test(id) ? 'playstation' : 'xbox');
const PADN: Record<'xbox' | 'playstation', string[]> = { xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS click', 'RS click'], playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'] };
export const keyName = (c: string): string => ({ ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', Semicolon: ';', Quote: "'", Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`' } as Record<string, string>)[c] ?? c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
export const buttonName = (d: Device, v: string | number): string => (typeof v === 'string' ? keyName(v) : PADN[d === 'playstation' ? 'playstation' : 'xbox'][v] ?? `Button ${v}`);
/** what the screen calls each button, after any remapping */
export function relabel(p: PadMap, k: KeyMap): void {
  for (const d of ['xbox', 'playstation'] as const) { const G = GLYPH[d]; for (const a of Object.keys(PADMAP) as Action[]) G[a] = PADN[d][p[a]]!; G.knock = `${G.finesse} + ${G.skill}`; }
  const K = GLYPH.keyboard; for (const a of [...(Object.keys(PADMAP) as Action[]), 'knock', 'walk'] as const) K[a] = keyName(k[a]); K.move = [k.up, k.left, k.down, k.right].map(keyName).join(' ');
}
export const GLYPH: Record<Device, Record<string, string>> = {
  keyboard: { move: 'W A S D', sprint: 'Shift', jockey: 'C', walk: 'X', pass: 'J', shoot: 'K', lob: 'L', through: 'I', finesse: 'E', mod: 'Q', knock: 'F', skill: 'Arrows', prev: ',', next: '.', pause: 'Esc', camera: 'V', ok: 'Enter', back: 'Esc', restart: 'R', nav: '↑ ↓' },
  xbox: { move: 'LS', sprint: 'RT', jockey: 'LT', walk: 'LS half', pass: 'A', shoot: 'B', lob: 'X', through: 'Y', finesse: 'RB', mod: 'LB', knock: 'RB + RS', skill: 'RS', prev: 'D-pad ←', next: 'D-pad →', pause: 'Menu', camera: 'View', ok: 'A', back: 'B', restart: 'D-pad ↑', nav: 'LS' },
  playstation: { move: 'L stick', sprint: 'R2', jockey: 'L2', walk: 'L stick half', pass: '✕', shoot: '○', lob: '□', through: '△', finesse: 'R1', mod: 'L1', knock: 'R1 + R stick', skill: 'R stick', prev: 'D-pad ←', next: 'D-pad →', pause: 'Options', camera: 'Create', ok: '✕', back: '○', restart: 'D-pad ↑', nav: 'L stick' },
};
