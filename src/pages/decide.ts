// Karar sayfası (ana sayfa): SUAS 2027 alan haritası için donanımı adım adım seçtirir.
// Akış: görev → 1. GPS → 2. harita nasıl/nerede yapılacak (yöntem + bilgisayar) → 3. kamera ve uçuş → 4. parça listesi.
// Doğruluk sayıları gerçek uçuş kıyaslamasından (bench/results.json); cihaz süreleri kaba tahmindir.
import type { AlgoId, Metrics } from '../lab/types';
import { PACKAGES, PARTS, Part, partById, priceKind, priceRange, Slot, SLOTS } from '../data/hardware';
import { badge, judge, PHOTO_INTERVAL_MS } from '../data/verdict';
import { term } from '../data/glossary';
import { $, $$, esc, fmt } from '../ui/dom';
import { fmtRange, fmtTl, hwTotals, loadHw, saveHw, warnings, type HwState } from '../state';

// ---------------------------------------------------------------- veri
type Grade = 'rtk' | 'cift' | 'siradan';
const GRADES: Grade[] = ['rtk', 'cift', 'siradan'];
const SC: Record<Grade, [string, string]> = {
  rtk: ['gercek-960', 'gercek-960-fuse'], cift: ['gercek-960-cift', 'gercek-960-cift-fuse'], siradan: ['gercek-960-gnss', 'gercek-960-gnss-fuse'],
};
const GRADE_INFO: Record<Grade, { name: string; part: string; what: string; setup: string }> = {
  rtk: { name: 'RTK GPS', part: 'f9p', what: 'Santimetre düzeyi; yerde baz istasyonu ister', setup: 'Sahada baz istasyonu kurulur (45 dakikanın içinde)' },
  cift: { name: 'Çift frekanslı GPS', part: 'f9p_solo', what: '~1 m; aynı kart, baz istasyonu yok', setup: 'Ek kurulum yok' },
  siradan: { name: 'Sıradan GPS', part: 'm10', what: '~2–4 m; tek frekans', setup: 'Ek kurulum yok' },
};

interface Method { name: string; short: string; algo: AlgoId; from: 'base' | 'fuse'; kind: 'yok' | 'cpu' | 'dl'; post?: boolean }
const METHODS: Method[] = [
  { name: 'Yalnız GPS (fotoğraf eşleştirme yok)', short: 'yalnız GPS', algo: 'gnss_imu', from: 'base', kind: 'yok' },
  { name: 'GPS + ORB', short: 'ORB', algo: 'fusion', from: 'base', kind: 'cpu' },
  { name: 'GPS + AKAZE', short: 'AKAZE', algo: 'akaze', from: 'fuse', kind: 'cpu' },
  { name: 'GPS + optik akış', short: 'optik akış', algo: 'lk', from: 'fuse', kind: 'cpu' },
  { name: 'GPS + SuperPoint + LightGlue (yapay zekâ)', short: 'SuperPoint', algo: 'sp_lg', from: 'fuse', kind: 'dl' },
  { name: 'Toplu hizalama (uçuştan sonra)', short: 'toplu hizalama', algo: 'toplu', from: 'base', kind: 'cpu', post: true },
];

/** Tarayıcıda (CI, x86, 4 iş parçacığı) ölçülen süreye çarpan. ÖLÇÜLMEDİ: genel kıyaslamalara dayanan kaba tahmin. */
const DEVICE: Record<string, { short: string; onboard: boolean; cpu: number; dl: number; note: string }> = {
  yer: { short: 'Uçakta bilgisayar yok', onboard: false, cpu: 0.7, dl: 1, note: 'Fotoğraflar kamerada/kartta kaydedilir, harita inişten sonra yer istasyonu dizüstünde yapılır.' },
  pi5: { short: 'Raspberry Pi 5', onboard: true, cpu: 1.5, dl: 4, note: 'Hafif ve ucuz. Klasik yöntemler canlı yetişir; yapay zekâ yöntemleri yetişmez (GPU yok).' },
  orin_nano_s: { short: 'Jetson Orin Nano Super', onboard: true, cpu: 1.3, dl: 0.1, note: 'GPU\'lu. Bütün yöntemler canlı yetişir (yapay zekâ TensorRT ile, ölçülmedi).' },
  orin_nx16: { short: 'Jetson Orin NX 16 GB', onboard: true, cpu: 1.0, dl: 0.06, note: 'Daha güçlü ve pahalı Jetson. SUAS haritası için Orin Nano\'ya göre ek kazanç yok.' },
};
const GROUND = DEVICE.yer;

