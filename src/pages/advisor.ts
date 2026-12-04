// Donanım sayfası, 2. ve 3. adım: seçilen donanımla SUAS haritası için hangi yöntem, ve paketlerin karşılaştırması.
// Doğruluk sayıları gerçek uçuş kıyaslamasından (bench/results.json) gelir; cihaz süreleri kaba tahmindir.
import type { AlgoId, Metrics } from '../lab/types';
import { PACKAGES, partById } from '../data/hardware';
import { badge, judge, PHOTO_INTERVAL_MS } from '../data/verdict';
import { esc, fmt } from '../ui/dom';
import { hwTotals, type HwState } from '../state';

type Grade = 'rtk' | 'cift' | 'siradan';
const GRADES: Grade[] = ['rtk', 'cift', 'siradan'];
const SC: Record<Grade, [string, string]> = {
  rtk: ['gercek-960', 'gercek-960-fuse'], cift: ['gercek-960-cift', 'gercek-960-cift-fuse'], siradan: ['gercek-960-gnss', 'gercek-960-gnss-fuse'],
};
const GRADE_NAME: Record<Grade, string> = { rtk: 'RTK', cift: 'Çift frekanslı', siradan: 'Sıradan' };

interface Method { name: string; algo: AlgoId; from: 'base' | 'fuse'; kind: 'yok' | 'cpu' | 'dl'; post?: boolean }
const METHODS: Method[] = [
  { name: 'Yalnız GPS (fotoğraf eşleştirme yok)', algo: 'gnss_imu', from: 'base', kind: 'yok' },
  { name: 'GPS + ORB', algo: 'fusion', from: 'base', kind: 'cpu' },
  { name: 'GPS + AKAZE', algo: 'akaze', from: 'fuse', kind: 'cpu' },
  { name: 'GPS + optik akış', algo: 'lk', from: 'fuse', kind: 'cpu' },
  { name: 'GPS + SuperPoint + LightGlue', algo: 'sp_lg', from: 'fuse', kind: 'dl' },
  { name: 'Toplu hizalama (uçuştan sonra)', algo: 'toplu', from: 'base', kind: 'cpu', post: true },
];

/** Tarayıcıda (CI, x86, 4 iş parçacığı) ölçülen süreye çarpan. ÖLÇÜLMEDİ: genel kıyaslamalara dayanan kaba tahmin. */
const DEVICE: Record<string, { name: string; onboard: boolean; cpu: number; dl: number }> = {
  yer: { name: 'uçakta bilgisayar yok', onboard: false, cpu: 0.7, dl: 1 },
  pi5: { name: 'Raspberry Pi 5', onboard: true, cpu: 1.5, dl: 4 },
  orin_nano_s: { name: 'Jetson Orin Nano Super', onboard: true, cpu: 1.3, dl: 0.1 },
  orin_nx16: { name: 'Jetson Orin NX 16 GB', onboard: true, cpu: 1.0, dl: 0.06 },
};
const GROUND = DEVICE.yer; // uçuş sonrası yer istasyonu dizüstü

