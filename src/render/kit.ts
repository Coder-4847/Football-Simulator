import type { Club } from '../game/clubs';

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
export const KIT = { W: 0.8, H: 1.6, PX: 2048 };
/** Kit atlas in body space: left half is the front, right half the back (x mirrored so text reads correctly). */
export function kitCanvas(c: Club, name: string, number: number, S: number = KIT.PX): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!;
  const X = (x: number): number => (x / KIT.W + 0.5) * (S / 2), Yy = (y: number): number => (1 - y / KIT.H) * S, mx = S / 2 / KIT.W, my = S / KIT.H;
  for (const back of [0, 1]) {
    g.save(); g.translate(back * (S / 2), 0); g.beginPath(); g.rect(0, 0, S / 2, S); g.clip();
    g.fillStyle = c.shirt; g.fillRect(0, 0, S / 2, Yy(0.92));
    const top = Yy(1.6), h = Yy(0.92) - top;
    if (c.pattern === 'stripes') { g.fillStyle = c.second; for (let i = -4; i <= 4; i++) g.fillRect(X(i * 0.112 - 0.028), top, 0.056 * mx, h); }
    if (c.pattern === 'centre') { g.fillStyle = '#ffffff'; g.fillRect(X(-0.066), top, 0.132 * mx, h); g.fillStyle = c.second; g.fillRect(X(-0.052), top, 0.104 * mx, h); }
    if (c.pattern === 'plain') { g.globalAlpha = 0.5; g.fillStyle = c.second; for (let i = -9; i < 18; i++) { g.beginPath(); g.moveTo(X(-0.4), Yy(0.9 + i * 0.08)); g.lineTo(X(0.4), Yy(0.7 + i * 0.08)); g.lineTo(X(0.4), Yy(0.725 + i * 0.08)); g.lineTo(X(-0.4), Yy(0.925 + i * 0.08)); g.fill(); } g.globalAlpha = 1; }
    g.fillStyle = c.shorts; g.fillRect(0, Yy(0.92), S / 2, Yy(0.55) - Yy(0.92)); g.fillStyle = c.trim; for (const s of [-1, 1]) g.fillRect(X(s * 0.232 - 0.008), Yy(0.92), 0.016 * mx, Yy(0.55) - Yy(0.92));
    g.fillStyle = c.socks; g.fillRect(0, Yy(0.55), S / 2, S);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c.number;
    const text = (t: string, x: number, y: number, size: number, sp = 0): void => { g.save(); g.translate(X(x), Yy(y)); g.scale(mx / my, 1); g.font = `800 ${size * my}px "Barlow Condensed","Arial Narrow",Impact,sans-serif`; g.letterSpacing = `${sp * my}px`; if (c.pattern === 'stripes' && y > 0.95) { g.lineWidth = 0.012 * my; g.strokeStyle = c.id === 'zeb' ? '#121214' : c.shirt; g.lineJoin = 'round'; g.strokeText(t, 0, 0); } g.fillText(t, 0, 0); g.restore(); };
    if (back) { text(name.toUpperCase(), 0, 1.425, 0.062, 0.004); text(String(number), 0, 1.26, 0.25); }
    else {
      const crest = (x: number, y: number, r: number): void => { g.save(); g.translate(X(x), Yy(y)); g.scale(mx / my, 1); drawCrest(g, c, 0, 0, r * my); g.restore(); };
      crest(0.088, 1.36, 0.036); text(String(number), -0.09, 1.355, 0.058);
      g.fillStyle = c.number; text('NOVACORE', 0, 1.235, 0.056, 0.004); g.fillStyle = c.shorts === c.number ? c.trim : c.number;
      crest(0.12, 0.76, 0.022); if (c.shorts.toLowerCase() === '#ffffff' || c.shorts === '#f4f4f4' || c.shorts.startsWith('#f')) g.fillStyle = '#1b1d26'; else g.fillStyle = '#ffffff'; text(String(number), -0.125, 0.76, 0.05);
    }
    g.restore();
  }
  return cv;
}
