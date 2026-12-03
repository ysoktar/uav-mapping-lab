import { ALGOS, AlgoId, Metrics } from '../lab/types';
import { ALGO_COLOR, lineChart } from '../ui/charts';
import { $, $$, esc, fmt } from '../ui/dom';
import { bindMapTips, dotStrip, heatStyle, mapView, MapVisual, scatter, statTiles } from '../ui/viz';
import { glossaryBox, term } from '../data/glossary';

interface Row { scenario: string; algo: AlgoId; metrics: Metrics; errPerFrame?: (number | null)[]; visual?: MapVisual | null }
interface Bundle { generatedAt: string; commit: string | null; scenarios: { id: string; label: string; group?: string; config: Record<string, unknown> }[]; results: Row[] }
type Get = (sc: string, a: AlgoId) => Row | undefined;

const name = (a: string) => ALGOS.find((x) => x.id === a)?.name ?? a;
const m1 = (v: number | undefined, d = 1) => `${fmt(v ?? NaN, d)} m`;
const VIS: AlgoId[] = ['orb', 'akaze', 'lk', 'sp_lg', 'disk_lg'];

export async function renderFindings(root: HTMLElement) {
  root.innerHTML = `
  <section class="intro">
    <h1>Haritalama için hangi donanım gerekli?</h1>
    <p>Bir drone'un çektiği 176 gerçek fotoğrafı farklı yöntemlerle birleştirip harita yapıyoruz. Sonra haritaya bakıp
    "arazide yeri bilinen noktalar haritada doğru yerde mi?" diye ölçüyoruz. Böylece hangi parçanın (GPS türü, kamera, bilgisayar) haritayı ne kadar iyileştirdiğini görüyoruz.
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
  ${kpis(M)}
  ${glossaryBox(['gnss', 'rtk', 'imu', 'gcp', 'eslestirme', 'derin', 'ortusme'])}
  <section class="card">
    <h2>Harita ne kadar doğru?</h2>
    <p class="muted">Arazide yeri ölçülmüş 5 ${term('gcp', 'kontrol noktası')} 35 fotoğrafta görünüyor. Her nokta, bu görüntülerden birinin haritada gerçek yerinden kaç metre kaydığı; siyah çizgi ortalaması. Sola yakın = daha doğru harita.</p>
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
      <li><b>Gerçek uçuş:</b> <a href="https://github.com/OpenDroneMap/odm_data_helenenschacht" target="_blank" rel="noopener">OpenDroneMap helenenschacht</a> veri seti (GPL-3.0). Autel EVO II Pro RTK, 50 m irtifa, 20 MP fotoğraf, yaklaşık 5,6 m'de bir çekim; çim, ağaç ve yol. Fotoğraflar 960 px'e küçültüldü.</li>
      <li><b>Kontrol noktası hatası:</b> arazide ölçülmüş 5 noktanın 35 fotoğraftaki konumu, yöntemin ürettiği haritada nereye düşüyor? Kamera modelinden bağımsız, en güvenilir ölçüt.</li>
      <li><b>Sıradan GPS:</b> uçuşun RTK konumlarına, simülasyondaki gibi zamanla yavaş değişen ~2,5 m hata ve yön açısına ~1,5° hata eklendi.</li>
      <li><b>Derin öğrenme:</b> SuperPoint/DISK + LightGlue, <a href="https://github.com/fabio-sim/LightGlue-ONNX" target="_blank" rel="noopener">LightGlue-ONNX</a> modelleriyle tarayıcıda (ONNX Runtime, WebAssembly, 4 iş parçacığı) çalıştı. SuperPoint ağırlıkları yalnızca ticari olmayan kullanıma açık; ürün için DISK (Apache-2.0) veya kendi eğitilmiş modeliniz gerekir. GPU'da (ör. Jetson, TensorRT) çok daha hızlı çalışır; bunu ölçmedik.</li>
      <li>Görüntü eşleştirme ardışık iki fotoğraf arasında yapılır (canlı sistemin yapacağı gibi). Uçuş sonrası tam fotogrametri (ör. OpenDroneMap) bütün fotoğrafları birlikte çözdüğü için daha doğrudur.</li>
      <li>${stamp}</li>
    </ul>
  </section>`;
  if (real.length) { accuracy(root, get); maps(root, get); matching(root, get, M, real); }
}

function kpis(M: (sc: string, a: AlgoId) => Metrics | undefined): string {
  const rtk = M('gercek-960', 'gnss_imu'), std = M('gercek-960-gnss', 'gnss_imu');
  const orb = M('gercek-960', 'orb'), sp = M('gercek-960', 'sp_lg');
  const items = [
    { value: m1(rtk?.gcpErr, 2), label: `Harita hatası, ${term('rtk', 'RTK GPS')} ile`, note: 'fotoğraf eşleştirmeden, yalnız GPS konumu ve kamera açısıyla' },
    { value: m1(std?.gcpErr), label: `Harita hatası, sıradan ${term('gnss', 'GPS')} ile`, note: rtk && std ? `RTK GPS'ten ${fmt(std.gcpErr! / rtk.gcpErr!, 0)} kat kötü` : '' },
  ];
  if (orb && sp) items.push({ value: `${fmt(orb.stepErr! / sp.stepErr!, 1)}×`, label: `${term('derin', 'Yapay zekâlı eşleştirme')} klasik yöntemden (ORB) daha doğru`, note: `adım hatası ${m1(sp.stepErr, 2)} / ${m1(orb.stepErr, 2)}, ama ${fmt(sp.msPerFrame / orb.msPerFrame, 0)} kat yavaş` });
  items.push({ value: '%85', label: `Gereken ${term('ortusme', 'örtüşme')}`, note: '50 m irtifada ~5–6 m\'de bir fotoğraf' });
  return statTiles(items);
}

