# UAV Mapping Lab

İHA haritalama için deney platformu. Amaç, hangi algoritmanın "daha iyi" olduğunu bulmak değil; **hangi donanım
kombinasyonunun, hangi haritalama yöntemiyle, hangi kalitede ve hangi maliyetle sonuç ürettiğini** ölçmek ve
donanım seçimine doğrudan girdi sağlamak.

## Sayfalar

| Sayfa | İçerik |
|---|---|
| Laboratuvar | Sentetik uçuş (bilinen gerçek geometri), video dosyası veya canlı kamera. ORB, AKAZE, BRISK, KAZE, Lucas–Kanade, GNSS/IMU projeksiyonu ve görsel+GNSS füzyonu **tarayıcıda OpenCV.js (WebAssembly)** ile, Web Worker içinde çalışır. |
| Deney arşivi | Her deney yapılandırması, tohumu, donanım profili ve cihaz bilgisiyle IndexedDB'de saklanır. Yeniden çalıştırma, karşılaştırma, JSON/CSV dışa/içe aktarma, maliyet–hata Pareto grafiği, CI kıyaslama sonuçları. |
| Yöntemler | 60+ yöntem: öznitelik/eşleştirme, 2B, SfM/MVS, öğrenilmiş 3B, SLAM/VIO, LiDAR. Her biri için çalışma ortamı, hesaplama sınıfı ve durum (tarayıcıda / planlandı / literatür). |
| Kalite ölçütleri | Her çıktı türü için ölçütler (RMSE, IoU, eşleşme doğruluğu, ATE/RPE, F-score…), hangilerinin şu an ölçüldüğü. |
| Veri setleri | ODMData, Mid-Air, EuRoC, Zurich MAV, UZH-FPV, NTU VIRAL, MUN-FRL, EuroSDR: hangi deneyde kullanılacakları ve lisansları. |
| Donanım ve maliyet | Yuva bazlı yapılandırıcı (kamera, gimbal, IMU, GNSS, bilgisayar, FC, LiDAR…), A–D paketleri, toplam maliyet/ağırlık/güç, uyumluluk uyarıları, Jetson Orin NX 16 GB işlem ve enerji bütçesi. |
| Uçuş hesaplayıcı | GSD, izdüşüm, gerekli çekim sıklığı, hareket ve titreşim bulanıklığı, hedef GSD için azami irtifa. |

### Fiyatlar hakkında

`satıcı` etiketli fiyatlar satıcı ürün sayfalarından alınmış KDV dahil TL değerleridir (2 Aralık 2026 kaydı).
`tahmin` etiketli değerler kaba USD aralıklarıdır ve sayfadaki kur ile çevrilir; satın almadan önce doğrulanmalıdır.
Ağırlık ve güç değerleri yaklaşıktır. Veriler `src/data/hardware.ts` içindedir.

### Sınırlılıklar

- Sentetik sahne düzlemseldir (paralaks yok); homografi tabanlı yöntemler burada gerçeğe göre iyimser sonuç verir.
- Tarayıcıdaki süreler Jetson sürelerine sabit katsayıyla çevrilemez; gerçek zamanlı gereksinim için hedef cihazda ölçüm gerekir.
- SIFT hazır opencv.js paketinde yoktur (özel derleme gerekir); en yakın karşılık KAZE'dir.
- COLMAP, ODM, VGGT, ORB-SLAM3, FAST-LIO2 gibi native yöntemler için sonuçlar yerelde üretilip eklenecek.

## Geliştirme

```bash
npm install
npm run dev        # opencv.js'i public/vendor'a kopyalar ve Vite'ı başlatır
npm run build      # tip denetimi + üretim derlemesi (dist/)
npm run bench      # dist/ üzerinde kıyaslama senaryolarını çalıştırır (yalnızca değişenleri)
```

## CI: artımlı kıyaslama ve yayın

`.github/workflows/ci.yml` her push/PR'da:

1. Yalnızca dokümantasyon değiştiyse hiç çalışmaz.
2. Tip denetimi ve derleme yapar.
3. `bench/scenarios.json` içindeki her **(senaryo, algoritma)** çifti için bir girdi özeti hesaplar
   (deney motoru kaynakları `src/sim/**`, `src/lab/worker.ts`, `src/lab/types.ts`, betik, OpenCV sürümü, senaryo yapılandırması, algoritma).
   Önceki sonuçlar `actions/cache` ile geri yüklenir; **yalnızca özeti değişen deneyler yeniden çalıştırılır**:
   - Arayüz/sayfa değişikliği → hiçbir deney çalışmaz, Chromium kurulmaz bile.
   - Bir senaryoyu değiştirmek veya eklemek → yalnızca o senaryonun deneyleri.
   - Algoritma listesine yöntem eklemek → yalnızca yeni yöntem.
   - Deney motoru değişikliği → hepsi.
4. Sonuç tablosunu iş özetine yazar, `bench/results.json`'u artefakt olarak yükler ve siteye (`Deney arşivi → CI kıyaslama sonuçları`) ekler.
5. `main` dalında GitHub Pages'e yayımlar. (Depo ayarlarında **Settings → Pages → Source: GitHub Actions** seçilmelidir.)

Elle `workflow_dispatch` ile `force` seçilerek bütün kıyaslamalar yeniden çalıştırılabilir.
