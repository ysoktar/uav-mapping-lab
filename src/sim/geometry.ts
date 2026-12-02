// Küçük 3x3 matris ve kamera geometrisi yardımcıları (satır öncelikli, number[9]).
export type M3 = number[];
export type V3 = [number, number, number];

export const deg = Math.PI / 180;

export function mul(a: M3, b: M3): M3 {
  const r = new Array(9).fill(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}

export function inv(m: M3): M3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) throw new Error('singular');
  const s = 1 / det;
  return [
    A * s, -(b * i - c * h) * s, (b * f - c * e) * s,
    B * s, (a * i - c * g) * s, -(a * f - c * d) * s,
    C * s, -(a * h - b * g) * s, (a * e - b * d) * s,
  ];
}

export function apply(h: M3, x: number, y: number): [number, number] {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

export function rotX(a: number): M3 { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
export function rotY(a: number): M3 { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
export function rotZ(a: number): M3 { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }

/**
 * Dünya çerçevesi: X = harita sütunu yönü (doğu), Y = harita satırı yönü (güney), Z = yere doğru.
 * Zemin Z = 0 düzlemidir. Kamera, yerden h metre yukarıda (Z = -h).
 */
export interface Pose {
  x: number; y: number; h: number;      // metre
  heading: number;                      // rad, +X'ten +Y'ye doğru
  pitch: number; roll: number; yawJit: number; // rad, kamera çerçevesinde nadirden sapma
}

export interface Intr { w: number; hgt: number; f: number; }

export function intrinsics(w: number, hgt: number, hfovDeg: number): Intr {
  return { w, hgt, f: (w / 2) / Math.tan((hfovDeg * deg) / 2) };
}

/** Dünya -> kamera dönüşü. Görüntünün üst kenarı uçuş yönüne bakar. */
export function rotation(p: Pose): M3 {
  const fx = Math.cos(p.heading), fy = Math.sin(p.heading);
  const yc: V3 = [-fx, -fy, 0];
  const zc: V3 = [0, 0, 1];
  const xc: V3 = [yc[1] * zc[2] - yc[2] * zc[1], yc[2] * zc[0] - yc[0] * zc[2], yc[0] * zc[1] - yc[1] * zc[0]];
  const r0: M3 = [...xc, ...yc, ...zc];
  // pitch: görüntü x ekseni etrafında, roll: görüntü y ekseni etrafında, yawJit: optik eksen etrafında
  const rp = mul(rotZ(p.yawJit), mul(rotY(p.roll), rotX(p.pitch)));
  return mul(rp, r0);
}

/** Harita pikseli (u,v) -> görüntü pikseli homografisi. gsd: harita m/px. */
export function mapToImage(p: Pose, k: Intr, gsd: number): M3 {
  const R = rotation(p);
  const C: V3 = [p.x, p.y, -p.h];
  const t: V3 = [
    -(R[0] * C[0] + R[1] * C[1] + R[2] * C[2]),
    -(R[3] * C[0] + R[4] * C[1] + R[5] * C[2]),
    -(R[6] * C[0] + R[7] * C[1] + R[8] * C[2]),
  ];
  const P: M3 = [R[0], R[1], t[0], R[3], R[4], t[1], R[6], R[7], t[2]];
  const K: M3 = [k.f, 0, k.w / 2, 0, k.f, k.hgt / 2, 0, 0, 1];
  const S: M3 = [gsd, 0, 0, 0, gsd, 0, 0, 0, 1];
  const H = mul(K, mul(P, S));
  return H.map((v) => v / H[8]);
}

export function normalize(h: M3): M3 { return h.map((v) => v / h[8]); }

/** Görüntünün köşeleri ve merkezi: doğruluk ölçümünde kullanılan kontrol noktaları. */
export function imagePoints(w: number, h: number): [number, number][] {
  return [[0, 0], [w, 0], [w, h], [0, h], [w / 2, h / 2]];
}

export function polygonArea(pts: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rnd: () => number): number {
  const u = Math.max(rnd(), 1e-12), v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
