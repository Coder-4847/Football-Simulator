import { GLYPH, type Device, type Nav } from '../input/input';
import type { Club } from '../game/clubs';
import type { Gate } from '../game/courses';

export interface Item { label: string; note?: string; run?: () => void; value?: () => string; change?: (d: number) => void; icon?: HTMLCanvasElement; right?: string }
export interface Screen { title: string; sub?: string; body?: string; items: Item[]; back?: () => void; style?: 'menu' | 'pause'; brand?: boolean; onSelect?: (i: number) => void; start?: number }
const el = <K extends keyof HTMLElementTagNameMap>(t: K, c = '', h = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(t); if (c) e.className = c; if (h) e.innerHTML = h; return e; };
export const fmt = (t: number): string => t.toFixed(2);

export class UI {
  private root = document.getElementById('ui')!; private scr = el('div', 'screen'); private hud = el('div'); private toastEl = el('div', 'toast'); private loadEl = el('div'); private cur: Screen | null = null; private idx = 0; private rows: HTMLElement[] = []; private tt = 0;
  private plate!: Record<'no' | 'nm' | 'sp' | 'bar' | 'fill', HTMLElement>; private clock = el('div', 'clock'); private ct = el('div', 't'); private cg = el('div', 'g'); private hint = el('div', 'hint'); private split = el('div', 'split'); private radar = el('canvas'); private fpsEl = el('div'); device: Device = 'keyboard'; hints = true; ballKeys = false;
  tick: () => void = () => {}; okSound: () => void = () => {};
  constructor() {
    this.hud.id = 'hud'; this.radar.id = 'radar'; this.radar.width = 432; this.radar.height = 282; this.fpsEl.id = 'fps';
    const p = el('div', 'plate', '<div class="nm"><span class="no"></span><span class="n"></span><span class="sp"></span></div><div class="bar"><i></i></div>'), q = (s: string): HTMLElement => p.querySelector(s)!; this.plate = { no: q('.no'), nm: q('.n'), sp: q('.sp'), bar: q('.bar'), fill: q('.bar i') };
    this.board.append(this.bb, this.bs); this.hud.append(this.board, this.pow); this.clock.append(this.ct, this.cg); this.hud.append(p, this.clock, this.hint, this.split, this.radar);
    this.loadEl.id = 'load'; this.loadEl.innerHTML = '<h1>Football Simulator</h1><div class="bar"><i></i></div><p>Loading players and stadium</p>';
    this.root.append(this.hud, this.scr, this.toastEl, this.fpsEl, this.loadEl);
  }
  progress(k: number, t?: string): void { (this.loadEl.querySelector('i') as HTMLElement).style.transform = `scaleX(${k})`; if (t) this.loadEl.querySelector('p')!.textContent = t; }
  loaded(): void { this.loadEl.classList.add('off'); setTimeout(() => this.loadEl.remove(), 600); }
  get open(): boolean { return !!this.cur; }
  show(s: Screen): void {
    this.hud.classList.add('under'); this.cur = s; this.idx = s.start ?? 0; const e = this.scr; e.className = `screen ${s.style ?? 'menu'}`; e.innerHTML = ''; void e.offsetWidth; e.classList.add('on'); const c = el('div', 'col');
    c.append(s.brand ? el('div', 'brand', `<h1>${s.title}</h1><p>${s.sub ?? ''}</p>`) : el('div', '', `<h2>${s.title}</h2>${s.sub ? `<p class="sub">${s.sub}</p>` : ''}${s.body ?? ''}`));
    const l = el('div', 'list'); this.rows = s.items.map((it, i) => { const b = el('button', 'item'); b.tabIndex = -1; if (it.icon) b.append(it.icon); b.append(el('span', 'grow', `${it.label}${it.note ? `<small>${it.note}</small>` : ''}`)); if (it.right) b.append(el('span', 'time', it.right)); if (it.value) b.append(el('span', 'val')); b.onpointerenter = (ev): void => { if (ev.movementX || ev.movementY) this.select(i); }; b.onclick = (ev): void => { this.select(i); if (it.change) { const r = b.getBoundingClientRect(), v = b.querySelector('.val')!.getBoundingClientRect(); it.change(ev.clientX > r.left && ev.clientX < v.left + v.width / 2 && ev.clientX > v.left ? -1 : 1); this.tick(); this.vals(); } else { this.okSound(); it.run?.(); } }; l.append(b); return b; }); c.append(l); e.append(c); const k = el('div', 'keys'); e.append(k); this.keysRow(); this.vals(); this.select(this.idx, true);
  }
  hide(): void { this.hud.classList.remove('under'); this.cur = null; this.scr.classList.remove('on'); }
  private keysRow(): void { const k = this.scr.querySelector('.keys'); if (!k || !this.cur) return; const g = GLYPH[this.device]; k.innerHTML = `<span><kbd>${g.nav}</kbd>Navigate</span><span><kbd>${g.ok}</kbd>Select</span>${this.cur.back ? `<span><kbd>${g.back}</kbd>Back</span>` : ''}`; }
  private vals(): void { this.cur?.items.forEach((it, i) => { if (it.value) this.rows[i]!.querySelector('.val')!.innerHTML = `<i>◀</i>${it.value()}<i>▶</i>`; }); }
  private select(i: number, quiet = false): void { if (i !== this.idx && !quiet) this.tick(); this.idx = i; this.rows.forEach((r, j) => r.classList.toggle('sel', j === i)); this.rows[i]?.scrollIntoView({ block: 'nearest' }); this.cur?.onSelect?.(i); }
  nav(n: Nav): void {
    const s = this.cur; if (!s) return; const c = s.items.length, it = s.items[this.idx];
    if (n === 'up' || n === 'down') { if (c) this.select((this.idx + (n === 'down' ? 1 : c - 1)) % c); } else if (n === 'left' || n === 'right') { if (it?.change) { it.change(n === 'right' ? 1 : -1); this.tick(); this.vals(); } }
    else if (n === 'ok') { if (it?.change) { it.change(1); this.vals(); this.tick(); } else { this.okSound(); it?.run?.(); } } else if (n === 'back') { if (s.back) { this.tick(); s.back(); } }
  }
  setDevice(d: Device): void { this.device = d; this.keysRow(); this.hintRow(); }
  private hintRow(): void { const g = GLYPH[this.device]; this.hint.innerHTML = this.hints ? (this.ballKeys ? `<span><kbd>${g.pass}</kbd>Pass</span><span><kbd>${g.through}</kbd>Through</span><span><kbd>${g.shoot}</kbd>Shoot</span><span><kbd>${g.lob}</kbd>Lob</span>` : `<span><kbd>${g.sprint}</kbd>Sprint</span><span><kbd>${g.jockey}</kbd>Jockey</span>`) + `<span><kbd>${g.camera}</kbd>Camera</span><span><kbd>${g.pause}</kbd>Pause</span>` : ''; }
  showHud(on: boolean): void { this.hud.classList.toggle('on', on); this.hintRow(); }
  setPlayer(name: string, no: number, c: Club): void { this.plate.nm.textContent = name; this.plate.no.textContent = String(no); const st = document.documentElement.style; st.setProperty('--club', c.shirt); st.setProperty('--club2', c.number); }
  update(kmh: number, energy: number): void { this.plate.sp.textContent = `${Math.round(kmh)} km/h`; this.plate.fill.style.transform = `scaleX(${energy.toFixed(3)})`; this.plate.bar.classList.toggle('low', energy < 0.3); }
  setClock(on: boolean, t = 0, html = ''): void { this.clock.classList.toggle('on', on); if (on) { this.ct.textContent = fmt(t); if (this.cg.innerHTML !== html) this.cg.innerHTML = html; } }
  private pow = el('div', 'pow', '<i></i>'); private powFill = this.pow.querySelector('i') as HTMLElement; private board = el('div', 'board'); private bb = el('div', 'b'); private bs = el('div', 's');
  /** charge bar under the player, at screen position x, y (0..1) */
  power(v: number | null, x = 0, y = 0): void { this.pow.classList.toggle('on', v !== null); if (v === null) return; this.pow.style.left = `${(x * 100).toFixed(2)}%`; this.pow.style.top = `${(y * 100).toFixed(2)}%`; this.powFill.style.transform = `scaleX(${v.toFixed(3)})`; this.pow.classList.toggle('hot', v > 0.84); }
  setBoard(on: boolean, name = '', big = '', small = ''): void { this.board.classList.toggle('on', on); if (!on) return; if (this.bb.textContent !== big) this.bb.textContent = big; const h = `<strong>${name}</strong>${small}`; if (this.bs.innerHTML !== h) this.bs.innerHTML = h; }
  /** big mid-screen call: goal, saved, wide */
  call(t: string, sub = '', tone = ''): void { this.split.innerHTML = `${t}${sub ? `<small>${sub}</small>` : ''}`; this.split.className = `split big ${tone}`; void this.split.offsetWidth; this.split.classList.add('on'); }
  flash(t: string): void { this.split.className = 'split'; this.split.textContent = t; this.split.classList.remove('on'); void this.split.offsetWidth; this.split.classList.add('on'); }
  toast(t: string): void { this.toastEl.textContent = t; this.toastEl.classList.add('on'); clearTimeout(this.tt); this.tt = window.setTimeout(() => this.toastEl.classList.remove('on'), 2400); }
  fps(v: string | null): void { this.fpsEl.style.display = v ? 'block' : 'none'; if (v) this.fpsEl.textContent = v; }
  drawRadar(dots: Array<{ x: number; z: number; face: number; me: boolean; colour: string }>, ball: { x: number; z: number } | null, gates: Gate[], next: number): void {
    const g = this.radar.getContext('2d')!, W = 432, H = 282, s = 3.85, X = (v: number): number => W / 2 + v * s, Z = (v: number): number => H / 2 + v * s; g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(9,13,19,.62)'; g.beginPath(); g.roundRect(0, 0, W, H, 8); g.fill(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; g.strokeRect(X(-52.5), Z(-34), 105 * s, 68 * s); g.beginPath(); g.moveTo(X(0), Z(-34)); g.lineTo(X(0), Z(34)); g.stroke(); g.beginPath(); g.arc(X(0), Z(0), 9.15 * s, 0, 7); g.stroke(); for (const k of [-1, 1]) g.strokeRect(k < 0 ? X(-52.5) : X(36), Z(-20.15), 16.5 * s, 40.3 * s);
    gates.forEach((q, i) => { g.strokeStyle = i < next ? 'rgba(255,255,255,.25)' : i === next ? '#c8f542' : '#fff'; g.lineWidth = i === next ? 6 : 3; const c = Math.cos(q.a) * q.w * 0.5 * s, n = -Math.sin(q.a) * q.w * 0.5 * s; g.beginPath(); g.moveTo(X(q.x) - c, Z(q.z) - n); g.lineTo(X(q.x) + c, Z(q.z) + n); g.stroke(); });
    for (const d of dots) { g.save(); g.translate(X(d.x), Z(d.z)); if (d.me) { g.rotate(-d.face + Math.PI); g.fillStyle = '#c8f542'; g.beginPath(); g.moveTo(0, -18); g.lineTo(8, -6); g.lineTo(-8, -6); g.fill(); } g.fillStyle = d.colour; g.beginPath(); g.arc(0, 0, d.me ? 9 : 7.5, 0, 7); g.fill(); g.lineWidth = 2.5; g.strokeStyle = d.me ? '#c8f542' : 'rgba(255,255,255,.9)'; g.stroke(); g.restore(); }
    if (ball) { g.fillStyle = '#fff'; g.strokeStyle = '#0a0e14'; g.lineWidth = 2; g.beginPath(); g.arc(X(ball.x), Z(ball.z), 5, 0, 7); g.fill(); g.stroke(); }
  }
}
