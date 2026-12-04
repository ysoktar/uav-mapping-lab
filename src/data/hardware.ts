// Donanım kataloğu. Fiyat kaynakları iki türlüdür:
//  - 'satici': satıcı ürün sayfasından alınmış KDV dahil TL fiyatı (tarih ve bağlantıyla)
//  - 'tahmin': kaba USD aralığı; kur ile TL'ye çevrilir. Satın alma öncesi mutlaka doğrulanmalı.
// Ağırlık ve güç değerleri yaklaşıktır (üretici belgeleri / tipik kullanım); doğrulanması gerekir.

export type Slot = 'kamera' | 'gimbal' | 'imu' | 'gnss' | 'bilgisayar' | 'fc' | 'lidar' | 'mesafe' | 'depolama';

export const SLOTS: { id: Slot; name: string; optional: boolean }[] = [
  { id: 'kamera', name: 'Kamera', optional: false },
  { id: 'gimbal', name: 'Gimbal / montaj', optional: false },
  { id: 'imu', name: 'IMU', optional: false },
  { id: 'gnss', name: 'GPS (GNSS)', optional: false },
  { id: 'bilgisayar', name: 'İşlem bilgisayarı', optional: false },
  { id: 'fc', name: 'Uçuş kontrolcüsü', optional: false },
  { id: 'lidar', name: 'Üç boyutlu LiDAR', optional: true },
  { id: 'mesafe', name: 'İrtifa / mesafe sensörü', optional: true },
  { id: 'depolama', name: 'Depolama', optional: false },
];

export interface Price {
  kind: 'satici' | 'tahmin' | 'yok';
  tl?: number;            // satici
  usd?: [number, number]; // tahmin
  seller?: string;
  url?: string;
  date?: string;
  stock?: string;
  note?: string;
}

export interface SimProfile {
  width?: number; aspect?: number; hfov?: number; rollingShutter?: boolean; noiseSigma?: number;
  mount?: 'gimbal' | 'sabit' | 'sabit_titresim'; gimbalResidualDeg?: number;
  imuSigmaDeg?: number; gnssSigma?: number;
}

export interface Part {
  id: string;
  slot: Slot;
  name: string;
  specs: string;          // haritalamayı etkileyen teknik özellikler
  weightG: number;        // yaklaşık
  powerW: number;         // tipik
  prices: Price[];
  sim?: SimProfile;
  px?: number;            // kameralar: gerçek yatay çözünürlük
  needs?: string[];       // uyumluluk notları
  /** GPS parçaları: deneylerdeki hangi GPS türüne karşılık geldiği */
  grade?: 'rtk' | 'cift' | 'siradan';
}

const T = (usd: [number, number], note?: string): Price => ({ kind: 'tahmin', usd, note });
const D = '2 Aralık 2026';

