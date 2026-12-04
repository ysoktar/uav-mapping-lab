// Kısa referans: sözlük, ne ölçüyoruz, hangi yöntem aileleri var, sınırlar, açık sorular.
import { GLOSSARY } from '../data/glossary';
import { esc } from '../ui/dom';
import { competitionCard } from '../data/competitions';

export function renderNotes(root: HTMLElement) {
  root.innerHTML = `
  <section class="intro"><h1>Notlar</h1><p>Başvuru bilgileri: yarışma kuralları, terimler, ne ölçtüğümüz, sınırlar ve açık sorular.</p></section>

  ${competitionCard()}

  <section class="card glossary"><h2>Sözlük</h2><dl>${Object.values(GLOSSARY).map((g) => `<div><dt>${esc(g.name)}</dt><dd>${esc(g.short)}</dd></div>`).join('')}</dl></section>

  <section class="card"><h2>Ne ölçüyoruz?</h2>
    <dl class="defs">
      <dt>Dikiş hatası</dt><dd>Örtüşen iki fotoğrafta aynı yer noktası haritada kaç metre ayrı düşüyor. SUAS hakeminin gördüğü kusur; ana ölçüt. Noktalar SIFT ile ayrıca bulundu, hiçbir yöntem onları kullanmıyor.</dd>
      <dt>Haritanın kayması (konum hatası)</dt><dd>Arazide yeri ölçülmüş 5 kontrol noktası haritada kaç metre yanlış yerde. Yalnızca ölçüm için; yarışmada böyle nokta yok.</dd>
      <dt>Şekil hatası</dt><dd>Konum hatası, bütün haritanın ortak kayması çıkarılınca: harita kendi içinde ne kadar doğru.</dd>
      <dt>GPS'siz sapma</dt><dd>GPS hiç kullanılmadan yalnızca fotoğraflarla ilerlenirse 100 m'de biriken hata.</dd>
      <dt>Süre</dt><dd>Fotoğraf başına işlem süresi, tarayıcıda. Cihazlardaki (Pi 5, Jetson) süreler ölçülmedi, tahmin.</dd>
    </dl>
    <p class="small muted">Haritanın "güzel" görünmesi ölçüt değildir; düzgün görünen harita yanlış yerde olabilir.</p>
  </section>

  <section class="card"><h2>Yöntem aileleri</h2>
    <div class="tablewrap"><table class="metrics"><thead><tr><th>Aile</th><th>Ne üretir</th><th>Ne zaman</th><th>Örnek</th><th>Bu sitede</th></tr></thead><tbody>
      <tr><td>GPS/IMU ile yansıtma (canlı mozaik)</td><td>İki boyutlu harita</td><td>Uçuş sırasında</td><td>—</td><td>Ölçüldü, 6 uçuş (Karşılaştırma)</td></tr>
      <tr><td>Görüntü eşleştirme + birleştirme</td><td>İki boyutlu mozaik</td><td>Uçuş sırasında da olabilir</td><td>ORB, AKAZE, optik akış</td><td>Ölçüldü, 1 uçuş (Ölçümler, Deney)</td></tr>
      <tr><td>İki boyutlu toplu hizalama</td><td>İki boyutlu mozaik</td><td>Tarama biter bitmez</td><td>—</td><td>Ölçüldü, 6 uçuş</td></tr>
      <tr><td>Fotogrametri yazılımı: SfM ile model, yüzey modeli ve ortofoto</td><td>Ortofoto, yükseklik modeli</td><td>Uçuş sonrası ya da uçak başka görevdeyken</td><td>OpenDroneMap, COLMAP</td><td>Ölçüldü, 6 uçuş (SfM; ortofoto yüzeyi benzetildi)</td></tr>
      <tr><td>Derin öğrenme ile eşleştirme</td><td>Daha doğru eşleşme</td><td>GPU ile uçuş sırasında da olabilir</td><td>SuperPoint / DISK + LightGlue</td><td>Ölçüldü, 1 uçuş (Ölçümler)</td></tr>
      <tr><td>Görsel(-ataletsel) SLAM</td><td>Canlı harita + konum</td><td>Uçuş sırasında</td><td>ORB-SLAM3, VINS-Fusion</td><td>Denenmedi</td></tr>
      <tr><td>Öğrenilmiş üç boyutlu yeniden yapılandırma</td><td>Üç boyutlu nokta bulutu</td><td>Uçuş sonrası</td><td>VGGT, MASt3R</td><td>Denenmedi</td></tr>
    </tbody></table></div>
  </section>

  <section class="card"><h2>Sınırlar</h2>
    <ul>
      <li>Karşılaştırma 6 açık veri uçuşunda (orman yolu, kasaba kenarı, taş ocağı, park, kırsal alan, tarla; 49–162 m). SUAS sahasında aynı kamera ve uçakla uçulmadı.</li>
      <li>Ölçüm düzeneğinin hangi yönteme iyimser davrandığı: <a href="#/">Karşılaştırma</a>, "Karşılaştırma ne kadar adil?" bölümü.</li>
      <li>Ölçümler ve Deney sayfaları uçakta canlı çalışan eşleştiricileri tek bir uçuşta (ve Deney'de ikinci olarak Sheffield'da) tarayıcıda ölçer; süreler cihazlardaki süreyi göstermez.</li>
      <li>Fotogrametri yazılımının Jetson'daki süresi ölçülmedi; x86'da ölçülen sürelerden ölçeklenmiş tahmin.</li>
    </ul>
  </section>

  <section class="card"><h2>Açık sorular</h2>
    <ol>
      <li>SUAS 2027 el kitabı RTK, baz istasyonu veya harita teslimi hakkında yeni bir kural getirecek mi?</li>
      <li>OpenDroneMap, Jetson Orin NX'te ~200 fotoğrafı kaç dakikada ortofotoya çeviriyor?</li>
      <li>Gerçek bir OpenDroneMap ortofotosunda dikiş hatası, buradaki benzetimden ne kadar büyük?</li>
      <li>Fotogrametri yazılımı, dokusuz zeminde (çimen, tarla) SUAS sahasında modeli kurabiliyor mu?</li>
    </ol>
  </section>`;
}
