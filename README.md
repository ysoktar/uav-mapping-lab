# UAV Mapping Lab

SUAS 2027 alan haritası için sistem karşılaştırması: hangi GPS, hangi işleme yöntemi (canlı GPS mozaiği, iki boyutlu toplu hizalama, fotogrametri yazılımı). Seçenekler altı açık veri drone uçuşunda ölçülür, sonuçlar ağırlıktan bağımsız ve ayarlanabilir ağırlıklarla yan yana konur. SUAS'ın istediği alanın 2B harita görüntüsüdür; fotogrametrideki yüzey modeli yalnızca bu haritayı dikişsiz yapmak için ara adımdır.

Site: https://ysoktar.github.io/uav-mapping-lab/

| Sayfa | Ne var |
|---|---|
| Karşılaştırma | Ana sayfa: SUAS kurallarından gereksinimler, seçenekler (GPS × işleme = 15 sistem), 6 gerçek uçuşta ölçülen dikiş ve çarpılma, gimbal ve IMU etkisi, ölçümün ne kadar adil olduğu, RTK (öneri: kullanılmasın), ağırlıktan bağımsız sonuçlar ve ayarlanabilir ağırlıklar, rapor için Markdown özet ve CSV indirme |
| Parçalar | Kamera ve uçuş hesabı (yerde piksel, tarama süresi, bulanıklık), parça listesi, fiyatlar, hazır paketler |
| Ölçümler | Uçakta canlı çalışan eşleştiricilerin (ORB, AKAZE, optik akış, SuperPoint) tek uçuşta ayrıntılı kıyaslaması, haritalar, kontrol noktası hataları, simülasyon |
| Deney | Canlı yöntemleri tarayıcıda (OpenCV.js) gerçek uçuşta (Helenenschacht, Sheffield) ya da simülasyonda çalıştırma; canlı haritalama görünümü (uçak, iz, o ana kadar haritalanan kısım); kendi videonuzla deneme |
| Nasıl çalışır | Her yaklaşımın (canlı GPS mozaiği, yükseklik modeli, eşleştirme, toplu hizalama, fotogrametri yazılımı, RTK) çizimli ve gerçek fotoğraflı anlatımı |
| Notlar | SUAS 2027 kuralları ve kaynaklar, sözlük, ölçütler, sınırlar, açık sorular |

## Geliştirme

```bash
npm install
npm run dev
npm run build && npm run bench   # Ölçümler sayfasındaki sonuçları üretir
```

## Yapay zekâ araçları için

Site JavaScript ile çizildiği için içerik makine okunur olarak da yayımlanır: `llms.txt` (amaç, karar akışı, dosyalar),
`ai/catalog.json` (parçalar, paketler, kurallar, yöntem ↔ senaryo eşlemesi; derlemede `vite.config.ts` üretir),
`ai/results.md` ve `ai/summary.json` (ölçüm tablosu; CI'da kıyaslamadan sonra `scripts/ai-summary.mjs` üretir).

## CI

Her push'ta site derlenir ve `bench/scenarios.json` senaryoları çalıştırılır. Her (senaryo, yöntem) için bir girdi özeti tutulur;
yalnızca deney kodu veya senaryosu değişen deneyler yeniden çalışır, gerisi önbellekten gelir. `main` dalı GitHub Pages'e yayımlanır.

## Gerçek veri

`public/data/helenenschacht/`: [OpenDroneMap helenenschacht](https://github.com/OpenDroneMap/odm_data_helenenschacht) (GPL-3.0, Daniel Dobosi).
176 fotoğraf 960 px'e küçültüldü; RTK konumu, gimbal açıları ve yer kontrol noktaları `meta.json` içinde.
Yeniden üretmek için: `python3 scripts/prepare_helenenschacht.py <veri seti klasörü>`

`public/data/sheffield/`: [Sheffield Cross](https://github.com/pierotofy/drone_dataset_sheffield_cross) (kamu malı). Kamera yerleri ve açıları GPS kullanmadan fotogrametri yazılımıyla kurulan modelden (GPS'e oturtulmuş): `scripts/eval/export_lab.py`.

## Ölçüm betikleri (`scripts/eval`)

- `build.py <ad> <fotoğraf klasörü> <iş klasörü>`: 960 px'e küçültme, EXIF, GPS'siz SfM (pycolmap), bağımsız ortak noktalar.
- `evaluate.py <iş klasörü>/<ad> [--seeds 5] [--imu-tilt 0.3] [--out eval.json]`: GPS türü × yöntem için dikiş, çarpılma, şekil, kayma.
- `collect.py <iş klasörü>`: sonuçları `public/data/tradestudy.json`'a toplar (gimbal koşuları dahil).
- `export_lab.py <iş klasörü>/<ad> public/data`: bir uçuşu Deney sayfasına ekler.
Sondaki 10 eğik (45°) fotoğraf haritalamada kullanılmaz (166 fotoğraf).

`seams.json`: dikiş hatasını ölçmek için örtüşen çiftlerde SIFT ile bulunmuş bağımsız ortak noktalar
(`python3 scripts/seams_helenenschacht.py`, OpenCV gerekir). Hiçbir yöntem bu noktaları kullanmaz.

## Kombinasyonlar

3 GPS türü (RTK, çift frekanslı ~1 m, sıradan ~2,5 m) × 6 yöntem (yalnız GPS, GPS + ORB/AKAZE/optik akış/SuperPoint,
uçuş sonrası toplu hizalama) ve GPS'siz 4 yöntem. Her haritada dikiş hatası (SUAS hakeminin gördüğü), şekil hatası
(toptan kayma çıkarılınca) ve konum hatası ölçülür. Yer kontrol noktaları yalnızca ölçüm içindir; yarışmada yoktur.
TEKNOFEST'te (İHA, Sürü İHA) haritalama görevi olmadığı için site onu kapsamaz.

## Derin öğrenme eşleştiricileri

SuperPoint + LightGlue ve DISK + LightGlue, [LightGlue-ONNX](https://github.com/fabio-sim/LightGlue-ONNX) (v0.1.0) modelleriyle
tarayıcıda ONNX Runtime Web (WASM) ile çalışır. Modeller (~100 MB) depoda tutulmaz; `npm run build` sırasında `public/models/` altına indirilir.
SuperPoint ağırlıkları yalnızca ticari olmayan kullanıma açıktır; DISK ve LightGlue Apache-2.0'dır.

## Sınırlar

Simülasyondaki arazi düzdür; gerçek veride haritalar düz zemin varsayar; toplu hizalama 2B'dir (3B arazi ve kamera kalibrasyonu çözen tam bir fotogrametri yazılımı değil); tarayıcı süreleri Jetson sürelerini göstermez, satıcı dışı fiyatlar tahmindir (`src/data/hardware.ts`).

## Çok uçuşlu değerlendirme (Karşılaştırma sayfasının verisi)

`scripts/eval` altındaki Python betikleri (pycolmap, OpenCV) açık drone veri setlerini değerlendirir:

```bash
pip install pycolmap opencv-python-headless numpy exifread pillow
python scripts/eval/build.py <ad> <fotoğraf klasörü> <iş klasörü>   # küçült, GPS'siz SfM, bağımsız ortak noktalar
python scripts/eval/evaluate.py <iş klasörü>/<ad> --seeds 5            # GPS türü × yöntem: dikiş, çarpıklık, kayma
python scripts/eval/collect.py <iş klasörü>                            # public/data/tradestudy.json
```