export const PARTS: Part[] = [
  // ---- kameralar ----
  { id: 'rpi_hq', slot: 'kamera', px: 4056, name: 'Raspberry Pi HQ Camera (IMX477)', specs: '12,3 MP (4056×3040), rolling shutter, 1/2.3" sensör, C/CS lens (6 mm lens ile ~55° yatay)', weightG: 80, powerW: 1.0,
    prices: [{ kind: 'satici', tl: 3656.62, seller: 'Robotistan', date: D, stock: 'Stokta görünmüyor', url: 'https://www.robotistan.com/' }],
    sim: { width: 1600, aspect: 0.75, hfov: 55, rollingShutter: true, noiseSigma: 3 }, needs: ['CSI-2 (Pi 5 / Jetson taşıyıcı kart)', 'Lens ayrıca alınır'] },
  { id: 'rpi_gs', slot: 'kamera', px: 1456, name: 'Raspberry Pi Global Shutter Camera (IMX296)', specs: '1,6 MP (1456×1088), global shutter, 1/2.9" sensör, C/CS lens', weightG: 75, powerW: 1.0,
    prices: [{ kind: 'satici', tl: 3657.90, seller: 'Robotistan', date: D, stock: 'Stokta görünmüyor', url: 'https://www.robotistan.com/' }],
    sim: { width: 1456, aspect: 0.75, hfov: 60, rollingShutter: false, noiseSigma: 4 }, needs: ['CSI-2', 'Lens ayrıca alınır'] },
  { id: 'rpi_cam3', slot: 'kamera', px: 4608, name: 'Raspberry Pi Camera Module 3 (IMX708)', specs: '11,9 MP (4608×2592), rolling shutter, otomatik odak, 66° yatay (standart)', weightG: 4, powerW: 0.8,
    prices: [T([25, 35])], sim: { width: 1600, aspect: 0.5625, hfov: 66, rollingShutter: true, noiseSigma: 4 }, needs: ['CSI-2'] },
  { id: 'ov9281', slot: 'kamera', px: 1280, name: 'OV9281 global shutter (mono, 1 MP)', specs: '1280×800, global shutter, monokrom, yüksek FPS (navigasyon kamerası)', weightG: 15, powerW: 0.6,
    prices: [T([40, 70])], sim: { width: 1280, aspect: 0.625, hfov: 70, rollingShutter: false, noiseSigma: 3 }, needs: ['CSI-2 veya USB'] },
  { id: 'imx264', slot: 'kamera', px: 2448, name: 'Endüstriyel global shutter (IMX264, 5 MP, USB3)', specs: '2448×2048, global shutter, harici tetik girişi', weightG: 90, powerW: 2.5,
    prices: [T([400, 900])], sim: { width: 1600, aspect: 0.84, hfov: 60, rollingShutter: false, noiseSigma: 2 }, needs: ['USB3', 'Harici tetik için FC bağlantısı'] },
  { id: 'zedx_mini', slot: 'kamera', px: 1920, name: 'Stereolabs ZED X Mini (stereo)', specs: '2×1920×1200, global shutter, dahili IMU, GMSL2', weightG: 150, powerW: 4,
    prices: [T([450, 700])], sim: { width: 1600, aspect: 0.625, hfov: 90, rollingShutter: false, noiseSigma: 3 }, needs: ['GMSL2 yakalama kartı + Jetson'] },
  { id: 'oakd_lite', slot: 'kamera', px: 4208, name: 'Luxonis OAK-D Lite', specs: '13 MP renkli (rolling) + stereo mono (global), kamera üzerinde işleme', weightG: 61, powerW: 3,
    prices: [T([150, 200])], sim: { width: 1600, aspect: 0.75, hfov: 69, rollingShutter: true, noiseSigma: 4 }, needs: ['USB3'] },
  { id: 'd455', slot: 'kamera', px: 1280, name: 'Intel RealSense D455', specs: 'Stereo derinlik + 1280×800 global shutter RGB, dahili IMU', weightG: 390, powerW: 3.5,
    prices: [T([400, 500])], sim: { width: 1280, aspect: 0.625, hfov: 90, rollingShutter: false, noiseSigma: 3 }, needs: ['USB3'] },

  // ---- gimbal ----
  { id: 'sabit', slot: 'gimbal', name: 'Sabit montaj (sönümleyicili)', specs: 'Kamera gövdeye sabit; IMU-kamera dönüşümü sabit kalır', weightG: 20, powerW: 0,
    prices: [T([10, 30], 'Titreşim sönümleyici')], sim: { mount: 'sabit' } },
  { id: 'sabit_yok', slot: 'gimbal', name: 'Sabit montaj (sönümleyicisiz)', specs: 'Motor titreşimi doğrudan kameraya geçer', weightG: 10, powerW: 0,
    prices: [T([0, 5])], sim: { mount: 'sabit_titresim' } },
  { id: 'g2', slot: 'gimbal', name: '2 eksenli gimbal (açı telemetrili)', specs: 'Pitch/roll stabilizasyonu; yaw gövdeyi izler', weightG: 150, powerW: 3,
    prices: [T([80, 200])], sim: { mount: 'gimbal', gimbalResidualDeg: 0.5 } },
  { id: 'g3', slot: 'gimbal', name: '3 eksenli gimbal (açı telemetrili)', specs: 'Tam stabilizasyon; ağırlık ve güç ekler', weightG: 300, powerW: 5,
    prices: [T([150, 500])], sim: { mount: 'gimbal', gimbalResidualDeg: 0.2 } },

  // ---- IMU ----
  { id: 'fc_imu', slot: 'imu', name: 'Uçuş kontrolcüsü dahili IMU', specs: 'ICM-42688-P / BMI088 sınıfı, ek maliyet yok; kameraya göre konumu sabit değil olabilir', weightG: 0, powerW: 0,
    prices: [{ kind: 'tahmin', usd: [0, 0], note: 'FC fiyatına dahil' }], sim: { imuSigmaDeg: 1.5 } },
  { id: 'bmi088', slot: 'imu', name: 'Kameraya bağlı BMI088 kartı', specs: 'Titreşime dayanıklı MEMS; kamera ile birlikte hareket eder (VIO için)', weightG: 5, powerW: 0.1,
    prices: [T([15, 40])], sim: { imuSigmaDeg: 1.0 } },
  { id: 'adis16470', slot: 'imu', name: 'ADIS16470', specs: 'Endüstriyel MEMS, fabrika kalibrasyonlu, düşük bias kararsızlığı', weightG: 16, powerW: 0.3,
    prices: [T([300, 600])], sim: { imuSigmaDeg: 0.4 } },
  { id: 'vn100', slot: 'imu', name: 'VectorNav VN-100 (AHRS)', specs: 'Kalibre edilmiş AHRS, yönelim çıktısı', weightG: 15, powerW: 0.3,
    prices: [T([800, 1500])], sim: { imuSigmaDeg: 0.25 } },

  // ---- GNSS ----
  { id: 'm10', slot: 'gnss', name: 'u-blox M10 tabanlı GNSS + pusula', specs: 'Standart GNSS, tipik yatay hata birkaç metre', weightG: 30, powerW: 0.3,
    prices: [T([25, 60])], sim: { gnssSigma: 2.5 }, grade: 'siradan' },
  { id: 'f9p_solo', slot: 'gnss', name: 'Çift frekanslı GNSS, düzeltmesiz (ör. ZED-F9P / UM980 tek başına)', specs: 'İki frekans bandını birden alan alıcı, baz istasyonu yok; tipik yatay hata ~1 m. Sahada kurulum gerektirmez', weightG: 50, powerW: 0.7,
    prices: [T([150, 300], 'Yalnızca rover')], sim: { gnssSigma: 1.0 }, grade: 'cift' },
  { id: 'f9p', slot: 'gnss', name: 'u-blox ZED-F9P RTK (rover + baz)', specs: 'RTK fix ile santimetre düzeyi konum (açık gökyüzü, düzeltme bağlantısı gerekli)', weightG: 60, powerW: 0.7,
    prices: [T([400, 700], 'Rover + baz istasyonu çifti')], sim: { gnssSigma: 0.05 }, grade: 'rtk', needs: ['Baz istasyonu veya NTRIP', 'Telemetri bağlantısı'] },
  { id: 'um980', slot: 'gnss', name: 'Unicore UM980 RTK', specs: 'Çok bantlı RTK, F9P alternatifi', weightG: 50, powerW: 0.8,
    prices: [T([300, 600], 'Rover + baz')], sim: { gnssSigma: 0.05 }, grade: 'rtk', needs: ['Baz istasyonu veya NTRIP'] },
  { id: 'here4', slot: 'gnss', name: 'CubePilot Here4 (RTK destekli)', specs: 'F9P tabanlı, DroneCAN', weightG: 50, powerW: 0.7,
    prices: [T([250, 350], 'Yalnızca rover')], sim: { gnssSigma: 0.05 }, grade: 'rtk', needs: ['RTK için baz/NTRIP'] },

  // ---- bilgisayar ----
  { id: 'yer', slot: 'bilgisayar', name: 'Yer istasyonunda / uçuş sonrası işleme', specs: 'İHA üzerinde işleme yok; görüntüler kaydedilir', weightG: 0, powerW: 0,
    prices: [{ kind: 'tahmin', usd: [0, 0], note: 'Mevcut bilgisayar' }] },
  { id: 'pi5', slot: 'bilgisayar', name: 'Raspberry Pi 5 8 GB', specs: '4× Cortex-A76, 8 GB; kayıt ve hafif işleme (ORB, LK)', weightG: 60, powerW: 7,
    prices: [{ kind: 'satici', tl: 12411.16, seller: 'Robotistan', date: D, url: 'https://www.robotistan.com/' }] },
  { id: 'orin_nano_s', slot: 'bilgisayar', name: 'Jetson Orin Nano Super Developer Kit', specs: '6× Cortex-A78AE, 8 GB paylaşımlı, 67 TOPS (INT8, teorik), 7–25 W', weightG: 250, powerW: 15,
    prices: [{ kind: 'satici', tl: 38956.13, seller: 'SAMM Market', date: D, stock: 'Stokta görünmüyor', url: 'https://market.samm.com/' }] },
  { id: 'orin_nx16', slot: 'bilgisayar', name: 'Jetson Orin NX 16 GB (Waveshare kit)', specs: '8× Cortex-A78AE, 1024 CUDA çekirdeği, 16 GB paylaşımlı LPDDR5, Super Mode ile 157 TOPS (teorik), 10–40 W', weightG: 280, powerW: 20,
    prices: [
      { kind: 'satici', tl: 87921.60, seller: 'OpenZeka', date: D, stock: '3 adet', url: 'https://openzeka.com/urun/waveshare-jetson-orin-nx-16gb-yapay-zeka-kiti/' },
      { kind: 'satici', tl: 125983.89, seller: 'SAMM (Dual Ethernet, NVMe dahil)', date: D, stock: 'Yok', url: 'https://market.samm.com/waveshare-jetson-orin-nx-16gb-yapay-zeka-kiti' },
    ], needs: ['Taşıyıcı kart ve soğutma kitlere göre farklı', '16 GB CPU+GPU arasında paylaşımlı; ayrı VRAM yok'] },

  // ---- FC ----
  { id: 'mevcut_fc', slot: 'fc', name: 'Mevcut uçuş kontrolcüsü', specs: 'Takımda mevcut', weightG: 0, powerW: 0, prices: [{ kind: 'tahmin', usd: [0, 0] }] },
  { id: 'px6c', slot: 'fc', name: 'Holybro Pixhawk 6C', specs: 'PX4/ArduPilot, kamera tetik ve capture feedback desteği', weightG: 60, powerW: 1.5, prices: [T([200, 260])] },
  { id: 'px6x', slot: 'fc', name: 'Holybro Pixhawk 6X', specs: 'Üçlü yedekli IMU, titreşim izolasyonlu', weightG: 80, powerW: 2, prices: [T([350, 480])] },
  { id: 'cube', slot: 'fc', name: 'CubePilot Cube Orange+', specs: 'Isıtmalı, izolasyonlu IMU', weightG: 75, powerW: 2, prices: [T([350, 500])] },

  // ---- LiDAR ----
  { id: 'lidar_yok', slot: 'lidar', name: 'Yok', specs: '—', weightG: 0, powerW: 0, prices: [{ kind: 'tahmin', usd: [0, 0] }] },
  { id: 'mid360', slot: 'lidar', name: 'Livox Mid-360', specs: '360°×59° FOV, dahili IMU, ~40 m (%10 yansıtma)', weightG: 265, powerW: 6.5, prices: [T([750, 1000])], needs: ['Ethernet', 'Companion computer'] },
  { id: 'avia', slot: 'lidar', name: 'Livox Avia', specs: '70°×77° FOV, uzun menzil, haritalama odaklı', weightG: 498, powerW: 9, prices: [T([1500, 2200])], needs: ['Ethernet', 'Companion computer'] },
  { id: 'os1', slot: 'lidar', name: 'Ouster OS1', specs: '32–128 kanal, yüksek doğruluk', weightG: 450, powerW: 15, prices: [T([6000, 12000])], needs: ['Ethernet', 'Companion computer'] },

  // ---- mesafe ----
  { id: 'mesafe_yok', slot: 'mesafe', name: 'Yok', specs: '—', weightG: 0, powerW: 0, prices: [{ kind: 'tahmin', usd: [0, 0] }] },
  { id: 'tf_luna', slot: 'mesafe', name: 'Benewake TF-Luna / TF02-Pro', specs: '8–40 m menzil, düşük maliyet', weightG: 10, powerW: 0.5, prices: [T([25, 80])] },
  { id: 'sf11c', slot: 'mesafe', name: 'LightWare SF11/C', specs: '~120 m menzil, irtifa tutma', weightG: 35, powerW: 1, prices: [T([250, 350])] },

  // ---- depolama ----
  { id: 'microsd', slot: 'depolama', name: 'Yüksek hızlı microSD (128 GB, sürekli 30 MB/s yazabilen)', specs: 'Kayıt hızı fotoğraf modunda yeterli; video/yoğun kayıtta darboğaz olabilir', weightG: 1, powerW: 0.2, prices: [T([15, 30])] },
  { id: 'nvme', slot: 'depolama', name: 'NVMe SSD 256–512 GB', specs: 'Yüksek yazma hızı; Jetson / Pi 5 HAT ile', weightG: 8, powerW: 2.5, prices: [T([30, 70])], needs: ['M.2 yuvası veya HAT'] },
];

