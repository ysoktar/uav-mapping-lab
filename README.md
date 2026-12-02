# UAV Mapping Lab

İHA'da haritalama için hangi donanımın gerektiğini ölçerek bulmaya çalışan küçük bir site.
Aynı uçuşu farklı koşullarda (gimbal, titreşim, zemin, GNSS kalitesi) tekrarlayıp haritanın gerçek konumdan sapmasını ölçer.

Site: https://ysoktar.github.io/uav-mapping-lab/

| Sayfa | Ne var |
|---|---|
| Bulgular | Sabit senaryoların sonuç tablosu ve kısa yorumları |
| Deney | Kendi ayarlarınızla tarayıcıda çalıştırma (OpenCV.js) veya kendi videonuzla deneme |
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

## Sınırlar

Sentetik arazi düzdür, tarayıcı süreleri Jetson sürelerini göstermez, satıcı dışı fiyatlar tahmindir (`src/data/hardware.ts`).
