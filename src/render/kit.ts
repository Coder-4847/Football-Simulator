import { apart, lumOf, type Club } from '../game/clubs';

function mark(g: CanvasRenderingContext2D, m: Club['crest']['mark'], r: number): void {
  const p = (pts: number[][]): void => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x! * r, y! * r) : g.moveTo(x! * r, y! * r))); g.closePath(); g.fill(); };
  switch (m) {
    case 'star': { const q: number[][] = []; for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, k = i % 2 ? 0.24 : 0.58; q.push([Math.cos(a) * k, Math.sin(a) * k]); } p(q); break; }
    case 'tower': p([[-0.36, 0.5], [-0.3, -0.12], [-0.42, -0.12], [-0.42, -0.5], [-0.24, -0.5], [-0.24, -0.34], [-0.09, -0.34], [-0.09, -0.5], [0.09, -0.5], [0.09, -0.34], [0.24, -0.34], [0.24, -0.5], [0.42, -0.5], [0.42, -0.12], [0.3, -0.12], [0.36, 0.5], [0.1, 0.5], [0.1, 0.16], [-0.1, 0.16], [-0.1, 0.5]]); break;
    case 'ship': p([[-0.55, 0.16], [0.55, 0.16], [0.36, 0.46], [-0.36, 0.46]]); p([[-0.04, 0.08], [-0.04, -0.56], [-0.44, 0.08]]); p([[0.06, 0.08], [0.06, -0.44], [0.42, 0.08]]); break;
    case 'bolt': p([[0.14, -0.62], [-0.36, 0.1], [-0.04, 0.1], [-0.16, 0.62], [0.36, -0.12], [0.04, -0.12]]); break;
    case 'crown': p([[-0.5, 0.34], [-0.56, -0.3], [-0.25, 0.02], [0, -0.48], [0.25, 0.02], [0.56, -0.3], [0.5, 0.34]]); break;
    case 'horse': p([[-0.3, 0.55], [-0.24, 0.02], [-0.5, 0.06], [-0.56, -0.12], [-0.12, -0.5], [0, -0.64], [0.08, -0.46], [0.36, -0.2], [0.44, 0.55]]); break;
    case 'bee': for (const y of [-0.3, 0, 0.3]) { g.beginPath(); g.ellipse(0, y * r, (y ? 0.26 : 0.36) * r, 0.11 * r, 0, 0, 7); g.fill(); } for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 0.4 * r, -0.22 * r, 0.26 * r, 0.12 * r, s * -0.6, 0, 7); g.fill(); } break;
    case 'wheel': g.lineWidth = r * 0.11; g.strokeStyle = g.fillStyle; g.beginPath(); g.arc(0, 0, r * 0.52, 0, 7); g.stroke(); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 4; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); g.lineTo(-Math.cos(a) * r * 0.5, -Math.sin(a) * r * 0.5); g.stroke(); } g.beginPath(); g.arc(0, 0, r * 0.16, 0, 7); g.fill(); break;
    case 'bridge': p([[-0.62, 0.02], [0.62, 0.02], [0.62, 0.16], [-0.62, 0.16]]); p([[-0.4, -0.5], [-0.28, -0.5], [-0.28, 0.5], [-0.4, 0.5]]); p([[0.28, -0.5], [0.4, -0.5], [0.4, 0.5], [0.28, 0.5]]); g.lineWidth = r * 0.07; g.strokeStyle = g.fillStyle; g.beginPath(); g.moveTo(-r * 0.34, -r * 0.46); g.quadraticCurveTo(0, r * 0.24, r * 0.34, -r * 0.46); g.stroke(); break;
    case 'wave': g.lineWidth = r * 0.13; g.lineCap = 'round'; g.strokeStyle = g.fillStyle; for (const y of [-0.32, 0, 0.32]) { g.beginPath(); for (let i = 0; i <= 24; i++) { const x = -0.52 + (i / 24) * 1.04, q = (y + 0.09 * Math.sin(x * 9)) * r; if (i) g.lineTo(x * r, q); else g.moveTo(x * r, q); } g.stroke(); } break;
    case 'arrow': p([[0, -0.66], [0.36, -0.16], [0.12, -0.16], [0.12, 0.6], [-0.12, 0.6], [-0.12, -0.16], [-0.36, -0.16]]); break;
    case 'clover': for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3; g.beginPath(); g.arc(Math.cos(a) * r * 0.28, Math.sin(a) * r * 0.28 - r * 0.08, r * 0.27, 0, 7); g.fill(); } p([[-0.05, 0], [0.05, 0], [0.14, 0.6], [-0.02, 0.6]]); break;
    case 'anchor': g.lineWidth = r * 0.12; g.strokeStyle = g.fillStyle; g.lineCap = 'round'; g.beginPath(); g.arc(0, -r * 0.46, r * 0.12, 0, 7); g.stroke(); g.beginPath(); g.moveTo(0, -r * 0.32); g.lineTo(0, r * 0.52); g.moveTo(-r * 0.26, -r * 0.14); g.lineTo(r * 0.26, -r * 0.14); g.stroke(); g.beginPath(); g.arc(0, r * 0.06, r * 0.46, 0.35, Math.PI - 0.35); g.stroke(); break;
    case 'sun': { g.beginPath(); g.arc(0, 0, r * 0.26, 0, 7); g.fill(); for (let i = 0; i < 8; i++) { g.save(); g.rotate((i * Math.PI) / 4); p([[-0.09, -0.34], [0.09, -0.34], [0, -0.64]]); g.restore(); } break; }
    case 'leaf': g.beginPath(); g.moveTo(0, -r * 0.64); g.quadraticCurveTo(r * 0.62, -r * 0.16, 0, r * 0.4); g.quadraticCurveTo(-r * 0.62, -r * 0.16, 0, -r * 0.64); g.fill(); p([[-0.045, 0.3], [0.045, 0.3], [0.045, 0.64], [-0.045, 0.64]]); break;
    case 'moon': g.beginPath(); g.arc(0, 0, r * 0.52, 0.7, Math.PI * 2 - 0.7); g.quadraticCurveTo(-r * 0.12, 0, Math.cos(0.7) * r * 0.52, Math.sin(0.7) * r * 0.52); g.fill(); break;
    case 'lamp': p([[-0.05, 0.56], [-0.05, -0.05], [-0.24, -0.12], [-0.16, -0.5], [0.16, -0.5], [0.24, -0.12], [0.05, -0.05], [0.05, 0.56]]); p([[-0.22, 0.6], [0.22, 0.6], [0.22, 0.48], [-0.22, 0.48]]); break;
  }
}
export function drawCrest(g: CanvasRenderingContext2D, c: Club, x: number, y: number, r: number): void {
  const k = c.crest; g.save(); g.translate(x, y);
  const path = (s: number): void => {
    const q = r * s; g.beginPath();
    if (k.shape === 'round' || k.shape === 'crown') g.arc(0, 0, q, 0, 7);
    else if (k.shape === 'diamond') { g.moveTo(0, -q * 1.15); g.quadraticCurveTo(q * 0.6, -q * 0.5, q * 0.86, 0); g.quadraticCurveTo(q * 0.6, q * 0.6, 0, q * 1.2); g.quadraticCurveTo(-q * 0.6, q * 0.6, -q * 0.86, 0); g.quadraticCurveTo(-q * 0.6, -q * 0.5, 0, -q * 1.15); }
    else { g.moveTo(-q * 0.86, -q * 0.95); g.quadraticCurveTo(0, -q * 1.15, q * 0.86, -q * 0.95); g.lineTo(q * 0.86, q * 0.1); g.quadraticCurveTo(q * 0.75, q * 0.85, 0, q * 1.18); g.quadraticCurveTo(-q * 0.75, q * 0.85, -q * 0.86, q * 0.1); }
    g.closePath();
  };
  path(1); g.fillStyle = k.b; g.fill(); path(0.88); g.fillStyle = k.a; g.fill();
  g.save(); path(0.88); g.clip(); g.globalAlpha = 0.16; g.fillStyle = '#000'; g.fillRect(0, -r * 1.3, r * 1.3, r * 2.6); g.restore();
  g.fillStyle = k.b; g.globalAlpha = 1; g.translate(0, k.shape === 'shield' ? -r * 0.05 : 0); mark(g, k.mark, r * 0.86); g.restore();
}
export const KIT = { W: 0.8, /** the atlas covers the shirt and shorts only */ Y0: 0.62, H: 0.98, PX: 1536, ASPECT: 1.5 };
/** Kit atlas in body space: left half is the front, right half the back (x mirrored so text reads correctly). */
export function kitCanvas(c: Club, name: string, number: number, S: number = KIT.PX): HTMLCanvasElement {
  const T = Math.round(S / KIT.ASPECT), cv = document.createElement('canvas'); cv.width = S; cv.height = T; const g = cv.getContext('2d')!;
  const X = (x: number): number => (x / KIT.W + 0.5) * (S / 2), Yy = (y: number): number => (1 - (y - KIT.Y0) / KIT.H) * T, mx = S / 2 / KIT.W, my = T / KIT.H;
  for (const back of [0, 1]) {
    g.save(); g.translate(back * (S / 2), 0); g.beginPath(); g.rect(0, 0, S / 2, T); g.clip();
    g.fillStyle = c.shirt; g.fillRect(0, 0, S / 2, Yy(0.92)); const m = back ? -1 : 1;
    const top = Yy(1.6), h = Yy(0.92) - top, poly = (l: number[][]): void => { g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(X(x!), Yy(y!)) : g.moveTo(X(x!), Yy(y!)))); g.fill(); };
    // a faint knit runs through every shirt
    g.globalAlpha = 0.05; g.fillStyle = lumOf(c.shirt) > 0.5 ? '#000' : '#fff'; for (let i = 0; i < 26; i++) poly([[-0.4, 1.7 - i * 0.045], [0, 1.67 - i * 0.045], [0.4, 1.7 - i * 0.045], [0.4, 1.688 - i * 0.045], [0, 1.658 - i * 0.045], [-0.4, 1.688 - i * 0.045]]); g.globalAlpha = 1; g.fillStyle = c.second;
    switch (c.pattern) {
      case 'stripes': for (let i = -4; i <= 4; i++) g.fillRect(X(i * 0.112 - 0.028), top, 0.056 * mx, h); break;
      case 'pinstripes': for (let i = -9; i <= 9; i++) g.fillRect(X(i * 0.042 - 0.0025), top, 0.005 * mx, h); break;
      case 'centre': g.fillStyle = '#ffffff'; g.fillRect(X(-0.066), top, 0.132 * mx, h); g.fillStyle = c.second; g.fillRect(X(-0.052), top, 0.104 * mx, h); break;
      case 'wide': g.fillRect(X(-0.095), top, 0.19 * mx, h); break;
      case 'hoops': for (let i = 0; i < 7; i++) g.fillRect(0, Yy(1.5 - i * 0.1), S / 2, 0.05 * my); break;
      case 'band': g.fillRect(0, Yy(1.31), S / 2, 0.135 * my); break;
      case 'halves': g.fillRect(m > 0 ? X(0) : 0, top, S / 4, h); break;
      case 'sash': poly([[-0.4 * m, 1.72], [-0.24 * m, 1.72], [0.4 * m, 0.98], [0.4 * m, 0.82]]); break;
      case 'chevron': for (const d of [0, 0.075]) poly([[-0.4, 1.56 - d], [0, 1.33 - d], [0.4, 1.56 - d], [0.4, 1.515 - d], [0, 1.285 - d], [-0.4, 1.515 - d]]); break;
      case 'gradient': { const q = g.createLinearGradient(0, Yy(1.42), 0, Yy(0.95)); q.addColorStop(0, c.shirt); q.addColorStop(1, c.second); g.fillStyle = q; g.fillRect(0, top, S / 2, h); break; }
      case 'plain': g.globalAlpha = 0.5; for (let i = -9; i < 18; i++) poly([[-0.4, 0.9 + i * 0.08], [0.4, 0.7 + i * 0.08], [0.4, 0.725 + i * 0.08], [-0.4, 0.925 + i * 0.08]]); g.globalAlpha = 1; break;
    }
    g.fillStyle = c.shorts; g.fillRect(0, Yy(0.92), S / 2, T); g.fillStyle = c.trim; for (const s of [-1, 1]) g.fillRect(X(s * 0.232 - 0.008), Yy(0.92), 0.016 * mx, T);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c.number;
    const text = (t: string, x: number, y: number, size: number, sp = 0): void => { g.save(); g.translate(X(x), Yy(y)); g.scale(mx / my, 1); g.font = `800 ${size * my}px "Barlow Condensed","Arial Narrow",Impact,sans-serif`; g.letterSpacing = `${sp * my}px`; if (['stripes', 'hoops', 'halves', 'chevron', 'sash', 'wide', 'band'].includes(c.pattern) && y > 0.95) { g.lineWidth = Math.min(0.016, size * 0.16) * my; g.strokeStyle = [c.shirt, c.second, '#101114', '#ffffff'].sort((p, q) => apart(q, c.number) - apart(p, c.number))[0]!; g.lineJoin = 'round'; g.strokeText(t, 0, 0); } g.fillText(t, 0, 0); g.restore(); };
    if (c.number === 'transparent') { g.restore(); continue; }
    if (back) { text(name.toUpperCase(), 0, 1.425, 0.062, 0.004); text(String(number), 0, 1.26, 0.25); }
    else {
      const crest = (x: number, y: number, r: number): void => { g.save(); g.translate(X(x), Yy(y)); g.scale(mx / my, 1); drawCrest(g, c, 0, 0, r * my); g.restore(); };
      crest(0.088, 1.36, 0.036); text(String(number), -0.09, 1.355, 0.058);
      g.fillStyle = c.number; if (c.sponsor) text(c.sponsor, 0, 1.235, c.sponsor.length > 8 ? 0.05 : 0.056, 0.004); g.fillStyle = c.shorts === c.number ? c.trim : c.number;
      crest(0.12, 0.76, 0.022); g.fillStyle = lumOf(c.shorts) > 0.55 ? '#1b1d26' : '#ffffff'; text(String(number), -0.125, 0.76, 0.05);
    }
    g.restore();
  }
  return cv;
}
