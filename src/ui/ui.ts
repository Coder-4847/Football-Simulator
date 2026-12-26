import { GLYPH, type Device, type Nav, type Source } from '../input/input';
import type { Club } from '../game/clubs';
import type { Gate } from '../game/courses';
import { crest } from '../game/matchui';
import type { TrickDef } from '../sim/tricks';

export interface Item { label: string; note?: string; run?: () => void; value?: () => string; change?: (d: number) => void; icon?: HTMLCanvasElement; right?: string; cls?: string }
export interface Screen { title: string; sub?: string; body?: string; items: Item[]; back?: () => void; style?: 'menu' | 'pause'; brand?: boolean; /** a picture beside the list */ side?: HTMLElement; onSelect?: (i: number) => void; start?: number; /** groups of items, changed with the shoulder buttons */ tabs?: { names: string[]; at: number; go: (i: number) => void }; /** first refusal on any input; true when it was used */ grab?: (n: Nav, from: Source) => boolean; /** what the triangle or Y button does here */ extra?: { label: string; run: () => void }; keys?: Array<[string, string]>; cls?: string }
const el = <K extends keyof HTMLElementTagNameMap>(t: K, c = '', h = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(t); if (c) e.className = c; if (h) e.innerHTML = h; return e; };
export const stars = (n: number): string => `<span class="st">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
const ARROW = (turn: number): string => `<svg viewBox="0 0 20 20" style="transform:rotate(${turn}deg)"><path d="M10 2.5 16.5 10h-4v7.5h-5V10h-4z"/></svg>`;
/** draws a skill input. `up` turns the arrows to match the way the player faces on screen */
export function gesture(g: string, d: Device, mirror = false, up = 0): string {
  const G = GLYPH[d], T: Record<string, number> = { F: 0, R: 90, B: 180, L: 270 }; if (g.includes('SHOT')) return `${g[0] === '+' ? `<kbd>${G.mod}</kbd>` : ''}<kbd>${G.shoot}</kbd><em>then</em><kbd>${G.pass}</kbd>`;
  return (g[0] === '+' ? `<kbd>${G.mod}</kbd>` : '') + g.replace('+', '').split(',').map((p) => `<span class="fl">${[...p.replace('_', '')].map((c) => ARROW(T[c]! * (mirror ? -1 : 1) + up)).join('')}${p.includes('_') ? '<em>hold</em>' : ''}</span>`).join('');
}
/** colours of the two people playing */ export const SEAT = ['#c8f542', '#59d3ff'] as const;
export const fmt = (t: number): string => t.toFixed(2);

export class UI {
  private root = document.getElementById('ui')!; private scr = el('div', 'screen'); private hud = el('div'); private toastEl = el('div', 'toast'); private loadEl = el('div'); private cur: Screen | null = null; private idx = 0; private rows: HTMLElement[] = []; private tt = 0;
  private plates: Array<Record<'no' | 'nm' | 'sp' | 'bar' | 'fill', HTMLElement>> = []; private edges: HTMLElement[] = []; private clock = el('div', 'clock'); private ct = el('div', 't'); private cg = el('div', 'g'); private hint = el('div', 'hint'); private split = el('div', 'split'); private radar = el('canvas'); private fpsEl = el('div'); device: Device = 'keyboard'; hints = true; ballKeys = false; /** defending: the kick buttons mean something else */ private def = false; private small = false;
  tick: () => void = () => {}; okSound: () => void = () => {};
  constructor() {
    this.hud.id = 'hud'; this.radar.id = 'radar'; this.radar.width = 432; this.radar.height = 282; this.fpsEl.id = 'fps';
    for (const b of ['', ' b']) { const p = el('div', `plate${b}`, '<div class="nm"><span class="no"></span><span class="n"></span><span class="sp"></span></div><div class="bar"><i></i></div>'), q = (s: string): HTMLElement => p.querySelector(s)!; this.plates.push({ no: q('.no'), nm: q('.n'), sp: q('.sp'), bar: q('.bar'), fill: q('.bar i') }); const e = el('div', 'edge', `<i><svg viewBox="0 0 20 20"><path d="M10 1 17 13 10 10 3 13z" fill="${SEAT[b ? 1 : 0]}"/></svg></i><b></b>`); this.edges.push(e); this.hud.append(p, e); }
    this.board.append(this.bb, this.bs); this.hud.append(this.board, ...this.pows, this.score, this.extraEl, this.card); this.clock.append(this.ct, this.cg); this.hud.append(this.clock, this.hint, this.split, this.radar);
    this.loadEl.id = 'load'; this.loadEl.innerHTML = '<h1>Football Simulator</h1><div class="bar"><i></i></div><p>Loading players and stadium</p>';
    this.root.append(this.hud, this.scr, this.toastEl, this.fpsEl, this.loadEl);
  }
  progress(k: number, t?: string): void { (this.loadEl.querySelector('i') as HTMLElement).style.transform = `scaleX(${k})`; if (t) this.loadEl.querySelector('p')!.textContent = t; }
  loaded(): void { this.loadEl.classList.add('off'); setTimeout(() => this.loadEl.remove(), 600); }
  get open(): boolean { return !!this.cur; }
  show(s: Screen): void {
    const was = !!this.cur; this.hud.classList.add('under'); this.cur = s; this.idx = s.start ?? 0; const e = this.scr; e.className = `screen ${s.style ?? 'menu'}${was ? ' still' : ''}`; e.innerHTML = ''; void e.offsetWidth; e.classList.add('on'); const c = el('div', 'col');
    c.append(s.brand ? el('div', 'brand', `<h1>${s.title}</h1><p>${s.sub ?? ''}</p>`) : el('div', '', `<h2>${s.title}</h2>${s.sub ? `<p class="sub">${s.sub}</p>` : ''}<div class="bd">${s.body ?? ''}</div>`)); e.classList.toggle('wide', !!s.side); if (s.cls) e.classList.add(s.cls); if (s.tabs) { const T = s.tabs, t = el('div', 'tabs', '<kbd></kbd>'); T.names.forEach((q, i) => { const b = el('button', i === T.at ? 'on' : '', q); b.tabIndex = -1; b.onclick = (): void => { this.tick(); T.go(i); }; t.append(b); }); t.append(el('kbd')); c.lastElementChild!.append(t); } if (s.side) e.append(s.side);
    const l = el('div', 'list'); this.rows = s.items.map((it, i) => { const b = el('button', `item ${it.cls ?? ''}`); b.tabIndex = -1; if (it.icon) b.append(it.icon); b.append(el('span', 'grow', `${it.label}${it.note ? `<small>${it.note}</small>` : ''}`)); if (it.right) b.append(el('span', 'time', it.right)); if (it.value) b.append(el('span', 'val')); b.onpointerenter = (ev): void => { if (ev.movementX || ev.movementY) this.select(i); }; b.onclick = (ev): void => { this.select(i); if (it.change) { const r = b.getBoundingClientRect(), v = b.querySelector('.val')!.getBoundingClientRect(); it.change(ev.clientX > r.left && ev.clientX < v.left + v.width / 2 && ev.clientX > v.left ? -1 : 1); this.tick(); this.vals(); } else { this.okSound(); it.run?.(); } }; l.append(b); return b; }); c.append(l); e.append(c); const k = el('div', 'keys'); e.append(k); this.keysRow(); this.vals(); this.select(this.idx, true);
  }
  setBody(h: string): void { const b = this.scr.querySelector('.bd'); if (b) b.innerHTML = h; }
  hide(): void { this.hud.classList.remove('under'); this.cur = null; this.scr.classList.remove('on'); }
  private keysRow(): void { const k = this.scr.querySelector('.keys'); if (!k || !this.cur) return; const g = GLYPH[this.device]; const tb = this.scr.querySelectorAll('.tabs kbd'); if (tb.length) { tb[0]!.textContent = this.device === 'keyboard' ? 'Q' : this.device === 'xbox' ? 'LB' : 'L1'; tb[1]!.textContent = this.device === 'keyboard' ? 'E' : this.device === 'xbox' ? 'RB' : 'R1'; } const x = this.device === 'keyboard' ? 'I' : this.device === 'xbox' ? 'Y' : '△'; k.innerHTML = `${(this.cur.keys ?? [[g.nav!, 'Navigate']]).map(([a, b]) => `<span><kbd>${a}</kbd>${b}</span>`).join('')}<span><kbd>${g.ok}</kbd>Select</span>${this.cur.extra ? `<span><kbd>${x}</kbd>${this.cur.extra.label}</span>` : ''}${this.cur.back ? `<span><kbd>${g.back}</kbd>Back</span>` : ''}`; }
  private vals(): void { this.cur?.items.forEach((it, i) => { if (it.value) this.rows[i]!.querySelector('.val')!.innerHTML = `<i>◀</i>${it.value()}<i>▶</i>`; }); }
  private select(i: number, quiet = false): void { if (i !== this.idx && !quiet) this.tick(); this.idx = i; this.rows.forEach((r, j) => r.classList.toggle('sel', j === i)); this.rows[i]?.scrollIntoView({ block: 'nearest' }); this.cur?.onSelect?.(i); }
  nav(n: Nav, from: Source = 'any'): void {
    const s = this.cur; if (!s) return; if (s.grab?.(n, from)) { this.tick(); return; } if (s.tabs && (n === 'prev' || n === 'next')) { const T = s.tabs, l = T.names.length; this.tick(); T.go((T.at + (n === 'next' ? 1 : l - 1)) % l); return; } if (n === 'extra' && s.extra) { this.okSound(); s.extra.run(); return; } const c = s.items.length, it = s.items[this.idx];
    if (n === 'up' || n === 'down') { if (c) this.select((this.idx + (n === 'down' ? 1 : c - 1)) % c); } else if (n === 'left' || n === 'right') { if (it?.change) { it.change(n === 'right' ? 1 : -1); this.tick(); this.vals(); } }
    else if (n === 'ok') { if (it?.change) { it.change(1); this.vals(); this.tick(); } else { this.okSound(); it?.run?.(); } } else if (n === 'back') { if (s.back) { this.tick(); s.back(); } }
  }
  private cap = el('div', 'cap'); private rtag = el('div', 'rtag', '<i></i>Replay<b><s></s></b>'); private wipeEl = el('div', 'wipe', '<i></i><i></i><i></i><u></u>');
  /** the picture belongs to the director: scoreboard furniture steps aside */
  cinema(on: boolean): void { this.hud.classList.toggle('cine', on); if (!this.cap.parentNode) this.root.prepend(this.cap, this.rtag, this.wipeEl); }
  caption(html: string, kind: string): void { this.hud.classList.toggle('lens', kind === 'view'); this.cap.className = `cap ${kind}${html ? ' on' : ''}`; if (html) this.cap.innerHTML = html; }
  percent(t: string): void { const e = this.cap.querySelector('.pc'); if (e && e.textContent !== t) e.textContent = t; }
  replayTag(on: boolean): void { this.rtag.classList.toggle('on', on); this.scrub(0); }
  scrub(k: number): void { (this.rtag.querySelector('s') as HTMLElement).style.transform = `scaleX(${k.toFixed(3)})`; }
  /** club colours sweep across to hide a cut */
  wipe(c: Club): void { const w = this.wipeEl, q = w.children as HTMLCollectionOf<HTMLElement>; q[0]!.style.background = c.trim; q[1]!.style.background = c.second; q[2]!.style.background = c.shirt; (q[3] as HTMLElement).innerHTML = crest(c); w.classList.remove('on'); void w.offsetWidth; w.classList.add('on'); }
  private busyEl = el('div', 'busy', '<i></i>Getting the ground ready');
  busy(on: boolean): void { if (!this.busyEl.parentNode) this.root.append(this.busyEl); this.busyEl.classList.toggle('on', on); }
  radarOn(on: boolean): void { this.radar.style.display = on ? '' : 'none'; }
  setDevice(d: Device): void { this.device = d; this.keysRow(); this.hintRow(); }
  defending(on: boolean): void { if (on !== this.def) { this.def = on; this.hintRow(); } }
  field(small: boolean): void { this.small = small; }
  private sit = '';
  /** a moment with its own controls: a dead ball, or the ball in the keeper's hands */
  situation(s: string): void { if (s !== this.sit) { this.sit = s; this.hintRow(); } }
  private hintRow(): void { const g = GLYPH[this.device], k = (...l: Array<[string, string]>): string => l.map(([a, b]) => `<span><kbd>${a}</kbd>${b}</span>`).join(''), S: Record<string, string> = { wait: ' ', keeper: k([g.move!, 'Aim'], [g.pass!, 'Throw'], [g.lob!, 'Kick long']), throw: k([g.move!, 'Aim'], [g.pass!, 'Throw in']), penalty: k([g.move!, 'Pick a side'], [g.shoot!, 'Hold for power']), dive: k([g.move!, 'Choose which way the keeper dives']), corner: k([g.move!, 'Aim'], [g.lob!, 'Cross'], [g.pass!, 'Short']), free: k([g.move!, 'Aim'], [g.shoot!, 'Shoot'], [g.lob!, 'Lob'], [g.pass!, 'Pass']), kickoff: k([g.pass!, 'Pass to start']), goalkick: k([g.move!, 'Aim'], [g.pass!, 'Short'], [g.lob!, 'Long']) };
    this.hint.innerHTML = this.hints ? (S[this.sit] ? S[this.sit]! : this.def ? `<span><kbd>${g.shoot}</kbd>Tackle</span><span><kbd>${g.lob}</kbd>Slide</span><span><kbd>${g.pass}</kbd>Contain</span><span><kbd>${g.finesse}</kbd>Second man</span><span><kbd>${g.mod}</kbd>Switch</span>` : this.ballKeys ? `<span><kbd>${g.pass}</kbd>Pass</span><span><kbd>${g.through}</kbd>Through</span><span><kbd>${g.shoot}</kbd>Shoot</span><span><kbd>${g.lob}</kbd>Lob</span><span><kbd>${g.skill}</kbd>Skills</span>` : `<span><kbd>${g.sprint}</kbd>Sprint</span><span><kbd>${g.jockey}</kbd>Jockey</span>`) + `<span><kbd>${g.pause}</kbd>Pause</span>` : ''; }
  showHud(on: boolean): void { this.hud.classList.toggle('on', on); this.hintRow(); }
  setPlayer(name: string, no: number, c: Club, st5 = 0, who = 0): void { const P = this.plates[who]!; if (who) { P.no.style.cssText = `background:${c.shirt};color:${c.number}`; P.nm.innerHTML = `${name}${st5 ? `<small>${st5}★</small>` : ''}`; P.no.textContent = String(no); return; } P.nm.innerHTML = `${name}${st5 ? `<small>${st5}★</small>` : ''}`; P.no.textContent = String(no); const st = document.documentElement.style; st.setProperty('--club', c.shirt); st.setProperty('--club2', c.number); }
  update(kmh: number, energy: number, who = 0): void { const P = this.plates[who]!; P.sp.textContent = `${Math.round(kmh)} km/h`; P.fill.style.transform = `scaleX(${energy.toFixed(3)})`; P.bar.classList.toggle('low', energy < 0.3); }
  setClock(on: boolean, t = 0, html = ''): void { this.clock.classList.toggle('on', on); if (on) { this.ct.textContent = fmt(t); if (this.cg.innerHTML !== html) this.cg.innerHTML = html; } }
  private pows = [el('div', 'pow', '<i></i>'), el('div', 'pow b', '<i></i>')]; duo(on: boolean): void { this.hud.classList.toggle('duo', on); if (!on) { this.power(null, 0, 0, 1); this.edge(1, null); } }
  /** a player out of the picture: an arrow at the edge of the screen, x and y in screen shares */
  edge(who: number, p: { x: number; y: number; turn: number } | null, no = 0): void { const e = this.edges[who]!; e.classList.toggle('on', !!p); if (!p) return; e.style.left = `${(p.x * 100).toFixed(2)}%`; e.style.top = `${(p.y * 100).toFixed(2)}%`; (e.firstElementChild as HTMLElement).style.transform = `rotate(${p.turn.toFixed(2)}rad)`; const b = e.lastElementChild as HTMLElement; b.textContent = String(no); b.style.left = `${(-Math.sin(p.turn) * 1.9).toFixed(2)}rem`; b.style.top = `${(Math.cos(p.turn) * 1.9).toFixed(2)}rem`; }
  private board = el('div', 'board'); private bb = el('div', 'b'); private bs = el('div', 's');
  /** charge bar under the player, at screen position x, y (0..1) */
  power(v: number | null, x = 0, y = 0, who = 0): void { const P = this.pows[who]!; P.classList.toggle('on', v !== null); if (v === null) return; P.style.left = `${(x * 100).toFixed(2)}%`; P.style.top = `${(y * 100).toFixed(2)}%`; (P.firstElementChild as HTMLElement).style.transform = `scaleX(${v.toFixed(3)})`; P.classList.toggle('hot', v > 0.84); }
  setBoard(on: boolean, name = '', big = '', small = ''): void { this.board.classList.toggle('on', on); if (!on) return; if (this.bb.textContent !== big) this.bb.textContent = big; const h = `<strong>${name}</strong>${small}`; if (this.bs.innerHTML !== h) this.bs.innerHTML = h; }
  private score = el('div', 'score', '<span class="t"></span><span class="n a"></span><span class="g"></span><span class="n b"></span>'); private card = el('div', 'card'); private ck = '';
  private exk = ''; private extraEl = el('div', 'extra'); private low = el('div', 'low'); private lowT = 0;
  /** lower third: cards and changes */
  lower(name: string, sub: string, tone: string): void { if (!this.low.parentNode) this.hud.append(this.low); this.low.innerHTML = `<i class="${tone}"></i><div><b>${name}</b><span>${sub}</span></div>`; this.low.classList.add('on'); clearTimeout(this.lowT); this.lowT = window.setTimeout(() => this.low.classList.remove('on'), 3200); }
  /** the score bug: clock, sides and goals */
  setScore(on: boolean, time: number | string = 0, a: Club | null = null, b: Club | null = null, goals: [number, number] = [0, 0], extra = '', reds: [number, number] = [0, 0]): void {
    this.score.classList.toggle('on', on); if (!on) this.extraEl.classList.remove('on'); if (!on || !a || !b) return; const t = typeof time === 'number' ? Math.ceil(time) : 0, q = (s: string): HTMLElement => this.score.querySelector(s)!, set = (e: HTMLElement, v: string): void => { if (e.textContent !== v) e.textContent = v; }; set(q('.t'), typeof time === 'string' ? time : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`); const x = this.extraEl; if (this.exk !== extra) { this.exk = extra; x.innerHTML = extra; } x.classList.toggle('on', !!extra); for (const [k, n] of [['.a', reds[0]], ['.b', reds[1]]] as const) q(k).dataset.red = n ? '▮'.repeat(n) : ''; set(q('.a'), a.short); set(q('.b'), b.short); set(q('.g'), `${goals[0]} – ${goals[1]}`); q('.a').style.cssText = `background:${a.shirt};color:${a.number}`; q('.b').style.cssText = `background:${b.shirt};color:${b.number}`;
  }
  /** skill school panel */
  setCard(d: TrickDef | null, i = 0, n = 0, right = false, left = false, up = 0): void {
    const key = d ? `${d.id}${right}${left}${up}${this.device}` : ''; if (key === this.ck) return; this.ck = key; this.card.classList.toggle('on', !!d); if (!d) return; const G = GLYPH[this.device], two = /[LR]/.test(d.g), tick = (on: boolean, t: string, m: boolean): string => `<div class="ft ${on ? 'ok' : ''}"><b>${t}</b><span class="in">${gesture(d.g, this.device, m, up)}</span><i>${on ? '✓' : ''}</i></div>`;
    this.card.innerHTML = `<div class="hd"><span class="nn">${i + 1}/${n}</span><h3>${d.name}</h3>${stars(d.stars)}</div><p>${d.tip}.</p>${tick(right, 'Right', false)}${tick(left, 'Left', true)}<div class="ft2">${two ? '' : `<span>Lean <kbd>${G.move}</kbd> to choose the side</span>`}<span><kbd>${G.prev}</kbd><kbd>${G.next}</kbd>Change move</span></div>`;
  }
  /** big mid-screen call: goal, saved, wide */
  call(t: string, sub = '', tone = ''): void { this.split.innerHTML = `${t}${sub ? `<small>${sub}</small>` : ''}`; this.split.className = `split big ${tone}`; void this.split.offsetWidth; this.split.classList.add('on'); }
  flash(t: string): void { this.split.className = 'split'; this.split.textContent = t; this.split.classList.remove('on'); void this.split.offsetWidth; this.split.classList.add('on'); }
  private tname = el('div', 'tname');
  /** small label over the plate when a skill comes off */
  trick(t: string): void { if (!this.tname.parentNode) this.hud.append(this.tname); this.tname.textContent = t; this.tname.classList.remove('on'); void this.tname.offsetWidth; this.tname.classList.add('on'); }
  toast(t: string): void { this.toastEl.textContent = t; this.toastEl.classList.add('on'); clearTimeout(this.tt); this.tt = window.setTimeout(() => this.toastEl.classList.remove('on'), 2400); }
  fps(v: string | null): void { this.fpsEl.style.display = v ? 'block' : 'none'; if (v) this.fpsEl.textContent = v; }
  drawRadar(dots: Array<{ x: number; z: number; face: number; me: string; colour: string }>, ball: { x: number; z: number } | null, gates: Gate[], next: number): void {
    const g = this.radar.getContext('2d')!, W = 432, H = 282, S = this.small, s = S ? 9 : 3.85, LX = S ? 22 : 52.5, LZ = S ? 14.5 : 34, X = (v: number): number => W / 2 + v * s, Z = (v: number): number => H / 2 + v * s; g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(9,13,19,.62)'; g.beginPath(); g.roundRect(0, 0, W, H, 8); g.fill(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; g.strokeRect(X(-LX), Z(-LZ), 2 * LX * s, 2 * LZ * s); g.beginPath(); g.moveTo(X(0), Z(-LZ)); g.lineTo(X(0), Z(LZ)); g.stroke(); g.beginPath(); g.arc(X(0), Z(0), (S ? 3 : 9.15) * s, 0, 7); g.stroke(); if (S) for (const k of [-1, 1]) { g.beginPath(); g.arc(X(k * LX), Z(0), 7 * s, k > 0 ? Math.PI / 2 : -Math.PI / 2, k > 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke(); } else for (const k of [-1, 1]) g.strokeRect(k < 0 ? X(-52.5) : X(36), Z(-20.15), 16.5 * s, 40.3 * s);
    gates.forEach((q, i) => { g.strokeStyle = i < next ? 'rgba(255,255,255,.25)' : i === next ? '#c8f542' : '#fff'; g.lineWidth = i === next ? 6 : 3; const c = Math.cos(q.a) * q.w * 0.5 * s, n = -Math.sin(q.a) * q.w * 0.5 * s; g.beginPath(); g.moveTo(X(q.x) - c, Z(q.z) - n); g.lineTo(X(q.x) + c, Z(q.z) + n); g.stroke(); });
    for (const d of dots) { g.save(); g.translate(X(d.x), Z(d.z)); if (d.me) { g.rotate(-d.face + Math.PI); g.fillStyle = d.me; g.beginPath(); g.moveTo(0, -18); g.lineTo(8, -6); g.lineTo(-8, -6); g.fill(); } g.fillStyle = d.colour; g.beginPath(); g.arc(0, 0, d.me ? 9 : 7.5, 0, 7); g.fill(); g.lineWidth = 2.5; g.strokeStyle = d.me ? d.me : 'rgba(255,255,255,.9)'; g.stroke(); g.restore(); }
    if (ball) { g.fillStyle = '#fff'; g.strokeStyle = '#0a0e14'; g.lineWidth = 2; g.beginPath(); g.arc(X(ball.x), Z(ball.z), 5, 0, 7); g.fill(); g.stroke(); }
  }
}
