import { LiveMap } from '../ui/livemap';
import { defaultConfig, planFlight, SimConfig } from '../sim/flight';
import { ALGOS, AlgoId, defaultReal, FromWorker, RealConfig, RunResult } from '../lab/types';
import { getEngine, listen, send } from '../lab/client';
import { APP_VERSION, clearAll, deviceInfo, download, Experiment, findCached, hashConfig, listExp, newId, saveExp, toCsv } from '../lab/archive';
import { $, $$, esc, fmt, imageDataToCanvas } from '../ui/dom';
import { ALGO_COLOR, lineChart } from '../ui/charts';
import { badge, judge } from '../data/verdict';
import scenarios from '../../bench/scenarios.json';

type Opt = [string, string];
const CFG_KEY = 'uml.lab.cfg.v2', REAL_KEY = 'uml.lab.real.v1';

/** Deney sayfasındaki gerçek uçuşlar. Yalnız kamerası yana yatmayan (gimballi) uçuşlar: sayfa kamerayı yön + öne eğim ile modelliyor. */
const DATASETS: Record<RealConfig['dataset'], { name: string; info: string }> = {
  helenenschacht: { name: 'Helenenschacht orman yolu', info: "Autel EVO II Pro RTK ile 50 m'den çekilmiş 176 fotoğraf; ağaçlık, eğimli orman yolu. Kesin konum: uçuştaki RTK kaydı ve gimbal açısı. Sondaki 10 eğik fotoğraf haritada kullanılmaz. OpenDroneMap helenenschacht, GPL-3.0. İlk çalıştırmada ~33 MB indirilir; yöntem başına yaklaşık bir dakika sürer." },
  sheffield: { name: 'Sheffield Cross parkı', info: "DJI Phantom 3 ile 64 m'den, kamera 15° öne eğik çekilmiş 172 fotoğraf; düz park, yollar, ağaç kümeleri. Uçakta sıradan GPS var; kesin konum ve açı, GPS kullanmadan fotogrametri yazılımıyla kurulan modelden alındı (GPS'e oturtulmuş). Kamu malı (pierotofy/drone_dataset_sheffield_cross). İlk çalıştırmada ~34 MB indirilir." },
};
const REAL_SELECTS: { key: keyof RealConfig; label: string; opts: Opt[] }[] = [
  { key: 'width', label: 'Çözünürlük', opts: [['960', '960 px'], ['480', '480 px'], ['240', '240 px']] },
  { key: 'step', label: 'Fotoğraflar', opts: [['1', 'Hepsi (~%86 örtüşme)'], ['2', 'Her 2. (~%73)'], ['3', 'Her 3. (~%59)']] },
  { key: 'gnssSigma', label: 'GPS', opts: [['0', 'Kesin konum (RTK)'], ['1', 'Çift frekanslı GPS (~1 m hata eklenir)'], ['2.5', 'Sıradan GPS (~2,5 m hata eklenir)']] },
  { key: 'fuse', label: 'Eşleştirici + GPS', opts: [['0', 'Ayrı ayrı (GPS\'siz zincir)'], ['1', 'GPS ile birleştir']] },
];