export interface Package { id: string; name: string; desc: string; parts: Partial<Record<Slot, string>>; }

export const PACKAGES: Package[] = [
  { id: 'A', name: 'A · Minimum haritalama', desc: 'Yüksek çözünürlüklü RGB + mevcut FC + GNSS + kayıt. Uçuş sonrası ODM.',
    parts: { kamera: 'rpi_hq', gimbal: 'sabit', imu: 'fc_imu', gnss: 'm10', bilgisayar: 'pi5', fc: 'mevcut_fc', lidar: 'lidar_yok', mesafe: 'mesafe_yok', depolama: 'microsd' } },
  { id: 'B', name: 'B · Hassas fotogrametri', desc: 'Yüksek çözünürlüklü kamera + RTK + donanımsal tetik + 2 eksenli gimbal.',
    parts: { kamera: 'rpi_hq', gimbal: 'g2', imu: 'fc_imu', gnss: 'f9p', bilgisayar: 'pi5', fc: 'px6c', lidar: 'lidar_yok', mesafe: 'tf_luna', depolama: 'nvme' } },
  { id: 'C', name: 'C · Gerçek zamanlı görsel haritalama', desc: 'Global shutter + kameraya bağlı IMU + Jetson Orin NX 16 GB.',
    parts: { kamera: 'rpi_gs', gimbal: 'sabit', imu: 'bmi088', gnss: 'm10', bilgisayar: 'orin_nx16', fc: 'px6c', lidar: 'lidar_yok', mesafe: 'tf_luna', depolama: 'nvme' } },
  { id: 'D', name: 'D · Çok sensörlü', desc: 'Üç boyutlu LiDAR + RGB + IMU + RTK + Jetson.',
    parts: { kamera: 'rpi_hq', gimbal: 'sabit', imu: 'adis16470', gnss: 'f9p', bilgisayar: 'orin_nx16', fc: 'px6x', lidar: 'mid360', mesafe: 'sf11c', depolama: 'nvme' } },
  { id: 'E', name: 'E · Yarışma (RTK\'sız)', desc: 'Sahada baz istasyonu kurmadan: çift frekanslı GPS + 12 MP kamera gimbalde + Jetson Orin Nano. Harita uçuştan sonra toplu hizalamayla.',
    parts: { kamera: 'rpi_hq', gimbal: 'g2', imu: 'fc_imu', gnss: 'f9p_solo', bilgisayar: 'orin_nano_s', fc: 'px6c', lidar: 'lidar_yok', mesafe: 'tf_luna', depolama: 'nvme' } },
];

export const partById = (id: string) => PARTS.find((p) => p.id === id);

/** TL aralığı. Satıcı fiyatı birden fazlaysa en düşük ve en yüksek alınır. */
export function priceRange(p: Part, usdTry: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const pr of p.prices) {
    if (pr.kind === 'satici' && pr.tl != null) { lo = Math.min(lo, pr.tl); hi = Math.max(hi, pr.tl); }
    else if (pr.kind === 'tahmin' && pr.usd) { lo = Math.min(lo, pr.usd[0] * usdTry); hi = Math.max(hi, pr.usd[1] * usdTry); }
  }
  return Number.isFinite(lo) ? [lo, hi] : [0, 0];
}

export function priceKind(p: Part): 'satici' | 'tahmin' | 'karisik' {
  const k = new Set(p.prices.filter((x) => !(x.kind === 'tahmin' && x.usd && x.usd[1] === 0)).map((x) => x.kind));
  if (k.size === 0) return 'satici';
  if (k.size > 1) return 'karisik';
  return k.has('satici') ? 'satici' : 'tahmin';
}
