// Sitede geçen teknik terimlerin günlük dille açıklamaları. Konuyu bilmeyen biri okuyabilsin diye.
import { esc } from '../ui/dom';

export const GLOSSARY: Record<string, { name: string; short: string }> = {
  gnss: { name: 'GNSS (GPS)', short: "Uydulardan konum bulan alıcı. GPS bunun en bilinen örneği. Sıradan bir alıcı birkaç metre yanılabilir." },
  rtk: { name: 'RTK GPS', short: "GPS'in düzeltilmiş hali. Yerdeki bir sabit istasyon (ya da internetten alınan düzeltme servisi) uydu hatalarını anlık hesaplayıp drone'a gönderir; konum 1–2 cm hassasiyete iner. Sıradan GPS'ten pahalıdır." },
  imu: { name: 'IMU', short: "Drone'un ne kadar eğildiğini ve hangi yöne döndüğünü ölçen küçük sensör (telefonlardaki ekran döndürme sensörünün gelişmişi)." },
  gimbal: { name: 'Gimbal', short: "Kamerayı motorlarla sabit tutan tutucu. Drone sallansa da kamera hep aşağı bakar, görüntü titremez." },
  gcp: { name: 'Kontrol noktası', short: "Yere işaretlenip yeri hassas ölçülmüş nokta. Haritada bu noktalar gerçek yerinde mi diye bakarak doğruluğu ölçüyoruz." },
  eslestirme: { name: 'Görüntü eşleştirme', short: "Art arda çekilmiş iki fotoğrafta aynı noktaları (ağaç, yol kenarı…) bulup fotoğrafları birbirine doğru oturtmak. Haritayı fotoğraflardan böyle birleştiriyoruz." },
  orb: { name: 'ORB, AKAZE, optik akış', short: "Klasik görüntü eşleştirme yöntemleri. Hızlıdır, küçük bilgisayarlarda (Raspberry Pi, Jetson) çalışır." },
  derin: { name: 'Yapay zekâlı (derin öğrenme) eşleştirme', short: "Görüntü eşleştirmeyi yapay zekâ modeliyle yapar (SuperPoint/DISK + LightGlue). Daha doğru ama çok daha yavaş; ekran kartı (GPU) ister." },
  ortusme: { name: 'Örtüşme', short: "Art arda iki fotoğrafın yüzde kaçının aynı yeri gösterdiği. Yüksek örtüşme = fotoğraflar sık çekilmiş." },
  sapma: { name: '100 m\'de sapma', short: "GPS'e hiç bakmadan, sadece fotoğrafları birbirine ekleyerek 100 m ilerlesek haritada kaç metre yanlış yerde olurduk." },
  dikis: { name: 'Dikiş hatası', short: "İki fotoğrafın birleştiği yerde aynı şeyin (yol kenarı, ağaç) haritada iki ayrı yere düşmesi. Büyükse yollar kırık, nesneler çift görünür. SUAS hakemi haritaya bakınca ilk bunu görür." },
  toplu: { name: 'Toplu hizalama', short: "Uçuş bittikten sonra bütün fotoğrafları aynı anda hizalamak: yan yana şeritlerdeki örtüşmeler de kullanılır, böylece dikişler kapanır. Uçuş sırasında değil, inişten sonra yapılır." },
  fuzyon: { name: 'Füzyon', short: "GPS ve görüntü eşleştirmeyi birlikte kullanmak: görüntü kısa vadede düzgün, GPS uzun vadede doğru." },
  mozaik: { name: 'Mozaik', short: "Bütün fotoğrafları yan yana yapıştırarak elde edilen tek büyük harita görüntüsü." },
  shutter: { name: 'Rolling / global shutter', short: "Rolling shutter kameralar görüntüyü satır satır çeker; drone titrerken görüntü bükülür. Global shutter tek seferde çeker, bükülme olmaz." },
  rmse: { name: 'RMSE', short: "Hataların ortalaması (büyük hataları daha çok sayan türden). Düşük olan iyi." },
};

/** Terimi üzerine gelince/dokununca açıklama gösteren işaretli metne çevirir. */
export function term(key: keyof typeof GLOSSARY, label?: string): string {
  const g = GLOSSARY[key];
  return `<span class="term" tabindex="0" data-tip="${esc(`<b>${g.name}</b><br>${g.short}`)}">${esc(label ?? g.name)}</span>`;
}

/** Kısa terimler kutusu (Karşılaştırma sayfasının başı). */
export function glossaryBox(keys: (keyof typeof GLOSSARY)[]): string {
  return `<section class="card glossary"><h2>Önce birkaç terim</h2><dl>${keys.map((k) => `<div><dt>${esc(GLOSSARY[k].name)}</dt><dd>${esc(GLOSSARY[k].short)}</dd></div>`).join('')}</dl></section>`;
}
