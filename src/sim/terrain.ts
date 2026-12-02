import { mulberry32 } from './geometry';
import { MAP_H, MAP_W, Terrain } from './flight';

/**
 * Prosedürel referans ortofoto (0,1 m/px). Gerçek geometri bilindiği için
 * bütün algoritmaların çıktısı birebir referansla karşılaştırılabilir.
 * Sahne düzlemseldir: bina ve ağaçlar yalnızca dokudur, paralaks üretmez.
 */
export function generateTerrain(kind: Terrain, seed: number): ImageData {
  const cv = new OffscreenCanvas(MAP_W, MAP_H);
  const g = cv.getContext('2d')!;
  const rnd = mulberry32(seed * 7919 + kind.length);
  const R = (a: number, b: number) => a + (b - a) * rnd();
  const hsl = (h: number, s: number, l: number) => `hsl(${h},${s}%,${l}%)`;

  if (kind === 'dusuk') {
    g.fillStyle = hsl(42, 30, 62);
    g.fillRect(0, 0, MAP_W, MAP_H);
    // yumuşak kum/çim lekeleri: düşük dokulu zemin
    for (let i = 0; i < 260; i++) {
      const x = R(0, MAP_W), y = R(0, MAP_H), r = R(60, 320);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, hsl(R(36, 60), R(20, 35), R(55, 68)) );
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // seyrek çalılar
    for (let i = 0; i < 90; i++) {
      g.fillStyle = hsl(R(70, 100), 25, R(30, 40));
      g.beginPath(); g.arc(R(0, MAP_W), R(0, MAP_H), R(4, 12), 0, Math.PI * 2); g.fill();
    }
    // tek bir toprak yol
    g.strokeStyle = hsl(35, 25, 52); g.lineWidth = 40;
    g.beginPath(); g.moveTo(0, MAP_H * 0.3);
    g.bezierCurveTo(MAP_W * 0.3, MAP_H * 0.1, MAP_W * 0.6, MAP_H * 0.9, MAP_W, MAP_H * 0.7); g.stroke();
  } else if (kind === 'tarim') {
    g.fillStyle = hsl(80, 30, 40); g.fillRect(0, 0, MAP_W, MAP_H);
    // tarla parselleri: düzensiz dörtgenler, ekim sıraları
    const cols = 9, rows = 7;
    const jx = () => R(-60, 60);
    const grid: [number, number][][] = [];
    for (let r = 0; r <= rows; r++) {
      grid.push([]);
      for (let c = 0; c <= cols; c++) {
        const x = (c / cols) * MAP_W + (c > 0 && c < cols ? jx() : 0);
        const y = (r / rows) * MAP_H + (r > 0 && r < rows ? jx() : 0);
        grid[r].push([x, y]);
      }
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const q = [grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]];
      const hue = [45, 60, 80, 95, 30, 110][Math.floor(R(0, 6))];
      g.save();
      g.beginPath(); q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
      g.fillStyle = hsl(hue, R(25, 50), R(32, 58)); g.fill(); g.clip();
      // ekim sıraları
      const ang = R(0, Math.PI);
      g.translate(q[0][0], q[0][1]); g.rotate(ang);
      g.strokeStyle = `rgba(0,0,0,${R(0.06, 0.18)})`; g.lineWidth = R(3, 8);
      const sp = R(10, 26);
      for (let k = -900; k < 900; k += sp) { g.beginPath(); g.moveTo(k, -900); g.lineTo(k, 900); g.stroke(); }
      g.restore();
      // parsel sınırı
      g.strokeStyle = hsl(90, 25, 25); g.lineWidth = 5;
      g.beginPath(); q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke();
    }
    // yollar
    g.strokeStyle = hsl(30, 8, 55); g.lineWidth = 60;
    g.beginPath(); g.moveTo(0, MAP_H * 0.52); g.lineTo(MAP_W, MAP_H * 0.47); g.stroke();
    g.beginPath(); g.moveTo(MAP_W * 0.42, 0); g.lineTo(MAP_W * 0.47, MAP_H); g.stroke();
    // köy: evler ve ağaçlar
    for (let i = 0; i < 70; i++) house(g, R(MAP_W * 0.35, MAP_W * 0.62), R(MAP_H * 0.35, MAP_H * 0.65), R(60, 140), R(50, 110), R(0, Math.PI), R);
    for (let i = 0; i < 700; i++) tree(g, R(0, MAP_W), R(0, MAP_H), R(10, 30), R);
  } else {
    g.fillStyle = hsl(30, 5, 45); g.fillRect(0, 0, MAP_W, MAP_H);
    const block = 360;
    for (let by = 0; by < MAP_H; by += block) for (let bx = 0; bx < MAP_W; bx += block) {
      g.fillStyle = hsl(R(20, 40), R(5, 15), R(50, 62));
      g.fillRect(bx + 40, by + 40, block - 80, block - 80);
      const n = Math.floor(R(3, 8));
      for (let i = 0; i < n; i++) house(g, R(bx + 80, bx + block - 80), R(by + 80, by + block - 80), R(70, 200), R(60, 160), Math.floor(R(0, 2)) * Math.PI / 2 + R(-0.05, 0.05), R);
      for (let i = 0; i < 6; i++) tree(g, R(bx + 45, bx + block - 45), R(by + 45, by + block - 45), R(10, 24), R);
      // yol çizgileri ve araçlar
      g.fillStyle = '#eee';
      for (let k = bx; k < bx + block; k += 50) g.fillRect(k, by + 18, 26, 4);
      for (let i = 0; i < 3; i++) { g.fillStyle = hsl(R(0, 360), 60, R(30, 70)); g.fillRect(R(bx, bx + block), by + R(4, 30), 45, 20); }
    }
  }

  const img = g.getImageData(0, 0, MAP_W, MAP_H);
  // ince taneli doku gürültüsü (gerçek görüntülerdeki mikro doku)
  const d = img.data;
  const amp = kind === 'dusuk' ? 5 : 14;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amp;
    d[i] = clamp(d[i] + n); d[i + 1] = clamp(d[i + 1] + n); d[i + 2] = clamp(d[i + 2] + n);
  }
  return img;
}

function clamp(v: number) { return v < 0 ? 0 : v > 255 ? 255 : v; }

function house(g: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number, a: number, R: (a: number, b: number) => number) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-w / 2 + 10, -h / 2 + 10, w, h); // gölge
  const hue = R(0, 1) < 0.6 ? R(5, 20) : R(190, 220);
  g.fillStyle = `hsl(${hue},${R(30, 55)}%,${R(35, 50)}%)`; g.fillRect(-w / 2, -h / 2, w / 2, h);
  g.fillStyle = `hsl(${hue},${R(30, 55)}%,${R(50, 65)}%)`; g.fillRect(0, -h / 2, w / 2, h);
  g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 2; g.strokeRect(-w / 2, -h / 2, w, h);
  g.restore();
}

function tree(g: OffscreenCanvasRenderingContext2D, x: number, y: number, r: number, R: (a: number, b: number) => number) {
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath(); g.arc(x + r * 0.5, y + r * 0.5, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = `hsl(${R(85, 130)},${R(30, 50)}%,${R(18, 32)}%)`;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.4, 0, Math.PI * 2); g.fill();
}
