// Mühendislik karşılaştırması (Karşılaştırma sayfası) için seçenekler, ölçütler ve puanlama.
// Ölçülen sayılar public/data/tradestudy.json'dan gelir (scripts/eval/*.py, gerçek uçuşlar).
// Ölçülmeyen her sayı burada "tahmin" olarak işaretlidir; aralıkları ve gerekçeleri yanında yazılıdır.

export type G = 'rtk' | 'cift' | 'siradan';
export type P = 'canli' | 'canli_dem' | 'toplu' | 'sfm_jetson' | 'sfm_yer';
export type EvalMethod = 'gps' | 'gps_dem' | 'toplu' | 'sfm_duz' | 'sfm_dsm';

export interface MethodResult { seam: number; seamSd: number; seamP90: number; shift: number; shape: number; warp?: number; seamPx: number; secondsPython?: number }
export interface Dataset {
  id: string; title: string; terrain: string; platform: string; gps: string; source: string; license: string; gcp: boolean;
  images: number; registered: number; pairs: number; points: number; aglM: number; reliefM: number; gsdCm960: number; refFitM: number;
  sfm: { extract_s?: number; match_s?: number; map_s?: number; images?: number; registered?: number; reproj?: number };
  imu: { yawDeg: number; tiltDeg: number };
  results: Record<G, Record<EvalMethod, MethodResult> & { sfm_ideal?: MethodResult }>;
  /** Başvuru modeli GPS'e iyi oturdu mu; oturmadıysa çarpılma ortalamaya katılmaz. */
  warpOk?: boolean;
  /** Aynı uçuş, farklı IMU eğim hatalarıyla (0,3°: gimballi; 1° ve 3°: gimbalsız). */
  imuRuns?: { tiltDeg: number; results: Record<G, Record<string, { seam: number; warp: number }>> }[];
}
export interface Study { datasets: Dataset[] }

export interface GpsOpt { name: string; short: string; part: string; sigma: string; setupMin: [number, number]; siteParts: string[]; chain: string[]; why: string }
export const GPS_OPTS: Record<G, GpsOpt> = {
  siradan: { name: 'Sıradan, tek frekanslı GPS (ör. u-blox M10)', short: 'Sıradan GPS', part: 'm10', sigma: '~2–4 m', setupMin: [0, 0], siteParts: [], chain: ['GPS alıcısı'],
    why: 'Uçakla birlikte gelir, sahada hiçbir şey kurulmaz.' },
  cift: { name: 'Çift frekanslı GPS, düzeltme almadan tek başına çalışır (ör. ZED-F9P veya UM980)', short: 'Çift frekans', part: 'f9p_solo', sigma: '~1 m', setupMin: [0, 0], siteParts: [], chain: ['GPS alıcısı'],
    why: 'Sahada kurulum yok; anten biraz daha büyük ve pahalı.' },
  rtk: { name: 'RTK: uçaktaki alıcıya sahada kurduğumuz baz istasyonundan telsizle düzeltme gönderilir', short: 'RTK + baz', part: 'f9p', sigma: '~2 cm (baza göre)', setupMin: [5, 15],
    siteParts: ['baz GNSS alıcısı', 'baz anteni', 'tripod', 'düzeltme telsizi', 'baz için güç/batarya'], chain: ['GPS alıcısı', 'baz istasyonu (konumunu ölçmüş)', 'düzeltme telsiz bağlantısı'],
    why: 'Ek alıcı, anten, tripod ve telsiz: her biri ayrı bir hata yüzeyi. Baz istasyonu 45 dakikanın içinde kurulup ölçüm yapmalı; ekipman ABD\'ye taşınmalı, telsiz FCC kurallarına uymalı.' },
};

