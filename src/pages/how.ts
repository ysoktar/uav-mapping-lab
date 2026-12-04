// Nasıl çalışır: her yaklaşımın adım adım, resimli ve gerçek fotoğraflı anlatımı.
// Gerçek örnekler helenenschacht uçuşunun fotoğraflarıyla tarayıcıda çizilir (aynı yol şeridinden 28. ve 31. fotoğraflar, 17 m arayla).
import { fmt } from '../ui/dom';

interface Frame { file: string; east: number; north: number; relAlt: number; gimbalYaw: number; gimbalPitch: number }
interface Meta { width: number; focalPx: number; frames: Frame[] }
const BASE = 'data/helenenschacht/';
const A = 28, B = 31;

const svgCam = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-16" y="-10" width="32" height="20" rx="4" fill="var(--text)"/><circle cx="0" cy="10" r="6" fill="var(--text-2)"/><rect x="-26" y="-14" width="52" height="5" rx="2" fill="var(--text-2)"/></g>`;

const FIG_FOOTPRINT = `<svg viewBox="0 0 560 280" class="fig" role="img" aria-label="Kamera, irtifa ve yerde kaplanan alan">
  <defs><marker id="ar" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--text)"/></marker></defs>
  <line x1="40" y1="220" x2="520" y2="220" stroke="var(--text-2)" stroke-width="2"/>
  <path d="M280 52 L140 220 L420 220 Z" fill="var(--s1)" fill-opacity="0.12" stroke="var(--s1)" stroke-dasharray="5 4"/>
  ${svgCam(280, 42)}
  <line x1="280" y1="58" x2="280" y2="220" stroke="var(--text-2)" stroke-dasharray="3 3"/>
  <text x="288" y="150" class="lbl">irtifa h</text>
  <path d="M254 83 A40 40 0 0 0 306 83" fill="none" stroke="var(--text)" stroke-width="1.5"/>
  <line x1="320" y1="96" x2="420" y2="96" stroke="var(--text-2)" stroke-width="1"/><text x="426" y="100" class="lbl">görüş açısı</text>
  <line x1="140" y1="240" x2="420" y2="240" stroke="var(--text)" marker-start="url(#ar)" marker-end="url(#ar)"/>
  <text x="280" y="262" text-anchor="middle" class="lbl">yerde kaplanan genişlik = 2 · h · tan(görüş açısı / 2)</text>
</svg>`;

const FIG_PARALLAX = `<svg viewBox="0 0 560 290" class="fig" role="img" aria-label="Ağacın tepesi iki fotoğrafta düz zeminde iki farklı yere düşer">
  <line x1="20" y1="240" x2="540" y2="240" stroke="var(--text-2)" stroke-width="2"/>
  <rect x="272" y="150" width="16" height="90" fill="#8a6a43"/><circle cx="280" cy="140" r="34" fill="var(--s6)" fill-opacity="0.85"/>
  ${svgCam(120, 40)}${svgCam(440, 40)}
  <line x1="120" y1="50" x2="280" y2="106" stroke="var(--s1)" stroke-width="2"/><line x1="280" y1="106" x2="374" y2="240" stroke="var(--s1)" stroke-width="2" stroke-dasharray="5 4"/>
  <line x1="440" y1="50" x2="280" y2="106" stroke="var(--s2)" stroke-width="2"/><line x1="280" y1="106" x2="186" y2="240" stroke="var(--s2)" stroke-width="2" stroke-dasharray="5 4"/>
  <circle cx="280" cy="106" r="5" fill="var(--text)"/>
  <circle cx="374" cy="240" r="7" fill="var(--s1)"/><circle cx="186" cy="240" r="7" fill="var(--s1)" fill-opacity="0"/><circle cx="186" cy="240" r="7" fill="var(--s2)"/>
  <text x="374" y="264" text-anchor="middle" class="lbl">1. fotoğrafa göre</text><text x="186" y="264" text-anchor="middle" class="lbl">2. fotoğrafa göre</text>
  <text x="120" y="82" text-anchor="middle" class="lbl">1. fotoğraf</text><text x="440" y="82" text-anchor="middle" class="lbl">2. fotoğraf</text>
  <line x1="286" y1="102" x2="330" y2="78" stroke="var(--text-2)"/><text x="334" y="76" class="lbl">ağacın tepesi</text>
  <text x="280" y="284" text-anchor="middle" class="lbl">düz zeminde aynı tepe iki ayrı yere düşer: haritada ağaç çift görünür</text>
</svg>`;

