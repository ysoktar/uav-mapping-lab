// Yarışma kurallarının haritalama donanımını ilgilendiren kısmı. Kaynaklar sayfada bağlantılı.
// Aralık 2026 itibarıyla: SUAS 2027 için yalnızca "Primer & Task Ideas" yayımlandı (ayrıntılı el kitabı yok);
// TEKNOFEST 2027 şartnameleri henüz yayımlanmadı, 2026 şartnameleri esas alındı.
import { esc } from '../ui/dom';

export interface Competition {
  id: string; name: string; when: string;
  task: string[];         // ne isteniyor
  scored: string[];       // ne puanlanıyor
  rtk: string;            // RTK / GPS hakkında kurallar ne diyor
  meaning: string;        // bizim için anlamı
  sources: [string, string][];
}

export const COMPETITIONS: Competition[] = [
  {
    id: 'suas', name: 'SUAS 2027', when: '1–4 Ekim 2027, Tulsa (ABD)',
    task: [
      '"Alan keşfi" en büyük görev (görev puanının %30\'u): yaklaşık 4 hektarlık (≈10 akre) arama alanının fotoğraf haritası.',
      'Aynı uçuşta mahsur kalan yürüyüşçüyü (manken) bulup tarif etmek ve helikopter için ona en yakın uygun iniş alanını seçmek.',
      'Harita ve bir JSON raporu 45 dakikalık görev süresi içinde USB ile teslim edilir. Bu süreye kurulum ve tur uçuşları da dahil.',
    ],
    scored: [
      'Harita kaliteye göre puanlanıyor. 2026 el kitabı: kapsama, izdüşüm doğruluğu, dikiş kalitesi; en iyisi "Google Maps\'teki profesyonel bir haritadan ayırt edilemeyen". Kayma ölçümü ya da metre cinsinden bir doğruluk sınırı yazmıyor.',
      'Yük bırakma: yürüyüşçüye 50 ft (≈15 m) içinde, en az 150 ft (≈46 m) yükseklikten.',
      'Hafif uçak daha çok puan alıyor (10 lb ≈ 4,5 kg ve altı tam puan).',
    ],
    rtk: 'Okuduğumuz kurallarda RTK yasağı yok (2027 el kitabı henüz yayımlanmadı). Yerdeki direk/anten 15 ft\'i (≈4,5 m) geçemez; güvenlik açısından kritik işlevler internete bağlı olamaz. Yani RTK baz istasyonu kurulabilir, ama 45 dakikanın içinde kurulup çalışması gerekir.',
    meaning: 'Hakem haritanın kendisine bakıyor: dikişsiz, eksiksiz, düzgün. Haritanın dünyada 2–3 m kayık olması büyük ihtimalle görünmez; fotoğraflar arası dikiş hatası ise hemen görünür. Asıl ölçüt "dikiş hatası". Harita görev süresi içinde bitmeli; işleme süresi önemli.',
    sources: [['SUAS 2027 Primer & Task Ideas (6 Kasım 2026)', 'https://suas-competition.org/competitions'], ['SUAS 2026 el kitabı: Risk Mapping', 'https://robonation.gitbook.io/suas-resources/section-3-mission-demonstration/3.5-risk-mapping.md'], ['SUAS 2026 el kitabı: İHA gereksinimleri', 'https://robonation.gitbook.io/suas-resources/section-5-rules-and-requirements/5.3-uas-requirements.md']],
  },
  {
    id: 'teknofest', name: 'TEKNOFEST Uluslararası İHA', when: '2027 şartnamesi henüz yok; 2026 şartnamesi (V1, 9 Ocak 2026) esas alındı',
    task: [
      'Haritalama görevi yok. İkinci görevde 30 × 100 m\'lik alanda yeri bilinmeyen iki hedef görüntü işlemeyle bulunup her birine yük bırakılıyor.',
      'Görüntü işleme için yardımcı bilgisayara bağlı tek bir kamera kullanılabilir; ikinci kamera yasak.',
      'Kurulum en fazla 8 dakika, uçuşa hazırlık (GPS bağlantısı dahil) en fazla 8 dakika. Üst irtifa 120 m.',
    ],
    scored: [
      'Yükün hedef merkezine uzaklığı: döner kanatta 10 m, sabit kanatta 20 m\'ye kadar ölçülüyor, dışı sıfır puan.',
      'Görüntü işlemeyle hedefin bulunduğunu yer istasyonunda hakeme göstermek şart; göstermeden isabet puan almaz.',
    ],
    rtk: 'Okunabilen şartnamelerde (İHA 2025/2026, Savaşan İHA 2026) RTK hakkında yazılı kural yok; yasaklandığına dair bir madde bulamadık. Telemetri uçtan uca şifreli olmalı ve frekanslar bildirilmeli; RTK düzeltmesi bu bağlantıdan geçmek zorunda. Başka takımın GPS\'ini bozmak (jamming/spoofing) eleme sebebi. Sabit ve döner kanatta İHA\'nın tasarımı takıma ait olmalı (hazır İHA yasak); Serbest Görev\'de hazır parçalar beyan edilerek kullanılabilir.',
    meaning: 'Haritalama gerekmiyor: hedef görüldüğü tek fotoğraftan ve o anki GPS ile konumlanıyor. Hedef ve bırakma aynı GPS ile dakikalar içinde yapıldığı için GPS\'in toptan kayması büyük ölçüde birbirini götürür. Yüksüz ağırlık puanı etkilediği için haritalamaya özel parçalar (LiDAR, RTK baz istasyonu) bu yarışma için uçaktan çıkarılabilir; kamera ve yardımcı bilgisayar kalır.',
    sources: [['TEKNOFEST 2026 İHA Yarışmaları Şartnamesi', 'https://teknofest.org/tr/competitions/competition/45']],
  },
  {
    id: 'suru', name: 'TEKNOFEST Sürü İHA', when: '2025 şartnamesi (en son okunabilen)',
    task: [
      'Keşif dronları alanı tarayıp bir ArUco işaretini buluyor; arkadan gelen dron(lar) işaretin ortasına iniyor. Alanın GPS koordinatı önceden verilmiyor, yalnızca yerel x–y boyutu.',
    ],
    scored: ['İnişin işaret merkezine yakınlığı ve tarama süresi.'],
    rtk: 'Şartname açıkça "GPS bağlantısının güvenilir olmama ihtimali" diyor ve takımlardan alternatif yöntem düşünmelerini istiyor. Yasaklı yazılım yok.',
    meaning: 'GPS kesilirse ne olur sorusu burada doğrudan önemli: aşağıdaki "GPS olmadan" sonuçları bu yarışma için.',
    sources: [['TEKNOFEST 2025 Sürü İHA Şartnamesi', 'https://cdn.teknofest.org/media/upload/userFormUpload/2025_S%C3%BCr%C3%BC_%C4%B0HA_Sartname_3Ag3A.pdf']],
  },
];

