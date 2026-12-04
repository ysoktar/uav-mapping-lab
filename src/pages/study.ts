// Karar sayfası (ana sayfa): SUAS 2027 alan haritası için sistematik mühendislik karşılaştırması.
// Akış: 1 gereksinimler (kurallardan) → 2 seçenekler → 3 kanıt (6 gerçek uçuş) → 4 RTK ve baz istasyonu → 5 karar matrisi (ağırlıklar ayarlanır) → 6 sonuç.
// Uçak bilgisayarı kesin: Jetson Orin NX 16 GB. Ölçülen ve tahmin edilen her sayı ayrı işaretlidir.
import { partById, priceRange } from '../data/hardware';
import { CRITERIA, GPS_OPTS, logScore, PROC_OPTS, sfmMinutes, type Dataset, type EvalMethod, type G, type P, type Study } from '../data/tradestudy';
import { term } from '../data/glossary';
import { $, $$, esc, fmt } from '../ui/dom';
import { hideTip, showTip } from '../ui/charts';

const GS: G[] = ['siradan', 'cift', 'rtk'];
const PS: P[] = ['canli', 'toplu', 'sfm_jetson', 'sfm_yer'];
const GCOL: Record<G, string> = { rtk: 'var(--s1)', cift: 'var(--s2)', siradan: 'var(--s3)' };
const GSHAPE: Record<G, string> = { rtk: 'circle', cift: 'square', siradan: 'diamond' };
const EM_NAME: Record<EvalMethod, string> = { gps: 'Canlı GPS mozaiği', toplu: '2B toplu hizalama', sfm_duz: 'Fotogrametri, düz zemine', sfm_dsm: 'Fotogrametri, yüzey modeline' };
const USD = 42;
const KEY = 'uml.study.v1';

let data: Promise<Study | null> | null = null;
const load = (): Promise<Study | null> => (data ??= fetch('data/tradestudy.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null));

interface St { w: Record<string, number>; pess: boolean; photos: number; airMin: number }
function loadSt(): St {
  const d: St = { w: Object.fromEntries(CRITERIA.map((c) => [c.id, c.weight])), pess: false, photos: 200, airMin: 0 };
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s) return { ...d, ...s, w: { ...d.w, ...s.w } }; } catch { /* yok */ }
  return d;
}

const cm = (m: number) => (m < 0.995 ? `${fmt(m * 100, m < 0.1 ? 1 : 0)} cm` : `${fmt(m, 2)} m`);
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const cost = (g: G) => { const r = priceRange(partById(GPS_OPTS[g].part)!, USD); return (r[0] + r[1]) / 2 + (g === 'rtk' ? 2 * 60 * USD : 0); }; // RTK: + telsiz çifti (~60 USD × 2, tahmin)

interface Combo { g: G; p: P; raw: Record<string, number>; sc: Record<string, number>; total: number; note: Record<string, string> }