const FIG_TRI = `<svg viewBox="0 0 560 270" class="fig" role="img" aria-label="Aynı nokta birden çok fotoğrafta görülünce yeri üçgenlemeyle bulunur">
  <path d="M30 230 Q140 200 250 215 T540 205" fill="none" stroke="var(--text-2)" stroke-width="2"/>
  ${svgCam(90, 40)}${svgCam(280, 30)}${svgCam(470, 40)}
  <line x1="90" y1="50" x2="300" y2="212" stroke="var(--s1)" stroke-width="2"/><line x1="280" y1="40" x2="300" y2="212" stroke="var(--s2)" stroke-width="2"/><line x1="470" y1="50" x2="300" y2="212" stroke="var(--s3)" stroke-width="2"/>
  <circle cx="300" cy="212" r="7" fill="var(--s4)" stroke="var(--surface)" stroke-width="2"/>
  <text x="280" y="256" text-anchor="middle" class="lbl">aynı yer noktası: üç fotoğrafın ışınları tek noktada kesişir</text>
</svg>`;

const FIG_SPRING = `<svg viewBox="0 0 560 250" class="fig" role="img" aria-label="Toplu hizalama: fotoğraflar ortak noktalarla birbirine, GPS'le yere bağlı">
  ${[0, 1, 2].map((i) => `<rect x="${40 + i * 160}" y="${50 + (i % 2) * 16}" width="200" height="110" rx="4" fill="var(--s1)" fill-opacity="0.10" stroke="var(--s1)" stroke-width="1.5"/><text x="${50 + i * 160}" y="${68 + (i % 2) * 16}" class="lbl">${i + 1}. fotoğraf</text>`).join('')}
  ${[0, 1].map((i) => [0, 1].map((k) => { const x = 210 + i * 160, y = 95 + k * 40 + (i % 2) * 8; return `<circle cx="${x}" cy="${y}" r="4" fill="var(--s2)"/><path d="M${x} ${y} q3 -6 6 0 t6 0 t6 0 t6 0" fill="none" stroke="var(--s2)" stroke-width="2"/><circle cx="${x + 24}" cy="${y}" r="4" fill="var(--s2)"/>`; }).join('')).join('')}
  ${[0, 1, 2].map((i) => `<line x1="${140 + i * 160}" y1="${160 + (i % 2) * 16}" x2="${140 + i * 160}" y2="214" stroke="var(--s3)" stroke-width="2" stroke-dasharray="3 3"/><path d="M${140 + i * 160} 222 l-6 -10 a7 7 0 1 1 12 0 z" fill="var(--s3)"/>`).join('')}
  <text x="40" y="24" class="lbl">turuncu yay: iki fotoğraftaki aynı nokta; hizalama bunları üst üste getirmeye çalışır</text>
  <text x="40" y="244" class="lbl">yeşil iğne: GPS'in söylediği konum; fotoğraf ondan çok uzaklaşamaz</text>
</svg>`;

