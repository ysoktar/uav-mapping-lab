import { $, $$, fmt } from '../ui/dom';

/** Kamera ve uçuş gereksinimleri hesaplayıcısı (ideal iğne deliği kamera, düz zemin, nadir). */
export function renderCalc(root: HTMLElement) {
  const S = { h: 60, v: 8, fov: 70, px: 1920, aspect: 0.5625, fwd: 80, side: 70, exp: 1, target: 3, rate: 25 };
  root.innerHTML = `
  <section class="intro">
    <h1>Uçuş ve kamera gereksinimleri</h1>
    <p>Kamera seçimini megapiksel yerine hedeflenen yer örnekleme mesafesi (GSD), irtifa, hız ve örtüşme üzerinden yapmak için.
    "60 m'den 1080p yeterli mi?", "Hangi pozlama gerekli?", "Yüksek FPS gerçekten gerekli mi?" sorularına cevap verir.</p>
    <p class="note">GSD, haritanın konum doğruluğu değildir. Düz zemin, nadir kamera, sabit hız ve görüntünün kısa kenarı boyunca uçuş varsayılır. Rolling shutter ayrıca dahil değildir.</p>
  </section>
  <section class="card"><div class="calc" id="calc"></div></section>
  <section class="card"><h2>Çözünürlük karşılaştırması</h2><div class="tablewrap"><table class="metrics" id="cmp"></table></div></section>`;
  const f = (k: keyof typeof S, label: string, min: number, max: number, step: number, unit: string) => `<label class="num"><span>${label}</span><input type="range" data-c="${k}" min="${min}" max="${max}" step="${step}" value="${S[k]}"><output data-co="${k}"></output><small>${unit}</small></label>`;
  const host = $('#calc', root);
  host.innerHTML = `<div class="inputs">
    ${f('h', 'Yerden uçuş yüksekliği', 10, 200, 5, 'm')}${f('v', 'Uçuş hızı', 1, 25, 0.5, 'm/s')}${f('fov', 'Yatay görüş açısı', 30, 110, 1, '°')}
    <label class="row"><span>Yatay çözünürlük</span><select data-sel="px"><option value="1280">720p (1280)</option><option value="1456">IMX296 (1456)</option><option value="1920" selected>1080p (1920)</option><option value="3840">4K (3840)</option><option value="4056">IMX477 (4056)</option><option value="7680">8K (7680)</option></select></label>
    <label class="row"><span>En-boy</span><select data-sel="aspect"><option value="0.5625" selected>16:9</option><option value="0.75">4:3</option></select></label>
    ${f('fwd', 'Boyuna örtüşme', 50, 95, 1, '%')}${f('side', 'Yanal örtüşme', 30, 90, 1, '%')}${f('exp', 'Pozlama süresi', 0.1, 10, 0.1, 'ms')}
    ${f('target', 'Hedef GSD', 0.5, 10, 0.1, 'cm/px')}${f('rate', 'Titreşim açısal hızı', 0, 100, 1, '°/s')}
  </div><div class="outputs" id="out"></div>`;
  $$<HTMLInputElement>('[data-c]', host).forEach((i) => i.addEventListener('input', () => { S[i.dataset.c as keyof typeof S] = Number(i.value); calc(); }));
  $$<HTMLSelectElement>('[data-sel]', host).forEach((i) => i.addEventListener('change', () => { S[i.dataset.sel as keyof typeof S] = Number(i.value); calc(); }));

  function calc() {
    $$<HTMLOutputElement>('[data-co]', host).forEach((o) => (o.textContent = String(S[o.dataset.co as keyof typeof S])));
    const r = derive(S.px);
    const fpx = (S.px / 2) / Math.tan(S.fov * Math.PI / 360);
    const reqH = S.target / 100 * fpx; // hedef GSD için azami yükseklik
    const angBlur = fpx * (S.rate * Math.PI / 180) * S.exp / 1000;
    $('#out', host).innerHTML = [
      ['Yer örnekleme mesafesi (GSD)', `${fmt(r.gsd * 100, 2)} cm/px`, r.gsd * 100 > S.target ? 'Hedef GSD sağlanmıyor' : ''],
      ['Kare izdüşümü', `${fmt(r.across, 1)} × ${fmt(r.along, 1)} m`],
      ['Tek kare alanı', `${fmt(r.across * r.along, 0)} m²`],
      ['Çekimler arası azami süre', `${fmt(r.dt, 2)} s`],
      ['Gerekli asgari çekim sıklığı', `${fmt(1 / r.dt, 2)} Hz`],
      ['Hat aralığı', `${fmt(r.lineSp, 1)} m`],
      ['Doğrusal hareket bulanıklığı', `${fmt(r.blur, 2)} px`, r.blur > 1 ? '> 1 px: pozlamayı kısaltın veya yavaşlayın' : ''],
      ['Titreşim kaynaklı açısal bulanıklık', `${fmt(angBlur, 2)} px`, angBlur > 1 ? '> 1 px: sönümleme/gimbal veya kısa pozlama gerekli' : ''],
      ['1 px doğrusal bulanıklık için azami pozlama', `${fmt(r.gsd / S.v * 1000, 2)} ms`],
      ['Hedef GSD için azami yükseklik', `${fmt(reqH, 0)} m`],
      ['1 km² için görüntü sayısı (yaklaşık)', `${fmt(1e6 / (r.across * (1 - S.side / 100) * r.along * (1 - S.fwd / 100)), 0)}`],
    ].map(([k, v, w]) => `<div><span>${k}</span><b class="${w ? 'warn' : ''}" title="${w || ''}">${v}</b>${w ? `<small class="warn">${w}</small>` : ''}</div>`).join('');
    const rows = [1280, 1456, 1920, 3840, 4056, 7680].map((px) => ({ px, ...derive(px) }));
    $('#cmp', root).innerHTML = `<thead><tr><th>Yatay px</th><th>GSD<small>cm/px</small></th><th>İzdüşüm<small>m</small></th><th>Asgari çekim<small>Hz</small></th><th>Bulanıklık<small>px</small></th><th>Hedef GSD</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r.px}</td><td>${fmt(r.gsd * 100, 2)}</td><td>${fmt(r.across, 0)} × ${fmt(r.along, 0)}</td><td>${fmt(1 / r.dt, 2)}</td><td>${fmt(r.blur, 2)}</td><td>${r.gsd * 100 <= S.target ? '✓ sağlıyor' : '✗'}</td></tr>`).join('')}</tbody>`;
  }
  function derive(px: number) {
    const across = 2 * S.h * Math.tan(S.fov * Math.PI / 360);
    const gsd = across / px;
    const along = across * S.aspect;
    const dt = along * (1 - S.fwd / 100) / S.v;
    return { gsd, across, along, dt, lineSp: across * (1 - S.side / 100), blur: S.v * S.exp / 1000 / gsd };
  }
  calc();
}
