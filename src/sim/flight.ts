import { deg, gauss, imagePoints, Intr, intrinsics, mapToImage, M3, mulberry32, Pose, apply, inv } from './geometry';

export type Terrain = 'tarim' | 'kent' | 'dusuk';
export type Mount = 'gimbal' | 'sabit' | 'sabit_titresim';

/** Bir deneyin bütün girdileri. Aynı yapılandırma + aynı tohum => aynı sonuç. */
export interface SimConfig {
  terrain: Terrain;
  seed: number;
  altitude: number;      // m, yerden
  speed: number;         // m/s
  fps: number;           // görüntü örnekleme sıklığı (Hz)
  lines: number;         // uçuş hattı sayısı
  sideOverlap: number;   // 0-1
  width: number;         // px (görüntü genişliği, uçuşa dik eksen)
  aspect: number;        // yükseklik / genişlik
  hfov: number;          // derece
  mount: Mount;
  swayDeg: number;       // rüzgâr/salınım genliği (sabit montajda)
  gimbalResidualDeg: number;
  exposureMs: number;
  extraBlurPx: number;
  noiseSigma: number;    // 8 bit gri seviyesi
  rollingShutter: boolean;
  gnssSigma: number;     // m (yatay, 1σ)
  imuSigmaDeg: number;   // yönelim hatası (1σ, derece)
  nFeatures: number;
  maxFrames: number;
}

export const defaultConfig: SimConfig = {
  terrain: 'tarim', seed: 7, altitude: 60, speed: 8, fps: 1, lines: 2, sideOverlap: 0.7,
  width: 640, aspect: 0.75, hfov: 70, mount: 'gimbal', swayDeg: 4, gimbalResidualDeg: 0.3,
  exposureMs: 1, extraBlurPx: 0, noiseSigma: 3, rollingShutter: false,
  gnssSigma: 2.5, imuSigmaDeg: 1.0, nFeatures: 1500, maxFrames: 120,
};

export const MAP_GSD = 0.1;          // m/px
export const MAP_W = 3200;           // px  -> 320 m
export const MAP_H = 2400;           // px  -> 240 m

export interface Frame {
  index: number;
  t: number;
  pose: Pose;
  H: M3;            // harita pikseli -> görüntü pikseli (gerçek)
  blurPx: number;   // uygulanan hareket bulanıklığı (görüntü ekseninde, px)
  turning: boolean;
}

export interface Flight {
  intr: Intr;
  frames: Frame[];
  gsd: number;          // görüntünün yer örnekleme mesafesi (m/px)
  footprint: { across: number; along: number };
  lineSpacing: number;
  pathLength: number;
  truncated: boolean;
}

export function frameHeight(c: SimConfig): number { return Math.round(c.width * c.aspect / 2) * 2; }