export interface ProcOpt { name: string; short: string; where: string; method: EvalMethod; pess?: EvalMethod; chain: string[]; why: string }
const BASE_CHAIN = ['kamera', 'fotoğraf–GPS zaman eşlemesi', 'Jetson kayıt ve mozaik yazılımı'];
export const PROC_OPTS: Record<P, ProcOpt> = {
  canli: { name: 'Canlı GPS mozaiğinde her fotoğraf, GPS konumu ve IMU açısıyla düz kabul edilen zemine yerleştirilir.', short: 'Canlı GPS mozaiği', where: 'Jetson, uçarken', method: 'gps', chain: BASE_CHAIN,
    why: 'Eşleştirmeye bağlı değil; dikişler GPS hatası kadar kırık. Zemini düz kabul eder.' },
  canli_dem: { name: 'Canlı mozaik ve hazır arazi yükseklik modelinde fotoğraflar, düz zemin yerine önceden indirilen arazi yüzeyine yerleştirilir.', short: 'Canlı mozaik + yükseklik modeli', where: 'Jetson, uçarken', method: 'gps_dem',
    chain: [...BASE_CHAIN, 'önceden indirilen yükseklik modeli'], why: 'Tepeleri ve eğimi düzeltir; ağaç ve binaları düzeltmez. Sahanın yükseklik modelinin uçuştan önce elimizde olması gerekir. Saha belli olunca indirilebilir: ABD\'nin büyük kısmı için 1 m çözünürlüklü lidar verisi (USGS 3DEP), dünyanın her yeri için 30 m çözünürlüklü Copernicus verisi ücretsizdir. Model yoksa bu seçenek düz zemin kabulüyle çalışan canlı GPS mozaiğine döner. Düz bir sahada iki seçenek arasındaki fark küçüktür.' },
  toplu: { name: 'İki boyutlu toplu hizalamada mozaik, komşu fotoğrafların ortak noktalarıyla düzeltilir.', short: 'İki boyutlu toplu hizalama', where: 'Jetson, tarama biter bitmez', method: 'toplu',
    chain: [...BASE_CHAIN, 'fotoğraf eşleştirme'], why: 'Dikişleri kapatır ama harita çarpılabilir. Eşleşme bulunamazsa GPS mozaiğine geri düşer.' },
  sfm_jetson: { name: 'Fotogrametri yazılımı uçaktaki Jetson\'da çalışır. OpenDroneMap gibi ücretsiz bir yazılım, aynı kameranın fotoğraflarından önce arazinin üç boyutlu yüzeyini, sonra dikişsiz ortofotoyu çıkarır; ek sensör gerekmez.', short: 'Fotogrametri yazılımı Jetson\'da', where: 'Jetson, uçuşun geri kalanında', method: 'sfm_dsm', pess: 'sfm_duz',
    chain: [...BASE_CHAIN, 'fotoğraf eşleştirme', 'fotogrametri yazılımının modeli kurması'], why: 'Uçak başka görevleri yaparken işleyebilir; dokusuz zeminde (çimen, tarla) model kurulamayabilir.' },
  sfm_yer: { name: 'Aynı fotogrametri yazılımı yerde, GPU\'lu bir dizüstünde çalışır. Fotoğraflar inişten sonra dizüstüne aktarılır; kamera aynıdır, ek sensör gerekmez.', short: 'Fotogrametri yazılımı dizüstünde', where: 'Yer istasyonu, inişten sonra', method: 'sfm_dsm', pess: 'sfm_duz',
    chain: [...BASE_CHAIN, 'fotoğraf eşleştirme', 'fotogrametri yazılımının modeli kurması', 'dizüstüne aktarım', 'dizüstü bilgisayar'], why: 'Jetson\'dan hızlı ama ancak inişten sonra başlar; aktarım adımı ekler.' },
};

/** Ölçütler: hepsinde düşük değer iyi. Kaynak: ölçüldü (uçuşlardan), sayım (listeden sayılır), katalog (fiyat), tahmin (ölçülmedi). */
export interface Criterion { id: string; name: string; rule: string; unit: string; source: 'ölçüldü' | 'sayım' | 'katalog' | 'tahmin'; log?: boolean; help: string }
export const CRITERIA: Criterion[] = [
  { id: 'seam', name: 'Dikiş hatası', rule: 'Kural 3.5.2: dikiş', unit: 'cm', source: 'ölçüldü', log: true, help: 'Aynı yer iki fotoğrafta haritada kaç cm ayrı düşüyor; uçuşların ortalaması.' },
  { id: 'warp', name: 'Çarpılma', rule: 'Kural 3.5.2: izdüşüm doğruluğu', unit: 'm', source: 'ölçüldü', log: true, help: 'Haritaya en iyi oturan döndürme, ölçek ve kaydırma çıkarıldıktan sonra kalan yer hatası: haritanın şekli ne kadar bozuk.' },
  { id: 'time', name: '45 dakikadan yediği süre', rule: 'Kural 3.1.1', unit: 'dk', source: 'tahmin', help: 'Tarama bittikten sonra haritanın hazır olmasına kadar geçen süre + sahada baz istasyonu kurulumu.' },
  { id: 'site', name: 'Sahada kurulan ek parça', rule: 'Kural 3.1.1 ve 3.3', unit: 'adet', source: 'sayım', help: 'Uçağın ve yer istasyonunun dışında, süre başladıktan sonra kurulması gereken parçalar.' },
  { id: 'chain', name: 'Çalışması şart olan parça', rule: 'Harita çıkmazsa 0 puan', unit: 'adet', source: 'sayım', help: 'Haritanın çıkması için hepsi çalışmak zorunda olan parça ve adımlar; her biri bir arıza noktası.' },
  { id: 'cost', name: 'Maliyet', rule: '—', unit: 'TL', source: 'katalog', help: 'GPS ile ilgili parçaların fiyatı (bilgisayar herkes için aynı).' },
];
/** Normalleştirme: bütün sistemlerin içinde en iyi 10, en kötü 0; arası doğrusal (dikiş ve çarpılmada logaritmik: her 10 kat eşit sayılır). Eşik veya puan tablosu yok. */
export function normalize(vals: number[], log = false) {
  const f = (v: number) => (log ? Math.log(Math.max(v, 1e-4)) : v);
  const xs = vals.map(f), lo = Math.min(...xs), hi = Math.max(...xs);
  return xs.map((x) => (hi - lo < 1e-9 ? 10 : 10 * (hi - x) / (hi - lo)));
}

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