interface Row { scenario: string; algo: AlgoId; metrics: Metrics }
type MF = (sc: string, a: AlgoId) => Metrics | undefined;
let bundle: Promise<Row[] | null> | null = null;
const load = () => (bundle ??= fetch('bench/results.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((b) => b?.results ?? null).catch(() => null));

const seam = (M: MF, g: Grade, m: Method) => M(SC[g][m.from === 'base' ? 0 : 1], m.algo)?.seamErr ?? NaN;
const minutes = (met: Metrics | undefined, m: Method, dev: typeof GROUND) => !met || m.kind === 'yok' ? 0 : met.msPerFrame * (m.kind === 'dl' ? dev.dl : dev.cpu) * met.frames / 60000;
const gradeOf = (parts: HwState['parts']): Grade => partById(parts.gnss)?.grade ?? 'siradan';

/** Bir GPS türü için en iyi yöntem: dikiş hatası en düşük olan; %5 içinde eşitse yer istasyonunda en kısa süren. */
function bestFor(M: MF, g: Grade) {
  const c = METHODS.map((m) => ({ m, v: seam(M, g, m), t: minutes(M(SC[g][m.from === 'base' ? 0 : 1], m.algo), m, GROUND) })).filter((x) => Number.isFinite(x.v)).sort((a, b) => a.v - b.v);
  return c.length ? c.filter((x) => x.v <= c[0].v * 1.05).sort((a, b) => a.t - b.t)[0] : undefined;
}

/** Seçili kameranın 60 m'de yerdeki piksel boyu (cm). */
function gsdCm(parts: HwState['parts'], h = 60) {
  const cam = partById(parts.kamera); if (!cam) return NaN;
  const px = cam.px ?? 1920, fov = cam.sim?.hfov ?? 70;
  return 2 * h * Math.tan(fov * Math.PI / 360) / px * 100;
}

export function advisorCard(): string {
  return `<section class="card" id="adv"><h2>2. Bu donanımla hangi yöntem?</h2>
    <p class="muted">Satırlar fotoğrafların haritaya nasıl birleştirildiği, sütunlar drone'daki GPS. Sayılar gerçek uçuş verisinde ölçülen dikiş hatası: hakemin haritada gördüğü kusur (düşük iyi). Sizin GPS'iniz vurgulu; diğer sütunlar GPS'i değiştirirseniz ne olacağını gösterir.</p>
    <div id="advOut"><p class="muted small">Sonuçlar yükleniyor…</p></div></section>
    <section class="card" id="pkcmp"><h2>3. Paketleri karşılaştır</h2>
    <p class="muted">Her paket kendi en iyi yöntemiyle. Harita yerde, uçuştan sonra işlenebildiği için uçaktaki bilgisayar harita kalitesini değiştirmez; farkı GPS ve kamera yaratır. Ağırlık da önemli: SUAS'ta hafif uçak daha çok puan alıyor.</p>
    <div id="pkOut"></div></section>`;
}

export function bindAdvisor(root: HTMLElement, getState: () => HwState, pick: (id: string) => void): () => void {
  const host = root.querySelector('#advOut') as HTMLElement;
  const pkHost = root.querySelector('#pkOut') as HTMLElement;
  pkHost.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLButtonElement>('button[data-pick]'); if (b) pick(b.dataset.pick!); });
  const render = async () => {
    const rows = await load();
    if (!rows) { host.innerHTML = pkHost.innerHTML = '<p class="small muted">Kıyaslama sonuçları bulunamadı (yerelde: npm run build && npm run bench).</p>'; return; }
    const M: MF = (sc, a) => rows.find((r: Row) => r.scenario === sc && r.algo === a)?.metrics;
    const st = getState();
    const grade = gradeOf(st.parts);
    const pc = partById(st.parts.bilgisayar)!;
    const dev = DEVICE[pc.id] ?? GROUND;
    const best = bestFor(M, grade);
    const cellOf = (g: Grade, m: Method) => { const v = seam(M, g, m); return `<td class="num ${g === grade ? 'sel' : ''} ${Number.isFinite(v) ? `v-${judge('seam', v)?.level}` : 'muted'}">${Number.isFinite(v) ? `${fmt(v, 2)} ${badge(judge('seam', v), true)}` : '—'}</td>`; };
    const where = (m: Method) => {
      const met = M(SC[grade][m.from === 'base' ? 0 : 1], m.algo);
      if (m.kind === 'yok') return 'Hesap yok; iner inmez hazır';
      const msOn = met ? met.msPerFrame * (m.kind === 'dl' ? dev.dl : dev.cpu) : NaN;
      if (!m.post && dev.onboard && msOn <= PHOTO_INTERVAL_MS) return `Uçakta canlı (${esc(dev.name)}); iner inmez hazır`;
      return `Uçuştan sonra yerde ~${fmt(minutes(met, m, GROUND), 1)} dk`;
    };
    // daha iyi GPS ile ne olurdu?
    const better = GRADES.filter((g) => GRADES.indexOf(g) < GRADES.indexOf(grade)).map((g) => ({ g, b: bestFor(M, g) })).filter((x) => x.b && best && x.b.v < best.v * 0.85);
    const notes: string[] = [];
    if (better.length) notes.push(`GPS'i değiştirmek yöntemden daha çok kazandırıyor: ${better.map((x) => `${GRADE_NAME[x.g]} GPS ile en iyi ${fmt(x.b!.v, 2)} m`).join(', ')}.`);
    if (grade === 'rtk') notes.push('RTK için sahada baz istasyonu gerekir ve 45 dakikalık görev süresinin içinde kurulmalı (küçük bir GNSS kartı + anten; Türkiye\'den bavulda götürülür, düzeltme mevcut telemetriden gider). Baz kurulmazsa alıcı "çift frekanslı" sütunu gibi davranır.');
    notes.push(dev.onboard ? `Uçaktaki ${esc(dev.name)} haritayı canlı kurabilir (iner inmez hazır), ama en iyi sonuç yine uçuş sonrası toplu hizalamada.` : 'Uçakta bilgisayar yok: canlı yöntemler de uçuştan sonra yer istasyonunda çalıştırılır. SUAS haritası için bu yeterli.');
    host.innerHTML = `
      <p>${best ? `<b>Önerilen:</b> ${esc(best.m.name)}, dikiş hatası ${fmt(best.v, 2)} m ${badge(judge('seam', best.v))}` : '<b>Sonuç yok.</b>'}
        <span class="small muted">(${esc(GRADE_NAME[grade])} GPS)</span></p>
      <div class="tablewrap"><table class="metrics results matrix"><thead><tr><th>Yöntem</th>${GRADES.map((g) => `<th class="${g === grade ? 'sel' : ''}">${GRADE_NAME[g]} GPS${g === grade ? '<small>sizin seçiminiz</small>' : '<small>m, düşük iyi</small>'}</th>`).join('')}<th>Harita ne zaman hazır</th></tr></thead><tbody>
      ${METHODS.map((m) => `<tr class="${best && m === best.m ? 'best' : ''}"><td>${esc(m.name)}</td>${GRADES.map((g) => cellOf(g, m)).join('')}<td class="small">${where(m)}</td></tr>`).join('')}
      </tbody></table></div>
      <ul class="warns">${notes.map((w) => `<li>${w}</li>`).join('')}</ul>
      <p class="small muted">Gerçek uçuş verisi (166 fotoğraf, 960 px, ağaçlık arazi); açık sahada sayılar küçülür, sıralama büyük ihtimalle aynı kalır. Süreler: tarayıcıda ölçülen süre × cihaz çarpanı (ölçülmedi, kaba tahmin). Görev süresi 45 dakika.</p>`;

    const cur = PACKAGES.find((p) => Object.keys(p.parts).every((k) => p.parts[k as keyof HwState['parts']] === st.parts[k as keyof HwState['parts']]));
    const list = PACKAGES.map((p) => {
      const s2: HwState = { ...st, parts: { ...st.parts, ...p.parts } };
      const g = gradeOf(s2.parts), b = bestFor(M, g), t = hwTotals(s2);
      return { p, g, b, t, gsd: gsdCm(s2.parts) };
    });
    const minW = Math.min(...list.map((x) => x.t.weightG));
    pkHost.innerHTML = `<div class="tablewrap"><table class="metrics results"><thead><tr><th>Paket</th><th>GPS</th><th>En iyi yöntem</th><th>Dikiş hatası<small>m, düşük iyi</small></th><th>Yerde 1 piksel<small>60 m'de</small></th><th>Ağırlık</th><th>Maliyet</th><th></th></tr></thead><tbody>
      ${list.map((x) => `<tr class="${x.p === cur ? 'best' : ''}"><td>${esc(x.p.name)}</td><td>${GRADE_NAME[x.g]}</td><td class="small">${x.b ? esc(x.b.m.name) : '—'}</td>
        <td class="num v-${x.b ? judge('seam', x.b.v)?.level : ''}">${x.b ? `${fmt(x.b.v, 2)} ${badge(judge('seam', x.b.v), true)}` : '—'}</td>
        <td class="num">${fmt(x.gsd, 1)} cm</td><td class="num">${fmt(x.t.weightG, 0)} g${x.t.weightG > minW ? `<small>+${fmt(x.t.weightG - minW, 0)}</small>` : ''}</td>
        <td class="num">${fmt(x.t.costTl[0] / 1000, 0)}–${fmt(x.t.costTl[1] / 1000, 0)} bin TL</td><td>${x.p === cur ? '<span class="small muted">seçili</span>' : `<button class="mini" data-pick="${x.p.id}">Seç</button>`}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="small muted">Dikiş hatası 960 px'lik fotoğraflarla ölçüldü; kameralar arasındaki çözünürlük farkı bu sayıya yansımıyor, "yerde 1 piksel" sütununa bakın. Ağırlık: haritalama yükü (gövde, motor, batarya hariç).</p>`;
  };
  return () => { render(); };
}
