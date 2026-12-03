// Küçük SVG grafik bileşenleri: yatay çubuk, çizgi, saçılım. Hover ipucu + tablo görünümü.
import { esc, fmt } from './dom';
import type { AlgoId } from '../lab/types';

// Kategorik renkler sabit sırayla ve varlığa bağlı atanır (algoritma -> renk asla değişmez).
export const ALGO_COLOR: Record<AlgoId, string> = {
  orb: 'var(--s1)', akaze: 'var(--s2)', lk: 'var(--s3)', sp_lg: 'var(--s5)', disk_lg: 'var(--s8)', gnss_imu: 'var(--s6)', fusion: 'var(--s7)', toplu: 'var(--s4)',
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

export function niceMax(v: number) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

export interface Series { name: string; color: string; values: number[]; }

/** Kare indeksine göre çizgi grafik (ör. konum hatası birikimi). Crosshair + ipucu. */
export function lineChart(host: HTMLElement, title: string, unit: string, series: Series[], xLabel = 'Kare', yCap = Infinity, opts: { fixedMax?: number; compact?: boolean } = {}) {
  const n = Math.max(0, ...series.map((s) => s.values.length));
  const all = series.flatMap((s) => s.values.filter(Number.isFinite));
  const raw = all.length ? Math.max(...all) : 1;
  const clipped = raw > Math.min(yCap, opts.fixedMax ?? Infinity);
  const max = opts.fixedMax ?? niceMax(Math.min(raw, yCap));
  const W = opts.compact ? 520 : 960, H = opts.compact ? 230 : 300, l = 46, r = series.length > 1 ? 130 : 16, t = 10, b = 30;
  const x = (i: number) => l + (n > 1 ? (i / (n - 1)) * (W - l - r) : 0);
  const y = (v: number) => t + (1 - Math.min(v, max) / max) * (H - t - b);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">`;
  for (let k = 0; k <= 4; k++) { const v = (k / 4) * max; s += `<line x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${l - 6}" y="${y(v) + 4}" class="axis" text-anchor="end">${fmt(v, max < 10 ? 1 : 0)}</text>`; }
  s += `<text x="${(l + W - r) / 2}" y="${H - 4}" class="axis" text-anchor="middle">${esc(xLabel)}</text>`;
  const labels: { y: number; name: string; color: string }[] = [];
  for (const se of series) {
    let dpath = '', pen = false;
    se.values.forEach((v, i) => { if (Number.isFinite(v)) { dpath += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; } else pen = false; });
    s += `<path d="${dpath}" fill="none" stroke="${se.color}" stroke-width="2" stroke-linejoin="round"/>`;
    const lastI = se.values.map((v, i) => (Number.isFinite(v) ? i : -1)).filter((i) => i >= 0).pop();
    if (lastI != null && series.length > 1 && series.length <= 4) labels.push({ y: y(se.values[lastI]), name: se.name, color: se.color });
  }
  // doğrudan etiketler (≤4 seri), çakışmayı önlemek için aralıkla
  labels.sort((a, c) => a.y - c.y);
  for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 13) labels[i].y = labels[i - 1].y + 13;
  for (const lb of labels) s += `<circle cx="${W - r + 8}" cy="${lb.y - 4}" r="4" fill="${lb.color}"/><text x="${W - r + 16}" y="${lb.y}" class="lbl">${esc(lb.name.split(' ')[0])}</text>`;
  s += `<line class="xhair" x1="0" x2="0" y1="${t}" y2="${H - b}" style="display:none"/><rect class="hit" x="${l}" y="${t}" width="${W - l - r}" height="${H - t - b}" fill="transparent"/></svg>`;
  const legend = series.length >= 2 && !opts.compact ? `<div class="legend">${series.map((se) => `<span><i style="background:${se.color}"></i>${esc(se.name)}</span>`).join('')}</div>` : '';
  host.innerHTML = `<figure class="chart"><figcaption>${esc(title)} <span class="muted">(${esc(unit)})</span></figcaption>${legend}${s}${clipped && !opts.compact ? `<p class="small muted">Ölçek ${fmt(max, 0)} ${esc(unit)}'de kesildi (en yüksek değer ${fmt(raw, 0)} ${esc(unit)}); gerçek değerler üzerine gelince görünür.</p>` : ''}</figure>`;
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

export function mountTips(root: Element) { bindTips(root); }
