// Karşılaştırma sayfasının grafikleri: özet kutuları, nokta şeridi, saçılım, harita görünümü, ısı tablosu.
// Hepsi düz SVG/HTML; her işaretin üzerine gelince ipucu çıkar. Renkler CSS değişkenlerinden gelir.
import { esc, fmt } from './dom';
import { hideTip, niceMax, showTip } from './charts';

/** İyi / idare eder / kötü bölgeleri: [başlangıç, bitiş, seviye]. */
export type Zone = [number, number, 'iyi' | 'orta' | 'kotu'];
const ZONE_LABEL = { iyi: '✓ İyi', orta: '~ İdare eder', kotu: '✕ Kötü' };
const zoneFill = (lv: Zone[2]) => `var(--${lv === 'iyi' ? 'good' : lv === 'orta' ? 'warn' : 'bad'})`;

export interface Stat { value: string; label: string; note?: string; badge?: string }

export function statTiles(items: Stat[]): string {
  return `<div class="stats">${items.map((s) => `<div class="stat"><b>${s.value}</b><span>${s.label}</span>${s.note ? `<small>${s.note}</small>` : ''}${s.badge ?? ''}</div>`).join('')}</div>`;
}

function bindTips(root: Element) {
  root.querySelectorAll<SVGElement | HTMLElement>('[data-tip]').forEach((n) => {
    n.addEventListener('mousemove', (e) => showTip(e as MouseEvent, n.dataset.tip!));
    n.addEventListener('mouseleave', hideTip);
  });
}

// ---------------- nokta şeridi: her gözlem bir nokta, satır başına RMSE çizgisi ----------------

export interface StripRow { label: string; sub?: string; color: string; points: { v: number; tip: string }[]; summary: number; emphasis?: boolean }

export function dotStrip(host: HTMLElement, rows: StripRow[], unit: string, summaryName: string, zones: Zone[] = []) {
  const all = rows.flatMap((r) => r.points.map((p) => p.v));
  const max = niceMax(Math.max(...all, ...rows.map((r) => r.summary)));
  const W = 1000, l = 200, r = 60, rowH = 50, t = zones.length ? 30 : 8, b = 30, H = t + rows.length * rowH + b;
  const x = (v: number) => l + (Math.min(v, max) / max) * (W - l - r);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(summaryName)}">`;
  for (const [a, z, lv] of zones) {
    if (a >= max) continue;
    s += `<rect x="${x(a)}" y="${t - 4}" width="${x(z) - x(a)}" height="${H - b - t + 4}" fill="${zoneFill(lv)}" fill-opacity="0.10"/>`;
    s += `<text x="${x(a) + 6}" y="${t - 10}" class="zone ${lv}">${ZONE_LABEL[lv]}</text>`;
  }
  for (let k = 0; k <= 5; k++) {
    const v = (k / 5) * max;
    s += `<line x1="${x(v)}" x2="${x(v)}" y1="${t}" y2="${H - b}" class="grid"/><text x="${x(v)}" y="${H - b + 16}" class="axis" text-anchor="middle">${fmt(v, max < 5 ? 1 : 0)}</text>`;
  }
  s += `<text x="${(l + W - r) / 2}" y="${H - 2}" class="axis" text-anchor="middle">${esc(unit)}</text>`;
  rows.forEach((row, i) => {
    const cy = t + i * rowH + rowH / 2;
    s += `<text x="${l - 12}" y="${cy - (row.sub ? 3 : -4)}" class="lbl" text-anchor="end"${row.emphasis ? ' font-weight="600"' : ''}>${esc(row.label)}</text>`;
    if (row.sub) s += `<text x="${l - 12}" y="${cy + 12}" class="axis" text-anchor="end">${esc(row.sub)}</text>`;
    // gözlemler: dikeyde belirlenimci dağıtım (üst üste binmesin)
    row.points.forEach((p, k) => {
      const dy = ((k * 7919) % 17) / 16 - 0.5;
      s += `<circle cx="${x(p.v).toFixed(1)}" cy="${(cy + dy * 18).toFixed(1)}" r="4.5" fill="${row.color}" fill-opacity="0.55" stroke="var(--surface)" stroke-width="1.5" data-tip="${esc(p.tip)}"/>`;
    });
    const sx = x(row.summary);
    s += `<line x1="${sx}" x2="${sx}" y1="${cy - 15}" y2="${cy + 15}" stroke="var(--text)" stroke-width="2.5" stroke-linecap="round" data-tip="${esc(`<b>${row.label}</b><br>${summaryName}: ${fmt(row.summary, 2)} ${unit}`)}"/>`;
    s += `<text x="${sx}" y="${cy - 19}" class="val" text-anchor="middle" font-weight="600">${fmt(row.summary, 2)}</text>`;
  });
  s += '</svg>';
  host.innerHTML = `<figure class="chart">${s}<div class="legend"><span><i style="background:var(--text-2);border-radius:50%"></i>Tek bir kontrol noktası gözlemi</span><span><i style="background:var(--text);width:3px"></i>${esc(summaryName)}</span></div></figure>`;
  bindTips(host);
}

