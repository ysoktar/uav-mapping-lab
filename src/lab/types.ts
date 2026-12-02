import type { SimConfig } from '../sim/flight';

export type AlgoId = 'orb' | 'akaze' | 'brisk' | 'kaze' | 'lk' | 'gnss_imu' | 'fusion';

export interface AlgoInfo { id: AlgoId; name: string; kind: 'görsel' | 'sensör' | 'füzyon'; desc: string; }

export const ALGOS: AlgoInfo[] = [
  { id: 'orb', name: 'ORB + Hamming + RANSAC', kind: 'görsel', desc: 'FAST köşe + ikili BRIEF tanımlayıcı. Düşük hesaplama maliyeti.' },
  { id: 'akaze', name: 'AKAZE + Hamming + RANSAC', kind: 'görsel', desc: 'Doğrusal olmayan ölçek uzayı, ikili M-LDB tanımlayıcı.' },
  { id: 'brisk', name: 'BRISK + Hamming + RANSAC', kind: 'görsel', desc: 'Ölçek uzayında AGAST + ikili örnekleme deseni.' },
  { id: 'kaze', name: 'KAZE + L2 + RANSAC', kind: 'görsel', desc: 'Kayan nokta tanımlayıcı; doğru ama yavaş (SIFT\'e en yakın seçenek).' },
  { id: 'lk', name: 'Shi-Tomasi + Lucas–Kanade akışı', kind: 'görsel', desc: 'Ardışık karelerde nokta takibi; tanımlayıcı yok.' },
  { id: 'gnss_imu', name: 'Yalnızca GNSS/IMU projeksiyonu', kind: 'sensör', desc: 'Görüntü eşleştirme yok; kare, kestirilen konum ve yönelimle zemine yansıtılır.' },
  { id: 'fusion', name: 'ORB + GNSS (basit füzyon)', kind: 'füzyon', desc: 'ORB zinciri, her karede GNSS konumuyla tamamlayıcı filtre şeklinde düzeltilir.' },
];

export interface PerFrame { err: number; kp: number; matches: number; inliers: number; precision: number; ms: number; ok: boolean; }

export interface Metrics {
  frames: number;
  rmseH: number;          // m, bütün karelerin kontrol noktaları üzerinden
  p95: number;            // m
  maxErr: number;         // m
  finalDrift: number;     // m
  driftPct: number;       // son kare hatası / yol uzunluğu
  iou: number;            // kapsama IoU (0-1)
  coverageRatio: number;  // kestirilen alan / gerçek alan
  meanKp: number;
  meanMatches: number;
  meanInliers: number;
  inlierRatio: number;    // RANSAC inlier / eşleşme
  matchPrecision: number; // eşleşmelerin gerçek geometriye göre doğru oranı (3 px)
  ransacPrecision: number;// RANSAC'ın kabul ettiklerinin doğru oranı
  relCornerErr: number;   // px, ardışık kare homografi köşe hatası (medyan)
  gridCoverage: number;   // inlier'ların 4x4 ızgarada kapladığı hücre oranı
  failures: number;       // takip kaybı / başarısız eşleştirme
  msPerFrame: number;     // ortalama algoritma süresi
  p95Ms: number;
  gsdCm: number;
  pathLength: number;
}

export interface MatchViz {
  pair: number;
  w: number; h: number;
  a: ImageData; b: ImageData;
  lines: number[];   // x1,y1,x2,y2,flag(1 doğru, 0 yanlış, 2 inlier ama yanlış) tekrar eden
}

export interface RunResult {
  algo: AlgoId;
  config: SimConfig | null;      // video modunda null
  metrics: Metrics;
  perFrame: PerFrame[];
  mosaic: ImageData;
  mosaicScale: number;           // harita px -> mozaik px
  truthPath: [number, number][]; // mozaik px
  estPath: [number, number][];
  matchViz?: MatchViz;
}

export type ToWorker =
  | { type: 'init'; opencvUrl: string }
  | { type: 'run'; config: SimConfig; algos: AlgoId[]; vizPair: number }
  | { type: 'runVideo'; frames: ImageData[]; algos: AlgoId[]; nFeatures: number }
  | { type: 'preview'; config: SimConfig };

export type FromWorker =
  | { type: 'ready'; version: string }
  | { type: 'progress'; algo: AlgoId | 'hazırlık'; done: number; total: number; note?: string }
  | { type: 'result'; result: RunResult }
  | { type: 'preview'; map: ImageData; scale: number; footprints: [number, number][][]; centers: [number, number][]; gsdCm: number; frames: number; truncated: boolean; sample: ImageData[] }
  | { type: 'done' }
  | { type: 'error'; message: string };
