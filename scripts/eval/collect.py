"""Bütün veri setlerinin eval.json çıktılarını sitenin okuduğu tek dosyada toplar.
Kullanım: python collect.py <iş klasörü>  ->  public/data/tradestudy.json
"""
import json, sys
from pathlib import Path

work = Path(sys.argv[1])
out = Path(__file__).resolve().parents[2] / 'public' / 'data' / 'tradestudy.json'

# Veri setlerinin kimliği (kaynak, lisans, platform). Sayılar eval.json'dan gelir.
INFO = {
    'helenenschacht': {'title': 'Helenenschacht orman yolu', 'terrain': 'Ağaçlık, eğimli orman yolu', 'platform': 'Çok rotorlu (Autel EVO II Pro RTK)', 'gps': 'RTK',
                       'source': 'https://github.com/OpenDroneMap/odm_data_helenenschacht', 'license': 'GPL-3.0', 'gcp': True},
    'waterbury': {'title': 'Waterbury', 'terrain': 'Kasaba kenarı, yol, bina, ağaç', 'platform': 'Sabit kanat (senseFly eBee, Sony WX220)', 'gps': 'RTK',
                  'source': 'https://github.com/OpenDroneMap/odm_data_waterbury', 'license': 'ODMData', 'gcp': False},
    'wietrznia': {'title': 'Wietrznia taş ocağı', 'terrain': 'Engebeli taş ocağı, kayalık, ağaç', 'platform': 'Çok rotorlu (DJI Phantom 3)', 'gps': 'Sıradan',
                  'source': 'https://github.com/merkato/odm_wietrznia', 'license': 'MIT', 'gcp': False},
    'sheffield': {'title': 'Sheffield Cross', 'terrain': 'Park, yollar, ağaç kümeleri; kamera 15° eğik', 'platform': 'Çok rotorlu (DJI Phantom 3)', 'gps': 'Sıradan',
                  'source': 'https://github.com/pierotofy/drone_dataset_sheffield_cross', 'license': 'Kamu malı (Unlicense)', 'gcp': True},
    'lewis': {'title': 'Lewis', 'terrain': 'Kırsal alan', 'platform': 'Canon S100', 'gps': 'Sıradan',
              'source': 'https://github.com/OpenDroneMap/odm_data_lewis', 'license': 'CC0-1.0', 'gcp': False},
    'seneca': {'title': 'Seneca tarlaları', 'terrain': 'Düz tarla, az doku (yakın kızılötesi kamera)', 'platform': 'Canon ELPH 300 HS (NIR)', 'gps': 'Sıradan',
               'source': 'https://github.com/OpenDroneMap/odm_data_seneca', 'license': 'ODMData (Ohio DOT)', 'gcp': False},
}

sets = []
for d in sorted(work.iterdir()):
    e = d / 'eval.json'
    if not e.exists(): continue
    ev = json.loads(e.read_text())
    import pycolmap  # odak uzaklığı (piksel) -> 960 px'te yerde piksel boyu
    rec = pycolmap.Reconstruction(str(d / 'sparse'))
    cam = next(iter(rec.cameras.values())); f = cam.params[0]
    gsd = ev['aglM'] / f
    res = {}
    for g, r in ev['results'].items():
        res[g] = {m: {k: round(v, 4) if isinstance(v, float) else v for k, v in mv.items()} | {'seamPx': round(mv['seam'] / gsd, 2)} for m, mv in r.items()}
    sets.append({'id': d.name, **INFO.get(d.name, {'title': d.name}), 'images': ev['images'], 'registered': ev['registered'], 'pairs': ev['pairs'], 'points': ev['points'],
                 'aglM': round(ev['aglM'], 1), 'reliefM': round(ev['reliefM'], 1), 'gsdCm960': round(gsd * 100, 2), 'refFitM': round(ev['refFitM'], 3),
                 'sfm': ev['sfm'], 'imu': ev['imu'], 'results': res})
json.dump({'format': 'uav-mapping-lab/tradestudy', 'methods': {
    'gps': 'Yalnız GPS + IMU, düz zemine izdüşüm (uçuşta canlı)',
    'toplu': '2B toplu hizalama (uçuş sonrası)',
    'sfm_duz': 'Fotogrametri (SfM) + tek düz zemine ortofoto (kötümser sınır)',
    'sfm_dsm': 'Fotogrametri (SfM) + yüzey modeline ortofoto (iyimser sınır; ODM/Metashape bu ikisinin arasında)'},
    'grades': {'rtk': 'RTK (σ 0,02 m)', 'cift': 'Çift frekanslı (σ 1 m)', 'siradan': 'Sıradan (σ 2,5 m)'}, 'datasets': sets}, open(out, 'w'), indent=1)
print(out, len(sets), 'veri seti')
