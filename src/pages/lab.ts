import { defaultConfig, frameHeight, planFlight, SimConfig } from '../sim/flight';
import { ALGOS, AlgoId, FromWorker, RunResult } from '../lab/types';
import { getEngine, listen, send } from '../lab/client';
import { APP_VERSION, deviceInfo, Experiment, findCached, hashConfig, METRIC_COLS, newId, saveExp } from '../lab/archive';
import { $, $$, esc, fmt, imageDataToCanvas } from '../ui/dom';
import { ALGO_COLOR, barChart, lineChart, mountTips } from '../ui/charts';
import { loadHw, snapshot } from '../state';
import { partById } from '../data/hardware';

const CFG_KEY = 'uml.lab.cfg.v1';
const ALG_KEY = 'uml.lab.algos.v1';

type Source = 'sentetik' | 'video' | 'kamera';

interface NumField { key: keyof SimConfig; label: string; min: number; max: number; step: number; unit: string; scale?: number; help?: string }
const NUMS: { group: string; fields: NumField[] }[] = [
  { group: 'Uçuş', fields: [
    { key: 'altitude', label: 'Yerden yükseklik', min: 20, max: 150, step: 5, unit: 'm' },
    { key: 'speed', label: 'Uçuş hızı', min: 2, max: 20, step: 1, unit: 'm/s' },
    { key: 'fps', label: 'Kare örnekleme', min: 0.25, max: 10, step: 0.25, unit: 'Hz', help: 'Haritalama için işlenen kare sıklığı' },
    { key: 'lines', label: 'Uçuş hattı', min: 1, max: 4, step: 1, unit: 'adet' },
    { key: 'sideOverlap', label: 'Yanal örtüşme', min: 0.3, max: 0.9, step: 0.05, unit: '%', scale: 100 },
  ] },
  { group: 'Kamera', fields: [
    { key: 'width', label: 'Görüntü genişliği', min: 320, max: 1600, step: 16, unit: 'px', help: 'Uçuşa dik eksen. Tarayıcıda en fazla 1600 px işlenir.' },
    { key: 'hfov', label: 'Yatay görüş açısı', min: 30, max: 100, step: 1, unit: '°' },
    { key: 'exposureMs', label: 'Pozlama süresi', min: 0.1, max: 20, step: 0.1, unit: 'ms' },
    { key: 'noiseSigma', label: 'Sensör gürültüsü', min: 0, max: 20, step: 0.5, unit: 'σ (8 bit)' },
    { key: 'extraBlurPx', label: 'Ek bulanıklık', min: 0, max: 20, step: 1, unit: 'px' },
  ] },
  { group: 'Montaj ve yönelim', fields: [
    { key: 'swayDeg', label: 'Rüzgâr / salınım genliği', min: 0, max: 15, step: 0.5, unit: '°', help: 'Sabit montajda kameranın gövdeyle birlikte salınımı' },
    { key: 'gimbalResidualDeg', label: 'Gimbal artık hatası', min: 0, max: 3, step: 0.1, unit: '° (1σ)' },
  ] },
  { group: 'Konum / yönelim sensörleri', fields: [
    { key: 'gnssSigma', label: 'GNSS yatay hata', min: 0.02, max: 10, step: 0.01, unit: 'm (1σ)', help: 'RTK ≈ 0,02–0,05 m, standart ≈ 1,5–5 m' },
    { key: 'imuSigmaDeg', label: 'Yönelim (IMU/AHRS) hatası', min: 0.05, max: 5, step: 0.05, unit: '° (1σ)' },
  ] },
  { group: 'Algoritma', fields: [
    { key: 'nFeatures', label: 'Azami öznitelik (ORB / LK)', min: 200, max: 5000, step: 100, unit: 'adet' },
    { key: 'maxFrames', label: 'Azami kare', min: 10, max: 300, step: 10, unit: 'adet' },
    { key: 'seed', label: 'Rastgelelik tohumu', min: 1, max: 9999, step: 1, unit: '' },
  ] },
];