// Seçenekler insan diliyle; arkada simülasyon parametrelerine karşılık gelir.
const SELECTS: { key: keyof SimConfig; label: string; opts: Opt[]; num?: boolean }[] = [
  { key: 'terrain', label: 'Zemin', opts: [['tarim', 'Tarla + köy'], ['kent', 'Şehir'], ['dusuk', 'Kum / çim (az doku)']] },
  { key: 'mount', label: 'Kamera montajı', opts: [['gimbal', 'Gimbal'], ['sabit', 'Gövdeye sabit'], ['sabit_titresim', 'Gövdeye sabit, sönümleyicisiz']] },
  { key: 'rollingShutter', label: 'Shutter', opts: [['false', 'Global'], ['true', 'Rolling']] },
  { key: 'width', label: 'Çözünürlük', num: true, opts: [['480', '480 px'], ['640', '640 px'], ['960', '960 px'], ['1280', '1280 px']] },
  { key: 'gnssSigma', label: 'GPS', num: true, opts: [['2.5', 'Sıradan GPS (~2,5 m)'], ['0.05', 'RTK GPS (~5 cm)']] },
  { key: 'imuSigmaDeg', label: 'IMU', num: true, opts: [['1.5', 'Uçuş kontrolcüsü içindeki'], ['1', 'Ayrı MEMS'], ['0.25', 'Endüstriyel / AHRS']] },
];
const SLIDERS: { key: keyof SimConfig; label: string; min: number; max: number; step: number; unit: string }[] = [
  { key: 'altitude', label: 'İrtifa', min: 20, max: 150, step: 5, unit: 'm' },
  { key: 'speed', label: 'Hız', min: 2, max: 20, step: 1, unit: 'm/s' },
  { key: 'fps', label: 'İşlenen kare', min: 0.5, max: 5, step: 0.5, unit: '/sn' },
  { key: 'exposureMs', label: 'Pozlama', min: 0.5, max: 10, step: 0.5, unit: 'ms' },
];

const SCN = (scenarios.scenarios as { id: string; label: string; group?: string; config: Partial<SimConfig> }[]).filter((s) => s.group !== 'gercek');
const algoName = (a: AlgoId) => ALGOS.find((x) => x.id === a)!.name;

function loadCfg(): SimConfig {
  try { return { ...defaultConfig, maxFrames: 80, ...JSON.parse(localStorage.getItem(CFG_KEY) || '{}') }; } catch { return { ...defaultConfig, maxFrames: 80 }; }
}