export function planFlight(c: SimConfig): Flight {
  const hgt = frameHeight(c);
  const intr = intrinsics(c.width, hgt, c.hfov);
  const gsd = c.altitude / intr.f;
  const across = c.width * gsd, along = hgt * gsd;
  const spacing = Math.max(5, across * (1 - c.sideOverlap));
  const Wm = MAP_W * MAP_GSD, Hm = MAP_H * MAP_GSD;
  const margin = Math.max(across, along) / 2 + 4;
  const x0 = margin, x1 = Wm - margin;
  const lines = Math.max(1, c.lines);
  const span = spacing * (lines - 1);
  const yTop = Hm / 2 - span / 2;

  // Yol: düz hatlar + yarım daire dönüşler. s parametresiyle örneklenir.
  type Seg = { kind: 'line'; ax: number; ay: number; bx: number; by: number; len: number }
    | { kind: 'arc'; cx: number; cy: number; r: number; a0: number; dir: number; len: number };
  const segs: Seg[] = [];
  for (let i = 0; i < lines; i++) {
    const y = yTop + i * spacing;
    const east = i % 2 === 0;
    const ax = east ? x0 : x1, bx = east ? x1 : x0;
    segs.push({ kind: 'line', ax, ay: y, bx, by: y, len: Math.abs(bx - ax) });
    if (i < lines - 1) {
      const r = spacing / 2;
      // doğuya giderken sağdan (saat yönü, +Y), batıya giderken soldan dön
      segs.push(east
        ? { kind: 'arc', cx: x1, cy: y + r, r, a0: -Math.PI / 2, dir: +1, len: Math.PI * r }
        : { kind: 'arc', cx: x0, cy: y + r, r, a0: -Math.PI / 2, dir: -1, len: Math.PI * r });
    }
  }
  const total = segs.reduce((a, s) => a + s.len, 0);
  const step = c.speed / c.fps;
  let n = Math.floor(total / step) + 1;
  const truncated = n > c.maxFrames;
  n = Math.min(n, c.maxFrames);

  const rnd = mulberry32(c.seed * 9973 + 17);
  // yavaş değişen salınım bileşenleri (rüzgâr)
  const ph = [rnd(), rnd(), rnd(), rnd()].map((v) => v * 2 * Math.PI);
  const frames: Frame[] = [];
  let resP = 0, resR = 0;
  for (let i = 0; i < n; i++) {
    let s = i * step;
    let x = 0, y = 0, heading = 0, turning = false, bank = 0;
    for (const sg of segs) {
      if (s <= sg.len || sg === segs[segs.length - 1]) {
        if (sg.kind === 'line') {
          const u = Math.min(1, s / sg.len);
          x = sg.ax + (sg.bx - sg.ax) * u; y = sg.ay + (sg.by - sg.ay) * u;
          heading = Math.atan2(sg.by - sg.ay, sg.bx - sg.ax);
        } else {
          const ang = sg.a0 + sg.dir * Math.min(s, sg.len) / sg.r;
          x = sg.cx + sg.r * Math.cos(ang); y = sg.cy + sg.r * Math.sin(ang);
          heading = sg.dir > 0 ? ang + Math.PI / 2 : ang - Math.PI / 2;
          turning = true;
          bank = Math.atan((c.speed * c.speed) / (sg.r * 9.81)) * sg.dir;
        }
        break;
      }
      s -= sg.len;
    }
    const t = i / c.fps;
    let pitch = 0, roll = 0, yawJit = 0;
    if (c.mount === 'gimbal') {
      // gimbal artık hatası: birinci dereceden Gauss-Markov
      resP = 0.8 * resP + 0.6 * gauss(rnd) * c.gimbalResidualDeg * deg;
      resR = 0.8 * resR + 0.6 * gauss(rnd) * c.gimbalResidualDeg * deg;
      pitch = resP; roll = resR; yawJit = 0.3 * resP;
    } else {
      // gövdeye sabit kamera: ileri hızdan kaynaklı öne eğim + rüzgâr salınımı + dönüş yatışı
      const forwardTilt = -Math.min(25, 1.1 * c.speed) * deg; // burun aşağı -> kamera öne bakar
      const A = c.swayDeg * deg;
      pitch = forwardTilt + A * 0.6 * Math.sin(2 * Math.PI * 0.11 * t + ph[0]) + A * 0.4 * Math.sin(2 * Math.PI * 0.37 * t + ph[1]);
      roll = bank + A * 0.6 * Math.sin(2 * Math.PI * 0.13 * t + ph[2]) + A * 0.4 * Math.sin(2 * Math.PI * 0.41 * t + ph[3]);
      yawJit = A * 0.3 * Math.sin(2 * Math.PI * 0.07 * t + ph[1]);
      if (c.mount === 'sabit_titresim') {
        pitch += gauss(rnd) * 0.8 * deg; roll += gauss(rnd) * 0.8 * deg; yawJit += gauss(rnd) * 0.4 * deg;
      }
    }
    const pose: Pose = { x, y, h: c.altitude, heading, pitch, roll, yawJit };
    const linBlur = (c.speed * c.exposureMs / 1000) / gsd;
    const vibBlur = c.mount === 'sabit_titresim' ? (intr.f * (25 * deg) * c.exposureMs / 1000) : 0; // ~25°/s titreşim açısal hızı
    frames.push({ index: i, t, pose, H: mapToImage(pose, intr, MAP_GSD), blurPx: linBlur + vibBlur + c.extraBlurPx, turning });
  }
  return { intr, frames, gsd, footprint: { across, along }, lineSpacing: spacing, pathLength: Math.min(total, (n - 1) * step), truncated };
}

/** GNSS/IMU ölçümlerinden kestirilen poz (gürültülü). Gimbal varsa yönelim, gimbalin nadir varsayımıdır. */
export function sensorPoses(c: SimConfig, fl: Flight): Pose[] {
  const rnd = mulberry32(c.seed * 31337 + 5);
  let bx = gauss(rnd) * c.gnssSigma * 0.8, by = gauss(rnd) * c.gnssSigma * 0.8; // yavaş değişen GNSS hatası
  const ib = [gauss(rnd), gauss(rnd), gauss(rnd)].map((v) => v * c.imuSigmaDeg * 0.7 * deg); // IMU bias
  return fl.frames.map((f) => {
    bx = 0.97 * bx + 0.24 * gauss(rnd) * c.gnssSigma * 0.8;
    by = 0.97 * by + 0.24 * gauss(rnd) * c.gnssSigma * 0.8;
    const wx = gauss(rnd) * c.gnssSigma * 0.6, wy = gauss(rnd) * c.gnssSigma * 0.6;
    const p = f.pose;
    if (c.mount === 'gimbal') {
      // gimbal açısı ölçülmüyor; kamera nadir kabul ediliyor -> hata = gimbal artık hatası
      return { ...p, x: p.x + bx + wx, y: p.y + by + wy, h: p.h + gauss(rnd) * 0.5, pitch: 0, roll: 0, yawJit: gauss(rnd) * c.imuSigmaDeg * 0.5 * deg };
    }
    const n = () => gauss(rnd) * c.imuSigmaDeg * 0.7 * deg;
    return { ...p, x: p.x + bx + wx, y: p.y + by + wy, h: p.h + gauss(rnd) * 0.5,
      pitch: p.pitch + ib[0] + n(), roll: p.roll + ib[1] + n(), yawJit: p.yawJit + ib[2] + n() };
  });
}

/** Görüntü->harita kestirimlerinin gerçek değerden sapması (metre). */
export function frameErrors(estImgToMap: (M3 | null)[], fl: Flight): number[] {
  const pts = imagePoints(fl.intr.w, fl.intr.hgt);
  return fl.frames.map((f, i) => {
    const e = estImgToMap[i];
    if (!e) return NaN;
    const gt = inv(f.H);
    let s = 0;
    for (const [x, y] of pts) {
      const [a, b] = apply(e, x, y), [c, d] = apply(gt, x, y);
      s += (a - c) ** 2 + (b - d) ** 2;
    }
    return Math.sqrt(s / pts.length) * MAP_GSD;
  });
}