const FIG_RTK = `<svg viewBox="0 0 560 280" class="fig" role="img" aria-label="RTK: baz istasyonu GPS hatasını ölçer ve telsizle uçağa gönderir">
  ${[90, 260, 450].map((x, i) => `<g transform="translate(${x} ${30 + (i % 2) * 10})"><rect x="-10" y="-6" width="20" height="12" fill="var(--text-2)"/><rect x="-30" y="-3" width="16" height="6" fill="var(--s1)"/><rect x="14" y="-3" width="16" height="6" fill="var(--s1)"/></g>`).join('')}
  <text x="20" y="18" class="lbl">uydular</text>
  ${[90, 260, 450].map((x, i) => `<line x1="${x}" y1="${36 + (i % 2) * 10}" x2="130" y2="174" stroke="var(--s1)" stroke-opacity="0.3"/><line x1="${x}" y1="${36 + (i % 2) * 10}" x2="430" y2="124" stroke="var(--s1)" stroke-opacity="0.3"/>`).join('')}
  <line x1="40" y1="240" x2="540" y2="240" stroke="var(--text-2)" stroke-width="2"/>
  <g transform="translate(130 240)"><line x1="0" y1="0" x2="-18" y2="-52" stroke="var(--text)" stroke-width="2"/><line x1="0" y1="0" x2="18" y2="-52" stroke="var(--text)" stroke-width="2"/><line x1="0" y1="0" x2="0" y2="-54" stroke="var(--text)" stroke-width="2"/><rect x="-14" y="-68" width="28" height="12" rx="3" fill="var(--s4)"/></g>
  <text x="130" y="262" text-anchor="middle" class="lbl">baz istasyonu (tripod üstünde)</text>
  <g transform="translate(430 132)"><rect x="-22" y="-6" width="44" height="12" rx="4" fill="var(--text)"/><line x1="-40" y1="-10" x2="40" y2="-10" stroke="var(--text-2)" stroke-width="3"/></g>
  <text x="430" y="160" text-anchor="middle" class="lbl">uçak</text>
  <path d="M150 172 Q290 120 400 132" fill="none" stroke="var(--s2)" stroke-width="3" stroke-dasharray="8 6"/>
  <text x="290" y="190" text-anchor="middle" class="lbl">telsizle düzeltme (her saniye)</text>
</svg>`;

