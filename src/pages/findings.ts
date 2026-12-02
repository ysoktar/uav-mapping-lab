import { ALGOS, AlgoId, Metrics } from '../lab/types';
import { ALGO_COLOR } from '../ui/charts';
import { esc, fmt } from '../ui/dom';

interface Row { scenario: string; algo: AlgoId; metrics: Metrics }
interface Bundle { generatedAt: string; commit: string | null; scenarios: { id: string; label: string }[]; results: Row[] }

const name = (a: string) => ALGOS.find((x) => x.id === a)?.name ?? a;

export async function renderFindings(root: HTMLElement) {
  root.innerHTML = `
  <section class="intro">
    <h1>Haritalama için hangi donanım gerekli?</h1>
    <p>Aynı uçuşu farklı koşullarda (gimbal var/yok, titreşim, zemin dokusu, GNSS kalitesi) tekrarlayıp
    haritanın gerçek konumdan ne kadar saptığını ölçüyoruz. Uçuş sentetik olduğu için her karenin gerçek konumu biliniyor.</p>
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
  const algos = ALGOS.map((a) => a.id).filter((a) => b.results.some((r) => r.algo === a));

  body.innerHTML = `
  <section class="card">
    <h2>Öne çıkanlar</h2>
    <ul class="findings">${insights(get).map((s) => `<li>${s}</li>`).join('')}</ul>
  </section>
  <section class="card">
    <h2>Konum hatası (m)</h2>
    <p class="small muted">Haritadaki her karenin gerçek konumundan ortalama sapması (RMSE). Düşük daha iyi. Satırdaki en iyi değer kalın.</p>
    <div class="tablewrap"><table class="metrics results">
      <thead><tr><th>Koşul</th>${algos.map((a) => `<th><i class="sw" style="background:${ALGO_COLOR[a]}"></i>${esc(name(a))}</th>`).join('')}</tr></thead>
      <tbody>${b.scenarios.map((s) => {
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
    <p class="small muted">"Kayıp": eşleştirmenin başarısız olduğu kare sayısı (uçuş başına ${b.results[0]?.metrics.frames ?? '—'} kare). O karelerde konum GNSS'ten alındı.
    Tablo, deney kodu her değiştiğinde GitHub Actions tarafından yeniden üretilir · ${new Date(b.generatedAt).toLocaleDateString('tr-TR')}${b.commit ? ` · ${esc(b.commit.slice(0, 7))}` : ''}</p>
  </section>
  <section class="card">
    <h2>Bu sonuçları nasıl okumalı?</h2>
    <ul>
      <li>Arazi düz kabul ediliyor. Gerçek uçuşta binalar ve yükseklik farkları hataları büyütür; buradaki sayılar alt sınır gibi düşünülmeli.</li>
      <li>Yöntemleri aynı satır içinde karşılaştırın. Farklı satırlar farklı koşullardır.</li>
      <li>Kendi ayarlarınızla denemek için <a href="#/deney">Deney</a>, maliyet için <a href="#/donanim">Donanım</a> sayfasına bakın.</li>
    </ul>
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
