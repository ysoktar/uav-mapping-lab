import { clearAll, deleteExp, download, Experiment, listExp, METRIC_COLS, saveExp, toCsv } from '../lab/archive';
import { ALGOS } from '../lab/types';
import { partById } from '../data/hardware';
import { ALGO_COLOR, barChart, mountTips, Pt, scatter } from '../ui/charts';
import { $, $$, esc, fmt } from '../ui/dom';
import { fmtRange } from '../state';

const name = (a: string) => ALGOS.find((x) => x.id === a)?.name ?? a;

export async function renderArchive(root: HTMLElement) {
  root.innerHTML = `
  <section class="intro">
    <h1>Deney arşivi</h1>
    <p>Laboratuvarda çalıştırılan her deney bu tarayıcıda (IndexedDB) saklanır: algoritma, sürüm, yapılandırma, tohum, donanım profili, cihaz bilgisi, ölçütler ve mozaik küçük resmi.
    Kayıtlar cihazlar arasında kendiliğinden paylaşılmaz ve tarayıcı verisi silinirse kaybolur; paylaşmak için JSON olarak dışa aktarın. Doğrulanmış sonuçlar depoya <code>results/</code> altında eklenebilir.</p>
  </section>
  <section class="card">
    <div class="actions wrap">
      <button id="cmp" class="primary">Seçilenleri karşılaştır</button>
      <button id="expJson" class="secondary">JSON dışa aktar</button>
      <button id="expCsv" class="secondary">CSV dışa aktar</button>
      <label class="secondary filebtn">JSON içe aktar<input type="file" id="imp" accept="application/json" hidden></label>
      <button id="clear" class="danger">Tümünü sil</button>
    </div>
    <div class="tablewrap"><table class="metrics" id="list"></table></div>
  </section>
  <section class="card" id="ciCard"><h2>CI kıyaslama sonuçları</h2><div id="ci"><p class="small muted">Yükleniyor…</p></div></section>
  <section class="card" id="cmpCard" hidden><h2>Karşılaştırma</h2><div id="cmpOut"></div></section>
  <section class="card"><h2>Maliyet – hata (Pareto)</h2>
    <p class="small muted">Her nokta, donanım profiliyle kaydedilmiş bir sentetik deneydir. Bir yapılandırma, daha ucuz <i>ve</i> daha doğru başka bir yapılandırma varsa elenir.
    Aynı arazi ve uçuş koşullarındaki deneyleri karşılaştırın; farklı koşullardaki hatalar doğrudan sıralanamaz.</p>
    <div id="pareto"></div></section>`;

  let rows = await listExp();
  const draw = () => {
    $('#list', root).innerHTML = rows.length ? `<thead><tr><th></th><th>Tarih</th><th>Kaynak</th><th>Yöntem</th><th>RMSE<small>m</small></th><th>IoU<small>%</small></th><th>Eşl. doğruluğu<small>%</small></th><th>Süre<small>ms/kare</small></th><th>Donanım</th><th>Maliyet</th><th>Mozaik</th><th></th></tr></thead>
      <tbody>${rows.map((e) => `<tr>
        <td><input type="checkbox" data-sel="${e.id}"></td>
        <td class="small">${new Date(e.createdAt).toLocaleString('tr-TR')}<br><span class="muted">${esc(e.configHash)} · v${esc(e.appVersion)}</span></td>
        <td class="small">${esc(e.sourceLabel)}${e.config ? `<br><span class="muted">${e.config.altitude} m · ${e.config.speed} m/s · ${e.config.fps} Hz · ${e.config.width}px · ${esc(e.config.mount)}</span>` : ''}</td>
        <td><i class="sw" style="background:${ALGO_COLOR[e.algo]}"></i>${esc(name(e.algo))}</td>
        <td class="num">${fmt(e.metrics.rmseH, 2)}</td><td class="num">${fmt(e.metrics.iou, 0, 100)}</td><td class="num">${fmt(e.metrics.matchPrecision, 0, 100)}</td><td class="num">${fmt(e.metrics.msPerFrame, 1)}</td>
        <td class="small">${e.hardware ? esc(['kamera', 'gimbal', 'imu', 'gnss'].map((s) => partById(e.hardware!.parts[s])?.name.split(' (')[0]).join(' · ')) : '—'}</td>
        <td class="small num">${e.hardware ? fmtRange(e.hardware.costTl) : '—'}</td>
        <td>${e.thumb ? `<img class="thumb" src="${e.thumb}" alt="mozaik">` : ''}</td>
        <td class="small"><button class="link" data-rerun="${e.id}" ${e.config ? '' : 'disabled'}>Yeniden çalıştır</button><br><button class="link danger" data-del="${e.id}">Sil</button></td></tr>`).join('')}</tbody>`
      : '<tbody><tr><td class="muted">Henüz kayıtlı deney yok. <a href="#/lab">Laboratuvarda</a> bir deney çalıştırın.</td></tr></tbody>';
    $$('[data-del]', root).forEach((b) => b.addEventListener('click', async () => { await deleteExp(b.dataset.del!); rows = await listExp(); draw(); }));
    $$('[data-rerun]', root).forEach((b) => b.addEventListener('click', () => {
      const e = rows.find((x) => x.id === b.dataset.rerun)!;
      localStorage.setItem('uml.lab.cfg.v1', JSON.stringify(e.config));
      localStorage.setItem('uml.lab.algos.v1', JSON.stringify([e.algo]));
      location.hash = '#/lab';
    }));
    pareto();
  };

  function compare(sel: Experiment[]) {
    $('#cmpCard', root).hidden = false;
    const label = (e: Experiment, i: number) => `${i + 1}. ${name(e.algo).split(' ')[0]}`;
    $('#cmpOut', root).innerHTML = `<div class="tablewrap"><table class="metrics"><thead><tr><th>Ölçüt</th>${sel.map((e, i) => `<th><i class="sw" style="background:${ALGO_COLOR[e.algo]}"></i>${esc(label(e, i))}<small>${esc(e.sourceLabel)}</small></th>`).join('')}</tr></thead>
      <tbody>${METRIC_COLS.map((c) => `<tr><td>${c.label} <small class="muted">${c.unit}</small></td>${sel.map((e) => `<td class="num">${fmt(e.metrics[c.key] as number, c.digits, c.scale ?? 1)}</td>`).join('')}</tr>`).join('')}
      <tr><td>Maliyet</td>${sel.map((e) => `<td class="num small">${e.hardware ? fmtRange(e.hardware.costTl) : '—'}</td>`).join('')}</tr>
      <tr><td>Farklı ayarlar</td>${sel.map((e) => `<td class="small">${esc(diff(e, sel[0]))}</td>`).join('')}</tr></tbody></table></div>
      <div class="charts">
      ${barChart('Yatay RMSE', 'm', sel.map((e, i) => ({ label: label(e, i), value: e.metrics.rmseH, color: ALGO_COLOR[e.algo] })), { better: 'low' })}
      ${barChart('Kapsama IoU', '%', sel.map((e, i) => ({ label: label(e, i), value: e.metrics.iou * 100, color: ALGO_COLOR[e.algo] })), { digits: 1, better: 'high' })}
      ${barChart('İşlem süresi', 'ms/kare', sel.map((e, i) => ({ label: label(e, i), value: e.metrics.msPerFrame, color: ALGO_COLOR[e.algo] })), { digits: 1, better: 'low' })}
      </div>`;
    mountTips($('#cmpOut', root));
  }

  function diff(e: Experiment, ref: Experiment): string {
    if (!e.config || !ref.config) return e.config ? '' : 'video';
    if (e === ref) return 'referans';
    const d = Object.keys(e.config).filter((k) => (e.config as unknown as Record<string, unknown>)[k] !== (ref.config as unknown as Record<string, unknown>)[k]);
    return d.length ? d.map((k) => `${k}=${(e.config as unknown as Record<string, unknown>)[k]}`).join(', ') : 'aynı';
  }

  function pareto() {
    const cand = rows.filter((e) => e.hardware && e.config && Number.isFinite(e.metrics.rmseH));
    const pts: Pt[] = cand.map((e) => ({ x: (e.hardware!.costTl[0] + e.hardware!.costTl[1]) / 2, y: e.metrics.rmseH, label: `${name(e.algo)}`,
      detail: `${['kamera', 'gimbal', 'imu', 'gnss', 'bilgisayar'].map((s) => partById(e.hardware!.parts[s])?.name.split(' (')[0]).join(' · ')} — ${fmtRange(e.hardware!.costTl)}, RMSE ${fmt(e.metrics.rmseH, 2)} m`, pareto: false }));
    for (const p of pts) p.pareto = !pts.some((q) => q !== p && q.x <= p.x && q.y <= p.y && (q.x < p.x || q.y < p.y));
    $('#pareto', root).innerHTML = scatter('Donanım maliyeti (aralık ortası) – yatay RMSE', 'Maliyet (bin TL)', 'RMSE (m)', pts);
    mountTips($('#pareto', root));
  }

  $('#cmp', root).addEventListener('click', () => {
    const ids = $$<HTMLInputElement>('[data-sel]', root).filter((c) => c.checked).map((c) => c.dataset.sel!);
    const sel = rows.filter((r) => ids.includes(r.id));
    if (sel.length < 2) { alert('Karşılaştırmak için en az iki deney seçin.'); return; }
    compare(sel.slice(0, 8));
  });
  $('#expJson', root).addEventListener('click', () => download(`uav-mapping-lab-deneyler-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ format: 'uav-mapping-lab/experiments', version: 1, experiments: rows }, null, 1)));
  $('#expCsv', root).addEventListener('click', () => download(`uav-mapping-lab-deneyler-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows), 'text/csv'));
  $('#imp', root).addEventListener('change', async (ev) => {
    const f = (ev.target as HTMLInputElement).files?.[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const list: Experiment[] = Array.isArray(j) ? j : j.experiments;
      let n = 0;
      for (const e of list) if (e && e.id && e.algo && e.metrics) { await saveExp(e); n++; }
      rows = await listExp(); draw(); alert(`${n} deney içe aktarıldı.`);
    } catch (e) { alert('Dosya okunamadı: ' + (e as Error).message); }
  });
  $('#clear', root).addEventListener('click', async () => { if (confirm('Bu tarayıcıdaki bütün deney kayıtları silinsin mi?')) { await clearAll(); rows = []; draw(); } });
  draw();
  ciResults($('#ci', root));
}

