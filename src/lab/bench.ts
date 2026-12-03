// Otomasyon (CI) için programatik deney çalıştırıcı. window.umlBench olarak açılır.
import type { SimConfig } from '../sim/flight';
import { defaultConfig } from '../sim/flight';
import { getEngine, listen, send } from './client';
import { defaultReal } from './types';
import type { AlgoId, FromWorker, Metrics, PerFrame, RealConfig } from './types';

export interface BenchOut { algo: AlgoId; metrics: Metrics; perFrame: PerFrame[]; engine: string }

/** partial içinde `dataset` varsa gerçek uçuş verisi, yoksa simülasyon çalıştırılır. */
export async function runBench(partial: Partial<SimConfig> | Partial<RealConfig>, algos: AlgoId[]): Promise<BenchOut[]> {
  const engine = await getEngine();
  return new Promise((res, rej) => {
    const out: BenchOut[] = [];
    const off = listen((m: FromWorker) => {
      if (m.type === 'result') out.push({ algo: m.result.algo, metrics: m.result.metrics, perFrame: m.result.perFrame, engine });
      else if (m.type === 'done') { off(); res(out); }
      else if (m.type === 'error') { off(); rej(new Error(m.message)); }
    });
    if ('dataset' in partial) send({ type: 'runReal', config: { ...defaultReal, ...partial }, algos, baseUrl: new URL(`data/${partial.dataset}/`, document.baseURI).href });
    else send({ type: 'run', config: { ...defaultConfig, ...(partial as Partial<SimConfig>) }, algos, vizPair: 1 });
  });
}
