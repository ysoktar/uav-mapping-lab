import { PACKAGES, PARTS, partById, priceKind, priceRange, Slot, SLOTS } from '../data/hardware';
import { fmtRange, fmtTl, hwTotals, loadHw, saveHw, warnings } from '../state';
import { $, $$, esc, fmt } from '../ui/dom';
import { term } from '../data/glossary';
import { advisorCard, bindAdvisor } from './advisor';

const SLOT_TERM: Partial<Record<Slot, 'imu' | 'gnss' | 'gimbal'>> = { imu: 'imu', gnss: 'gnss', gimbal: 'gimbal' };

export function renderHardware(root: HTMLElement) {
  const st = loadHw();
  const F = { h: 60, v: 8, exp: 1 };

  root.innerHTML = `
  <section class="intro">
    <h1>SUAS 2027 alan haritası için hangi donanım?</h1>
    <p>Amaç: SUAS 2027'de yaklaşık 4 hektarlık alanın fotoğraf haritasını 45 dakikalık görev süresi içinde teslim etmek. Hakem haritanın dikişsiz ve eksiksiz olmasına bakıyor; sahada yeri ölçülmüş işaret yok, RTK kurmak da ayrı iş. Bu sayfa donanımı seçtirir ve o donanımla hangi yöntemin ne kadar iyi harita çıkardığını gerçek uçuş verisiyle gösterir.</p>
    <ol class="steps"><li>Paket seçin veya parçaları değiştirin</li><li>Bu donanımla yöntemleri karşılaştırın</li><li>Paketleri yan yana görün</li></ol>
    <p class="small muted">Bütün GPS × yöntem kombinasyonları, haritaların kendisi ve ölçüm ayrıntıları <a href="#/karsilastirma">Karşılaştırma</a> sayfasında.</p>
  </section>
  <div class="chips" id="pk">${PACKAGES.map((p) => `<button data-p="${p.id}" title="${esc(p.desc)}">${esc(p.name)}</button>`).join('')}</div>
  <p class="small muted" id="pkdesc"></p>
  <div class="hwgrid">
    <section class="card">
      <h2>1. Parçalar</h2>
      ${SLOTS.map((s) => `<label class="row slot"><span>${SLOT_TERM[s.id] ? term(SLOT_TERM[s.id]!, s.name) : s.name}</span><select data-slot="${s.id}">${PARTS.filter((p) => p.slot === s.id).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label><div class="slotinfo small muted" data-info="${s.id}"></div>`).join('')}
    </section>
    <div>
      <section class="card"><h2>Toplam</h2><div class="totals" id="totals"></div><div id="warns"></div></section>
      <section class="card"><h2>Seçili kamera yeterli mi?</h2>
        <label class="num"><span>İrtifa</span><input type="range" data-f="h" min="20" max="150" step="5" value="60"><output data-fo="h"></output><small>m</small></label>
        <label class="num"><span>Hız</span><input type="range" data-f="v" min="2" max="20" step="1" value="8"><output data-fo="v"></output><small>m/s</small></label>
        <label class="num"><span>Pozlama</span><input type="range" data-f="exp" min="0.2" max="10" step="0.2" value="1"><output data-fo="exp"></output><small>ms</small></label>
        <div class="outputs" id="cam"></div>
      </section>
    </div>
  </div>
  ${advisorCard()}
  <section class="card">
    <details><summary>Fiyatlar nereden geliyor?</summary>
      <p class="small">Yeşil etiketli fiyatlar satıcı sayfalarından alındı (KDV dahil, 2 Aralık 2026; stok ve fiyat değişebilir). Sarı etiketliler kaba tahmindir ve dolar kuruyla çevrilir, almadan önce kontrol edin. Ağırlık ve güç yaklaşıktır.</p>
      <label class="row" style="max-width:360px"><span>Dolar kuru (TL)</span><input type="number" id="kur" step="0.5" min="1"></label>
      <ul class="small" id="sellers"></ul>
    </details>
  </section>`;

  const kur = $<HTMLInputElement>('#kur', root);
  const refreshAdvisor = bindAdvisor(root, () => st, (id) => { Object.assign(st.parts, PACKAGES.find((p) => p.id === id)!.parts); update(); });
  const update = () => {
    saveHw(st);
    for (const s of SLOTS) {
      $<HTMLSelectElement>(`select[data-slot="${s.id}"]`, root).value = st.parts[s.id];
      const p = partById(st.parts[s.id])!;
      const k = priceKind(p);
      $(`[data-info="${s.id}"]`, root).innerHTML = p.name === 'Yok' ? '' : `${esc(p.specs)} · <span class="tag ${k}">${fmtRange(priceRange(p, st.usdTry))}</span>`;
    }
    const match = PACKAGES.find((p) => SLOTS.every((s) => p.parts[s.id] === st.parts[s.id]));
    $$('#pk button', root).forEach((b) => b.classList.toggle('on', b.dataset.p === match?.id));
    $('#pkdesc', root).textContent = match ? match.desc : 'Özel yapılandırma';
    kur.value = String(st.usdTry);
    const t = hwTotals(st);
    $('#totals', root).innerHTML = `
      <div><span>Maliyet</span><b>${fmtRange(t.costTl)}</b></div>
      <div><span>Ağırlık</span><b>~${fmt(t.weightG, 0)} g</b></div>
      <div><span>Güç</span><b>~${fmt(t.powerW, 0)} W</b></div>
      <div><span>30 dk uçuşta enerji</span><b>~${fmt(t.powerW / 2, 0)} Wh</b></div>`;
    const w = warnings(st);
    $('#warns', root).innerHTML = w.length ? `<ul class="warns">${w.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    camera();
    refreshAdvisor();
  };

  function camera() {
    for (const k of Object.keys(F) as (keyof typeof F)[]) $(`[data-fo="${k}"]`, root).textContent = String(F[k]);
    const cam = partById(st.parts.kamera)!;
    const px = cam.px ?? 1920, fov = cam.sim?.hfov ?? 70, aspect = cam.sim?.aspect ?? 0.75;
    const across = 2 * F.h * Math.tan(fov * Math.PI / 360), gsd = across / px, along = across * aspect;
    const blur = F.v * F.exp / 1000 / gsd;
    const hz = F.v / (along * 0.2); // %80 boyuna örtüşme için
    const rs = cam.sim?.rollingShutter;
    $('#cam', root).innerHTML = [
      ['Yerde 1 piksel', `${fmt(gsd * 100, 1)} cm`, ''],
      ['Bir karenin kapladığı alan', `${fmt(across, 0)} × ${fmt(along, 0)} m`, ''],
      ['%80 örtüşme için çekim', `${fmt(hz, 1)} kare/sn`, ''],
      ['Hareket bulanıklığı', `${fmt(blur, 1)} px`, blur > 1 ? 'Pozlamayı kısaltın veya yavaşlayın' : ''],
    ].map(([k, v, warn]) => `<div><span>${k}</span><b class="${warn ? 'warn' : ''}">${v}</b>${warn ? `<small class="warn">${warn}</small>` : ''}</div>`).join('')
      + `<p class="small muted">${esc(cam.name)}: ${px} px, ~${fov}° görüş, ${rs ? 'rolling shutter (titreşimde bozulma riski)' : 'global shutter'}. Düz zemin ve aşağı bakan kamera varsayıldı.</p>`;
  }

  $$<HTMLSelectElement>('select[data-slot]', root).forEach((s) => s.addEventListener('change', () => { st.parts[s.dataset.slot as Slot] = s.value; update(); }));
  $$('#pk button', root).forEach((b) => b.addEventListener('click', () => { Object.assign(st.parts, PACKAGES.find((p) => p.id === b.dataset.p)!.parts); update(); }));
  $$<HTMLInputElement>('[data-f]', root).forEach((i) => i.addEventListener('input', () => { F[i.dataset.f as keyof typeof F] = Number(i.value); camera(); }));
  kur.addEventListener('change', () => { st.usdTry = Math.max(1, Number(kur.value) || 42); update(); });
  $('#sellers', root).innerHTML = PARTS.flatMap((p) => p.prices.filter((x) => x.kind === 'satici').map((x) =>
    `<li>${esc(p.name)}: ${fmtTl(x.tl!)} · ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.seller)}</a>` : esc(x.seller)}${x.stock ? ` · ${esc(x.stock)}` : ''}</li>`)).join('');
  update();
}