function combos(ds: Dataset[], st: St): Combo[] {
  const cmin = Math.min(...GS.map(cost));
  const tJ = sfmMinutes(ds, st.photos, 'jetson'), tY = sfmMinutes(ds, st.photos, 'yer');
  const regMin = Math.min(...ds.map((d) => d.registered / d.images));
  return GS.flatMap((g) => PS.map((p) => {
    const O = PROC_OPTS[p], m = st.pess && O.pess ? O.pess : O.method;
    const seam = mean(ds.map((d) => d.results[g][m].seam)), shape = mean(ds.map((d) => d.results[g][m].shape));
    const proc = p === 'canli' ? 0 : p === 'toplu' ? 1 : p === 'sfm_jetson' ? Math.max(0, tJ - st.airMin) : tY;
    const setup = mean(GPS_OPTS[g].setupMin);
    const time = proc + setup;
    const risk = Math.max(0, Math.min(10, O.risk + GPS_OPTS[g].risk - (p.startsWith('sfm') && regMin < 0.9 ? 1 : 0)));
    const raw = { seam, shape, time, risk, logistics: GPS_OPTS[g].logistics, cost: cost(g) };
    const sc = { seam: logScore(seam, 0.02, 3), shape: logScore(shape, 0.05, 10), time: Math.max(0, 10 * (1 - time / 25)), risk, logistics: raw.logistics, cost: 10 * cmin / raw.cost };
    const note = { time: `${p === 'canli' ? 'işlem yok' : p === 'toplu' ? 'işlem ~1 dk' : `işlem ~${fmt(proc, 0)} dk`}${setup ? ` + baz kurulumu ~${fmt(setup, 0)} dk` : ''}` } as Record<string, string>;
    return { g, p, raw, sc, total: 0, note };
  }));
}
function rank(cs: Combo[], w: Record<string, number>) {
  const W = CRITERIA.reduce((s, c) => s + (w[c.id] ?? 0), 0) || 1;
  for (const c of cs) c.total = CRITERIA.reduce((s, k) => s + c.sc[k.id] * (w[k.id] ?? 0), 0) / W;
  return [...cs].sort((a, b) => b.total - a.total);
}
const label = (c: Pick<Combo, 'g' | 'p'>) => `${GPS_OPTS[c.g].short} + ${PROC_OPTS[c.p].short}`;

/** Duyarlılık: bir ölçütün ağırlığı 0–100 arasında değişince kazanan değişiyor mu? */
function sensitivity(cs: Combo[], st: St) {
  const win0 = rank(cs, st.w)[0];
  return CRITERIA.map((c) => {
    const flips: { at: number; to: string }[] = [];
    let prev = '';
    for (let v = 0; v <= 100; v += 1) {
      const top = rank(cs, { ...st.w, [c.id]: v })[0], k = label(top);
      if (prev && k !== prev) flips.push({ at: v, to: k });
      prev = k;
    }
    return { c, flips, base: label(win0) };
  });
}

// ---------------------------------------------------------------- grafik: veri seti başına dikiş hatası (log ölçek)
function seamChart(ds: Dataset[]) {
  const ms: EvalMethod[] = ['gps', 'toplu', 'sfm_duz', 'sfm_dsm'];
  const W = 1000, l = 230, r = 30, rowH = 64, t = 14, b = 40, H = t + ms.length * rowH + b;
  const lo = 0.01, hi = 10, x = (v: number) => l + (Math.log(Math.max(lo, Math.min(hi, v)) / lo) / Math.log(hi / lo)) * (W - l - r);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Veri seti başına dikiş hatası, yönteme ve GPS türüne göre">`;
  for (const v of [0.01, 0.03, 0.1, 0.3, 1, 3, 10]) s += `<line x1="${x(v)}" x2="${x(v)}" y1="${t - 6}" y2="${H - b}" class="grid"/><text x="${x(v)}" y="${H - b + 18}" class="axis" text-anchor="middle">${cm(v)}</text>`;
  s += `<text x="${(l + W - r) / 2}" y="${H - 4}" class="axis" text-anchor="middle">Dikiş hatası (logaritmik ölçek, sola doğru daha iyi)</text>`;
  ms.forEach((m, i) => {
    const y0 = t + i * rowH + rowH / 2;
    s += `<text x="${l - 12}" y="${y0 + 4}" text-anchor="end" class="lbl">${EM_NAME[m]}</text>`;
    GS.forEach((g, gi) => {
      const y = y0 + (gi - 1) * 14;
      for (const d of ds) {
        const v = d.results[g][m].seam, cx = x(v), col = GCOL[g];
        const tip = esc(`${d.title} · ${GPS_OPTS[g].short} · ${EM_NAME[m]}: ${cm(v)} (${fmt(d.results[g][m].seamPx, 1)} px)`);
        const shape = GSHAPE[g] === 'circle' ? `<circle cx="${cx}" cy="${y}" r="5"` : GSHAPE[g] === 'square' ? `<rect x="${cx - 4.5}" y="${y - 4.5}" width="9" height="9" rx="1.5"`
          : `<path d="M${cx} ${y - 6}L${cx + 6} ${y}L${cx} ${y + 6}L${cx - 6} ${y}Z"`;
        s += `${shape} fill="${col}" stroke="var(--surface)" stroke-width="2" data-tip="${tip}"/>`;
      }
      const mv = mean(ds.map((d) => d.results[g][m].seam));
      s += `<line x1="${x(mv)}" x2="${x(mv)}" y1="${y - 7}" y2="${y + 7}" stroke="var(--text)" stroke-width="2" data-tip="${esc(`${GPS_OPTS[g].short} ortalaması: ${cm(mv)}`)}"/>`;
    });
  });
  s += '</svg>';
  const legend = `<div class="legend">${GS.map((g) => `<span><svg width="14" height="14" viewBox="-7 -7 14 14">${GSHAPE[g] === 'circle' ? '<circle r="5"' : GSHAPE[g] === 'square' ? '<rect x="-4.5" y="-4.5" width="9" height="9"' : '<path d="M0 -6L6 0L0 6L-6 0Z"'} fill="${GCOL[g]}"/></svg>${GPS_OPTS[g].short}</span>`).join('')}<span><svg width="14" height="14"><line x1="7" x2="7" y1="0" y2="14" stroke="var(--text)" stroke-width="2"/></svg>ortalama</span></div>`;
  return `${legend}<div class="chart">${s}</div>`;
}