export async function renderHow(root: HTMLElement) {
  root.innerHTML = `
  <section class="intro">
    <h1>Nasıl çalışır?</h1>
    <p>Haritayı yapan yöntemler adım adım, çizimlerle ve gerçek drone fotoğraflarıyla. Örnek fotoğraflar ormanlık bir yolun üstünden 50 m'den çekildi (OpenDroneMap helenenschacht, GPL-3.0).</p>
    <ol class="steps"><li><a href="#n-temel">Temel fikir</a></li><li><a href="#n-gps">Canlı GPS mozaiği</a></li><li><a href="#n-eslestirme">Ortak nokta eşleştirme</a></li><li><a href="#n-toplu">Toplu hizalama</a></li><li><a href="#n-sfm">Fotogrametri yazılımı</a></li><li><a href="#n-yuzey">Düz zemin ve yüzey modeli</a></li><li><a href="#n-rtk">RTK</a></li><li><a href="#n-olcum">Nasıl ölçtük</a></li></ol>
  </section>

  <section class="card step" id="n-temel">
    <h2>Temel fikir: üst üste binen fotoğraflar</h2>
    <p>Drone alanı şeritler hâlinde tarar ve sık sık fotoğraf çeker. Ardışık fotoğraflar birbirinin %70–80'ini tekrar görür. Harita, bu fotoğrafların her pikselini yerde doğru yere koyup birleştirmektir.</p>
    ${FIG_FOOTPRINT}
    <ul class="facts">
      <li><b>Bir fotoğrafın yerde kapladığı alan</b> irtifa ve görüş açısıyla büyür: örnek uçuşta 50 m'den ~62 × 41 m.</li>
      <li><b>Yerde bir pikselin boyu</b> (çözünürlük) = kaplanan genişlik / piksel sayısı. Örnek uçuşta 960 piksellik fotoğrafla 50 m'den ~6,5 cm; aynı kamera açısıyla 4000 piksellik fotoğrafta ~1,5 cm.</li>
      <li>Asıl zorluk: her fotoğrafın çekildiği anda kameranın <b>tam olarak nerede olduğunu ve nereye baktığını</b> bilmek. Yöntemlerin hepsi bu soruya farklı cevap verir.</li>
    </ul>
    <div class="howrow"><figure><img src="${BASE}028.jpg" alt="28. fotoğraf" loading="lazy"><figcaption>28. fotoğraf</figcaption></figure><figure><img src="${BASE}031.jpg" alt="31. fotoğraf" loading="lazy"><figcaption>31. fotoğraf: 17 m ileride, büyük kısmı aynı yer</figcaption></figure></div>
  </section>

  <section class="card step" id="n-gps">
    <h2>Canlı GPS mozaiği</h2>
    <p><b>Nasıl:</b> her fotoğraf çekildiği anda GPS konumu ve IMU'dan yön ve eğim okunur. Kameranın görüş açısı bilindiği için fotoğrafın yerde hangi dörtgeni kapladığı hesaplanır ve fotoğraf düz bir zemine o dörtgen olarak yapıştırılır. Hesap çok hafiftir; Jetson uçarken yapar, iniş anında harita hazırdır.</p>
    <p><b>Zayıf yanı:</b> GPS'in hatası doğrudan haritaya geçer. İki komşu fotoğrafın GPS hataları farklıysa, birleştikleri yerde yol kırılır, nesneler çift görünür. Aşağıda iki gerçek fotoğraf var. Hata 0 iken ikinci fotoğraf, iki fotoğraftaki ortak noktalara göre birinciye tam oturtuldu (doğru konum). Kaydırıcı ikinci fotoğrafa GPS hatası ekler:</p>
    <div class="demo"><div class="demo-ctl"><label class="num"><span>İkinci fotoğrafın GPS hatası</span><input type="range" id="gpsErr" min="0" max="5" step="0.25" value="2.5"><output id="gpsErrO"></output><small>m</small></label>
      <p class="small muted">RTK ~0,02 m · çift frekans ~1 m · sıradan GPS 2–4 m. Kesikli çizgi: iki fotoğrafın birleştiği dikiş.</p></div>
      <canvas id="seamDemo" width="760" height="520"></canvas></div>
  </section>

  <section class="card step" id="n-eslestirme">
    <h2>Ortak nokta eşleştirme</h2>
    <p><b>Nasıl:</b> bilgisayar her fotoğrafta köşe, leke gibi belirgin binlerce küçük nokta bulur ve her birini çevresindeki desene göre bir "parmak izi" ile tanımlar (SIFT, ORB, AKAZE; yapay zekâ ile SuperPoint). İki fotoğrafın parmak izleri karşılaştırılır; benzerleri aynı yer noktasıdır. Yanlış eşleşmeler geometriye uymadıkları için ayıklanır.</p>
    <canvas id="matchDemo" width="980" height="340"></canvas>
    <p class="small muted">Gerçek eşleşmeler: 28. ve 31. fotoğrafta aynı yeri gösteren 32 nokta (SIFT + geometri denetimi). Her çizgi iki fotoğraftaki aynı noktayı birleştirir.</p>
    <p>Eşleşmeler GPS'ten bağımsızdır: iki fotoğrafın birbirine göre nasıl durduğunu piksel düzeyinde söyler. Aşağıdaki iki yöntem bunu kullanır.</p>
  </section>

  <section class="card step" id="n-toplu">
    <h2>İki boyutlu toplu hizalama</h2>
    <p><b>Nasıl:</b> fotoğraflar önce GPS'le yerleştirilir. Sonra her fotoğrafın biraz kayabileceği, dönebileceği ve büyüyüp küçülebileceği kabul edilir. Bütün fotoğraflar için aynı anda şu sorulur: ortak noktalar haritada üst üste gelsin, ama hiçbir fotoğraf GPS'in söylediği yerden gereksiz uzaklaşmasın. Bu, fotoğrafları birbirine yaylarla bağlamaya benzer:</p>
    ${FIG_SPRING}
    <ul class="facts"><li><b>İyi yanı:</b> dikişler kapanır (Helenenschacht'ta 1–4 m'den ~20 cm'ye). Hesap saniyeler sürer.</li>
      <li><b>Zayıf yanı:</b> fotoğraflar düz bir kâğıt gibi kabul edilir. Arazi engebeliyse veya GPS kötüyse yaylar haritayı yavaş yavaş büker: dikişler kapanır ama harita bütün olarak çarpılır (yol düz değil kavisli görünür). Ölçümlerde sıradan GPS'le bu çarpılma metrelerce.</li></ul>
  </section>

  <section class="card step" id="n-sfm">
    <h2>Fotogrametri yazılımı (SfM: hareketten yapı)</h2>
    <p class="callout">Fotogrametri bir <b>yazılımdır</b>, bir sensör değil. OpenDroneMap gibi ücretsiz bir program, canlı mozaikte kullanılan aynı ucuz kameranın fotoğraflarını uçuştan sonra (ya da uçak başka görevleri uçarken Jetson'da) işler.</p>
    <p><b>Nasıl:</b> aynı yer noktası üç, dört, on fotoğrafta görülür. Her fotoğraftan o noktaya bir ışın çizilir; kamera konumları ve açıları doğruysa bütün ışınlar tek bir noktada kesişir. Fotogrametri yazılımı, bütün kameraların konumlarını, açılarını, lens bozulmasını ve on binlerce yer noktasının üç boyutlu yerini <b>aynı anda</b>, ışınlar en iyi kesişecek şekilde çözer.</p>
    ${FIG_TRI}
    <ol class="facts"><li><b>Eşleştirme:</b> bütün örtüşen fotoğraf çiftlerinde ortak noktalar.</li>
      <li><b>Model:</b> kameralar ve nokta bulutu (yukarıdaki çizim). Helenenschacht'ta 166 fotoğraftan 25 000 nokta, ortalama ışın hatası yarım piksel.</li>
      <li><b>Yüzey modeli:</b> noktalardan arazinin ve ağaçların yüzeyi.</li>
      <li><b>Ortofoto:</b> yüzeyin her noktası, onu en dik gören fotoğraftan boyanır. Sonuç: her yeri tepeden görülüyormuş gibi tek bir harita.</li></ol>
    <div class="callout"><b>GPS neden fark etmiyor?</b> Fotoğraflar birbirine kendi ortak noktalarıyla bağlandığı için modelin içi tutarlıdır; dikişler santimetre düzeyindedir. GPS yalnızca bütün modeli dünyaya oturtmak için kullanılır: modeli bir bütün olarak kaydırır, döndürür, ölçekler. GPS kötüyse harita dünyada birkaç metre kayar ama kendi içinde bozulmaz. SUAS bu kaymayı puanlamıyor.</div>
    <p><b>Özel sensör gerekmez.</b> Fotogrametri bir yazılımdır (ör. OpenDroneMap, açık kaynak, ücretsiz); canlı mozaikte kullanılan aynı kameranın fotoğraflarını işler. Piyasadaki yüz binlerce liralık "fotogrametri sensörleri" yalnızca daha iyi kameralardır, bu yöntem için şart değildir.</p>
    <p class="small muted">Bedeli: hesap ağırdır (Jetson'da dakikalar, tahmin) ve dokusu az zeminde (düz çimen, kum) ortak nokta bulunamazsa model kurulamaz.</p>
  </section>

  <section class="card step" id="n-yuzey">
    <h2>Düz zemin ve yüzey modeli</h2>
    <p>Canlı GPS mozaiği ve iki boyutlu hizalama dünyayı düz kabul eder. Oysa ağaçlar, binalar, tepeler vardır. Bir ağacın tepesi iki fotoğrafta farklı açılardan görülür; düz zemine izdüşürülünce iki ayrı yere düşer:</p>
    ${FIG_PARALLAX}
    <p>Bu yüzden düz zemin kabulüyle konum ne kadar iyi bilinirse bilinsin ağaçlar ve binalar dikiş yerlerinde çift ya da kesik görünür. Yüzey modeli kullanan ortofoto, ağacın tepesini gerçek yüksekliğinde tutar; iki fotoğraf aynı yere düşer. Helenenschacht'ta fotogrametri yazılımının ortofotosu düz zemine izdüşürüldüğünde ~45 cm, yüzey modeline izdüşürüldüğünde ~2,5 cm dikiş hatası verdi.</p>
    <p><b>Düz zemin varsaymayan seçenekler:</b></p>
    <ul class="facts"><li><b>Fotogrametri yazılımı ve yüzey modeli:</b> yazılım, arazinin yanında ağaçları ve binaları da kendi fotoğraflarından ölçer. En iyi sonuç, en ağır hesap.</li>
      <li><b>Canlı mozaik + hazır arazi yükseklik modeli:</b> fotoğraflar düz zemin yerine önceden indirilmiş arazi yüzeyine yerleştirilir. Hesap yine hafif, uçarken yapılır. Tepeleri ve eğimi düzeltir; ağaç ve binaları düzeltmez (yükseklik modeli çıplak zemindir). Bu seçenek için sahanın yükseklik modelinin uçuştan önce elimizde olması gerekir. Saha belli olunca indirilebilir: ABD'nin büyük kısmı için 1 m çözünürlüklü lidar verisi (USGS 3DEP), dünyanın her yeri için 30 m çözünürlüklü Copernicus verisi ücretsizdir. Model yoksa bu seçenek düz zemin kabulüyle çalışan canlı GPS mozaiğine döner; düz bir sahada ikisinin farkı küçüktür.</li></ul>
    <p class="callout"><b>Fotogrametri yazılımı dışarıdan yükseklik modeli istemez.</b> Yüzey modelini kendi fotoğraflarımızdan kendisi kurar; ağaçlar ve binalar da bu modelin içindedir.</p>
    <p>Engebeli arazide fark büyür: 37 m engebeli Waterbury uçuşunda düz zemin kabulüyle dikiş hatası RTK ile bile metrelerce çıktı.</p>
  </section>

  <section class="card step" id="n-rtk">
    <h2>RTK</h2>
    <p><b>Nasıl:</b> GPS hatasının büyük kısmı (atmosfer, uydu saati) birkaç kilometre içindeki iki alıcıda neredeyse aynıdır. Yerdeki baz istasyonu kendi konumunu bilir; uydulardan ölçtüğüyle arasındaki farkı her saniye hesaplar ve telsizle uçağa gönderir. Uçak aynı farkı kendi ölçümünden çıkarır ve baza göre santimetre doğruluğa iner.</p>
    ${FIG_RTK}
    <ul class="facts"><li><b>Baz kendi konumunu nereden biliyor?</b> Bilinen bir noktaya kurulmadıysa birkaç dakika ortalama alarak ölçer ("survey-in"). Kısa ölçümde bazın kendi hatası ~1–2 m kalır ve bütün harita o kadar kayar.</li>
      <li><b>SUAS'ta:</b> baz 45 dakikanın içinde kurulup ölçüm yapmalı; telsiz bağlantısı koparsa doğruluk düşer. Fotogrametri yazılımı kullanılıyorsa dikişe katkısı yok. Ölçülen sayılar ve öneri: <a href="#/">Karşılaştırma</a>.</li></ul>
  </section>

  <section class="card step" id="n-olcum">
    <h2>Nasıl ölçtük?</h2>
    <ol class="facts"><li>Her gerçek uçuşun fotoğraflarından, <b>GPS kullanmadan</b> fotogrametri yazılımıyla bir model kuruldu ve gerçek GPS'e oturtuldu. Bu model "gerçek geometri" kabul edildi.</li>
      <li>Her GPS türünün tipik hatası (yavaş kayan sapma + titreşim) ve IMU'nun yön ve eğim hatası rastgele eklendi; her yöntem 5 farklı rastgele hatayla çalıştırıldı.</li>
      <li><b>Dikiş hatası:</b> örtüşen fotoğraflarda modelden bağımsız bulunan ortak noktalar, yöntemin haritasında iki fotoğraftan kaç cm ayrı düşüyor. Yalnız zemindeki noktalar sayıldı.</li>
      <li><b>Çarpılma:</b> haritaya en iyi oturan döndürme, ölçek ve kaydırma çıkarıldıktan sonra kalan yer hatası.</li>
      <li><b>Fotogrametri yazılımının ortofotosu:</b> modelin noktalarından 2 m hücreli bir yüzey yapıldı ve fotoğraflar bu yüzeye izdüşürüldü (gerçek ortofotolar gibi). Her noktanın kendi gerçek yüksekliğine izdüşüm de ayrıca hesaplandı; bu ulaşılamaz bir alt sınır.</li></ol>
    <p><b>Adil mi?</b> Bütün yöntemlere aynı fotoğraflar, aynı lens kalibrasyonu, aynı GPS ve IMU hataları ve aynı ölçüm noktaları verildi. Ama "gerçek geometri" fotogrametri yazılımının kurduğu modelin kendisi olduğu için yazılımın kendi hataları görünmez; toplu hizalama yanlış eşleşmesiz noktalar kullanır; canlı mozaikte fotoğraf–GPS zaman kayması yok sayıldı. Bu iyimserlik payları yöntemler arasındaki 10–100 katlık farkın çok altında; sıralamayı değiştirmez, ama fotogrametri yazılımının santimetre değeri gerçek ortofotoda daha yüksek çıkabilir. Fotogrametri yazılımının çıkardığı haritanın şekli Helenenschacht'ta yerde ölçülmüş kontrol noktalarıyla ayrıca denetlendi: ~10–15 cm. Ayrıntı: <a href="#/">Karşılaştırma</a>, "Karşılaştırma ne kadar adil?".</p>
  </section>`;

  const meta: Meta = await fetch(BASE + 'meta.json').then((r) => r.json());
  const load = (i: number) => new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = BASE + meta.frames[i].file; });
  const [ia, ib] = await Promise.all([load(A), load(B)]);
  seamDemo(root, meta, ia, ib);
  matchDemo(root, ia, ib);
}

