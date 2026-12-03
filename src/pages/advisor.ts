// Donanım sayfası: seçilen GPS ve bilgisayarla hangi yöntemler çalışır, yarışmaya göre hangisi önerilir?
// Doğruluk sayıları gerçek uçuş kıyaslamasından (bench/results.json) gelir; cihaz süreleri kaba tahmindir.
import type { AlgoId, Metrics } from '../lab/types';
import { partById, SLOTS } from '../data/hardware';
import { badge, judge, PHOTO_INTERVAL_MS, Verdict } from '../data/verdict';
import { esc, fmt } from '../ui/dom';
import type { HwState } from '../state';

type Grade = 'rtk' | 'cift' | 'siradan';
const SC: Record<Grade, [string, string]> = {
  rtk: ['gercek-960', 'gercek-960-fuse'], cift: ['gercek-960-cift', 'gercek-960-cift-fuse'], siradan: ['gercek-960-gnss', 'gercek-960-gnss-fuse'],
};
const GRADE_NAME: Record<Grade, string> = { rtk: 'RTK GPS', cift: 'çift frekanslı GPS', siradan: 'sıradan GPS' };

interface Method { name: string; algo: AlgoId; from: 'base' | 'fuse' | 'nogps'; kind: 'yok' | 'cpu' | 'dl'; post?: boolean }
const WITH_GPS: Method[] = [
  { name: 'Yalnız GPS (fotoğraf eşleştirme yok)', algo: 'gnss_imu', from: 'base', kind: 'yok' },
  { name: 'GPS + ORB', algo: 'fusion', from: 'base', kind: 'cpu' },
  { name: 'GPS + AKAZE', algo: 'akaze', from: 'fuse', kind: 'cpu' },
  { name: 'GPS + optik akış', algo: 'lk', from: 'fuse', kind: 'cpu' },
  { name: 'GPS + SuperPoint + LightGlue', algo: 'sp_lg', from: 'fuse', kind: 'dl' },
  { name: 'Toplu hizalama (uçuştan sonra)', algo: 'toplu', from: 'base', kind: 'cpu', post: true },
];
const NO_GPS: Method[] = [
  { name: 'ORB (GPS\'siz)', algo: 'orb', from: 'nogps', kind: 'cpu' },
  { name: 'AKAZE (GPS\'siz)', algo: 'akaze', from: 'nogps', kind: 'cpu' },
  { name: 'Optik akış (GPS\'siz)', algo: 'lk', from: 'nogps', kind: 'cpu' },
  { name: 'SuperPoint + LightGlue (GPS\'siz)', algo: 'sp_lg', from: 'nogps', kind: 'dl' },
];

/** Tarayıcıda (CI, x86, 4 iş parçacığı) ölçülen süreye çarpan. ÖLÇÜLMEDİ: genel kıyaslamalara dayanan kaba tahmin. */
const DEVICE: Record<string, { name: string; onboard: boolean; cpu: number; dl: number; dlNote: string }> = {
  yer: { name: 'yer istasyonu dizüstü', onboard: false, cpu: 0.7, dl: 1, dlNote: '' },
  pi5: { name: 'Raspberry Pi 5', onboard: true, cpu: 1.5, dl: 4, dlNote: 'Pi 5\'te GPU yok; derin öğrenme işlemcide çok yavaş' },
  orin_nano_s: { name: 'Jetson Orin Nano Super', onboard: true, cpu: 1.3, dl: 0.1, dlNote: 'GPU (TensorRT) ile' },
  orin_nx16: { name: 'Jetson Orin NX 16 GB', onboard: true, cpu: 1.0, dl: 0.06, dlNote: 'GPU (TensorRT) ile' },
};

type Goal = 'suas' | 'teknofest' | 'suru';
const GOALS: { id: Goal; name: string; metric: string; why: string }[] = [
  { id: 'suas', name: 'SUAS 2027: alan haritası', metric: 'Dikiş hatası', why: 'Hakem haritanın dikişsiz ve eksiksiz olmasına bakıyor. Harita 45 dakikalık görev süresi içinde teslim edildiği için uçuştan sonra işlemek serbest.' },
  { id: 'teknofest', name: 'TEKNOFEST: hedef bulma + yük', metric: 'Hedef konum hatası', why: 'TEKNOFEST\'te haritalama görevi yok. Hedef, görüldüğü tek fotoğraftan ve o anki GPS ile kamera açısından konumlanıyor; aynı uçuşta yük bırakılıyor. Yüksüz ağırlık puanı etkilediği için haritalamaya özel parçalar uçaktan çıkarılabilir.' },
  { id: 'suru', name: 'Sürü İHA: GPS kesilirse', metric: '100 m\'de sapma (GPS\'siz)', why: 'Şartname GPS\'in güvenilmez olabileceğini söylüyor. GPS yokken konumu fotoğraflardan canlı takip etmek gerekir.' },
];

