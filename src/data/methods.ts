// Yöntem kataloğu. "durum" alanı literatür bilgisini kendi deney sonuçlarımızdan ayırır.
export type Status = 'tarayicida' | 'planlandi_web' | 'yerel' | 'arastirildi';
export type Cost = 'Düşük' | 'Düşük-orta' | 'Orta' | 'Orta-yüksek' | 'Yüksek' | 'Çok yüksek';

export interface Method {
  name: string;
  family: string;
  type: string;
  sensors: string;
  output: string;
  runtime: string;      // WASM / WebGPU / Native
  cost: Cost;           // hesaplama maliyeti sınıfı (sayısal benchmark değil)
  jetson: string;       // Jetson'da hedef kullanım
  status: Status;
  note?: string;
  url?: string;
}

export const FAMILIES = [
  'Öznitelik / eşleştirme',
  '2B haritalandırma',
  'Fotogrametri (SfM/MVS)',
  'Öğrenilmiş 3B / derinlik',
  'Görsel ve görsel-ataletsel SLAM',
  'LiDAR ve diğer sensörler',
];

const F = FAMILIES;
export const METHODS: Method[] = [
  // 1.1 öznitelik / eşleştirme
  { name: 'Harris', family: F[0], type: 'Klasik', sensors: 'Kamera', output: 'Köşeler', runtime: 'WASM', cost: 'Düşük', jetson: 'Canlı', status: 'arastirildi', note: 'Yalnızca tespit; tanımlayıcı yok.' },
  { name: 'FAST', family: F[0], type: 'Klasik', sensors: 'Kamera', output: 'Köşeler', runtime: 'WASM', cost: 'Düşük', jetson: 'Canlı', status: 'arastirildi', note: 'ORB içinde kullanılıyor.' },
  { name: 'ORB', family: F[0], type: 'Klasik', sensors: 'Kamera', output: 'Öznitelik + ikili tanımlayıcı', runtime: 'WASM', cost: 'Düşük', jetson: 'Canlı', status: 'tarayicida', url: 'https://docs.opencv.org/4.x/d1/d89/tutorial_py_orb.html' },
  { name: 'AKAZE', family: F[0], type: 'Klasik', sensors: 'Kamera', output: 'Öznitelik + ikili tanımlayıcı', runtime: 'WASM', cost: 'Orta', jetson: 'Canlı / seyreltilmiş kareler', status: 'tarayicida' },
  { name: 'BRISK', family: F[0], type: 'Klasik', sensors: 'Kamera', output: 'Öznitelik + ikili tanımlayıcı', runtime: 'WASM', cost: 'Düşük-orta', jetson: 'Canlı', status: 'tarayicida' },
  { name: 'KAZE', family: F[0], type: 'Klasik', sensors: 'Kamera', output: 'Öznitelik + kayan nokta tanımlayıcı', runtime: 'WASM', cost: 'Orta-yüksek', jetson: 'Seyreltilmiş kareler', status: 'tarayicida' },
  { name: 'SIFT', family: F[0], type: 'Klasik', sensors: 'Kamera', output: 'Öznitelik + kayan nokta tanımlayıcı', runtime: 'WASM*', cost: 'Orta', jetson: 'Canlı / seyreltilmiş kareler', status: 'planlandi_web', note: 'Hazır opencv.js paketinde yok; özel Emscripten derlemesi gerekiyor. Şimdilik en yakın karşılık KAZE.' },
  { name: 'SURF', family: F[0], type: 'Klasik', sensors: 'Kamera', output: 'Öznitelik', runtime: 'Native', cost: 'Orta', jetson: '—', status: 'arastirildi', note: 'opencv_contrib (nonfree); lisans nedeniyle önerilmiyor.' },
  { name: 'Lucas–Kanade', family: F[0], type: 'Optik akış', sensors: 'Kamera', output: 'Nokta takibi', runtime: 'WASM', cost: 'Düşük', jetson: 'Canlı', status: 'tarayicida' },
  { name: 'XFeat', family: F[0], type: 'Derin öğrenme', sensors: 'Kamera', output: 'Öznitelik + eşleştirme', runtime: 'ONNX / WebGPU', cost: 'Düşük-orta', jetson: 'Canlı', status: 'planlandi_web', url: 'https://github.com/verlab/accelerated_features' },
  { name: 'SuperPoint', family: F[0], type: 'Derin öğrenme', sensors: 'Kamera', output: 'Öznitelik + tanımlayıcı', runtime: 'ONNX / WebGPU', cost: 'Orta', jetson: 'TensorRT ile test', status: 'planlandi_web', note: 'Ağırlık lisansı ticari olmayan kullanım içeriyor.' },
  { name: 'DISK', family: F[0], type: 'Derin öğrenme', sensors: 'Kamera', output: 'Öznitelik', runtime: 'ONNX', cost: 'Orta', jetson: 'TensorRT ile test', status: 'arastirildi' },
  { name: 'ALIKED', family: F[0], type: 'Derin öğrenme', sensors: 'Kamera', output: 'Öznitelik', runtime: 'ONNX', cost: 'Orta', jetson: 'TensorRT ile test', status: 'arastirildi' },
  { name: 'SuperGlue', family: F[0], type: 'Derin öğrenme', sensors: 'Kamera', output: 'Eşleştirme', runtime: 'Native GPU', cost: 'Yüksek', jetson: 'Seçilmiş kareler', status: 'arastirildi' },
  { name: 'LightGlue', family: F[0], type: 'Derin öğrenme', sensors: 'Kamera', output: 'Eşleştirme', runtime: 'ONNX / WebGPU', cost: 'Orta-yüksek', jetson: 'TensorRT ile test', status: 'planlandi_web', url: 'https://github.com/cvg/LightGlue', note: 'ONNX dönüşümü: LightGlue-ONNX projesi.' },
  { name: 'LoFTR / EfficientLoFTR', family: F[0], type: 'Transformer', sensors: 'Kamera', output: 'Detektörsüz yoğun eşleştirme', runtime: 'ONNX (zor)', cost: 'Yüksek', jetson: 'Seçilmiş kareler', status: 'arastirildi' },
  { name: 'RoMa / DKM', family: F[0], type: 'Derin öğrenme', sensors: 'Kamera', output: 'Yoğun eşleştirme', runtime: 'Native GPU', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'arastirildi' },
  { name: 'RAFT', family: F[0], type: 'Derin öğrenme', sensors: 'Kamera', output: 'Yoğun optik akış', runtime: 'Native GPU', cost: 'Yüksek', jetson: 'Seçilmiş kareler', status: 'arastirildi' },

  // 1.2 2B
  { name: 'Homografi tabanlı mozaik', family: F[1], type: 'Geometrik', sensors: 'Kamera', output: '2B mozaik', runtime: 'WASM', cost: 'Düşük-orta', jetson: 'Canlı', status: 'tarayicida', note: 'Düzlemsel sahne varsayımı; yükseklik farkları hata üretir.' },
  { name: 'Optik akış mozaikleme', family: F[1], type: 'Geometrik', sensors: 'Kamera', output: '2B mozaik', runtime: 'WASM', cost: 'Düşük', jetson: 'Canlı', status: 'tarayicida', note: 'Zamanla hata birikir.' },
  { name: 'Doğrudan görüntü hizalama (ECC)', family: F[1], type: 'Doğrudan', sensors: 'Kamera', output: '2B mozaik', runtime: 'WASM', cost: 'Orta', jetson: 'Canlı', status: 'arastirildi', note: 'Işık değişimlerine duyarlı.' },
  { name: 'GNSS/IMU projeksiyonu', family: F[1], type: 'Sensör', sensors: 'GNSS + IMU (+gimbal açısı)', output: 'Kaba georeferanslı mozaik', runtime: 'JS', cost: 'Düşük', jetson: 'Canlı', status: 'tarayicida' },
  { name: 'Görsel + GNSS/IMU füzyonu', family: F[1], type: 'Füzyon', sensors: 'Kamera + GNSS + IMU', output: 'Georeferanslı mozaik', runtime: 'WASM', cost: 'Düşük-orta', jetson: 'Canlı', status: 'tarayicida', note: 'Basit tamamlayıcı filtre; gerçek sistemde EKF/faktör grafı.' },
  { name: 'Ortorektifikasyon (ODM)', family: F[1], type: 'Fotogrametri', sensors: 'Kamera (+GNSS)', output: 'Ortomozaik', runtime: 'Native', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'yerel', url: 'https://github.com/OpenDroneMap/ODM' },
  { name: 'Occupancy grid', family: F[1], type: 'Olasılıksal', sensors: 'LiDAR / derinlik', output: 'Dolu-boş ızgara', runtime: 'JS', cost: 'Düşük', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'Semantik haritalama', family: F[1], type: 'Derin öğrenme', sensors: 'Kamera', output: 'Sınıf haritası', runtime: 'ONNX / WebGPU', cost: 'Orta-yüksek', jetson: 'TensorRT ile test', status: 'arastirildi' },

  // 1.3 fotogrametri
  { name: 'OpenDroneMap', family: F[2], type: 'SfM + MVS', sensors: 'Kamera (+GNSS/GCP)', output: 'Ortomozaik, DSM/DTM, nokta bulutu, mesh', runtime: 'Native (Docker)', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'yerel', url: 'https://github.com/OpenDroneMap/ODM' },
  { name: 'COLMAP', family: F[2], type: 'Incremental/Global SfM + MVS', sensors: 'Kamera', output: 'Kamera pozları, seyrek/yoğun nokta bulutu', runtime: 'Native (CUDA)', cost: 'Yüksek', jetson: 'Uçuş sonrası', status: 'yerel', url: 'https://github.com/colmap/colmap' },
  { name: 'OpenSfM', family: F[2], type: 'SfM', sensors: 'Kamera (+GNSS)', output: 'Pozlar, nokta bulutu', runtime: 'Native/Python', cost: 'Yüksek', jetson: 'Uçuş sonrası', status: 'arastirildi' },
  { name: 'Meshroom / AliceVision', family: F[2], type: 'SfM + MVS', sensors: 'Kamera', output: 'Dokulu mesh', runtime: 'Native (CUDA)', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'arastirildi' },
  { name: 'OpenMVG + OpenMVS', family: F[2], type: 'SfM + MVS', sensors: 'Kamera', output: 'Nokta bulutu, mesh', runtime: 'Native', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'arastirildi' },
  { name: 'MicMac', family: F[2], type: 'Fotogrametri', sensors: 'Kamera', output: 'DSM, ortomozaik', runtime: 'Native', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'arastirildi' },
  { name: 'Agisoft Metashape / Pix4D', family: F[2], type: 'Ticari', sensors: 'Kamera (+RTK/GCP)', output: 'Tam fotogrametri çıktıları', runtime: 'Native', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'arastirildi', note: 'Lisans ücretli.' },
  { name: 'Küçük ölçekli SfM (WASM portu)', family: F[2], type: 'SfM', sensors: 'Kamera', output: 'Seyrek nokta bulutu', runtime: 'WASM (özel)', cost: 'Orta', jetson: 'Seçilmiş kareler', status: 'planlandi_web' },

  // 1.4 öğrenilmiş 3B
  { name: 'Depth Anything V2', family: F[3], type: 'Tek görüntü derinlik', sensors: 'Kamera', output: 'Göreli derinlik', runtime: 'ONNX / WebGPU', cost: 'Orta-yüksek', jetson: 'TensorRT ile test', status: 'planlandi_web', note: 'Ölçeksiz; doğru ölçekli arazi haritası değildir.' },
  { name: 'Metric3D / UniDepth', family: F[3], type: 'Metrik derinlik', sensors: 'Kamera', output: 'Metrik derinlik', runtime: 'Native GPU', cost: 'Yüksek', jetson: 'Seçilmiş kareler', status: 'arastirildi' },
  { name: 'RAFT-Stereo / FoundationStereo', family: F[3], type: 'Stereo', sensors: 'Stereo kamera', output: 'Disparite / derinlik', runtime: 'Native GPU', cost: 'Yüksek', jetson: 'Seçilmiş kareler', status: 'arastirildi' },
  { name: 'MVSNet / CasMVSNet / PatchmatchNet', family: F[3], type: 'Öğrenilmiş MVS', sensors: 'Kamera + pozlar', output: 'Yoğun derinlik', runtime: 'Native GPU', cost: 'Yüksek', jetson: 'Yer istasyonu', status: 'arastirildi' },
  { name: 'DUSt3R', family: F[3], type: 'Öğrenilmiş 3B geometri', sensors: 'Kamera', output: 'Nokta haritaları', runtime: 'Native GPU', cost: 'Çok yüksek', jetson: 'Seçilmiş görüntüler', status: 'yerel', url: 'https://github.com/naver/dust3r' },
  { name: 'MASt3R', family: F[3], type: 'Öğrenilmiş 3B + eşleştirme', sensors: 'Kamera', output: 'Nokta haritaları, eşleşmeler', runtime: 'Native GPU', cost: 'Çok yüksek', jetson: 'Seçilmiş görüntüler', status: 'yerel', url: 'https://github.com/naver/mast3r' },
  { name: 'VGGT', family: F[3], type: 'İleri beslemeli 3B', sensors: 'Kamera', output: 'Kamera parametreleri, derinlik, nokta bulutu', runtime: 'Native GPU', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'yerel', url: 'https://github.com/facebookresearch/vggt' },
  { name: 'NeRF / Instant-NGP', family: F[3], type: 'Sinirsel sahne', sensors: 'Kamera + pozlar', output: 'Yeni görüş sentezi', runtime: 'Native GPU', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'arastirildi' },
  { name: '3D / 2D Gaussian Splatting', family: F[3], type: 'Sinirsel sahne', sensors: 'Kamera + pozlar', output: 'Gauss temsili (görüntüleme tarayıcıda mümkün)', runtime: 'Eğitim: Native GPU', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'arastirildi', note: 'Görsel kalite ≠ ölçüm doğruluğu.' },

  // 1.5 SLAM
  { name: 'ORB-SLAM3', family: F[4], type: 'Öznitelik tabanlı SLAM', sensors: 'Mono/stereo, ops. IMU', output: 'Yörünge, seyrek harita', runtime: 'Native', cost: 'Orta', jetson: 'Canlı', status: 'yerel', url: 'https://github.com/UZ-SLAMLab/ORB_SLAM3', note: 'Aynı sistemde mono ve mono-inertial: IMU katkısını ölçmek için ideal.' },
  { name: 'DSO / LSD-SLAM', family: F[4], type: 'Doğrudan', sensors: 'Mono kamera', output: 'Yörünge, yarı yoğun harita', runtime: 'Native', cost: 'Orta', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'SVO / SVO2', family: F[4], type: 'Yarı doğrudan', sensors: 'Kamera (+IMU)', output: 'Yörünge', runtime: 'Native', cost: 'Düşük-orta', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'VINS-Mono / VINS-Fusion', family: F[4], type: 'Görsel-ataletsel', sensors: 'Kamera + IMU (+GNSS)', output: 'Yörünge', runtime: 'Native (ROS)', cost: 'Orta', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'OpenVINS / OKVIS', family: F[4], type: 'VIO', sensors: 'Kamera + IMU', output: 'Yörünge', runtime: 'Native (ROS)', cost: 'Orta', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'Kimera', family: F[4], type: 'Metrik-semantik', sensors: 'Stereo + IMU', output: 'Mesh, semantik harita', runtime: 'Native (ROS)', cost: 'Orta-yüksek', jetson: 'Canlı (sınırlı)', status: 'arastirildi' },
  { name: 'RTAB-Map', family: F[4], type: 'Graf SLAM', sensors: 'Stereo / RGB-D / LiDAR', output: 'Yoğun harita', runtime: 'Native (ROS)', cost: 'Orta-yüksek', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'DROID-SLAM / DPVO', family: F[4], type: 'Öğrenilmiş SLAM/VO', sensors: 'Kamera', output: 'Yörünge, yoğun derinlik', runtime: 'Native GPU', cost: 'Yüksek', jetson: 'Seçilmiş', status: 'arastirildi' },
  { name: 'MASt3R-SLAM', family: F[4], type: 'Öğrenilmiş 3B SLAM', sensors: 'Kamera', output: 'Yoğun harita', runtime: 'Native GPU', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'arastirildi' },
  { name: 'MonoGS / SplaTAM', family: F[4], type: 'Gaussian Splatting SLAM', sensors: 'Mono / RGB-D', output: 'Gauss haritası', runtime: 'Native GPU', cost: 'Çok yüksek', jetson: 'Yer istasyonu', status: 'arastirildi' },

  // 1.6 LiDAR
  { name: 'ICP / GICP / NDT', family: F[5], type: 'Tarama eşleştirme', sensors: 'LiDAR / nokta bulutu', output: 'Göreli poz', runtime: 'WASM mümkün', cost: 'Orta', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'LOAM / LeGO-LOAM', family: F[5], type: 'LiDAR odometri', sensors: '3B LiDAR', output: 'Yörünge, nokta bulutu', runtime: 'Native (ROS)', cost: 'Orta', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'LIO-SAM', family: F[5], type: 'LiDAR-ataletsel', sensors: 'LiDAR + IMU (+GNSS)', output: 'Yörünge, harita', runtime: 'Native (ROS)', cost: 'Orta-yüksek', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'FAST-LIO2', family: F[5], type: 'LiDAR-ataletsel', sensors: 'LiDAR + IMU', output: 'Yörünge, yoğun nokta bulutu', runtime: 'Native (ROS)', cost: 'Orta-yüksek', jetson: 'Canlı', status: 'yerel', url: 'https://github.com/hku-mars/FAST_LIO' },
  { name: 'R3LIVE / FAST-LIVO2', family: F[5], type: 'LiDAR-görsel-ataletsel', sensors: 'LiDAR + kamera + IMU', output: 'Renkli nokta bulutu', runtime: 'Native (ROS)', cost: 'Yüksek', jetson: 'Canlı (sınırlı)', status: 'yerel', url: 'https://github.com/hku-mars/FAST-LIVO2' },
  { name: 'Cartographer', family: F[5], type: 'Graf SLAM', sensors: '2B/3B LiDAR (+IMU)', output: 'Izgara / nokta haritası', runtime: 'Native (ROS)', cost: 'Orta', jetson: 'Canlı', status: 'arastirildi' },
  { name: 'Radar / Event / Termal / Multispektral', family: F[5], type: 'Özel sensörler', sensors: 'Görev gerektirirse', output: 'Göreve özel', runtime: 'Native', cost: 'Orta-yüksek', jetson: '—', status: 'arastirildi', note: 'Normal RGB haritalama için satın alma gerekmez.' },
];

export const STATUS_LABEL: Record<Status, string> = {
  tarayicida: 'Tarayıcıda çalışıyor',
  planlandi_web: 'WASM/WebGPU planlandı',
  yerel: 'Yerel deney planlandı',
  arastirildi: 'Literatür',
};
