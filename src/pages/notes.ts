// Kısa referans: ne ölçüyoruz, hangi yöntem aileleri var, sınırlar, açık sorular.
export function renderNotes(root: HTMLElement) {
  root.innerHTML = `
  <section class="intro"><h1>Notlar</h1></section>

  <section class="card"><h2>Ne ölçüyoruz?</h2>
    <dl class="defs">
      <dt>Konum hatası</dt><dd>Haritadaki her karenin olması gereken yerden ortalama kaç metre saptığı (RMSE). Asıl ölçüt.</dd>
      <dt>Son karedeki sapma</dt><dd>Hatanın uçuş boyunca birikip birikmediğini gösterir.</dd>
      <dt>Kapsama</dt><dd>Haritanın, gerçekte görüntülenen alanla ne kadar örtüştüğü.</dd>
      <dt>Kayıp kare</dt><dd>Görüntü eşleştirmenin başarısız olduğu kareler. Sağlamlığı gösterir.</dd>
      <dt>Süre</dt><dd>Kare başına işlem süresi. Tarayıcıda ölçülür; Jetson için ayrıca ölçmek gerekir.</dd>
    </dl>
    <p class="small muted">Görüntünün "güzel" görünmesi ölçüt değildir; bu yüzden gerçek konumu bilinen sentetik uçuş kullanılıyor.</p>
  </section>

  <section class="card"><h2>Yöntem aileleri</h2>
    <div class="tablewrap"><table class="metrics"><thead><tr><th>Aile</th><th>Ne üretir</th><th>Ne zaman</th><th>Örnek</th><th>Burada</th></tr></thead><tbody>
      <tr><td>Görüntü eşleştirme + birleştirme</td><td>2B mozaik</td><td>Uçuş sırasında da olabilir</td><td>ORB, AKAZE, optik akış</td><td>Denenebilir</td></tr>
      <tr><td>GNSS/IMU ile yansıtma</td><td>Kaba 2B harita</td><td>Uçuş sırasında</td><td>—</td><td>Denenebilir</td></tr>
      <tr><td>Fotogrametri (SfM + MVS)</td><td>Ortofoto, yükseklik modeli, 3B model</td><td>Uçuş sonrası</td><td>OpenDroneMap, COLMAP</td><td>Sonraki adım</td></tr>
      <tr><td>Görsel(-ataletsel) SLAM</td><td>Canlı harita + konum</td><td>Uçuş sırasında</td><td>ORB-SLAM3, VINS-Fusion</td><td>Sonraki adım</td></tr>
      <tr><td>Öğrenilmiş eşleştirme / 3B</td><td>Daha sağlam eşleşme, 3B nokta bulutu</td><td>Çoğunlukla uçuş sonrası</td><td>SuperPoint+LightGlue, VGGT</td><td>İleride</td></tr>
      <tr><td>LiDAR odometri</td><td>3B nokta bulutu</td><td>Uçuş sırasında</td><td>FAST-LIO2</td><td>LiDAR alınırsa</td></tr>
    </tbody></table></div>
  </section>

  <section class="card"><h2>Sınırlar</h2>
    <ul>
      <li>Sentetik arazi düz; bina yükseklikleri yok. Gerçek uçuşta hatalar daha büyük olur.</li>
      <li>Tarayıcıdaki süre, Jetson'daki süreyi göstermez.</li>
      <li>Fotogrametri, SLAM ve LiDAR yöntemleri henüz denenmedi; sonuçlar yerelde üretilip eklenecek.</li>
      <li>Gerçek veriyle doğrulama için aday veri setleri: <a href="https://github.com/OpenDroneMap/ODMdata" target="_blank" rel="noopener">ODMData</a> (gerçek İHA, RTK/GCP),
      <a href="https://projects.asl.ethz.ch/datasets/doku.php?id=kmavvisualinertialdatasets" target="_blank" rel="noopener">EuRoC</a> (kamera + IMU),
      <a href="https://mun-frl-vil-dataset.readthedocs.io/en/latest/" target="_blank" rel="noopener">MUN-FRL</a> (kamera + LiDAR + RTK).</li>
    </ul>
  </section>

  <section class="card"><h2>Donanımı netleştirmek için cevaplanması gerekenler</h2>
    <ol>
      <li>Harita uçuş sırasında mı lazım, uçuş sonrası yeterli mi?</li>
      <li>Harita üzerinde ölçüm yapılacak mı (RTK gerekir mi)?</li>
      <li>Uçuş irtifası, hızı ve alan büyüklüğü?</li>
      <li>GNSS yokken konum bulmak görev kapsamında mı?</li>
      <li>Haritalama ekipmanına ayrılabilecek ağırlık, güç ve bütçe?</li>
    </ol>
  </section>

  <section class="card"><h2>YKİ</h2>
    <p>QGroundControl için ayrı bir Qt6 sarmalayıcı yazmaya gerek yok. İlk aşamada QGC ve haritalama uygulamasını ayrı tutmak, haritalama çalıştıktan sonra QGC'ye eklenti olarak almak en hızlı yol.</p>
  </section>`;
}
