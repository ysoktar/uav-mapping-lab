// Otomasyon (CI) için programatik deney çalıştırıcı. window.umlBench olarak açılır.
import type { SimConfig } from '../sim/flight';
import { defaultConfig } from '../sim/flight';
import { getEngine, listen, send } from './client';
import type { AlgoId, FromWorker, Metrics, PerFrame } from './types';

export interface BenchOut { algo: AlgoId; metrics: Metrics; perFrame: PerFrame[]; engine: string }

export async function runBench(partial: Partial<SimConfig>, algos: AlgoId[]): Promise<BenchOut[]> {
  const engine = await getEngine();
  const config = { ...defaultConfig, ...partial };
  return new Promise((res, rej) => {
    const out: BenchOut[] = [];
    const off = listen((m: FromWorker) => {
      if (m.type === 'result') out.push({ algo: m.result.algo, metrics: m.result.metrics, perFrame: m.result.perFrame, engine });
      else if (m.type === 'done') { off(); res(out); }
      else if (m.type === 'error') { off(); rej(new Error(m.message)); }
    });
    send({ type: 'run', config, algos, vizPair: 1 });
  });
}
