// Küçük SVG grafik bileşenleri: yatay çubuk, çizgi, saçılım. Hover ipucu + tablo görünümü.
import { esc, fmt } from './dom';
import type { AlgoId } from '../lab/types';

// Kategorik renkler sabit sırayla ve varlığa bağlı atanır (algoritma -> renk asla değişmez).
export const ALGO_COLOR: Record<AlgoId, string> = {
  orb: 'var(--s1)', akaze: 'var(--s2)', brisk: 'var(--s3)', kaze: 'var(--s4)', lk: 'var(--s5)', gnss_imu: 'var(--s6)', fusion: 'var(--s7)',
};

let tip: HTMLDivElement | null = null;
function tooltip(): HTMLDivElement {
  if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; document.body.appendChild(tip); }
  return tip;
}
export function showTip(e: MouseEvent, html: string) {
  const t = tooltip(); t.innerHTML = html; t.style.display = 'block';
  const x = Math.min(window.innerWidth - t.offsetWidth - 8, e.clientX + 14);
  t.style.left = x + 'px'; t.style.top = (e.clientY + 14) + 'px';
}
export function hideTip() { if (tip) tip.style.display = 'none'; }

function bindTips(root: Element) {
  root.querySelectorAll<SVGElement>('[data-tip]').forEach((n) => {
    n.addEventListener('mousemove', (e) => showTip(e as MouseEvent, n.dataset.tip!));
    n.addEventListener('mouseleave', hideTip);
  });
}

function niceMax(v: number) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

export interface Bar { label: string; value: number; color: string; sub?: string; }

/** Yatay çubuk grafik: algoritma adları uzun olduğu için yatay. */
export function barChart(title: string, unit: string, bars: Bar[], opts: { digits?: number; better?: 'low' | 'high' } = {}): string {
  const d = opts.digits ?? 2;
  const valid = bars.filter((b) => Number.isFinite(b.value));
  if (!valid.length) return `<figure class="chart"><figcaption>${esc(title)}</figcaption><p class="muted small">Bu ölçüt seçilen deneyler için tanımlı değil.</p></figure>`;
  const max = niceMax(Math.max(...valid.map((b) => b.value)));
  const W = 560, rowH = 26, left = 190, right = 70, top = 6;
  const H = top + bars.length * rowH + 22;
  const x = (v: number) => left + (v / max) * (W - left - right);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">`;
  for (const t of ticks) s += `<line x1="${x(t)}" x2="${x(t)}" y1="${top}" y2="${H - 20}" class="grid"/><text x="${x(t)}" y="${H - 6}" class="axis" text-anchor="middle">${fmt(t, t < 10 && max < 10 ? 1 : 0)}</text>`;
  bars.forEach((b, i) => {
    const y = top + i * rowH + 4, h = rowH - 10;
    s += `<text x="${left - 8}" y="${y + h / 2 + 4}" class="lbl" text-anchor="end">${esc(b.label)}</text>`;
    if (Number.isFinite(b.value)) {
      const w = Math.max(2, x(b.value) - left);
      s += `<rect x="${left}" y="${y}" width="${w}" height="${h}" rx="4" fill="${b.color}" data-tip="<b>${esc(b.label)}</b><br>${fmt(b.value, d)} ${esc(unit)}${b.sub ? '<br>' + esc(b.sub) : ''}"/>`;
      s += `<text x="${left + w + 6}" y="${y + h / 2 + 4}" class="val">${fmt(b.value, d)}</text>`;
    } else s += `<text x="${left + 6}" y="${y + h / 2 + 4}" class="axis">tanımsız</text>`;
  });
  s += '</svg>';
  const hint = opts.better ? (opts.better === 'low' ? '↓ düşük daha iyi' : '↑ yüksek daha iyi') : '';
  return `<figure class="chart"><figcaption>${esc(title)} <span class="muted">(${esc(unit)}) ${hint}</span></figcaption>${s}</figure>`;
}

export interface Series { name: string; color: string; values: number[]; }

