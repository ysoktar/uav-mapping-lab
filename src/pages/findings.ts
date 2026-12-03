import { ALGOS, AlgoId, Metrics } from '../lab/types';
import { ALGO_COLOR, lineChart } from '../ui/charts';
import { $, $$, esc, fmt } from '../ui/dom';
import { bindMapTips, dotStrip, mapView, MapVisual, scatter, Stat, statTiles, Zone } from '../ui/viz';
import { badge, judge, legendCard, type Verdict } from '../data/verdict';
import { glossaryBox, term } from '../data/glossary';
import { competitionCard } from '../data/competitions';

interface Row { scenario: string; algo: AlgoId; metrics: Metrics; errPerFrame?: (number | null)[]; visual?: MapVisual | null }
interface Bundle { generatedAt: string; commit: string | null; scenarios: { id: string; label: string; group?: string; config: Record<string, unknown> }[]; results: Row[] }
type Get = (sc: string, a: AlgoId) => Row | undefined;

const name = (a: string) => ALGOS.find((x) => x.id === a)?.name ?? a;
const m1 = (v: number | undefined, d = 1) => `${fmt(v ?? NaN, d)} m`;
const VIS: AlgoId[] = ['orb', 'akaze', 'lk', 'sp_lg', 'disk_lg'];
const MAP_ZONES: Zone[] = [[0, 1, 'iyi'], [1, 3, 'orta'], [3, 1e9, 'kotu']];
const DRIFT_ZONES: Zone[] = [[0, 5, 'iyi'], [5, 20, 'orta'], [20, 1e9, 'kotu']];
type MF = (sc: string, a: AlgoId) => Metrics | undefined;
/** GPS türleri: [ad, açıklama, temel senaryo, "her yöntem GPS ile birleştirilmiş" senaryosu] */
const GRADES: [string, string, string, string][] = [
  ['RTK GPS', 'santimetre; yerde baz istasyonu ister', 'gercek-960', 'gercek-960-fuse'],
  ['Çift frekanslı GPS', 'RTK yok; ~1 m hata (ör. L1+L5 alıcı)', 'gercek-960-cift', 'gercek-960-cift-fuse'],
  ['Sıradan GPS', 'RTK yok; ~2–4 m hata (tek frekans)', 'gercek-960-gnss', 'gercek-960-gnss-fuse'],
];
/** Yöntem sütunları: [başlık, alt başlık, algoritma, hangi senaryodan (temel/füzyon)] */
const COLS: [string, string, AlgoId, 'base' | 'fuse'][] = [
  ['Yalnız GPS', 'fotoğraf eşleştirme yok', 'gnss_imu', 'base'],
  ['GPS + ORB', 'canlı, hafif', 'fusion', 'base'],
  ['GPS + AKAZE', 'canlı, orta', 'akaze', 'fuse'],
  ['GPS + optik akış', 'canlı, hafif', 'lk', 'fuse'],
  ['GPS + SuperPoint', 'yapay zekâ, GPU ister', 'sp_lg', 'fuse'],
  ['Toplu hizalama', 'uçuştan sonra, AKAZE', 'toplu', 'base'],
];
const cell = (g: [string, string, string, string], c: (typeof COLS)[number]) => [c[3] === 'base' ? g[2] : g[3], c[2]] as [string, AlgoId];

