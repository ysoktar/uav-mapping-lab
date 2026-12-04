// Yarışma kurallarının haritalama donanımını ilgilendiren kısmı. Kaynaklar sayfada bağlantılı.
// Aralık 2026 itibarıyla: SUAS 2027 için yalnızca "Primer & Task Ideas" yayımlandı (ayrıntılı el kitabı yok);
// TEKNOFEST İHA ve Sürü İHA'da haritalama görevi yok; bu site onları kapsamıyor.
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
      'Harita kaliteye göre 0–150 arası kayan puanla değerlendiriliyor (2026 el kitabı 3.5.2). Bakılanlar: kapsama, izdüşüm doğruluğu, dikiş ve "diğer kalite işaretleri". Yüksek kalite (~150): Google Maps\'teki profesyonel haritadan ayırt edilemez. Orta (~75): küçük dikiş hataları, farklı pozlamalar, küçük kapsama boşlukları var ama harita olarak kullanılabilir. Yetersiz: 0 puan. Metre cinsinden bir doğruluk sınırı ya da kontrol noktası ölçümü yok; değerlendirme hakemin gözüyle.',
      'Teslim: PNG veya JPEG, dosya adında takım adı, görev süresi içinde USB ile; süre dışı teslim 0 puan.',
      'Yük bırakma: yürüyüşçüye 50 ft (≈15 m) içinde, en az 150 ft (≈46 m) yükseklikten.',
      'Hafif uçak daha çok puan alıyor (10 lb ≈ 4,5 kg ve altı tam puan).',
    ],
    rtk: 'Okuduğumuz kurallarda RTK yasağı yok (2027 el kitabı henüz yayımlanmadı). Yerdeki direk/anten 15 ft\'i (≈4,5 m) geçemez; güvenlik açısından kritik işlevler internete bağlı olamaz. Yani RTK baz istasyonu kurulabilir, ama 45 dakikanın içinde kurulup çalışması gerekir. Türkiye\'den götürmek: baz istasyonu küçük bir GNSS kartı + anten (~300 g), bavulda taşınır; sivil GNSS alıcıları ihracat kısıtlamasına girmez. Düzeltme verisi uçağın mevcut telemetri bağlantısından gönderilebilir, ayrı telsiz gerekmez; ABD\'de 915 MHz telsiz yasal, Türkiye\'de kullanılan 433/868 MHz değil.',
    meaning: 'Hakem haritanın kendisine bakıyor: dikişsiz, eksiksiz, düzgün. Haritanın dünyada 2–3 m kayık olması büyük ihtimalle görünmez; fotoğraflar arası dikiş hatası ise hemen görünür. Asıl ölçüt "dikiş hatası". Harita görev süresi içinde bitmeli; işleme süresi önemli.',
    sources: [['SUAS 2027 Primer & Task Ideas (6 Kasım 2026)', 'https://suas-competition.org/competitions'], ['SUAS 2026 el kitabı: Risk Mapping', 'https://robonation.gitbook.io/suas-resources/section-3-mission-demonstration/3.5-risk-mapping.md'], ['SUAS 2026 el kitabı: İHA gereksinimleri', 'https://robonation.gitbook.io/suas-resources/section-5-rules-and-requirements/5.3-uas-requirements.md']],
  },
];

export function competitionCard(): string {
  return `<section class="card comps"><h2>SUAS 2027 ne istiyor?</h2>
    <p class="muted">Bu sitenin amacı SUAS 2027'deki alan haritası için donanım ve yöntem seçmek. Kurallar Aralık 2026'da okunabilen belgelerden özetlendi; 2027 el kitabı çıkınca güncellenmeli.
    TEKNOFEST'te (İHA ve Sürü İHA) haritalama görevi olmadığı için burada yer almıyor.</p>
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