function evidenceTable(ds: Dataset[]) {
  const ms: EvalMethod[] = ['gps', 'toplu', 'sfm_duz', 'sfm_dsm'];
  return `<div class="tablewrap"><table class="metrics ev"><thead><tr><th rowspan="2">Uçuş</th><th rowspan="2">GPS</th>${ms.map((m) => `<th colspan="2">${EM_NAME[m]}</th>`).join('')}</tr>
    <tr>${ms.map(() => '<th>dikiş</th><th>çarpıklık</th>').join('')}</tr></thead><tbody>
    ${ds.map((d) => GS.map((g, i) => `<tr class="${i === 0 ? 'grp' : ''}">${i === 0 ? `<td rowspan="3"><b>${esc(d.title)}</b><small>${fmt(d.aglM, 0)} m irtifa · ${fmt(d.reliefM, 0)} m engebe</small></td>` : ''}<td>${GPS_OPTS[g].short}</td>
      ${ms.map((m) => { const r = d.results[g][m]; return `<td class="num">${cm(r.seam)}</td><td class="num muted">${cm(r.shape)}</td>`; }).join('')}</tr>`).join('')).join('')}
    </tbody></table></div>`;
}

// ---------------------------------------------------------------- sayfa
export async function renderStudy(root: HTMLElement) {
  const st = loadSt();
  root.innerHTML = `
  <section class="intro">
    <h1>SUAS 2027 haritası: hangi sistem?</h1>
    <p>Bu sayfa bir mühendislik karşılaştırması: kurallardan gereksinimleri çıkarır, mantıklı her donanım ve algoritma seçeneğini <b>6 gerçek drone uçuşunda</b> ölçer, sonra ağırlıklı bir karar matrisiyle sıralar. Ağırlıkları siz değiştirirsiniz; karar sizin. Sabit olan tek şey uçak bilgisayarı: <b>Jetson Orin NX 16 GB</b>.</p>
    <ol class="steps"><li><a href="#k-ger">Gereksinimler</a></li><li><a href="#k-sec">Seçenekler</a></li><li><a href="#k-kanit">Kanıt: 6 uçuş</a></li><li><a href="#k-rtk">RTK ve baz istasyonu</a></li><li><a href="#k-matris">Karar matrisi</a></li><li><a href="#k-sonuc">Sonuç</a></li></ol>
  </section>
  <div id="study"><p class="muted">Ölçümler yükleniyor…</p></div>`;
  const S = await load();
  const host = $('#study', root);
  if (!S?.datasets?.length) { host.innerHTML = '<p class="muted">Ölçüm dosyası (data/tradestudy.json) bulunamadı.</p>'; return; }
  const ds: Dataset[] = S.datasets;
  const nImg = ds.reduce((s, d) => s + d.registered, 0);

  host.innerHTML = `
  <section class="card step" id="k-ger">
    <h2><span class="n">1</span>Gereksinimler: SUAS ne puanlıyor, ne kısıtlıyor?</h2>
    <div class="tablewrap"><table class="metrics req"><thead><tr><th>#</th><th>Gereksinim</th><th>Kural</th><th>Nasıl ölçüyoruz</th></tr></thead><tbody>
      <tr><td>G1</td><td><b>Dikişsiz harita</b>: yollar kırık, nesneler çift görünmemeli</td><td>3.5.2 (0–150 puan, hakem gözüyle)</td><td>${term('dikis', 'Dikiş hatası')}: aynı yer iki fotoğrafta haritada kaç cm ayrı düşüyor</td></tr>
      <tr><td>G2</td><td><b>Doğru izdüşüm</b>: harita çarpık olmamalı</td><td>3.5.2</td><td>Çarpıklık: haritanın ortak kayması çıkarıldıktan sonra kalan yer hatası</td></tr>
      <tr><td>G3</td><td><b>Kapsama</b>: alanın tamamı, boşluk yok</td><td>3.5.2</td><td>Tarama planı (<a href="#/parcalar">Parçalar</a> sayfasındaki hesap); seçeneklerden bağımsız</td></tr>
      <tr><td>G4</td><td><b>45 dakika</b>: kurulum + uçuş + haritanın USB ile teslimi. Süre başlamadan uçak ve yer istasyonu açılamaz.</td><td>3.1.1, 3.5.2</td><td>Tarama bittikten sonra haritanın hazır olmasına kadar geçen süre + sahada kurulum</td></tr>
      <tr><td>G5</td><td><b>Az operatör</b> (en çok 4); pilot ve yer istasyonu operatörü uçuşta başka iş yapamaz, operatör olmayanlar yardım edemez</td><td>3.3 (200 puan)</td><td>Saha yükü: kurulacak ekipman ve eli meşgul eden işler</td></tr>
      <tr><td>G6</td><td><b>Telsizler FCC kurallarına uygun</b>; frekans yönetimi yok, herkes aynı bantları kullanıyor</td><td>5.x RF</td><td>Saha yükü (RTK düzeltme telsizi)</td></tr>
      <tr><td>—</td><td>Mutlak konum doğruluğu (haritanın dünyada birkaç metre kayması)</td><td>puanlanmıyor</td><td>Ölçüyoruz ama karara katmıyoruz</td></tr>
    </tbody></table></div>
  </section>

  <section class="card step" id="k-sec">
    <h2><span class="n">2</span>Seçenekler</h2>
    <p class="muted">Haritayı belirleyen iki bağımsız karar var: konum nereden gelecek (GPS) ve fotoğraflar nasıl birleştirilecek (işleme). 3 × 4 = 12 sistem çıkıyor; hepsi karar matrisinde.</p>
    <div class="two">
      <div><h3>GPS</h3><ul class="facts">${GS.map((g) => `<li><b>${esc(GPS_OPTS[g].name)}</b>: ${GPS_OPTS[g].sigma}. ${esc(GPS_OPTS[g].why)}</li>`).join('')}</ul>
        <p class="small muted">RTK'nin NTRIP (internet) ve PPK (sonradan düzeltme) türleri 4. bölümde.</p></div>
      <div><h3>İşleme</h3><ul class="facts">${PS.map((p) => `<li><b>${esc(PROC_OPTS[p].name)}</b> (${esc(PROC_OPTS[p].where)}). ${esc(PROC_OPTS[p].why)}</li>`).join('')}</ul></div>
    </div>
    <p class="small muted">Kamera, irtifa ve parça listesi bu karardan sonra gelir: <a href="#/parcalar">Parçalar</a>. Uçaktaki yapay zekâ eşleştiriciler (SuperPoint vb.) canlı mozaiğin bir türü; ölçümleri <a href="#/olcumler">Ölçümler</a>'de.</p>
  </section>

  <section class="card step" id="k-kanit">
    <h2><span class="n">3</span>Kanıt: ${ds.length} gerçek uçuş, ${nImg} fotoğraf</h2>
    <p class="muted">Her uçuşta fotoğraflardan GPS kullanmadan fotogrametri modeli kuruldu ve gerçek GPS'e oturtuldu; bu, "gerçek geometri" olarak kullanıldı. Sonra her GPS türünün hatası (ve 1° yön, 0,3° eğim IMU hatası) eklendi, her yöntem 5 farklı rastgele hatayla çalıştırıldı. Dikiş hatası, modelden bağımsız bulunan ortak noktalarla ve yalnız zemin noktalarında ölçüldü.</p>
    <div class="tablewrap"><table class="metrics"><thead><tr><th>Uçuş</th><th>Arazi</th><th>Uçak</th><th>İrtifa</th><th>Engebe</th><th>Fotoğraf</th><th>Kaynak</th></tr></thead><tbody>
      ${ds.map((d) => `<tr><td><b>${esc(d.title)}</b></td><td>${esc(d.terrain)}</td><td class="small">${esc(d.platform)}</td><td class="num">${fmt(d.aglM, 0)} m</td><td class="num">${fmt(d.reliefM, 0)} m</td>
        <td class="num">${d.registered}/${d.images}</td><td class="small"><a href="${esc(d.source)}" target="_blank" rel="noopener">${esc(d.license)}</a></td></tr>`).join('')}
    </tbody></table></div>
    <h3>Dikiş hatası: her nokta bir uçuş</h3>
    <div id="seamChart">${seamChart(ds)}</div>
    <div class="callout"><b>Ana bulgu.</b> Canlı GPS mozaiğinde dikiş hatası GPS'le birlikte büyüyor (RTK ${cm(mean(ds.map((d) => d.results.rtk.gps.seam)))}, sıradan ${cm(mean(ds.map((d) => d.results.siradan.gps.seam)))}). Fotogrametride (yüzey modeline) GPS türü dikişi değiştirmiyor: üç GPS ile de ${cm(mean(ds.map((d) => d.results.siradan.sfm_dsm.seam)))} civarı. Fotoğraflar birbirine kendi ortak noktalarıyla bağlanıyor; GPS yalnızca haritanın dünyadaki yerini belirliyor, o da puanlanmıyor.</div>
    <details class="more"><summary>Bütün sayılar (dikiş ve çarpıklık, uçuş × GPS × yöntem)</summary>${evidenceTable(ds)}
      <p class="small muted">2B toplu hizalama dikişi kapatır ama haritayı çarpıtır: GPS kötüleştikçe çarpıklık büyür (G2). Fotogrametri, düz zemine izdüşüm: kötümser sınır; yüzey modeline: iyimser sınır. OpenDroneMap gibi araçların ortofotoları bu ikisinin arasında, yüzey modeline yakın.</p></details>
  </section>

  <section class="card step" id="k-rtk">
    <h2><span class="n">4</span>RTK ve baz istasyonu</h2>
    <div id="rtk"></div>
  </section>

  <section class="card step" id="k-matris">
    <h2><span class="n">5</span>Karar matrisi</h2>
    <p class="muted">Her ölçüt 0–10 puana çevrilir, ağırlıklarla toplanır. Ağırlıkları değiştirin; sıralama ve duyarlılık hemen yenilenir. <span class="tag satici">ölçüldü</span> 6 uçuştan, <span class="tag tahmin">tahmin</span> gerekçesi altta.</p>
    <div class="two">
      <div id="weights"></div>
      <div>
        <label class="num"><span>Görevdeki fotoğraf sayısı</span><input type="range" id="photos" min="80" max="600" step="20"><output id="photosO"></output><small>adet</small></label>
        <label class="num"><span>Taramadan sonra uçakta kalan süre</span><input type="range" id="air" min="0" max="20" step="1"><output id="airO"></output><small>dk</small></label>
        <p class="small muted">Uçak taramadan sonra başka görevleri (tur, teslimat) uçarken Jetson fotogrametriyi çalıştırabilir; bu süre bekleme süresinden düşülür.</p>
        <label class="row"><input type="checkbox" id="pess"> Fotogrametri için kötümser sınırı (düz zemin) kullan</label>
        <p class="small" id="timeInfo"></p>
      </div>
    </div>
    <div id="matrix"></div>
    <h3>Duyarlılık: hangi ağırlık kararı değiştirir?</h3>
    <div id="sens"></div>
  </section>

  <section class="card step" id="k-sonuc">
    <h2><span class="n">6</span>Sonuç</h2>
    <div id="sonuc"></div>
  </section>`;

  const wHost = $('#weights', host);
  wHost.innerHTML = '<h3>Ağırlıklar</h3>' + CRITERIA.map((c) => `<label class="num" title="${esc(c.help)}"><span>${esc(c.name)} <span class="tag ${c.measured ? 'satici' : 'tahmin'}">${c.measured ? 'ölçüldü' : 'tahmin'}</span></span><input type="range" min="0" max="100" step="5" data-w="${c.id}" value="${st.w[c.id]}"><output data-wo="${c.id}"></output></label>`).join('')
    + '<button class="mini" id="wreset">Varsayılan ağırlıklar</button>';
  $<HTMLInputElement>('#photos', host).value = String(st.photos);
  $<HTMLInputElement>('#air', host).value = String(st.airMin);
  $<HTMLInputElement>('#pess', host).checked = st.pess;

  function update() {
    localStorage.setItem(KEY, JSON.stringify(st));
    for (const c of CRITERIA) $(`[data-wo="${c.id}"]`, host).textContent = String(st.w[c.id]);
    $('#photosO', host).textContent = String(st.photos); $('#airO', host).textContent = String(st.airMin);
    const tJ = sfmMinutes(ds, st.photos, 'jetson'), tY = sfmMinutes(ds, st.photos, 'yer');
    $('#timeInfo', host).innerHTML = `Fotogrametri süresi (${st.photos} fotoğraf, <span class="tag tahmin">tahmin</span>): Jetson'da ~${fmt(tJ, 0)} dk, GPU'lu dizüstünde aktarım dahil ~${fmt(tY, 0)} dk. Uçuşlarda x86 işlemcide ölçülen sürelerden ölçeklendi; Jetson'da denenmeli.`;
    const cs = combos(ds, st), R = rank(cs, st.w), best = R[0];
    const ord = R.map((c) => c);
    $('#matrix', host).innerHTML = `<div class="tablewrap"><table class="metrics results matrix"><thead><tr><th>#</th><th>Sistem</th>${CRITERIA.map((c) => `<th>${esc(c.name)}<small>${c.unit}</small></th>`).join('')}<th>Toplam<small>/10</small></th></tr></thead><tbody>
      ${ord.map((c, i) => `<tr class="${i === 0 ? 'best' : ''}"><td>${i + 1}</td><td><b>${esc(GPS_OPTS[c.g].short)}</b> + ${esc(PROC_OPTS[c.p].short)}</td>
        ${CRITERIA.map((k) => { const v = c.raw[k.id]; const txt = k.id === 'seam' ? cm(v) : k.id === 'shape' ? cm(v) : k.id === 'time' ? `${fmt(v, 0)} dk` : k.id === 'cost' ? `${fmt(v / 1000, 0)} bin` : fmt(v, 1);
          return `<td class="num" data-tip="${esc(`${k.name}: ${txt} → ${fmt(c.sc[k.id], 1)} puan${c.note[k.id] ? ` (${c.note[k.id]})` : ''}`)}"><span class="sc" style="--v:${c.sc[k.id] / 10}">${fmt(c.sc[k.id], 1)}</span><small>${txt}</small></td>`; }).join('')}
        <td class="num"><b>${fmt(c.total, 2)}</b></td></tr>`).join('')}
    </tbody></table></div>`;
    const sens = sensitivity(cs, st);
    $('#sens', host).innerHTML = `<ul class="facts">${sens.map(({ c, flips }) => {
      const cur = st.w[c.id];
      if (!flips.length) return `<li><b>${esc(c.name)}</b> (şu an ${cur}): 0 ile 100 arasında hangi ağırlık verilirse verilsin kazanan aynı.</li>`;
      const segs: string[] = []; let from = 0, who = label(rank(cs, { ...st.w, [c.id]: 0 })[0]);
      for (const f of flips) { segs.push(`${from}–${f.at - 1}: ${esc(who)}`); from = f.at; who = f.to; }
      segs.push(`${from}–100: ${esc(who)}`);
      return `<li><b>${esc(c.name)}</b> (şu an ${cur}): ${segs.join(' · ')}</li>`;
    }).join('')}</ul>`;
    const second = R.find((c) => c.p !== best.p || c.g !== best.g)!;
    const noRtk = R.find((c) => c.g !== 'rtk')!, withRtk = R.find((c) => c.g === 'rtk')!;
    $('#sonuc', host).innerHTML = `<p class="big-answer">Bu ağırlıklarla: <b>${esc(label(best))}</b> (${fmt(best.total, 2)}/10). İkinci: ${esc(label(second))} (${fmt(second.total, 2)}).</p>
      <ul class="facts">
        <li><b>RTK yok.</b> 45 dakikanın içinde baz kurmak gereksiz karmaşıklık ve ek hata yüzeyi. Matriste de: en iyi RTK'li sistem ${esc(label(withRtk))} (${fmt(withRtk.total, 2)}), en iyi RTK'siz ${esc(label(noRtk))} (${fmt(noRtk.total, 2)}).</li>
        <li>Fotogrametri dokusuz zeminde (çimen, düz tarla) kurulamayabilir. Bu yüzden canlı GPS mozaiğini her durumda <b>yedek</b> olarak üretmek bedava bir sigorta: Jetson uçarken onu hazırlar, fotogrametri biterse onun yerine teslim edilir.</li>
        <li>Fotogrametrinin Jetson'daki süresi bu çalışmanın en büyük belirsizliği (tahmin). İlk deney: elde ~200 fotoğraflık bir uçuşla Orin NX'te OpenDroneMap'i çalıştırıp süreyi ölçmek.</li>
      </ul>
      <p class="small muted">Yöntemin ayrıntıları ve sınırlamaları: <a href="#/notlar">Notlar</a>. Ölçüm betikleri: scripts/eval (Python, pycolmap).</p>`;
  }

  $('#rtk', host).innerHTML = rtkSection(ds);
  host.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.w) st.w[t.dataset.w] = Number(t.value);
    else if (t.id === 'photos') st.photos = Number(t.value);
    else if (t.id === 'air') st.airMin = Number(t.value);
    else if (t.id === 'pess') st.pess = t.checked;
    else return;
    update();
  });
  $('#wreset', host).addEventListener('click', () => { for (const c of CRITERIA) st.w[c.id] = c.weight; $$<HTMLInputElement>('[data-w]', host).forEach((i) => (i.value = String(st.w[i.dataset.w!]))); update(); });
  host.addEventListener('mousemove', (e) => { const n = (e.target as Element).closest?.('[data-tip]') as HTMLElement | null; if (n) showTip(e, n.dataset.tip!); else hideTip(); });
  host.addEventListener('mouseleave', hideTip);
  update();
}

