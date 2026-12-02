// Deney arşivi: tarayıcıda IndexedDB. Sunucu gerektirmez; JSON ile dışa/içe aktarılabilir.
import type { SimConfig } from '../sim/flight';
import type { AlgoId, Metrics, PerFrame, RealConfig } from './types';

export interface HardwareSnapshot { parts: Record<string, string>; costTl: [number, number]; weightG: number; powerW: number; usdTry: number; }

export interface Experiment {
  id: string;
  createdAt: string;
  appVersion: string;
  engine: string;              // ör. "OpenCV 4.12.0 (WASM)"
  source: 'sentetik' | 'video' | 'gercek';
  sourceLabel: string;
  configHash: string;
  config: SimConfig | null;
  real?: RealConfig;
  algo: AlgoId;
  metrics: Metrics;
  perFrame: PerFrame[];
  hardware: HardwareSnapshot | null;
  device: { ua: string; cores: number; memoryGb: number | null };
  thumb: string;               // mozaik küçük resmi (JPEG data URL)
  note?: string;
}

export const APP_VERSION = '0.3.0';
const DB = 'uav-mapping-lab', STORE = 'experiments';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: 'id' }); s.createIndex('hash', 'configHash'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const q = fn(t.objectStore(STORE));
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}

export const saveExp = (e: Experiment) => tx('readwrite', (s) => s.put(e));
export const deleteExp = (id: string) => tx('readwrite', (s) => s.delete(id));
export const clearAll = () => tx('readwrite', (s) => s.clear());
export async function listExp(): Promise<Experiment[]> {
  const all = await tx<Experiment[]>('readonly', (s) => s.getAll());
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function findCached(hash: string, algo: AlgoId): Promise<Experiment | undefined> {
  const all = await tx<Experiment[]>('readonly', (s) => s.index('hash').getAll(hash));
  return all.filter((e) => e.algo === algo && e.appVersion === APP_VERSION).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

export function hashConfig(c: SimConfig | RealConfig): string {
  const s = JSON.stringify(c, Object.keys(c).sort());
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function deviceInfo() {
  const n = navigator as Navigator & { deviceMemory?: number };
  return { ua: navigator.userAgent, cores: navigator.hardwareConcurrency || 0, memoryGb: n.deviceMemory ?? null };
}

export function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

export function download(name: string, text: string, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const METRIC_COLS: { key: keyof Metrics; label: string; unit: string; better: 'low' | 'high'; digits: number; scale?: number }[] = [
  { key: 'rmseH', label: 'Yatay RMSE', unit: 'm', better: 'low', digits: 2 },
  { key: 'p95', label: 'Hata P95', unit: 'm', better: 'low', digits: 2 },
  { key: 'finalDrift', label: 'Son kare sapması', unit: 'm', better: 'low', digits: 2 },
  { key: 'driftPct', label: 'Sapma / yol', unit: '%', better: 'low', digits: 2 },
  { key: 'iou', label: 'Kapsama IoU', unit: '%', better: 'high', digits: 1, scale: 100 },
  { key: 'matchPrecision', label: 'Eşleşme doğruluğu', unit: '%', better: 'high', digits: 1, scale: 100 },
  { key: 'ransacPrecision', label: 'RANSAC sonrası doğruluk', unit: '%', better: 'high', digits: 1, scale: 100 },
  { key: 'inlierRatio', label: 'Inlier oranı', unit: '%', better: 'high', digits: 1, scale: 100 },
  { key: 'meanInliers', label: 'Ort. inlier', unit: 'adet', better: 'high', digits: 0 },
  { key: 'gridCoverage', label: 'Eşleşme dağılımı', unit: '%', better: 'high', digits: 0, scale: 100 },
  { key: 'relCornerErr', label: 'Ardışık köşe hatası', unit: 'px', better: 'low', digits: 2 },
  { key: 'failures', label: 'Takip kaybı', unit: 'kare', better: 'low', digits: 0 },
  { key: 'msPerFrame', label: 'Süre (tarayıcı)', unit: 'ms/kare', better: 'low', digits: 1 },
];

export function toCsv(rows: Experiment[]): string {
  const head = ['id', 'tarih', 'kaynak', 'algoritma', 'config_hash', ...METRIC_COLS.map((c) => `${c.key}`), 'maliyet_tl_min', 'maliyet_tl_max', 'agirlik_g', 'guc_w', 'config_json'];
  const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = rows.map((e) => [e.id, e.createdAt, e.sourceLabel, e.algo, e.configHash, ...METRIC_COLS.map((c) => e.metrics[c.key]),
    e.hardware?.costTl[0] ?? '', e.hardware?.costTl[1] ?? '', e.hardware?.weightG ?? '', e.hardware?.powerW ?? '', JSON.stringify(e.config)].map(esc).join(','));
  return [head.join(','), ...lines].join('\n');
}
