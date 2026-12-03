// Büyük çalışma zamanı dosyaları depoya eklenmez; build öncesi public/ altına kopyalanır / indirilir.
// - opencv.js (~10 MB, WASM gömülü): npm paketinden
// - onnxruntime-web (WASM): npm paketinden
// - Derin öğrenme modelleri (ONNX, ~100 MB): LightGlue-ONNX sürümlerinden indirilir (bkz. MODELS)
import { copyFileSync, mkdirSync, existsSync, statSync, writeFileSync } from 'node:fs';

const copy = (src, dst) => { if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) copyFileSync(src, dst); };
mkdirSync('public/vendor/ort', { recursive: true });
copy('node_modules/@techstark/opencv-js/dist/opencv.js', 'public/vendor/opencv.js');
for (const f of ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copy(`node_modules/onnxruntime-web/dist/${f}`, `public/vendor/ort/${f}`);
console.log('opencv.js, onnxruntime-web -> public/vendor');

// fabio-sim/LightGlue-ONNX v0.1.0 (Apache-2.0 dışa aktarım). Ağırlık lisansları:
// LightGlue ve DISK Apache-2.0; SuperPoint Magic Leap lisansı (yalnızca ticari olmayan kullanım).
const BASE = 'https://github.com/fabio-sim/LightGlue-ONNX/releases/download/v0.1.0/';
const MODELS = ['superpoint.onnx', 'superpoint_lightglue.onnx', 'disk.onnx', 'disk_lightglue.onnx'];
mkdirSync('public/models', { recursive: true });
for (const f of MODELS) {
  const dst = `public/models/${f}`;
  if (existsSync(dst) && statSync(dst).size > 1e6) continue;
  if (process.env.SKIP_MODELS) { console.log('model atlandı:', f); continue; }
  const r = await fetch(BASE + f);
  if (!r.ok) throw new Error(`${f} indirilemedi: ${r.status}`);
  writeFileSync(dst, Buffer.from(await r.arrayBuffer()));
  console.log('model indirildi:', f);
}
