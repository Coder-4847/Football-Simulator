import * as THREE from 'three';
import type { Club } from '../game/clubs';
import { drawCrest } from './kit';

/** Two-tier bowl with roof, boards, dugouts and floodlight gantries. Near-side upper tier hides for the match camera. */
export class Stadium {
  readonly group = new THREE.Group(); private nearHigh = new THREE.Group(); private seats: THREE.InstancedMesh[] = []; private boardTex: THREE.CanvasTexture; private bctx: CanvasRenderingContext2D; private seatId: number[][] = []; private club: Club | null = null;

  constructor() {
    const conc = new THREE.MeshStandardMaterial({ color: '#8d9298', roughness: 0.95 }), dark = new THREE.MeshStandardMaterial({ color: '#23272e', roughness: 0.85 }), roof = new THREE.MeshStandardMaterial({ color: '#d9dee4', roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide }), glass = new THREE.MeshStandardMaterial({ color: '#3a4a5c', roughness: 0.12, metalness: 0.7 }), steel = new THREE.MeshStandardMaterial({ color: '#c3c9d1', roughness: 0.45, metalness: 0.55 });
    const sg = new THREE.BufferGeometry(); // seat pan + back
    sg.setAttribute('position', new THREE.Float32BufferAttribute([-0.21, 0.42, 0, 0.21, 0.42, 0, -0.21, 0.42, 0.4, 0.21, 0.42, 0.4, -0.21, 0.4, 0.4, 0.21, 0.4, 0.4, -0.21, 0.84, 0.5, 0.21, 0.84, 0.5, -0.21, 0.3, 0, 0.21, 0.3, 0], 3)); sg.setIndex([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7, 8, 0, 9, 9, 0, 1]); sg.computeVertexNormals();
    const seatMat = new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide });
    // stands are built in a local frame: x along the stand, z going back from the pitch
    const stand = (len: number, ox: number, oz: number, ry: number, near: boolean): void => {
      const root = new THREE.Group(); root.position.set(ox, 0, oz); root.rotation.y = ry; this.group.add(root); const high = new THREE.Group(); root.add(high);
      if (near) { this.nearHigh = high; }
      const tier = (parent: THREE.Group, rows: number, z0: number, y0: number, rise: number, tread: number, idx: number): void => {
        const pos: number[] = [], ix: number[] = []; const quad = (a: number[], b: number[], c: number[], d: number[]): void => { const o = pos.length / 3; pos.push(...a, ...b, ...c, ...d); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); };
        const L = len / 2; for (let r = 0; r < rows; r++) { const y = y0 + r * rise, z = z0 + r * tread; quad([-L, y, z], [L, y, z], [L, y - rise, z], [-L, y - rise, z]); quad([-L, y, z + tread], [L, y, z + tread], [L, y, z], [-L, y, z]); }
        const yT = y0 + (rows - 1) * rise, zT = z0 + rows * tread; quad([-L, y0 - rise, z0], [-L, yT, zT], [-L, 0, zT], [-L, 0, z0]); quad([L, yT, zT], [L, y0 - rise, z0], [L, 0, z0], [L, 0, zT]);
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, conc.clone()); (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; m.receiveShadow = true; parent.add(m);
        const M = new THREE.Matrix4(), list: THREE.Matrix4[] = [], id: number[] = []; const per = Math.floor(len / 0.5);
        for (let r = 0; r < rows; r++) for (let s = 0; s < per; s++) { const x = -L + 0.25 + s * 0.5, a = ((x % 15) + 15) % 15; if (a > 6.9 && a < 8.1) continue; list.push(M.clone().makeTranslation(x, y0 + r * rise, z0 + r * tread + 0.28)); id.push(idx * 1e6 + r * 1000 + s); }
        const im = new THREE.InstancedMesh(sg, seatMat, list.length); list.forEach((q, i) => im.setMatrixAt(i, q)); im.receiveShadow = false; parent.add(im); this.seats.push(im); this.seatId.push(id);
      };
      const box = (p: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material): THREE.Mesh => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); p.add(b); return b; };
      tier(root, 22, 0, 1.1, 0.40, 0.8, 0);
      box(root, len, 1.1, 0.2, 0, 0.55, -0.1, dark);
      box(high, len, 2.6, 0.3, 0, 11.2, 18.6, glass); box(high, len, 0.35, 3.2, 0, 12.6, 17.2, conc); box(high, len, 0.9, 0.18, 0, 13.0, 15.6, dark);
      tier(high, 24, 15.8, 13.2, 0.55, 0.78, 1);
      const rf = new THREE.Mesh(new THREE.PlaneGeometry(len + 6, 31), roof); rf.rotation.x = Math.PI / 2 - 0.09; rf.position.set(0, 31.5, 22); high.add(rf); box(high, len + 6, 1.1, 0.5, 0, 30, 6.6, steel);
      for (let x = -len / 2 + 5; x < len / 2; x += 12) { const t = box(high, 0.28, 0.28, 30, x, 31.9, 21.5, steel); t.rotation.x = 0.09; box(high, 0.5, 31, 0.5, x, 15.5, 36, steel); const lamp = box(high, 3.2, 0.35, 0.9, x, 29.4, 6.4, new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff6e0', emissiveIntensity: 1.6 })); lamp.rotation.x = 0.5; }
      box(high, len + 6, 34, 0.5, 0, 17, 37, dark);
    };
    stand(118, 0, -43.5, Math.PI, false); stand(118, 0, 43.5, 0, true); stand(76, 62.5, 0, Math.PI / 2, false); stand(76, -62.5, 0, -Math.PI / 2, false);
    // angled corner blocks join the stands
    for (const x of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(20, 10, 9), conc); m.position.set(x * 69, 5, -50); m.rotation.y = x * -Math.PI / 4; const t = new THREE.Mesh(new THREE.BoxGeometry(20.4, 0.5, 9.4), dark); t.position.set(x * 69, 10.2, -50); t.rotation.y = m.rotation.y; const w = new THREE.Mesh(new THREE.BoxGeometry(16, 3, 0.1), glass); w.position.set(x * 65.8, 6.4, -46.7); w.rotation.y = m.rotation.y; this.group.add(m, t, w); }
    // LED boards
    const c = document.createElement('canvas'); c.width = 4096; c.height = 64; this.bctx = c.getContext('2d')!; this.boardTex = new THREE.CanvasTexture(c); this.boardTex.wrapS = THREE.RepeatWrapping; this.boardTex.colorSpace = THREE.SRGBColorSpace; this.boardTex.anisotropy = 8;
    const bm = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: this.boardTex, emissiveIntensity: 0.95, roughness: 0.35 });
    const board = (len: number, x: number, z: number, ry: number): void => { const g = new THREE.BoxGeometry(len, 0.95, 0.12), uv = g.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / 60)); const d = new THREE.MeshStandardMaterial({ color: '#15181d', roughness: 0.6 }); const m = new THREE.Mesh(g, [d, d, d, d, bm, d]); m.position.set(x, 0.5, z); m.rotation.y = ry; m.castShadow = true; this.group.add(m); };
    board(108, 0, -39.2, 0); board(70, -58, 0, Math.PI / 2); board(70, 58, 0, -Math.PI / 2);
    // dugouts on the far touchline
    const shell = new THREE.MeshPhysicalMaterial({ color: '#9fb6c8', transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide });
    for (const x of [-12, 12]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 9, 18, 1, true, Math.PI * 0.95, Math.PI * 0.62), shell); s.rotation.z = Math.PI / 2; s.position.set(x, 0.75, -40.6); this.group.add(s); for (let i = 0; i < 9; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.6), dark); q.position.set(x - 4 + i, 0.6, -41); this.group.add(q); } }
  }

  setClub(c: Club): void {
    if (this.club === c) return; this.club = c; const a = new THREE.Color(c.shirt), b = new THREE.Color(c.pattern === 'plain' ? c.trim : c.second), k = new THREE.Color(), lum = a.r * 0.3 + a.g * 0.6 + a.b * 0.1; if (lum > 0.6) { a.multiplyScalar(0.75); }
    this.seats.forEach((im, n) => { this.seatId[n]!.forEach((id, i) => { const r = Math.floor((id % 1e6) / 1000), s = id % 1000, hash = (Math.sin(id * 12.9898) * 43758.5453) % 1; const band = r === 0 || (r > 9 && r < 12) || (Math.floor(s / 30) % 4 === 1 && (r + s) % 14 < 5); k.copy(band ? b : a).multiplyScalar((band ? 0.62 : 0.55) + 0.2 * Math.abs(hash)); im.setColorAt(i, k); }); im.instanceColor!.needsUpdate = true; });
    const g = this.bctx, W = 4096, H = 64; g.fillStyle = '#0b0e14'; g.fillRect(0, 0, W, H); const ads: Array<[string, string, string]> = [[c.name.toUpperCase(), c.shirt, c.number], ['NOVACORE', '#101623', '#5fe3ff'], ['VOLTRA ENERGY', '#c7f000', '#101010'], ['PLAY THE GAME', '#f3f4f6', '#101623'], ['ORBIT AIR', '#1a2cff', '#ffffff'], ['KINETIK SPORT', '#111111', '#ff5a1f']];
    const w = W / ads.length; ads.forEach(([t, bg, fg], i) => { g.fillStyle = bg; g.fillRect(i * w, 0, w - 3, H); g.fillStyle = fg; g.font = '800 46px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, i * w + w / 2 + (i ? 0 : 20), H / 2 + 3); if (!i) drawCrest(g, c, i * w + 60, H / 2, 24); }); this.boardTex.needsUpdate = true;
  }
  update(dt: number, cam: THREE.Vector3): void { this.boardTex.offset.x = (this.boardTex.offset.x + dt * 0.006) % 1; this.nearHigh.visible = !(cam.z > 40); }
}
