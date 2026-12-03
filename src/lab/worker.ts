/// <reference lib="webworker" />
// Deney motoru: sentetik uçuş kareleri üretir, OpenCV.js (WASM) ile eşleştirme ve
// homografi zinciri çalıştırır, gerçek geometriye göre hataları ölçer.
import { apply, deg, gauss, imagePoints, inv, M3, mapToImage, mul, mulberry32, normalize, Pose } from '../sim/geometry';
import { Flight, frameErrors, MAP_GSD, MAP_H, MAP_W, planFlight, sensorPoses, SimConfig } from '../sim/flight';
import { generateTerrain } from '../sim/terrain';
import type { AlgoId, FromWorker, Metrics, MatchViz, PerFrame, RealConfig, RunResult, ToWorker } from './types';

declare const self: DedicatedWorkerGlobalScope;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cv: any = null;

const post = (m: FromWorker, transfer: Transferable[] = []) => self.postMessage(m, transfer);

let mapKey = '';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let mapLevels: { mat: any; gsd: number }[] = [];

self.onmessage = async (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') await init(msg.opencvUrl);
    else if (msg.type === 'preview') preview(msg.config);
    else if (msg.type === 'run') await runSim(msg.config, msg.algos, msg.vizPair);
    else if (msg.type === 'runReal') await runReal(msg.config, msg.algos, msg.baseUrl);
    else if (msg.type === 'runVideo') await runVideo(msg.frames, msg.algos, msg.nFeatures);
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};

let rootUrl = '';
async function init(url: string) {
  rootUrl = url.replace(/vendor\/opencv\.js.*$/, '');
  importScripts(url);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let g: any = (self as any).cv;
  if (g instanceof Promise) g = await g;
  else if (!g.Mat) await new Promise<void>((r) => { g.onRuntimeInitialized = () => r(); });
  cv = g;
  let version = 'opencv.js';
  try { const bi: string = cv.getBuildInformation(); const m = bi.match(/General configuration for OpenCV ([^\s=]+)/); if (m) version = 'OpenCV ' + m[1]; } catch { /* yok */ }
  post({ type: 'ready', version });
}

function ensureMap(c: SimConfig) {
  const key = c.terrain + ':' + c.seed;
  if (key === mapKey) return;
  mapLevels.forEach((l) => l.mat.delete());
  mapLevels = [];
  const img = generateTerrain(c.terrain, c.seed);
  let m = cv.matFromImageData(img);
  mapLevels.push({ mat: m, gsd: MAP_GSD });
  for (let i = 0; i < 3; i++) {
    const d = new cv.Mat();
    cv.pyrDown(m, d);
    mapLevels.push({ mat: d, gsd: MAP_GSD * 2 ** (i + 1) });
    m = d;
  }
  mapKey = key;
}

