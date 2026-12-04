// Parçalar: kamera ve uçuş hesabı, parça listesi, fiyatlar. Uçak bilgisayarı kesin: Jetson Orin NX 16 GB.
// GPS ve işleme yönteminin karşılaştırması ana sayfada (study.ts).
import { PACKAGES, PARTS, Part, partById, priceKind, priceRange, Slot, SLOTS } from '../data/hardware';
import { GRADE_INFO } from '../data/methods';
import { $, $$, esc, fmt } from '../ui/dom';
import { fmtRange, fmtTl, hwTotals, loadHw, saveHw, warnings, type HwState } from '../state';

const gradeOf = (parts: HwState['parts']) => partById(parts.gnss)?.grade ?? 'siradan';
const tlK = ([a, b]: [number, number]) => (Math.round(a / 1000) === Math.round(b / 1000) ? `${fmt(a / 1000, 0)} bin TL` : `${fmt(a / 1000, 0)}–${fmt(b / 1000, 0)} bin TL`);
/** Uçak bilgisayarı kararlaştırıldı. */
const PC = 'orin_nx16';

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
  st.parts.bilgisayar = PC;
  const F = { h: 60, v: 8, exp: 1 };
  const cams = PARTS.filter((p) => p.slot === 'kamera');
  root.innerHTML = `
  <section class="intro">
    <h1>Parçalar</h1>
    <p>Kamera ve uçuş hesabı, parça listesi ve fiyatlar. Hangi GPS ve hangi işleme yöntemi: <a href="#/">Karşılaştırma</a>. Uçak bilgisayarı sabit: Jetson Orin NX 16 GB. Bütün İHA için bütçe 400 bin TL.</p>
    <ol class="steps"><li><a href="#s-kamera">Kamera ve uçuş</a></li><li><a href="#s-liste">Parça listesi</a></li></ol>
  </section>

  <section class="card step" id="s-kamera">
    <h2>Kamera ve uçuş</h2>
    <p class="muted">Kamera çözünürlüğü haritanın ne kadar ayrıntılı olacağını, görüş açısı da alanın kaç dakikada taranacağını belirler. Ölçümlerdeki dikiş hatası 960 px fotoğraflarla; daha yüksek çözünürlük haritayı keskinleştirir.</p>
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
    <h2>Parça listesi</h2>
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

  const pkgOf = () => PACKAGES.find((p) => SLOTS.every((s) => s.id === 'bilgisayar' || p.parts[s.id] === st.parts[s.id]));

  function update() {
    saveHw(st);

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
      const p = partById(st.parts[s.id])!, from = s.id === 'kamera' ? 'yukarıda' : '';
      return `<tr><td>${esc(s.name)}${from ? `<small class="muted"> · ${from}</small>` : ''}</td>
        <td>${s.id === 'bilgisayar' ? `${esc(p.name)} <small class="muted">(kesin)</small>` : `<select data-slot="${s.id}">${PARTS.filter((x) => x.slot === s.id).map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`}</td>
        <td class="num small">${p.weightG ? `${fmt(p.weightG, 0)} g` : '—'}</td><td class="num small"><span class="tag ${priceKind(p)}">${fmtRange(priceRange(p, st.usdTry))}</span></td></tr>`;
    }).join('')}</tbody></table>`;
    const t = hwTotals(st);
    $('#totals', root).innerHTML = `
      <div><span>Maliyet</span><b>${fmtRange(t.costTl)}</b></div>
      <div><span>Ağırlık (haritalama yükü)</span><b>~${fmt(t.weightG, 0)} g</b></div>
      <div><span>Güç</span><b>~${fmt(t.powerW, 0)} W</b></div>`;
    const w = warnings(st);
    $('#warns', root).innerHTML = w.length ? `<ul class="warns">${w.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    const cur = pkgOf();
    const rows = PACKAGES.map((p) => {
      const s2: HwState = { ...st, parts: { ...st.parts, ...p.parts, bilgisayar: PC } };
      const g = gradeOf(s2.parts), tt = hwTotals(s2), cc = cameraCalc(partById(s2.parts.kamera)!, 60, 8, 1);
      return { p, g, tt, gsd: cc.gsd };
    });
    $('#pkgs', root).innerHTML = `<div class="tablewrap"><table class="metrics results"><thead><tr><th>Paket</th><th>GPS</th><th>Yerde 1 piksel<small>60 m'de</small></th><th>Ağırlık</th><th>Maliyet</th><th></th></tr></thead><tbody>
      ${rows.map((x) => `<tr class="${x.p === cur ? 'best' : ''}"><td title="${esc(x.p.desc)}">${esc(x.p.name)}</td><td>${GRADE_INFO[x.g].name}</td>
        <td class="num">${fmt(x.gsd * 100, 1)} cm</td><td class="num">${fmt(x.tt.weightG, 0)} g</td><td class="num">${tlK(x.tt.costTl)}</td>
        <td>${x.p === cur ? '<span class="small muted">seçili</span>' : `<button class="mini" data-pick="${x.p.id}">Bunu seç</button>`}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="small muted">Her pakette uçak bilgisayarı Jetson Orin NX 16 GB olarak hesaplandı.</p>`;
    $<HTMLInputElement>('#kur', root).value = String(st.usdTry);
  }

  // olaylar (kapsayıcılara bir kez bağlanır; içerik her güncellemede yeniden çizilir)
  $('#camSel', root).addEventListener('change', (e) => { st.parts.kamera = (e.target as HTMLSelectElement).value; update(); });
  $$<HTMLInputElement>('[data-f]', root).forEach((i) => i.addEventListener('input', () => { F[i.dataset.f as keyof typeof F] = Number(i.value); update(); }));
  $('#parts', root).addEventListener('change', (e) => { const s = (e.target as HTMLSelectElement); if (s.dataset.slot) { st.parts[s.dataset.slot as Slot] = s.value; update(); } });
  $('#pkgs', root).addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLButtonElement>('[data-pick]'); if (b) { Object.assign(st.parts, PACKAGES.find((p) => p.id === b.dataset.pick)!.parts, { bilgisayar: PC }); update(); } });
  $<HTMLInputElement>('#kur', root).addEventListener('change', (e) => { st.usdTry = Math.max(1, Number((e.target as HTMLInputElement).value) || 42); update(); });
  $('#sellers', root).innerHTML = PARTS.flatMap((p) => p.prices.filter((x) => x.kind === 'satici').map((x) =>
    `<li>${esc(p.name)}: ${fmtTl(x.tl!)} · ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.seller)}</a>` : esc(x.seller)}${x.stock ? ` · ${esc(x.stock)}` : ''}</li>`)).join('');
  // adım bağlantıları: hash yönlendirmesini bozmadan kaydır

  update();
}
