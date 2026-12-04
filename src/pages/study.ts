// Karşılaştırma sayfası (ana sayfa): SUAS 2027 alan haritası için sistematik mühendislik karşılaştırması.
// Akış: 1 gereksinimler (kurallardan) → 2 seçenekler → 3 kanıt (gerçek uçuşlar) → 4 RTK ve baz istasyonu → 5 karşılaştırma (ağırlıksız sonuçlar + ayarlanabilir ağırlıklar) → 6 sonuçların özeti.
// Uçak bilgisayarı kesin: Jetson Orin NX 16 GB. Ölçülen ve tahmin edilen her sayı ayrı işaretlidir.
import { partById, priceRange } from '../data/hardware';
import { CRITERIA, GPS_OPTS, normalize, PROC_OPTS, sfmMinutes, type Dataset, type EvalMethod, type G, type P, type Study } from '../data/tradestudy';
import { term } from '../data/glossary';
import { $, $$, esc, fmt } from '../ui/dom';
import { hideTip, showTip } from '../ui/charts';

const GS: G[] = ['siradan', 'cift', 'rtk'];
const PS: P[] = ['canli', 'canli_dem', 'toplu', 'sfm_jetson', 'sfm_yer'];
const GCOL: Record<G, string> = { rtk: 'var(--s1)', cift: 'var(--s2)', siradan: 'var(--s3)' };
const GSHAPE: Record<G, string> = { rtk: 'circle', cift: 'square', siradan: 'diamond' };
type EM = EvalMethod | 'sfm_ideal';
const EM_NAME: Record<EM, string> = { gps: 'Canlı GPS mozaiği', gps_dem: 'Canlı mozaik + yükseklik modeli', toplu: 'İki boyutlu toplu hizalama', sfm_duz: 'Fotogrametri yazılımı, düz zemin kabulüyle', sfm_dsm: 'Fotogrametri yazılımı, yüzey modeliyle', sfm_ideal: 'Fotogrametri yazılımı, kusursuz yüzeyle (alt sınır)' };
const resOf = (d: Dataset, g: G, m: EM) => (m === 'sfm_ideal' ? d.results[g].sfm_ideal : d.results[g][m]);
const USD = 42;
const KEY = 'uml.study.v2';

let data: Promise<Study | null> | null = null;
const load = (): Promise<Study | null> => (data ??= fetch('data/tradestudy.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null));

interface St { w: Record<string, number>; pess: boolean; photos: number; airMin: number }
const defaultW = () => Object.fromEntries(CRITERIA.map((c) => [c.id, 5]));
function loadSt(): St {
  const d: St = { w: defaultW(), pess: false, photos: 200, airMin: 0 };
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s) return { ...d, ...s, w: { ...d.w, ...s.w } }; } catch { /* yok */ }
  return d;
}

const cm = (m: number) => (m < 0.995 ? `${fmt(m * 100, m < 0.1 ? 1 : 0)} cm` : `${fmt(m, 2)} m`);
/** Ortalamalara katılan uçuşlar: başvuru modeli GPS'e iyi oturanlar (oturmayanlarda başvuru geometrisinin kendisi şüpheli). */
const warpDs = (ds: Dataset[]) => { const k = ds.filter((d) => d.warpOk !== false); return k.length ? k : ds; };
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
/** GPS ile ilgili parçaların fiyatı (katalogdaki aralığın ortası). RTK: rover + baz çifti + düzeltme telsizi çifti (telsiz ~60 USD × 2, tahmin). */
const cost = (g: G) => { const r = priceRange(partById(GPS_OPTS[g].part)!, USD); return (r[0] + r[1]) / 2 + (g === 'rtk' ? 2 * 60 * USD : 0); };

interface Combo { g: G; p: P; raw: Record<string, number>; sc: Record<string, number>; total: number; chain: string[]; note: string }

function combos(ds: Dataset[], st: St): Combo[] {
  const tJ = sfmMinutes(ds, st.photos, 'jetson'), tY = sfmMinutes(ds, st.photos, 'yer');
  const cs: Combo[] = GS.flatMap((g) => PS.map((p) => {
    const O = PROC_OPTS[p], m = st.pess && O.pess ? O.pess : O.method;
    const seam = mean(warpDs(ds).map((d) => d.results[g][m].seam)), warp = mean(warpDs(ds).map((d) => d.results[g][m].warp ?? d.results[g][m].shape));
    const tp = mean(ds.map((d) => d.results[g].toplu.secondsPython ?? 20)) / 60;
    const proc = p === 'canli' || p === 'canli_dem' ? 0 : p === 'toplu' ? tp : p === 'sfm_jetson' ? Math.max(0, tJ - st.airMin) : tY;
    const setup = mean(GPS_OPTS[g].setupMin);
    const chain = [...O.chain, ...GPS_OPTS[g].chain];
    const raw = { seam, warp, time: proc + setup, site: GPS_OPTS[g].siteParts.length, chain: chain.length, cost: cost(g) };
    const note = `${p === 'canli' || p === 'canli_dem' ? 'işlem yok' : `işlem ~${fmt(proc, proc < 1 ? 1 : 0)} dk`}${setup ? ` + baz kurulumu ~${fmt(setup, 0)} dk` : ''}`;
    return { g, p, raw, sc: {}, total: 0, chain, note };
  }));
  for (const k of CRITERIA) { const n = normalize(cs.map((c) => c.raw[k.id]), k.log); cs.forEach((c, i) => (c.sc[k.id] = n[i])); }
  return cs;
}
function rank(cs: Combo[], w: Record<string, number>) {
  const W = CRITERIA.reduce((s, c) => s + (w[c.id] ?? 0), 0) || 1;
  for (const c of cs) c.total = CRITERIA.reduce((s, k) => s + c.sc[k.id] * (w[k.id] ?? 0), 0) / W;
  return [...cs].sort((a, b) => b.total - a.total);
}
const label = (c: Pick<Combo, 'g' | 'p'>) => `${GPS_OPTS[c.g].short} + ${PROC_OPTS[c.p].short}`;

/** Pareto: başka bir sistem her ölçütte en az onun kadar iyi ve en az birinde daha iyiyse, sistem "geride kalır". Ağırlık gerekmez.
 *  Ölçülen ve tahmin edilen değerlerde %10'dan küçük farklar eşit sayılır (ölçüm gürültüsü). */
