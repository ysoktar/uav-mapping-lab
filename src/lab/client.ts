// Worker'ı tekil olarak yöneten istemci.
import type { FromWorker, ToWorker } from './types';
import WorkerCtor from './worker?worker';

let worker: Worker | null = null;
let ready: Promise<string> | null = null;
const listeners = new Set<(m: FromWorker) => void>();

export function getEngine(): Promise<string> {
  if (ready) return ready;
  worker = new WorkerCtor();
  worker.onmessage = (e: MessageEvent<FromWorker>) => listeners.forEach((l) => l(e.data));
  ready = new Promise((res, rej) => {
    const l = (m: FromWorker) => {
      if (m.type === 'ready') { listeners.delete(l); res(m.version + ' (WASM)'); }
      if (m.type === 'error') { listeners.delete(l); rej(new Error(m.message)); }
    };
    listeners.add(l);
  });
  const url = new URL('vendor/opencv.js', document.baseURI).href;
  send({ type: 'init', opencvUrl: url });
  return ready;
}

export function send(m: ToWorker, transfer: Transferable[] = []) { worker!.postMessage(m, transfer); }
export function listen(l: (m: FromWorker) => void) { listeners.add(l); return () => listeners.delete(l); }