export async function renderFindings(root: HTMLElement) {
  root.innerHTML = `
  <section class="intro">
    <h1>Haritalama için hangi donanım gerekli?</h1>
    <p>SUAS 2027 ve TEKNOFEST 2027 için: bir drone'un dik açıyla çektiği 166 gerçek fotoğrafı 3 GPS türü × 6 yöntemle (ve GPS'siz 4 yöntemle) birleştirip harita yapıyoruz.
    Her haritada üç şeyi ölçüyoruz: fotoğraflar arasındaki dikişler görünüyor mu, harita dünyada doğru yerde mi, haritanın şekli doğru mu. Böylece hangi parçanın (GPS türü, kamera, bilgisayar) neye yaradığını görüyoruz.
    Elimizde gerçek fotoğrafı olmayan durumlar (kamera gövdeye sabit, titreşim, kum zemin) en altta bilgisayar simülasyonuyla deneniyor.
    Altı çizili terimlerin üzerine gelin veya dokunun, açıklaması çıkar.</p>
  </section>
  <div id="body"><p class="muted">Yükleniyor…</p></div>`;
  const body = $('#body', root);
  let b: Bundle;
  try {
    const r = await fetch('bench/results.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error();
    b = await r.json();
  } catch {
    body.innerHTML = '<section class="card"><p>Sonuç dosyası bulunamadı. Yerelde üretmek için: <code>npm run build && npm run bench</code></p></section>';
    return;
  }
  const get: Get = (sc, a) => b.results.find((x) => x.scenario === sc && x.algo === a);
  const M = (sc: string, a: AlgoId) => get(sc, a)?.metrics;
  const real = b.scenarios.filter((s) => s.group === 'gercek');
  const sim = b.scenarios.filter((s) => s.group !== 'gercek');
  const stamp = `GitHub Actions ile üretildi · ${new Date(b.generatedAt).toLocaleDateString('tr-TR')}${b.commit ? ` · ${esc(b.commit.slice(0, 7))}` : ''}`;

  body.innerHTML = (real.length ? `
  ${summary(M)}
  ${competitionCard()}
  ${kpis(M)}
  ${legendCard(['seam', 'mapErr', 'drift', 'match', 'speed'])}
  ${glossaryBox(['gnss', 'rtk', 'imu', 'gcp', 'eslestirme', 'dikis', 'toplu', 'derin', 'ortusme'])}
  <section class="card">
    <h2>Bütün kombinasyonlar</h2>
    <p class="muted">Satır: drone'daki GPS. Sütun: fotoğrafların nasıl birleştirildiği. Üstteki düğmeyle hangi ölçütün gösterileceğini seçin. Her hücre aynı 166 fotoğraftan kurulmuş ayrı bir harita.</p>
    <div class="seg" id="mxSeg"></div>
    <p class="small" id="mxHelp"></p>
    <div id="matrix"></div>
    <ul class="findings" id="mxNotes"></ul>
  </section>
  <section class="card">
    <h2>Harita dünyada doğru yerde mi?</h2>
    <p class="muted">Arazide yeri ölçülmüş 5 ${term('gcp', 'kontrol noktası')} 35 fotoğrafta görünüyor. Her nokta, bu görüntülerden birinin haritada gerçek yerinden kaç metre kaydığı; siyah çizgi ortalaması. Sola yakın = daha doğru. Bu noktalar haritayı kurarken kullanılmıyor, yalnızca not vermek için (yarışmada da böyle bir nokta olmayacak). Yarışmalarda bu doğrudan puanlanmıyor (yukarıya bakın); harita üzerinden koordinat verilecekse önemli.</p>
    <div id="strip"></div>
    <ul class="findings" id="accNotes"></ul>
  </section>
  <section class="card">
    <h2>Haritanın kendisi</h2>
    <p class="muted">Aynı fotoğraflardan farklı yöntemlerle kurulan ${term('mozaik', 'harita görüntüsü')}. Düzgün görünen harita doğru harita demek değildir; sarı çizgilere bakın. Beyaz çizgi drone'un gerçek uçuş yolu (RTK GPS kaydı), renkli çizgi yöntemin bulduğu yol; sarı çizgiler kontrol noktalarındaki kayma (gerçek ölçekte).</p>
    <div class="seg" id="mapSeg"></div>
    <div class="mapmeta" id="mapMeta"></div>
    <div class="mapbox" id="map"></div>
    <div class="maplegend"><span><i style="background:#fff;outline:1px solid #0004"></i>Gerçek uçuş yolu</span><span><i id="mapCol"></i>Yöntemin bulduğu yol</span><span><i class="ring"></i>Kontrol noktasının gerçek yeri</span><span><i style="background:#ffd60a"></i>Haritadaki kayma</span></div>
  </section>
  <section class="card">
    <h2>Fotoğrafları birleştirme: hangi yöntem?</h2>
    <p class="muted">GPS hiç kullanılmasaydı ve sadece ${term('eslestirme', 'fotoğrafları birbirine ekleyerek')} ilerleseydik hata ne kadar birikirdi, işlem ne kadar sürerdi? Burada ${term('orb', 'klasik yöntemler')} ile ${term('derin', 'yapay zekâlı yöntemler')} karşılaştırılıyor.</p>
    <ul class="findings" id="visNotes"></ul>
    <div id="scatter"></div>
    <div id="drift"></div>
    <details><summary>Tablo olarak</summary><div id="visTable"></div></details>
  </section>` : '') + simSection(M, sim, b) + `
  <section class="card">
    <h2>Veri ve yöntem</h2>
    <ul class="small">
      <li><b>Gerçek uçuş:</b> <a href="https://github.com/OpenDroneMap/odm_data_helenenschacht" target="_blank" rel="noopener">OpenDroneMap helenenschacht</a> veri seti (GPL-3.0). Autel EVO II Pro RTK, 50 m irtifa, 20 MP fotoğraf, yaklaşık 5,6 m'de bir çekim; çim, ağaç ve yol. Fotoğraflar 960 px'e küçültüldü. Uçuşun sonundaki 10 eğik (45°) fotoğraf düz haritaya oturmadığı için kullanılmadı; geriye 166 fotoğraf kalıyor.</li>
      <li><b>Kontrol noktası hatası:</b> arazide ölçülmüş 5 noktanın 35 fotoğraftaki konumu, yöntemin ürettiği haritada nereye düşüyor? Kamera modelinden bağımsız, en güvenilir ölçüt.</li>
      <li><b>Sıradan / çift frekanslı GPS:</b> uçuşun RTK konumlarına, zamanla yavaş değişen ~2,5 m (çift frekansta ~1 m) hata ve yön açısına ~1,5° (~1°) hata eklendi. Bütün senaryolar aynı hata dizisini kullanır.</li>
      <li><b>Dikiş hatası:</b> örtüşen 868 fotoğraf çiftinde (730'u yan şeritlerden) SIFT ile bulunmuş güvenilir ortak noktalar, yöntemin haritasında iki fotoğraftan iki ayrı yere düşüyor mu? Bu noktaları hiçbir yöntem kullanmıyor; yalnızca ölçüm için. Çift başına medyan, bütün çiftlerin ortalaması.</li>
      <li><b>Şekil hatası:</b> kontrol noktası hatası, bütün haritanın ortak kayması çıkarıldıktan sonra. Harita kendi içinde ne kadar doğru, onu gösterir.</li>
      <li><b>Toplu hizalama:</b> uçuş bittikten sonra, sensörün söylediği konuma göre her fotoğraf 30 m içindeki en yakın 8 komşusuyla (yan şeritler dahil) AKAZE ile eşleştirilir. GPS hatasıyla açıklanamayacak kadar tutarsız eşleşmeler (çoğu ağaç tepeleri) atılır; her fotoğrafa bir kayma, dönüş ve ölçek düzeltmesi bulunur (aykırı değerlere dayanıklı en küçük kareler). GPS yalnızca genel konumu sabitler. OpenDroneMap gibi tam fotogrametri bunun daha kapsamlı halidir (3B arazi, kamera kalibrasyonu).</li>
      <li><b>Derin öğrenme:</b> SuperPoint/DISK + LightGlue, <a href="https://github.com/fabio-sim/LightGlue-ONNX" target="_blank" rel="noopener">LightGlue-ONNX</a> modelleriyle tarayıcıda (ONNX Runtime, WebAssembly, 4 iş parçacığı) çalıştı. SuperPoint ağırlıkları yalnızca ticari olmayan kullanıma açık; ürün için DISK (Apache-2.0) veya kendi eğitilmiş modeliniz gerekir. GPU'da (ör. Jetson, TensorRT) çok daha hızlı çalışır; bunu ölçmedik.</li>
      <li>Görüntü eşleştirme ardışık iki fotoğraf arasında yapılır (canlı sistemin yapacağı gibi). Uçuş sonrası tam fotogrametri (ör. OpenDroneMap) bütün fotoğrafları birlikte çözdüğü için daha doğrudur.</li>
      <li>${stamp}</li>
    </ul>
  </section>`;
  if (real.length) { matrix(root, M); accuracy(root, get); maps(root, get); matching(root, get, M, real); }
}

/** RTK'sız satırlardaki (çift frekanslı, sıradan GPS) en iyi kombinasyon: f en düşük olan. */
function bestNoRtk(M: MF, f: (m: Metrics) => number | undefined): { label: string; m: Metrics; v: number } | null {
  let best: { label: string; m: Metrics; v: number } | null = null;
  for (const g of GRADES.slice(1)) for (const c of COLS) {
    const m = M(...cell(g, c)); const v = m ? f(m) ?? NaN : NaN;
    if (Number.isFinite(v) && (!best || v < best.v)) best = { label: c[2] === 'gnss_imu' ? g[0] : `${g[0]} + ${c[0].replace('GPS + ', '')}`, m: m!, v };
  }
  return best;
}

function kpis(M: MF): string {
  const rtk = M('gercek-960', 'gnss_imu'), std = M('gercek-960-gnss', 'gnss_imu');
  const orb = M('gercek-960', 'orb'), sp = M('gercek-960', 'sp_lg');
  const items: Stat[] = [];
  const bs = bestNoRtk(M, (m) => m.seamErr), br = bestNoRtk(M, (m) => m.relErr);
  if (bs) items.push({ value: m1(bs.v, 2), label: `${term('dikis', 'Dikiş hatası')}, RTK'sız en iyi: ${esc(bs.label)}`, note: `RTK GPS: ${m1(rtk?.seamErr, 2)}. Yalnız sıradan GPS: ${m1(std?.seamErr, 2)}.`, badge: badge(judge('seam', bs.v)) });
  if (br) items.push({ value: m1(br.v, 2), label: `Şekil hatası (kayma çıkarılınca), RTK'sız en iyi: ${esc(br.label)}`, note: 'Harita kendi içinde ne kadar doğru (SUAS haritasında ölçeğin ve şeklin doğruluğu).', badge: badge(judge('mapErr', br.v)) });
  if (std) items.push({ value: m1(std.gcpErr), label: `Konum hatası, sıradan ${term('gnss', 'GPS')} ile`, note: `${term('rtk', 'RTK GPS')} ile ${m1(rtk?.gcpErr, 2)}. Harita bütünüyle bu kadar kayık; yarışmalarda doğrudan puanlanmıyor.`, badge: badge(judge('mapErr', std.gcpErr!)) });
  const best = sp && Number.isFinite(sp.driftPer100) ? sp : orb;
  if (best) items.push({ value: m1(best.driftPer100, 0), label: `GPS olmadan 100 m'de ${term('sapma', 'sapma')}, en iyi yöntemle (${esc(name(best === sp ? 'sp_lg' : 'orb'))})`,
    note: orb && best !== orb ? `Klasik yöntemle (ORB) ${m1(orb.driftPer100, 0)}` : '', badge: badge(judge('drift', best.driftPer100!)) });
  return statTiles(items);
}

/** En üstteki kısa cevap: verilerden üretilir, her madde iyi/kötü etiketli. */
function summary(M: MF): string {
  const rtk = M('gercek-960', 'gnss_imu'), std = M('gercek-960-gnss', 'gnss_imu'), cift = M('gercek-960-cift', 'gnss_imu');
  const stdT = M('gercek-960-gnss', 'toplu'), ciftT = M('gercek-960-cift', 'toplu');
  const orb = M('gercek-960', 'orb'), sp = M('gercek-960', 'sp_lg');
  const li: string[] = [];
  const bs = bestNoRtk(M, (m) => m.seamErr);
  if (bs && rtk && Number.isFinite(rtk.seamErr)) {
    const close = bs.v <= rtk.seamErr! * 1.3;
    li.push(`${badge(judge('seam', bs.v))} <b>SUAS haritası (dikişler):</b> RTK GPS ${m1(rtk.seamErr, 2)}, RTK'sız en iyisi ${esc(bs.label)} ${m1(bs.v, 2)}${stdT ? `, sıradan GPS + toplu hizalama ${m1(stdT.seamErr, 2)}` : ''}${std ? `, yalnız sıradan GPS ${m1(std.seamErr, 2)}` : ''}. `
      + (close ? 'RTK\'sız da RTK\'ya yakın dikiş kalitesi mümkün.' : 'RTK dikişte hâlâ açık ara önde; RTK\'sız gidilecekse en azından çift frekanslı GPS ve uçuş sonrası toplu hizalama gerekiyor.'));
  }
  if (std) {
    const v: Verdict = std.gcpErr! < 10 / 3 ? { level: 'iyi', text: '10 m puan yarıçapının üçte birinden küçük' } : { level: 'orta', text: '10 m yarıçapın içinde ama payı az' };
    li.push(`${badge(v)} <b>TEKNOFEST (haritalama yok):</b> hedef, görüldüğü tek fotoğraftan GPS ve kamera açısıyla konumlanır. Sıradan GPS ile bu hata ${m1(std.gcpErr, 1)}${cift ? `, çift frekanslı ile ${m1(cift.gcpErr, 1)}` : ''}; yük 10 m (döner kanat) / 20 m (sabit kanat) içinde ölçülüyor ve hedef ile bırakma aynı GPS ile yapıldığından ortak kayma büyük ölçüde birbirini götürür. RTK ve fotoğraf eşleştirme şart değil; yüksüz ağırlık puanı için haritalama parçaları (LiDAR, RTK) çıkarılabilir.`);
  }
  if (rtk && std) li.push(`${badge(judge('mapErr', std.gcpErr!))} <b>Haritanın dünyadaki yeri</b> yalnızca GPS'e bağlı: sıradan GPS ${m1(std.gcpErr, 1)}${cift ? `, çift frekanslı ${m1(cift.gcpErr, 1)}` : ''}, RTK ${m1(rtk.gcpErr, 1)}. Fotoğraf eşleştirme bunu düzeltemez${stdT ? ` (sıradan GPS + toplu hizalama ${m1(stdT.gcpErr, 1)})` : ''}. Yalnızca haritadan dünya koordinatı okunacaksa (ör. SUAS'ta yürüyüşçünün konumu) önemli.`);
  if (orb) li.push(`${badge(judge('drift', (sp ?? orb).driftPer100!))} <b>GPS kesilirse</b> (Sürü İHA şartnamesi bunu açıkça söylüyor), yalnız fotoğraflarla ilerlemek en iyi yöntemle 100 m'de ~${fmt((sp ?? orb).driftPer100!, 0)} m kayma. Kısa kesintiyi idare eder, GPS'in yerini tutmaz.`);
  const T = ciftT ?? stdT;
  if (T) { const tot = T.msPerFrame * T.frames / 1000; li.push(`${badge({ level: tot < 900 ? 'iyi' : 'orta', text: 'SUAS görev süresi 45 dakika' })} <b>Toplu hizalama</b> ${T.frames} fotoğraf için tarayıcıda toplam ~${fmt(tot / 60, 1)} dk sürüyor. SUAS'ın 45 dakikasına sığar; inişten hemen sonra yer istasyonu bilgisayarında çalıştırılabilir.`); }
  return `<section class="card"><h2>Kısaca</h2><ul class="verdicts">${li.map((x) => { const i = x.indexOf('</span>') + 7; return `<li>${x.slice(0, i)}<span>${x.slice(i).trim()}</span></li>`; }).join('')}</ul>
    <p class="small muted">Bu veri ağaçlık, hafif engebeli bir orman yolu: ağaç tepeleri farklı açılardan farklı yere düştüğü için RTK bile ~${m1(rtk?.seamErr, 1)} dikiş hatası veriyor. Açık, düz bir yarışma sahasında bütün sayılar küçülür; yöntemlerin sıralaması büyük ihtimalle aynı kalır.</p></section>`;
}

/** Bütün kombinasyonlar tablosu: GPS türü × yöntem, seçilebilir ölçüt. */
function matrix(root: HTMLElement, M: MF) {
  const metrics: [string, string, (m: Metrics) => number, (v: number) => ReturnType<typeof judge>, (v: number) => string][] = [
    ['Dikiş hatası', "Fotoğrafların birleştiği yerlerde aynı nokta kaç metre ayrı düşüyor. SUAS hakeminin gördüğü bu. Düşük olan iyi.", (m) => m.seamErr ?? NaN, (v) => judge('seam', v), (v) => m1(v, 2)],
    ['Konum hatası', 'Harita dünyada kaç metre kayık (kontrol noktalarında). Düşük olan iyi.', (m) => m.gcpErr ?? NaN, (v) => judge('mapErr', v), (v) => m1(v, 2)],
    ['Şekil hatası', 'Haritanın ortak kayması çıkarılınca kalan hata: harita kendi içinde ne kadar doğru. Düşük olan iyi.', (m) => m.relErr ?? NaN, (v) => judge('mapErr', v), (v) => m1(v, 2)],
    ['Süre', "Fotoğraf başına işlem süresi (tarayıcıda). Drone 2 sn'de bir fotoğraf çekiyor; altındaysa uçuş sırasında yetişir. Toplu hizalamada toplam süre fotoğraf sayısına bölündü.", (m) => m.msPerFrame, (v) => judge('speed', v), (v) => (v < 1000 ? `${fmt(v, 0)} ms` : `${fmt(v / 1000, 1)} sn`)],
  ];
  const host = $('#matrix', root);
  const render = (k: number) => {
    const [, help, get, jd, show] = metrics[k];
    $('#mxHelp', root).textContent = help;
    host.innerHTML = `<div class="tablewrap"><table class="metrics results matrix"><thead><tr><th></th>${COLS.map((c) => `<th>${esc(c[0])}<small class="muted" style="display:block;font-weight:400">${esc(c[1])}</small></th>`).join('')}</tr></thead><tbody>
      ${GRADES.map((g) => `<tr><th class="rowh">${esc(g[0])}<small>${esc(g[1])}</small></th>${COLS.map((c) => {
        const m = M(...cell(g, c));
        const v = m ? get(m) : NaN;
        if (!Number.isFinite(v)) return '<td class="num muted">—</td>';
        const j = jd(v);
        return `<td class="num v-${j?.level}" title="${esc(j?.text ?? '')}"><span class="big">${show(v)}</span> ${badge(j, true)}</td>`;
      }).join('')}</tr>`).join('')}
      </tbody></table></div>
      <p class="small muted">Renk ve simge: ✓ iyi, ~ idare eder, ✕ kötü (sınırlar "Sayılar nasıl okunur?" kartında). Bütün hücreler 960 px fotoğraflarla. GPS'siz sonuçlar aşağıda "Fotoğrafları birleştirme" bölümünde.</p>`;
    $$('#mxSeg button', root).forEach((x) => x.classList.toggle('on', Number(x.dataset.i) === k));
  };
  $('#mxSeg', root).innerHTML = metrics.map((x, i) => `<button data-i="${i}">${esc(x[0])}</button>`).join('');
  $$('#mxSeg button', root).forEach((x) => x.addEventListener('click', () => render(Number(x.dataset.i))));
  render(0);
  // notlar
  const notes: string[] = [];
  const row = (gi: number, f: (m: Metrics) => number) => COLS.map((c) => { const m = M(...cell(GRADES[gi], c)); return { c, v: m ? f(m) : NaN }; }).filter((x) => Number.isFinite(x.v));
  const seamStd = row(2, (m) => m.seamErr ?? NaN);
  if (seamStd.length > 2) {
    const s0 = seamStd.find((x) => x.c[2] === 'gnss_imu'), sb = [...seamStd].sort((a, b) => a.v - b.v)[0];
    const seq = seamStd.filter((x) => x.c[3] === 'fuse' || x.c[2] === 'fusion');
    const seqBest = [...seq].sort((a, b) => a.v - b.v)[0];
    const top = seamStd.find((x) => x.c[2] === 'toplu');
    if (s0 && top && seqBest) notes.push(top.v < seqBest.v * 0.9
      ? `<b>Dikişleri kapatan şey yan şeritleri de eşleştirmek.</b> Sıradan GPS'te dikiş hatası yalnız GPS ile ${m1(s0.v, 2)}, ardışık eşleştirmenin en iyisiyle (${esc(seqBest.c[0])}) ${m1(seqBest.v, 2)}, toplu hizalamayla ${m1(top.v, 2)}. Ardışık eşleştirme yalnızca bir önceki fotoğrafa bakıyor; yan şeritteki komşusuyla arasındaki kayma kalıyor.`
      : `Sıradan GPS'te dikiş hatası yalnız GPS ile ${m1(s0.v, 2)}, ardışık eşleştirmenin en iyisiyle (${esc(seqBest.c[0])}) ${m1(seqBest.v, 2)}, toplu hizalamayla ${m1(top.v, 2)}; en iyisi ${esc(sb.c[0])}.`);
  }
  const absAll = GRADES.map((g, gi) => ({ g, r: row(gi, (m) => m.gcpErr ?? NaN) }));
  const spread = absAll.map(({ g, r }) => { if (!r.length) return ''; const lo = Math.min(...r.map((x) => x.v)), hi = Math.max(...r.map((x) => x.v)); return `${g[0]} ${fmt(lo, 1) === fmt(hi, 1) ? m1(lo, 1) : `${fmt(lo, 1)}–${m1(hi, 1)}`}`; }).filter(Boolean);
  if (spread.length) notes.push(`<b>Konum hatasını yöntem değil GPS belirliyor:</b> ${spread.join(', ')}. Hangi eşleştirici kullanılırsa kullanılsın satır içinde fark küçük.`);
  $('#mxNotes', root).innerHTML = notes.map((x) => `<li>${x}</li>`).join('');
}

function accuracy(root: HTMLElement, get: Get) {
  const defs: [string, string, AlgoId, string, string][] = [];
  const cols: [string, AlgoId][] = [['', 'gnss_imu'], [' + ORB', 'fusion'], [' + toplu', 'toplu']];
  const color = ['var(--s6)', 'var(--s4)', 'var(--s2)'];
  GRADES.forEach((g, gi) => cols.forEach(([suf, a]) => defs.push([g[0] + suf, a === 'gnss_imu' ? 'fotoğraf eşleştirme yok' : a === 'fusion' ? 'ardışık eşleştirme, canlı' : 'uçuş sonrası toplu hizalama', a, g[2], color[gi]])));
  const rows = defs.map(([label, sub, a, sc, color]) => {
    const r = get(sc, a);
    if (!r?.visual) return null;
    return { label, sub, color, emphasis: a === 'gnss_imu', summary: r.metrics.gcpErr ?? NaN,
      points: r.visual.gcp.map((g) => ({ v: g.err, tip: `<b>${esc(label)}</b><br>Kontrol noktası ${esc(g.id)}: ${fmt(g.err, 2)} m` })) };
  }).filter((x): x is NonNullable<typeof x> => !!x);
  if (rows.length) dotStrip($('#strip', root), rows, 'kontrol noktasında kayma (m)', 'Ortalama', MAP_ZONES);
  const rtk = get('gercek-960', 'gnss_imu')?.metrics, std = get('gercek-960-gnss', 'gnss_imu')?.metrics, stdF = get('gercek-960-gnss', 'fusion')?.metrics, stdT = get('gercek-960-gnss', 'toplu')?.metrics;
  const notes: string[] = [];
  const errs = (sc: string) => get(sc, 'gnss_imu')?.visual?.gcp.map((g) => g.err) ?? [];
  const re = errs('gercek-960'), se = errs('gercek-960-gnss');
  if (rtk && std && re.length && se.length) notes.push(`<b>Dünyadaki yer için fark yaratan RTK GPS.</b> RTK GPS ile bütün noktalar ${m1(Math.max(...re))} içinde; sıradan GPS ile ${m1(Math.min(...se))} ile ${m1(Math.max(...se))} arasında dağılıyor.`);
  if (std && stdF) notes.push(`Fotoğraf eşleştirme GPS'in kaymasını düzeltemiyor (sıradan GPS ${m1(std.gcpErr)}, + ORB ${m1(stdF.gcpErr)}${stdT ? `, + toplu hizalama ${m1(stdT.gcpErr)}` : ''}): fotoğraflar birbirine göre doğru yerleşir, ama hepsi birlikte GPS'in yanıldığı yöne kayar.`);
  $('#accNotes', root).innerHTML = notes.map((x) => `<li>${x}</li>`).join('');
}

function maps(root: HTMLElement, get: Get) {
  const opts: [string, string, AlgoId][] = [
    ['RTK GPS', 'gercek-960', 'gnss_imu'], ['Sıradan GPS', 'gercek-960-gnss', 'gnss_imu'], ['Sıradan GPS + ORB', 'gercek-960-gnss', 'fusion'],
    ['Sıradan GPS + toplu hizalama', 'gercek-960-gnss', 'toplu'], ['Çift frekanslı GPS', 'gercek-960-cift', 'gnss_imu'], ['Çift frekanslı GPS + toplu', 'gercek-960-cift', 'toplu'], ['RTK GPS + toplu', 'gercek-960', 'toplu'],
    ['Yalnız ORB', 'gercek-960', 'orb'], ['Yalnız optik akış', 'gercek-960', 'lk'], ['Yalnız SuperPoint + LightGlue', 'gercek-960', 'sp_lg'],
  ];
  const avail = opts.filter(([, sc, a]) => get(sc, a)?.visual);
  if (!avail.length) { $('#map', root).closest('section')!.remove(); return; }
  $('#mapSeg', root).innerHTML = avail.map(([t], i) => `<button data-i="${i}" class="${i ? '' : 'on'}">${esc(t)}</button>`).join('');
  const show = (i: number) => {
    const [t, sc, a] = avail[i];
    const r = get(sc, a)!;
    const col = getComputedStyle(document.documentElement).getPropertyValue(ALGO_COLOR[a].slice(4, -1)).trim();
    const vision = a !== 'gnss_imu';
    $('#map', root).innerHTML = mapView(r.visual!, col, vision);
    bindMapTips($('#map', root));
    ($('#mapCol', root) as HTMLElement).style.background = col;
    ($('#mapCol', root).parentElement as HTMLElement).style.display = vision ? '' : 'none';
    const m = r.metrics;
    $('#mapMeta', root).innerHTML = `<span>${esc(t)}</span><span>Dikiş <b>${m1(m.seamErr, 2)}</b> ${badge(judge('seam', m.seamErr ?? NaN))}</span><span>Konum <b>${m1(m.gcpErr, 2)}</b> ${badge(judge('mapErr', m.gcpErr ?? NaN))}</span>${vision && a !== 'fusion' && a !== 'toplu' ? `<span>Eşleşen fotoğraf <b>%${fmt((m.matchRate ?? NaN) * 100, 0)}</b></span><span>Eşleşmeyende GPS'ten yeniden başlandı</span>` : ''}`;
    $$('#mapSeg button', root).forEach((x) => x.classList.toggle('on', Number(x.dataset.i) === i));
  };
  $$('#mapSeg button', root).forEach((x) => x.addEventListener('click', () => show(Number(x.dataset.i))));
  show(0);
}

function matching(root: HTMLElement, get: Get, M: MF, real: Bundle['scenarios']) {
  const imgSc = real.filter((s) => !s.config.gnssSigma && !s.config.fuse);
  const width = (s: Bundle['scenarios'][number]) => `${s.config.width} px${Number(s.config.step) > 1 ? `, her ${s.config.step}. foto` : ''}`;
  const ok = (m?: Metrics) => !!m && (m.matchRate ?? 0) >= 0.5 && Number.isFinite(m.driftPer100);
  // saçılım: yöntem başına çözünürlükler (yalnızca tüm fotoğrafların kullanıldığı senaryolar)
  const series = VIS.map((a) => ({
    name: name(a), color: ALGO_COLOR[a],
    points: imgSc.filter((s) => Number(s.config.step) === 1).map((s) => ({ s, m: M(s.id, a) })).filter((x) => ok(x.m)).map(({ s, m }) => ({
      x: m!.msPerFrame, y: m!.driftPer100!, label: `${s.config.width}`,
      tip: `<b>${esc(name(a))}, ${s.config.width} px</b><br>100 m'de sapma: ${fmt(m!.driftPer100!, 1)} m<br>Adım hatası (medyan): ${fmt(m!.stepErr ?? NaN, 2)} m<br>Eşleşen: %${fmt(m!.matchRate! * 100, 0)}<br>Süre: ${fmt(m!.msPerFrame, 0)} ms/kare`,
    })),
  })).filter((s) => s.points.length);
  scatter($('#scatter', root), 'Hız mı doğruluk mu? Sol alt köşe en iyisi. Nokta yanındaki sayı fotoğrafın genişliği (piksel; büyük = daha net)', series, 'Fotoğraf başına işlem süresi (tarayıcıda, log ölçek)', '100 m sonra kaç metre yanlış yerdeyiz',
    { yZones: DRIFT_ZONES, xLine: { at: 2000, left: 'uçuş sırasında yetişir', right: 'uçuştan sonra' } });
  // hata birikimi, 960 px
  const lines = VIS.map((a) => ({ a, r: get('gercek-960', a) })).filter((x) => x.r?.errPerFrame);
  const dh = $('#drift', root);
  dh.innerHTML = lines.length ? `<h3>Hata uçuş boyunca nasıl birikiyor? <span class="muted small">(960 px, aynı ölçek)</span></h3>
    <p class="small muted">Drone'un gerçek konumundan kaç metre uzaktayız. Eğrinin sıfıra düştüğü yerde eşleşme kayboldu ve konum GPS'ten yeniden alındı; testere dişi ne kadar alçaksa yöntem o kadar az sürükleniyor. 40 m üstü kesildi; değerler üzerine gelince görünür.</p><div class="two">${lines.map((_, i) => `<div data-d="${i}"></div>`).join('')}</div>` : '';
  lines.forEach(({ a, r }, i) => lineChart($(`[data-d="${i}"]`, dh), name(a), 'm',
    [{ name: name(a), color: ALGO_COLOR[a], values: r!.errPerFrame!.map((v) => v ?? NaN) }], 'Fotoğraf', 40, { fixedMax: 40, compact: true }));
  // tablo
  const algos = VIS.filter((a) => imgSc.some((s) => M(s.id, a)));
  $('#visTable', root).innerHTML = `<div class="tablewrap"><table class="metrics results"><thead><tr><th>Koşul</th>${algos.map((a) => `<th><i class="sw" style="background:${ALGO_COLOR[a]}"></i>${esc(name(a))}</th>`).join('')}</tr></thead><tbody>
    ${imgSc.map((s) => `<tr><td>${esc(width(s))}</td>${algos.map((a) => { const m = M(s.id, a); return !m ? '<td></td>' : !ok(m)
      ? `<td class="num muted">eşleşmiyor<small> · %${fmt((m.matchRate ?? 0) * 100, 0)}</small></td>`
      : `<td class="num">${fmt(m.driftPer100!, 0)} m ${badge(judge('drift', m.driftPer100!), true)}<small class="muted"> · %${fmt(m.matchRate! * 100, 0)} eşleşti · ${fmt(m.msPerFrame / 1000, 1)} sn</small></td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div><p class="small muted">Hücre: GPS'siz 100 m'de sapma (düşük iyi) · eşleşen fotoğraf oranı (yüksek iyi) · fotoğraf başına süre (düşük iyi).</p>`;
  // notlar
  const o = M('gercek-960', 'orb'), l = M('gercek-960', 'lk'), sp = M('gercek-960', 'sp_lg'), o2 = M('gercek-240', 'orb');
  const notes: string[] = [];
  if (o) notes.push(`<b>Görüntü tek başına yetmiyor.</b> 960 px'te ORB 100 m'de ~${fmt(o.driftPer100!, 0)} m${l ? `, optik akış ~${fmt(l.driftPer100!, 0)} m` : ''}${sp && ok(sp) ? `, SuperPoint + LightGlue ~${fmt(sp.driftPer100!, 0)} m` : ''} sapma biriktiriyor. Ağaçlar düz zemin varsayımını bozuyor; harita için GPS (tercihen RTK GPS) şart.`);
  if (o && sp) notes.push(`<b>Derin öğrenme</b> kareler arası adımı daha doğru buluyor (medyan ${m1(sp.stepErr, 2)}, ORB ${m1(o.stepErr, 2)}) ama tarayıcıda kare başına ${fmt(sp.msPerFrame / 1000, 1)} s sürüyor. Uçakta canlı kullanmak için GPU'lu bilgisayar (Jetson) gerekir.`);
  if (o && o2) notes.push(`<b>Çözünürlük:</b> 240 px'te ORB ${fmt(o2.msPerFrame, 0)} ms'ye iniyor ama sapma ${fmt(o.driftPer100!, 0)} → ${fmt(o2.driftPer100!, 0)} m'ye çıkıyor.`);
  const sy = imgSc.find((s) => Number(s.config.step) > 1);
  if (sy) { const syo = M(sy.id, 'orb'), sys = M(sy.id, 'sp_lg'); if (syo) notes.push(`<b>Örtüşme:</b> her ${sy.config.step}. fotoğraf kullanılınca (~%60 örtüşme) ORB fotoğrafların %${fmt((syo.matchRate ?? 0) * 100, 0)}'ini eşleştirebildi${sys ? `, SuperPoint + LightGlue %${fmt((sys.matchRate ?? 0) * 100, 0)}'ini` : ''}.`); }
  $('#visNotes', root).innerHTML = notes.map((x) => `<li>${x}</li>`).join('');
}

function simSection(M: (sc: string, a: AlgoId) => Metrics | undefined, sim: Bundle['scenarios'], b: Bundle): string {
  if (!sim.length) return '';
  const algos = ALGOS.map((a) => a.id).filter((a) => b.results.some((r) => r.algo === a && sim.some((s) => s.id === r.scenario)));
  const frames = b.results.find((r) => sim.some((s) => s.id === r.scenario))?.metrics.frames ?? '—';
  const failed = (m?: Metrics) => !!m && m.failures > m.frames / 2;
  return `
  <section class="card">
    <h2>Simülasyon: gimbal, titreşim, zemin</h2>
    <p class="small muted">Elimizde gerçek fotoğrafı olmayan durumlar: ${term('gimbal', 'gimbal')} var/yok, titreşim, ${term('shutter', 'rolling shutter')} kamera, kum zemin, ${term('rtk', 'RTK GPS')}. Düz, sentetik arazide ${frames} karelik uçuş; her karenin gerçek konumu bilindiği için hata doğrudan ölçülüyor. Gerçek uçuştakinden iyimser sonuç verir, durumları birbiriyle karşılaştırmak için kullanın.</p>
    <ul class="findings">${insights((sc, a) => M(sc, a)).map((x) => `<li>${x}</li>`).join('')}</ul>
    <div class="tablewrap"><table class="metrics results heat">
      <thead><tr><th>Koşul</th>${algos.map((a) => `<th><i class="sw" style="background:${ALGO_COLOR[a]}"></i>${esc(name(a))}</th>`).join('')}</tr></thead>
      <tbody>${sim.map((s) => `<tr><td>${esc(s.label)}</td>${algos.map((a) => {
        const m = M(s.id, a);
        if (!m) return '<td></td>';
        if (failed(m)) return `<td class="num hatch" title="Karelerin yarısından çoğunda eşleşme yok; konum GPS'ten geldi">eşleşme yok</td>`;
        const v = judge('mapErr', m.rmseH);
        return `<td class="num v-${v?.level}" title="${esc(v?.text ?? '')} · ${m.failures} kayıp kare">${fmt(m.rmseH, 1)} ${badge(v, true)}</td>`;
      }).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <p class="small muted">Haritadaki ortalama konum hatası (m, düşük iyi). Etiketler yukarıdaki "Sayılar nasıl okunur?" sınırlarıyla aynı. Taralı: karelerin çoğunda fotoğraf eşleşmedi, konum GPS'ten geldi.</p>
  </section>`;
}

/** Sonuç dosyasından otomatik üretilen kısa cümleler. Senaryo yoksa ilgili cümle atlanır. */
function insights(get: (sc: string, a: AlgoId) => Metrics | undefined): string[] {
  const out: string[] = [];
  const m = (v: number | undefined, d = 1) => `<b>${fmt(v ?? NaN, d)} m</b>`;
  const g = get('temel-gimbal', 'orb'), s = get('sabit-montaj', 'orb'), t = get('titresim-rs', 'orb');
  if (g && s && t) {
    const gimbalMatters = s.rmseH > g.rmseH * 1.3;
    const vibMatters = t.rmseH > Math.max(g.rmseH, s.rmseH) * 1.3;
    out.push(`<b>Gimbal:</b> ORB'nin hatası gimballe ${m(g.rmseH)}, gimbalsiz ${m(s.rmseH)}, gimbalsiz + titreşim + rolling shutter ile ${m(t.rmseH)}. `
      + (gimbalMatters ? 'Gimbal belirgin fark yaratıyor.' : 'Gimbalin tek başına etkisi küçük; ')
      + (vibMatters ? (gimbalMatters ? ' Titreşim ve rolling shutter ise hatayı daha da artırıyor.' : 'asıl kötüleşme titreşim ve rolling shutter ile geliyor. Gimbal yerine sönümleyici ve global shutter kamera düşünülebilir.') : ''));
  }
  const ga = get('temel-gimbal', 'akaze');
  if (g && ga) out.push(ga.rmseH < g.rmseH
    ? `<b>ORB mu AKAZE mi:</b> AKAZE daha doğru (${m(ga.rmseH)}, ORB ${m(g.rmseH)}) ama daha yavaş (kare başına ${fmt(ga.msPerFrame, 0)} ms, ORB ${fmt(g.msPerFrame, 0)} ms). Uçuş sırasında işlenecekse ORB, uçuş sonrası için AKAZE mantıklı.`
    : `<b>ORB mu AKAZE mi:</b> bu koşulda ORB (${m(g.rmseH)}) AKAZE'den (${m(ga.rmseH)}) kötü değil ve daha hızlı.`);
  const d = get('dusuk-doku', 'orb');
  if (d && d.failures > 0) out.push(`<b>Zemin dokusu:</b> kum/çim gibi düz zeminde ORB ${d.frames} karenin ${d.failures} tanesinde eşleşme bulamadı. Böyle alanlarda görüntü tek başına yetmez, GPS gerekir.`);
  const n = get('temel-gimbal', 'gnss_imu'), r = get('rtk-gimbal', 'gnss_imu');
  if (n && r && r.rmseH < n.rmseH) out.push(`<b>RTK:</b> görüntü eşleştirme olmadan bile, sıradan GPS ile ${m(n.rmseH)} olan hata RTK ve iyi bir IMU ile ${m(r.rmseH)} oluyor. Üzerinde ölçüm yapılacak haritalar için en etkili yükseltme bu.`);
  const l = get('temel-gimbal', 'lk');
  if (l && l.failures > 0) out.push(`<b>Optik akış:</b> dönüşlerde kareler arası açı büyük olduğu için ${l.failures} karede takibi kaybetti. Kullanılacaksa daha yüksek kare hızı gerekir.`);
  return out;
}
