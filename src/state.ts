import { PACKAGES, PARTS, partById, priceRange, Slot, SLOTS } from './data/hardware';
import type { HardwareSnapshot } from './lab/archive';

const KEY = 'uml.hw.v1';

export interface HwState { parts: Record<Slot, string>; usdTry: number; extraTl: number; }

const defaults = (): HwState => ({ parts: { ...(PACKAGES[2].parts as Record<Slot, string>) }, usdTry: 42, extraTl: 0 });

export function loadHw(): HwState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.parts) {
      const d = defaults();
      for (const sl of SLOTS) if (!partById(s.parts[sl.id])) s.parts[sl.id] = d.parts[sl.id];
      return { ...d, ...s };
    }
  } catch { /* yoksay */ }
  return defaults();
}

export function saveHw(s: HwState) { localStorage.setItem(KEY, JSON.stringify(s)); }

export function hwTotals(s: HwState) {
  let lo = s.extraTl, hi = s.extraTl, w = 0, p = 0;
  for (const sl of SLOTS) {
    const part = partById(s.parts[sl.id]);
    if (!part) continue;
    const [a, b] = priceRange(part, s.usdTry);
    lo += a; hi += b; w += part.weightG; p += part.powerW;
  }
  return { costTl: [lo, hi] as [number, number], weightG: w, powerW: p };
}

export function snapshot(s: HwState): HardwareSnapshot {
  const t = hwTotals(s);
  return { parts: { ...s.parts }, costTl: t.costTl, weightG: t.weightG, powerW: t.powerW, usdTry: s.usdTry };
}

/** Uyumluluk uyarıları (kural tabanlı, eksiksiz değildir). */
export function warnings(s: HwState): string[] {
  const g = (sl: Slot) => partById(s.parts[sl])!;
  const out: string[] = [];
  const cam = g('kamera'), pc = g('bilgisayar'), lidar = g('lidar'), gim = g('gimbal'), imu = g('imu');
  if (cam.id === 'zedx_mini' && !pc.id.startsWith('orin')) out.push('ZED X Mini GMSL2 kullanır; Jetson + GMSL2 yakalama kartı gerekir.');
  if (['rpi_hq', 'rpi_gs', 'rpi_cam3', 'ov9281'].includes(cam.id) && pc.id === 'yer') out.push('CSI kameralar doğrudan yer istasyonuna bağlanamaz; kayıt için Pi 5 / Jetson gibi bir companion computer gerekir.');
  if (lidar.id !== 'lidar_yok' && (pc.id === 'yer' || pc.id === 'pi5')) out.push('Üç boyutlu LiDAR odometrisi (FAST-LIO2 vb.) için Jetson sınıfı bir bilgisayar önerilir.');
  if (gim.sim?.mount === 'gimbal' && imu.id === 'bmi088') out.push('Hareketli gimbalde kamera-IMU dönüşümü sabit değildir; IMU kamerayla birlikte gimbal üzerine takılmalı veya gimbal açıları kaydedilmelidir.');
  if (gim.sim?.mount === 'gimbal' && cam.weightG > 200 && gim.id === 'g2') out.push('Kamera ağırlığı küçük gimbal kapasitesini aşabilir.');
  if (pc.id === 'orin_nx16' && g('depolama').id === 'microsd') out.push('Jetson ile yoğun kayıt için NVMe önerilir.');
  if (g('gnss').needs?.some((n) => n.includes('baz')) ) out.push('RTK için baz istasyonu veya NTRIP düzeltme bağlantısı ve telemetri gerekir.');
  const [lo] = hwTotals(s).costTl;
  if (lo > BUDGET_TL) out.push(`Seçilen parçalar bütün İHA bütçesini (${fmtTl(BUDGET_TL)}) tek başına aşıyor.`);
  else if (lo > BUDGET_TL * 0.5) out.push(`Seçilen haritalama parçaları bütçenin (${fmtTl(BUDGET_TL)}) yarısından fazlası; gövde, motor, batarya için az kalıyor.`);
  return out;
}

/** Bütün İHA için toplam bütçe (takımın verdiği). */
export const BUDGET_TL = 400000;
export const fmtTl = (v: number) => v.toLocaleString('tr-TR', { maximumFractionDigits: 0 }) + ' TL';
export const fmtRange = ([a, b]: [number, number]) => (Math.round(a) === Math.round(b) ? fmtTl(a) : `${fmtTl(a)} – ${fmtTl(b)}`);
export const allParts = PARTS;
