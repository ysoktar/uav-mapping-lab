import { FAMILIES, METHODS, STATUS_LABEL, Status } from '../data/methods';
import { DATASETS } from '../data/datasets';
import { $, $$, esc } from '../ui/dom';

export function renderHome(root: HTMLElement) {
  root.innerHTML = `
  <section class="hero">
    <h1>UAV Mapping Lab</h1>
    <p class="lead">Hangi algoritmanın "daha iyi" olduğunu değil, <b>hangi donanım kombinasyonunun hangi haritalama yöntemiyle, hangi kalitede ve hangi maliyetle</b>
    sonuç ürettiğini ölçmek için deney platformu. Amaç: İHA donanım seçimine doğrudan girdi sağlamak.</p>
    <div class="cta"><a class="btn primary" href="#/lab">Laboratuvarı aç</a><a class="btn secondary" href="#/donanim">Donanım ve maliyet</a><a class="btn secondary" href="#/olcutler">Kalite nasıl ölçülüyor?</a></div>
  </section>
  <section class="card">
    <h2>Dört farklı hedef</h2>
    <table class="metrics"><thead><tr><th>Hedef</th><th>Çıktı</th><th>Ne zaman</th><th>Bu sitede</th></tr></thead><tbody>
      <tr><td>2B görüntü haritalama</td><td>Mozaik, ortomozaik</td><td>Uçuş sırasında (kaba) veya sonrasında</td><td>Tarayıcıda çalışıyor (homografi, LK, GNSS/IMU, füzyon)</td></tr>
      <tr><td>2.5B haritalama</td><td>DSM, DTM, yükseklik haritası</td><td>Uçuş sonrası</td><td>Ölçütler tanımlı; ODM sonuçları eklenecek</td></tr>
      <tr><td>3B haritalama</td><td>Nokta bulutu, mesh, dokulu model</td><td>Uçuş sonrası</td><td>Ölçütler tanımlı; COLMAP/VGGT sonuçları eklenecek</td></tr>
      <tr><td>Gerçek zamanlı haritalama + konumlama (SLAM)</td><td>Canlı harita, poz, yörünge</td><td>Uçuş sırasında</td><td>Ölçütler tanımlı; ORB-SLAM3 mono / mono-inertial planlandı</td></tr>
    </tbody></table>
  </section>
  <div class="grid3">
    <section class="card"><h3>1 · Tarayıcıda deney</h3><p>ORB, AKAZE, BRISK, KAZE, Lucas–Kanade ve GNSS/IMU projeksiyonu OpenCV.js (WebAssembly) ile Web Worker içinde çalışır. Kamera, gimbal, IMU, GNSS, irtifa, hız, pozlama, gürültü değiştirilebilir.</p></section>
    <section class="card"><h3>2 · Gerçek referansla ölçüm</h3><p>Sentetik arazide her karenin gerçek pozu bilinir. Konum RMSE, sapma, kapsama IoU, eşleşme doğruluğu ve takip kaybı gerçek değere göre hesaplanır; "güzel görünüyor" yeterli değildir.</p></section>
    <section class="card"><h3>3 · Kayıt, tekrar, maliyet</h3><p>Her deney yapılandırması ve donanım profiliyle saklanır, yeniden çalıştırılabilir, JSON/CSV dışa aktarılabilir. Donanım fiyatlarıyla birlikte maliyet–hata Pareto analizi yapılır.</p></section>
  </div>
  <section class="card">
    <h2>Önce kesinleştirmemiz gereken tasarım kararları</h2>
    <ol class="cols2">
      <li>İHA sabit kanatlı mı, döner kanatlı mı?</li>
      <li>Harita uçuş sırasında mı üretilecek, uçuş sonrası yeterli mi?</li>
      <li>Tahmini uçuş irtifası ve hızı?</li>
      <li>Haritalanacak alanın büyüklüğü?</li>
      <li>Harita üzerinde mesafe/alan ölçümü yapılacak mı?</li>
      <li>Mutlak coğrafi doğruluk ne kadar önemli (RTK/GCP gerekli mi)?</li>
      <li>GNSS yokken konumlama görev kapsamında mı?</li>
      <li>3B harita yalnızca arazi mi, bina cepheleri de mi?</li>
      <li>Haritalama ekipmanına ayrılabilecek ağırlık, güç ve bütçe?</li>
    </ol>
    <p class="small muted">Bunlar netleşmeden hiçbir donanım kesin gereksinim olarak kabul edilmemiştir. Burada önerilen deneylerin bir kısmı henüz yürütülmedi; literatür sonuçları kendi ölçümlerimizden ayrı tutulur.</p>
  </section>
  <section class="card">
    <h2>Yer kontrol istasyonu (YKİ) ve QGroundControl</h2>
    <p>QGC zaten Qt/QML tabanlıdır ve özel sürüm (custom build) için eklenti mimarisi sunar; ayrı bir Qt6 wrapper yazmak zorunlu değildir.</p>
    <table class="metrics"><thead><tr><th>Yaklaşım</th><th>Avantaj</th><th>Dezavantaj</th></tr></thead><tbody>
      <tr><td><b>QGC + ayrı haritalama uygulaması</b> (önerilen ilk adım)</td><td>Hızlı geliştirme, bağımsız modüller</td><td>İki uygulama</td></tr>
      <tr><td>QGC custom build + QML panel</td><td>Tek YKİ arayüzü</td><td>QGC koduna entegrasyon ve bakım</td></tr>
      <tr><td>Sıfırdan Qt6 + MAVSDK YKİ</td><td>Tam kontrol</td><td>Çok daha fazla geliştirme ve test</td></tr>
    </tbody></table>
    <p class="small muted">PX4/ArduPilot kamera tetikleme ve capture feedback (CAMERA_TRIGGER / CAMERA_FEEDBACK) mesajları, görüntülerin konum ve IMU verisiyle eşleştirilmesinde kullanılabilir.</p>
  </section>`;
}

