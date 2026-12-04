// Mühendislik karşılaştırması (Karar sayfası) için seçenekler, ölçütler ve puanlama.
// Ölçülen sayılar public/data/tradestudy.json'dan gelir (scripts/eval/*.py, gerçek uçuşlar).
// Ölçülmeyen her sayı burada "tahmin" olarak işaretlidir; aralıkları ve gerekçeleri yanında yazılıdır.

export type G = 'rtk' | 'cift' | 'siradan';
export type P = 'canli' | 'toplu' | 'sfm_jetson' | 'sfm_yer';
export type EvalMethod = 'gps' | 'toplu' | 'sfm_duz' | 'sfm_dsm';

export interface MethodResult { seam: number; seamSd: number; seamP90: number; shift: number; shape: number; seamPx: number; secondsPython?: number }
export interface Dataset {
  id: string; title: string; terrain: string; platform: string; gps: string; source: string; license: string; gcp: boolean;
  images: number; registered: number; pairs: number; points: number; aglM: number; reliefM: number; gsdCm960: number; refFitM: number;
  sfm: { extract_s?: number; match_s?: number; map_s?: number; images?: number; registered?: number; reproj?: number };
  imu: { yawDeg: number; tiltDeg: number };
  results: Record<G, Record<EvalMethod, MethodResult>>;
}
export interface Study { datasets: Dataset[] }

export const GPS_OPTS: Record<G, { name: string; short: string; part: string; sigma: string; setupMin: [number, number]; logistics: number; risk: number; why: string }> = {
  siradan: { name: 'Sıradan GPS (tek frekans, ör. u-blox M10)', short: 'Sıradan GPS', part: 'm10', sigma: '~2–4 m', setupMin: [0, 0], logistics: 10, risk: 0,
    why: 'Uçakla birlikte gelir, sahada hiçbir şey kurulmaz.' },
  cift: { name: 'Çift frekanslı GPS, düzeltmesiz (ör. ZED-F9P / UM980 tek başına)', short: 'Çift frekans', part: 'f9p_solo', sigma: '~1 m', setupMin: [0, 0], logistics: 9.5, risk: 0,
    why: 'Sahada kurulum yok; anten biraz daha büyük ve pahalı.' },
  rtk: { name: 'RTK, sahada kendi baz istasyonumuz (rover + baz + telsiz)', short: 'RTK + baz', part: 'f9p', sigma: '~2 cm (baza göre)', setupMin: [5, 15], logistics: 3, risk: -2,
    why: 'Ek alıcı, anten, tripod ve telsiz: her biri ayrı bir hata yüzeyi. Baz istasyonu 45 dakikanın içinde kurulup ölçüm yapmalı; ekipman ABD\'ye taşınmalı, telsiz FCC kurallarına uymalı.' },
};

export const PROC_OPTS: Record<P, { name: string; short: string; where: string; method: EvalMethod; pess?: EvalMethod; risk: number; minutes: string; why: string }> = {
  canli: { name: 'Canlı GPS mozaiği: fotoğraflar GPS + IMU ile düz zemine yerleştirilir', short: 'Canlı GPS mozaiği', where: 'Jetson, uçarken', method: 'gps', risk: 9,
    minutes: 'İnişte hazır', why: 'Eşleştirmeye bağlı değil; asla "başarısız" olmaz ama dikişler GPS hatası kadar kırık.' },
  toplu: { name: 'İki boyutlu toplu hizalama: komşu fotoğrafların ortak noktalarıyla düzeltilmiş mozaik', short: 'İki boyutlu toplu hizalama', where: 'Jetson, tarama biter bitmez', method: 'toplu', risk: 8,
    minutes: '~1 dk (tahmin)', why: 'Dikişleri kapatır ama harita çarpılabilir (izdüşüm). Eşleşme bulunamazsa GPS mozaiğine geri düşer.' },
  sfm_jetson: { name: 'Fotogrametri (SfM + yüzey modeli + ortofoto, ör. OpenDroneMap) uçaktaki Jetson\'da', short: 'Fotogrametri, Jetson', where: 'Jetson, uçuşun geri kalanında', method: 'sfm_dsm', pess: 'sfm_duz', risk: 5,
    minutes: 'süre aşağıda tahmin', why: 'En iyi harita. Uçak başka görevleri yaparken işler; dokusuz zeminde (çimen, tarla) kurulamayabilir.' },
  sfm_yer: { name: 'Fotogrametri yerde, GPU\'lu dizüstünde (fotoğraflar inişte aktarılır)', short: 'Fotogrametri, dizüstü', where: 'Yer istasyonu, inişten sonra', method: 'sfm_dsm', pess: 'sfm_duz', risk: 6,
    minutes: 'süre aşağıda tahmin', why: 'Jetson\'dan hızlı ama ancak inişten sonra başlar; aktarım adımı ekler.' },
};