interface Row { scenario: string; algo: AlgoId; metrics: Metrics }
let bundle: Promise<Row[] | null> | null = null;
const load = () => (bundle ??= fetch('bench/results.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((b) => b?.results ?? null).catch(() => null));

export function advisorCard(): string {
  return `<section class="card" id="adv"><h2>Bu donanımla hangi yöntem?</h2>
    <p class="muted">Yukarıda seçtiğiniz GPS ve işlem bilgisayarına göre: hangi yöntem uçakta canlı çalışır, hangisi ancak uçuştan sonra, ve gerçek uçuş verisinde ne kadar iyi sonuç verdi. Önce hedefi seçin.</p>
    <div class="seg" id="advGoal">${GOALS.map((g, i) => `<button data-g="${g.id}" class="${i ? '' : 'on'}">${esc(g.name)}</button>`).join('')}</div>
    <p class="small" id="advWhy"></p>
    <div id="advOut"><p class="muted small">Sonuçlar yükleniyor…</p></div></section>`;
}

export function bindAdvisor(root: HTMLElement, getState: () => HwState): () => void {
  let goal: Goal = 'suas';
  const host = root.querySelector('#advOut') as HTMLElement;
  const render = async () => {
    const rows = await load();
    const G = GOALS.find((g) => g.id === goal)!;
    (root.querySelector('#advWhy') as HTMLElement).textContent = G.why;
    root.querySelectorAll<HTMLButtonElement>('#advGoal button').forEach((b) => b.classList.toggle('on', b.dataset.g === goal));
    if (!rows) { host.innerHTML = '<p class="small muted">Kıyaslama sonuçları bulunamadı (yerelde: npm run build && npm run bench).</p>'; return; }
    const st = getState();
    const gnss = partById(st.parts.gnss)!, pc = partById(st.parts.bilgisayar)!;
    const grade: Grade = gnss.grade ?? 'siradan';
    const dev = DEVICE[pc.id] ?? DEVICE.yer;
    const M = (sc: string, a: AlgoId) => rows.find((r: Row) => r.scenario === sc && r.algo === a)?.metrics;
    if (goal === 'teknofest') { host.innerHTML = teknofest(st, grade, M); return; }
    const methods = goal === 'suru' ? NO_GPS : WITH_GPS;
    const list = methods.map((m) => {
      const sc = m.from === 'nogps' ? 'gercek-960' : SC[grade][m.from === 'base' ? 0 : 1];
      const met = M(sc, m.algo);
      const value = !met ? NaN : goal === 'suas' ? met.seamErr ?? NaN : goal === 'teknofest' ? met.relErr ?? NaN : met.driftPer100 ?? NaN;
      const v: Verdict | null = goal === 'suas' ? judge('seam', value) : goal === 'teknofest' ? judge('mapErr', value) : judge('drift', value);
      const factor = m.kind === 'dl' ? dev.dl : dev.cpu;
      const ms = met ? (m.kind === 'yok' ? 0 : met.msPerFrame * factor) : NaN;
      const total = met ? ms * met.frames : NaN;
      // nerede çalışır?
      let where: string; let ok: boolean;
      const live = dev.onboard && ms <= PHOTO_INTERVAL_MS;
      if (m.post) { where = `Uçuştan sonra, yer istasyonunda (~${fmt(met ? met.msPerFrame * DEVICE.yer.cpu * met.frames / 60000 : NaN, 1)} dk)`; ok = goal === 'suas'; }
      else if (m.kind === 'yok') { where = 'Her yerde (hesap yok)'; ok = true; }
      else if (live) { where = `Uçakta canlı (~${ms < 1000 ? `${fmt(ms, 0)} ms` : `${fmt(ms / 1000, 1)} sn`}/foto)`; ok = true; }
      else if (!dev.onboard) { where = 'Uçakta bilgisayar yok; yalnız uçuştan sonra'; ok = goal === 'suas'; }
      else { where = `Uçakta yetişmez (~${fmt(ms / 1000, 1)} sn/foto)${m.kind === 'dl' && dev.dlNote ? `; ${dev.dlNote}` : ''}`; ok = goal === 'suas'; }
      if (goal === 'suas' && !m.post && !live && m.kind !== 'yok') where += `; uçuştan sonra ~${fmt(met ? met.msPerFrame * (m.kind === 'dl' ? DEVICE.yer.dl : DEVICE.yer.cpu) * met.frames / 60000 : NaN, 1)} dk`;
      return { m, value, v, ok, where, total: m.kind === 'yok' ? 0 : total };
    });
    const feasible = list.filter((x) => x.ok && Number.isFinite(x.value)).sort((a, b) => a.value - b.value);
    // neredeyse aynı sonuç verenlerden (%5 içinde) en hafif olanı öner
    const best = feasible.length ? feasible.filter((x) => x.value <= feasible[0].value * 1.05).sort((a, b) => a.total - b.total)[0] : undefined;
    const fmtV = (x: number) => (goal === 'suru' ? `${fmt(x, 0)} m` : `${fmt(x, 2)} m`);
    const warn: string[] = [];
    // daha iyi GPS ile ne olurdu?
    if (goal !== 'suru' && best) {
      const better = (['cift', 'rtk'] as Grade[]).filter((g) => g !== grade && (grade === 'siradan' || g === 'rtk')).map((g) => {
        const vals = methods.filter((m) => m.post ? goal === 'suas' : m.kind === 'yok' || dev.onboard).map((m) => { const met = M(SC[g][m.from === 'base' ? 0 : 1], m.algo); return met ? (goal === 'suas' ? met.seamErr : met.relErr) ?? NaN : NaN; }).filter(Number.isFinite);
        return { g, v: Math.min(...vals) };
      }).filter((x) => Number.isFinite(x.v) && x.v < best.value * 0.85);
      if (better.length) warn.push(`Daha iyisi için GPS'i değiştirin: ${better.map((x) => `${GRADE_NAME[x.g]} ile en iyi ${fmtV(x.v)}`).join(', ')}.`);
    }
    if (grade === 'rtk') warn.push('RTK için sahada baz istasyonu (veya internetten düzeltme) gerekir. TEKNOFEST\'te kurulum + hazırlık 8\'er dakika; SUAS\'ta her şey 45 dakikanın içinde. Baz kurulmazsa alıcı "çift frekanslı GPS" gibi davranır; o satıra bakın.');
    if (goal !== 'suas' && !dev.onboard) warn.push('Bu hedef için uçakta işlem bilgisayarı gerekir (canlı çalışmalı). İşlem bilgisayarı olarak Pi 5 veya Jetson seçin.');
    if (goal === 'suru') warn.push('GPS\'siz sonuçlar GPS türünden bağımsız. Sapma kısa kesintiler içindir; uzun kesintide hiçbir yöntem GPS\'in yerini tutmuyor.');
    host.innerHTML = `
      <p>${best ? `<b>Önerilen:</b> ${esc(best.m.name)} · ${G.metric.toLowerCase()} ${fmtV(best.value)} ${badge(best.v)}` : '<b>Bu donanımla bu hedefe uygun yöntem yok.</b>'}
        <span class="small muted">(${esc(GRADE_NAME[grade])}, ${esc(dev.name)})</span></p>
      <div class="tablewrap"><table class="metrics results"><thead><tr><th>Yöntem</th><th>${esc(G.metric)}<small>m, düşük iyi</small></th><th>Nerede çalışır</th><th>Bu hedefe uygun mu</th></tr></thead><tbody>
      ${list.map((x) => `<tr class="${x === best ? 'best' : ''}"><td>${esc(x.m.name)}</td>
        <td class="num ${Number.isFinite(x.value) ? `v-${x.v?.level}` : 'muted'}">${Number.isFinite(x.value) ? `${fmtV(x.value)} ${badge(x.v, true)}` : '—'}</td>
        <td class="small">${esc(x.where)}</td>
        <td>${x.ok ? '<span class="badge iyi"><i aria-hidden="true">✓</i>Uygun</span>' : '<span class="badge kotu"><i aria-hidden="true">✕</i>Uygun değil</span>'}</td></tr>`).join('')}
      </tbody></table></div>
      ${warn.length ? `<ul class="warns">${warn.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
      <p class="small muted">Doğruluk: gerçek uçuş verisi (166 fotoğraf, 960 px, ağaçlık arazi); açık sahada sayılar küçülür. Süreler: tarayıcıda ölçülen süre × cihaz çarpanı. Cihaz çarpanları ölçülmedi, kaba tahmin; Jetson'da derin öğrenme TensorRT ile varsayıldı. Drone 2 sn'de bir fotoğraf çekiyor; bundan hızlı olan uçakta canlı yetişir.</p>`;
  };
  root.querySelectorAll<HTMLButtonElement>('#advGoal button').forEach((b) => b.addEventListener('click', () => { goal = b.dataset.g as Goal; render(); }));
  return () => { render(); };
}

/** TEKNOFEST: haritalama yok; tek fotoğraftan hedef konumu ve uçaktan çıkarılabilecek haritalama parçaları. */
function teknofest(st: HwState, grade: Grade, M: (sc: string, a: AlgoId) => Metrics | undefined): string {
  const one = M(SC[grade][0], 'gnss_imu');
  const rel = one?.relErr ?? NaN, abs = one?.gcpErr ?? NaN;
  // TEKNOFEST puanı 10 m (döner kanat) yarıçapta: hata bunun üçte birinden küçükse rahat, yarıçaptan küçükse sınırda
  const v: Verdict | null = !Number.isFinite(abs) ? null : abs < 10 / 3 ? { level: 'iyi', text: '10 m puan yarıçapının üçte birinden küçük' } : abs < 10 ? { level: 'orta', text: '10 m yarıçapın içinde ama payı az' } : { level: 'kotu', text: '10 m puan yarıçapından büyük' };
  const part = (sl: string) => partById(st.parts[sl as keyof HwState['parts']])!;
  // haritalama için olup bu görevde gerekmeyen parçalar
  const removable: [string, string, number][] = [];
  const lidar = part('lidar'); if (lidar && lidar.weightG > 0) removable.push([lidar.name, '3B LiDAR yalnızca haritalama/3B için', lidar.weightG]);
  const gnss = part('gnss'); if (grade === 'rtk') removable.push([gnss.name, 'RTK bu görevde fark yaratmıyor; yerine düzeltmesiz çift frekanslı veya sıradan GPS yeter (ağırlık farkı küçük, asıl kazanç: baz istasyonu kurulumu yok)', 0]);
  const gim = part('gimbal');
  const optional: [string, string, number][] = gim && gim.weightG > 30 ? [[gim.name, 'Kamera hep aşağı bakarsa hedefin konumu daha kolay hesaplanır; çıkarılırsa kamera açısı IMU\'dan alınmalı', gim.weightG]] : [];
  const saved = removable.reduce((a, r) => a + r[2], 0);
  const needed = ['kamera', 'bilgisayar', 'gnss', 'fc'].map((sl) => `${esc(SLOTS.find((x) => x.id === sl)!.name)}: ${esc(part(sl).name)}`);
  const pc = part('bilgisayar');
  const warn: string[] = [];
  if (pc.id === 'yer') warn.push('Şartname "yardımcı bilgisayara entegre edilmiş tek bir kamera" diyor: uçakta bir yardımcı bilgisayar (Pi 5 / Jetson) gerekiyor gibi görünüyor.');
  warn.push('RTK hakkında okunabilen şartnamelerde (İHA 2025/2026, Savaşan İHA 2026, Sürü İHA 2025) yazılı bir kural yok. Kullanılacaksa düzeltme verisi şifreli telemetriden geçmeli ve frekanslar bildirilmeli. 2027 şartnamesi çıkınca kontrol edin.');
  return `
    <p><b>Haritalama gerekmiyor.</b> Hedefin konumu tek fotoğraftan: ${esc(GRADE_NAME[grade])} ile ~${fmt(abs, 1)} m ${badge(v)} (toptan kayma çıkarılınca ~${fmt(rel, 1)} m).
      Yük, hedef merkezine döner kanatta 10 m, sabit kanatta 20 m içinde ölçülüyor; hedef ve bırakma aynı GPS ile dakikalar içinde yapıldığı için kaymanın büyük kısmı birbirini götürür.</p>
    <div class="two">
      <div><h3>Uçakta kalmalı</h3><ul class="small">${needed.map((x) => `<li>${x}</li>`).join('')}</ul>
        <p class="small muted">Hedef tespiti (renk/şekil) ORB veya derin öğrenme eşleştirmesi gerektirmez; Pi 5 bile yetişir.</p></div>
      <div><h3>Çıkarılabilir (haritalama için)</h3>${removable.length ? `<ul class="small">${removable.map(([n, why, g]) => `<li><b>${esc(n)}</b>${g ? ` (−${fmt(g, 0)} g)` : ''}: ${esc(why)}</li>`).join('')}</ul>` : '<p class="small muted">Seçili yapılandırmada haritalamaya özel parça yok.</p>'}
        ${optional.length ? `<p class="small"><b>İsteğe bağlı:</b> ${optional.map(([n, why, g]) => `${esc(n)} (−${fmt(g, 0)} g): ${esc(why)}`).join('; ')}</p>` : ''}
        ${saved ? `<p class="small"><b>Kazanç:</b> ~${fmt(saved, 0)} g daha hafif (yüksüz ağırlık puanı).</p>` : ''}</div>
    </div>
    <ul class="warns">${warn.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
    <p class="small muted">Hata: gerçek uçuş verisinde fotoğraf eşleştirmesi olmadan, yalnız GPS ve kamera açısıyla (166 fotoğraf). Açık sahada ve düşük irtifada daha küçük olur.</p>`;
}
