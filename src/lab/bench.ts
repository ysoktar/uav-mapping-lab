// Otomasyon (CI) için programatik deney çalıştırıcı. window.umlBench olarak açılır.
import type { SimConfig } from '../sim/flight';
import { defaultConfig } from '../sim/flight';
import { getEngine, listen, send } from './client';
import { defaultReal } from './types';
import type { AlgoId, FromWorker, Metrics, PerFrame, RealConfig, RunResult } from './types';

export interface BenchVisual { image: string; w: number; h: number; truthPath: [number, number][]; estPath: [number, number][]; gcp: NonNullable<RunResult['gcp']> }
export interface BenchOut { algo: AlgoId; metrics: Metrics; perFrame: PerFrame[]; engine: string; visual?: BenchVisual }

/** Mozaiği saydam WebP olarak kodlar (Karşılaştırma sayfasında gösterilir). */
function visualOf(r: RunResult): BenchVisual {
  // boş (saydam) kenarları kırp
  const { width: W, height: H, data } = r.mosaic;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const pad = 8; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
  c.getContext('2d')!.putImageData(r.mosaic, -x0, -y0);
  const rd = (p: [number, number][]) => p.map(([x, y]) => [Math.round((x - x0) * 10) / 10, Math.round((y - y0) * 10) / 10] as [number, number]);
  return { image: c.toDataURL('image/webp', 0.8), w: c.width, h: c.height, truthPath: rd(r.truthPath), estPath: rd(r.estPath), gcp: (r.gcp ?? []).map((g) => ({ ...g, err: Math.round(g.err * 1000) / 1000, est: rd([g.est])[0], truth: rd([g.truth])[0] })) };
}

/** partial içinde `dataset` varsa gerçek uçuş verisi, yoksa simülasyon çalıştırılır. */
export async function runBench(partial: Partial<SimConfig> | Partial<RealConfig>, algos: AlgoId[], withVisual = false): Promise<BenchOut[]> {
  const engine = await getEngine();
  return new Promise((res, rej) => {
    const out: BenchOut[] = [];
    const off = listen((m: FromWorker) => {
      if (m.type === 'result') out.push({ algo: m.result.algo, metrics: m.result.metrics, perFrame: m.result.perFrame, engine, visual: withVisual ? visualOf(m.result) : undefined });
      else if (m.type === 'done') { off(); res(out); }
      else if (m.type === 'error') { off(); rej(new Error(m.message)); }
    });
    if ('dataset' in partial) send({ type: 'runReal', config: { ...defaultReal, ...partial }, algos, baseUrl: new URL(`data/${partial.dataset}/`, document.baseURI).href });
    else send({ type: 'run', config: { ...defaultConfig, ...(partial as Partial<SimConfig>) }, algos, vizPair: 1 });
  });
}