export function competitionCard(): string {
  return `<section class="card comps"><h2>Yarışmalar ne istiyor?</h2>
    <p class="muted">Bu deneyleri SUAS 2027 ve TEKNOFEST 2027'de kullanılacak donanımı seçmek için yapıyoruz. Kurallar Aralık 2026'da okunabilen belgelerden özetlendi; ayrıntılı 2027 kuralları çıkınca güncellenmeli.</p>
    <p class="note">Yarışma alanında önceden yeri ölçülmüş işaret (yer kontrol noktası) olmayacak. Bu yüzden buradaki yöntemlerin hiçbiri kontrol noktası kullanmıyor: yalnızca drone'daki GPS, IMU ve kamera. Sayfadaki 5 kontrol noktası sadece bizim ölçüm cetvelimiz; haritayı kurarken değil, kurulduktan sonra notu vermek için kullanılıyor.</p>
    <div class="compgrid">${COMPETITIONS.map((c) => `<article>
      <h3>${esc(c.name)}</h3><p class="small muted">${esc(c.when)}</p>
      <h4>Görev</h4><ul class="small">${c.task.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <h4>Puanlanan</h4><ul class="small">${c.scored.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <h4>RTK / GPS</h4><p class="small">${esc(c.rtk)}</p>
      <p class="meaning"><b>Bizim için anlamı:</b> ${esc(c.meaning)}</p>
      <p class="small muted">Kaynak: ${c.sources.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(' · ')}</p>
    </article>`).join('')}</div></section>`;
}
