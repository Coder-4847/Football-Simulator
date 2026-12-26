import { champion, groupTable, inGroups, roundName, total, winner, type Cup, type Tie } from './cup';
import { CLUBS, type Club } from './clubs';
import { crest } from './matchui';

/** group tables and the knockout tree */
export const clubOf = (id: string): Club => CLUBS.find((c) => c.id === id)!;
const side = (c: Cup, t: Tie | null, k: 'a' | 'b'): string => { if (!t) return '<div class="tm"><em></em></div>'; const id = t[k], q = clubOf(id), i = k === 'a' ? 0 : 1, w = winner(t); return `<div class="tm${w === id ? ' w' : w ? ' l' : ''}${id === c.me ? ' me' : ''}">${crest(q)}<em>${q.short}</em>${t.s ? `<b>${t.s[i]}${t.p ? `<small>${t.p[i]}</small>` : ''}</b>` : ''}</div>`; };
const tie = (c: Cup, t: Tie | null): string => `<div class="tie">${side(c, t, 'a')}${side(c, t, 'b')}</div>`;
export function bracket(c: Cup): string {
  const n = total(c), from = c.format === 'groups' ? 3 : 0; return `<div class="brk">${Array.from({ length: n - from }, (_, i) => { const r = from + i, ties = c.rounds[r]; return `<section class="${r === c.at ? 'now' : ''}"><h4>${roundName(c, r)}</h4><div>${Array.from({ length: 2 ** (n - 1 - r) }, (_, k) => tie(c, ties?.[k] ?? null)).join('')}</div></section>`; }).join('')}</div>`;
}
export function groups(c: Cup): string {
  return `<div class="grp">${[0, 1, 2, 3].map((g) => `<table><tr><th colspan="2">Group ${'ABCD'[g]}</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr>${groupTable(c, g).map((r, i) => `<tr class="${r.id === c.me ? 'me' : ''}${i < 2 ? ' up' : ''}"><td>${crest(clubOf(r.id))}</td><td>${clubOf(r.id).name}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.f - r.a > 0 ? '+' : ''}${r.f - r.a}</td><td><b>${r.pts}</b></td></tr>`).join('')}</table>`).join('')}</div>`;
}
export function results(c: Cup): string {
  const l: string[] = []; for (let r = Math.min(c.at, c.rounds.length - 1); r >= 0; r--) { const T = c.rounds[r]!; l.push(`<h4>${roundName(c, r)}</h4>${T.map((t) => `<p class="${t.a === c.me || t.b === c.me ? 'me' : ''}"><span>${clubOf(t.a).name}</span>${crest(clubOf(t.a))}<b>${t.s ? `${t.s[0]} – ${t.s[1]}${t.p ? `<small>${t.p[0]} – ${t.p[1]} pens</small>` : ''}` : 'v'}</b>${crest(clubOf(t.b))}<span>${clubOf(t.b).name}</span></p>`).join('')}`); } return `<div class="rsl">${l.join('')}</div>`;
}
export const cupTabs = (c: Cup): Array<[string, () => string]> => (c.format === 'groups' ? [...(inGroups(c) ? [['Groups', (): string => groups(c)], ['Knockout', (): string => bracket(c)]] : [['Knockout', (): string => bracket(c)], ['Groups', (): string => groups(c)]]), ['Results', (): string => results(c)]] : [['Draw', (): string => bracket(c)], ['Results', (): string => results(c)]]) as Array<[string, () => string]>;
export const TROPHY = '<svg class="cupi" viewBox="0 0 64 80"><defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#8d6a14"/><stop offset=".35" stop-color="#ffe9a0"/><stop offset=".6" stop-color="#d9a92c"/><stop offset="1" stop-color="#7a5a10"/></linearGradient></defs><path fill="none" stroke="url(#tg)" stroke-width="4.5" d="M16 12H6c0 14 5 21 14 23M48 12h10c0 14-5 21-14 23"/><path fill="url(#tg)" d="M14 5h36c0 24-5 35-14 38v12h7v6H21v-6h7V43C19 40 14 29 14 5z"/><path fill="#1c232d" d="M18 62h28l3 13H15z"/><path fill="url(#tg)" d="M23 66h18v4H23z"/></svg>';
export const trophyFor = (c: Cup): string => { const w = champion(c); return w ? `<div class="won">${TROPHY}<div>${crest(clubOf(w))}<b>${clubOf(w).name}</b><span>${w === c.me ? 'Champions. The cup is yours.' : 'win the cup'}</span></div></div>` : ''; };