// ---------------- saçılım: hız (log) – doğruluk, aynı yöntemin noktaları çizgiyle bağlı ----------------

export interface ScatterSeries { name: string; color: string; points: { x: number; y: number; label: string; tip: string }[] }

export function scatter(host: HTMLElement, title: string, series: ScatterSeries[], xLabel: string, yLabel: string, opts: { yZones?: Zone[]; xLine?: { at: number; left: string; right: string } } = {}) {
  const pts = series.flatMap((s) => s.points);
  if (!pts.length) { host.innerHTML = ''; return; }
  const lx0 = Math.floor(Math.log10(Math.min(...pts.map((p) => p.x)))), lx1 = Math.ceil(Math.log10(Math.max(...pts.map((p) => p.x))));
  const ymax = Math.ceil(Math.max(...pts.map((p) => p.y)) * 1.08 / 20) * 20;
  const W = 1000, H = 420, l = 56, r = 190, t = 12, b = 42;
  const x = (v: number) => l + ((Math.log10(v) - lx0) / (lx1 - lx0)) * (W - l - r);
  const y = (v: number) => t + (1 - v / ymax) * (H - t - b);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">`;
  for (const [a, z, lv] of opts.yZones ?? []) {
    if (a >= ymax) continue;
    const y0 = y(Math.min(z, ymax)), y1 = y(a);
    s += `<rect x="${l}" y="${y0}" width="${W - r - l}" height="${y1 - y0}" fill="${zoneFill(lv)}" fill-opacity="0.10"/><text x="${l + 6}" y="${y1 - 6}" class="zone ${lv}">${ZONE_LABEL[lv]}</text>`;
  }
  if (opts.xLine) {
    const xl = x(opts.xLine.at);
    s += `<line x1="${xl}" x2="${xl}" y1="${t}" y2="${H - b}" stroke="var(--text-2)" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    s += `<text x="${xl - 6}" y="${t + 14}" class="axis" text-anchor="end">← ${esc(opts.xLine.left)}</text><text x="${xl + 6}" y="${t + 14}" class="axis">${esc(opts.xLine.right)} →</text>`;
  }
  for (let k = 0; k <= 4; k++) { const v = (k / 4) * ymax; s += `<line x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${l - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${fmt(v, 0)}</text>`; }
  for (let e = lx0; e <= lx1; e++) for (const m of [1, 2, 5]) {
    const v = m * 10 ** e; if (v < 10 ** lx0 || v > 10 ** lx1) continue;
    s += `<line x1="${x(v)}" x2="${x(v)}" y1="${t}" y2="${H - b}" class="grid"${m === 1 ? '' : ' stroke-dasharray="2 4"'}/><text x="${x(v)}" y="${H - b + 16}" class="axis" text-anchor="middle">${v >= 1000 ? fmt(v / 1000, 0) + ' s' : fmt(v, 0) + ' ms'}</text>`;
  }
  s += `<text x="${(l + W - r) / 2}" y="${H - 6}" class="axis" text-anchor="middle">${esc(xLabel)}</text>`;
  s += `<text transform="translate(14 ${(t + H - b) / 2}) rotate(-90)" class="axis" text-anchor="middle">${esc(yLabel)}</text>`;
  const labels: { x: number; y: number; name: string; color: string }[] = [];
  for (const se of series) {
    const ps = [...se.points].sort((a, c) => a.x - c.x);
    if (ps.length > 1) s += `<path d="${ps.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join('')}" fill="none" stroke="${se.color}" stroke-width="2" stroke-opacity="0.55"/>`;
    for (const p of ps) s += `<circle cx="${x(p.x).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="6" fill="${se.color}" stroke="var(--surface)" stroke-width="2" data-tip="${esc(p.tip)}"/>`;
    const last = ps[ps.length - 1];
    labels.push({ x: x(last.x), y: y(last.y), name: se.name, color: se.color });
  }
  // nokta etiketleri: sağ, sol, üst, alt sırasıyla ilk boş yere (noktalar ve diğer etiketlerle çakışmadan)
  const marks = pts.map((p) => ({ x: x(p.x), y: y(p.y) }));
  const boxes: [number, number, number, number][] = marks.map((m) => [m.x - 7, m.y - 7, m.x + 7, m.y + 7]);
  const hit = (b: [number, number, number, number]) => boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  for (const p of pts) {
    const mx = x(p.x), my = y(p.y), tw = p.label.length * 7 + 2;
    const cand: [number, number, string][] = [[mx + 10, my + 4, 'start'], [mx - 10, my + 4, 'end'], [mx, my - 11, 'middle'], [mx, my + 18, 'middle'], [mx + 10, my - 9, 'start'], [mx + 10, my + 17, 'start']];
    for (const [cx, cy, an] of cand) {
      const bx0 = an === 'start' ? cx : an === 'end' ? cx - tw : cx - tw / 2;
      const box: [number, number, number, number] = [bx0, cy - 10, bx0 + tw, cy + 2];
      if (hit(box) && cand.indexOf(cand.find((c) => c[0] === cx && c[1] === cy)!) < cand.length - 1) continue;
      boxes.push(box);
      s += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" class="val" text-anchor="${an}">${esc(p.label)}</text>`;
      break;
    }
  }
  // seri adları sağ kenarda, çakışmasın
  labels.sort((a, c) => a.y - c.y);
  for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 15) labels[i].y = labels[i - 1].y + 15;
  for (const lb of labels) s += `<circle cx="${W - r + 18}" cy="${lb.y - 4}" r="4" fill="${lb.color}"/><text x="${W - r + 26}" y="${lb.y}" class="lbl">${esc(lb.name)}</text>`;
  s += '</svg>';
  host.innerHTML = `<figure class="chart"><figcaption>${esc(title)}</figcaption><div class="legend">${series.map((se) => `<span><i style="background:${se.color}"></i>${esc(se.name)}</span>`).join('')}</div>${s}</figure>`;
  bindTips(host);
}

