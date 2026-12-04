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
    <div class="tablewrap"><table class="metrics"><thead><tr><th>Aile</th><th>Ne üretir</th><th>Ne zaman</th><th>Örnek</th><th>Burada</th></tr></thead><tbody>
      <tr><td>Görüntü eşleştirme + birleştirme</td><td>İki boyutlu mozaik</td><td>Uçuş sırasında da olabilir</td><td>ORB, AKAZE, optik akış</td><td>Denenebilir</td></tr>
      <tr><td>GNSS/IMU ile yansıtma</td><td>Kaba iki boyutlu harita</td><td>Uçuş sırasında</td><td>—</td><td>Denenebilir</td></tr>
      <tr><td>Fotogrametri (SfM + MVS)</td><td>Ortofoto, yükseklik modeli, üç boyutlu model</td><td>Uçuş sonrası</td><td>OpenDroneMap, COLMAP</td><td>Sonraki adım</td></tr>
      <tr><td>Görsel(-ataletsel) SLAM</td><td>Canlı harita + konum</td><td>Uçuş sırasında</td><td>ORB-SLAM3, VINS-Fusion</td><td>Sonraki adım</td></tr>
      <tr><td>Derin öğrenme ile eşleştirme</td><td>Daha doğru eşleşme</td><td>GPU ile uçuş sırasında da olabilir</td><td>SuperPoint / DISK + LightGlue</td><td>Denenebilir (yavaş)</td></tr>
      <tr><td>Öğrenilmiş üç boyutlu yeniden yapılandırma</td><td>Üç boyutlu nokta bulutu</td><td>Uçuş sonrası</td><td>VGGT, MASt3R</td><td>İleride</td></tr>
      <tr><td>LiDAR odometri</td><td>Üç boyutlu nokta bulutu</td><td>Uçuş sırasında</td><td>FAST-LIO2</td><td>LiDAR alınırsa</td></tr>
    </tbody></table></div>
  </section>

  <section class="card"><h2>Sınırlar</h2>
    <ul>
      <li>Gerçek veri tek bir uçuş (50 m, çim + ağaç); şehir, tarla veya farklı irtifa için sonuçlar değişebilir. Simülasyondaki arazi düz.</li>
      <li>Tarayıcıdaki süre, Jetson'daki süreyi göstermez.</li>
      <li>Fotogrametri, SLAM ve LiDAR yöntemleri henüz denenmedi; sonuçlar yerelde üretilip eklenecek.</li>
      <li>Eklenebilecek başka gerçek veri setleri: <a href="https://github.com/OpenDroneMap/ODMdata" target="_blank" rel="noopener">ODMData</a> (başka İHA uçuşları),
      <a href="https://projects.asl.ethz.ch/datasets/doku.php?id=kmavvisualinertialdatasets" target="_blank" rel="noopener">EuRoC</a> (kamera + IMU),
      <a href="https://mun-frl-vil-dataset.readthedocs.io/en/latest/" target="_blank" rel="noopener">MUN-FRL</a> (kamera + LiDAR + RTK).</li>
    </ul>
  </section>

  <section class="card"><h2>Açık sorular</h2>
    <ol>
      <li>SUAS 2027 el kitabı RTK, baz istasyonu veya harita doğruluğu hakkında yeni bir kural getirecek mi?</li>
      <li>Yöntemler Pi 5 ve Jetson'da gerçekte ne kadar sürüyor? (Şu an tahmin.)</li>
      <li>Açık, düz bir sahada sayılar ne kadar küçülüyor? (Elimizdeki veri ağaçlık arazi.)</li>
      <li>Survey-in ile kurulan RTK bazı haritayı ne kadar kaydırıyor; PPK ne kazandırır?</li>
      <li>Tam fotogrametri (OpenDroneMap) 45 dakikaya sığar mı, toplu hizalamadan ne kadar iyi?</li>
    </ol>
  </section>`;
}
