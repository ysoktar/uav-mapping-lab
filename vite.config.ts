import { defineConfig, type Plugin } from 'vite';
import { PACKAGES, PARTS, priceRange, SLOTS } from './src/data/hardware';
import { COMPETITIONS } from './src/data/competitions';
import { GRADE_INFO, GRADES, METHODS, SC } from './src/data/methods';
import { CRITERIA, GPS_OPTS, PROC_OPTS } from './src/data/tradestudy';

/** Yapay zekâ araçları için makine okunur dosyalar: llms.txt ve ai/catalog.json (sitenin kendi verisinden). */
function aiExport(): Plugin {
  return {
    name: 'ai-export',
    generateBundle() {
      const usdTry = 42;
      const catalog = {
        site: 'UAV Mapping Lab',
        purpose: 'SUAS 2027 alan haritası (Area Reconnaissance) için İHA donanımı ve haritalama yöntemi seçimi. TEKNOFEST kapsam dışı (haritalama görevi yok).',
        language: 'tr',
        fixedDecisions: { onboardComputer: 'orin_nx16', budgetTl: 400000, photogrammetry: 'yazılım (OpenDroneMap, ücretsiz), aynı kamera; özel fotogrametri sensörü yok', rtkRecommendation: 'Öneri: RTK kullanılmasın (45 dakika içinde baz kurulumu, ek hata yüzeyi; fotogrametriyle dikişe ölçülen katkısı yok)' },
        tradeStudy: { data: 'data/tradestudy.json', gpsOptions: GPS_OPTS, processingOptions: PROC_OPTS, criteria: CRITERIA, how: 'Her (GPS, işleme) çifti için ölçütler 0–10 puana çevrilir, ağırlıklarla toplanır. Ölçülen sayılar data/tradestudy.json içindeki datasets[].results[gps][method] (seam, shape, shift metre). İşleme → yöntem: canli→gps, toplu→toplu, sfm_*→sfm_dsm (kötümser sınır sfm_duz).' },
        primaryMetric: { id: 'seamErr', unit: 'm', lowerIsBetter: true, meaning: 'Örtüşen iki fotoğrafta aynı yer noktasının haritada kaç metre ayrı düştüğü (SUAS hakeminin gördüğü dikiş kusuru).' },
        metrics: {
          seamErr: 'Dikiş hatası (m): ana ölçüt.',
          gcpErr: 'Haritanın kayması (m): 5 arazi kontrol noktasında konum hatası. Yarışmada puanlanmıyor.',
          relErr: 'Şekil hatası (m): gcpErr, ortak kayma çıkarılınca.',
          driftPer100: "GPS'siz 100 m'de biriken hata (m).",
          msPerFrame: 'Fotoğraf başına işlem süresi, tarayıcıda (ms).',
        },
        verdictBands: { seamErr: { iyi: '<0.5', orta: '0.5–1.5', kotu: '>1.5' } },
        gpsGrades: GRADES.map((g) => ({ id: g, ...GRADE_INFO[g], scenarios: { base: SC[g][0], fused: SC[g][1] } })),
        methods: METHODS.map((m) => ({ ...m, scenarioKey: m.from === 'base' ? 'base' : 'fused', runs: m.post ? 'uçuştan sonra, yer istasyonunda' : m.kind === 'yok' ? 'hesap yok' : 'uçuşta canlı veya uçuştan sonra' })),
        howToReadResults: 'bench/results.json içindeki results[] satırlarında (scenario, algo) çiftini bulun: GPS türü g ve yöntem m için scenario = gpsGrades[g].scenarios[m.scenarioKey], algo = m.algo; metrics.seamErr dikiş hatasıdır. Hazır tablo: ai/results.md.',
        slots: SLOTS,
        parts: PARTS.map((p) => ({ id: p.id, slot: p.slot, name: p.name, specs: p.specs, weightG: p.weightG, powerW: p.powerW, gpsGrade: p.grade, priceTl: priceRange(p, usdTry).map(Math.round), needs: p.needs })),
        packages: PACKAGES.map((p) => ({ id: p.id, name: p.name, desc: p.desc, parts: p.parts })),
        competition: COMPETITIONS,
        files: { tradeStudy: 'data/tradestudy.json', results: 'bench/results.json', resultsTable: 'ai/results.md', resultsSummary: 'ai/summary.json', catalog: 'ai/catalog.json' },
      };
      this.emitFile({ type: 'asset', fileName: 'ai/catalog.json', source: JSON.stringify(catalog, null, 1) });
      const llms = `# UAV Mapping Lab

> SUAS 2027 alan haritası (Area Reconnaissance, görev puanının %30'u) için sistem karşılaştırması: hangi GPS, hangi işleme yöntemi. Birden çok gerçek drone uçuşunda (OpenDroneMap ve diğer açık veri setleri; ormanlık, taş ocağı, düz tarla, farklı irtifalar) ölçüldü. Uçak bilgisayarı sabit: Jetson Orin NX 16 GB. Dil: Türkçe.

Site tarayıcıda JavaScript ile çizilir; içeriği makine okunur olarak aşağıdaki dosyalardan okuyun.

## Ne değerlendiriliyor (SUAS)
- Harita 0–150 kayan puan, hakem gözüyle: kapsama, izdüşüm doğruluğu, dikiş, pozlama tutarlılığı. Metre cinsinden mutlak doğruluk puanlanmıyor.
- Teslim edilen tek şey alanın 2B harita görüntüsü (PNG/JPEG). Üç boyutlu model istenmez; fotogrametri yazılımının kurduğu yüzey modeli yalnızca 2B haritayı dikişsiz yapmak için ara adımdır.
- 45 dakika: kurulum + uçuş + PNG/JPEG'in USB ile teslimi. Süre başlamadan hiçbir cihaz açılamaz.

## Ana bulgular
- Fotogrametri bir yazılımdır (OpenDroneMap, ücretsiz); aynı ucuz kameranın fotoğraflarını işler, ek sensör gerekmez. Fotogrametri yazılımının yüzey modeliyle ürettiği ortofotoda dikiş hatası GPS türünden bağımsız, yaklaşık 10 cm. GPS yalnızca puanlanmayan mutlak kaymayı etkiler.
- Canlı GPS mozaiğinde dikiş hatası GPS hatasıyla büyür (RTK <1 m, sıradan GPS birkaç m).
- İki boyutlu toplu hizalama dikişi kapatır ama haritayı çarpıtır.
- Gimbal: gimbalsız kamerada IMU eğim hatası (1–3°) canlı mozaiği RTK ile bile metrelerce bozar; fotogrametri yazılımı kamera açısını fotoğraflardan bulduğu için etkilenmez (data/tradestudy.json, datasets[].imuRuns).
- Adillik: başvuru geometrisi fotogrametri yazılımının kurduğu modelin kendisi; bu yüzden fotogrametri yazılımının ve toplu hizalamanın sayıları iyimser, ama yöntemler arası 10–100 kat farkın altında. Ayrıntı Karşılaştırma sayfasında "Karşılaştırma ne kadar adil?".
- Öneri: RTK kullanılmasın; baz istasyonu 45 dakikanın içinde kurulmak zorunda, ek karmaşıklık ve hata yüzeyi.

## Karşılaştırma sayfası akışı
1. Gereksinimler (kurallardan) 2. Seçenekler: GPS (${Object.values(GPS_OPTS).map((g) => g.short).join(', ')}) × işleme (${Object.values(PROC_OPTS).map((p) => p.short).join(', ')}) 3. Kanıt (veri setleri) 4. RTK ve baz istasyonu 5. Ağırlıklı karar matrisi (${CRITERIA.map((c) => `${c.name} ${c.weight}`).join(', ')}) ve duyarlılık 6. Sonuçların özeti.

## Dosyalar
- [data/tradestudy.json](data/tradestudy.json): veri seti başına ölçümler (dikiş, çarpıklık, kayma; GPS × yöntem).
- [ai/catalog.json](ai/catalog.json): seçenekler, ölçütler, parçalar (ağırlık, güç, fiyat), kurallar.
- [ai/results.md](ai/results.md), [bench/results.json](bench/results.json): tarayıcıdaki canlı yöntem kıyaslaması (tek uçuş, ORB/AKAZE/SuperPoint vb.).

## Sayfalar
- [Karşılaştırma](#/): mühendislik karşılaştırması ve sonuçlar. Sayfanın sonundaki "Rapor için veriler" bölümü bütün sayıları Markdown özet ve CSV olarak indirir.
- [Parçalar](#/parcalar): kamera ve uçuş hesabı, parça listesi, fiyatlar.
- [Ölçümler](#/olcumler): canlı yöntem kıyaslaması, haritalar.
- [Deney](#/deney): tarayıcıda canlı yöntemleri gerçek uçuşta (Helenenschacht, Sheffield) veya simülasyonda çalıştırma, canlı haritalama görünümü.
- [Nasıl çalışır](#/nasil): her yöntemin çizimli, gerçek fotoğraflı anlatımı.
- [Notlar](#/notlar): kurallar, kaynaklar, sınırlar.
- Kaynak kod: https://github.com/ysoktar/uav-mapping-lab (ölçüm betikleri: scripts/eval)
`;
      this.emitFile({ type: 'asset', fileName: 'llms.txt', source: llms });
    },
  };
}

export default defineConfig({
  base: './',
  worker: { format: 'iife' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  plugins: [aiExport()],
});