interface BenchRow { scenario: string; label: string; algo: string; createdAt: string; runner: string; metrics: Experiment['metrics'] }
interface BenchBundle { engineHash: string; generatedAt: string; commit: string | null; scenarios: { id: string; label: string }[]; results: BenchRow[] }

/** GitHub Actions'ın her yayında ürettiği bench/results.json dosyası (sabit senaryolar, aynı ortam). */
async function ciResults(host: HTMLElement) {
  let b: BenchBundle;
  try { const r = await fetch('bench/results.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(String(r.status)); b = await r.json(); }
  catch { host.innerHTML = '<p class="small muted">Bu yayında CI sonucu yok (yerel geliştirme sunucusunda normaldir). Yerelde üretmek için: <code>npm run build && npm run bench</code>.</p>'; return; }
  const algos = [...new Set(b.results.map((r) => r.algo))];
  const cell = (sc: string, a: string) => { const r = b.results.find((x) => x.scenario === sc && x.algo === a); return r ? `${fmt(r.metrics.rmseH, 2)}<small class="muted"> / ${r.metrics.failures}</small>` : '—'; };
  const sel = `<select id="ciSc">${b.scenarios.map((s) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join('')}</select>`;
  host.innerHTML = `<p class="small muted">Sabit senaryolar, her değişiklikte GitHub Actions üzerinde yalnızca etkilenen deneyler yeniden çalıştırılarak güncellenir.
    Motor özeti <code>${esc(b.engineHash)}</code>${b.commit ? ` · commit <code>${esc(b.commit.slice(0, 7))}</code>` : ''} · ${new Date(b.generatedAt).toLocaleString('tr-TR')}.
    Hücre: yatay RMSE (m) / takip kaybı (kare).</p>
    <div class="tablewrap"><table class="metrics"><thead><tr><th>Senaryo</th>${algos.map((a) => `<th><i class="sw" style="background:${ALGO_COLOR[a as keyof typeof ALGO_COLOR]}"></i>${esc(name(a).split(' ')[0])}${a === 'gnss_imu' ? ' GNSS/IMU' : a === 'fusion' ? ' +GNSS' : ''}</th>`).join('')}</tr></thead>
    <tbody>${b.scenarios.map((s) => `<tr><td>${esc(s.label)}</td>${algos.map((a) => `<td class="num">${cell(s.id, a)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="filters" style="margin-top:12px">${sel}</div><div class="charts" id="ciCharts"></div>`;
  const draw = () => {
    const sc = $<HTMLSelectElement>('#ciSc', host).value;
    const rows = b.results.filter((r) => r.scenario === sc);
    const lab = (a: string) => name(a).split(' ')[0] + (a === 'gnss_imu' ? ' GNSS/IMU' : a === 'fusion' ? ' +GNSS' : '');
    $('#ciCharts', host).innerHTML = barChart('Yatay RMSE', 'm', rows.map((r) => ({ label: lab(r.algo), value: r.metrics.rmseH, color: ALGO_COLOR[r.algo as keyof typeof ALGO_COLOR] })), { better: 'low' })
      + barChart('Eşleşme doğruluğu', '%', rows.filter((r) => r.algo !== 'gnss_imu').map((r) => ({ label: lab(r.algo), value: r.metrics.matchPrecision * 100, color: ALGO_COLOR[r.algo as keyof typeof ALGO_COLOR] })), { digits: 1, better: 'high' });
    mountTips($('#ciCharts', host));
  };
  $('#ciSc', host).addEventListener('change', draw);
  draw();
}