export function renderLab(root: HTMLElement) {
  let cfg = loadCfg();
  let algos: AlgoId[] = ALGOS.filter((a) => a.kind !== 'derin').map((a) => a.id);
  let real: RealConfig = loadReal();
  let mode: 'gercek' | 'sentetik' | 'video' = (localStorage.getItem('uml.lab.mode') as 'sentetik' | null) ?? 'gercek';
  let engine = '';
  let busy = false;
  const results: RunResult[] = [];
  const cached: Experiment[] = [];
  let videoFrames: ImageData[] = [];
  let videoLabel = '';

  root.innerHTML = `
  <section class="intro">
    <h1>Deney</h1>
    <p>Bir koşul seçin, isterseniz ayarları değiştirin, çalıştırın.</p>
  </section>
  <section class="card">
    <h2>1. Veri</h2>
    <div class="seg" id="src"><button data-m="gercek">Gerçek uçuş</button><button data-m="sentetik">Simülasyon</button></div>
    <div id="realBox">
      <div class="seg" id="dsSel">${Object.entries(DATASETS).map(([id, d]) => `<button data-ds="${id}">${esc(d.name)}</button>`).join('')}</div>
      <p class="small muted" id="dsInfo"></p>
      <div class="settings">${REAL_SELECTS.map((s) => `<label class="row"><span>${s.label}</span><select data-r="${s.key}">${s.opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`).join('')}</div>
    </div>
    <div id="simBox">
    <div class="chips" id="presets">${SCN.map((s) => `<button data-p="${s.id}">${esc(s.label)}</button>`).join('')}</div>
    <div class="settings">
      ${SELECTS.map((s) => `<label class="row"><span>${s.label}</span><select data-s="${s.key}">${s.opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`).join('')}
      ${SLIDERS.map((f) => `<label class="num"><span>${f.label}</span><input type="range" data-k="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}"><output data-o="${f.key}"></output><small>${f.unit}</small></label>`).join('')}
    </div>
    <div class="derived" id="derived"></div>
    <details><summary>Uçuş planını göster</summary><div class="previewRow"><div id="mapPrev" class="mapPrev"></div><div id="sample" class="samples"></div></div></details>
    </div>
  </section>
  <section class="card">
    <h2>2. Yöntemler</h2>
    <div class="algos">${ALGOS.map((a) => `<label class="chk"><input type="checkbox" value="${a.id}"${a.kind === 'derin' ? '' : ' checked'}><i class="sw" style="background:${ALGO_COLOR[a.id]}"></i><span><b>${a.name}</b><small>${a.desc}</small></span></label>`).join('')}</div>
    <div class="actions"><button id="run" class="primary">Çalıştır</button><span class="small muted" id="engine">Hesaplama motoru yükleniyor…</span></div>
    <details id="videoBox"><summary>Kendi videonla dene</summary>
      <p class="small muted">Video bilgisayarınızdan çıkmaz. Gerçek konum bilinmediği için yalnızca eşleştirme başarısı ve süre ölçülür. Kare sıklığı yukarıdaki "İşlenen kare" ayarından alınır.</p>
      <input type="file" id="vfile" accept="video/*"> <button id="vclear" class="secondary" hidden>Sentetik uçuşa dön</button>
    </details>
    <div id="progress" class="small"></div>
    <div id="live"></div>
  </section>
  <section id="results"></section>
  <section class="card"><details id="history"><summary>Önceki çalıştırmalar</summary><div id="hist"></div></details></section>`;

  // ---- canlı görünüm ----
  const live = new LiveMap();
  $('#live', root).appendChild(live.el);
  let liveReal: Promise<void> | null = null;
  const realBase = () => new URL(`data/${real.dataset}/`, document.baseURI).href;
  const ensureLive = () => { if (mode === 'gercek') liveReal ??= live.loadReal(realBase()); return liveReal; };
  live.el.querySelector('.lm-play')!.addEventListener('click', () => { void ensureLive(); }, { capture: true });

  // ---- veri kaynağı ----
  const syncSrc = () => {
    if (mode !== 'video') localStorage.setItem('uml.lab.mode', mode);
    $$('#src button', root).forEach((b) => b.classList.toggle('on', b.dataset.m === (mode === 'video' ? 'sentetik' : mode)));
    $('#realBox', root).hidden = mode !== 'gercek';
    $('#simBox', root).hidden = mode === 'gercek';
    $('#videoBox', root).hidden = mode === 'gercek';
    $$('#dsSel button', root).forEach((b) => b.classList.toggle('on', b.dataset.ds === real.dataset));
    $('#dsInfo', root).textContent = DATASETS[real.dataset].info;
    for (const s of REAL_SELECTS) $<HTMLSelectElement>(`select[data-r="${s.key}"]`, root).value = s.key === 'fuse' ? (real.fuse ? '1' : '0') : String(real[s.key]);
    localStorage.setItem(REAL_KEY, JSON.stringify(real));
  };
  $$('#src button', root).forEach((b) => b.addEventListener('click', () => { mode = b.dataset.m as 'gercek' | 'sentetik'; results.length = 0; cached.length = 0; renderResults(); syncSrc(); }));
  $$('#dsSel button', root).forEach((b) => b.addEventListener('click', () => {
    real = { ...real, dataset: b.dataset.ds as RealConfig['dataset'] };
    liveReal = null; live.stop(); syncSrc();
  }));
  $$<HTMLSelectElement>('select[data-r]', root).forEach((el) => el.addEventListener('change', () => {
    const k = el.dataset.r as keyof RealConfig, v = Number(el.value);
    real = k === 'fuse' ? { ...real, fuse: v === 1 } : { ...real, [k]: v, ...(k === 'gnssSigma' ? { imuSigmaDeg: v ? (v < 2 ? 1 : 1.5) : 0 } : {}) };
    syncSrc();
  }));

  // ---- ayarlar ----
  const sync = () => {
    for (const s of SELECTS) {
      const el = $<HTMLSelectElement>(`select[data-s="${s.key}"]`, root);
      const v = String(cfg[s.key]);
      if (![...el.options].some((o) => o.value === v)) el.add(new Option(`Özel (${v})`, v));
      el.value = v;
    }
    for (const f of SLIDERS) {
      $<HTMLInputElement>(`input[data-k="${f.key}"]`, root).value = String(cfg[f.key]);
      $(`output[data-o="${f.key}"]`, root).textContent = fmt(Number(cfg[f.key]), f.step < 1 ? 1 : 0);
    }
    $$('#presets button', root).forEach((b) => {
      const sc = SCN.find((x) => x.id === b.dataset.p)!;
      b.classList.toggle('on', hashConfig({ ...defaultConfig, maxFrames: 80, ...sc.config }) === hashConfig(cfg));
    });
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    derived();
    schedulePreview();
  };
  $$<HTMLSelectElement>('select[data-s]', root).forEach((el) => el.addEventListener('change', () => {
    const s = SELECTS.find((x) => x.key === el.dataset.s)!;
    const v = el.value;
    (cfg as unknown as Record<string, unknown>)[s.key] = s.key === 'rollingShutter' ? v === 'true' : s.num ? Number(v) : v;
    sync();
  }));
  $$<HTMLInputElement>('input[data-k]', root).forEach((el) => el.addEventListener('input', () => { (cfg as unknown as Record<string, number>)[el.dataset.k!] = Number(el.value); sync(); }));
  $$<HTMLButtonElement>('#presets button', root).forEach((b) => b.addEventListener('click', () => {
    cfg = { ...defaultConfig, maxFrames: 80, ...SCN.find((x) => x.id === b.dataset.p)!.config }; sync();
  }));
  $$<HTMLInputElement>('.algos input', root).forEach((c) => c.addEventListener('change', () => {
    algos = $$<HTMLInputElement>('.algos input', root).filter((x) => x.checked).map((x) => x.value as AlgoId);
  }));

  function derived() {
    const fl = planFlight(cfg);
    const overlap = 1 - (cfg.speed / cfg.fps) / fl.footprint.along;
    const blur = fl.frames[0]?.blurPx ?? 0;
    const items: [string, string, string][] = [
      ['Yerde 1 piksel', `${fmt(fl.gsd * 100, 1)} cm`, ''],
      ['Ardışık kare örtüşmesi', `%${fmt(overlap * 100, 0)}`, overlap < 0.6 ? 'Eşleştirme için düşük' : ''],
      ['Hareket bulanıklığı', `${fmt(blur, 1)} px`, blur > 1.5 ? 'Pozlamayı kısaltın veya yavaşlayın' : ''],
      ['Kare sayısı', String(fl.frames.length), ''],
    ];
    $('#derived', root).innerHTML = items.map(([k, v, w]) => `<div><span>${k}</span><b class="${w ? 'warn' : ''}">${v}</b>${w ? `<small class="warn">${w}</small>` : ''}</div>`).join('');
  }

  // ---- önizleme ----
  let pvTimer = 0;
  const details = root.querySelector('details') as HTMLDetailsElement;
  function schedulePreview() {
    clearTimeout(pvTimer);
    pvTimer = window.setTimeout(() => { if (engine && !busy && details.open) send({ type: 'preview', config: cfg }); }, 300);
  }
  details.addEventListener('toggle', schedulePreview);

  const off = listen((m: FromWorker) => {
    if (m.type === 'preview') {
      const c = imageDataToCanvas(m.map), g = c.getContext('2d')!;
      g.strokeStyle = 'rgba(255,255,255,0.5)';
      for (const fp of m.footprints) { g.beginPath(); fp.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke(); }
      g.strokeStyle = '#ff3b30'; g.lineWidth = 2.5; g.beginPath(); m.centers.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      $('#mapPrev', root).replaceChildren(c);
      if (mode !== 'gercek') live.loadSim(m.map, m.footprints, m.centers);
      $('#mapPrev', root).insertAdjacentHTML('beforeend', '<p class="small muted">320 × 240 m alan. Kırmızı: uçuş yolu, beyaz: kameranın gördüğü alanlar.</p>');
      const f = document.createElement('figure'); f.appendChild(imageDataToCanvas(m.sample[1])); f.insertAdjacentHTML('beforeend', '<figcaption>Kameradan örnek kare</figcaption>');
      $('#sample', root).replaceChildren(f);
    } else if (m.type === 'progress') {
      if (m.algo !== 'hazırlık' || m.note === 'Fotoğraflar indiriliyor') { void ensureLive(); live.progress(m.total > 1 ? m.done / m.total : 0); }
      $('#progress', root).innerHTML = `${m.algo === 'hazırlık' ? 'Hazırlanıyor' : esc(algoName(m.algo))} · ${m.done}/${m.total}<progress max="${m.total}" value="${m.done}"></progress>`;
    } else if (m.type === 'result') onResult(m.result);
    else if (m.type === 'done') finish();
    else if (m.type === 'error') { finish(); $('#progress', root).innerHTML = `<span class="err">Hata: ${esc(m.message)}</span>`; }
  });
  const obs = new MutationObserver(() => { if (!root.isConnected) { off(); obs.disconnect(); } });
  obs.observe(document.body, { childList: true, subtree: true });

  // ---- çalıştırma ----
  const runBtn = $<HTMLButtonElement>('#run', root);
  runBtn.addEventListener('click', async () => {
    if (busy || !engine) return;
    if (!algos.length) { alert('En az bir yöntem seçin.'); return; }
    results.length = 0; cached.length = 0;
    $('#results', root).innerHTML = '';
    if (mode === 'gercek') {
      const hash = 'real-' + hashConfig(real);
      const todo: AlgoId[] = [];
      for (const a of algos) { const c = await findCached(hash, a); if (c) cached.push(c); else todo.push(a); }
      if (!todo.length) { renderResults(); return; }
      start(); send({ type: 'runReal', config: real, algos: todo, baseUrl: new URL(`data/${real.dataset}/`, document.baseURI).href });
    } else if (mode === 'sentetik') {
      const hash = hashConfig(cfg);
      const todo: AlgoId[] = [];
      for (const a of algos) { const c = await findCached(hash, a); if (c) cached.push(c); else todo.push(a); }
      if (!todo.length) { renderResults(); return; }
      start(); send({ type: 'run', config: cfg, algos: todo.filter((a) => a !== 'toplu'), vizPair: 0 });
    } else {
      const va = algos.filter((a) => a !== 'gnss_imu' && a !== 'fusion' && a !== 'toplu');
      if (!va.length) { alert('Videoda yalnızca görüntü tabanlı yöntemler çalışır.'); return; }
      start(); send({ type: 'runVideo', frames: videoFrames, algos: va, nFeatures: cfg.nFeatures });
    }
  });
  function start() { busy = true; runBtn.disabled = true; runBtn.textContent = 'Çalışıyor…'; }
  function finish() { busy = false; runBtn.disabled = false; runBtn.textContent = 'Çalıştır'; $('#progress', root).innerHTML = ''; renderResults(); history(); }

  async function onResult(r: RunResult) {
    results.push(r);
    await saveExp({
      id: newId(), createdAt: new Date().toISOString(), appVersion: APP_VERSION, engine,
      source: r.real ? 'gercek' : r.config ? 'sentetik' : 'video', sourceLabel: r.real ? describeReal(r.real) : r.config ? describe(r.config) : videoLabel,
      configHash: r.real ? 'real-' + hashConfig(r.real) : r.config ? hashConfig(r.config) : 'video', config: r.config, real: r.real, algo: r.algo, metrics: r.metrics, perFrame: r.perFrame,
      hardware: null, device: deviceInfo(), thumb: thumbOf(r.mosaic),
    });
    renderResults();
  }

  function renderResults() {
    const rows = [
      ...results.map((r) => ({ algo: r.algo, m: r.metrics, per: r.perFrame, live: r as RunResult | null, thumb: '' })),
      ...cached.map((c) => ({ algo: c.algo, m: c.metrics, per: c.perFrame, live: null, thumb: c.thumb })),
    ];
    const host = $('#results', root);
    if (!rows.length) { host.innerHTML = ''; return; }
    const synth = mode === 'sentetik', isReal = mode === 'gercek', hasErr = synth || isReal;
    const head = isReal ? '<th>Dikiş hatası<small>m, düşük iyi</small></th><th>Konum hatası<small>m, düşük iyi</small></th><th>100 m\'de sapma<small>m, yalnız görüntü</small></th><th>Eşleşen<small>%</small></th>'
      : synth ? '<th>Konum hatası<small>m, düşük iyi</small></th><th>Son karedeki sapma<small>m</small></th><th>Kapsama<small>%, yüksek iyi</small></th><th>Kayıp kare<small>adet</small></th>'
      : '<th>Ort. doğru eşleşme<small>adet</small></th><th>Kayıp kare<small>adet</small></th>';
    const cells = (m: RunResult['metrics']) => isReal
      ? `<td class="num">${fmt(m.seamErr ?? NaN, 2)} ${badge(judge('seam', m.seamErr ?? NaN))}</td><td class="num">${fmt(m.gcpErr ?? NaN, 2)} ${badge(judge('mapErr', m.gcpErr ?? NaN))}</td><td class="num">${fmt(m.driftPer100 ?? NaN, 0)} ${badge(judge('drift', m.driftPer100 ?? NaN))}</td><td class="num">${fmt((m.matchRate ?? NaN) * 100, 0)} ${badge(judge('match', m.matchRate ?? NaN))}</td>`
      : synth ? `<td class="num">${fmt(m.rmseH, 1)} ${badge(judge('mapErr', m.rmseH))}</td><td class="num">${fmt(m.finalDrift, 1)}</td><td class="num">${fmt(m.iou, 0, 100)}</td><td class="num">${m.failures}</td>`
      : `<td class="num">${fmt(m.meanInliers, 0)}</td><td class="num">${m.failures}</td>`;
    const expl = isReal ? 'Dikiş hatası: örtüşen fotoğraflarda aynı noktanın haritada iki ayrı yere düşme mesafesi (SUAS hakeminin gördüğü). Konum hatası: arazide ölçülmüş 5 noktanın haritada ne kadar kaydığı. 100 m\'de sapma: GPS düzeltmesi olmadan ardışık fotoğrafları ekleyerek ilerlerken biriken hata. Eşleşen: ardışık fotoğraflardan eşleştirilebilenlerin oranı; eşleşmeyende konum GPS\'ten alınır. '
      : synth ? 'Konum hatası: haritadaki kare konumlarının gerçek konumdan ortalama sapması. Kapsama: gerçekte görüntülenen alanla haritanın örtüşmesi. Kayıp kare: eşleştirmenin başarısız olduğu kareler. ' : 'Kayıp kare: eşleştirmenin başarısız olduğu kareler. ';
    host.innerHTML = `
    <section class="card"><h2>3. Sonuç</h2>
      <div class="tablewrap"><table class="metrics"><thead><tr><th>Yöntem</th>${head}<th>Süre<small>ms/kare</small></th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td><i class="sw" style="background:${ALGO_COLOR[r.algo]}"></i>${esc(algoName(r.algo))}${r.live ? '' : ' <small class="muted">(kayıtlı)</small>'}</td>
        ${cells(r.m)}<td class="num">${r.algo === 'gnss_imu' ? '—' : `${fmt(r.m.msPerFrame, 0)} ${badge(judge('speed', r.m.msPerFrame))}`}</td></tr>`).join('')}</tbody></table></div>
      <p class="small muted">${expl}Süre bu bilgisayarın tarayıcısında ölçüldü; Jetson'da farklı olur.</p>
      <div id="errLine"></div>
    </section>
    <section class="card"><h2>Haritalar</h2>
      <p class="small muted">${synth ? 'Beyaz çizgi gerçek uçuş yolu, renkli çizgi yöntemin bulduğu yol.' : isReal ? 'Beyaz çizgi RTK ile kaydedilen yol, renkli çizgi yöntemin bulduğu yol.' : ''}</p>
      <div class="mosaics" id="mosaics"></div>
      <details id="mv"><summary>Eşleşmeleri göster</summary><div id="matchViz"></div></details>
    </section>`;
    lineChart($('#errLine', host), isReal ? 'RTK kaydına göre sapma, fotoğraf fotoğraf' : synth ? 'Hata uçuş boyunca nasıl birikiyor?' : 'Kare başına doğru eşleşme', hasErr ? 'm' : 'adet',
      rows.map((r) => ({ name: algoName(r.algo), color: ALGO_COLOR[r.algo], values: r.per.map((p) => (hasErr ? p.err : p.inliers)) })));
    const mh = $('#mosaics', host);
    for (const r of rows) {
      const f = document.createElement('figure');
      if (r.live) {
        const c = imageDataToCanvas(r.live.mosaic), g = c.getContext('2d')!;
        g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#1b1b1b'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over';
        const line = (p: [number, number][], col: string) => { if (!p.length) return; g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
        line(r.live.truthPath, '#fff');
        line(r.live.estPath, getComputedStyle(document.documentElement).getPropertyValue(ALGO_COLOR[r.algo].slice(4, -1)).trim());
        f.appendChild(c);
      } else if (r.thumb) { const im = new Image(); im.src = r.thumb; f.appendChild(im); }
      f.insertAdjacentHTML('beforeend', `<figcaption><i class="sw" style="background:${ALGO_COLOR[r.algo]}"></i>${esc(algoName(r.algo))}</figcaption>`);
      mh.appendChild(f);
    }
    const withViz = rows.filter((r) => r.live?.matchViz);
    if (!withViz.length) { $('#mv', host).hidden = true; return; }
    const mv = $('#matchViz', host);
    mv.innerHTML = `<div class="seg">${withViz.map((r, i) => `<button data-i="${i}" class="${i ? '' : 'on'}">${esc(algoName(r.algo))}</button>`).join('')}</div><div id="vc"></div>
      <div class="legend">${synth ? '<span><i style="background:#34c759"></i>Doğru</span><span><i style="background:#ff9f0a"></i>Yanlış ama kabul edildi</span><span><i style="background:#ff3b30"></i>Yanlış, elendi</span>' : '<span><i style="background:#34c759"></i>Kabul edildi</span><span><i style="background:#ff3b30"></i>Elendi</span>'}</div>`;
    const draw = (i: number) => {
      const v = withViz[i].live!.matchViz!;
      const c = document.createElement('canvas'); c.width = v.w * 2 + 10; c.height = v.h; c.className = 'vizc';
      const g = c.getContext('2d')!; g.putImageData(v.a, 0, 0); g.putImageData(v.b, v.w + 10, 0);
      const cols = ['#ff3b30', '#34c759', '#ff9f0a'];
      const step = Math.max(1, Math.floor(v.lines.length / 5 / 300));
      for (let k = 0; k < v.lines.length; k += 5 * step) {
        g.strokeStyle = cols[v.lines[k + 4]]; g.globalAlpha = v.lines[k + 4] === 1 ? 0.5 : 0.85;
        g.beginPath(); g.moveTo(v.lines[k], v.lines[k + 1]); g.lineTo(v.lines[k + 2] + v.w + 10, v.lines[k + 3]); g.stroke();
      }
      $('#vc', mv).replaceChildren(c);
    };
    draw(0);
    $$('.seg button', mv).forEach((b) => b.addEventListener('click', () => { $$('.seg button', mv).forEach((x) => x.classList.toggle('on', x === b)); draw(Number(b.dataset.i)); }));
  }

  // ---- önceki çalıştırmalar ----
  async function history() {
    const all = await listExp();
    $('#history summary', root).textContent = `Önceki çalıştırmalar (${all.length})`;
    $('#hist', root).innerHTML = all.length ? `
      <div class="actions"><button class="secondary" id="hJson">JSON indir</button><button class="secondary" id="hCsv">CSV indir</button><button class="danger" id="hClr">Hepsini sil</button></div>
      <div class="tablewrap"><table class="metrics"><thead><tr><th>Tarih</th><th>Koşul</th><th>Yöntem</th><th>Konum hatası<small>m</small></th><th>Kayıp</th><th></th></tr></thead><tbody>
      ${all.slice(0, 30).map((e) => `<tr><td class="small">${new Date(e.createdAt).toLocaleString('tr-TR')}</td><td class="small">${esc(e.sourceLabel)}</td><td>${esc(algoName(e.algo))}</td><td class="num">${fmt(e.metrics.rmseH, 1)}</td><td class="num">${e.metrics.failures}</td>
        <td>${e.config ? `<button class="link" data-load="${e.id}">Ayarları yükle</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">Henüz yok.</p>';
    if (!all.length) return;
    const stamp = new Date().toISOString().slice(0, 10);
    $('#hJson', root).onclick = () => download(`deneyler-${stamp}.json`, JSON.stringify(all, null, 1));
    $('#hCsv', root).onclick = () => download(`deneyler-${stamp}.csv`, toCsv(all), 'text/csv');
    $('#hClr', root).onclick = async () => { if (confirm('Kayıtlar silinsin mi?')) { await clearAll(); history(); } };
    $$<HTMLButtonElement>('[data-load]', root).forEach((b) => (b.onclick = () => { cfg = { ...all.find((e) => e.id === b.dataset.load)!.config! }; sync(); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
  }

  // ---- video ----
  $('#vfile', root).addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0]; if (!file) return;
    videoLabel = 'Video · ' + file.name;
    const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(file);
    await new Promise((r) => (v.onloadedmetadata = r));
    const n = Math.min(150, Math.floor(v.duration * cfg.fps));
    const cv = document.createElement('canvas'); const sc = Math.min(1, 960 / v.videoWidth);
    cv.width = Math.round(v.videoWidth * sc); cv.height = Math.round(v.videoHeight * sc);
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    videoFrames = [];
    for (let i = 0; i < n; i++) {
      v.currentTime = i / cfg.fps; await new Promise((r) => (v.onseeked = r));
      g.drawImage(v, 0, 0, cv.width, cv.height); videoFrames.push(g.getImageData(0, 0, cv.width, cv.height));
      $('#progress', root).innerHTML = `Kareler alınıyor ${i + 1}/${n}<progress max="${n}" value="${i + 1}"></progress>`;
    }
    URL.revokeObjectURL(v.src);
    mode = 'video'; $('#vclear', root).hidden = false; syncSrc();
    $('#progress', root).textContent = `${videoFrames.length} kare hazır. "Çalıştır"a basın.`;
  });
  $('#vclear', root).addEventListener('click', () => { mode = 'sentetik'; videoFrames = []; $('#vclear', root).hidden = true; ($('#vfile', root) as HTMLInputElement).value = ''; $('#progress', root).textContent = ''; });

  sync();
  syncSrc();
  history();
  getEngine().then((v) => { engine = v; $('#engine', root).textContent = ''; schedulePreview(); })
    .catch((e) => { $('#engine', root).innerHTML = `<span class="err">Hesaplama motoru yüklenemedi: ${esc(e.message)}</span>`; });
}

function loadReal(): RealConfig {
  try { const r = { ...defaultReal, ...JSON.parse(localStorage.getItem(REAL_KEY) || '{}') }; return r.dataset in DATASETS ? r : { ...r, dataset: defaultReal.dataset }; } catch { return { ...defaultReal }; }
}

function describeReal(r: RealConfig): string {
  return `${DATASETS[r.dataset]?.name ?? 'Gerçek uçuş'}, ${r.width} px${r.step > 1 ? `, her ${r.step}. fotoğraf` : ''}, ${r.gnssSigma ? `GPS hatası ~${r.gnssSigma} m` : 'kesin konum'}`;
}

function describe(c: SimConfig): string {
  const sc = SCN.find((s) => hashConfig({ ...defaultConfig, maxFrames: 80, ...s.config }) === hashConfig(c));
  if (sc) return sc.label;
  const t = ({ tarim: 'Tarla', kent: 'Şehir', dusuk: 'Kum/çim' })[c.terrain];
  const mnt = ({ gimbal: 'gimbal', sabit: 'sabit', sabit_titresim: 'sabit+titreşim' })[c.mount];
  return `${t}, ${mnt}, ${c.altitude} m, ${c.speed} m/s, ${c.width} px`;
}

function thumbOf(img: ImageData): string {
  const c = imageDataToCanvas(img), s = Math.min(1, 480 / c.width);
  const t = document.createElement('canvas'); t.width = Math.round(c.width * s); t.height = Math.round(c.height * s);
  const g = t.getContext('2d')!; g.fillStyle = '#1b1b1b'; g.fillRect(0, 0, t.width, t.height); g.drawImage(c, 0, 0, t.width, t.height);
  return t.toDataURL('image/jpeg', 0.7);
}
