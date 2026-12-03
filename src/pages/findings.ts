import { ALGOS, AlgoId, Metrics } from '../lab/types';
import { ALGO_COLOR } from '../ui/charts';
import { esc, fmt } from '../ui/dom';

interface Row { scenario: string; algo: AlgoId; metrics: Metrics }
interface Bundle { generatedAt: string; commit: string | null; scenarios: { id: string; label: string; group?: string }[]; results: Row[] }

const name = (a: string) => ALGOS.find((x) => x.id === a)?.name ?? a;

export async function renderFindings(root: HTMLElement) {
  root.innerHTML = `
  <section class="intro">
    <h1>Haritalama için hangi donanım gerekli?</h1>
    <p>Gerçek bir drone uçuşunun 176 fotoğrafını farklı yöntem ve donanım varsayımlarıyla haritaya çeviriyoruz,
    sonucu arazide ölçülmüş kontrol noktalarıyla karşılaştırıyoruz. Gerçek verisi olmayan durumlar (gimbalsiz montaj, titreşim, kum zemin) ayrıca simülasyonla deneniyor.</p>
  </section>
  <div id="body"><p class="muted">Yükleniyor…</p></div>`;
  const body = root.querySelector('#body')!;
  let b: Bundle;
  try {
    const r = await fetch('bench/results.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error();
    b = await r.json();
  } catch {
    body.innerHTML = '<section class="card"><p>Sonuç dosyası bulunamadı. Yerelde üretmek için: <code>npm run build && npm run bench</code></p></section>';
    return;
  }
  const get = (sc: string, a: AlgoId) => b.results.find((x) => x.scenario === sc && x.algo === a)?.metrics;
  const real = b.scenarios.filter((s) => s.group === 'gercek');
  const sim = b.scenarios.filter((s) => s.group !== 'gercek');
  const stamp = `GitHub Actions ile üretildi · ${new Date(b.generatedAt).toLocaleDateString('tr-TR')}${b.commit ? ` · ${esc(b.commit.slice(0, 7))}` : ''}`;
  body.innerHTML = (real.length ? realSection(get, real) : '') + simSection(get, sim, b) + `
  <section class="card">
    <h2>Veri ve yöntem</h2>
    <ul class="small">
      <li><b>Gerçek uçuş:</b> <a href="https://github.com/OpenDroneMap/odm_data_helenenschacht" target="_blank" rel="noopener">OpenDroneMap helenenschacht</a> veri seti (GPL-3.0). Autel EVO II Pro RTK, 50 m irtifa, 20 MP fotoğraf, yaklaşık 5,6 m'de bir çekim; çim, ağaç ve yol. Fotoğraflar 960 px'e küçültüldü.</li>
      <li><b>Kontrol noktası hatası:</b> arazide ölçülmüş 5 noktanın 35 fotoğraftaki konumu, yöntemin ürettiği haritada nereye düşüyor? Kamera modelinden bağımsız, en güvenilir ölçüt.</li>
      <li><b>Standart GNSS:</b> uçuşun RTK konumlarına, simülasyondaki gibi zamanla yavaş değişen ~2,5 m hata ve yön açısına ~1,5° hata eklendi.</li>
      <li>Görüntü eşleştirme ardışık iki fotoğraf arasında yapılır (canlı sistemin yapacağı gibi). Uçuş sonrası tam fotogrametri (ör. OpenDroneMap) bütün fotoğrafları birlikte çözdüğü için daha doğrudur; burada ölçülen, uçakta gerçek zamanlı yapılabilecek olandır.</li>
      <li>${stamp}</li>
    </ul>
  </section>`;
}

type Get = (sc: string, a: AlgoId) => Metrics | undefined;
const m1 = (v: number | undefined, d = 1) => `${fmt(v ?? NaN, d)} m`;

function realSection(get: Get, real: Bundle['scenarios']): string {
  const rtk = get('gercek-960', 'gnss_imu'), rtkF = get('gercek-960', 'fusion');
  const std = get('gercek-960-gnss', 'gnss_imu'), stdF = get('gercek-960-gnss', 'fusion');
  const rows: [string, string, Metrics | undefined][] = [
    ['RTK GNSS + gimbal açısı', 'Görüntü eşleştirme yok; her fotoğraf kaydedilen konum ve açıyla yere yansıtıldı.', rtk],
    ['RTK + ORB', 'ORB ile ardışık fotoğraflar eşleştirildi, RTK ile düzeltildi.', rtkF],
    ['Standart GNSS + IMU', 'RTK yerine sıradan GNSS alıcısı varsayımı.', std],
    ['Standart GNSS + ORB', '', stdF],
  ];
  const vis: AlgoId[] = ['orb', 'akaze', 'lk'];
  const imgSc = real.filter((s) => s.id !== 'gercek-960-gnss');
  const o = get('gercek-960', 'orb'), l = get('gercek-960', 'lk'), o2 = get('gercek-240', 'orb'), sy = get('gercek-960-seyrek', 'orb');
  const notes: string[] = [];
  if (rtk && std) notes.push(`<b>En büyük fark RTK'dan geliyor.</b> Hiç görüntü işlemeden, yalnızca RTK konumu ve gimbal açısıyla harita kontrol noktalarında ${m1(rtk.gcpErr, 2)} hatalı; standart GNSS ile ${m1(std.gcpErr)}.`);
  if (std && stdF) notes.push(stdF.gcpErr! < std.gcpErr! * 0.85
    ? `Standart GNSS'e ORB eklemek hatayı ${m1(std.gcpErr)} → ${m1(stdF.gcpErr)} düşürüyor.`
    : `Standart GNSS'e kareler arası ORB eşleştirmesi eklemek pek bir şey değiştirmiyor (${m1(std.gcpErr)} → ${m1(stdF.gcpErr)}). Konum doğruluğu GNSS'e bağlı kalıyor.`);
  if (o) notes.push(`<b>Görüntü tek başına yetmiyor.</b> Yalnızca ardışık fotoğrafları birbirine ekleyerek ilerlemek, bu sahnede (çim + ağaç, 50 m) 100 m yolda ORB ile ~${fmt(o.driftPer100 ?? NaN, 0)} m${l ? `, optik akışla ~${fmt(l.driftPer100 ?? NaN, 0)} m` : ''} sapma biriktiriyor. Ağaçlar düz zemin varsayımını bozuyor.`);
  if (o && o2) notes.push(`<b>Çözünürlük:</b> 960 px yerine 240 px ile ORB ${fmt(o.msPerFrame, 0)} ms yerine ${fmt(o2.msPerFrame, 0)} ms sürüyor; eşleşme oranı benzer (%${fmt((o2.matchRate ?? NaN) * 100, 0)}) ama sapma artıyor.`);
  if (sy) notes.push(`<b>Örtüşme:</b> her 3. fotoğraf kullanıldığında (ardışık örtüşme ~%60) fotoğrafların yalnızca %${fmt((sy.matchRate ?? NaN) * 100, 0)}'i eşleşebildi. Bu irtifada ~%85 örtüşme, yani 5–6 m'de bir fotoğraf gerekiyor.`);
  return `
  <section class="card">
    <h2>Gerçek uçuş: harita ne kadar doğru?</h2>
    <ul class="findings">${notes.map((x) => `<li>${x}</li>`).join('')}</ul>
    <div class="tablewrap"><table class="metrics results">
      <thead><tr><th>Donanım / yöntem</th><th>Kontrol noktalarında hata<small>m, düşük iyi</small></th></tr></thead>
      <tbody>${rows.filter((r) => r[2]).map(([t, d, m]) => `<tr><td>${esc(t)}${d ? `<small class="muted"> · ${esc(d)}</small>` : ''}</td><td class="num">${fmt(m!.gcpErr ?? NaN, 2)}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>
  <section class="card">
    <h2>Gerçek uçuş: görüntü eşleştirme</h2>
    <p class="small muted">Her hücre: 100 m yolda biriken sapma (m) · ardışık fotoğrafların eşleşebilen oranı · tarayıcıda kare başına süre. Eşleşme yoksa konum GNSS'ten alınıp yeniden başlanır.</p>
    <div class="tablewrap"><table class="metrics results">
      <thead><tr><th>Koşul</th>${vis.map((a) => `<th><i class="sw" style="background:${ALGO_COLOR[a]}"></i>${esc(name(a))}</th>`).join('')}</tr></thead>
      <tbody>${imgSc.map((s) => {
        const ms = vis.map((a) => get(s.id, a));
        const ok = (m?: Metrics) => !!m && (m.matchRate ?? 0) >= 0.5 && Number.isFinite(m.driftPer100);
        const best = Math.min(...ms.filter(ok).map((m) => m!.driftPer100!));
        return `<tr><td>${esc(s.label.replace(', RTK', ''))}</td>${ms.map((m) => !m ? '<td></td>' : !ok(m)
          ? `<td class="num muted">eşleşmiyor<small> · %${fmt((m.matchRate ?? 0) * 100, 0)}</small></td>`
          : `<td class="num">${m.driftPer100 === best ? `<b>${fmt(m.driftPer100!, 0)}</b>` : fmt(m.driftPer100!, 0)}<small class="muted"> · %${fmt(m.matchRate! * 100, 0)} · ${fmt(m.msPerFrame, 0)} ms</small></td>`).join('')}</tr>`;
      }).join('')}</tbody>
    </table></div>
    <p class="small">Bu sonuçları kendiniz çalıştırıp haritayı görmek için: <a href="#/deney">Deney → Gerçek uçuş</a>.</p>
  </section>`;
}

function simSection(get: Get, sim: Bundle['scenarios'], b: Bundle): string {
  if (!sim.length) return '';
  const algos = ALGOS.map((a) => a.id).filter((a) => b.results.some((r) => r.algo === a && sim.some((s) => s.id === r.scenario)));
  const frames = b.results.find((r) => sim.some((s) => s.id === r.scenario))?.metrics.frames ?? '—';
  return `
  <section class="card">
    <h2>Simülasyon: gimbal, titreşim, zemin</h2>
    <p class="small muted">Elimizde gerçek verisi olmayan durumlar. Düz, sentetik arazide ${frames} karelik uçuş; her karenin gerçek konumu bilindiği için hata doğrudan ölçülüyor. Gerçek uçuştakinden iyimser sonuçlar verir, durumları birbiriyle karşılaştırmak için kullanın.</p>
    <ul class="findings">${insights(get).map((s) => `<li>${s}</li>`).join('')}</ul>
    <div class="tablewrap"><table class="metrics results">
      <thead><tr><th>Koşul</th>${algos.map((a) => `<th><i class="sw" style="background:${ALGO_COLOR[a]}"></i>${esc(name(a))}</th>`).join('')}</tr></thead>
      <tbody>${sim.map((s) => {
        // karelerin yarısından çoğunda eşleşme bulamayan yöntem fiilen GNSS ile çalışmıştır; en iyi sayılmaz
        const failed = (a: AlgoId) => { const m = get(s.id, a); return !!m && m.failures > m.frames / 2; };
        const vals = algos.map((a) => get(s.id, a)?.rmseH ?? NaN);
        const best = Math.min(...vals.filter((v, i) => Number.isFinite(v) && !failed(algos[i])));
        return `<tr><td>${esc(s.label)}</td>${algos.map((a, i) => {
          const m = get(s.id, a);
          if (failed(a)) return `<td class="num muted">${fmt(vals[i], 1)}<small> · çoğu karede eşleşme yok</small></td>`;
          const lost = m && m.failures > 0 ? `<small class="muted"> · ${m.failures} kayıp</small>` : '';
          return `<td class="num">${vals[i] === best ? `<b>${fmt(vals[i], 1)}</b>` : fmt(vals[i], 1)}${lost}</td>`;
        }).join('')}</tr>`;
      }).join('')}</tbody>
    </table></div>
    <p class="small muted">Konum hatası (m, RMSE). "Kayıp": eşleştirmenin başarısız olduğu kare sayısı; o karelerde konum GNSS'ten alındı.</p>
  </section>`;
}

/** Sonuç dosyasından otomatik üretilen kısa cümleler. Senaryo yoksa ilgili cümle atlanır. */
function insights(get: (sc: string, a: AlgoId) => Metrics | undefined): string[] {
  const out: string[] = [];
  const m = (v: number | undefined, d = 1) => `<b>${fmt(v ?? NaN, d)} m</b>`;
  const g = get('temel-gimbal', 'orb'), s = get('sabit-montaj', 'orb'), t = get('titresim-rs', 'orb');
  if (g && s && t) {
    const gimbalMatters = s.rmseH > g.rmseH * 1.3;
    const vibMatters = t.rmseH > Math.max(g.rmseH, s.rmseH) * 1.3;
    out.push(`<b>Gimbal:</b> ORB'nin hatası gimballe ${m(g.rmseH)}, gimbalsiz ${m(s.rmseH)}, gimbalsiz + titreşim + rolling shutter ile ${m(t.rmseH)}. `
      + (gimbalMatters ? 'Gimbal belirgin fark yaratıyor.' : 'Gimbalin tek başına etkisi küçük; ')
      + (vibMatters ? (gimbalMatters ? ' Titreşim ve rolling shutter ise hatayı daha da artırıyor.' : 'asıl kötüleşme titreşim ve rolling shutter ile geliyor. Gimbal yerine sönümleyici ve global shutter kamera düşünülebilir.') : ''));
  }
  const ga = get('temel-gimbal', 'akaze');
  if (g && ga) out.push(ga.rmseH < g.rmseH
    ? `<b>ORB mu AKAZE mi:</b> AKAZE daha doğru (${m(ga.rmseH)}, ORB ${m(g.rmseH)}) ama daha yavaş (kare başına ${fmt(ga.msPerFrame, 0)} ms, ORB ${fmt(g.msPerFrame, 0)} ms). Uçuş sırasında işlenecekse ORB, uçuş sonrası için AKAZE mantıklı.`
    : `<b>ORB mu AKAZE mi:</b> bu koşulda ORB (${m(g.rmseH)}) AKAZE'den (${m(ga.rmseH)}) kötü değil ve daha hızlı.`);
  const d = get('dusuk-doku', 'orb');
  if (d && d.failures > 0) out.push(`<b>Zemin dokusu:</b> kum/çim gibi düz zeminde ORB ${d.frames} karenin ${d.failures} tanesinde eşleşme bulamadı. Böyle alanlarda görüntü tek başına yetmez, GNSS gerekir.`);
  const n = get('temel-gimbal', 'gnss_imu'), r = get('rtk-gimbal', 'gnss_imu');
  if (n && r && r.rmseH < n.rmseH) out.push(`<b>RTK:</b> görüntü eşleştirme olmadan bile, standart GNSS ile ${m(n.rmseH)} olan hata RTK ve iyi bir IMU ile ${m(r.rmseH)} oluyor. Üzerinde ölçüm yapılacak haritalar için en etkili yükseltme bu.`);
  const l = get('temel-gimbal', 'lk');
  if (l && l.failures > 0) out.push(`<b>Optik akış:</b> dönüşlerde kareler arası açı büyük olduğu için ${l.failures} karede takibi kaybetti. Kullanılacaksa daha yüksek kare hızı gerekir.`);
  return out;
}
