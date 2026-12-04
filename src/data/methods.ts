// GPS türleri, yöntemler ve kıyaslama senaryoları arasındaki eşleme.
// Hem Karar sayfası hem yapay zekâ dışa aktarımı (vite.config.ts → ai/catalog.json) bunu kullanır.
import type { AlgoId } from '../lab/types';

export type Grade = 'rtk' | 'cift' | 'siradan';
export const GRADES: Grade[] = ['rtk', 'cift', 'siradan'];
export const SC: Record<Grade, [string, string]> = {
  rtk: ['gercek-960', 'gercek-960-fuse'], cift: ['gercek-960-cift', 'gercek-960-cift-fuse'], siradan: ['gercek-960-gnss', 'gercek-960-gnss-fuse'],
};
export const GRADE_INFO: Record<Grade, { name: string; part: string; what: string; setup: string }> = {
  rtk: { name: 'RTK GPS', part: 'f9p', what: 'Santimetre düzeyi; yerde baz istasyonu ister', setup: 'Sahada baz istasyonu kurulur (45 dakikanın içinde)' },
  cift: { name: 'Çift frekanslı GPS', part: 'f9p_solo', what: '~1 m; aynı kart, baz istasyonu yok', setup: 'Ek kurulum yok' },
  siradan: { name: 'Sıradan GPS', part: 'm10', what: '~2–4 m; tek frekans', setup: 'Ek kurulum yok' },
};

export interface Method { name: string; short: string; algo: AlgoId; from: 'base' | 'fuse'; kind: 'yok' | 'cpu' | 'dl'; post?: boolean }
export const METHODS: Method[] = [
  { name: 'Yalnız GPS (fotoğraf eşleştirme yok)', short: 'yalnız GPS', algo: 'gnss_imu', from: 'base', kind: 'yok' },
  { name: 'GPS + ORB', short: 'ORB', algo: 'fusion', from: 'base', kind: 'cpu' },
  { name: 'GPS + AKAZE', short: 'AKAZE', algo: 'akaze', from: 'fuse', kind: 'cpu' },
  { name: 'GPS + optik akış', short: 'optik akış', algo: 'lk', from: 'fuse', kind: 'cpu' },
  { name: 'GPS + SuperPoint + LightGlue (yapay zekâ)', short: 'SuperPoint', algo: 'sp_lg', from: 'fuse', kind: 'dl' },
  { name: 'Toplu hizalama (uçuştan sonra)', short: 'toplu hizalama', algo: 'toplu', from: 'base', kind: 'cpu', post: true },
];