function accuracy(root: HTMLElement, get: Get) {
  const defs: [string, string, AlgoId, string, string][] = [
    ['RTK GPS', 'fotoğraf eşleştirme yok', 'gnss_imu', 'gercek-960', 'var(--s6)'],
    ['RTK GPS + ORB', 'fotoğraflar da eşleştirildi', 'fusion', 'gercek-960', 'var(--s6)'],
    ['Sıradan GPS', 'fotoğraf eşleştirme yok', 'gnss_imu', 'gercek-960-gnss', 'var(--s2)'],
    ['Sıradan GPS + ORB', 'fotoğraflar da eşleştirildi', 'fusion', 'gercek-960-gnss', 'var(--s2)'],
  ];
  const rows = defs.map(([label, sub, a, sc, color]) => {
    const r = get(sc, a);
    if (!r?.visual) return null;
    return { label, sub, color, emphasis: label === 'RTK GPS', summary: r.metrics.gcpErr ?? NaN,
      points: r.visual.gcp.map((g) => ({ v: g.err, tip: `<b>${esc(label)}</b><br>Kontrol noktası ${esc(g.id)}: ${fmt(g.err, 2)} m` })) };
  }).filter((x): x is NonNullable<typeof x> => !!x);
  if (rows.length) dotStrip($('#strip', root), rows, 'kontrol noktasında kayma (m)', 'RMSE');
  const rtk = get('gercek-960', 'gnss_imu')?.metrics, std = get('gercek-960-gnss', 'gnss_imu')?.metrics, stdF = get('gercek-960-gnss', 'fusion')?.metrics;
  const notes: string[] = [];
  const errs = (sc: string) => get(sc, 'gnss_imu')?.visual?.gcp.map((g) => g.err) ?? [];
  const re = errs('gercek-960'), se = errs('gercek-960-gnss');
  if (rtk && std && re.length && se.length) notes.push(`<b>En büyük farkı RTK GPS yaratıyor.</b> RTK GPS ile bütün noktalar ${m1(Math.max(...re))} içinde; sıradan GPS ile ${m1(Math.min(...se))} ile ${m1(Math.max(...se))} arasında dağılıyor.`);
  if (std && stdF) notes.push(stdF.gcpErr! < std.gcpErr! * 0.85
    ? `Sıradan GPS'e ORB eklemek hatayı ${m1(std.gcpErr)} → ${m1(stdF.gcpErr)} düşürüyor.`
    : `Ardışık fotoğraf eşleştirmesi (ORB) GPS hatasını pek düzeltmiyor (${m1(std.gcpErr)} → ${m1(stdF.gcpErr)}): GPS hatası yavaş değiştiği için görüntü de aynı yöne kayıyor.`);
  $('#accNotes', root).innerHTML = notes.map((x) => `<li>${x}</li>`).join('');
}

function maps(root: HTMLElement, get: Get) {
  const opts: [string, string, AlgoId][] = [
    ['RTK GPS', 'gercek-960', 'gnss_imu'], ['Sıradan GPS', 'gercek-960-gnss', 'gnss_imu'], ['Sıradan GPS + ORB', 'gercek-960-gnss', 'fusion'],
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
    $('#mapMeta', root).innerHTML = `<span>${esc(t)}</span><span>Kontrol noktalarında hata <b>${m1(m.gcpErr, 2)}</b></span>${vision && a !== 'fusion' ? `<span>Eşleşen fotoğraf <b>%${fmt((m.matchRate ?? NaN) * 100, 0)}</b></span><span>Eşleşmeyende GPS'ten yeniden başlandı</span>` : ''}`;
    $$('#mapSeg button', root).forEach((x) => x.classList.toggle('on', Number(x.dataset.i) === i));
  };
  $$('#mapSeg button', root).forEach((x) => x.addEventListener('click', () => show(Number(x.dataset.i))));
  show(0);
}

function matching(root: HTMLElement, get: Get, M: (sc: string, a: AlgoId) => Metrics | undefined, real: Bundle['scenarios']) {
  const imgSc = real.filter((s) => s.id !== 'gercek-960-gnss');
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
  scatter($('#scatter', root), 'Hız mı doğruluk mu? Nokta yanındaki sayı fotoğrafın genişliği (piksel; büyük = daha net)', series, 'Kare başına süre (tarayıcı, log ölçek)', '100 m sonra kaç metre yanlış yerdeyiz');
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
      : `<td class="num">${fmt(m.driftPer100!, 0)} m<small class="muted"> · %${fmt(m.matchRate! * 100, 0)} · ${fmt(m.msPerFrame, 0)} ms</small></td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div><p class="small muted">Hücre: 100 m'de sapma · eşleşen fotoğraf oranı · kare başına süre.</p>`;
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
  const vals = sim.flatMap((s) => algos.map((a) => M(s.id, a))).filter((m) => m && !failed(m)).map((m) => m!.rmseH).filter((v) => v > 0);
  const lo = Math.min(...vals), hi = Math.max(...vals);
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
        return `<td class="num" style="${heatStyle(m.rmseH, lo, hi)}" title="${m.failures} kayıp kare">${fmt(m.rmseH, 1)}</td>`;
      }).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <p class="small muted">Konum hatası (m, RMSE). Renk koyulaştıkça hata büyür (log ölçek). Taralı: karelerin çoğunda eşleşme bulunamadı.</p>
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