interface Row { scenario: string; algo: AlgoId; metrics: Metrics }
type MF = (sc: string, a: AlgoId) => Metrics | undefined;
let results: Promise<Row[] | null> | null = null;
const load = () => (results ??= fetch('bench/results.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((b) => b?.results ?? null).catch(() => null));

const metOf = (M: MF, g: Grade, m: Method) => M(SC[g][m.from === 'base' ? 0 : 1], m.algo);
const minutes = (met: Metrics | undefined, m: Method, dev: typeof GROUND) => (!met || m.kind === 'yok' ? 0 : met.msPerFrame * (m.kind === 'dl' ? dev.dl : dev.cpu) * met.frames / 60000);
const gradeOf = (parts: HwState['parts']): Grade => partById(parts.gnss)?.grade ?? 'siradan';
/** Bir GPS türü için en iyi yöntem: dikiş hatası en düşük; %5 içinde eşitse yerde en kısa süren. */
function bestFor(M: MF, g: Grade) {
  const c = METHODS.map((m) => { const met = metOf(M, g, m); return { m, met, v: met?.seamErr ?? NaN, t: minutes(met, m, GROUND) }; })
    .filter((x) => Number.isFinite(x.v)).sort((a, b) => a.v - b.v);
  return c.length ? c.filter((x) => x.v <= c[0].v * 1.05).sort((a, b) => a.t - b.t)[0] : undefined;
}
const m2 = (v: number | undefined) => `${fmt(v ?? NaN, 2)} m`;
const seamBadge = (v: number | undefined, short = false) => badge(judge('seam', v ?? NaN), short);
const tlK = ([a, b]: [number, number]) => `${fmt(a / 1000, 0)}–${fmt(b / 1000, 0)} bin TL`;

/** Kamera ve uçuş: 60 m'de piksel, kapsama, %80 örtüşme için çekim hızı, bulanıklık, 4 ha tarama süresi. */
function cameraCalc(cam: Part, h: number, v: number, expMs: number) {
  const px = cam.px ?? 1920, fov = cam.sim?.hfov ?? 70, aspect = cam.sim?.aspect ?? 0.75;
  const across = 2 * h * Math.tan(fov * Math.PI / 360), along = across * aspect, gsd = across / px;
  const blur = v * expMs / 1000 / gsd;
  const hz = v / (along * 0.2);
  // ~4 ha kare alan (200 × 200 m), %70 yan örtüşme ile şeritler
  const side = 200, lane = across * 0.3, lanes = Math.ceil(side / lane) + 1;
  const scanMin = (lanes * side + (lanes - 1) * lane) / v / 60;
  return { px, fov, across, along, gsd, blur, hz, lanes, scanMin, rs: !!cam.sim?.rollingShutter };
}

// ---------------------------------------------------------------- sayfa
export function renderDecide(root: HTMLElement) {
  const st = loadHw();
  const F = { h: 60, v: 8, exp: 1 };
  const cams = PARTS.filter((p) => p.slot === 'kamera');
  root.innerHTML = `
  <section class="intro">
    <h1>SUAS 2027 haritası için hangi donanım?</h1>
    <p>Dört karar sırayla: önce sonucu en çok değiştiren GPS, sonra haritanın nasıl yapılacağı, sonra kamera, en sonda geri kalan parçalar. Her adımdaki sayılar gerçek bir drone uçuşunun 166 fotoğrafından ölçüldü (<a href="#/olcumler">Ölçümler</a>). Seçimleriniz tarayıcıda saklanır.</p>
    <ol class="steps"><li><a href="#s-gps">GPS</a></li><li><a href="#s-yontem">Harita nasıl yapılacak</a></li><li><a href="#s-kamera">Kamera ve uçuş</a></li><li><a href="#s-liste">Parça listesi</a></li></ol>
  </section>

  <section class="card goal">
    <h2>Görev ne istiyor?</h2>
    <ul class="facts">
      <li><b>~4 hektarlık alanın fotoğraf haritası</b>, 45 dakikalık görev süresi içinde USB ile teslim. Görev puanının %30'u.</li>
      <li><b>Hakem haritanın kendisine bakıyor:</b> kapsama, ${term('dikis', 'dikiş')} kalitesi, izdüşüm. Metre cinsinden konum doğruluğu yazmıyor. Bu yüzden ana ölçütümüz <b>dikiş hatası</b>.</li>
      <li><b>Sahada yeri ölçülmüş işaret yok</b>; harita yalnızca drone'daki GPS, IMU ve kamerayla kurulur. İrtifa 150–400 ft (46–122 m).</li>
      <li><b>Hafif uçak daha çok puan alıyor</b> (≤4,5 kg tam puan). Harita uçuştan sonra yerde işlenebilir.</li>
    </ul>
    <p class="small muted">Kuralların ayrıntısı ve kaynaklar: <a href="#/notlar">Notlar</a>. TEKNOFEST'te haritalama görevi olmadığı için bu site onu kapsamıyor.</p>
  </section>

  <section class="card step" id="s-gps">
    <h2><span class="n">1</span>GPS hangisi?</h2>
    <p class="muted">Harita kalitesini en çok GPS değiştiriyor. Her kartta o GPS ile en iyi yöntemin sonucu var.</p>
    <div class="options" id="gpsOpts"></div>
    <details class="more"><summary>RTK götürülsün mü? Bütün bilgiler</summary><div id="rtkFacts"></div></details>
  </section>

  <section class="card step" id="s-yontem">
    <h2><span class="n">2</span>Harita nasıl ve nerede yapılacak?</h2>
    <p class="muted">Fotoğraflar haritaya birkaç yöntemle birleştirilebilir. Uçakta bir bilgisayar varsa harita uçuş sırasında kurulabilir; yoksa inişten sonra yer istasyonunda. SUAS'ta ikisi de serbest.</p>
    <h3>Uçakta bilgisayar</h3>
    <div class="options compact" id="pcOpts"></div>
    <p class="small" id="pcNote"></p>
    <h3>Seçtiğiniz GPS ile yöntemler</h3>
    <div id="methods"><p class="muted small">Sonuçlar yükleniyor…</p></div>
  </section>

  <section class="card step" id="s-kamera">
    <h2><span class="n">3</span>Kamera ve uçuş</h2>
    <p class="muted">Kamera çözünürlüğü haritanın ne kadar ayrıntılı olacağını, görüş açısı da alanın kaç dakikada taranacağını belirler. Ölçümlerimizdeki dikiş hatası 960 px fotoğraflarla; daha yüksek çözünürlük haritayı keskinleştirir.</p>
    <div class="two">
      <div>
        <label class="row"><span>Kamera</span><select id="camSel">${cams.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
        <p class="small muted" id="camInfo"></p>
        <label class="num"><span>İrtifa</span><input type="range" data-f="h" min="46" max="122" step="2" value="60"><output data-fo="h"></output><small>m</small></label>
        <label class="num"><span>Hız</span><input type="range" data-f="v" min="2" max="20" step="1" value="8"><output data-fo="v"></output><small>m/s</small></label>
        <label class="num"><span>Pozlama</span><input type="range" data-f="exp" min="0.2" max="10" step="0.2" value="1"><output data-fo="exp"></output><small>ms</small></label>
      </div>
      <div class="outputs" id="cam"></div>
    </div>
  </section>

  <section class="card step" id="s-liste">
    <h2><span class="n">4</span>Parça listesi</h2>
    <p class="muted">Yukarıdaki seçimler listeye işlendi; geri kalan parçaları buradan değiştirin. Hazır paketlerden biriyle de başlayabilirsiniz.</p>
    <div class="totals row4" id="totals"></div><div id="warns"></div>
    <div class="tablewrap" id="parts"></div>
    <h3>Hazır paketlerle karşılaştır</h3>
    <div id="pkgs"></div>
    <details class="more"><summary>Fiyatlar nereden geliyor?</summary>
      <p class="small">Yeşil etiketli fiyatlar satıcı sayfalarından alındı (KDV dahil, 2 Aralık 2026; stok ve fiyat değişebilir). Sarı etiketliler kaba tahmindir ve dolar kuruyla çevrilir. Ağırlık ve güç yaklaşıktır.</p>
      <label class="row" style="max-width:360px"><span>Dolar kuru (TL)</span><input type="number" id="kur" step="0.5" min="1"></label>
      <ul class="small" id="sellers"></ul>
    </details>
  </section>`;

  let M: MF | null = null;
  const pkgOf = () => PACKAGES.find((p) => SLOTS.every((s) => p.parts[s.id] === st.parts[s.id]));

  function update() {
    saveHw(st);
    const grade = gradeOf(st.parts);
    const pc = partById(st.parts.bilgisayar)!;
    const dev = DEVICE[pc.id] ?? GROUND;

    // 1. GPS
    $('#gpsOpts', root).innerHTML = GRADES.map((g) => {
      const I = GRADE_INFO[g], b = M ? bestFor(M, g) : undefined, p = partById(I.part)!;
      return `<button class="opt ${g === grade ? 'on' : ''}" data-grade="${g}">
        <b>${I.name}</b><span class="small muted">${I.what}</span>
        <span class="big">${b ? `${m2(b.v)} ${seamBadge(b.v)}` : '…'}</span><span class="small">dikiş hatası${b ? ` (${esc(b.m.short)})` : ''}</span>
        <span class="small">Haritanın kayması: ${b ? m2(b.met?.gcpErr) : '…'}</span>
        <span class="small">${tlK(priceRange(p, st.usdTry))}${g === 'rtk' ? ' (rover + baz)' : ''} · ${I.setup}</span>
      </button>`;
    }).join('');
    $('#rtkFacts', root).innerHTML = M ? rtkFacts(M, st) : '';

    // 2. bilgisayar ve yöntemler
    $('#pcOpts', root).innerHTML = Object.entries(DEVICE).map(([id, d]) => {
      const p = partById(id)!;
      return `<button class="opt ${id === pc.id ? 'on' : ''}" data-pc="${id}"><b>${esc(d.short)}</b><span class="small muted">${id === 'yer' ? '0 g' : `~${fmt(p.weightG, 0)} g · ${tlK(priceRange(p, st.usdTry))}`}</span></button>`;
    }).join('');
    $('#pcNote', root).textContent = dev.note;
    if (M) {
      const best = bestFor(M, grade);
      const where = (m: Method, met: Metrics | undefined) => {
        if (m.kind === 'yok') return 'İner inmez hazır (hesap yok)';
        const ms = met ? met.msPerFrame * (m.kind === 'dl' ? dev.dl : dev.cpu) : NaN;
        if (!m.post && dev.onboard && ms <= PHOTO_INTERVAL_MS) return 'Uçuş sırasında kurulur, iner inmez hazır';
        return `İnişten sonra yerde ~${fmt(minutes(met, m, GROUND), 1)} dk${!m.post && dev.onboard ? ` (${esc(dev.short)} canlı yetişmiyor)` : ''}`;
      };
      $('#methods', root).innerHTML = `<div class="tablewrap"><table class="metrics results"><thead><tr><th>Yöntem</th><th>Dikiş hatası<small>${esc(GRADE_INFO[grade].name)}, düşük iyi</small></th><th>Harita ne zaman hazır</th></tr></thead><tbody>
        ${METHODS.map((m) => { const met = metOf(M!, grade, m), v = met?.seamErr ?? NaN; return `<tr class="${best && m === best.m ? 'best' : ''}"><td>${esc(m.name)}</td>
          <td class="num v-${judge('seam', v)?.level ?? ''}">${Number.isFinite(v) ? `${fmt(v, 2)} ${seamBadge(v, true)}` : '—'}</td><td class="small">${where(m, met)}</td></tr>`; }).join('')}
        </tbody></table></div>
        <p class="small">${best ? `Bu GPS ile en düşük dikiş hatası: <b>${esc(best.m.name)}</b> (${m2(best.v)}).` : ''} Bilgisayar seçimi dikiş hatasını değiştirmez, yalnızca haritanın ne zaman hazır olacağını değiştirir.</p>
        <p class="small muted">Süreler: tarayıcıda ölçülen süre × cihaz çarpanı (cihazlarda ölçülmedi, kaba tahmin). Drone 2 sn'de bir fotoğraf çekiyor; bundan hızlı işleyen yöntem uçuş sırasında yetişir.</p>`;
    } else $('#methods', root).innerHTML = '<p class="small muted">Kıyaslama sonuçları bulunamadı (yerelde: npm run build && npm run bench).</p>';

    // 3. kamera
    const cam = partById(st.parts.kamera)!;
    $<HTMLSelectElement>('#camSel', root).value = cam.id;
    $('#camInfo', root).innerHTML = `${esc(cam.specs)} · ~${fmt(cam.weightG, 0)} g · <span class="tag ${priceKind(cam)}">${fmtRange(priceRange(cam, st.usdTry))}</span>`;
    for (const k of Object.keys(F) as (keyof typeof F)[]) $(`[data-fo="${k}"]`, root).textContent = String(F[k]);
    const c = cameraCalc(cam, F.h, F.v, F.exp);
    $('#cam', root).innerHTML = [
      ['Yerde 1 piksel', `${fmt(c.gsd * 100, 1)} cm`, ''],
      ['Bir fotoğrafın kapladığı alan', `${fmt(c.across, 0)} × ${fmt(c.along, 0)} m`, ''],
      ['4 hektarı taramak', `~${fmt(c.scanMin, 0)} dk (${c.lanes} şerit)`, c.scanMin > 20 ? 'Görev süresinin büyük kısmı; daha yükseğe çıkın veya hızlanın' : ''],
      ['%80 örtüşme için çekim', `${fmt(c.hz, 1)} foto/sn`, c.hz > 1 ? 'Saniyede birden fazla fotoğraf: kayıt hızına dikkat' : ''],
      ['Hareket bulanıklığı', `${fmt(c.blur, 1)} px`, c.blur > 1 ? 'Pozlamayı kısaltın veya yavaşlayın' : ''],
    ].map(([k, v, w]) => `<div><span>${k}</span><b class="${w ? 'warn' : ''}">${v}</b>${w ? `<small class="warn">${w}</small>` : ''}</div>`).join('')
      + `<p class="small muted">${esc(cam.name)}: ${c.px} px, ~${c.fov}° görüş, ${c.rs ? 'rolling shutter (titreşimde bozulma riski)' : 'global shutter'}. Tarama: 200 × 200 m alan, %70 yan örtüşme, düz zemin.</p>`;

    // 4. liste
    $('#parts', root).innerHTML = `<table class="metrics parts"><tbody>${SLOTS.map((s) => {
      const p = partById(st.parts[s.id])!, from = s.id === 'gnss' ? '1' : s.id === 'bilgisayar' ? '2' : s.id === 'kamera' ? '3' : '';
      return `<tr><td>${esc(s.name)}${from ? `<small class="muted"> · adım ${from}</small>` : ''}</td>
        <td><select data-slot="${s.id}">${PARTS.filter((x) => x.slot === s.id).map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></td>
        <td class="num small">${p.weightG ? `${fmt(p.weightG, 0)} g` : '—'}</td><td class="num small"><span class="tag ${priceKind(p)}">${fmtRange(priceRange(p, st.usdTry))}</span></td></tr>`;
    }).join('')}</tbody></table>`;
    const t = hwTotals(st);
    $('#totals', root).innerHTML = `
      <div><span>Maliyet</span><b>${fmtRange(t.costTl)}</b></div>
      <div><span>Ağırlık (haritalama yükü)</span><b>~${fmt(t.weightG, 0)} g</b></div>
      <div><span>Güç</span><b>~${fmt(t.powerW, 0)} W</b></div>
      <div><span>Dikiş hatası (adım 1–2)</span><b>${M ? (() => { const b = bestFor(M!, grade); return b ? `${m2(b.v)} ${seamBadge(b.v, true)}` : '—'; })() : '…'}</b></div>`;
    const w = warnings(st);
    $('#warns', root).innerHTML = w.length ? `<ul class="warns">${w.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    const cur = pkgOf();
    const rows = PACKAGES.map((p) => {
      const s2: HwState = { ...st, parts: { ...st.parts, ...p.parts } };
      const g = gradeOf(s2.parts), b = M ? bestFor(M, g) : undefined, tt = hwTotals(s2), cc = cameraCalc(partById(s2.parts.kamera)!, 60, 8, 1);
      return { p, g, b, tt, gsd: cc.gsd };
    });
    $('#pkgs', root).innerHTML = `<div class="tablewrap"><table class="metrics results"><thead><tr><th>Paket</th><th>GPS</th><th>Dikiş hatası<small>m, düşük iyi</small></th><th>Yerde 1 piksel<small>60 m'de</small></th><th>Ağırlık</th><th>Maliyet</th><th></th></tr></thead><tbody>
      ${rows.map((x) => `<tr class="${x.p === cur ? 'best' : ''}"><td title="${esc(x.p.desc)}">${esc(x.p.name)}</td><td>${GRADE_INFO[x.g].name}</td>
        <td class="num v-${x.b ? judge('seam', x.b.v)?.level : ''}">${x.b ? `${fmt(x.b.v, 2)} ${seamBadge(x.b.v, true)}` : '—'}</td>
        <td class="num">${fmt(x.gsd * 100, 1)} cm</td><td class="num">${fmt(x.tt.weightG, 0)} g</td><td class="num">${tlK(x.tt.costTl)}</td>
        <td>${x.p === cur ? '<span class="small muted">seçili</span>' : `<button class="mini" data-pick="${x.p.id}">Bunu seç</button>`}</td></tr>`).join('')}
      </tbody></table></div>`;
    $<HTMLInputElement>('#kur', root).value = String(st.usdTry);
  }

  // olaylar (kapsayıcılara bir kez bağlanır; içerik her güncellemede yeniden çizilir)
  $('#gpsOpts', root).addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-grade]'); if (!b) return;
    const g = b.dataset.grade as Grade; if (gradeOf(st.parts) !== g) st.parts.gnss = GRADE_INFO[g].part; update();
  });
  $('#pcOpts', root).addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLButtonElement>('[data-pc]'); if (b) { st.parts.bilgisayar = b.dataset.pc!; update(); } });
  $('#camSel', root).addEventListener('change', (e) => { st.parts.kamera = (e.target as HTMLSelectElement).value; update(); });
  $$<HTMLInputElement>('[data-f]', root).forEach((i) => i.addEventListener('input', () => { F[i.dataset.f as keyof typeof F] = Number(i.value); update(); }));
  $('#parts', root).addEventListener('change', (e) => { const s = (e.target as HTMLSelectElement); if (s.dataset.slot) { st.parts[s.dataset.slot as Slot] = s.value; update(); } });
  $('#pkgs', root).addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLButtonElement>('[data-pick]'); if (b) { Object.assign(st.parts, PACKAGES.find((p) => p.id === b.dataset.pick)!.parts); update(); } });
  $<HTMLInputElement>('#kur', root).addEventListener('change', (e) => { st.usdTry = Math.max(1, Number((e.target as HTMLInputElement).value) || 42); update(); });
  $('#sellers', root).innerHTML = PARTS.flatMap((p) => p.prices.filter((x) => x.kind === 'satici').map((x) =>
    `<li>${esc(p.name)}: ${fmtTl(x.tl!)} · ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.seller)}</a>` : esc(x.seller)}${x.stock ? ` · ${esc(x.stock)}` : ''}</li>`)).join('');
  // adım bağlantıları: hash yönlendirmesini bozmadan kaydır
  $$<HTMLAnchorElement>('ol.steps a', root).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); root.querySelector(a.getAttribute('href')!)?.scrollIntoView({ behavior: 'smooth' }); }));

  update();
  load().then((rows) => { if (rows) M = (sc, a) => rows.find((r: Row) => r.scenario === sc && r.algo === a)?.metrics; update(); });
}

