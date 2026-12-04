import { defineConfig, type Plugin } from 'vite';
import { PACKAGES, PARTS, priceRange, SLOTS } from './src/data/hardware';
import { COMPETITIONS } from './src/data/competitions';
import { GRADE_INFO, GRADES, METHODS, SC } from './src/data/methods';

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
        fixedDecisions: { onboardComputer: 'orin_nx16' },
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
        files: { results: 'bench/results.json', resultsTable: 'ai/results.md', resultsSummary: 'ai/summary.json', catalog: 'ai/catalog.json' },
      };
      this.emitFile({ type: 'asset', fileName: 'ai/catalog.json', source: JSON.stringify(catalog, null, 1) });
      const llms = `# UAV Mapping Lab

> SUAS 2027 alan haritası (Area Reconnaissance, görev puanının %30'u) için İHA donanımı ve haritalama yöntemi seçimi. Sayılar gerçek bir drone uçuşunun 166 fotoğrafından ölçüldü (OpenDroneMap helenenschacht). Dil: Türkçe.

Site tarayıcıda JavaScript ile çizilir; içeriği makine okunur olarak aşağıdaki dosyalardan okuyun.

## Ne değerlendiriliyor (SUAS)
- Harita 0–150 kayan puan, hakem gözüyle: kapsama, izdüşüm doğruluğu, dikiş, pozlama tutarlılığı. Metre cinsinden doğruluk ölçülmüyor.
- 45 dakikalık görev süresi içinde PNG/JPEG olarak USB ile teslim. Sahada kontrol noktası yok. Hafif uçak daha çok puan alır.
- Bu yüzden ana ölçüt: dikiş hatası (seamErr, metre, düşük iyi).

## Karar akışı (ana sayfa)
1. GPS türü: RTK / çift frekanslı (~1 m) / sıradan (~2–4 m). En büyük etki.
2. Haritanın nasıl yapılacağı: ${METHODS.map((m) => m.name).join('; ')}. Uçak bilgisayarı kesin: Jetson Orin NX 16 GB.
3. Kamera ve uçuş: yerde piksel, 4 ha tarama süresi, bulanıklık (irtifa 46–122 m).
4. Parça listesi ve hazır paketler (${PACKAGES.map((p) => p.name).join(', ')}).

## Dosyalar
- [ai/results.md](ai/results.md): GPS × yöntem ölçüm tablosu (dikiş, kayma, şekil, süre).
- [ai/summary.json](ai/summary.json): aynı tablo JSON.
- [ai/catalog.json](ai/catalog.json): parçalar (ağırlık, güç, fiyat), paketler, yarışma kuralları, yöntem ↔ senaryo eşlemesi, ölçüt tanımları.
- [bench/results.json](bench/results.json): bütün ham kıyaslama sonuçları.

## Sayfalar
- [Karar](#/): donanım seçimi, adım adım.
- [Ölçümler](#/olcumler): bütün kombinasyonlar, haritalar, simülasyon.
- [Notlar](#/notlar): kurallar ve kaynaklar, sözlük, sınırlar.
- Kaynak kod: https://github.com/ysoktar/uav-mapping-lab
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