// ---------------------------------------------------------------- RTK bölümü
function rtkSection(ds: Dataset[]) {
  const avg = (g: G, m: EvalMethod, k: 'seam' | 'shift' | 'shape') => mean(ds.map((d) => d.results[g][m][k]));
  const row = (name: string, cells: string[]) => `<tr><td>${name}</td>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  return `
    <div class="callout"><b>Karar: RTK yok.</b> 45 dakikalık kural tek başına yetiyor: süre başlamadan hiçbir cihaz açılamıyor, yani baz istasyonu bu 45 dakikanın içinde kurulup konumunu ölçmek zorunda. RTK sisteme gereksiz karmaşıklık ve ek hata yüzeyi getiriyor (ikinci alıcı, anten, tripod, telsiz; her biri ayrı arıza noktası). Getirisi az: yalnız canlı GPS mozaiğinde biraz daha iyi sonuç, fotogrametride ise hiç. Aşağıdaki ölçümler ve ayrıntılar bu kararın dayanağı.</div>
    <p>RTK, GPS hatasını santimetreye indirir. Ama bunun için sahada, uçağın ~birkaç km yakınında, konumu sabit bir <b>baz istasyonu</b> çalışmalı ve düzeltmeleri telsizle uçağa göndermeli. Asıl soru: SUAS'ta bunun getirisi götürüsüne değer mi?</p>
    <h3>Getirisi: ölçülen</h3>
    <div class="tablewrap"><table class="metrics rtkcmp"><thead><tr><th>6 uçuşun ortalaması</th><th>Sıradan GPS</th><th>Çift frekans</th><th>RTK</th></tr></thead><tbody>
      ${row('Dikiş, canlı GPS mozaiği', GS.map((g) => cm(avg(g, 'gps', 'seam'))))}
      ${row('Dikiş, fotogrametri', GS.map((g) => cm(avg(g, 'sfm_dsm', 'seam'))))}
      ${row('Çarpıklık, fotogrametri', GS.map((g) => cm(avg(g, 'sfm_dsm', 'shape'))))}
      ${row('Haritanın dünyadaki kayması, fotogrametri (puanlanmıyor)', GS.map((g) => cm(avg(g, 'sfm_dsm', 'shift'))))}
    </tbody></table></div>
    <p class="small">RTK yalnızca canlı GPS mozaiğinde dikişi gözle görülür biçimde iyileştiriyor. Fotogrametriyle dikiş zaten santimetre düzeyinde; RTK'nin farkı puanlanmayan mutlak kaymada kalıyor.</p>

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
      <tr><td><b>NTRIP</b> (internetten bölgesel referans ağı)</td><td>Yok</td><td>Sahada mobil internet ve o eyaletin ağına üyelik gerekir; kapsama doğrulanmalı. Güvenlik işlevleri internete bağlı olamaz (5.x) ama harita güvenlik işlevi değil.</td></tr>
      <tr><td><b>PPK</b> (ham veri kaydı, uçuştan sonra düzeltme)</td><td>Kendi bazımız veya yakın sabit istasyon (CORS) verisi</td><td>Telsiz yok, ama düzeltme verisi görev süresi içinde gerekir; CORS dosyaları genellikle saatlik yayınlanır. 45 dakikaya sığmayabilir.</td></tr>
      <tr><td><b>Çift frekans, düzeltmesiz</b></td><td>Yok</td><td>RTK donanımı ama baz yok: ~1 m. Kurulum yükü sıfır.</td></tr>
    </tbody></table></div>
    <p class="note">Özet: fotogrametriyle RTK'nin harita puanına ölçülen katkısı yok; canlı GPS mozaiğinde dikişi biraz iyileştirir. Bedeli: ek parçalar, ek hata yüzeyi, 45 dakikadan yiyen kurulum, taşıma ve telsiz riski. Karar matrisinde bu bedel "süre", "sağlamlık" ve "saha yükü" ölçütlerinde.</p>`;
}