export interface Criterion { id: string; name: string; rule: string; unit: string; weight: number; measured: boolean; help: string }
export const CRITERIA: Criterion[] = [
  { id: 'seam', name: 'Dikiş kalitesi', rule: '3.5.2 stitching', unit: 'cm', weight: 30, measured: true, help: 'Aynı yer iki fotoğrafta haritada kaç cm ayrı düşüyor. Uçuşların ortalaması. Logaritmik puan: 2 cm → 10, 300 cm → 0.' },
  { id: 'shape', name: 'İzdüşüm doğruluğu', rule: '3.5.2 projection accuracy', unit: 'm', weight: 20, measured: true, help: 'Harita çarpık mı: ortak kayma çıkarıldıktan sonra kalan yer hatası. Logaritmik puan: 5 cm → 10, 10 m → 0.' },
  { id: 'time', name: 'Süreye sığma', rule: '3.1.1 45 dakika', unit: 'dk', weight: 20, measured: false, help: 'Tarama bittikten sonra haritanın hazır olmasına kadar geçen süre + baz istasyonu kurulumu. 0 dk → 10, 25 dk → 0. Tahmin.' },
  { id: 'risk', name: 'Sağlamlık', rule: 'harita hiç çıkmazsa 0 puan', unit: '/10', weight: 15, measured: false, help: 'Haritanın hiç çıkmama riski (eşleştirme başarısızlığı, bağlantı kopması, fazla parça). Mühendislik yargısı; gerekçeler tabloda.' },
  { id: 'logistics', name: 'Saha ve lojistik yükü', rule: '3.3 operatör, telsiz kuralları', unit: '/10', weight: 10, measured: false, help: 'Sahada kurulacak ekipman, operatörün eli, ABD\'ye taşıma, telsiz izni. Yargı.' },
  { id: 'cost', name: 'Maliyet', rule: '—', unit: 'TL', weight: 5, measured: false, help: 'GPS parçasının fiyatı (bilgisayar herkes için aynı: Orin NX 16 GB). En ucuz → 10.' },
];

const clamp = (v: number) => Math.max(0, Math.min(10, v));
export const logScore = (v: number, best: number, worst: number) => clamp(10 * Math.log(worst / Math.max(v, 1e-6)) / Math.log(worst / best));

/** Fotogrametri süresi (dk) için kaba model: veri setlerinde ölçülen x86 (4 çekirdek) sürelerinden fotoğraf başına özellik + kurma süresi,
 *  eşleştirme ise GPS'e göre en yakın 20 komşuyla (ölçümde bütün çiftler eşleştirildi). ÖLÇÜLMEDİ: cihaz çarpanları tahmindir. */
export function sfmMinutes(ds: Dataset[], photos: number, device: 'jetson' | 'yer') {
  const per = ds.filter((d) => d.sfm.extract_s && d.sfm.images).map((d) => {
    const n = d.sfm.images!, pairsAll = n * (n - 1) / 2, pairsNear = n * 20 / 2;
    return { ext: d.sfm.extract_s! / n, match: d.sfm.match_s! / pairsAll * pairsNear / n, map: d.sfm.map_s! / n };
  });
  if (!per.length) return NaN;
  const avg = (k: 'ext' | 'match' | 'map') => per.reduce((s, p) => s + p[k], 0) / per.length;
  const sfm = avg('ext') * photos + avg('match') * photos + avg('map') * photos;
  // yoğun yüzey modeli + ortofoto: ODM "fast-orthophoto" seviyesinde SfM süresinin ~1,5 katı (tahmin)
  const total = sfm * 2.5;
  const factor = device === 'jetson' ? 1.6 : 0.6; // Orin NX (8× A78AE + CUDA SIFT) / GPU'lu dizüstü — tahmin
  return total * factor / 60 + (device === 'yer' ? 2 : 0); // dizüstüne kart/kablo aktarımı ~2 dk
}