function preview(c: SimConfig) {
  ensureMap(c);
  const fl = planFlight(c);
  const lv = mapLevels[2];
  const scale = 1 / 4;
  const map = matToImageData(lv.mat);
  const pts = imagePoints(fl.intr.w, fl.intr.hgt).slice(0, 4);
  const footprints = fl.frames.map((f) => { const g = inv(f.H); return pts.map(([x, y]) => { const [u, v] = apply(g, x, y); return [u * scale, v * scale] as [number, number]; }); });
  const centers = fl.frames.map((f) => [f.pose.x / MAP_GSD * scale, f.pose.y / MAP_GSD * scale] as [number, number]);
  const rng = mulberry32(c.seed + 99);
  const picks = [0, Math.floor(fl.frames.length / 2), fl.frames.length - 1];
  const sample = picks.map((i) => { const r = renderFrame(c, fl, i, rng); const id = matToImageData(r.rgba); r.rgba.delete(); r.gray.delete(); return id; });
  post({ type: 'preview', map, scale, footprints, centers, gsdCm: fl.gsd * 100, frames: fl.frames.length, truncated: fl.truncated, sample });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function matToImageData(m: any): ImageData {
  let rgba = m;
  if (m.channels() !== 4) { rgba = new cv.Mat(); cv.cvtColor(m, rgba, m.channels() === 1 ? cv.COLOR_GRAY2RGBA : cv.COLOR_RGB2RGBA); }
  const out = new ImageData(new Uint8ClampedArray(rgba.data), rgba.cols, rgba.rows);
  if (rgba !== m) rgba.delete();
  return out;
}

/** Kare üretimi: perspektif projeksiyon + (opsiyonel) rolling shutter + hareket bulanıklığı + gürültü. */
function renderFrame(c: SimConfig, fl: Flight, i: number, rnd: () => number) {
  const f = fl.frames[i];
  const { w, hgt } = fl.intr;
  // görüntü GSD'sine en yakın (daha ince) piramit seviyesi: örtüşme bozulmasını azaltır
  let lv = mapLevels[0];
  for (const l of mapLevels) if (l.gsd <= fl.gsd * 0.9) lv = l;
  const s = MAP_GSD / lv.gsd;
  const S: M3 = [1 / s, 0, 0, 0, 1 / s, 0, 0, 0, 1];
  const dsize = new cv.Size(w, hgt);
  const rgba = new cv.Mat();
  const border = new cv.Scalar(110, 110, 110, 255);
  if (!c.rollingShutter) {
    const H = cv.matFromArray(3, 3, cv.CV_64F, mul(f.H, S));
    cv.warpPerspective(lv.mat, rgba, H, dsize, cv.INTER_LINEAR, cv.BORDER_CONSTANT, border);
    H.delete();
  } else {
    // satır satır okuma: 30 ms okuma süresi, 12 bant. Her bant farklı zamandaki pozla oluşturulur.
    rgba.create(hgt, w, cv.CV_8UC4);
    const bands = 12, readout = 0.03;
    const tmp = new cv.Mat();
    for (let b = 0; b < bands; b++) {
      const dt = (b / bands) * readout;
      const p: Pose = { ...f.pose, x: f.pose.x + Math.cos(f.pose.heading) * c.speed * dt, y: f.pose.y + Math.sin(f.pose.heading) * c.speed * dt };
      if (c.mount === 'sabit_titresim') { p.pitch += 25 * deg * dt; p.roll += 12 * deg * dt; }
      const Hb = cv.matFromArray(3, 3, cv.CV_64F, mul(mapToImage(p, fl.intr, MAP_GSD), S));
      cv.warpPerspective(lv.mat, tmp, Hb, dsize, cv.INTER_LINEAR, cv.BORDER_CONSTANT, border);
      Hb.delete();
      const y0 = Math.floor((b * hgt) / bands), y1 = Math.floor(((b + 1) * hgt) / bands);
      const rect = new cv.Rect(0, y0, w, y1 - y0);
      const src = tmp.roi(rect), dst = rgba.roi(rect);
      src.copyTo(dst); src.delete(); dst.delete();
    }
    tmp.delete();
  }
  // hareket bulanıklığı: uçuş yönü görüntünün dikey eksenidir
  const L = Math.round(f.blurPx);
  if (L >= 2) {
    const k = cv.Mat.ones(L, 1, cv.CV_32F);
    const kk = new cv.Mat(); k.convertTo(kk, cv.CV_32F, 1 / L);
    cv.filter2D(rgba, rgba, -1, kk, new cv.Point(-1, -1), 0, cv.BORDER_REFLECT);
    k.delete(); kk.delete();
  }
  if (c.noiseSigma > 0) {
    const d = rgba.data as Uint8Array;
    const sg = c.noiseSigma;
    for (let p = 0; p < d.length; p += 4) {
      // kaba Gauss: 3 düzgün dağılımın toplamı
      const n = (rnd() + rnd() + rnd() - 1.5) * 2 * sg;
      const r = d[p] + n, g = d[p + 1] + n, bb = d[p + 2] + n;
      d[p] = r < 0 ? 0 : r > 255 ? 255 : r; d[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g; d[p + 2] = bb < 0 ? 0 : bb > 255 ? 255 : bb;
    }
  }
  const gray = new cv.Mat();
  cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
  return { rgba, gray };
}

// ---------------- görsel eşleştirme ----------------

interface PairOut { H: M3 | null; kp: number; matches: number; inliers: number; src: number[]; dst: number[]; mask: number[]; ms: number; }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function makeDetector(algo: AlgoId, nFeatures: number): { det: any; norm: number } | null {
  switch (algo) {
    case 'orb': case 'fusion': return { det: new cv.ORB(nFeatures), norm: cv.NORM_HAMMING };
    case 'toplu': return { det: new cv.AKAZE(), norm: cv.NORM_HAMMING }; // yan şerit çiftlerinde ORB'den çok daha iyi eşleşiyor
    case 'akaze': { const d = new cv.AKAZE(); return { det: d, norm: cv.NORM_HAMMING }; }
    default: return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface Feat { kp: any; desc: any; pts: Float32Array; dl?: Float32Array }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function detect(det: any, gray: any): Feat {
  const kp = new cv.KeyPointVector();
  const desc = new cv.Mat();
  const none = new cv.Mat();
  det.detectAndCompute(gray, none, kp, desc);
  none.delete();
  const n = kp.size();
  const pts = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const p = kp.get(i).pt; pts[2 * i] = p.x; pts[2 * i + 1] = p.y; }
  return { kp, desc, pts };
}

function freeFeat(f: Feat | null) { if (f) { f.kp.delete(); f.desc.delete(); } }

function homography(src: number[], dst: number[]): { H: M3 | null; mask: number[] } {
  const n = src.length / 2;
  if (n < 8) return { H: null, mask: new Array(n).fill(0) };
  const a = cv.matFromArray(n, 1, cv.CV_32FC2, src);
  const b = cv.matFromArray(n, 1, cv.CV_32FC2, dst);
  const mask = new cv.Mat();
  const H = cv.findHomography(a, b, cv.RANSAC, 3, mask, 2000, 0.995);
  let out: M3 | null = null;
  if (!H.empty()) out = normalize(Array.from(H.data64F as Float64Array));
  const m = mask.rows ? Array.from(mask.data as Uint8Array) : new Array(n).fill(0);
  a.delete(); b.delete(); mask.delete(); H.delete();
  return { H: out, mask: m };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function matchPair(norm: number, A: Feat, B: Feat, matcher: any): { src: number[]; dst: number[] } {
  const src: number[] = [], dst: number[] = [];
  if (A.desc.rows < 2 || B.desc.rows < 2) return { src, dst };
  const mv = new cv.DMatchVectorVector();
  matcher.knnMatch(A.desc, B.desc, mv, 2);
  for (let i = 0; i < mv.size(); i++) {
    const m = mv.get(i);
    if (m.size() >= 2) {
      const a = m.get(0), b = m.get(1);
      if (a.distance < 0.8 * b.distance) {
        src.push(A.pts[2 * a.queryIdx], A.pts[2 * a.queryIdx + 1]);
        dst.push(B.pts[2 * a.trainIdx], B.pts[2 * a.trainIdx + 1]);
      }
    }
    m.delete();
  }
  mv.delete();
  void norm;
  return { src, dst };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lkPair(prev: any, next: any, nFeatures: number): { src: number[]; dst: number[]; kp: number } {
  const p0 = new cv.Mat();
  const none = new cv.Mat();
  cv.goodFeaturesToTrack(prev, p0, Math.min(nFeatures, 3000), 0.01, 7, none, 5);
  const p1 = new cv.Mat(), st = new cv.Mat(), er = new cv.Mat();
  const src: number[] = [], dst: number[] = [];
  if (p0.rows > 0) {
    cv.calcOpticalFlowPyrLK(prev, next, p0, p1, st, er, new cv.Size(21, 21), 3,
      new cv.TermCriteria(cv.TermCriteria_COUNT + cv.TermCriteria_EPS, 30, 0.01));
    // ileri-geri tutarlılık kontrolü: geri izlenen nokta başlangıca 1 px içinde dönmeli
    const pb = new cv.Mat(), st2 = new cv.Mat(), er2 = new cv.Mat();
    cv.calcOpticalFlowPyrLK(next, prev, p1, pb, st2, er2, new cv.Size(21, 21), 3,
      new cv.TermCriteria(cv.TermCriteria_COUNT + cv.TermCriteria_EPS, 30, 0.01));
    const a = p0.data32F as Float32Array, b = p1.data32F as Float32Array, c = pb.data32F as Float32Array;
    const s = st.data as Uint8Array, s2 = st2.data as Uint8Array;
    for (let i = 0; i < p0.rows; i++) {
      if (s[i] && s2[i] && Math.hypot(c[2 * i] - a[2 * i], c[2 * i + 1] - a[2 * i + 1]) < 1) { src.push(a[2 * i], a[2 * i + 1]); dst.push(b[2 * i], b[2 * i + 1]); }
    }
    pb.delete(); st2.delete(); er2.delete();
  }
  const kp = p0.rows;
  p0.delete(); none.delete(); p1.delete(); st.delete(); er.delete();
  return { src, dst, kp };
}

/** Füzyon düzeltmesi: kestirimin köşelerini sensör kestirimine K oranında yaklaştırır (konum, dönüş ve ölçek birlikte). */
function blendTo(E: M3, S: M3, K: number, w: number, h: number): M3 {
  const cs = [[0, 0], [w, 0], [w, h], [0, h]] as [number, number][];
  const dst = cs.flatMap(([x, y]) => { const [a, b] = apply(E, x, y), [c, d] = apply(S, x, y); return [a + (c - a) * K, b + (d - b) * K]; });
  const A = cv.matFromArray(4, 1, cv.CV_32FC2, cs.flat()), B = cv.matFromArray(4, 1, cv.CV_32FC2, dst);
  const M = cv.getPerspectiveTransform(A, B);
  const out = normalize(Array.from(M.data64F as Float64Array));
  A.delete(); B.delete(); M.delete();
  return out;
}

// ---------------- derin öğrenme eşleştiricileri (ONNX Runtime Web, WASM) ----------------
// SuperPoint/DISK öznitelik çıkarıcı + LightGlue eşleştirici. Modeller: fabio-sim/LightGlue-ONNX v0.1.0.

const DL: Partial<Record<AlgoId, { model: string; rgb: boolean; dim: number }>> = {
  sp_lg: { model: 'superpoint', rgb: false, dim: 256 },
  disk_lg: { model: 'disk', rgb: true, dim: 128 },
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let ort: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const dlSessions: Record<string, Promise<{ ext: any; lg: any }>> = {};

function dlSession(model: string) {
  if (!ort) {
    importScripts(rootUrl + 'vendor/ort/ort.wasm.min.js');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ort = (self as any).ort;
    ort.env.wasm.wasmPaths = rootUrl + 'vendor/ort/';
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  }
  return (dlSessions[model] ??= (async () => {
    post({ type: 'progress', algo: 'hazırlık', done: 0, total: 1, note: 'Derin öğrenme modeli indiriliyor (~50 MB)' });
    const load = async (f: string) => ort.InferenceSession.create(new Uint8Array(await (await fetch(rootUrl + 'models/' + f)).arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    return { ext: await load(model + '.onnx'), lg: await load(model + '_lightglue.onnx') };
  })());
}

const toNum = (v: number | bigint) => Number(v);

/** Klasik (OpenCV) veya derin öğrenme öznitelikleri. DL özniteliklerinde kp/desc boş nesnelerdir, veri `dl` alanındadır. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function features(algo: AlgoId, det: { det: any } | null, gray: any, image: () => ImageData): Promise<Feat | null> {
  const spec = DL[algo];
  if (!spec) return det ? detect(det.det, gray) : null;
  const { ext } = await dlSession(spec.model);
  const img = image(), W = img.width, H = img.height, d = img.data, N = W * H;
  const x = new Float32Array((spec.rgb ? 3 : 1) * N);
  for (let i = 0; i < N; i++) {
    const r = d[4 * i] / 255, g = d[4 * i + 1] / 255, b = d[4 * i + 2] / 255;
    if (spec.rgb) { x[i] = r; x[N + i] = g; x[2 * N + i] = b; } else x[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }
  const out = await ext.run({ image: new ort.Tensor('float32', x, [1, spec.rgb ? 3 : 1, H, W]) });
  const kp = out.keypoints.data as ArrayLike<number | bigint>, sc = out.scores.data as Float32Array, ds = out.descriptors.data as Float32Array;
  const n = sc.length;
  // en güçlü maxKp nokta (W=960 için 1024; çözünürlükle orantılı)
  const maxKp = Math.max(256, Math.round(1024 * W / 960));
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => sc[b] - sc[a]).slice(0, maxKp);
  const pts = new Float32Array(order.length * 2), desc = new Float32Array(order.length * spec.dim);
  order.forEach((j, k) => { pts[2 * k] = toNum(kp[2 * j]); pts[2 * k + 1] = toNum(kp[2 * j + 1]); desc.set(ds.subarray(j * spec.dim, (j + 1) * spec.dim), k * spec.dim); });
  const noop = { delete() { /* DL: serbest bırakılacak OpenCV nesnesi yok */ } };
  return { kp: noop, desc: noop, pts, dl: desc };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function pairMatch(algo: AlgoId, det: { norm: number } | null, A: Feat, B: Feat, matcher: any, w: number, h: number): Promise<{ src: number[]; dst: number[] }> {
  const spec = DL[algo];
  if (!spec) return matchPair(det!.norm, A, B, matcher);
  const { lg } = await dlSession(spec.model);
  const s = Math.max(w, h) / 2;
  const norm = (p: Float32Array) => { const o = new Float32Array(p.length); for (let i = 0; i < p.length; i += 2) { o[i] = (p[i] - w / 2) / s; o[i + 1] = (p[i + 1] - h / 2) / s; } return o; };
  const na = A.pts.length / 2, nb = B.pts.length / 2;
  const src: number[] = [], dst: number[] = [];
  if (na < 8 || nb < 8) return { src, dst };
  const out = await lg.run({
    kpts0: new ort.Tensor('float32', norm(A.pts), [1, na, 2]), kpts1: new ort.Tensor('float32', norm(B.pts), [1, nb, 2]),
    desc0: new ort.Tensor('float32', A.dl!, [1, na, spec.dim]), desc1: new ort.Tensor('float32', B.dl!, [1, nb, spec.dim]),
  });
  const m = out.matches0.data as ArrayLike<number | bigint>;
  for (let i = 0; i < na; i++) { const j = toNum(m[i]); if (j > -1) { src.push(A.pts[2 * i], A.pts[2 * i + 1]); dst.push(B.pts[2 * j], B.pts[2 * j + 1]); } }
  return { src, dst };
}

// ---------------- deney koşucuları ----------------

const MOSAIC_SCALE = 0.25;

async function runSim(c: SimConfig, algos: AlgoId[], vizPair: number) {
  post({ type: 'progress', algo: 'hazırlık', done: 0, total: 1, note: 'Sentetik arazi oluşturuluyor' });
  ensureMap(c);
  const fl = planFlight(c);
  const sensors = sensorPoses(c, fl);
  const n = fl.frames.length;
  const pair = Math.max(1, Math.min(n - 1, vizPair || Math.floor(n / 4)));
  for (const algo of algos.filter((a) => a !== 'toplu')) { // toplu hizalama yalnızca gerçek veride
    const rnd = mulberry32(c.seed * 1000 + 3); // her algoritma aynı gürültüyü görür
    const mosaic = new cv.Mat(Math.round(MAP_H * MOSAIC_SCALE), Math.round(MAP_W * MOSAIC_SCALE), cv.CV_8UC4, new cv.Scalar(0, 0, 0, 0));
    const est: (M3 | null)[] = [];
    const per: PerFrame[] = [];
    const corner: number[] = [];
    const grid: number[] = [];
    let prevGray: unknown = null; let prevFeat: Feat | null = null;
    let viz: MatchViz | undefined;
    let prevRgbaForViz: ImageData | null = null;
    const det = makeDetector(algo, c.nFeatures);
    const matcher = det ? new cv.BFMatcher(det.norm, false) : null;
    const S: M3 = [MOSAIC_SCALE, 0, 0, 0, MOSAIC_SCALE, 0, 0, 0, 1];
    let kfP = 0; // ilk kare referansa hizalı
    const kfQ = (0.04 * c.speed / c.fps) ** 2; // görsel zincirin kare başına konum belirsizliği (m², varsayım)

    for (let i = 0; i < n; i++) {
      const { rgba, gray } = renderFrame(c, fl, i, rnd);
      const pf: PerFrame = { err: NaN, kp: 0, matches: 0, inliers: 0, precision: NaN, ms: 0, ok: true };
      let E: M3;
      if (algo === 'gnss_imu') {
        const t0 = performance.now();
        E = inv(mapToImage(sensors[i], fl.intr, MAP_GSD));
        pf.ms = performance.now() - t0;
      } else {
        const t0 = performance.now();
        let po: PairOut | null = null;
        let feat: Feat | null = null;
        feat = await features(algo, det, gray, () => matToImageData(rgba));
        if (i > 0) {
          let src: number[], dst: number[], kp: number;
          if (algo === 'lk') { const r = lkPair(prevGray, gray, c.nFeatures); src = r.src; dst = r.dst; kp = r.kp; }
          else { const r = await pairMatch(algo, det, prevFeat!, feat!, matcher, fl.intr.w, fl.intr.hgt); src = r.src; dst = r.dst; kp = feat!.pts.length / 2; }
          const h = homography(src, dst);
          po = { H: h.H, kp, matches: src.length / 2, inliers: h.mask.reduce((a, b) => a + (b ? 1 : 0), 0), src, dst, mask: h.mask, ms: 0 };
        } else if (feat) { pf.kp = feat.pts.length / 2; }
        pf.ms = performance.now() - t0;
        if (i === 0) {
          E = inv(fl.frames[0].H); // ilk kare GNSS/yer kontrol noktasıyla hizalı kabul edilir
        } else {
          const gtRel = normalize(mul(fl.frames[i].H, inv(fl.frames[i - 1].H)));
          pf.kp = po!.kp; pf.matches = po!.matches; pf.inliers = po!.inliers;
          // eşleşme doğruluğu (gerçek geometriye göre)
          let good = 0, inl = 0, inlGood = 0;
          const flags: number[] = [];
          for (let k = 0; k < po!.matches; k++) {
            const [gx, gy] = apply(gtRel, po!.src[2 * k], po!.src[2 * k + 1]);
            const ok = Math.hypot(gx - po!.dst[2 * k], gy - po!.dst[2 * k + 1]) < 3;
            if (ok) good++;
            if (po!.mask[k]) { inl++; if (ok) inlGood++; }
            flags.push(ok ? 1 : po!.mask[k] ? 2 : 0);
          }
          pf.precision = po!.matches ? good / po!.matches : NaN;
          let rel = po!.H;
          const valid = rel && po!.inliers >= 15 && po!.inliers >= 0.25 * po!.matches && sane(rel, fl.intr.w, fl.intr.hgt);
          if (!valid) { pf.ok = false; }
          else {
            const cs = imagePoints(fl.intr.w, fl.intr.hgt).slice(0, 4);
            corner.push(cs.reduce((a, [x, y]) => { const [p, q] = apply(rel!, x, y), [r, s] = apply(gtRel, x, y); return a + Math.hypot(p - r, q - s); }, 0) / 4);
            const cells = new Set<number>();
            for (let k = 0; k < po!.matches; k++) if (po!.mask[k]) cells.add(Math.min(3, Math.floor(po!.dst[2 * k + 1] / fl.intr.hgt * 4)) * 4 + Math.min(3, Math.floor(po!.dst[2 * k] / fl.intr.w * 4)));
            grid.push(cells.size / 16);
          }
          (pf as PerFrame & { rp?: number }).rp = inl ? inlGood / inl : NaN;
          if (!valid) {
            // takip kaybı: gerçek bir sistem gibi GNSS/IMU pozundan yeniden başlat (kayıp olarak sayılır)
            E = inv(mapToImage(sensors[i], fl.intr, MAP_GSD));
            kfP = c.gnssSigma ** 2;
          } else {
            E = normalize(mul(est[i - 1]!, inv(rel!)));
            if (algo === 'fusion') {
              // eksen başına skaler Kalman: görsel artımlar süreç gürültüsü, GNSS ölçüm gürültüsü
              kfP += kfQ;
              const K = kfP / (kfP + c.gnssSigma ** 2);
              kfP = (1 - K) * kfP;
              E = blendTo(E, inv(mapToImage(sensors[i], fl.intr, MAP_GSD)), K, fl.intr.w, fl.intr.hgt);
            }
          }
          if (i === pair) {
            const lines: number[] = [];
            for (let k = 0; k < po!.matches; k++) lines.push(po!.src[2 * k], po!.src[2 * k + 1], po!.dst[2 * k], po!.dst[2 * k + 1], flags[k]);
            viz = { pair, w: fl.intr.w, h: fl.intr.hgt, a: prevRgbaForViz!, b: matToImageData(rgba), lines };
          }
        }
        freeFeat(prevFeat); prevFeat = feat;
        if (prevGray) (prevGray as { delete(): void }).delete();
        prevGray = gray;
      }
      est.push(E);
      per.push(pf);
      if (algo !== 'gnss_imu' && i === pair - 1) prevRgbaForViz = matToImageData(rgba);
      // mozaiğe ekle
      const M = cv.matFromArray(3, 3, cv.CV_64F, mul(S, E));
      cv.warpPerspective(rgba, mosaic, M, mosaic.size(), cv.INTER_LINEAR, cv.BORDER_TRANSPARENT);
      M.delete();
      rgba.delete();
      if (algo === 'gnss_imu') gray.delete();
      if (i % 4 === 0 || i === n - 1) {
        post({ type: 'progress', algo, done: i + 1, total: n });
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    freeFeat(prevFeat);
    if (prevGray) (prevGray as { delete(): void }).delete();
    det?.det.delete(); matcher?.delete();

    const errs = frameErrors(est, fl);
    errs.forEach((e, i) => (per[i].err = e));
    const metrics = computeMetrics(fl, est, per, corner, grid);
    const truthPath = fl.frames.map((f) => [f.pose.x / MAP_GSD * MOSAIC_SCALE, f.pose.y / MAP_GSD * MOSAIC_SCALE] as [number, number]);
    const estPath = est.map((e) => { const [u, v] = apply(e!, fl.intr.w / 2, fl.intr.hgt / 2); return [u * MOSAIC_SCALE, v * MOSAIC_SCALE] as [number, number]; });
    const result: RunResult = { algo, config: c, metrics, perFrame: per, mosaic: matToImageData(mosaic), mosaicScale: MOSAIC_SCALE, truthPath, estPath, matchViz: viz };
    mosaic.delete();
    post({ type: 'result', result });
  }
  post({ type: 'done' });
}

/** Ardışık kareler arası homografinin fiziksel olarak makul olup olmadığı. */
function sane(H: M3, w: number, h: number): boolean {
  const cs = [[0, 0], [w, 0], [w, h], [0, h]] as [number, number][];
  const q = cs.map(([x, y]) => apply(H, x, y));
  let area = 0;
  for (let i = 0; i < 4; i++) { const [a, b] = q[i], [c, d] = q[(i + 1) % 4]; area += a * d - c * b; }
  area = area / 2;
  const r = area / (w * h);
  // ardışık kareler arasında perspektif terimleri küçük olmalı (yakın-afin)
  if (Math.abs(H[6]) * w > 1 || Math.abs(H[7]) * h > 1) return false;
  return r > 0.5 && r < 2 && q.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
}

function pct(a: number[], p: number) {
  const s = a.filter(Number.isFinite).sort((x, y) => x - y);
  if (!s.length) return NaN;
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
}
const mean = (a: number[]) => { const s = a.filter(Number.isFinite); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : NaN; };

function computeMetrics(fl: Flight, est: (M3 | null)[], per: PerFrame[], corner: number[], grid: number[]): Metrics {
  const errs = per.map((p) => p.err);
  const rmse = Math.sqrt(mean(errs.map((e) => e * e)));
  const { iou, ratio } = coverage(fl, est);
  const pairs = per.slice(1);
  const rp = pairs.map((p) => (p as PerFrame & { rp?: number }).rp ?? NaN);
  const totM = pairs.reduce((a, p) => a + p.matches, 0), totI = pairs.reduce((a, p) => a + p.inliers, 0);
  return {
    frames: per.length,
    rmseH: rmse,
    p95: pct(errs, 0.95),
    maxErr: Math.max(...errs.filter(Number.isFinite)),
    finalDrift: errs[errs.length - 1],
    driftPct: fl.pathLength > 0 ? (errs[errs.length - 1] / fl.pathLength) * 100 : NaN,
    iou, coverageRatio: ratio,
    meanKp: mean(per.map((p) => p.kp || NaN)),
    meanMatches: mean(pairs.map((p) => p.matches)),
    meanInliers: mean(pairs.map((p) => p.inliers)),
    inlierRatio: totM ? totI / totM : NaN,
    matchPrecision: mean(pairs.map((p) => p.precision)),
    ransacPrecision: mean(rp),
    relCornerErr: pct(corner, 0.5),
    gridCoverage: mean(grid),
    failures: per.filter((p) => !p.ok).length,
    msPerFrame: mean(per.map((p) => p.ms)),
    p95Ms: pct(per.map((p) => p.ms), 0.95),
    gsdCm: fl.gsd * 100,
    pathLength: fl.pathLength,
  };
}

/** Kestirilen ve gerçek kare izdüşümlerinin birleşimlerini 1 m ızgarada karşılaştırır. */
function coverage(fl: Flight, est: (M3 | null)[]): { iou: number; ratio: number } {
  const W = Math.round(MAP_W * MAP_GSD), H = Math.round(MAP_H * MAP_GSD);
  const pad = 100; // harita dışına taşan kestirimler için kenar payı (m)
  const mk = () => { const c = new OffscreenCanvas(W + 2 * pad, H + 2 * pad); const g = c.getContext('2d')!; g.fillStyle = '#fff'; return { c, g }; };
  const A = mk(), B = mk();
  const cs = imagePoints(fl.intr.w, fl.intr.hgt).slice(0, 4);
  const draw = (g: OffscreenCanvasRenderingContext2D, h: M3) => {
    g.beginPath();
    cs.forEach(([x, y], k) => { const [u, v] = apply(h, x, y); const X = u * MAP_GSD + pad, Y = v * MAP_GSD + pad; if (k) g.lineTo(X, Y); else g.moveTo(X, Y); });
    g.closePath(); g.fill();
  };
  fl.frames.forEach((f, i) => { draw(A.g, inv(f.H)); if (est[i]) draw(B.g, est[i]!); });
  const a = A.g.getImageData(0, 0, A.c.width, A.c.height).data, b = B.g.getImageData(0, 0, B.c.width, B.c.height).data;
  let inter = 0, uni = 0, na = 0, nb = 0;
  for (let i = 3; i < a.length; i += 4) {
    const x = a[i] > 127, y = b[i] > 127;
    if (x) na++; if (y) nb++;
    if (x && y) inter++; if (x || y) uni++;
  }
  return { iou: uni ? inter / uni : 0, ratio: na ? nb / na : 0 };
}

// ---------------- kullanıcı videosu / canlı kamera ----------------

async function runVideo(frames: ImageData[], algos: AlgoId[], nFeatures: number) {
  const n = frames.length;
  if (n < 2) throw new Error('En az 2 kare gerekli');
  const w = frames[0].width, h = frames[0].height;
  for (const algo of algos) {
    if (algo === 'gnss_imu' || algo === 'fusion' || algo === 'toplu') continue; // videoda sensör verisi yok
    const det = makeDetector(algo, nFeatures);
    const matcher = det ? new cv.BFMatcher(det.norm, false) : null;
    const est: M3[] = [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
    const per: PerFrame[] = [];
    let prevGray: unknown = null, prevFeat: Feat | null = null;
    let lastRel: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    let viz: MatchViz | undefined;
    const pair = Math.max(1, Math.floor(n / 2));
    for (let i = 0; i < n; i++) {
      const rgba = cv.matFromImageData(frames[i]);
      const gray = new cv.Mat(); cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY); rgba.delete();
      const pf: PerFrame = { err: NaN, kp: 0, matches: 0, inliers: 0, precision: NaN, ms: 0, ok: true };
      const t0 = performance.now();
      const feat = await features(algo, det, gray, () => frames[i]);
      if (i > 0) {
        let src: number[], dst: number[], kp: number;
        if (algo === 'lk') { const r = lkPair(prevGray, gray, nFeatures); src = r.src; dst = r.dst; kp = r.kp; }
        else { const r = await pairMatch(algo, det, prevFeat!, feat!, matcher, w, h); src = r.src; dst = r.dst; kp = feat!.pts.length / 2; }
        const hh = homography(src, dst);
        pf.ms = performance.now() - t0;
        pf.kp = kp; pf.matches = src.length / 2; pf.inliers = hh.mask.reduce((a, b) => a + (b ? 1 : 0), 0);
        let rel = hh.H;
        if (!rel || pf.inliers < 15 || pf.inliers < 0.25 * pf.matches || !sane(rel, w, h)) { pf.ok = false; rel = lastRel; } else lastRel = rel;
        est.push(normalize(mul(est[i - 1], inv(rel))));
        if (i === pair) {
          const lines: number[] = [];
          for (let k = 0; k < pf.matches; k++) lines.push(src[2 * k], src[2 * k + 1], dst[2 * k], dst[2 * k + 1], hh.mask[k] ? 1 : 0);
          viz = { pair, w, h, a: frames[i - 1], b: frames[i], lines };
        }
      } else { pf.ms = performance.now() - t0; pf.kp = feat ? feat.pts.length / 2 : 0; }
      per.push(pf);
      freeFeat(prevFeat); prevFeat = feat;
      if (prevGray) (prevGray as { delete(): void }).delete();
      prevGray = gray;
      if (i % 4 === 0 || i === n - 1) { post({ type: 'progress', algo, done: i + 1, total: n }); await new Promise((r) => setTimeout(r, 0)); }
    }
    freeFeat(prevFeat); if (prevGray) (prevGray as { delete(): void }).delete();
    det?.det.delete(); matcher?.delete();
    // mozaik sınırları
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of est) for (const [x, y] of imagePoints(w, h)) { const [u, v] = apply(e, x, y); x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); }
    const span = Math.max(x1 - x0, y1 - y0);
    const sc = Math.min(1, 1400 / span);
    const MW = Math.max(1, Math.ceil((x1 - x0) * sc)), MH = Math.max(1, Math.ceil((y1 - y0) * sc));
    const mosaic = new cv.Mat(MH, MW, cv.CV_8UC4, new cv.Scalar(0, 0, 0, 0));
    const T: M3 = [sc, 0, -x0 * sc, 0, sc, -y0 * sc, 0, 0, 1];
    for (let i = 0; i < n; i++) {
      const rgba = cv.matFromImageData(frames[i]);
      const M = cv.matFromArray(3, 3, cv.CV_64F, mul(T, est[i]));
      cv.warpPerspective(rgba, mosaic, M, mosaic.size(), cv.INTER_LINEAR, cv.BORDER_TRANSPARENT);
      M.delete(); rgba.delete();
    }
    const pairs = per.slice(1);
    const totM = pairs.reduce((a, p) => a + p.matches, 0), totI = pairs.reduce((a, p) => a + p.inliers, 0);
    const metrics: Metrics = {
      frames: n, rmseH: NaN, p95: NaN, maxErr: NaN, finalDrift: NaN, driftPct: NaN, iou: NaN, coverageRatio: NaN,
      meanKp: mean(per.map((p) => p.kp || NaN)), meanMatches: mean(pairs.map((p) => p.matches)), meanInliers: mean(pairs.map((p) => p.inliers)),
      inlierRatio: totM ? totI / totM : NaN, matchPrecision: NaN, ransacPrecision: NaN, relCornerErr: NaN, gridCoverage: NaN,
      failures: per.filter((p) => !p.ok).length, msPerFrame: mean(per.map((p) => p.ms)), p95Ms: pct(per.map((p) => p.ms), 0.95), gsdCm: NaN, pathLength: NaN,
    };
    const estPath = est.map((e) => { const [u, v] = apply(mul(T, e), w / 2, h / 2); return [u, v] as [number, number]; });
    post({ type: 'result', result: { algo, config: null, metrics, perFrame: per, mosaic: matToImageData(mosaic), mosaicScale: sc, truthPath: [], estPath, matchViz: viz } });
    mosaic.delete();
  }
  post({ type: 'done' });
}

// ---------------- gerçek uçuş verisi (RTK konumlu fotoğraflar) ----------------

interface RealFrame { file: string; east: number; north: number; relAlt: number; gimbalYaw: number; gimbalPitch: number }
interface RealGcp { frame: number; id: string; x: number; y: number; east: number; north: number }
interface RealMeta { title: string; width: number; focalPx: number; frames: RealFrame[]; gcps: RealGcp[] }
/** Bağımsız (SIFT) ortak noktalar: yalnızca dikiş kalitesini ölçmek için, yöntemler kullanmaz. */
interface Seams { width: number; pairs: [number, number, number[]][] }
let realCache: { base: string; meta: RealMeta; blobs: Blob[]; seams: Seams | null } | null = null;

async function loadRealBlobs(base: string) {
  if (realCache?.base === base) return realCache;
  const meta: RealMeta = await (await fetch(base + 'meta.json')).json();
  const blobs: Blob[] = [];
  for (let i = 0; i < meta.frames.length; i++) {
    blobs.push(await (await fetch(base + meta.frames[i].file)).blob());
    if (i % 8 === 0) post({ type: 'progress', algo: 'hazırlık', done: i + 1, total: meta.frames.length, note: 'Fotoğraflar indiriliyor' });
  }
  const sr = await fetch(base + 'seams.json').catch(() => null);
  realCache = { base, meta, blobs, seams: sr && sr.ok ? await sr.json() : null };
  return realCache;
}

async function decode(blob: Blob, width: number): Promise<ImageData> {
  const bmp = await createImageBitmap(blob, { resizeWidth: width, resizeQuality: 'high' });
  const oc = new OffscreenCanvas(bmp.width, bmp.height);
  const g = oc.getContext('2d')!;
  g.drawImage(bmp, 0, 0); bmp.close();
  return g.getImageData(0, 0, oc.width, oc.height);
}

/** RTK konumu + gimbal açılarından zemin (metre; X doğu, Y güney) -> görüntü homografisi. Zemin düz kabul edilir. */
function realGroundToImage(fr: RealFrame, w: number, h: number, focal: number): M3 {
  const psi = fr.gimbalYaw * deg;
  const pose: Pose = { x: fr.east, y: -fr.north, h: fr.relAlt, heading: Math.atan2(-Math.cos(psi), Math.sin(psi)), pitch: -(90 + fr.gimbalPitch) * deg, roll: 0, yawJit: 0 };
  return mapToImage(pose, { w, hgt: h, f: focal }, 1);
}

async function runReal(rc: RealConfig, algos: AlgoId[], base: string) {
  const { meta, blobs, seams } = await loadRealBlobs(base);
  // 45° eğik çekilmiş fotoğraflar (uçuş sonundaki 10 kare) düz haritaya oturmaz; haritalamada kullanılmaz
  const idx = meta.frames.map((_, i) => i).filter((i) => meta.frames[i].gimbalPitch < -60).filter((i) => i % rc.step === 0);
  const n = idx.length;
  const first = await decode(blobs[0], rc.width);
  const w = first.width, h = first.height;
  const focal = meta.focalPx * w / meta.width;
  const truth = idx.map((i) => inv(realGroundToImage(meta.frames[i], w, h, focal))); // görüntü -> zemin
  const cx = w / 2, cy = h / 2;
  const center = (E: M3) => apply(E, cx, cy);
  const truthC = truth.map(center);
  // sensör kestirimi: RTK kaydı veya ona eklenmiş standart GNSS/IMU hatası (simülasyondakiyle aynı hata modeli)
  const rnd = mulberry32(7);
  let bx = gauss(rnd) * rc.gnssSigma * 0.8, by = gauss(rnd) * rc.gnssSigma * 0.8;
  const yb = gauss(rnd) * rc.imuSigmaDeg * 0.7;
  const sens = idx.map((i) => {
    if (!rc.gnssSigma && !rc.imuSigmaDeg) return truth[idx.indexOf(i)];
    bx = 0.97 * bx + 0.24 * gauss(rnd) * rc.gnssSigma * 0.8; by = 0.97 * by + 0.24 * gauss(rnd) * rc.gnssSigma * 0.8;
    const fr = meta.frames[i];
    const noisy = { ...fr, east: fr.east + bx + gauss(rnd) * rc.gnssSigma * 0.6, north: fr.north + by + gauss(rnd) * rc.gnssSigma * 0.6,
      gimbalYaw: fr.gimbalYaw + yb + gauss(rnd) * rc.imuSigmaDeg * 0.7 };
    return inv(realGroundToImage(noisy, w, h, focal));
  });
  const kfQ = 0.8 ** 2, kfR = Math.max(rc.gnssSigma, 0.05) ** 2; // görsel adım belirsizliği (ölçülen medyan ~1 m), GNSS ölçüm gürültüsü
  // yer kontrol noktaları: yalnızca kullanılan karelerdekiler
  const gcps = meta.gcps.filter((g) => g.frame % rc.step === 0).map((g) => ({ ...g, k: idx.indexOf(g.frame), x: g.x * w / meta.width, y: g.y * w / meta.width }));
  // ardışık kareler gerçekte örtüşüyor mu? (örtüşmüyorsa eşleşme beklenmez, kayıp sayılmaz)
  const overlaps = idx.map((_, k) => { if (!k) return true; const [u, v] = apply(inv(truth[k - 1]), ...truthC[k]); return u >= 0 && u < w && v >= 0 && v < h; });
  // mozaik sınırları: gerçek izdüşümler
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const T of truth) for (const [x, y] of imagePoints(w, h)) { const [u, v] = apply(T, x, y); x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); }
  x0 -= 20; y0 -= 20; x1 += 20; y1 += 20;
  const sc = Math.min(5, 1200 / Math.max(x1 - x0, y1 - y0));
  const MW = Math.ceil((x1 - x0) * sc), MH = Math.ceil((y1 - y0) * sc);
  const T0: M3 = [sc, 0, -x0 * sc, 0, sc, -y0 * sc, 0, 0, 1];
  const toMos = ([u, v]: [number, number]) => [(u - x0) * sc, (v - y0) * sc] as [number, number];
  let pathLength = 0;
  for (let k = 1; k < n; k++) pathLength += Math.hypot(truthC[k][0] - truthC[k - 1][0], truthC[k][1] - truthC[k - 1][1]);

  for (const algo of algos) {
    const det = makeDetector(algo, rc.nFeatures);
    const matcher = det ? new cv.BFMatcher(det.norm, false) : null;
    const mosaic = new cv.Mat(MH, MW, cv.CV_8UC4, new cv.Scalar(0, 0, 0, 0));
    const est: M3[] = [];
    const per: PerFrame[] = [];
    const steps: number[] = [], grid: number[] = [];
    let prevGray: unknown = null, prevFeat: Feat | null = null, prevImg: ImageData | null = null;
    let viz: MatchViz | undefined;
    const pair = Math.max(1, Math.floor(n / 4));
    const batch = algo === 'toplu';
    const keep: (Feat | null)[] = [];
    const tBatch = performance.now();
    let kfP = kfR;
    // kesintisiz görsel zincir parçaları: [son hata, yol uzunluğu]
    const segs: [number, number][] = []; let segLen = 0;
    const closeSeg = (k: number) => { if (k > 0 && segLen > 0) segs.push([per[k - 1].err, segLen]); segLen = 0; };
    for (let k = 0; k < n; k++) {
      const img = k ? await decode(blobs[idx[k]], rc.width) : first;
      const rgba = cv.matFromImageData(img);
      const gray = new cv.Mat(); cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
      const pf: PerFrame = { err: NaN, kp: 0, matches: 0, inliers: 0, precision: NaN, ms: 0, ok: true };
      const t0 = performance.now();
      const feat = algo === 'gnss_imu' ? null : await features(algo, det, gray, () => img);
      let E: M3;
      if (algo === 'gnss_imu') { E = sens[k]; pf.ms = performance.now() - t0; }
      else if (batch) { E = sens[k]; pf.kp = feat ? feat.pts.length / 2 : 0; keep.push(feat); }
      else if (k === 0) { pf.kp = feat ? feat.pts.length / 2 : 0; pf.ms = performance.now() - t0; E = sens[0]; }
      else {
        let src: number[], dst: number[], kp: number;
        if (algo === 'lk') { const r = lkPair(prevGray, gray, rc.nFeatures); src = r.src; dst = r.dst; kp = r.kp; }
        else { const r = await pairMatch(algo, det, prevFeat!, feat!, matcher, w, h); src = r.src; dst = r.dst; kp = feat!.pts.length / 2; }
        const hh = homography(src, dst);
        pf.ms = performance.now() - t0;
        pf.kp = kp; pf.matches = src.length / 2; pf.inliers = hh.mask.reduce((a, b) => a + (b ? 1 : 0), 0);
        const rel = hh.H;
        const valid = rel && pf.inliers >= 15 && pf.inliers >= 0.25 * pf.matches && sane(rel, w, h);
        if (!valid) {
          // takip kaybı: sensör pozundan yeniden başlat. Gerçekte örtüşme yoksa kayıp sayılmaz.
          pf.ok = !overlaps[k];
          E = sens[k]; kfP = kfR; closeSeg(k);
        } else {
          const relInv = inv(rel!);
          E = normalize(mul(est[k - 1], relInv));
          segLen += Math.hypot(truthC[k][0] - truthC[k - 1][0], truthC[k][1] - truthC[k - 1][1]);
          if (algo === 'fusion' || rc.fuse) {
            kfP += kfQ;
            const K = kfP / (kfP + kfR);
            kfP = (1 - K) * kfP;
            E = blendTo(E, sens[k], K, w, h);
          }
          const [a, b] = apply(mul(truth[k - 1], relInv), cx, cy);
          steps.push(Math.hypot(a - truthC[k][0], b - truthC[k][1]));
          const cells = new Set<number>();
          for (let q = 0; q < pf.matches; q++) if (hh.mask[q]) cells.add(Math.min(3, Math.floor(dst[2 * q + 1] / h * 4)) * 4 + Math.min(3, Math.floor(dst[2 * q] / w * 4)));
          grid.push(cells.size / 16);
        }
        if (k === pair) {
          const lines: number[] = [];
          for (let q = 0; q < pf.matches; q++) lines.push(src[2 * q], src[2 * q + 1], dst[2 * q], dst[2 * q + 1], hh.mask[q] ? 1 : 0);
          viz = { pair, w, h, a: prevImg!, b: img, lines };
        }
      }
      const [ex, ey] = center(E);
      pf.err = Math.hypot(ex - truthC[k][0], ey - truthC[k][1]);
      est.push(E); per.push(pf);
      if (!batch) {
        const M = cv.matFromArray(3, 3, cv.CV_64F, mul(T0, E));
        cv.warpPerspective(rgba, mosaic, M, mosaic.size(), cv.INTER_LINEAR, cv.BORDER_TRANSPARENT);
        M.delete();
      }
      rgba.delete();
      if (!batch) freeFeat(prevFeat);
      prevFeat = batch ? null : feat;
      if (prevGray) (prevGray as { delete(): void }).delete();
      prevGray = gray; prevImg = k + 1 === pair ? img : null;
      if (k % 4 === 0 || k === n - 1) { post({ type: 'progress', algo, done: k + 1, total: n }); await new Promise((r) => setTimeout(r, 0)); }
    }
    freeFeat(prevFeat); if (prevGray) (prevGray as { delete(): void }).delete();
    if (batch) {
      const fixed = await bundle(keep, est, det!.norm, matcher, w, h, rc, algo);
      keep.forEach(freeFeat);
      const msEach = (performance.now() - tBatch) / n;
      for (let k = 0; k < n; k++) {
        est[k] = fixed[k];
        const [ex, ey] = center(est[k]);
        per[k].err = Math.hypot(ex - truthC[k][0], ey - truthC[k][1]); per[k].ms = msEach;
        const img = await decode(blobs[idx[k]], rc.width);
        const rgba = cv.matFromImageData(img);
        const M = cv.matFromArray(3, 3, cv.CV_64F, mul(T0, est[k]));
        cv.warpPerspective(rgba, mosaic, M, mosaic.size(), cv.INTER_LINEAR, cv.BORDER_TRANSPARENT);
        M.delete(); rgba.delete();
      }
    }
    det?.det.delete(); matcher?.delete();
    closeSeg(n);
    const longSegs = segs.filter(([, l]) => l >= 20);
    const expected = overlaps.slice(1).filter(Boolean).length;
    const errs = per.map((p) => p.err);
    const gObs = gcps.filter((g) => g.k >= 0).map((g) => { const e = apply(est[g.k], g.x, g.y); return { id: g.id, err: Math.hypot(e[0] - g.east, e[1] + g.north), est: toMos(e), truth: toMos([g.east, -g.north]) }; });
    const gErr = gObs.map((g) => g.err);
    // şekil doğruluğu: bütün haritanın ortak kayması çıkarılınca kalan hata
    const gVec = gcps.filter((g) => g.k >= 0).map((g) => { const e = apply(est[g.k], g.x, g.y); return [e[0] - g.east, e[1] + g.north]; });
    const mx = mean(gVec.map((v) => v[0])), my = mean(gVec.map((v) => v[1]));
    const relErr = Math.sqrt(mean(gVec.map(([a, b]) => (a - mx) ** 2 + (b - my) ** 2)));
    const seam = seamError(seams, idx, est, truth, w);
    const pairs = per.slice(1);
    const totM = pairs.reduce((a, p) => a + p.matches, 0), totI = pairs.reduce((a, p) => a + p.inliers, 0);
    const metrics: Metrics = {
      frames: n, rmseH: Math.sqrt(mean(errs.map((e) => e * e))), p95: pct(errs, 0.95), maxErr: Math.max(...errs),
      finalDrift: errs[n - 1], driftPct: (errs[n - 1] / pathLength) * 100, iou: NaN, coverageRatio: NaN,
      meanKp: mean(per.map((p) => p.kp || NaN)), meanMatches: mean(pairs.map((p) => p.matches)), meanInliers: mean(pairs.map((p) => p.inliers)),
      inlierRatio: totM ? totI / totM : NaN, matchPrecision: NaN, ransacPrecision: NaN, relCornerErr: NaN, gridCoverage: mean(grid),
      failures: per.filter((p) => !p.ok).length, msPerFrame: mean(pairs.map((p) => p.ms)), p95Ms: pct(pairs.map((p) => p.ms), 0.95),
      gsdCm: meta.frames[0].relAlt / focal * 100, pathLength, stepErr: pct(steps, 0.5), matchRate: algo === 'gnss_imu' ? NaN : 1 - per.filter((p) => !p.ok).length / expected,
      driftPer100: longSegs.length ? 100 * longSegs.reduce((a, s) => a + s[0], 0) / longSegs.reduce((a, s) => a + s[1], 0) : NaN, gcpErr: Math.sqrt(mean(gErr.map((e) => e * e))),
      relErr, seamErr: seam.mean, seamP90: seam.p90,
    };
    if (batch) { metrics.matchRate = NaN; metrics.stepErr = NaN; metrics.driftPer100 = NaN; metrics.failures = 0; }
    const result: RunResult = { algo, config: null, real: rc, metrics, perFrame: per, mosaic: matToImageData(mosaic), mosaicScale: sc,
      truthPath: truthC.map(toMos), estPath: est.map((e) => toMos(center(e))), matchViz: viz, gcp: gObs };
    mosaic.delete();
    post({ type: 'result', result });
  }
  post({ type: 'done' });
}

/** Dikiş hatası: bağımsız ortak noktaların iki fotoğraftan haritaya düştüğü yerler arası mesafe (m).
 *  Yalnızca zemindeki noktalar sayılır: gerçek (RTK) pozlarla da iki fotoğraftan aynı yere (1,5 m içinde) düşen noktalar.
 *  Ağaç tepesi gibi yüksek noktalar iki farklı açıdan farklı yere düşer; düz bir haritada hiçbir yöntem onları dikişsiz yapamaz. */
function seamError(seams: Seams | null, idx: number[], est: M3[], truth: M3[], w: number): { mean: number; p90: number } {
  if (!seams) return { mean: NaN, p90: NaN };
  const pos = new Map(idx.map((f, k) => [f, k]));
  const s = w / seams.width;
  const per: number[] = [];
  for (const [i, j, pts] of seams.pairs) {
    const a = pos.get(i), b = pos.get(j);
    if (a === undefined || b === undefined) continue;
    const d: number[] = [];
    for (let q = 0; q < pts.length; q += 4) {
      const p1 = [pts[q] * s, pts[q + 1] * s] as const, p2 = [pts[q + 2] * s, pts[q + 3] * s] as const;
      const [t1, u1] = apply(truth[a], ...p1), [t2, u2] = apply(truth[b], ...p2);
      if (Math.hypot(t1 - t2, u1 - u2) > 1.5) continue;
      const [x1, y1] = apply(est[a], ...p1), [x2, y2] = apply(est[b], ...p2);
      d.push(Math.hypot(x1 - x2, y1 - y2));
    }
    if (d.length >= 5) per.push(pct(d, 0.5));
  }
  return { mean: mean(per), p90: pct(per, 0.9) };
}

/** Toplu hizalama: her fotoğrafa zeminde küçük bir benzerlik düzeltmesi (kayma, dönüş, ölçek) bulunur.
 *  Örtüşen çiftlerdeki (yan şeritler dahil) eşleşmeler birbirini tutmalı; GPS konumu çapa.
 *  Model bilinmeyenlerde doğrusal; aykırı eşleşmeler (ör. farklı açıdan farklı yere düşen ağaç tepeleri)
 *  yinelemeli olarak ağırlığı düşürülerek ayıklanır (Cauchy ağırlıklı en küçük kareler). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function bundle(feats: (Feat | null)[], sens: M3[], norm: number, matcher: any, w: number, h: number, rc: RealConfig, algo: AlgoId): Promise<M3[]> {
  const n = sens.length, N = 4 * n;
  const c = sens.map((E) => apply(E, w / 2, h / 2));
  // aday çiftler: sensör konumuna göre her fotoğrafın zeminde 30 m içindeki en yakın 8 komşusu (ardışıklar dahil)
  const set = new Set<number>();
  for (let i = 0; i < n; i++) {
    const near = Array.from({ length: n }, (_, j) => j).filter((j) => j !== i)
      .map((j) => [j, Math.hypot(c[i][0] - c[j][0], c[i][1] - c[j][1])] as [number, number]).filter(([, d]) => d < 30).sort((p, q) => p[1] - q[1]).slice(0, 8);
    if (i + 1 < n) near.push([i + 1, 0]);
    for (const [j] of near) set.add(Math.min(i, j) * n + Math.max(i, j));
  }
  const cand = [...set].sort((p, q) => p - q).map((k) => [Math.floor(k / n), k % n] as [number, number]);
  // gözlemler: i, j, di, dj, r (gj - gi)
  const obs: { i: number; j: number; di: number[]; dj: number[]; r: number[]; wt: number }[] = [];
  const tau = 1 + 3 * Math.SQRT2 * Math.hypot(0.6 * rc.gnssSigma, 30 * rc.imuSigmaDeg * deg);
  for (let t = 0; t < cand.length; t++) {
    const [i, j] = cand[t];
    const Fa = feats[i], Fb = feats[j];
    if (Fa && Fb) {
      const { src, dst } = matchPair(norm, Fa, Fb, matcher);
      const hh = homography(src, dst);
      const inl: number[] = [];
      hh.mask.forEach((m, q) => { if (m) inl.push(q); });
      if (hh.H && inl.length >= 20 && inl.length >= 0.3 * hh.mask.length && sane(hh.H, w, h)) {
        const stepQ = Math.max(1, Math.floor(inl.length / 30));
        const first = obs.length;
        for (let u = 0; u < inl.length; u += stepQ) {
          const q = inl[u];
          const gi = apply(sens[i], src[2 * q], src[2 * q + 1]), gj = apply(sens[j], dst[2 * q], dst[2 * q + 1]);
          // zemindeki bir nokta iki fotoğraftan, sensörün hatası kadar farkla aynı yere düşer; ağaç tepesi gibi
          // yüksek noktalar bakış açısı değişince metrelerce kayar. Sensör hatasıyla açıklanamayan eşleşme atılır.
          if (Math.hypot(gj[0] - gi[0], gj[1] - gi[1]) > tau) continue;
          obs.push({ i, j, di: [gi[0] - c[i][0], gi[1] - c[i][1]], dj: [gj[0] - c[j][0], gj[1] - c[j][1]], r: [gj[0] - gi[0], gj[1] - gi[1]], wt: 0 });
        }
        // bir çiftin toplam ağırlığı nokta sayısından bağımsız: çift başına göreli belirsizlik ~0,7 m
        // (ölçülen ardışık adım hatası ~1 m; çoğu ağaç tepelerinin farklı açıdan kaymasından)
        const k = obs.length - first;
        for (let u = first; u < obs.length; u++) obs[u].wt = 1 / (0.7 ** 2 * k);
      }
    }
    if (t % 40 === 0) { post({ type: 'progress', algo, done: t + 1, total: cand.length, note: 'Örtüşen çiftler eşleştiriliyor' }); await new Promise((r) => setTimeout(r, 0)); }
  }
  const sigT = Math.max(rc.gnssSigma, 0.05), sigR = Math.max(rc.imuSigmaDeg, 0.5) * deg, sigS = 0.03;
  const scale = 1.5; // m, Cauchy ölçeği: bundan çok tutarsız eşleşmenin etkisi hızla düşer
  let x: Float64Array<ArrayBufferLike> = new Float64Array(N);
  let wts = obs.map(() => 1);
  for (let it = 0; it < 5; it++) {
    const A = new Float64Array(N * N), bvec = new Float64Array(N);
    const add = (terms: [number, number[]][], r: number, wt: number) => {
      for (const [i, ji] of terms) {
        for (const [j, jj] of terms) for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) A[(4 * i + p) * N + 4 * j + q] += wt * ji[p] * jj[q];
        for (let p = 0; p < 4; p++) bvec[4 * i + p] += wt * ji[p] * r;
      }
    };
    obs.forEach((o, k) => {
      const wt = wts[k] * o.wt;
      // x = [tx, ty, a, b]; düzeltilmiş nokta = g + t + a*d + b*J*d, J*d = [-dy, dx]
      add([[o.i, [1, 0, o.di[0], -o.di[1]]], [o.j, [-1, 0, -o.dj[0], o.dj[1]]]], o.r[0], wt);
      add([[o.i, [0, 1, o.di[1], o.di[0]]], [o.j, [0, -1, -o.dj[1], -o.dj[0]]]], o.r[1], wt);
    });
    for (let i = 0; i < n; i++) {
      const pri = [1 / sigT ** 2, 1 / sigT ** 2, 1 / sigS ** 2, 1 / sigR ** 2];
      for (let p = 0; p < 4; p++) A[(4 * i + p) * N + 4 * i + p] += pri[p];
    }
    x = cholSolve(A, bvec, N);
    wts = obs.map((o) => {
      const xi = x.subarray(4 * o.i, 4 * o.i + 4), xj = x.subarray(4 * o.j, 4 * o.j + 4);
      const ex = xi[0] + xi[2] * o.di[0] - xi[3] * o.di[1] - (xj[0] + xj[2] * o.dj[0] - xj[3] * o.dj[1]) - o.r[0];
      const ey = xi[1] + xi[2] * o.di[1] + xi[3] * o.di[0] - (xj[1] + xj[2] * o.dj[1] + xj[3] * o.dj[0]) - o.r[1];
      return 1 / (1 + (ex * ex + ey * ey) / scale ** 2);
    });
  }
  return sens.map((E, i) => {
    const [tx, ty, a, b] = [x[4 * i], x[4 * i + 1], x[4 * i + 2], x[4 * i + 3]];
    // zemin düzeltmesi G(g) = c + (1+a)(g-c) + b*J(g-c) + t, homografiye soldan çarpılır
    const [cx, cy] = c[i];
    const G: M3 = [1 + a, -b, cx - (1 + a) * cx + b * cy + tx, b, 1 + a, cy - b * cx - (1 + a) * cy + ty, 0, 0, 1];
    return normalize(mul(G, E));
  });
}

function cholSolve(A: Float64Array, b: Float64Array, n: number): Float64Array {
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i * n + j];
      for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j];
    }
  }
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k]; y[i] = s / L[i * n + i]; }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; }
  return x;
}