export function renderMethods(root: HTMLElement) {
  root.innerHTML = `
  <section class="intro">
    <h1>Yöntem kataloğu</h1>
    <p>Yöntemler algoritma ailesine göre ayrılmıştır. SIFT bir haritalama sistemi değil, eşleştirme aşamasının bir bileşenidir; COLMAP ise bileşenleri birleştiren bir rekonstrüksiyon sistemidir.
    <b>Hesaplama maliyeti</b> sütunu sayısal benchmark değil, deney planlaması için başlangıç sınıflandırmasıdır.</p>
  </section>
  <section class="card">
    <div class="filters">
      <input type="search" id="q" placeholder="Ara (ör. IMU, LiDAR, LightGlue)">
      <select id="fam"><option value="">Tüm aileler</option>${FAMILIES.map((f) => `<option>${esc(f)}</option>`).join('')}</select>
      <select id="st"><option value="">Tüm durumlar</option>${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
      <span class="muted small" id="count"></span>
    </div>
    <div class="tablewrap"><table class="catalog" id="mt"></table></div>
    <p class="small muted">Durumlar: <span class="tag tarayicida">Tarayıcıda çalışıyor</span> bu sitede ölçülebilir · <span class="tag planlandi_web">WASM/WebGPU planlandı</span> tarayıcıya taşınabilir ·
    <span class="tag yerel">Yerel deney planlandı</span> native/GPU; sonuçlar önceden hesaplanıp eklenecek · <span class="tag arastirildi">Literatür</span> yalnızca incelendi.</p>
  </section>`;
  const draw = () => {
    const q = $<HTMLInputElement>('#q', root).value.toLocaleLowerCase('tr');
    const fam = $<HTMLSelectElement>('#fam', root).value, st = $<HTMLSelectElement>('#st', root).value as Status | '';
    const rows = METHODS.filter((m) => (!fam || m.family === fam) && (!st || m.status === st) && (!q || JSON.stringify(m).toLocaleLowerCase('tr').includes(q)));
    $('#count', root).textContent = `${rows.length} / ${METHODS.length} yöntem`;
    $('#mt', root).innerHTML = `<thead><tr><th>Yöntem</th><th>Aile / tür</th><th>Sensörler</th><th>Çıktı</th><th>Çalışma ortamı</th><th>Hesaplama</th><th>Jetson'da hedef</th><th>Durum</th></tr></thead><tbody>${rows.map((m) => `
      <tr><td><b>${m.url ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.name)}</a>` : esc(m.name)}</b>${m.note ? `<br><small class="muted">${esc(m.note)}</small>` : ''}</td>
      <td class="small">${esc(m.family)}<br><span class="muted">${esc(m.type)}</span></td><td class="small">${esc(m.sensors)}</td><td class="small">${esc(m.output)}</td>
      <td class="small">${esc(m.runtime)}</td><td class="small">${esc(m.cost)}</td><td class="small">${esc(m.jetson)}</td><td><span class="tag ${m.status}">${esc(STATUS_LABEL[m.status])}</span></td></tr>`).join('')}</tbody>`;
  };
  $$('#q, #fam, #st', root).forEach((e) => e.addEventListener('input', draw));
  draw();
}

export function renderDatasets(root: HTMLElement) {
  const ck = (b: boolean) => (b ? '✓' : '');
  root.innerHTML = `
  <section class="intro">
    <h1>Veri setleri</h1>
    <p>Rastgele bir video ile harita üretilebilir; ancak kamera kalibrasyonu, gerçek konum, IMU ve referans harita olmadan donanım hakkında güvenilir çıkarım yapılamaz.
    Bu nedenle gerçek İHA verisi ile kontrollü deney yapılabilen sentetik veri birlikte kullanılmalı. Veriler depoya yüklenmez; indirme ve hazırlama betikleri paylaşılır (lisanslar farklıdır).</p>
  </section>
  <section class="card"><div class="tablewrap"><table class="catalog"><thead><tr><th>Veri seti</th><th>Tür</th><th>Sensörler</th><th>Referans</th><th>2B</th><th>3B</th><th>IMU</th><th>RTK</th><th>LiDAR</th><th>Lisans</th><th>Aşama</th></tr></thead><tbody>
  ${DATASETS.map((d) => `<tr><td><b><a href="${esc(d.url)}" ${d.url.startsWith('#') ? '' : 'target="_blank" rel="noopener"'}>${esc(d.name)}</a></b><br><small class="muted">${esc(d.desc)}</small></td><td>${d.kind}</td><td class="small">${esc(d.sensors)}</td><td class="small">${esc(d.gt)}</td>
    <td class="c">${ck(d.uses.d2)}</td><td class="c">${ck(d.uses.d3)}</td><td class="c">${ck(d.uses.imu)}</td><td class="c">${ck(d.uses.rtk)}</td><td class="c">${ck(d.uses.lidar)}</td><td class="small">${esc(d.license)}</td><td class="c">${d.phase}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="small muted">Aşama 1: ilk demo (sentetik + ODMData + Mid-Air + EuRoC). Aşama 2–3: kapsam genişletme. Her veri setinde bütün deneyler için bağımsız referans bulunmayabilir.</p></section>
  <section class="card"><h2>Video ve stream girişi</h2>
  <table class="metrics"><thead><tr><th>Giriş</th><th>Kullanım</th><th>Bu sürümde</th></tr></thead><tbody>
    <tr><td>Sentetik kamera akışı</td><td>Kontrollü deney, bilinen gerçek geometri</td><td>✓ (tüm ölçütler)</td></tr>
    <tr><td>Kullanıcının yüklediği video</td><td>Kendi uçuşlarımızla deney</td><td>✓ (eşleştirme, süre, mozaik; referans yok)</td></tr>
    <tr><td>Canlı kamera (tarayıcı)</td><td>Gerçek zamanlıya yakın deneme</td><td>✓ (kare toplama + işleme)</td></tr>
    <tr><td>Zaman damgalı görüntü + IMU + GNSS kaydı</td><td>Sensör füzyonu, donanım karşılaştırması</td><td>Planlandı (MP4 içinden IMU/GNSS elde edilemez)</td></tr>
  </tbody></table></section>`;
}

export function renderMetrics(root: HTMLElement) {
  const t = (head: string[], rows: string[][]) => `<div class="tablewrap"><table class="metrics"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  root.innerHTML = `
  <section class="intro">
    <h1>Haritalama kalitesi nasıl ölçülür?</h1>
    <p>Bütün yöntemler için tek bir kalite puanı doğru olmaz: SLAM'in konum doğruluğu ile ortomozaiğin harita doğruluğu farklı şeylerdir.
    Her yöntem ürettiği çıktı üzerinden değerlendirilir, aynı çıktıyı üreten yöntemler birbiriyle karşılaştırılır. <span class="tag tarayicida">ölçülüyor</span> etiketli ölçütler laboratuvarda hesaplanmaktadır.</p>
  </section>
  <section class="card"><h2>Görüntü eşleştirme</h2>${t(['Ölçüt', 'Birim', 'İstenen', 'Not'], [
    ['Tespit edilen öznitelik', 'adet', 'Yeterli', '<span class="tag tarayicida">ölçülüyor</span>'],
    ['Eşleşme doğruluğu (precision)', '%', 'Yüksek', '<span class="tag tarayicida">ölçülüyor</span> gerçek homografiye göre 3 px eşiği'],
    ['RANSAC sonrası doğruluk', '%', 'Yüksek', '<span class="tag tarayicida">ölçülüyor</span> RANSAC\'ın kabul ettiği her eşleşme doğru değildir'],
    ['Inlier oranı', '%', 'Yüksek', '<span class="tag tarayicida">ölçülüyor</span>'],
    ['Eşleşmelerin uzamsal dağılımı', '% (4×4 ızgara)', 'Homojen', '<span class="tag tarayicida">ölçülüyor</span> kümelenmiş 100 eşleşme, dağılmış 40 eşleşmeden kötü olabilir'],
    ['Ardışık homografi köşe hatası', 'px', 'Düşük', '<span class="tag tarayicida">ölçülüyor</span>'],
    ['Başarısız eşleştirme / takip kaybı', 'kare', 'Düşük', '<span class="tag tarayicida">ölçülüyor</span> &lt; 15 inlier, &lt; %25 inlier oranı veya fiziksel olmayan homografi; zincir GNSS/IMU pozundan yeniden başlatılır'],
    ['Recall, F1', '%', 'Yüksek', 'Tüm gerçek karşılıkların bilinmesini gerektirir; planlandı'],
    ['İşlem süresi, bellek', 'ms, MB', 'Düşük', '<span class="tag tarayicida">süre ölçülüyor</span> (tarayıcı)'],
  ])}</section>
  <section class="card"><h2>2B mozaik ve ortomozaik</h2>${t(['Ölçüt', 'Birim', 'Not'], [
    ['Mutlak yatay konum hatası (RMSE<sub>H</sub>)', 'm', '<span class="tag tarayicida">ölçülüyor</span> her karenin 4 köşe + merkezi kontrol noktası'],
    ['Hata P95, en büyük hata', 'm', '<span class="tag tarayicida">ölçülüyor</span>'],
    ['Son kare sapması, sapma / yol uzunluğu', 'm, %', '<span class="tag tarayicida">ölçülüyor</span> hata birikimi'],
    ['Kapsama IoU, kapsama oranı', '%', '<span class="tag tarayicida">ölçülüyor</span> 1 m ızgarada gerçek/kestirilen izdüşüm birleşimi'],
    ['Ölçek, mesafe ve alan ölçüm hatası', '%', 'Planlandı'],
    ['Birleştirme sınırı hatası, SSIM', 'px, 0–1', 'Hizalanmış referans görüntüyle; planlandı'],
    ['GSD', 'cm/px', '<span class="tag tarayicida">hesaplanıyor</span> konum doğruluğu değildir'],
  ])}
  <p class="formula">RMSE<sub>H</sub> = √( (1/N) Σ [ (x̂<sub>i</sub> − x<sub>i</sub>)² + (ŷ<sub>i</sub> − y<sub>i</sub>)² ] )</p>
  <p class="small muted">Kontrol noktaları haritanın oluşturulmasında kullanılmamış olmalıdır. Yaklaşım ASPRS konumsal doğruluk standartlarıyla uyumludur; ancak az noktalı bir demo standarda uygunluk belgesi sayılmaz.
  Laboratuvarda ilk kare referansa hizalı kabul edilir (GNSS/GCP ile başlangıç), sonraki hatalar yöntemin kendisinden kaynaklanır.</p></section>
  <section class="card"><h2>2.5B yükseklik haritası</h2>${t(['Ölçüt', 'Birim'], [['Dikey RMSE, MAE', 'm'], ['Sistematik sapma (bias)', 'm'], ['Hata P95', 'm'], ['Eğim açısı hatası', '°'], ['Hacim hesaplama hatası', '%'], ['Geçerli yükseklik kapsaması', '%']])}
  <p class="small muted">DSM (binalar ve ağaçlar dahil yüzey) ile DTM (çıplak arazi) ayrı değerlendirilmelidir. Referans: simülasyon geometrisi, bağımsız LiDAR veya ölçülmüş noktalar.</p></section>
  <section class="card"><h2>3B rekonstrüksiyon</h2>${t(['Ölçüt', 'Açıklama'], [
    ['Accuracy', 'Üretilen noktaların gerçek yüzeye yakınlığı'], ['Completeness', 'Gerçek yüzeyin ne kadarının oluşturulduğu'],
    ['F-score @ 5/10/25/50/100 cm', 'Toleransa göre doğruluk–kapsama dengesi; kaba haritaya yeterli ama hassas ölçüme yetersiz modelleri ayırır'],
    ['Chamfer, point-to-plane, Hausdorff', 'Çift yönlü / yüzeye dik / en kötü durum mesafesi'], ['Ölçek hatası, nokta yoğunluğu, delik oranı', ''],
    ['PSNR / SSIM / LPIPS', 'Görsel kalite (Gaussian Splatting / NeRF); geometrik doğrulukla birlikte raporlanmalı'],
  ])}</section>
  <section class="card"><h2>SLAM, VIO ve LiDAR odometri</h2>${t(['Ölçüt', 'Birim'], [['ATE (mutlak yörünge hatası)', 'm'], ['RPE (göreli poz hatası)', 'm, °'], ['Mesafeye bağlı sapma', '%'], ['Ölçek sapması', '%'], ['Başarılı takip süresi, takip kaybı', '%, adet'], ['Yeniden konumlanma süresi, loop closure doğruluğu', 's, %'], ['Gecikme, güncelleme frekansı', 'ms, Hz']])}
  <p class="small muted">Hem başarılı uçuşlardaki hata hem de kaç uçuşun tamamlanabildiği gösterilmeli. Monoküler SLAM'de ölçek hizalaması yapıldıysa ölçek hatası ayrıca raporlanmalı; aksi hâlde hizalama metrik ölçek üretilemediğini gizler.</p></section>
  <section class="card"><h2>Diğer harita türleri ve ortak ölçütler</h2>${t(['Harita türü', 'Ölçütler'], [
    ['Occupancy grid', 'IoU, precision, recall, kaçırılan engel oranı'], ['Semantik', 'mIoU, sınıf bazlı F1, sınır hatası'], ['Monoküler derinlik', 'AbsRel, RMSE, δ1/δ2/δ3'],
    ['Stereo derinlik', 'Disparite EPE, bad-pixel oranı'], ['Termal / multispektral', 'Sıcaklık MAE, NDVI hatası, bant hizalama'],
    ['Hepsi', 'İşlem süresi, bellek, veri miktarı (MB/dk), başarısızlık oranı, enerji (J/kare)'],
  ])}
  <p class="small muted">Reprojection error tek başına yeterli değildir: algoritma kendi noktalarına çok iyi uyup fiziksel dünyaya göre hatalı bir harita üretebilir. Masaüstü GPU'daki FPS Jetson'daki FPS'i göstermez; gerçek zamanlı gereksinim varsa hedef cihazda ölçülmelidir.</p></section>`;
}