function loadCfg(): SimConfig { try { return { ...defaultConfig, ...JSON.parse(localStorage.getItem(CFG_KEY) || '{}') }; } catch { return { ...defaultConfig }; } }
function loadAlgos(): AlgoId[] { try { const a = JSON.parse(localStorage.getItem(ALG_KEY) || 'null'); if (Array.isArray(a) && a.length) return a; } catch { /* */ } return ['orb', 'akaze', 'lk', 'gnss_imu', 'fusion']; }

export function renderLab(root: HTMLElement) {
  let cfg = loadCfg();
  let algos = loadAlgos();
  let source: Source = 'sentetik';
  let engine = '';
  let busy = false;
  const results: RunResult[] = [];
  let videoFrames: ImageData[] = [];
  let videoLabel = '';

  const numInputs = NUMS.map((g) => `<fieldset><legend>${g.group}</legend>${g.fields.map((f) => `
      <label class="num" title="${esc(f.help || '')}"><span>${f.label}</span>
        <input type="range" data-k="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}">
        <output data-o="${f.key}"></output><small>${f.unit}</small></label>`).join('')}</fieldset>`).join('');

  root.innerHTML = `
  <section class="intro">
    <h1>Haritalama deney laboratuvarı</h1>
    <p>Algoritmalar <b>tarayıcıda, OpenCV.js (WebAssembly)</b> ile çalışır. Sentetik arazide kamera pozları ve zemin geometrisi birebir bilindiği için
    hatalar gerçek değere göre ölçülür. Her çalıştırma <a href="#/arsiv">deney arşivine</a> kaydedilir; aynı yapılandırma yeniden seçildiğinde kayıtlı sonuç açılır.</p>
    <p class="note">Sınırlılık: sentetik sahne <b>düzlemseldir</b> (bina ve ağaçlar yalnızca dokudur, paralaks yoktur). Bu nedenle homografi tabanlı 2B mozaik burada
    gerçek dünyadakinden daha iyi sonuç verir. 3B/paralaks deneyleri için yerel COLMAP/ODM sonuçları eklenecek. Tarayıcı süreleri Jetson sürelerine sabit bir katsayıyla çevrilemez.</p>
  </section>
  <div class="lab">
    <aside class="panel">
      <fieldset><legend>Veri kaynağı</legend>
        <div class="seg" id="src">
          <button data-s="sentetik" class="on">Sentetik uçuş</button><button data-s="video">Video dosyası</button><button data-s="kamera">Canlı kamera</button>
        </div>
        <div id="srcSynth">
          <label class="row"><span>Arazi</span><select id="terrain"><option value="tarim">Tarım + köy</option><option value="kent">Kentsel</option><option value="dusuk">Düşük doku (kum/çim)</option></select></label>
          <label class="row"><span>Montaj</span><select id="mount"><option value="gimbal">Gimbal (stabilize)</option><option value="sabit">Sabit montaj</option><option value="sabit_titresim">Sabit montaj + titreşim</option></select></label>
          <label class="row"><span>Shutter</span><select id="rs"><option value="0">Global</option><option value="1">Rolling (30 ms okuma)</option></select></label>
          <label class="row"><span>En-boy</span><select id="aspect"><option value="0.75">4:3</option><option value="0.5625">16:9</option><option value="0.625">16:10</option><option value="0.84">5:4 (~)</option></select></label>
        </div>
        <div id="srcVideo" hidden>
          <input type="file" id="vfile" accept="video/*">
          <p class="small muted">Video tarayıcıdan dışarı gönderilmez. Kareler seçilen örnekleme sıklığıyla alınır. Gerçek referans olmadığından yalnızca eşleştirme ve süre ölçütleri hesaplanır.</p>
        </div>
        <div id="srcCam" hidden>
          <button id="camStart">Kamerayı aç ve kare topla</button>
          <video id="camv" playsinline muted hidden></video>
          <p class="small muted">Kare sayısı ve sıklığı aşağıdaki "Kare örnekleme" ve "Azami kare" ayarlarından alınır.</p>
        </div>
      </fieldset>
      <fieldset><legend>Donanım profili</legend>
        <p class="small" id="hwInfo"></p>
        <button id="applyHw" class="secondary">Seçili donanımı simülasyona uygula</button>
        <p class="small muted">Kamera çözünürlüğü/görüş açısı/shutter, montaj, IMU ve GNSS hata değerleri <a href="#/donanim">Donanım</a> sayfasındaki seçimden alınır. Değerler model varsayımıdır.</p>
      </fieldset>
      ${numInputs}
      <fieldset><legend>Çalıştırılacak yöntemler</legend>
        ${ALGOS.map((a) => `<label class="chk"><input type="checkbox" value="${a.id}"><i class="sw" style="background:${ALGO_COLOR[a.id]}"></i><span><b>${a.name}</b><small>${a.desc}</small></span></label>`).join('')}
      </fieldset>
      <label class="chk"><input type="checkbox" id="nocache"><span>Önbelleği yok say, yeniden çalıştır</span></label>
      <div class="actions"><button id="run" class="primary">Çalıştır</button><button id="reset" class="secondary">Varsayılanlar</button></div>
      <p class="small muted" id="engine">Hesaplama motoru yükleniyor…</p>
    </aside>
    <main>
      <section class="card" id="previewCard">
        <h2>Uçuş planı ve kamera</h2>
        <div class="derived" id="derived"></div>
        <div class="previewRow"><div id="mapPrev" class="mapPrev"></div><div id="samples" class="samples"></div></div>
      </section>
      <section class="card" id="progressCard" hidden><div id="progress"></div></section>
      <section id="results"></section>
    </main>
  </div>`;

  // ---- form bağlama ----
  const sync = () => {
    for (const g of NUMS) for (const f of g.fields) {
      const inp = $<HTMLInputElement>(`input[data-k="${f.key}"]`, root);
      inp.value = String(cfg[f.key]);
      $(`output[data-o="${f.key}"]`, root).textContent = fmt(Number(cfg[f.key]) * (f.scale ?? 1), f.step < 1 && !f.scale ? (f.step < 0.1 ? 2 : 1) : 0);
    }
    $<HTMLSelectElement>('#terrain', root).value = cfg.terrain;
    $<HTMLSelectElement>('#mount', root).value = cfg.mount;
    $<HTMLSelectElement>('#rs', root).value = cfg.rollingShutter ? '1' : '0';
    $<HTMLSelectElement>('#aspect', root).value = String(cfg.aspect);
    $$<HTMLInputElement>('fieldset input[type=checkbox][value]', root).forEach((c) => (c.checked = algos.includes(c.value as AlgoId)));
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    localStorage.setItem(ALG_KEY, JSON.stringify(algos));
    derived();
    schedulePreview();
  };
  $$<HTMLInputElement>('input[data-k]', root).forEach((inp) => inp.addEventListener('input', () => {
    (cfg as unknown as Record<string, number>)[inp.dataset.k!] = Number(inp.value);
    sync();
  }));
  $('#terrain', root).addEventListener('change', (e) => { cfg.terrain = (e.target as HTMLSelectElement).value as SimConfig['terrain']; sync(); });
  $('#mount', root).addEventListener('change', (e) => { cfg.mount = (e.target as HTMLSelectElement).value as SimConfig['mount']; sync(); });
  $('#rs', root).addEventListener('change', (e) => { cfg.rollingShutter = (e.target as HTMLSelectElement).value === '1'; sync(); });
  $('#aspect', root).addEventListener('change', (e) => { cfg.aspect = Number((e.target as HTMLSelectElement).value); sync(); });
  $$<HTMLInputElement>('fieldset input[type=checkbox][value]', root).forEach((c) => c.addEventListener('change', () => {
    algos = $$<HTMLInputElement>('fieldset input[type=checkbox][value]', root).filter((x) => x.checked).map((x) => x.value as AlgoId); sync();
  }));
  $('#reset', root).addEventListener('click', () => { cfg = { ...defaultConfig }; sync(); });
  $$('#src button', root).forEach((b) => b.addEventListener('click', () => {
    source = b.dataset.s as Source;
    $$('#src button', root).forEach((x) => x.classList.toggle('on', x === b));
    $('#srcSynth', root).hidden = source !== 'sentetik';
    $('#srcVideo', root).hidden = source !== 'video';
    $('#srcCam', root).hidden = source !== 'kamera';
    $('#previewCard', root).hidden = source !== 'sentetik';
  }));

  // ---- donanım profili ----
  const hw = loadHw();
  const hwNames = ['kamera', 'gimbal', 'imu', 'gnss'].map((s) => partById(hw.parts[s as keyof typeof hw.parts])?.name).join(' · ');
  $('#hwInfo', root).textContent = hwNames;
  $('#applyHw', root).addEventListener('click', () => {
    for (const s of ['kamera', 'gimbal', 'imu', 'gnss'] as const) {
      const sim = partById(hw.parts[s])?.sim; if (!sim) continue;
      Object.assign(cfg, Object.fromEntries(Object.entries(sim).filter(([, v]) => v !== undefined)));
    }
    sync();
  });

  // ---- türetilmiş değerler ----
  function derived() {
    const fl = planFlight(cfg);
    const along = fl.footprint.along, step = cfg.speed / cfg.fps;
    const fwdOverlap = 1 - step / along;
    const blur = fl.frames[0]?.blurPx ?? 0;
    const items: [string, string, string?][] = [
      ['Görüntü', `${cfg.width}×${frameHeight(cfg)} px`],
      ['GSD', `${fmt(fl.gsd * 100, 1)} cm/px`, 'Yer örnekleme mesafesi; konum doğruluğu değildir'],
      ['Kare izdüşümü', `${fmt(fl.footprint.across, 0)} × ${fmt(along, 0)} m`],
      ['Boyuna örtüşme', `${fmt(fwdOverlap * 100, 0)} %`, fwdOverlap < 0.6 ? 'Eşleştirme için düşük olabilir' : ''],
      ['Hat aralığı', `${fmt(fl.lineSpacing, 1)} m`],
      ['Hareket bulanıklığı', `${fmt(blur, 1)} px`],
      ['Kare sayısı', `${fl.frames.length}${fl.truncated ? ' (kesildi)' : ''}`, fl.truncated ? 'Azami kare sınırına ulaşıldı; uçuş yolu kısaltıldı' : ''],
      ['Yol uzunluğu', `${fmt(fl.pathLength, 0)} m`],
    ];
    $('#derived', root).innerHTML = items.map(([k, v, w]) => `<div title="${esc(w || '')}"><span>${k}</span><b class="${w ? 'warn' : ''}">${v}</b></div>`).join('');
  }

  // ---- önizleme ----
  let pvTimer = 0;
  function schedulePreview() {
    clearTimeout(pvTimer);
    pvTimer = window.setTimeout(async () => { if (!engine || busy || source !== 'sentetik') return; send({ type: 'preview', config: cfg }); }, 350);
  }

  const off = listen((m: FromWorker) => {
    if (m.type === 'preview') drawPreview(m);
    else if (m.type === 'progress') {
      $('#progressCard', root).hidden = false;
      const name = m.algo === 'hazırlık' ? 'Hazırlık' : ALGOS.find((a) => a.id === m.algo)!.name;
      $('#progress', root).innerHTML = `<b>${esc(name)}</b> ${m.note ? esc(m.note) : `${m.done}/${m.total} kare`}<progress max="${m.total}" value="${m.done}"></progress>`;
    } else if (m.type === 'result') onResult(m.result);
    else if (m.type === 'done') finish();
    else if (m.type === 'error') { finish(); $('#progressCard', root).hidden = false; $('#progress', root).innerHTML = `<p class="err">Hata: ${esc(m.message)}</p>`; }
  });
  // sayfadan çıkıldığında dinleyiciyi kaldır
  const obs = new MutationObserver(() => { if (!root.isConnected || !root.querySelector('.lab')) { off(); obs.disconnect(); } });
  obs.observe(document.body, { childList: true, subtree: true });

  function drawPreview(m: Extract<FromWorker, { type: 'preview' }>) {
    const c = imageDataToCanvas(m.map);
    const g = c.getContext('2d')!;
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.55)';
    for (const fp of m.footprints) { g.beginPath(); fp.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke(); }
    g.strokeStyle = '#ff3b30'; g.lineWidth = 2.5; g.beginPath();
    m.centers.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    g.fillStyle = '#ff3b30'; m.centers.forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); });
    const host = $('#mapPrev', root); host.innerHTML = ''; host.appendChild(c);
    host.insertAdjacentHTML('beforeend', `<p class="small muted">Referans ortofoto (320 × 240 m, 0,1 m/px). Kırmızı: uçuş yolu; beyaz: kare izdüşümleri.</p>`);
    const sh = $('#samples', root); sh.innerHTML = '';
    m.sample.forEach((s, i) => { const f = document.createElement('figure'); f.appendChild(imageDataToCanvas(s)); f.insertAdjacentHTML('beforeend', `<figcaption>${['İlk kare', 'Orta kare', 'Son kare'][i]}</figcaption>`); sh.appendChild(f); });
  }

  // ---- çalıştırma ----
  const runBtn = $<HTMLButtonElement>('#run', root);
  runBtn.addEventListener('click', run);

  async function run() {
    if (busy) return;
    if (!algos.length) { alert('En az bir yöntem seçin.'); return; }
    results.length = 0; cached.length = 0;
    $('#results', root).innerHTML = '';
    if (source === 'sentetik') {
      const hash = hashConfig(cfg);
      const todo: AlgoId[] = [];
      if (!$<HTMLInputElement>('#nocache', root).checked) {
        for (const a of algos) {
          const c = await findCached(hash, a);
          if (c) cachedNotice(c); else todo.push(a);
        }
      } else todo.push(...algos);
      if (!todo.length) { renderResults(); return; }
      busy = true; runBtn.disabled = true; runBtn.textContent = 'Çalışıyor…';
      send({ type: 'run', config: cfg, algos: todo, vizPair: 0 });
    } else {
      if (videoFrames.length < 2) { alert(source === 'video' ? 'Önce bir video dosyası seçin.' : 'Önce kameradan kare toplayın.'); return; }
      busy = true; runBtn.disabled = true; runBtn.textContent = 'Çalışıyor…';
      send({ type: 'runVideo', frames: videoFrames, algos: algos.filter((a) => a !== 'gnss_imu' && a !== 'fusion'), nFeatures: cfg.nFeatures });
    }
  }

  const cached: Experiment[] = [];
  function cachedNotice(e: Experiment) { cached.push(e); }

  function finish() {
    busy = false; runBtn.disabled = false; runBtn.textContent = 'Çalıştır';
    $('#progressCard', root).hidden = true;
    renderResults();
  }

  async function onResult(r: RunResult) {
    results.push(r);
    const thumb = thumbOf(r.mosaic);
    const exp: Experiment = {
      id: newId(), createdAt: new Date().toISOString(), appVersion: APP_VERSION, engine,
      source: r.config ? 'sentetik' : 'video', sourceLabel: r.config ? `Sentetik · ${({ tarim: 'Tarım', kent: 'Kentsel', dusuk: 'Düşük doku' })[r.config.terrain]}` : videoLabel,
      configHash: r.config ? hashConfig(r.config) : 'video', config: r.config, algo: r.algo, metrics: r.metrics, perFrame: r.perFrame,
      hardware: r.config ? snapshot(loadHw()) : null, device: deviceInfo(), thumb,
    };
    await saveExp(exp);
    renderResults();
  }

  function thumbOf(img: ImageData): string {
    const c = imageDataToCanvas(img);
    const s = Math.min(1, 360 / c.width);
    const t = document.createElement('canvas'); t.width = Math.round(c.width * s); t.height = Math.round(c.height * s);
    const g = t.getContext('2d')!; g.fillStyle = '#222'; g.fillRect(0, 0, t.width, t.height); g.drawImage(c, 0, 0, t.width, t.height);
    return t.toDataURL('image/jpeg', 0.7);
  }

  function renderResults() {
    const host = $('#results', root);
    const rows = [
      ...results.map((r) => ({ algo: r.algo, metrics: r.metrics, perFrame: r.perFrame, live: r as RunResult | null, when: 'şimdi' })),
      ...cached.filter((c) => !results.some((r) => r.algo === c.algo)).map((c) => ({ algo: c.algo, metrics: c.metrics, perFrame: c.perFrame, live: null, when: 'arşivden ' + new Date(c.createdAt).toLocaleString('tr-TR'), thumb: c.thumb })),
    ];
    if (!rows.length) { host.innerHTML = ''; return; }
    const synthetic = source === 'sentetik';
    const cols = METRIC_COLS.filter((c) => synthetic || ['meanInliers', 'inlierRatio', 'failures', 'msPerFrame'].includes(c.key));
    const name = (a: AlgoId) => ALGOS.find((x) => x.id === a)!.name;
    host.innerHTML = `
      <section class="card"><h2>Sonuçlar</h2>
        <div class="tablewrap"><table class="metrics"><thead><tr><th>Yöntem</th>${cols.map((c) => `<th title="${c.better === 'low' ? 'Düşük daha iyi' : 'Yüksek daha iyi'}">${c.label}<small>${c.unit}</small></th>`).join('')}<th>Kaynak</th></tr></thead>
        <tbody>${rows.map((r) => `<tr><td><i class="sw" style="background:${ALGO_COLOR[r.algo]}"></i>${esc(name(r.algo))}</td>${cols.map((c) => `<td>${fmt(r.metrics[c.key] as number, c.digits, c.scale ?? 1)}</td>`).join('')}<td class="small muted">${esc(r.when)}</td></tr>`).join('')}</tbody></table></div>
        <p class="small muted">Hata = kare köşeleri ve merkezinin haritadaki kestirilen konumu ile gerçek konumu arasındaki fark (ilk kare referansa hizalı kabul edildi). Görsel yöntemlerde takip kaybı olduğunda zincir GNSS/IMU pozundan yeniden başlatılır ve kayıp olarak sayılır; füzyon yöntemi GNSS'i eksen başına basit bir Kalman filtresiyle birleştirir.
        "Eşleşme doğruluğu" gerçek geometriye göre 3 px içindeki eşleşmelerin oranıdır; RANSAC'ın kabul ettiği her eşleşme doğru sayılmaz.</p>
        <div class="charts">
          ${synthetic ? barChart('Yatay konum hatası (RMSE)', 'm', rows.map((r) => ({ label: name(r.algo).split(' ')[0] + (r.algo === 'gnss_imu' ? ' GNSS/IMU' : r.algo === 'fusion' ? ' +GNSS' : ''), value: r.metrics.rmseH, color: ALGO_COLOR[r.algo] })), { better: 'low' }) : ''}
          ${synthetic ? barChart('Eşleşme doğruluğu', '%', rows.filter((r) => !['gnss_imu'].includes(r.algo)).map((r) => ({ label: name(r.algo).split(' ')[0] + (r.algo === 'fusion' ? ' +GNSS' : ''), value: r.metrics.matchPrecision * 100, color: ALGO_COLOR[r.algo] })), { digits: 1, better: 'high' }) : ''}
          ${barChart('İşlem süresi (tarayıcı, tek iş parçacığı)', 'ms/kare', rows.map((r) => ({ label: name(r.algo).split(' ')[0] + (r.algo === 'gnss_imu' ? ' GNSS/IMU' : r.algo === 'fusion' ? ' +GNSS' : ''), value: r.metrics.msPerFrame, color: ALGO_COLOR[r.algo] })), { digits: 1, better: 'low' })}
        </div>
        <div id="errLine"></div>
      </section>
      <section class="card"><h2>Mozaikler</h2>
        <label class="chk inline"><input type="checkbox" id="showPath" checked><span>Gerçek (beyaz) ve kestirilen (renkli) yörüngeyi göster</span></label>
        <div class="mosaics" id="mosaics"></div>
      </section>
      <section class="card" id="matchCard"><h2>Eşleştirme görselleştirmesi</h2><div id="matchViz"></div></section>`;
    mountTips(host);
    lineChart($('#errLine', host), synthetic ? 'Kare başına konum hatası (hata birikimi)' : 'Kare başına inlier sayısı', synthetic ? 'm' : 'adet',
      rows.map((r) => ({ name: name(r.algo), color: ALGO_COLOR[r.algo], values: r.perFrame.map((p) => (synthetic ? p.err : p.inliers)) })));
    const drawMosaics = () => {
      const mh = $('#mosaics', host); mh.innerHTML = '';
      const show = $<HTMLInputElement>('#showPath', host).checked;
      for (const r of rows) {
        const f = document.createElement('figure');
        if (r.live) {
          const c = imageDataToCanvas(r.live.mosaic);
          const g = c.getContext('2d')!;
          g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#1b1b1b'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over';
          if (show) {
            const line = (p: [number, number][], col: string) => { if (!p.length) return; g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
            line(r.live.truthPath, '#ffffff');
            line(r.live.estPath, getComputedStyle(document.documentElement).getPropertyValue(ALGO_COLOR[r.algo].slice(4, -1)).trim() || '#f00');
          }
          f.appendChild(c);
        } else if ('thumb' in r && r.thumb) { const im = new Image(); im.src = r.thumb as string; f.appendChild(im); }
        f.insertAdjacentHTML('beforeend', `<figcaption><i class="sw" style="background:${ALGO_COLOR[r.algo]}"></i>${esc(name(r.algo))} · RMSE ${fmt(r.metrics.rmseH, 2)} m · IoU ${fmt(r.metrics.iou, 0, 100)} %</figcaption>`);
        mh.appendChild(f);
      }
    };
    drawMosaics();
    $('#showPath', host).addEventListener('change', drawMosaics);
    // eşleştirme görselleştirmesi
    const withViz = rows.filter((r) => r.live?.matchViz);
    if (!withViz.length) { $('#matchCard', host).hidden = true; return; }
    const mv = $('#matchViz', host);
    mv.innerHTML = `<div class="seg" id="vizSel">${withViz.map((r, i) => `<button data-i="${i}" class="${i ? '' : 'on'}">${esc(name(r.algo).split(' ')[0])}</button>`).join('')}</div><div id="vizCanvas"></div>
      <div class="legend"><span><i style="background:#34c759"></i>Doğru eşleşme (gerçek geometriye göre &lt; 3 px)</span><span><i style="background:#ff9f0a"></i>RANSAC kabul etti ama yanlış</span><span><i style="background:#ff3b30"></i>Yanlış, reddedildi</span></div>`;
    const draw = (i: number) => {
      const v = withViz[i].live!.matchViz!;
      const c = document.createElement('canvas'); c.width = v.w * 2 + 10; c.height = v.h; c.className = 'vizc';
      const g = c.getContext('2d')!;
      g.putImageData(v.a, 0, 0); g.putImageData(v.b, v.w + 10, 0);
      const cols = ['#ff3b30', '#34c759', '#ff9f0a'];
      g.lineWidth = Math.max(1, v.w / 640);
      const step = Math.max(1, Math.floor(v.lines.length / 5 / 400)); // en fazla ~400 çizgi
      for (let k = 0; k < v.lines.length; k += 5 * step) {
        const fl = v.lines[k + 4];
        g.strokeStyle = cols[fl]; g.globalAlpha = fl === 1 ? 0.55 : 0.85;
        g.beginPath(); g.moveTo(v.lines[k], v.lines[k + 1]); g.lineTo(v.lines[k + 2] + v.w + 10, v.lines[k + 3]); g.stroke();
      }
      g.globalAlpha = 1;
      const n = v.lines.length / 5; let ok = 0; for (let k = 4; k < v.lines.length; k += 5) if (v.lines[k] === 1) ok++;
      const host2 = $('#vizCanvas', mv); host2.innerHTML = ''; host2.appendChild(c);
      host2.insertAdjacentHTML('beforeend', `<p class="small muted">Kare ${v.pair - 1} → ${v.pair}: ${n} eşleşme${synthetic ? `, ${ok} tanesi gerçek geometriye göre doğru` : ''}.</p>`);
    };
    draw(0);
    $$('#vizSel button', mv).forEach((b) => b.addEventListener('click', () => { $$('#vizSel button', mv).forEach((x) => x.classList.toggle('on', x === b)); draw(Number(b.dataset.i)); }));
  }

  // ---- video / kamera kare toplama ----
  $('#vfile', root).addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0]; if (!file) return;
    videoLabel = 'Video · ' + file.name;
    const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(file);
    await new Promise((r) => (v.onloadedmetadata = r));
    const n = Math.min(cfg.maxFrames, Math.floor(v.duration * cfg.fps));
    videoFrames = [];
    const cv = document.createElement('canvas');
    const sc = Math.min(1, cfg.width / v.videoWidth);
    cv.width = Math.round(v.videoWidth * sc); cv.height = Math.round(v.videoHeight * sc);
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    $('#progressCard', root).hidden = false;
    for (let i = 0; i < n; i++) {
      v.currentTime = i / cfg.fps;
      await new Promise((r) => (v.onseeked = r));
      g.drawImage(v, 0, 0, cv.width, cv.height);
      videoFrames.push(g.getImageData(0, 0, cv.width, cv.height));
      $('#progress', root).innerHTML = `Kareler çıkarılıyor ${i + 1}/${n}<progress max="${n}" value="${i + 1}"></progress>`;
    }
    $('#progress', root).innerHTML = `${videoFrames.length} kare hazır (${cv.width}×${cv.height}). "Çalıştır" ile başlatın.`;
    URL.revokeObjectURL(v.src);
  });
  $('#camStart', root).addEventListener('click', async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 } } });
      const v = $<HTMLVideoElement>('#camv', root); v.srcObject = stream; v.hidden = false; await v.play();
      videoLabel = 'Canlı kamera'; videoFrames = [];
      const cv = document.createElement('canvas'); const sc = Math.min(1, cfg.width / v.videoWidth);
      cv.width = Math.round(v.videoWidth * sc); cv.height = Math.round(v.videoHeight * sc);
      const g = cv.getContext('2d', { willReadFrequently: true })!;
      $('#progressCard', root).hidden = false;
      const n = cfg.maxFrames;
      for (let i = 0; i < n; i++) {
        g.drawImage(v, 0, 0, cv.width, cv.height); videoFrames.push(g.getImageData(0, 0, cv.width, cv.height));
        $('#progress', root).innerHTML = `Kamera karesi ${i + 1}/${n} — kamerayı yavaşça kaydırın<progress max="${n}" value="${i + 1}"></progress>`;
        await new Promise((r) => setTimeout(r, 1000 / cfg.fps));
      }
      stream.getTracks().forEach((t) => t.stop()); v.hidden = true;
      $('#progress', root).innerHTML = `${videoFrames.length} kare toplandı. "Çalıştır" ile başlatın.`;
    } catch (err) { alert('Kamera açılamadı: ' + (err as Error).message); }
  });

  sync();
  getEngine().then((v) => { engine = v; $('#engine', root).textContent = 'Hesaplama motoru: ' + v + ' · Web Worker'; schedulePreview(); })
    .catch((e) => { $('#engine', root).innerHTML = `<span class="err">Motor yüklenemedi: ${esc(e.message)}</span>`; });
}
