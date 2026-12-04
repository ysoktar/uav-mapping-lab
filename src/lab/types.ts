import type { SimConfig } from '../sim/flight';

export type AlgoId = 'orb' | 'akaze' | 'lk' | 'sp_lg' | 'disk_lg' | 'gnss_imu' | 'fusion' | 'toplu';

export interface AlgoInfo { id: AlgoId; name: string; kind: 'görsel' | 'derin' | 'sensör' | 'füzyon'; desc: string; }

export const ALGOS: AlgoInfo[] = [
  { id: 'orb', name: 'ORB', kind: 'görsel', desc: 'Hızlı öznitelik eşleştirme. Jetson/Pi üzerinde canlı çalışabilecek en hafif seçenek.' },
  { id: 'akaze', name: 'AKAZE', kind: 'görsel', desc: 'ORB ile aynı iş, daha doğru ama yaklaşık 2 kat yavaş.' },
  { id: 'lk', name: 'Optik akış', kind: 'görsel', desc: 'Lucas–Kanade nokta takibi. Kareler arası dönüş büyükse zorlanır.' },
  { id: 'sp_lg', name: 'SuperPoint + LightGlue', kind: 'derin', desc: 'Derin öğrenme ile nokta bulma ve eşleştirme. Tarayıcıda yavaş (kare başına saniyeler); GPU ister. SuperPoint ağırlıkları ticari kullanıma kapalı.' },
  { id: 'disk_lg', name: 'DISK + LightGlue', kind: 'derin', desc: 'Aynı yaklaşım, ticari kullanıma açık (Apache-2.0) ağırlıklarla. Tarayıcıda yavaş.' },
  { id: 'gnss_imu', name: 'Sadece GPS + IMU', kind: 'sensör', desc: 'Fotoğraflar eşleştirilmez; her fotoğraf GPS konumu ve eğim sensörünün (IMU) açısıyla haritaya yerleştirilir.' },
  { id: 'fusion', name: 'ORB + GPS', kind: 'füzyon', desc: 'Fotoğraflar ORB ile birbirine eklenir, kayma GPS konumuyla düzeltilir.' },
  { id: 'toplu', name: 'Toplu hizalama (uçuş sonrası)', kind: 'füzyon', desc: 'Uçuş bitince bütün fotoğraflar birlikte hizalanır: yan şeritlerdeki örtüşmeler de kullanılır, GPS yalnızca genel konumu sabitler. Uçuş sırasında değil, inişten sonra birkaç dakikada çalışır.' },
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
  gcpErr?: number;        // m, gerçek veri: arazide ölçülmüş yer kontrol noktalarında harita hatası (RMSE)
  stepErr?: number;
  matchRate?: number;     // gerçek veri: gerçekte örtüşen ardışık karelerden eşleştirilebilenlerin oranı
  driftPer100?: number;
  seamErr?: number;       // m, gerçek veri: örtüşen fotoğraf çiftlerinde aynı noktanın haritada iki ayrı yere düşme mesafesi (çift medyanlarının ortalaması)
  seamP90?: number;       // m, en kötü %10 dikiş
  relErr?: number;        // m, kontrol noktası hatası, haritanın toptan kayması çıkarıldıktan sonra (şekil doğruluğu)   // m, gerçek veri: kesintisiz görsel zincirde 100 m yol başına biriken sapma       // m, gerçek veri: tek adımlık (RTK'dan başlatılmış) konum hatasının medyanı
}

export interface MatchViz {
  pair: number;
  w: number; h: number;
  a: ImageData; b: ImageData;
  lines: number[];   // x1,y1,x2,y2,flag(1 doğru, 0 yanlış, 2 inlier ama yanlış) tekrar eden
}

/** Gerçek uçuş verisi deneyi: fotoğraflar küçültülür, her `step`. fotoğraf kullanılır. */
export interface RealConfig {
  dataset: 'helenenschacht' | 'sheffield'; width: number; step: number; nFeatures: number;
  gnssSigma: number;   // 0: kesin konum (RTK kaydı ya da GPS'siz fotogrametri modeli); >0: RTK'ya yapay standart GNSS hatası eklenir (m)
  imuSigmaDeg: number; // 0: kayıttaki gimbal açısı; >0: yön açısına hata eklenir
  fuse?: boolean;      // görsel yöntemler GPS ile birleştirilir (füzyon)
}
export const defaultReal: RealConfig = { dataset: 'helenenschacht', width: 960, step: 1, nFeatures: 3000, gnssSigma: 0, imuSigmaDeg: 0 };

export interface RunResult {
  algo: AlgoId;
  config: SimConfig | null;      // video ve gerçek veri modunda null
  real?: RealConfig;
  metrics: Metrics;
  perFrame: PerFrame[];
  mosaic: ImageData;
  mosaicScale: number;           // harita px -> mozaik px
  truthPath: [number, number][]; // mozaik px
  estPath: [number, number][];
  matchViz?: MatchViz;
  /** Gerçek veri: yer kontrol noktası gözlemleri (mozaik px) ve hata (m). */
  gcp?: { id: string; err: number; est: [number, number]; truth: [number, number] }[];
}

export type ToWorker =
  | { type: 'init'; opencvUrl: string }
  | { type: 'run'; config: SimConfig; algos: AlgoId[]; vizPair: number }
  | { type: 'runReal'; config: RealConfig; algos: AlgoId[]; baseUrl: string }
  | { type: 'runVideo'; frames: ImageData[]; algos: AlgoId[]; nFeatures: number }
  | { type: 'preview'; config: SimConfig };

export type FromWorker =
  | { type: 'ready'; version: string }
  | { type: 'progress'; algo: AlgoId | 'hazırlık'; done: number; total: number; note?: string }
  | { type: 'result'; result: RunResult }
  | { type: 'preview'; map: ImageData; scale: number; footprints: [number, number][][]; centers: [number, number][]; gsdCm: number; frames: number; truncated: boolean; sample: ImageData[] }
  | { type: 'done' }
  | { type: 'error'; message: string };