// ---------------- harita: mozaik + RTK yolu + yöntemin yolu + kontrol noktası hata okları ----------------

export interface MapVisual { image: string; w: number; h: number; truthPath: [number, number][]; estPath: [number, number][]; gcp: { id: string; err: number; est: [number, number]; truth: [number, number] }[] }

export function mapView(v: MapVisual, color: string, showEst: boolean): string {
  const path = (p: [number, number][]) => p.map(([a, b], i) => `${i ? 'L' : 'M'}${a},${b}`).join('');
  let s = `<svg viewBox="0 0 ${v.w} ${v.h}" class="mapsvg" role="img" aria-label="Harita">`;
  s += `<image href="${esc(v.image)}" x="0" y="0" width="${v.w}" height="${v.h}"/>`;
  s += `<path d="${path(v.truthPath)}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="5" stroke-linejoin="round"/>`;
  s += `<path d="${path(v.truthPath)}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>`;
  if (showEst) {
    s += `<path d="${path(v.estPath)}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="5" stroke-linejoin="round"/>`;
    s += `<path d="${path(v.estPath)}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`;
  }
  for (const g of v.gcp) {
    const tip = `<b>Kontrol noktası ${esc(g.id)}</b><br>Haritadaki kayma: ${fmt(g.err, 2)} m`;
    s += `<g data-tip="${esc(tip)}"><line x1="${g.truth[0]}" y1="${g.truth[1]}" x2="${g.est[0]}" y2="${g.est[1]}" stroke="#ffd60a" stroke-width="2.5"/>`;
    s += `<circle cx="${g.truth[0]}" cy="${g.truth[1]}" r="9" fill="none" stroke="#fff" stroke-width="2.5"/><circle cx="${g.truth[0]}" cy="${g.truth[1]}" r="9" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="1"/>`;
    s += `<circle cx="${g.est[0]}" cy="${g.est[1]}" r="4.5" fill="#ffd60a" stroke="#000" stroke-width="1"/><circle cx="${g.truth[0]}" cy="${g.truth[1]}" r="16" fill="transparent"/></g>`;
  }
  return s + '</svg>';
}

export function bindMapTips(root: Element) { bindTips(root); }
