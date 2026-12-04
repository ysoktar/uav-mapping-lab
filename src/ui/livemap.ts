// Canlı haritalama görünümü: uçak nerede, o ana kadar hangi fotoğraflar yere yerleşti, iz, kapsanan alan.
// Gerçek uçuşta fotoğraflar GPS + gimbal açısıyla yere yerleştirilir (canlı GPS mozaiği; yaklaşık, düz zemin).
// Simülasyonda bilinen arazi haritasının kameranın o ana kadar gördüğü kısmı açılır.
import { fmt } from './dom';

interface Frame { file: string; east: number; north: number; relAlt: number; gimbalYaw: number; gimbalPitch: number; time?: string }
interface Meta { width: number; focalPx: number; frames: Frame[] }

const SIZE = 720;

export class LiveMap {
  readonly el: HTMLElement;
  private cv: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private o: CanvasRenderingContext2D;
  private info: HTMLElement;
  private draw: (k: number) => void = () => {};
  private n = 0;
  private shown = -1;
  private timer = 0;
  private gen = 0;
  private ready: Promise<void> = Promise.resolve();
  private markReady: () => void = () => {};

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'livemap';
    this.el.innerHTML = `<div class="lm-head"><b>Canlı görünüm</b><span class="small muted lm-info"></span><button class="mini lm-play">Uçuşu oynat</button></div><div class="lm-stack"><canvas width="${SIZE}" height="${SIZE}"></canvas><canvas class="lm-top" width="${SIZE}" height="${SIZE}"></canvas></div>
      <p class="small muted lm-legend">Kırmızı üçgen: uçak · kırmızı çizgi: uçtuğu yol · fotoğraflar: o ana kadar yere yerleşen kısım. Gerçek uçuşta fotoğraflar yalnız konum ve kamera açısıyla, düz zemin kabulüyle yerleştirilir (canlı GPS mozaiği gibi); ağaç ve binalardaki dikiş kaymaları bu yüzdendir.</p>`;
    this.cv = this.el.querySelector('canvas')!;
    this.g = this.cv.getContext('2d')!;
    this.o = this.el.querySelector<HTMLCanvasElement>('.lm-top')!.getContext('2d')!;
    this.info = this.el.querySelector('.lm-info')!;
    this.el.querySelector('.lm-play')!.addEventListener('click', () => this.play());
  }

  /** Oynatma: her fotoğraf ~120 ms. */
  async play() {
    clearInterval(this.timer);
    await this.ready;
    let k = 0;
    this.timer = window.setInterval(() => { this.show(k++); if (k >= this.n) clearInterval(this.timer); }, 120);
  }
  stop() { clearInterval(this.timer); }
  /** İlerleme oranına (0–1) göre göster. */
  progress(frac: number) { this.stop(); this.show(Math.round(frac * (this.n - 1))); }
  show(k: number) { k = Math.max(0, Math.min(this.n - 1, k)); if (k === this.shown) return; this.draw(k); this.shown = k; }

  /** Gerçek uçuş: meta.json + fotoğraflar. */
  async loadReal(baseUrl: string) {
    this.ready = new Promise((r) => (this.markReady = r));
    const meta: Meta = await fetch(new URL('meta.json', baseUrl)).then((r) => r.json());
    this.stop(); this.shown = -1; const gen = ++this.gen;
    const fr = meta.frames.filter((f) => f.gimbalPitch < -60);
    this.n = fr.length;
    const imgs: (HTMLImageElement | null)[] = fr.map(() => null);
    const load = (i: number) => new Promise<void>((res) => { const im = new Image(); im.onload = () => { imgs[i] = im; res(); }; im.onerror = () => res(); im.src = new URL(fr[i].file, baseUrl).href; });
    // yer izdüşümü: kamera merkezi + eğiklik kadar ileri; ölçek irtifa / odak; yön gimbal yönü
    const geo = fr.map((f) => {
      const yaw = f.gimbalYaw * Math.PI / 180, tilt = (90 + f.gimbalPitch) * Math.PI / 180;
      const fwd = f.relAlt * Math.tan(tilt);
      return { x: f.east + Math.sin(yaw) * fwd, y: f.north + Math.cos(yaw) * fwd, cx: f.east, cy: f.north, yaw, mpp: f.relAlt / meta.focalPx / Math.cos(tilt) };
    });
    await load(0);
    if (gen !== this.gen) return;
    const w = meta.width, h = imgs[0] ? Math.round(w * imgs[0].naturalHeight / imgs[0].naturalWidth) : Math.round(w * 2 / 3);
    const half = Math.hypot(w, h) / 2 * Math.max(...geo.map((q) => q.mpp));
    const xs = geo.map((q) => q.x), ys = geo.map((q) => q.y);
    const x0 = Math.min(...xs) - half, x1 = Math.max(...xs) + half, y0 = Math.min(...ys) - half, y1 = Math.max(...ys) + half;
    const s = SIZE / Math.max(x1 - x0, y1 - y0);
    const P = (x: number, y: number): [number, number] => [(x - x0) * s, (y1 - y) * s];
    const t0 = parseTime(fr[0].time);
    // kapsanan alan: 2 m hücrelerle
    const cell = 2, covered = new Set<number>();
    const cover = (q: (typeof geo)[number]) => {
      const hw = w / 2 * q.mpp, hh = h / 2 * q.mpp, c = Math.cos(q.yaw), sn = Math.sin(q.yaw), r = Math.hypot(hw, hh);
      for (let gx = Math.floor((q.x - r) / cell); gx <= (q.x + r) / cell; gx++) for (let gy = Math.floor((q.y - r) / cell); gy <= (q.y + r) / cell; gy++) {
        const dx = gx * cell - q.x, dy = gy * cell - q.y; const u = dx * c - dy * sn, v = dx * sn + dy * c;
        if (Math.abs(u) <= hw && Math.abs(v) <= hh) covered.add(gx * 100000 + gy);
      }
    };
    let drawn = -1;
    this.draw = (k) => {
      const g = this.g;
      if (k < drawn) { drawn = -1; covered.clear(); }
      if (drawn < 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1d2024'; g.fillRect(0, 0, SIZE, SIZE); this.grid(s, x0, y1); }
      for (let i = drawn + 1; i <= k; i++) {
        const q = geo[i], im = imgs[i], [px, py] = P(q.x, q.y);
        cover(q);
        if (!im) continue;
        g.setTransform(1, 0, 0, 1, 0, 0); g.translate(px, py); g.rotate(q.yaw); g.scale(q.mpp * s, q.mpp * s);
        g.drawImage(im, -w / 2, -h / 2, w, h);
      }
      drawn = k;
      // üst katman: iz ve uçak (her seferinde mozaiğin kopyası üstüne çizmek yerine ayrı çizim)
      const o = this.o; o.clearRect(0, 0, SIZE, SIZE);
      o.strokeStyle = '#ff3b30'; o.lineWidth = 2; o.beginPath();
      for (let i = 0; i <= k; i++) { const [px, py] = P(geo[i].cx, geo[i].cy); i ? o.lineTo(px, py) : o.moveTo(px, py); }
      o.stroke();
      { const q = geo[k], [px, py] = P(q.cx, q.cy); plane(o, px, py, q.yaw); }
      const t = parseTime(fr[k].time);
      this.info.textContent = `${k + 1}/${this.n} fotoğraf · kapsanan alan ${fmt(covered.size * cell * cell / 10000, 2)} ha${t0 && t ? ` · uçuşun ${fmt((t - t0) / 60000, 1)}. dakikası` : ''}`;
    };
    // fotoğrafları sırayla indir (ilk birkaç tanesi hemen)
    this.show(0); this.markReady();
    for (let i = 0; i < fr.length; i += 8) {
      if (gen !== this.gen) return;
      await Promise.all(Array.from({ length: Math.min(8, fr.length - i) }, (_, j) => load(i + j)));
      if (this.shown >= i) { const k = this.shown; this.shown = -1; drawn = -1; covered.clear(); this.show(k); }
    }
  }

  /** Simülasyon: bilinen arazi haritası, kamera alanları, uçuş yolu (harita pikselinde). */
  loadSim(map: ImageData, footprints: [number, number][][], centers: [number, number][]) {
    this.gen++;
    this.n = centers.length;
    const src = document.createElement('canvas'); src.width = map.width; src.height = map.height; src.getContext('2d')!.putImageData(map, 0, 0);
    const s = SIZE / Math.max(map.width, map.height);
    this.draw = (k) => {
      const g = this.g;
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1d2024'; g.fillRect(0, 0, SIZE, SIZE);
      g.save(); g.scale(s, s); g.beginPath();
      for (let i = 0; i <= k; i++) { const fp = footprints[i]; if (!fp) continue; fp.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
      g.clip('nonzero'); g.drawImage(src, 0, 0); g.restore();
      const o = this.o; o.clearRect(0, 0, SIZE, SIZE);
      o.strokeStyle = '#ff3b30'; o.lineWidth = 2; o.beginPath();
      for (let i = 0; i <= k; i++) { const [x, y] = centers[i]; i ? o.lineTo(x * s, y * s) : o.moveTo(x * s, y * s); }
      o.stroke();
      const [x, y] = centers[k], [xp, yp] = centers[Math.max(0, k - 1)], [xn, yn] = centers[Math.min(this.n - 1, k + 1)];
      plane(o, x * s, y * s, Math.atan2(xn - xp, -(yn - yp)));
      this.info.textContent = `${k + 1}/${this.n} kare`;
    };
    this.shown = -1; this.show(0);
  }

  private grid(s: number, x0: number, y1: number) {
    const g = this.g; g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1;
    const step = 50;
    for (let x = Math.ceil(x0 / step) * step; (x - x0) * s < SIZE; x += step) { g.beginPath(); g.moveTo((x - x0) * s, 0); g.lineTo((x - x0) * s, SIZE); g.stroke(); }
    for (let y = Math.floor(y1 / step) * step; (y1 - y) * s < SIZE; y -= step) { g.beginPath(); g.moveTo(0, (y1 - y) * s); g.lineTo(SIZE, (y1 - y) * s); g.stroke(); }
  }
}

function plane(g: CanvasRenderingContext2D, x: number, y: number, yaw: number) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.translate(x, y); g.rotate(yaw);
  g.fillStyle = '#ff3b30'; g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
function parseTime(t?: string) {
  if (!t) return 0;
  const m = t.match(/(\d+):(\d+):(\d+) (\d+):(\d+):(\d+)/); if (!m) return 0;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}
