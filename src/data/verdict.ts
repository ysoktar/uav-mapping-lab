// Ölçütlerin "iyi mi kötü mü" yorumu. Eşikler kaba ve bizim seçimimiz; sayfada açıkça yazılır.
// Renk tek başına anlam taşımaz: her etikette simge (✓ ~ ✕) ve kelime de vardır.
import { esc } from '../ui/dom';

export type Level = 'iyi' | 'orta' | 'kotu';
export interface Verdict { level: Level; text: string }

const ICON: Record<Level, string> = { iyi: '✓', orta: '~', kotu: '✕' };
const WORD: Record<Level, string> = { iyi: 'İyi', orta: 'İdare eder', kotu: 'Kötü' };

/** Bu uçuşta drone yaklaşık 2 saniyede bir fotoğraf çekti; işlem bundan kısaysa uçuş sırasında yetişir. */
export const PHOTO_INTERVAL_MS = 2000;

export interface Scale { key: string; title: string; unit: string; better: string; bands: [number, Level, string][] }

/** Eşik tablosu: [üst sınır, seviye, anlamı]. Değer sınırın altındaysa o seviyededir. */
export const SCALES: Record<'mapErr' | 'seam' | 'drift' | 'match' | 'speed', Scale> = {
  seam: { key: 'seam', title: 'Dikiş hatası', unit: 'm', better: 'düşük olan iyi', bands: [
    [0.15, 'iyi', 'Dikişler fark edilmez; harita tek parça fotoğraf gibi görünür'],
    [0.5, 'orta', 'Yakından bakınca yol kenarları kırık, nesneler çift görünür'],
    [Infinity, 'kotu', 'Dikişler uzaktan bile görünür; harita parça parça durur'],
  ] },
  mapErr: { key: 'mapErr', title: 'Harita hatası', unit: 'm', better: 'düşük olan iyi', bands: [
    [1, 'iyi', 'Arazide bir şeyi haritaya bakarak bulmaya yeter'],
    [3, 'orta', 'Kabaca doğru yeri gösterir; küçük nesneler kayar'],
    [Infinity, 'kotu', 'Yanlış ağacı, yanlış yolu gösterebilir'],
  ] },
  drift: { key: 'drift', title: '100 m\'de sapma (GPS\'siz)', unit: 'm', better: 'düşük olan iyi', bands: [
    [5, 'iyi', 'GPS kısa süre kesilse harita bozulmaz'],
    [20, 'orta', 'Kısa kesintide idare eder, uzun kesintide bozulur'],
    [Infinity, 'kotu', 'GPS olmadan kısa sürede kullanılmaz hale gelir'],
  ] },
  match: { key: 'match', title: 'Eşleşen fotoğraf', unit: '%', better: 'yüksek olan iyi', bands: [
    [60, 'kotu', 'Fotoğrafların çoğu birleştirilemiyor'],
    [90, 'orta', 'Arada kopukluklar var'],
    [Infinity, 'iyi', 'Neredeyse her fotoğraf bir öncekine bağlanıyor'],
  ] },
  speed: { key: 'speed', title: 'Fotoğraf başına süre', unit: 'ms', better: 'düşük olan iyi', bands: [
    [PHOTO_INTERVAL_MS, 'iyi', 'Uçuş sırasında yetişir (drone 2 sn\'de bir fotoğraf çekiyor)'],
    [Infinity, 'orta', 'Uçuş sırasında yetişmez; uçuştan sonra işlenir'],
  ] },
};

export function judge(scale: keyof typeof SCALES, v: number): Verdict | null {
  if (!Number.isFinite(v)) return null;
  const s = SCALES[scale];
  const x = scale === 'match' ? v * 100 : v;
  const b = s.bands.find(([lim]) => x < lim) ?? s.bands[s.bands.length - 1];
  return { level: b[1], text: b[2] };
}

/** Küçük etiket: simge + kelime; üzerine gelince anlamı. */
export function badge(v: Verdict | null, short = false): string {
  if (!v) return '';
  return `<span class="badge ${v.level}" title="${esc(v.text)}"><i aria-hidden="true">${ICON[v.level]}</i>${short ? '' : WORD[v.level]}</span>`;
}

/** "Nasıl okunur" kutusu: her ölçüt için eşikler ve anlamları. */
export function legendCard(keys: (keyof typeof SCALES)[]): string {
  const row = (s: Scale) => {
    let lo = 0;
    const cells = s.bands.map(([lim, lv, txt]) => {
      const fmtv = (n: number) => (s.unit === 'ms' ? `${n / 1000} sn` : `${n} ${s.unit === '%' ? '' : s.unit}`.trim());
      const range = s.unit === '%' ? (lim === Infinity ? `%${lo} ve üstü` : lo === 0 ? `%${lim}'ın altı` : `%${lo}–${lim}`)
        : lim === Infinity ? `${fmtv(lo)}'den fazla` : lo === 0 ? `${fmtv(lim)}'ye kadar` : `${fmtv(lo)}–${fmtv(lim)}`;
      lo = lim;
      return `<li>${badge({ level: lv, text: txt })} <b>${esc(range)}</b> <span class="muted">${esc(txt)}</span></li>`;
    });
    return `<div><h3>${esc(s.title)} <small class="muted">(${esc(s.better)})</small></h3><ul class="scale">${cells.join('')}</ul></div>`;
  };
  return `<section class="card howto"><h2>Sayılar nasıl okunur?</h2>
    <p class="muted">Her sayının yanında bir etiket var: ${badge({ level: 'iyi', text: '' })} ${badge({ level: 'orta', text: '' })} ${badge({ level: 'kotu', text: '' })}.
    Sınırlar kaba ve bizim seçimimiz; amaç sayıyı bir anlama bağlamak.</p>
    <div class="howgrid">${keys.map((k) => row(SCALES[k])).join('')}</div></section>`;
}
