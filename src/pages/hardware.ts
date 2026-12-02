import { PACKAGES, PARTS, partById, priceKind, priceRange, Slot, SLOTS } from '../data/hardware';
import { fmtRange, fmtTl, hwTotals, loadHw, saveHw, warnings } from '../state';
import { $, $$, esc, fmt } from '../ui/dom';

export function renderHardware(root: HTMLElement) {
  const st = loadHw();

  root.innerHTML = `
  <section class="intro">
    <h1>Donanım yapılandırıcısı ve maliyet</h1>
    <p>Her yuva için bir bileşen seçin; toplam maliyet, ağırlık ve güç anlık hesaplanır. Seçim tarayıcıda saklanır ve
    <a href="#/lab">laboratuvardaki</a> deneylere donanım profili olarak eklenir. Böylece <a href="#/arsiv">arşivde</a> maliyet–hata Pareto analizi yapılabilir.</p>
    <p class="note"><b>Fiyatlar:</b> <span class="tag satici">satıcı</span> etiketli değerler satıcı ürün sayfalarındaki KDV dahil TL fiyatlarıdır (2 Aralık 2026 kaydı; stok ve fiyat değişebilir).
    <span class="tag tahmin">tahmin</span> etiketli değerler kaba USD aralıklarıdır ve aşağıdaki kurla çevrilir; satın alma öncesi mutlaka doğrulanmalıdır.
    Ağırlık ve güç değerleri yaklaşıktır. Bunlar satın alma önerisi değil, incelenecek adaylardır.</p>
  </section>
  <section class="card">
    <h2>Hazır paketler</h2>
    <div class="packages">${PACKAGES.map((p) => `<button class="pkg" data-p="${p.id}"><b>${esc(p.name)}</b><small>${esc(p.desc)}</small><span class="pkgcost" data-c="${p.id}"></span></button>`).join('')}</div>
  </section>
  <div class="hwgrid">
    <section class="card">
      <h2>Bileşen seçimi</h2>
      <div id="slots"></div>
      <label class="row"><span>USD/TRY kuru (varsayım)</span><input type="number" id="kur" step="0.5" min="1"></label>
      <label class="row"><span>Diğer (lens, kablo, DC-DC, montaj) TL</span><input type="number" id="extra" step="100" min="0"></label>
    </section>
    <section class="card sticky">
      <h2>Toplam</h2>
      <div class="totals" id="totals"></div>
      <div id="warns"></div>
      <div id="breakdown"></div>
    </section>
  </div>
  <section class="card">
    <h2>Jetson Orin NX 16 GB: işlem ve enerji bütçesi</h2>
    <p class="small muted">Değiştirilebilir varsayımlar; gerçek donanım ölçümü değildir. Jetson'da 16 GB bellek CPU ve GPU arasında paylaşımlıdır, ayrı VRAM yoktur.</p>
    <div class="calc" id="jetson"></div>
  </section>
  <section class="card">
    <h2>Katalog</h2>
    <div class="filters"><select id="catSlot"><option value="">Tüm kategoriler</option>${SLOTS.map((s) => `<option value="${s.id}">${s.name}</option>`).join('')}</select></div>
    <div class="tablewrap"><table class="catalog" id="catalog"></table></div>
  </section>`;

  // yuvalar
  $('#slots', root).innerHTML = SLOTS.map((s) => `<label class="row slot"><span>${s.name}</span><select data-slot="${s.id}">${PARTS.filter((p) => p.slot === s.id).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label><div class="slotinfo small muted" data-info="${s.id}"></div>`).join('');
  const kur = $<HTMLInputElement>('#kur', root), extra = $<HTMLInputElement>('#extra', root);

  const update = () => {
    saveHw(st);
    for (const s of SLOTS) {
      $<HTMLSelectElement>(`select[data-slot="${s.id}"]`, root).value = st.parts[s.id];
      const p = partById(st.parts[s.id])!;
      $(`[data-info="${s.id}"]`, root).innerHTML = `${esc(p.specs)} · ${fmtRange(priceRange(p, st.usdTry))} <span class="tag ${priceKind(p)}">${priceKind(p)}</span>`;
    }
    kur.value = String(st.usdTry); extra.value = String(st.extraTl);
    const t = hwTotals(st);
    $('#totals', root).innerHTML = `
      <div><span>Ek donanım maliyeti</span><b>${fmtRange(t.costTl)}</b></div>
      <div><span>Toplam ağırlık (yaklaşık)</span><b>${fmt(t.weightG, 0)} g</b></div>
      <div><span>Tipik güç</span><b>${fmt(t.powerW, 1)} W</b></div>
      <div><span>30 dk uçuşta enerji</span><b>${fmt(t.powerW * 0.5, 1)} Wh</b></div>`;
    const w = warnings(st);
    $('#warns', root).innerHTML = w.length ? `<ul class="warns">${w.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="small muted">Kural tabanlı uyumluluk kontrolünde uyarı yok (eksiksiz bir kontrol değildir).</p>';
    // maliyet dağılımı: tek yığılmış çubuk, segmentler arasında 2px boşluk
    const parts = SLOTS.map((s) => ({ s, p: partById(st.parts[s.id])!, r: priceRange(partById(st.parts[s.id])!, st.usdTry) })).filter((x) => x.r[1] > 0);
    const tot = parts.reduce((a, x) => a + (x.r[0] + x.r[1]) / 2, 0) + st.extraTl;
    const palette = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
    const segs = [...parts.map((x) => ({ name: x.s.name, part: x.p.name, v: (x.r[0] + x.r[1]) / 2, slot: x.s.id as string })), ...(st.extraTl > 0 ? [{ name: 'Diğer', part: 'Elle girilen', v: st.extraTl, slot: 'diger' }] : [])];
    const colorOf = (slot: string) => palette[Math.max(0, SLOTS.findIndex((s) => s.id === slot)) % palette.length];
    $('#breakdown', root).innerHTML = tot > 0 ? `<h3>Maliyet dağılımı (aralık ortası)</h3>
      <div class="stack">${segs.map((x) => `<span style="flex:${x.v};background:${x.slot === 'diger' ? 'var(--muted-mark)' : colorOf(x.slot)}" title="${esc(x.name)}: ${esc(x.part)} — ${fmtTl(x.v)} (%${fmt(x.v / tot * 100, 0)})"></span>`).join('')}</div>
      <table class="mini">${segs.sort((a, b) => b.v - a.v).map((x) => `<tr><td><i class="sw" style="background:${x.slot === 'diger' ? 'var(--muted-mark)' : colorOf(x.slot)}"></i>${esc(x.name)}</td><td>${esc(x.part)}</td><td class="num">${fmtTl(x.v)}</td><td class="num">%${fmt(x.v / tot * 100, 0)}</td></tr>`).join('')}</table>` : '';
    for (const p of PACKAGES) {
      let lo = 0, hi = 0;
      for (const [, id] of Object.entries(p.parts)) { const r = priceRange(partById(id!)!, st.usdTry); lo += r[0]; hi += r[1]; }
      $(`[data-c="${p.id}"]`, root).textContent = fmtRange([lo, hi]);
    }
    catalog();
    jetson();
  };
  $$<HTMLSelectElement>('select[data-slot]', root).forEach((s) => s.addEventListener('change', () => { st.parts[s.dataset.slot as Slot] = s.value; update(); }));
  kur.addEventListener('change', () => { st.usdTry = Math.max(1, Number(kur.value) || 42); update(); });
  extra.addEventListener('change', () => { st.extraTl = Math.max(0, Number(extra.value) || 0); update(); });
  $$('.pkg', root).forEach((b) => b.addEventListener('click', () => { Object.assign(st.parts, PACKAGES.find((p) => p.id === b.dataset.p)!.parts); update(); }));
  $('#catSlot', root).addEventListener('change', () => catalog());

  function catalog() {
    const f = $<HTMLSelectElement>('#catSlot', root).value;
    const rows = PARTS.filter((p) => !f || p.slot === f).filter((p) => !p.name.startsWith('Yok'));
    $('#catalog', root).innerHTML = `<thead><tr><th>Kategori</th><th>Ürün</th><th>Haritalamayı etkileyen özellikler</th><th>Ağırlık</th><th>Güç</th><th>Fiyat</th><th>Kaynak</th></tr></thead><tbody>${rows.map((p) => `
      <tr><td>${esc(SLOTS.find((s) => s.id === p.slot)!.name)}</td><td><b>${esc(p.name)}</b>${p.needs ? `<br><small class="muted">Gerekir: ${esc(p.needs.join('; '))}</small>` : ''}</td>
      <td class="small">${esc(p.specs)}</td><td class="num">~${p.weightG} g</td><td class="num">~${p.powerW} W</td>
      <td class="num">${fmtRange(priceRange(p, st.usdTry))}</td>
      <td class="small">${p.prices.map((x) => x.kind === 'satici' ? `<span class="tag satici">satıcı</span> ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.seller)}</a>` : esc(x.seller)} ${fmtTl(x.tl!)} · ${esc(x.date)}${x.stock ? ' · ' + esc(x.stock) : ''}` : x.usd && x.usd[1] > 0 ? `<span class="tag tahmin">tahmin</span> $${x.usd[0]}–${x.usd[1]}${x.note ? ' · ' + esc(x.note) : ''}` : esc(x.note || '—')).join('<br>')}</td></tr>`).join('')}</tbody>`;
  }

  // ---- Jetson bütçesi ----
  const J = { ms: 45, fps: 20, watt: 25, min: 30, wh: 100, price: 87921.6 };
  function jetson() {
    const host = $('#jetson', root);
    if (!host.dataset.init) {
      host.dataset.init = '1';
      const f = (k: keyof typeof J, label: string, min: number, max: number, step: number, unit: string) => `<label class="num"><span>${label}</span><input type="range" data-j="${k}" min="${min}" max="${max}" step="${step}" value="${J[k]}"><output data-jo="${k}"></output><small>${unit}</small></label>`;
      host.innerHTML = `<div class="inputs">${f('ms', 'Kare başına işlem süresi', 1, 300, 1, 'ms')}${f('fps', 'Gelen görüntü sıklığı', 1, 60, 1, 'FPS')}${f('watt', 'Ortalama Jetson tüketimi', 10, 40, 1, 'W')}${f('min', 'Uçuş süresi', 5, 90, 5, 'dk')}${f('wh', 'Batarya kapasitesi', 20, 500, 10, 'Wh')}</div><div class="outputs" id="jout"></div>`;
      $$<HTMLInputElement>('[data-j]', host).forEach((i) => i.addEventListener('input', () => { J[i.dataset.j as keyof typeof J] = Number(i.value); jetson(); }));
    }
    $$<HTMLOutputElement>('[data-jo]', host).forEach((o) => (o.textContent = String(J[o.dataset.jo as keyof typeof J])));
    const cap = 1000 / J.ms;
    const keep = Math.min(1, cap / J.fps);
    const e = J.watt * J.min / 60;
    $('#jout', host).innerHTML = [
      ['İdeal seri işlem kapasitesi', `${fmt(cap, 1)} FPS`],
      ['İşleme yetişme oranı', `%${fmt(keep * 100, 1)}`],
      ['İşlenemeyen kareler', `${fmt(Math.max(0, J.fps - cap), 1)} kare/s`],
      ['Jetson enerji tüketimi', `${fmt(e, 1)} Wh`],
      ['Batarya payı', `%${fmt(e / J.wh * 100, 1)}`],
      ['İşlenen kare başına enerji', `${fmt(J.watt / Math.min(cap, J.fps), 2)} J`],
    ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('') + `<p class="small muted">Seri işleme, sabit gecikme ve sabit güç varsayılmıştır. Motorlar, kameralar ve DC-DC kayıpları dahil değildir. Fiyat: OpenZeka Waveshare kit 87.921,60 TL (3 adet stok), SAMM Dual Ethernet + NVMe 125.983,89 TL (stok yok), 2 Aralık 2026.</p>`;
  }

  update();
}
