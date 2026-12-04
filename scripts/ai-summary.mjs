// Yapay zekâ araçları için ölçüm özeti: dist/bench/results.json + dist/ai/catalog.json → dist/ai/results.md ve dist/ai/summary.json.
// CI kıyaslamadan sonra çalıştırır (ci.yml); elle: node scripts/ai-summary.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export function writeAiSummary(dist = 'dist') {
  const rp = `${dist}/bench/results.json`, cp = `${dist}/ai/catalog.json`;
  if (!existsSync(rp) || !existsSync(cp)) return false;
  const bundle = JSON.parse(readFileSync(rp, 'utf8'));
  const cat = JSON.parse(readFileSync(cp, 'utf8'));
  const get = (sc, a) => bundle.results.find((r) => r.scenario === sc && r.algo === a)?.metrics;
  const num = (v, d = 2) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
  const f = (v, d = 2) => { const n = num(v, d); return n == null ? '—' : String(n); };

  const rows = [];
  for (const g of cat.gpsGrades) for (const m of cat.methods) {
    const met = get(g.scenarios[m.scenarioKey], m.algo);
    if (!met) continue;
    rows.push({ gps: g.id, gpsName: g.name, method: m.algo, methodName: m.name, runs: m.runs,
      seamErr: num(met.seamErr), gcpErr: num(met.gcpErr), relErr: num(met.relErr), msPerFrame: num(met.msPerFrame, 0), frames: met.frames });
  }
  const nogps = ['orb', 'akaze', 'lk', 'sp_lg'].map((a) => ({ method: a, driftPer100: num(get('gercek-960', a)?.driftPer100, 1) })).filter((x) => x.driftPer100 != null);
  const best = {};
  for (const g of cat.gpsGrades) {
    const c = rows.filter((r) => r.gps === g.id && r.seamErr != null).sort((a, b) => a.seamErr - b.seamErr)[0];
    if (c) best[g.id] = { method: c.method, methodName: c.methodName, seamErr: c.seamErr };
  }
  const summary = { generatedAt: bundle.generatedAt, commit: bundle.commit, dataset: 'OpenDroneMap helenenschacht, 166 nadir fotoğraf, 960 px, ağaçlık arazi',
    primaryMetric: 'seamErr (m, düşük iyi)', bestPerGps: best, rows, gpsDeniedDriftPer100m: nogps };
  writeFileSync(`${dist}/ai/summary.json`, JSON.stringify(summary, null, 1));

  let md = `# UAV Mapping Lab: ölçüm tablosu\n\nSUAS 2027 alan haritası için. Veri: ${summary.dataset}. Üretim: ${bundle.generatedAt}${bundle.commit ? ` (${bundle.commit.slice(0, 7)})` : ''}.\n\n`;
  md += 'Ana ölçüt dikiş hatası (m, düşük iyi; <0,5 iyi, 0,5–1,5 orta, >1,5 kötü). Kayma ve şekil hatası arazi kontrol noktalarından; yarışmada puanlanmıyor. Süre tarayıcıda, fotoğraf başına.\n\n';
  md += '## En iyi yöntem, GPS türüne göre\n\n| GPS | Yöntem | Dikiş (m) |\n|---|---|---:|\n';
  for (const g of cat.gpsGrades) if (best[g.id]) md += `| ${g.name} | ${best[g.id].methodName} | ${f(best[g.id].seamErr)} |\n`;
  md += '\n## Bütün kombinasyonlar\n\n| GPS | Yöntem | Ne zaman çalışır | Dikiş (m) | Kayma (m) | Şekil (m) | ms/foto |\n|---|---|---|---:|---:|---:|---:|\n';
  for (const r of rows) md += `| ${r.gpsName} | ${r.methodName} | ${r.runs} | ${f(r.seamErr)} | ${f(r.gcpErr)} | ${f(r.relErr)} | ${f(r.msPerFrame, 0)} |\n`;
  if (nogps.length) { md += "\n## GPS'siz (yalnız fotoğraf), 100 m'de biriken hata\n\n| Yöntem | Sapma (m) |\n|---|---:|\n"; for (const x of nogps) md += `| ${x.method} | ${f(x.driftPer100, 1)} |\n`; }
  md += '\nParçalar, paketler ve kurallar: [catalog.json](catalog.json). Ham sonuçlar: [../bench/results.json](../bench/results.json).\n';
  writeFileSync(`${dist}/ai/results.md`, md);
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(writeAiSummary() ? 'ai özeti yazıldı' : 'dist/bench/results.json veya dist/ai/catalog.json yok');