/** RTK kararı için bütün bilgiler, taraf tutmadan. */
function rtkFacts(M: MF, st: HwState): string {
  const bR = bestFor(M, 'rtk'), bC = bestFor(M, 'cift'), bS = bestFor(M, 'siradan');
  const gR = M('gercek-960', 'gnss_imu')?.gcpErr, gC = M('gercek-960-cift', 'toplu')?.gcpErr, gS = M('gercek-960-gnss', 'toplu')?.gcpErr;
  const tl = (id: string) => { const p = partById(id); return p ? tlK(priceRange(p, st.usdTry)) : '—'; };
  const ratio = (x: number | undefined) => fmt((x ?? NaN) / (bR?.v ?? NaN), 1);
  const rows: [string, string, string][] = [
    ['Dikiş hatası (ölçüldü)', `${m2(bR?.v)} ${seamBadge(bR?.v, true)}`, `Çift frekanslı + toplu hizalama ${m2(bC?.v)} ${seamBadge(bC?.v, true)}; sıradan + toplu hizalama ${m2(bS?.v)} ${seamBadge(bS?.v, true)}`],
    ['Haritanın kayması (ölçüldü)', `${m2(gR)}. <b>Dikkat:</b> bu veri setinde baz bilinen bir noktadaydı. Yarışmada baz kendi yerini birkaç dakikalık ölçümle (survey-in) bulur; harita bütünüyle tahminen 1–2 m kayar, dikişler yine santimetre düzeyinde kalır (ölçmedik).`, `Çift frekanslı ${m2(gC)}, sıradan ${m2(gS)}. SUAS'ta kayma metre cinsinden puanlanmıyor.`],
    ['Uçaktaki parça', 'RTK alıcı kartı (~60 g)', 'Aynı kart düzeltmesiz (~50 g) veya sıradan GPS (~30 g); uçakta fark ihmal edilebilir'],
    ['Yerde ek ekipman', 'İkinci GNSS kartı + anten + tripod/direk (≤15 ft) + powerbank. Düzeltme uçağa mevcut telemetriden (MAVLink) gider.', 'Yok'],
    ['Maliyet (tahmin)', `Rover + baz ${tl('f9p')} (anten, tripod hariç)`, `Çift frekanslı ${tl('f9p_solo')}, sıradan ${tl('m10')}`],
    ['Kurulum', "Tripod, bazı açmak, survey-in için birkaç dakika, uçakta RTK fix'i görmek; 45 dakikanın içinde. Ağaç/bina yakınında fix gecikebilir.", 'Yok'],
    ["Türkiye'den taşıma", "Kart + anten ~300 g, bavulda. Sivil GNSS alıcıları ihracat kısıtlamasına girmez. Powerbank kabin bagajında. (Telemetri telsizi ABD'de 915 MHz olmalı; bu her durumda gerekli.)", 'Ek bir şey yok'],
    ['Kurallar', "SUAS 2026 el kitabında ve 2027 Primer'da RTK, baz istasyonu veya düzeltme hakkında madde yok (ne yasak ne izin). Yerdeki direk ≤15 ft. Güvenlik açısından kritik işlevler internete bağlı olamaz, bu yüzden internetten düzeltme (NTRIP) yerine kendi baz istasyonunuz. 2027 el kitabı çıkınca kontrol edin.", 'Kural sorunu yok'],
    ['Riskler', 'Baz oynarsa veya telemetri koparsa alıcı düzeltmesiz moda düşer (çift frekanslı gibi); harita bozulmaz, RTK avantajı gider. Kurulum görev süresinden yer.', `Dikiş hatası RTK'nın ~${ratio(bC?.v)} katı (çift frekanslı) veya ~${ratio(bS?.v)} katı (sıradan); toplu hizalama yazılımı yerde çalışmalı.`],
    ['Ara seçenek: PPK', "Baz yine kurulur ama düzeltme uçuşta gönderilmez: uçak ve baz ham veriyi kaydeder, inişten sonra birleştirilir (ör. RTKLIB). Telemetri gerekmez, sonuç RTK'ya yakın. Bu sitede ölçülmedi.", ''],
  ];
  return `<div class="tablewrap"><table class="metrics results rtkcmp"><thead><tr><th></th><th>RTK ile</th><th>RTK'sız</th></tr></thead><tbody>
    ${rows.map(([k, a, b]) => `<tr><td><b>${k}</b></td><td class="small">${a}</td><td class="small">${b}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="small muted">"Tahminen" ve "ölçmedik" yazan bilgiler bu sitede doğrulanmadı. Ölçülen sayılar ağaçlık arazide; açık sahada hepsi küçülür.</p>`;
}