function pareto(cs: Combo[]) {
  const le = (a: number, b: number, k: string) => (k === 'site' || k === 'chain' ? a <= b : a <= b * 1.1 + 1e-9);
  const lt = (a: number, b: number, k: string) => (k === 'site' || k === 'chain' ? a < b : a * 1.1 < b - 1e-9);
  return cs.map((c) => {
    const by = cs.find((o) => o !== c && CRITERIA.every((k) => le(o.raw[k.id], c.raw[k.id], k.id)) && CRITERIA.some((k) => lt(o.raw[k.id], c.raw[k.id], k.id)));
    return { c, by };
  });
}
/** Ağırlıksız sıralama: 20 000 rastgele ağırlık seti (her ağırlık birleşimi eşit olasılıklı); her sistemin kaç kez birinci çıktığı. */
function winRates(cs: Combo[]) {
  let a = 12345; const rnd = () => ((a = (a * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const wins = new Map<Combo, number>(), N = 20000;
  for (let i = 0; i < N; i++) {
    const w = Object.fromEntries(CRITERIA.map((c) => [c.id, -Math.log(Math.max(rnd(), 1e-9))]));
    const W = CRITERIA.reduce((s, c) => s + w[c.id], 0);
    let best = cs[0], bv = -1;
    for (const c of cs) { const v = CRITERIA.reduce((s, k) => s + c.sc[k.id] * w[k.id], 0) / W; if (v > bv) { bv = v; best = c; } }
    wins.set(best, (wins.get(best) ?? 0) + 1);
  }
  return [...wins.entries()].map(([c, n]) => ({ c, pct: 100 * n / N })).sort((x, y) => y.pct - x.pct);
}
/** Duyarlılık: bir ölçütün ağırlığı 0–10 arasında değişince kazanan değişiyor mu? */
function sensitivity(cs: Combo[], st: St) {
  return CRITERIA.map((c) => {
    const segs: { from: number; to: number; who: string }[] = [];
    for (let v = 0; v <= 10; v++) {
      const who = label(rank(cs, { ...st.w, [c.id]: v })[0]);
      if (segs.length && segs[segs.length - 1].who === who) segs[segs.length - 1].to = v; else segs.push({ from: v, to: v, who });
    }
    return { c, segs };
  });
}

// ---------------------------------------------------------------- grafik: veri seti başına dikiş hatası (log ölçek)
function seamChart(ds: Dataset[]) {
  const ms: EM[] = ['gps', 'gps_dem', 'toplu', 'sfm_duz', 'sfm_dsm', ...(ds.every((d) => d.results.rtk.sfm_ideal) ? ['sfm_ideal' as const] : [])];
  const W = 1000, l = 290, r = 30, rowH = 64, t = 14, b = 40, H = t + ms.length * rowH + b;
  const lo = 0.01, hi = 30, x = (v: number) => l + (Math.log(Math.max(lo, Math.min(hi, v)) / lo) / Math.log(hi / lo)) * (W - l - r);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Veri seti başına dikiş hatası, yönteme ve GPS türüne göre">`;
  for (const v of [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30]) s += `<line x1="${x(v)}" x2="${x(v)}" y1="${t - 6}" y2="${H - b}" class="grid"/><text x="${x(v)}" y="${H - b + 18}" class="axis" text-anchor="middle">${cm(v)}</text>`;
  s += `<text x="${(l + W - r) / 2}" y="${H - 4}" class="axis" text-anchor="middle">Dikiş hatası (logaritmik ölçek, sola doğru daha iyi)</text>`;
  ms.forEach((m, i) => {
    const y0 = t + i * rowH + rowH / 2;
    s += m === 'sfm_ideal' ? `<text x="${l - 12}" y="${y0 - 2}" text-anchor="end" class="lbl">Fotogrametri yazılımı, kusursuz yüzeyle</text><text x="${l - 12}" y="${y0 + 14}" text-anchor="end" class="axis">(alt sınır, ulaşılamaz)</text>`
      : `<text x="${l - 12}" y="${y0 + 4}" text-anchor="end" class="lbl">${EM_NAME[m]}</text>`;
    GS.forEach((g, gi) => {
      const y = y0 + (gi - 1) * 14;
      for (const d of ds) {
        const r = resOf(d, g, m)!, v = r.seam, cx = x(v), col = GCOL[g];
        const tip = esc(`${d.title} · ${GPS_OPTS[g].short} · ${EM_NAME[m]}: ${cm(v)} (${fmt(r.seamPx, 1)} px)`);
        const shape = GSHAPE[g] === 'circle' ? `<circle cx="${cx}" cy="${y}" r="5"` : GSHAPE[g] === 'square' ? `<rect x="${cx - 4.5}" y="${y - 4.5}" width="9" height="9" rx="1.5"`
          : `<path d="M${cx} ${y - 6}L${cx + 6} ${y}L${cx} ${y + 6}L${cx - 6} ${y}Z"`;
        s += `${shape} fill="${col}" stroke="var(--surface)" stroke-width="2"${d.warpOk === false ? ' fill-opacity="0.3"' : ''} data-tip="${tip}${d.warpOk === false ? ' · ortalamaya katılmadı' : ''}"/>`;
      }
      const mv = mean(warpDs(ds).map((d) => resOf(d, g, m)!.seam));
      s += `<line x1="${x(mv)}" x2="${x(mv)}" y1="${y - 7}" y2="${y + 7}" stroke="var(--text)" stroke-width="2" data-tip="${esc(`${GPS_OPTS[g].short} ortalaması: ${cm(mv)}`)}"/>`;
    });
  });
  s += '</svg>';
  const legend = `<div class="legend">${GS.map((g) => `<span><svg width="14" height="14" viewBox="-7 -7 14 14">${GSHAPE[g] === 'circle' ? '<circle r="5"' : GSHAPE[g] === 'square' ? '<rect x="-4.5" y="-4.5" width="9" height="9"' : '<path d="M0 -6L6 0L0 6L-6 0Z"'} fill="${GCOL[g]}"/></svg>${GPS_OPTS[g].short}</span>`).join('')}<span><svg width="14" height="14"><line x1="7" x2="7" y1="0" y2="14" stroke="var(--text)" stroke-width="2"/></svg>ortalama</span></div>`;
  return `${legend}<div class="chart">${s}</div>`;
}

function evidenceTable(ds: Dataset[]) {
  const ms: EvalMethod[] = ['gps', 'gps_dem', 'toplu', 'sfm_duz', 'sfm_dsm'];
  return `<div class="tablewrap"><table class="metrics ev"><thead><tr><th rowspan="2">Uçuş</th><th rowspan="2">GPS</th>${ms.map((m) => `<th colspan="2">${EM_NAME[m]}</th>`).join('')}</tr>
    <tr>${ms.map(() => '<th>dikiş</th><th>çarpılma</th>').join('')}</tr></thead><tbody>
    ${ds.map((d) => GS.map((g, i) => `<tr class="${i === 0 ? 'grp' : ''}">${i === 0 ? `<td rowspan="3"><b>${esc(d.title)}</b><small>${fmt(d.aglM, 0)} m irtifa · ${fmt(d.reliefM, 0)} m engebe${d.warpOk === false ? ' · ortalamaya katılmadı' : ''}</small></td>` : ''}<td>${GPS_OPTS[g].short}</td>
      ${ms.map((m) => { const r = d.results[g][m]; return `<td class="num">${cm(r.seam)}</td><td class="num muted">${d.warpOk === false ? `<s title="Başvuru modeli GPS'e iyi oturmadı; ortalamaya katılmadı">${cm(r.warp ?? r.shape)}</s>` : cm(r.warp ?? r.shape)}</td>`; }).join('')}</tr>`).join('')).join('')}
    </tbody></table></div>`;
}

// ---------------------------------------------------------------- sayfa
export async function renderStudy(root: HTMLElement) {
  const st = loadSt();
  root.innerHTML = `
  <section class="intro">
    <h1>SUAS 2027 haritası: hangi sistem?</h1>
    <p>SUAS 2027 alan haritası için mühendislik karşılaştırması: kurallardan gereksinimleri çıkarır, mantıklı her donanım ve algoritma seçeneğini <b>birden çok gerçek drone uçuşunda</b> (ormanlık, taş ocağı, tarla; farklı irtifalar) ölçer, sonra sonuçları yan yana koyar. Ağırlıklar ayarlanabilir. Sabit olanlar: uçak bilgisayarı <b>Jetson Orin NX 16 GB</b> ve bütün İHA için <b>400 bin TL bütçe</b>. Buradaki "fotogrametri" bir <b>yazılım</b> (OpenDroneMap, açık kaynak, ücretsiz): aynı ucuz kameranın fotoğraflarını işler, pahalı fotogrametri sensörü gerekmez.</p>
    <ol class="steps"><li><a href="#k-ger">Gereksinimler</a></li><li><a href="#k-sec">Seçenekler</a></li><li><a href="#k-kanit">Kanıt: gerçek uçuşlar</a></li><li><a href="#k-imu">Gimbal ve IMU</a></li><li><a href="#k-adil">Adil mi?</a></li><li><a href="#k-rtk">RTK</a></li><li><a href="#k-matris">Karşılaştırma</a></li><li><a href="#k-sonuc">Özet</a></li><li><a href="#k-rapor">Rapor için veriler</a></li></ol>
  </section>
  <div id="study"><p class="muted">Ölçümler yükleniyor…</p></div>`;
  const S = await load();
  const host = $('#study', root);
  if (!S?.datasets?.length) { host.innerHTML = '<p class="muted">Ölçüm dosyası (data/tradestudy.json) bulunamadı.</p>'; return; }
  const ds: Dataset[] = S.datasets;
  const nImg = ds.reduce((s, d) => s + d.registered, 0);

  host.innerHTML = `
  <section class="card step" id="k-ger">
    <h2>Gereksinimler: SUAS ne puanlıyor, ne kısıtlıyor?</h2>
    <div class="tablewrap"><table class="metrics req"><thead><tr><th>Gereksinim</th><th>Kural</th><th>Nasıl ölçüyoruz</th></tr></thead><tbody>
      <tr><td><b>Dikişsiz harita</b>: yollar kırık, nesneler çift görünmemeli</td><td>3.5.2 (0–150 puan, hakem gözüyle)</td><td>${term('dikis', 'Dikiş hatası')}: aynı yer iki fotoğrafta haritada kaç cm ayrı düşüyor</td></tr>
      <tr><td><b>Doğru izdüşüm</b>: harita çarpık olmamalı</td><td>3.5.2</td><td>Çarpılma: haritaya en iyi oturan döndürme, ölçek ve kaydırma çıkarıldıktan sonra kalan yer hatası</td></tr>
      <tr><td><b>Kapsama</b>: alanın tamamı, boşluk yok</td><td>3.5.2</td><td>Tarama planı (<a href="#/parcalar">Parçalar</a> sayfasındaki hesap); seçeneklerden bağımsız</td></tr>
      <tr><td><b>45 dakika</b>: kurulum + uçuş + haritanın USB ile teslimi. Süre başlamadan uçak ve yer istasyonu açılamaz.</td><td>3.1.1, 3.5.2</td><td>Tarama bittikten sonra haritanın hazır olmasına kadar geçen süre + sahada kurulum</td></tr>
      <tr><td><b>Az operatör</b> (en çok 4); pilot ve yer istasyonu operatörü uçuşta başka iş yapamaz, operatör olmayanlar yardım edemez</td><td>3.3 (200 puan)</td><td>Saha yükü: kurulacak ekipman ve eli meşgul eden işler</td></tr>
      <tr><td><b>Telsizler FCC kurallarına uygun</b>; frekans yönetimi yok, herkes aynı bantları kullanıyor</td><td>Telsiz kuralları (bölüm 5)</td><td>Saha yükü (RTK düzeltme telsizi)</td></tr>
      <tr><td>Mutlak konum doğruluğu (haritanın dünyada birkaç metre kayması)</td><td>puanlanmıyor</td><td>Ölçüyoruz ama karşılaştırmaya katmıyoruz</td></tr>
    </tbody></table></div>
  </section>

  <section class="card step" id="k-sec">
    <h2>Seçenekler</h2>
    <p class="muted">Haritayı belirleyen iki bağımsız karar var: konum nereden gelecek (GPS) ve fotoğraflar nasıl birleştirilecek (işleme). 3 × 5 = 15 sistem çıkıyor; hepsi karşılaştırmada.</p>
    <div class="two">
      <div><h3>GPS</h3><ul class="facts">${GS.map((g) => `<li><b>${esc(GPS_OPTS[g].name)}</b>: ${GPS_OPTS[g].sigma}. ${esc(GPS_OPTS[g].why)}</li>`).join('')}</ul>
        <p class="small muted">RTK'nin NTRIP (internet) ve PPK (sonradan düzeltme) türleri 4. bölümde.</p></div>
      <div><h3>İşleme</h3><ul class="facts">${PS.map((p) => `<li><b>${esc(PROC_OPTS[p].name)}</b> (${esc(PROC_OPTS[p].where)}). ${esc(PROC_OPTS[p].why)}</li>`).join('')}</ul></div>
    </div>
    <p class="small muted">Kamera, irtifa ve parça listesi bu seçimden sonra gelir: <a href="#/parcalar">Parçalar</a>. Uçaktaki yapay zekâ eşleştiriciler (SuperPoint vb.) canlı mozaiğin bir türü; ölçümleri <a href="#/olcumler">Ölçümler</a>'de.</p>
  </section>

  <section class="card step" id="k-kanit">
    <h2>Kanıt: ${ds.length} gerçek uçuş, ${nImg} fotoğraf</h2>
    <p class="muted">Her uçuşta fotoğraflardan, GPS kullanılmadan, fotogrametri yazılımıyla bir model kuruldu ve gerçek GPS'e oturtuldu; bu, "gerçek geometri" olarak kullanıldı. Sonra her GPS türünün hatası (ve 1° yön, 0,3° eğim IMU hatası) eklendi, her yöntem 5 farklı rastgele hatayla çalıştırıldı. Dikiş hatası, modelden bağımsız bulunan ortak noktalarla ve yalnız zemin noktalarında ölçüldü. Fotogrametri yazılımının ortofotosu, modelin noktalarından kurulan 2 m hücreli bir yüzeye izdüşürüldü; gerçek ortofotolar da böyle üretilir. Ne kadar adil olduğu: <a href="#k-adil" class="jump">aşağıda</a>.</p>
    <div class="tablewrap"><table class="metrics"><thead><tr><th>Uçuş</th><th>Arazi</th><th>Uçak</th><th>İrtifa</th><th>Engebe</th><th>Fotoğraf</th><th>Model–GPS uyumu</th><th>Kaynak</th></tr></thead><tbody>
      ${ds.map((d) => `<tr><td><b>${esc(d.title)}</b></td><td>${esc(d.terrain)}</td><td class="small">${esc(d.platform)}</td><td class="num">${fmt(d.aglM, 0)} m</td><td class="num">${fmt(d.reliefM, 0)} m</td>
        <td class="num">${d.registered}/${d.images}</td><td class="num${d.warpOk === false ? ' warn' : ''}" data-tip="${esc(d.warpOk === false ? 'GPS kaydı ile GPS kullanmadan kurulan model arasındaki fark, bu GPS türü için beklenenden büyük: model bükülmüş ya da GPS kaydı bozuk olabilir. Bu uçuş ortalamalara katılmadı.' : 'GPS kaydı ile GPS kullanmadan kurulan model arasındaki fark (medyan). Sıradan GPS için 2–4 m, RTK için birkaç cm beklenir.')}">${cm(d.refFitM)}${d.warpOk === false ? ' ⚠' : ''}</td><td class="small"><a href="${esc(d.source)}" target="_blank" rel="noopener">${esc(d.license)}</a></td></tr>`).join('')}
    </tbody></table></div>
    <h3>Dikiş hatası: her nokta bir uçuş</h3>
    <div id="seamChart">${seamChart(ds)}</div>
    <div class="callout"><b>Ana bulgu.</b> Canlı GPS mozaiğinde dikiş hatası GPS'le birlikte büyüyor (RTK ${cm(mean(warpDs(ds).map((d) => d.results.rtk.gps.seam)))}, sıradan ${cm(mean(warpDs(ds).map((d) => d.results.siradan.gps.seam)))}). Fotogrametri yazılımıyla (yüzey modeli kullanılarak) GPS türü dikişi değiştirmiyor: üç GPS ile de ${cm(mean(warpDs(ds).map((d) => d.results.siradan.sfm_dsm.seam)))} civarı. Fotoğraflar birbirine kendi ortak noktalarıyla bağlanıyor; GPS yalnızca haritanın dünyadaki yerini belirliyor, o da puanlanmıyor.</div>
    <details class="more"><summary>Bütün sayılar (dikiş ve çarpılma, uçuş × GPS × yöntem)</summary>${evidenceTable(ds)}
      <p class="small muted">İki boyutlu toplu hizalama dikişi kapatır ama haritayı çarpıtır: GPS kötüleştikçe çarpılma büyür (izdüşüm doğruluğu bozulur). Fotogrametri yazılımının düz zemin kabulüyle verdiği sonuç kötümser bir sınırdır, çünkü yüzey modeli kullanılmaz. Yüzey modeliyle verilen sonuç 2 m hücreli bir yüzeye dayanır ve gerçek ortofotoya yakındır. Kusursuz yüzey her noktayı kendi yüksekliğine izdüşürür; bu, ulaşılamayacak bir alt sınırdır. Üstü çizili değerlerin uçuşları ortalamalara katılmadı: başvuru modeli GPS kaydına iyi oturmadı, yani o uçuşta "gerçek geometri"nin kendisi şüpheli.</p></details>
  </section>

  <section class="card step" id="k-imu">
    <h2>Gimbal ve IMU: ne kadar etkiliyor?</h2>
    <div id="imu"></div>
  </section>

  <section class="card step" id="k-adil">
    <h2>Karşılaştırma ne kadar adil?</h2>
    ${fairness()}
  </section>

  <section class="card step" id="k-rtk">
    <h2>RTK ve baz istasyonu</h2>
    <div id="rtk"></div>
  </section>

  <section class="card step" id="k-matris">
    <h2>Karşılaştırma</h2>
    <p class="muted">15 sistemin her biri için 6 sayı. Sayılar ya uçuşlardan <b>ölçüldü</b>, ya listeden <b>sayıldı</b> (sahada kurulan parça, çalışması şart olan parça), ya katalog fiyatı, ya da açıkça <b>tahmin</b> (yalnız süre). Hepsinde düşük değer iyi.</p>
    <div class="tablewrap" id="raw"></div>

    <h3>Ağırlık gerektirmeyen sonuç 1: geride kalan sistemler</h3>
    <p class="small muted">Bir sistem, başka bir sistem bütün ölçütlerde en az onun kadar iyi ve en az birinde daha iyiyse elenir. Bu hiçbir ağırlığa bağlı değil. %10'dan küçük farklar ölçüm gürültüsü sayılıp eşit kabul edildi.</p>
    <div id="pareto"></div>

    <h3>Ağırlık gerektirmeyen sonuç 2: kaç ağırlık setinde birinci?</h3>
    <p class="small muted">Ölçütlere 20 000 kez rastgele ağırlık verildi (her ağırlık birleşimi eşit olasılıklı). Her sistemin kaç kez birinci çıktığı:</p>
    <div id="wins"></div>

    <h3>Kendi ağırlıklarınızla</h3>
    <p class="small muted">Her ölçüt 15 sistemin içinde en iyiye 10, en kötüye 0 olacak şekilde ölçeklenir (dikiş ve çarpılmada logaritmik: 10 kat iyileşme hep aynı puan). Başlangıçta bütün ağırlıklar eşit.</p>
    <div class="two">
      <div id="weights"></div>
      <div>
        <label class="num"><span>Görevdeki fotoğraf sayısı</span><input type="range" id="photos" min="80" max="600" step="20"><output id="photosO"></output><small>adet</small></label>
        <label class="num"><span>Taramadan sonra uçakta kalan süre</span><input type="range" id="air" min="0" max="20" step="1"><output id="airO"></output><small>dk</small></label>
        <p class="small muted">Uçak taramadan sonra başka görevleri uçarken Jetson fotogrametri yazılımını çalıştırabilir; bu süre bekleme süresinden düşülür.</p>
        <label class="row"><input type="checkbox" id="pess"> Fotogrametri yazılımı için kötümser sınırı (düz zemin kabulü) kullan</label>
        <p class="small" id="timeInfo"></p>
      </div>
    </div>
    <div id="matrix"></div>
    <h3>Duyarlılık: bir ağırlığı 0'dan 10'a çekince kazanan değişiyor mu?</h3>
    <div id="sens"></div>
  </section>

  <section class="card step" id="k-sonuc">
    <h2>Sonuçların özeti</h2>
    <div id="sonuc"></div>
  </section>

  <section class="card step" id="k-rapor">
    <h2>Rapor için veriler</h2>
    <p>Rapor yazarken (kendiniz ya da bir yapay zekâ aracıyla) bu dosyaları kullanın. Özet metin bu sayfadaki bütün sayıları ve yöntemi içerir; bir yapay zekâ aracına yapıştırıp "bu verilerle teknik rapor bölümü yaz" demek yeterli.</p>
    <div class="actions wrap"><button class="primary" id="dlMd">Özet metni indir (Markdown)</button><button class="secondary" id="cpMd">Özet metni kopyala</button><button class="secondary" id="dlCsv">Bütün ölçümler (CSV)</button><a class="btn secondary" href="data/tradestudy.json" download>Ham veri (JSON)</a></div>
    <p class="small muted" id="cpInfo"></p>
    <details class="more"><summary>Özet metni göster</summary><pre class="report" id="mdPrev"></pre></details>
  </section>`;

  const SRC_TAG: Record<string, string> = { 'ölçüldü': 'satici', 'sayım': 'satici', katalog: 'yerel', tahmin: 'tahmin' };
  const wHost = $('#weights', host);
  wHost.innerHTML = '<h3>Ağırlıklar</h3>' + CRITERIA.map((c) => `<label class="num" title="${esc(c.help)}"><span>${esc(c.name)} <span class="tag ${SRC_TAG[c.source]}">${c.source}</span></span><input type="range" min="0" max="10" step="1" data-w="${c.id}" value="${st.w[c.id]}"><output data-wo="${c.id}"></output></label>`).join('')
    + '<button class="mini" id="wreset">Eşit ağırlıklar</button>';
  $<HTMLInputElement>('#photos', host).value = String(st.photos);
  $<HTMLInputElement>('#air', host).value = String(st.airMin);
  $<HTMLInputElement>('#pess', host).checked = st.pess;
  const txt = (k: string, v: number) => (k === 'seam' || k === 'warp' ? cm(v) : k === 'time' ? `${fmt(v, v < 1 ? 1 : 0)} dk` : k === 'cost' ? `${fmt(v / 1000, 1)} bin TL` : `${fmt(v, 0)}`);

  function update() {
    localStorage.setItem(KEY, JSON.stringify(st));
    for (const c of CRITERIA) $(`[data-wo="${c.id}"]`, host).textContent = String(st.w[c.id]);
    $('#photosO', host).textContent = String(st.photos); $('#airO', host).textContent = String(st.airMin);
    const tJ = sfmMinutes(ds, st.photos, 'jetson'), tY = sfmMinutes(ds, st.photos, 'yer');
    $('#timeInfo', host).innerHTML = `Fotogrametri yazılımının süresi (${st.photos} fotoğraf, <span class="tag tahmin">tahmin</span>): Jetson'da ~${fmt(tJ, 0)} dk, GPU'lu dizüstünde aktarım dahil ~${fmt(tY, 0)} dk. Uçuşlarda x86 işlemcide ölçülen sürelerden ölçeklendi; Jetson'da denenmeli.`;
    const cs = combos(ds, st);
    // ham değerler
    $('#raw', host).innerHTML = `<table class="metrics results matrix"><thead><tr><th>Sistem</th>${CRITERIA.map((c) => `<th>${esc(c.name)}<small>${c.unit} · ${c.source}</small></th>`).join('')}</tr></thead><tbody>
      ${cs.map((c) => `<tr><td><b>${esc(GPS_OPTS[c.g].short)}</b> + ${esc(PROC_OPTS[c.p].short)}</td>${CRITERIA.map((k) => {
        const tip = k.id === 'chain' ? c.chain.join(', ') : k.id === 'site' ? (GPS_OPTS[c.g].siteParts.join(', ') || 'yok') : k.id === 'time' ? c.note : `${k.help}`;
        return `<td class="num" data-tip="${esc(tip)}">${txt(k.id, c.raw[k.id])}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table>`;
    // Pareto
    const P = pareto(cs), keep = P.filter((x) => !x.by), out = P.filter((x) => x.by);
    $('#pareto', host).innerHTML = `<p><b>Elenmeyen ${keep.length} sistem:</b> ${keep.map((x) => esc(label(x.c))).join(' · ')}</p>
      <details class="more"><summary>Elenen ${out.length} sistem ve neden</summary><ul class="small">${out.map((x) => `<li>${esc(label(x.c))}: <b>${esc(label(x.by!))}</b> her ölçütte en az onun kadar iyi.</li>`).join('')}</ul></details>`;
    // kazanma oranı
    const WR = winRates(cs);
    $('#wins', host).innerHTML = `<table class="metrics"><tbody>${WR.map((x) => `<tr><td>${esc(label(x.c))}</td><td class="num" style="width:5em">%${fmt(x.pct, x.pct < 1 ? 1 : 0)}</td><td style="width:50%"><span class="bar" style="width:${x.pct}%"></span></td></tr>`).join('')}</tbody></table>
      <p class="small muted">Listede olmayan sistemler hiçbir ağırlık setinde birinci çıkmadı.</p>`;
    // kendi ağırlıklarınızla
    const R = rank(cs, st.w), best = R[0];
    $('#matrix', host).innerHTML = `<div class="tablewrap"><table class="metrics results matrix"><thead><tr><th>Sıra</th><th>Sistem</th>${CRITERIA.map((c) => `<th>${esc(c.name)}</th>`).join('')}<th>Toplam<small>/10</small></th></tr></thead><tbody>
      ${R.map((c, i) => `<tr class="${i === 0 ? 'best' : ''}"><td>${i + 1}</td><td><b>${esc(GPS_OPTS[c.g].short)}</b> + ${esc(PROC_OPTS[c.p].short)}</td>
        ${CRITERIA.map((k) => `<td class="num" data-tip="${esc(`${k.name}: ${txt(k.id, c.raw[k.id])} → ${fmt(c.sc[k.id], 1)}/10`)}"><span class="sc" style="--v:${c.sc[k.id] / 10}">${fmt(c.sc[k.id], 1)}</span></td>`).join('')}
        <td class="num"><b>${fmt(c.total, 2)}</b></td></tr>`).join('')}
    </tbody></table></div>`;
    $('#sens', host).innerHTML = `<ul class="facts">${sensitivity(cs, st).map(({ c, segs }) => segs.length === 1
      ? `<li><b>${esc(c.name)}</b> (şu an ${st.w[c.id]}): 0–10 arasında kazanan hep aynı.</li>`
      : `<li><b>${esc(c.name)}</b> (şu an ${st.w[c.id]}): ${segs.map((s) => `${s.from}${s.to !== s.from ? `–${s.to}` : ''}: ${esc(s.who)}`).join(' · ')}</li>`).join('')}</ul>`;
    const top = WR[0];
    $('#sonuc', host).innerHTML = `<ul class="facts">
        <li><b>Ağırlıktan bağımsız:</b> rastgele ağırlıkların %${fmt(top.pct, 0)}'ında birinci <b>${esc(label(top.c))}</b>${WR[1] ? `; sonra ${esc(label(WR[1].c))} (%${fmt(WR[1].pct, 0)})` : ''}. Elenmeyen sistemler: ${keep.map((x) => esc(label(x.c))).join(', ')}.</li>
        <li><b>Sizin ağırlıklarınızla:</b> ${esc(label(best))} (${fmt(best.total, 2)}/10).</li>
        <li><b>RTK:</b> tablodaki sayılar: RTK, fotogrametri yazılımıyla yapılan haritada dikişi değiştirmiyor, sahaya ${GPS_OPTS.rtk.siteParts.length} ek parça ve ~${fmt(mean(GPS_OPTS.rtk.setupMin), 0)} dk kurulum, zincire ${GPS_OPTS.rtk.chain.length - 1} arıza noktası ekliyor.</li>
        <li>Fotogrametri yazılımı, dokusuz zeminde modeli kuramayabilir${(() => { const sn = ds.find((d) => d.id === 'seneca'); return sn ? ` (az dokulu Seneca tarlasında model kuruldu: ${sn.registered}/${sn.images} fotoğraf)` : ''; })()}; canlı GPS mozaiğini her durumda yedek olarak üretmek ek parça istemiyor.</li>
        <li>En büyük belirsizlik, fotogrametri yazılımının Jetson'da ne kadar süreceği (şu an tahmin). İlk deney: ~200 fotoğraflık bir uçuşla Orin NX'te OpenDroneMap'i çalıştırıp süreyi ölçmek.</li>
      </ul>
      <p class="small muted">Yöntem ve sınırlar: <a href="#/notlar">Notlar</a>. Ölçüm betikleri: scripts/eval (Python, pycolmap).</p>`;
  }


  $('#rtk', host).innerHTML = rtkSection(ds);
  $('#imu', host).innerHTML = imuSection(ds);
  const md = () => reportMd(ds, st);
  $('#mdPrev', host).textContent = md();
  $('#dlMd', host).addEventListener('click', () => saveFile('suas-harita-karsilastirma.md', md(), 'text/markdown'));
  $('#dlCsv', host).addEventListener('click', () => saveFile('suas-harita-olcumler.csv', resultsCsv(ds), 'text/csv'));
  $('#cpMd', host).addEventListener('click', async () => { try { await navigator.clipboard.writeText(md()); $('#cpInfo', host).textContent = 'Kopyalandı.'; } catch { $('#cpInfo', host).textContent = 'Kopyalanamadı; "Özet metni göster"den seçip kopyalayın.'; } });
  host.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.w) st.w[t.dataset.w] = Number(t.value);
    else if (t.id === 'photos') st.photos = Number(t.value);
    else if (t.id === 'air') st.airMin = Number(t.value);
    else if (t.id === 'pess') st.pess = t.checked;
    else return;
    update();
  });
  $('#wreset', host).addEventListener('click', () => { st.w = defaultW(); $$<HTMLInputElement>('[data-w]', host).forEach((i) => (i.value = String(st.w[i.dataset.w!]))); update(); });
  host.addEventListener('mousemove', (e) => { const n = (e.target as Element).closest?.('[data-tip]') as HTMLElement | null; if (n) showTip(e, n.dataset.tip!); else hideTip(); });
  host.addEventListener('mouseleave', hideTip);
  update();
}

// ---------------------------------------------------------------- RTK bölümü
function rtkSection(ds: Dataset[]) {
  const avg = (g: G, m: EvalMethod, k: 'seam' | 'shift' | 'warp') => mean(warpDs(ds).map((d) => d.results[g][m][k] ?? d.results[g][m].shape));
  const row = (name: string, cells: string[]) => `<tr><td>${name}</td>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  return `
    <div class="callout"><b>Öneri: RTK kullanılmasın.</b> Gerekçe: 45 dakikalık kural. Süre başlamadan hiçbir cihaz açılamıyor, yani baz istasyonu bu 45 dakikanın içinde kurulup konumunu ölçmek zorunda. RTK sisteme ek karmaşıklık ve ek hata yüzeyi getiriyor (ikinci alıcı, anten, tripod, telsiz; her biri ayrı arıza noktası). Getirisi az: canlı mozaikte biraz daha iyi sonuç veriyor, fotogrametri yazılımıyla ölçülen bir fark yok.</div>
    <p>RTK, GPS hatasını santimetreye indirir. Ama bunun için sahada, uçağın ~birkaç km yakınında, konumu sabit bir <b>baz istasyonu</b> çalışmalı ve düzeltmeleri telsizle uçağa göndermeli. Asıl soru: SUAS'ta bunun getirisi götürüsüne değer mi?</p>
    <h3>Getirisi: ölçülen</h3>
    <div class="tablewrap"><table class="metrics rtkcmp"><thead><tr><th>${warpDs(ds).length} uçuşun ortalaması</th><th>Sıradan GPS</th><th>Çift frekans</th><th>RTK</th></tr></thead><tbody>
      ${row('Canlı GPS mozaiğinde dikiş hatası', GS.map((g) => cm(avg(g, 'gps', 'seam'))))}
      ${row('Fotogrametri yazılımıyla dikiş hatası', GS.map((g) => cm(avg(g, 'sfm_dsm', 'seam'))))}
      ${row('Fotogrametri yazılımıyla çarpılma', GS.map((g) => cm(avg(g, 'sfm_dsm', 'warp'))))}
      ${row('Fotogrametri yazılımıyla haritanın dünyadaki kayması (puanlanmıyor)', GS.map((g) => cm(avg(g, 'sfm_dsm', 'shift'))))}
    </tbody></table></div>
    <p class="small">RTK yalnızca canlı GPS mozaiğinde dikişi gözle görülür biçimde iyileştiriyor. Fotogrametri yazılımıyla dikiş zaten santimetre düzeyinde; RTK'nin farkı puanlanmayan mutlak kaymada kalıyor.</p>

    <h3>Götürüsü: baz istasyonunu kurmak</h3>
    <div class="tablewrap"><table class="metrics rtkcmp"><thead><tr><th>Sorun</th><th>Ayrıntı</th><th>Etkisi</th></tr></thead><tbody>
      <tr><td><b>45 dakikanın içinde</b></td><td>Kural 3.1.1: süre başlamadan hiçbir cihaz açılamaz. Baz istasyonu süre başladıktan sonra kurulur, açılır ve kendi konumunu ölçer (u-blox "survey-in").</td><td>Tipik 5–15 dk (tripod, anten, telsiz, survey-in en az birkaç dk). Bu süre uçuştan veya işlemeden gider. <span class="tag tahmin">tahmin</span></td></tr>
      <tr><td><b>Mutlak doğruluk yine metre</b></td><td>Bilinen bir noktaya kurulmadıkça baz kendi konumunu birkaç dakikalık ortalamayla ~1–2 m hatayla bulur. Uçak baza göre santimetre doğrudur ama bütün harita bazın hatası kadar kayar.</td><td>Kısa survey-in ile RTK'nin mutlak doğruluk avantajı da büyük ölçüde kaybolur (zaten puanlanmıyor).</td></tr>
      <tr><td><b>Yerleştirme</b></td><td>Açık gökyüzü görmeli; çadır, araç, insan ve metal masalar yansıma (çok yol) yapar. Takımın alanı 3 × 3 m çadır. Tripod devrilir veya kımıldarsa bütün düzeltmeler kayar.</td><td>Çadırın dışında, uçuş hattının yanında ayrı bir yer gerekir; kimin, nereye koyacağı önceden belli olmalı.</td></tr>
      <tr><td><b>Operatör</b></td><td>Kural 3.3: operatör olmayanlar yardım edemez; pilot ve yer istasyonu operatörü uçuşta başka iş yapamaz.</td><td>Bazı kuran kişi operatör sayılır; az operatör puanını düşürebilir veya kurulumu pilot/GCS operatörü yapar ve hazırlık uzar.</td></tr>
      <tr><td><b>Telsiz</b></td><td>Düzeltmeler 915 MHz / 2,4 GHz telsizle gider (FCC uyumlu cihaz şart; Türkiye'de kullanılan 433/868 MHz modüller ABD'de uygun olmayabilir). Hakemler frekans yönetmiyor; herkes aynı bantta.</td><td>Bağlantı koparsa RTK "float"a, sonra sıradan GPS'e düşer. Telemetri bağlantısı üzerinden de gönderilebilir (ek telsiz yok, ama telemetri yüklenir).</td></tr>
      <tr><td><b>Taşıma</b></td><td>İkinci GNSS alıcısı, anten, tripod, telsiz, batarya Türkiye'den ABD'ye uçakla taşınır; yedeği de gerekir.</td><td>Bagaj ve gümrük; lityum bataryalar el bagajında, 100 Wh altı.</td></tr>
    </tbody></table></div>

    <h3>RTK'nin diğer türleri</h3>
    <div class="tablewrap"><table class="metrics rtkcmp"><thead><tr><th>Tür</th><th>Sahada baz?</th><th>SUAS'ta durum</th></tr></thead><tbody>
      <tr><td><b>NTRIP</b> (internetten bölgesel referans ağı)</td><td>Yok</td><td>Sahada mobil internet ve o eyaletin ağına üyelik gerekir; kapsama doğrulanmalı. Güvenlik işlevleri internete bağlı olamaz (bölüm 5) ama harita güvenlik işlevi değil.</td></tr>
      <tr><td><b>PPK</b> (ham veri kaydı, uçuştan sonra düzeltme)</td><td>Kendi bazımız veya yakın sabit istasyon (CORS) verisi</td><td>Telsiz yok, ama düzeltme verisi görev süresi içinde gerekir; CORS dosyaları genellikle saatlik yayınlanır. 45 dakikaya sığmayabilir.</td></tr>
      <tr><td><b>Çift frekans, düzeltmesiz</b></td><td>Yok</td><td>RTK donanımı ama baz yok: ~1 m. Kurulum yükü sıfır.</td></tr>
    </tbody></table></div>
    <p class="note">Özet: fotogrametri yazılımı kullanıldığında RTK'nin harita puanına ölçülen katkısı yok; canlı GPS mozaiğinde dikişi biraz iyileştirir. Bedeli: ek parçalar, ek hata yüzeyi, 45 dakikadan yiyen kurulum, taşıma ve telsiz riski. Karşılaştırmada bu bedel "45 dakikadan yediği süre", "sahada kurulan ek parça" ve "çalışması şart olan parça" sütunlarında.</p>`;
}

// ---------------------------------------------------------------- gimbal ve IMU
const IMU_MS: EvalMethod[] = ['gps', 'gps_dem', 'toplu', 'sfm_dsm'];
function imuTable(ds: Dataset[]) {
  const runs = ds.filter((d) => (d.imuRuns?.length ?? 0) >= 3);
  if (!runs.length) return null;
  const tilts = runs[0].imuRuns!.map((r) => r.tiltDeg);
  const v = (g: G, m: string, ti: number, k: 'seam' | 'warp') => mean(warpDs(runs).map((d) => d.imuRuns![ti].results[g][m]?.[k] ?? NaN));
  return { runs, tilts, v };
}
function imuSection(ds: Dataset[]) {
  const T = imuTable(ds);
  const intro = `<p><b>Gimbal</b> kamerayı uçak yatsa da dik aşağı bakar halde tutar. Gimbal yoksa kamera uçakla birlikte yatar (rüzgârda birkaç derece); fotoğrafın yere nereye düştüğünü hesaplamak için o anki eğimin IMU'dan tam bilinmesi gerekir. Eğimdeki her 1° hata, fotoğrafı yerde irtifa × tan(1°) kadar kaydırır: 60 m irtifada ~${fmt(60 * Math.tan(Math.PI / 180), 2)} m, 3°'de ~${fmt(60 * Math.tan(3 * Math.PI / 180), 1)} m.</p>
    <p class="muted">Aynı uçuşlar IMU'nun eğim hatası büyütülerek yeniden hesaplandı: <b>0,3°</b> (gimballi kamera, ana karşılaştırmadaki değer), <b>1°</b> (gimbalsız, iyi IMU ve zaman eşlemesi), <b>3°</b> (gimbalsız, titreşim veya fotoğraf–IMU zaman kayması). Yön hatası hepsinde 1°.</p>`;
  if (!T) return intro + '<p class="small muted">Bu hesap henüz eklenmedi.</p>';
  const { runs, tilts, v } = T;
  const th = tilts.map((t) => `<th colspan="2">Eğim hatası ${fmt(t, 1)}°${t < 0.5 ? '<small>gimballi</small>' : '<small>gimbalsız</small>'}</th>`).join('');
  const rows = IMU_MS.flatMap((m) => (['rtk', 'siradan'] as G[]).map((g, i) => `<tr class="${i === 0 ? 'grp' : ''}">${i === 0 ? `<td rowspan="2"><b>${EM_NAME[m]}</b></td>` : ''}<td>${GPS_OPTS[g].short}</td>
    ${tilts.map((_, ti) => `<td class="num">${cm(v(g, m, ti, 'seam'))}</td><td class="num muted">${cm(v(g, m, ti, 'warp'))}</td>`).join('')}</tr>`)).join('');
  const k = tilts.length - 1;
  return intro + `<div class="tablewrap"><table class="metrics ev"><thead><tr><th rowspan="2">Yöntem</th><th rowspan="2">GPS</th>${th}</tr><tr>${tilts.map(() => '<th>dikiş</th><th>çarpılma</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    <ul class="facts">
      <li><b>Canlı GPS mozaiği:</b> RTK ile dikiş ${cm(v('rtk', 'gps', 0, 'seam'))} → ${cm(v('rtk', 'gps', k, 'seam'))}. RTK'nin santimetre konumu, gimbal yoksa eğim hatasının altında kalır.</li>
      <li><b>Fotogrametri yazılımı:</b> ${cm(v('siradan', 'sfm_dsm', 0, 'seam'))} → ${cm(v('siradan', 'sfm_dsm', k, 'seam'))}. Kamera açısını fotoğraflardan kendisi bulduğu için IMU hatasından etkilenmez.</li>
      <li><b>Hesaba katılmayanlar</b> (gimbalsız kamerada gerçekte ek kayıp): hareket bulanıklığı ve titreşim, eğik çekilen fotoğrafların farklı görünmesi (eşleştirme zorlaşır), rolling shutter bozulması. Bunlar eşleştirmeye dayanan yöntemleri (toplu hizalama ve fotogrametri yazılımı) etkiler; tablodaki sayılar bu yüzden gimbalsız durum için iyimser.</li>
      <li>Gimbal ~150–300 g ve ~3–10 bin TL ekler (tahmin). ${warpDs(runs).length} uçuşun ortalaması.</li>
    </ul>`;
}

// ---------------------------------------------------------------- adillik
const FAIR_INTRO = 'Bütün yöntemlere aynı fotoğraflar, aynı lens kalibrasyonu, aynı GPS ve IMU hata dizileri (aynı rastgele tohumlar) ve aynı ölçüm noktaları verildi. Ama ölçüm düzeneği bazı yöntemlere iyimser davranıyor:';
const FAIR: [string, string, string][] = [
  ['Fotogrametri yazılımı', '"Gerçek geometri" fotogrametri yazılımının kurduğu modelin kendisi; modelin kendi hataları (bükülme) görünmez. Ölçüm noktaları da modeli kuranlar gibi SIFT ile bulundu.', "Çarpılma iyimser. Helenenschacht'ta yerde ölçülmüş 5 kontrol noktasıyla denetlendi: şekil hatası ~10–15 cm. Dikiş biraz iyimser; 2 m hücreli yüzey ile kusursuz yüzey arasındaki fark bunun ölçüsü."],
  ['İki boyutlu toplu hizalama', 'Eşleşmeleri fotogrametri yazılımının doğrulanmış noktalarından alıyor (yanlış eşleşme yok).', 'Dikiş iyimser; gerçekte yanlış eşleşmeler dikişi büyütebilir.'],
  ['Canlı GPS mozaiği (iki türü)', 'Fotoğraf ile GPS kaydı arasında zaman kayması yok kabul edildi; lens kalibrasyonu kusursuz.', "Dikiş iyimser: 0,1 sn zaman kayması 8 m/s'de ~0,8 m ek hata demek."],
  ['Canlı mozaik + yükseklik modeli', 'Yükseklik modeli uçuşun fotogrametri yazılımıyla kurulan modelinden (zemin kısmı) alındı; gerçekte hazır veri (ör. USGS 1 m lidar) kullanılır.', 'Benzer çözünürlükte; etkisi küçük.'],
];
const FAIR_END = "Sonuca etkisi: fotogrametri yazılımı ile diğer yöntemler arasındaki dikiş farkı 10–100 kat; bu iyimserlik payları bunun çok altında, sıralamayı değiştirmez. Fotogrametri yazılımının santimetre cinsinden değeri gerçek bir ortofotoda büyük olasılıkla daha yüksek çıkar. Kesin doğrulama: Jetson'da OpenDroneMap ile gerçek ortofoto üretip aynı ölçüm noktalarıyla ölçmek.";
function fairness() {
  return `<p>${FAIR_INTRO}</p>
    <div class="tablewrap"><table class="metrics"><thead><tr><th>Yöntem</th><th>Lehine olan</th><th>Etkisi</th></tr></thead><tbody>
      ${FAIR.map(([m, a, e]) => `<tr><td><b>${m}</b></td><td>${esc(a)}</td><td>${esc(e)}</td></tr>`).join('')}
    </tbody></table></div>
    <p><b>${FAIR_END.split(':')[0]}:</b>${esc(FAIR_END.slice(FAIR_END.indexOf(':') + 1))}</p>`;
}

// ---------------------------------------------------------------- rapor dışa aktarımı
function saveFile(name: string, text: string, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function resultsCsv(ds: Dataset[]) {
  const rows = [['ucus', 'gps', 'yontem', 'imu_egim_derece', 'dikis_m', 'dikis_p90_m', 'carpilma_m', 'kayma_m', 'dikis_piksel', 'carpilma_ortalamaya_katildi']];
  for (const d of ds) {
    for (const g of GS) for (const m of Object.keys(d.results[g]) as EM[]) {
      const r = resOf(d, g, m)!; rows.push([d.id, g, m, String(d.imu.tiltDeg), r.seam.toFixed(4), r.seamP90.toFixed(4), (r.warp ?? r.shape).toFixed(4), r.shift.toFixed(4), r.seamPx.toFixed(2), String(d.warpOk !== false)]);
    }
    for (const run of (d.imuRuns ?? []).slice(1)) for (const g of GS) for (const [m, r] of Object.entries(run.results[g])) rows.push([d.id, g, m, String(run.tiltDeg), r.seam.toFixed(4), '', r.warp.toFixed(4), '', '', String(d.warpOk !== false)]);
  }
  return rows.map((r) => r.join(',')).join('\n') + '\n';
}
function reportMd(ds: Dataset[], st: St) {
  const st0: St = { ...st, w: defaultW(), pess: false };
  const cs = combos(ds, st0), P = pareto(cs), WR = winRates(cs);
  const L: string[] = [];
  const t = (h: string[], rows: string[][]) => { L.push(`| ${h.join(' | ')} |`, `|${h.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), ''); };
  L.push('# SUAS 2027 alan haritası: sistem karşılaştırması', '', `Kaynak: UAV Mapping Lab (${location.origin}${location.pathname}). Bütün sayılar gerçek drone uçuşlarında ölçüldü, sayıldı, katalogdan alındı ya da tahmin olarak işaretlendi.`, '');
  L.push('## Sabitler', '', '- Uçak bilgisayarı: Jetson Orin NX 16 GB.', '- Bütün İHA için bütçe: 400 000 TL.', '- "Fotogrametri" bir yazılımdır (OpenDroneMap, ücretsiz); aynı ucuz kameranın fotoğraflarını işler, ek sensör gerekmez.', '- SUAS teslimi: alanın tek bir 2B harita görüntüsü (PNG/JPEG), 45 dakikalık görev süresi içinde USB ile; hakem 0–150 puan verir (kapsama, dikiş, izdüşüm doğruluğu, kalite). Mutlak konum doğruluğu puanlanmaz.', '');
  L.push('## Seçenekler', '', 'GPS:', ...GS.map((g) => `- ${GPS_OPTS[g].name}: ${GPS_OPTS[g].sigma}. ${GPS_OPTS[g].why}`), '', 'İşleme:', ...PS.map((p) => `- ${PROC_OPTS[p].name} (${PROC_OPTS[p].where}). ${PROC_OPTS[p].why}`), '');
  L.push('## Ölçüm yöntemi', '', '- Her uçuşta GPS kullanmadan, fotogrametri yazılımıyla bir model kuruldu, GPS kaydına oturtuldu ve "gerçek geometri" kabul edildi.', '- Her GPS türünün tipik hatası (yavaş kayan sapma + gürültü; RTK σ 0,02 m, çift frekans σ 1 m, sıradan σ 2,5 m) ve IMU hatası (yön 1°, eğim 0,3°) eklendi; her yöntem 5 rastgele hata dizisiyle çalıştırıldı.', '- Dikiş hatası: örtüşen fotoğraflarda modelden bağımsız bulunan ortak zemin noktalarının, yöntemin haritasında iki fotoğraftan kaç cm ayrı düştüğü.', '- Çarpılma: haritaya en iyi oturan döndürme, ölçek ve kaydırma çıkarıldıktan sonra kalan yer hatası.', '- Fotogrametri yazılımının ortofotosu, modelin noktalarından kurulan 2 m hücreli bir yüzeye izdüşürüldü.', '');
  L.push('## Uçuşlar', '');
  t(['Uçuş', 'Arazi', 'Uçak', 'İrtifa (m)', 'Engebe (m)', 'Fotoğraf', 'Model–GPS uyumu', 'Kaynak'], ds.map((d) => [d.title, d.terrain, d.platform, fmt(d.aglM, 0), fmt(d.reliefM, 0), `${d.registered}/${d.images}`, `${cm(d.refFitM)}${d.warpOk === false ? ' (çarpılma ortalamaya katılmadı)' : ''}`, `${d.source} (${d.license})`]));
  L.push(`## Dikiş ve çarpılma (${warpDs(ds).length} uçuşun ortalaması)`, '', `Başvuru modeli GPS kaydına iyi oturmayan uçuşlar (${ds.filter((d) => d.warpOk === false).map((d) => d.title).join(', ') || 'yok'}) ortalamalara katılmadı; sayıları CSV'de.`, '');
  const ms: EM[] = ['gps', 'gps_dem', 'toplu', 'sfm_duz', 'sfm_dsm', 'sfm_ideal'];
  t(['Yöntem', ...GS.flatMap((g) => [`${GPS_OPTS[g].short} dikiş`, `${GPS_OPTS[g].short} çarpılma`])],
    ms.filter((m) => ds.every((d) => resOf(d, 'rtk', m))).map((m) => [EM_NAME[m], ...GS.flatMap((g) => [cm(mean(warpDs(ds).map((d) => resOf(d, g, m)!.seam))), cm(mean(warpDs(ds).map((d) => resOf(d, g, m)!.warp ?? resOf(d, g, m)!.shape)))])]));
  L.push('Uçuş başına bütün sayılar ekteki CSV dosyasında.', '');
  const T = imuTable(ds);
  if (T) {
    L.push('## Gimbal ve IMU etkisi', '', `Aynı uçuşlar IMU eğim hatası büyütülerek yeniden hesaplandı (0,3°: gimballi, 1° ve 3°: gimbalsız). ${warpDs(T.runs).length} uçuşun ortalaması. Gimbalsız kamerada ayrıca bulanıklık, eğik görüntü ve rolling shutter kayıpları olur; bunlar hesaba katılmadı.`, '');
    t(['Yöntem', 'GPS', ...T.tilts.flatMap((x) => [`dikiş ${fmt(x, 1)}°`, `çarpılma ${fmt(x, 1)}°`])], IMU_MS.flatMap((m) => (['rtk', 'siradan'] as G[]).map((g) => [EM_NAME[m], GPS_OPTS[g].short, ...T.tilts.flatMap((_, ti) => [cm(T.v(g, m, ti, 'seam')), cm(T.v(g, m, ti, 'warp'))])])));
  }
  L.push('## 15 sistemin karşılaştırması', '', 'Ölçütler (hepsinde düşük iyi):', ...CRITERIA.map((c) => `- ${c.name} (${c.unit}, ${c.source}): ${c.help}`), '');
  t(['Sistem', ...CRITERIA.map((c) => `${c.name} (${c.unit})`)], cs.map((c) => [label(c), ...CRITERIA.map((k) => k.id === 'seam' || k.id === 'warp' ? cm(c.raw[k.id]) : k.id === 'cost' ? `${fmt(c.raw.cost / 1000, 1)} bin TL` : fmt(c.raw[k.id], k.id === 'time' ? 1 : 0))]));
  L.push(`Fotogrametri yazılımının süresi tahmindir (${st0.photos} fotoğraf; x86'da ölçülen sürelerden ölçeklendi).`, '');
  L.push('### Ağırlıktan bağımsız sonuçlar', '', `- Pareto (başka bir sistem her ölçütte en az onun kadar iyi değilse elenmez; %10'dan küçük farklar eşit): ${P.filter((x) => !x.by).map((x) => label(x.c)).join(', ')}.`, `- 20 000 rastgele ağırlık setinde birincilik oranı: ${WR.map((x) => `${label(x.c)} %${fmt(x.pct, 0)}`).join(', ')}.`, '');
  L.push('## RTK', '', `- Öneri: RTK kullanılmasın. Baz istasyonu 45 dakikanın içinde kurulup konumunu ölçmek zorunda; sahaya ${GPS_OPTS.rtk.siteParts.length} ek parça (${GPS_OPTS.rtk.siteParts.join(', ')}) ve ~${fmt(mean(GPS_OPTS.rtk.setupMin), 0)} dk kurulum, zincire ${GPS_OPTS.rtk.chain.length - 1} ek arıza noktası ekliyor.`, `- Fotogrametri yazılımıyla dikiş RTK'siz ${cm(mean(warpDs(ds).map((d) => d.results.siradan.sfm_dsm.seam)))}, RTK ile ${cm(mean(warpDs(ds).map((d) => d.results.rtk.sfm_dsm.seam)))}.`, '');
  L.push('## Sınırlar ve adillik', '', FAIR_INTRO, '', ...FAIR.map(([m, a, e]) => `- **${m}:** ${a} ${e}`), '', FAIR_END, '');
  return L.join('\n');
}