/** Kare indeksine göre çizgi grafik (ör. konum hatası birikimi). Crosshair + ipucu. */
export function lineChart(host: HTMLElement, title: string, unit: string, series: Series[], xLabel = 'Kare') {
  const n = Math.max(0, ...series.map((s) => s.values.length));
  const all = series.flatMap((s) => s.values.filter(Number.isFinite));
  const max = niceMax(all.length ? Math.max(...all) : 1);
  const W = 640, H = 240, l = 46, r = 110, t = 10, b = 30;
  const x = (i: number) => l + (n > 1 ? (i / (n - 1)) * (W - l - r) : 0);
  const y = (v: number) => t + (1 - v / max) * (H - t - b);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">`;
  for (let k = 0; k <= 4; k++) { const v = (k / 4) * max; s += `<line x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${l - 6}" y="${y(v) + 4}" class="axis" text-anchor="end">${fmt(v, max < 10 ? 1 : 0)}</text>`; }
  s += `<text x="${(l + W - r) / 2}" y="${H - 4}" class="axis" text-anchor="middle">${esc(xLabel)}</text>`;
  const labels: { y: number; name: string; color: string }[] = [];
  for (const se of series) {
    let dpath = '', pen = false;
    se.values.forEach((v, i) => { if (Number.isFinite(v)) { dpath += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; } else pen = false; });
    s += `<path d="${dpath}" fill="none" stroke="${se.color}" stroke-width="2" stroke-linejoin="round"/>`;
    const lastI = se.values.map((v, i) => (Number.isFinite(v) ? i : -1)).filter((i) => i >= 0).pop();
    if (lastI != null && series.length <= 4) labels.push({ y: y(se.values[lastI]), name: se.name, color: se.color });
  }
  // doğrudan etiketler (≤4 seri), çakışmayı önlemek için aralıkla
  labels.sort((a, c) => a.y - c.y);
  for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 13) labels[i].y = labels[i - 1].y + 13;
  for (const lb of labels) s += `<circle cx="${W - r + 8}" cy="${lb.y - 4}" r="4" fill="${lb.color}"/><text x="${W - r + 16}" y="${lb.y}" class="lbl">${esc(lb.name.split(' ')[0])}</text>`;
  s += `<line class="xhair" x1="0" x2="0" y1="${t}" y2="${H - b}" style="display:none"/><rect class="hit" x="${l}" y="${t}" width="${W - l - r}" height="${H - t - b}" fill="transparent"/></svg>`;
  const legend = series.length >= 2 ? `<div class="legend">${series.map((se) => `<span><i style="background:${se.color}"></i>${esc(se.name)}</span>`).join('')}</div>` : '';
  host.innerHTML = `<figure class="chart"><figcaption>${esc(title)} <span class="muted">(${esc(unit)})</span></figcaption>${legend}${s}</figure>`;
  const svg = host.querySelector('svg')!, hit = svg.querySelector('.hit')!, xh = svg.querySelector('.xhair') as SVGLineElement;
  hit.addEventListener('mousemove', (e) => {
    const me = e as MouseEvent;
    const pt = svg.getBoundingClientRect();
    const sx = ((me.clientX - pt.left) / pt.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((sx - l) / (W - l - r)) * (n - 1))));
    xh.setAttribute('x1', String(x(i))); xh.setAttribute('x2', String(x(i))); xh.style.display = '';
    showTip(me, `<b>${esc(xLabel)} ${i}</b><br>` + series.map((se) => `<i class="sw" style="background:${se.color}"></i>${esc(se.name)}: ${fmt(se.values[i], 2)} ${esc(unit)}`).join('<br>'));
  });
  hit.addEventListener('mouseleave', () => { xh.style.display = 'none'; hideTip(); });
}

export interface Pt { x: number; y: number; label: string; detail: string; pareto: boolean; }

/** Maliyet-hata saçılımı; Pareto sınırı çizgiyle gösterilir. */
export function scatter(title: string, xUnit: string, yUnit: string, pts: Pt[]): string {
  if (!pts.length) return `<figure class="chart"><figcaption>${esc(title)}</figcaption><p class="muted small">Henüz donanım profili kayıtlı sentetik deney yok.</p></figure>`;
  const W = 640, H = 300, l = 60, r = 20, t = 12, b = 40;
  const xm = niceMax(Math.max(...pts.map((p) => p.x)) * 1.05), ym = niceMax(Math.max(...pts.map((p) => p.y)) * 1.05);
  const X = (v: number) => l + (v / xm) * (W - l - r), Y = (v: number) => t + (1 - v / ym) * (H - t - b);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">`;
  for (let k = 0; k <= 4; k++) {
    s += `<line x1="${l}" x2="${W - r}" y1="${Y(k / 4 * ym)}" y2="${Y(k / 4 * ym)}" class="grid"/><text x="${l - 6}" y="${Y(k / 4 * ym) + 4}" class="axis" text-anchor="end">${fmt(k / 4 * ym, ym < 10 ? 1 : 0)}</text>`;
    s += `<text x="${X(k / 4 * xm)}" y="${H - 22}" class="axis" text-anchor="middle">${fmt(k / 4 * xm / 1000, 0)}k</text>`;
  }
  s += `<text x="${(l + W - r) / 2}" y="${H - 4}" class="axis" text-anchor="middle">${esc(xUnit)}</text><text x="12" y="${t + 4}" class="axis">${esc(yUnit)}</text>`;
  const front = pts.filter((p) => p.pareto).sort((a, c) => a.x - c.x);
  if (front.length > 1) s += `<path d="${front.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)},${Y(p.y)}`).join('')}" fill="none" stroke="var(--s1)" stroke-width="2" stroke-dasharray="4 3"/>`;
  for (const p of pts) s += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.pareto ? 6 : 5}" fill="${p.pareto ? 'var(--s1)' : 'var(--muted-mark)'}" stroke="var(--surface)" stroke-width="2" data-tip="<b>${esc(p.label)}</b><br>${esc(p.detail)}"/>`;
  s += '</svg>';
  return `<figure class="chart"><figcaption>${esc(title)}</figcaption><div class="legend"><span><i style="background:var(--s1)"></i>Pareto-optimal</span><span><i style="background:var(--muted-mark)"></i>Daha avantajlı alternatifi var</span></div>${s}</figure>`;
}

export function mountTips(root: Element) { bindTips(root); }
