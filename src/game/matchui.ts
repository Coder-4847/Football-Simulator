import { drawCrest } from '../render/kit';
import { FORMATIONS } from '../sim/formation';
import type { Actor } from '../sim/world';
import type { Club } from './clubs';
import type { Match, Stats } from './match';
import type { Team } from './teams';

/** pieces of the match screens: crests, scoreline, statistics and the tactics board */
const crests = new Map<string, string>();
export function crest(c: Club): string { let u = crests.get(c.id); if (!u) { const k = document.createElement('canvas'); k.width = k.height = 160; drawCrest(k.getContext('2d')!, c, 80, 80, 66); u = k.toDataURL(); crests.set(c.id, u); } return `<img src="${u}" alt="">`; }
export const versus = (a: Team, b: Team, shape: string, shape2 = b.formation): string => { const s = (t: Team, f: string): string => `<div>${crest(t.club)}<p style="margin:0"><b>${t.club.name}</b><span>Rating ${t.rating}<br>${f}</span></p></div>`; return `<div class="vs">${s(a, shape)}<em>v</em>${s(b, shape2)}</div>`; };
export function scoreline(m: Match): string {
  const [a, b] = m.teams, [x, y] = m.score2, ev = (t: 0 | 1): string => { const g = new Map<string, string[]>(); for (const e of m.story) if (e.team === t && e.kind !== 'yellow' && e.kind !== 'sub') { const k = e.name, s = `${e.min}′${e.kind === 'own' ? ' (own goal)' : e.kind === 'pen' ? ' (pen)' : e.kind === 'red' ? ' (sent off)' : ''}`; g.set(k, [...(g.get(k) ?? []), s]); } return [...g].map(([k, v]) => `${k} ${v.join(', ')}`).join('<br>'); };
  return `<div class="fin"><div class="c">${crest(a.club)}${a.club.name}</div><div class="g">${x} – ${y}${m.half === 5 ? `<small>${m.pens[0].filter(Boolean).length} – ${m.pens[1].filter(Boolean).length} on penalties</small>` : m.half > 2 ? '<small>after extra time</small>' : ''}</div><div class="c">${crest(b.club)}${b.club.name}</div></div><div class="who"><div>${ev(0)}</div><div>${ev(1)}</div></div>`;
}
export function table(m: Match): string {
  const [a, b] = m.stats, T = a.time + b.time || 1, pc = (s: Stats): number => Math.round((100 * s.good) / Math.max(1, s.passes)), R: Array<[string, number, number, string?]> = [['Possession', Math.round((100 * a.time) / T), 100 - Math.round((100 * a.time) / T), '%'], ['Shots', a.shots, b.shots], ['On target', a.target, b.target], ['Passes', a.passes, b.passes], ['Pass accuracy', pc(a), pc(b), '%'], ['Tackles won', a.tackles, b.tackles], ['Corners', a.corners, b.corners], ['Fouls', a.fouls, b.fouls], ['Offsides', a.offsides, b.offsides], ['Cards', a.yellow + a.red, b.yellow + b.red]];
  return `<div class="sts">${R.map(([n, x, y, u = '']) => { const s = x + y, k = s ? (100 * x) / s : 50; return `<div><b>${x}${u}</b><span>${n}</span><b>${y}${u}</b><u><i class="${x > y ? 'w' : ''}" style="width:${k}%"></i><i class="${y > x ? 'w' : ''}" style="width:${100 - k}%"></i></u></div>`; }).join('')}</div>`;
}
export const fitBar = (f: number): string => `<span class="fit ${f < 0.75 ? 'low2' : ''}"><i style="width:${Math.round(Math.max(0, (f - 0.35) / 0.65) * 100)}%"></i></span>`;
export type Man = Pick<Actor, 'id' | 'slot' | 'name' | 'number'>;
/** our shape drawn from behind our own goal; the lit player is the one picked in the list */
export function board(c: HTMLCanvasElement, club: Club, shape: string, men: Man[], lit: number, note: (a: Man) => string): void {
  c.width = 720; c.height = 860; c.className = 'side'; const g = c.getContext('2d')!, X = (s: number): number => 360 + s * 300, Y = (d: number): number => 660 - d * 520; g.clearRect(0, 0, 720, 860); g.fillStyle = 'rgba(24,62,34,.86)'; g.beginPath(); g.roundRect(10, 10, 700, 840, 14); g.fill(); for (let i = 0; i < 7; i += 2) { g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(10, 10 + i * 120, 700, 120); }
  g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 3; g.strokeRect(36, 36, 648, 788); g.strokeRect(186, 684, 348, 140); g.strokeRect(276, 768, 168, 56); g.beginPath(); g.moveTo(36, 230); g.lineTo(684, 230); g.stroke(); g.beginPath(); g.arc(360, 230, 84, 0, 7); g.stroke(); const S = FORMATIONS[shape]!; g.textAlign = 'center';
  for (const a of men) { const s = S[a.slot]!, x = X(s.role === 'GK' ? 0 : s.side), y = s.role === 'GK' ? 782 : Y(s.depth), on = a.id === lit; if (on) { g.fillStyle = 'rgba(200,245,66,.28)'; g.beginPath(); g.arc(x, y, 42, 0, 7); g.fill(); } g.fillStyle = s.role === 'GK' ? '#e08a1e' : club.shirt; g.strokeStyle = on ? '#c8f542' : 'rgba(255,255,255,.9)'; g.lineWidth = on ? 6 : 3; g.beginPath(); g.arc(x, y, 27, 0, 7); g.fill(); g.stroke(); g.fillStyle = s.role === 'GK' ? '#fff' : club.number; g.font = '700 28px "Barlow Condensed",sans-serif'; g.fillText(String(a.number), x, y + 10);
    const n = note(a), w = (g.font = '600 23px "Barlow Condensed",sans-serif', g.measureText(a.name).width); g.fillStyle = 'rgba(8,11,16,.7)'; g.beginPath(); g.roundRect(x - w / 2 - 9, y + 32, w + 18, 29, 5); g.fill(); g.fillStyle = '#f3f5f7'; g.fillText(a.name, x, y + 54); if (n) { g.fillStyle = '#c8f542'; g.font = '600 20px "Barlow Condensed",sans-serif'; g.fillText(n, x, y - 38); } }
}
