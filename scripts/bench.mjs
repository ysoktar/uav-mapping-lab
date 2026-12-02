// Artımlı kıyaslama: her (senaryo, algoritma) çifti için girdi özeti hesaplanır.
// Özet değişmediyse önceki sonuç (bench/results/) yeniden kullanılır; yalnızca değişenler çalıştırılır.
// Girdi özeti = deney motoru kaynakları + OpenCV sürümü + senaryo yapılandırması + algoritma.
// Kullanım: npm run build && npm run bench -- [--force] [--only=senaryo-id]
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, appendFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const ROOT = process.cwd();
const OUT = join(ROOT, 'bench/results');
const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.find((a) => a.startsWith('--only='))?.slice(7);

// Sonucu etkileyen dosyalar. Sayfa/arayüz değişiklikleri kıyaslamayı yeniden tetiklemez.
const ENGINE_INPUTS = ['src/sim', 'src/lab/worker.ts', 'src/lab/types.ts', 'scripts/bench.mjs', 'public/data/helenenschacht/meta.json'];
const walk = (p) => statSync(p).isDirectory() ? readdirSync(p).sort().flatMap((f) => walk(join(p, f))) : [p];
const engineHash = (() => {
  const h = createHash('sha256');
  for (const f of ENGINE_INPUTS.flatMap((p) => walk(join(ROOT, p)))) { h.update(relative(ROOT, f)); h.update(readFileSync(f)); }
  h.update(JSON.parse(readFileSync('node_modules/@techstark/opencv-js/package.json', 'utf8')).version);
  return h.digest('hex').slice(0, 16);
})();

const spec = JSON.parse(readFileSync('bench/scenarios.json', 'utf8'));
mkdirSync(OUT, { recursive: true });
const jobs = [];
for (const sc of spec.scenarios) {
  if (only && !only.split(',').includes(sc.id)) continue;
  for (const algo of sc.algos ?? spec.algos) {
    const inputHash = createHash('sha256').update(engineHash).update(JSON.stringify(sc.config)).update(algo).digest('hex').slice(0, 16);
    const file = join(OUT, `${sc.id}__${algo}.json`);
    let prev = null;
    try { prev = JSON.parse(readFileSync(file, 'utf8')); } catch { /* yok */ }
    const fresh = !force && prev?.inputHash === inputHash;
    jobs.push({ sc, algo, inputHash, file, fresh });
  }
}
const todo = jobs.filter((j) => !j.fresh);
console.log(`motor özeti ${engineHash}: ${jobs.length} deney, ${jobs.length - todo.length} önbellekten, ${todo.length} çalıştırılacak`);

if (todo.length) {
  const { chromium } = await import('playwright');
  // dist/ için minimal statik sunucu (vite gerektirmez)
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
  const server = createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const p = join(ROOT, 'dist', u.endsWith('/') ? u + 'index.html' : u);
    if (!p.startsWith(join(ROOT, 'dist')) || !existsSync(p)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('sayfa hatası:', e.message));
    await page.goto(`http://127.0.0.1:${port}/#/`);
    await page.waitForFunction(() => 'umlBench' in window, null, { timeout: 60000 });
    // aynı senaryodaki algoritmaları tek çağrıda çalıştır (arazi bir kez üretilir)
    const byScenario = new Map();
    for (const j of todo) { if (!byScenario.has(j.sc.id)) byScenario.set(j.sc.id, []); byScenario.get(j.sc.id).push(j); }
    for (const [id, list] of byScenario) {
      const t0 = Date.now();
      const res = await page.evaluate(([cfg, algos]) => window.umlBench(cfg, algos), [list[0].sc.config, list.map((j) => j.algo)]);
      for (const j of list) {
        const r = res.find((x) => x.algo === j.algo);
        writeFileSync(j.file, JSON.stringify({ scenario: id, label: j.sc.label, algo: j.algo, inputHash: j.inputHash, engineHash, engine: r.engine,
          config: j.sc.config, createdAt: new Date().toISOString(), runner: process.env.GITHUB_ACTIONS ? 'github-actions' : 'yerel',
          metrics: r.metrics, group: j.sc.group ?? 'sim', errPerFrame: r.perFrame.map((p) => Number.isFinite(p.err) ? +p.err.toFixed(3) : null) }, null, 1));
      }
      console.log(`  ${id}: ${list.map((j) => j.algo).join(', ')} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    }
    await browser.close();
  } finally { server.close(); }
}

// Birleşik sonuç dosyası: sitede "CI sonuçları" olarak gösterilir.
const all = jobs.map((j) => JSON.parse(readFileSync(j.file, 'utf8')));
const bundle = { format: 'uav-mapping-lab/bench', engineHash, generatedAt: new Date().toISOString(), commit: process.env.GITHUB_SHA ?? null,
  scenarios: spec.scenarios.map(({ id, label, config, group }) => ({ id, label, config, group: group ?? 'sim' })), results: all };
if (existsSync('dist')) { mkdirSync('dist/bench', { recursive: true }); writeFileSync('dist/bench/results.json', JSON.stringify(bundle)); }
writeFileSync('bench/results.json', JSON.stringify(bundle, null, 1));

// GitHub iş özeti (Markdown tablo)
const f = (v, d = 2, s = 1) => (v == null || !Number.isFinite(v) ? '—' : (v * s).toFixed(d));
let md = `### Haritalama kıyaslaması\n\nMotor özeti \`${engineHash}\` · ${jobs.length - todo.length} önbellekten, ${todo.length} yeniden çalıştırıldı\n\n`;
md += '| Senaryo | Yöntem | GCP hatası (m) | Eşleşme (%) | Adım hatası (m) | Sapma/100 m | RMSE (m) | Son sapma (m) | IoU (%) | Eşl. doğruluğu (%) | Takip kaybı | ms/kare | |\n|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|\n';
for (const j of jobs) {
  const r = all.find((x) => x.scenario === j.sc.id && x.algo === j.algo);
  const m = r.metrics;
  md += `| ${j.sc.id} | ${j.algo} | ${f(m.gcpErr)} | ${f(m.matchRate, 0, 100)} | ${f(m.stepErr)} | ${f(m.driftPer100, 1)} | ${f(m.rmseH)} | ${f(m.finalDrift)} | ${f(m.iou, 1, 100)} | ${f(m.matchPrecision, 1, 100)} | ${m.failures} | ${f(m.msPerFrame, 1)} | ${j.fresh ? 'önbellek' : 'yeni'} |\n`;
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
else console.log(md);