async function seamDemo(root: HTMLElement, meta: Meta, ia: HTMLImageElement, ib: HTMLImageElement) {
  const cv = root.querySelector<HTMLCanvasElement>('#seamDemo')!, g = cv.getContext('2d')!;
  const input = root.querySelector<HTMLInputElement>('#gpsErr')!, out = root.querySelector('#gpsErrO')!;
  const geo = (f: Frame) => {
    const yaw = f.gimbalYaw * Math.PI / 180, tilt = (90 + f.gimbalPitch) * Math.PI / 180, fwd = f.relAlt * Math.tan(tilt);
    return { x: f.east + Math.sin(yaw) * fwd, y: f.north + Math.cos(yaw) * fwd, yaw, mpp: f.relAlt / meta.focalPx / Math.cos(tilt) };
  };
  const a = geo(meta.frames[A]), b = geo(meta.frames[B]);
  // B'nin pikselleri → A'nın pikselleri: iki fotoğraftaki gerçek ortak noktalardan en küçük kareler afin dönüşümü.
  // Böylece hata 0 iken iki fotoğraf dikişte tam üst üste gelir (yalnız GPS hatası kaydırır).
  const seams: { width: number; pairs: [number, number, number[]][] } = await fetch(BASE + 'seams.json').then((r) => r.json());
  const pr = seams.pairs.find(([i, j]) => i === A && j === B);
  const M = pr ? fitAffine(pr[2], ia.width / seams.width) : null;
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, s = cv.width / 55; // 55 m genişlik
  const toCv = (x: number, y: number): [number, number] => [cv.width / 2 + (x - cx) * s, cv.height / 2 - (y - cy) * s];
  const placeA = () => { const [px, py] = toCv(a.x, a.y); g.translate(px, py); g.rotate(a.yaw); g.scale(a.mpp * s, a.mpp * s); g.translate(-ia.width / 2, -ia.height / 2); };
  const draw = () => {
    const e = Number(input.value); out.textContent = fmt(e, 2);
    const L0 = Math.hypot(b.x - a.x, b.y - a.y), dx = -e * (b.y - a.y) / L0, dy = e * (b.x - a.x) / L0; // yola dik yönde
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1d2024'; g.fillRect(0, 0, cv.width, cv.height);
    placeA(); g.drawImage(ia, 0, 0);
    // ikinci fotoğraf: iki merkezin orta dikmesinin öte yanı (dikiş)
    const [ax, ay] = toCv(a.x, a.y), [bx, by] = toCv(b.x, b.y);
    const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = bx - ax, ny = by - ay, L = Math.hypot(nx, ny), ux = nx / L, uy = ny / L;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath();
    const far = 2000; g.moveTo(mx - uy * far, my + ux * far); g.lineTo(mx + uy * far, my - ux * far); g.lineTo(mx + uy * far + ux * far, my - ux * far + uy * far); g.lineTo(mx - uy * far + ux * far, my + ux * far + uy * far); g.closePath(); g.clip();
    g.translate(dx * s, -dy * s);
    if (M) { placeA(); g.transform(M[0], M[3], M[1], M[4], M[2], M[5]); }
    else { const [px, py] = toCv(b.x, b.y); g.translate(px, py); g.rotate(b.yaw); g.scale(b.mpp * s, b.mpp * s); g.translate(-ib.width / 2, -ib.height / 2); }
    g.drawImage(ib, 0, 0); g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = '#ffffff'; g.setLineDash([8, 6]); g.lineWidth = 2; g.beginPath(); g.moveTo(mx - uy * far, my + ux * far); g.lineTo(mx + uy * far, my - ux * far); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(10, 10, 300, 30); g.fillStyle = '#fff'; g.font = '14px system-ui';
    g.fillText(e === 0 ? 'GPS hatası yok: dikişte kayma 0' : `Dikişte kayma: ${fmt(e, 2)} m ≈ ${fmt(e / a.mpp, 0)} piksel`, 20, 30);
  };
  input.addEventListener('input', draw); draw();
}

