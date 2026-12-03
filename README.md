# UAV Mapping Lab

İHA'da haritalama için hangi donanımın gerektiğini ölçerek bulmaya çalışan küçük bir site.
Gerçek bir RTK'lı drone uçuşunun fotoğraflarını farklı yöntem ve GNSS varsayımlarıyla haritaya çevirip arazide ölçülmüş kontrol noktalarıyla karşılaştırır. Gerçek verisi olmayan durumlar (gimbal, titreşim, zemin) simülasyonla denenir.

Site: https://ysoktar.github.io/uav-mapping-lab/

| Sayfa | Ne var |
|---|---|
| Bulgular | Gerçek uçuş ve simülasyon sonuç tabloları, kısa yorumlar |
| Deney | Gerçek uçuş verisi veya simülasyonla, kendi ayarlarınızla tarayıcıda çalıştırma (OpenCV.js) veya kendi videonuzla deneme |
| Donanım | Paketler, parça seçimi, maliyet / ağırlık / güç, seçili kameranın yeterliliği |
| Notlar | Ölçütler, yöntem aileleri, sınırlar, açık sorular |

## Geliştirme

```bash
npm install
npm run dev
npm run build && npm run bench   # Bulgular sayfasındaki sonuçları üretir
```

## CI

Her push'ta site derlenir ve `bench/scenarios.json` senaryoları çalıştırılır. Her (senaryo, yöntem) için bir girdi özeti tutulur;
yalnızca deney kodu veya senaryosu değişen deneyler yeniden çalışır, gerisi önbellekten gelir. `main` dalı GitHub Pages'e yayımlanır.

## Gerçek veri

`public/data/helenenschacht/`: [OpenDroneMap helenenschacht](https://github.com/OpenDroneMap/odm_data_helenenschacht) (GPL-3.0, Daniel Dobosi).
176 fotoğraf 960 px'e küçültüldü; RTK konumu, gimbal açıları ve yer kontrol noktaları `meta.json` içinde.
Yeniden üretmek için: `python3 scripts/prepare_helenenschacht.py <veri seti klasörü>`
Sondaki 10 eğik (45°) fotoğraf haritalamada kullanılmaz (166 fotoğraf).

`seams.json`: dikiş hatasını ölçmek için örtüşen çiftlerde SIFT ile bulunmuş bağımsız ortak noktalar
(`python3 scripts/seams_helenenschacht.py`, OpenCV gerekir). Hiçbir yöntem bu noktaları kullanmaz.

## Kombinasyonlar ve yarışmalar

3 GPS türü (RTK, çift frekanslı ~1 m, sıradan ~2,5 m) × 6 yöntem (yalnız GPS, GPS + ORB/AKAZE/optik akış/SuperPoint,
uçuş sonrası toplu hizalama) ve GPS'siz 4 yöntem. Her haritada dikiş hatası (SUAS haritası için), şekil hatası
(toptan kayma çıkarılınca) ve konum hatası ölçülür. TEKNOFEST'te haritalama yok: hedef tek fotoğraftan GPS ile konumlanır; Donanım sayfası bu hedef için gereken ve çıkarılabilecek parçaları gösterir. Yer kontrol noktaları yalnızca ölçüm içindir.
Donanım sayfası, seçilen GPS ve işlem bilgisayarına göre yarışma hedefi için uygun yöntemi önerir (cihaz süreleri tahmindir).

## Derin öğrenme eşleştiricileri

SuperPoint + LightGlue ve DISK + LightGlue, [LightGlue-ONNX](https://github.com/fabio-sim/LightGlue-ONNX) (v0.1.0) modelleriyle
tarayıcıda ONNX Runtime Web (WASM) ile çalışır. Modeller (~100 MB) depoda tutulmaz; `npm run build` sırasında `public/models/` altına indirilir.
SuperPoint ağırlıkları yalnızca ticari olmayan kullanıma açıktır; DISK ve LightGlue Apache-2.0'dır.

## Sınırlar

Simülasyondaki arazi düzdür; gerçek veride haritalar düz zemin varsayar; toplu hizalama 2B'dir (3B arazi ve kamera kalibrasyonu çözen tam fotogrametri değil); tarayıcı süreleri Jetson sürelerini göstermez, satıcı dışı fiyatlar tahmindir (`src/data/hardware.ts`).