/** Eşleşmelerden (x1,y1,x2,y2,...) B→A afin dönüşümü [a,b,c,d,e,f]: xA = a·xB + b·yB + c, yA = d·xB + e·yB + f. */
function fitAffine(p: number[], k: number): number[] {
  const N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], rx = [0, 0, 0], ry = [0, 0, 0];
  for (let i = 0; i < p.length; i += 4) {
    const v = [p[i + 2] * k, p[i + 3] * k, 1], X = p[i] * k, Y = p[i + 1] * k;
    for (let r = 0; r < 3; r++) { rx[r] += v[r] * X; ry[r] += v[r] * Y; for (let c = 0; c < 3; c++) N[r][c] += v[r] * v[c]; }
  }
  return [...solve3(N, rx), ...solve3(N, ry)];
}
function solve3(A: number[][], y: number[]): number[] {
  const det = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(A);
  return [0, 1, 2].map((c) => det(A.map((row, r) => row.map((v, j) => (j === c ? y[r] : v)))) / D);
}

async function matchDemo(root: HTMLElement, ia: HTMLImageElement, ib: HTMLImageElement) {
  const cv = root.querySelector<HTMLCanvasElement>('#matchDemo')!, g = cv.getContext('2d')!;
  const seams: { pairs: [number, number, number[]][] } = await fetch(BASE + 'seams.json').then((r) => r.json());
  const pr = seams.pairs.find(([i, j]) => i === A && j === B); if (!pr) return;
  const w = 480, h = Math.round(w * ia.height / ia.width), sc = w / ia.width, gap = 20;
  cv.height = h; g.drawImage(ia, 0, 0, w, h); g.drawImage(ib, w + gap, 0, w, h);
  const cols = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#ff2d92', '#ffffff'];
  const p = pr[2];
  for (let k = 0; k < p.length; k += 4) {
    const c = cols[(k / 4) % cols.length];
    const x1 = p[k] * sc, y1 = p[k + 1] * sc, x2 = w + gap + p[k + 2] * sc, y2 = p[k + 3] * sc;
    g.strokeStyle = c; g.lineWidth = 1.2; g.globalAlpha = 0.8; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.globalAlpha = 1;
    for (const [x, y] of [[x1, y1], [x2, y2]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1; g.stroke(); }
  }
}
