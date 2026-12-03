"""ODMData helenenschacht (GPL-3.0) veri setinden web için küçültülmüş kareler ve RTK konumları üretir.
Kullanım: python3 scripts/prepare_helenenschacht.py <odm_data_helenenschacht klasörü>
Çıktı: public/data/helenenschacht/{000.jpg..., meta.json, LICENSE.txt}"""
import json, math, os, re, shutil, sys
from PIL import Image

src = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'data', 'helenenschacht')
os.makedirs(out, exist_ok=True)
W = 960

def xmp(path, key):
    with open(path, 'rb') as f: d = f.read(200000)
    m = re.search(rb'drone:' + key.encode() + rb'="([^"]*)"', d)
    return float(m.group(1)) if m else None

files = sorted(f for f in os.listdir(os.path.join(src, 'images')) if f.upper().endswith('.JPG'))
frames = []
lat0 = lon0 = None
for i, f in enumerate(files):
    p = os.path.join(src, 'images', f)
    lat, lon = xmp(p, 'GpsLatitude'), xmp(p, 'GpsLongtitude')
    if lat0 is None: lat0, lon0 = lat, lon
    # yerel doğu/kuzey metre (300 m'lik alanda eşdikdörtgen yaklaşımı yeterli)
    e = (lon - lon0) * math.cos(math.radians(lat0)) * 111320.0
    n = (lat - lat0) * 110540.0
    im = Image.open(p)
    exif_dt = im._getexif().get(36867)
    h = round(im.height * W / im.width)
    name = f'{i:03d}.jpg'
    if not os.path.exists(os.path.join(out, name)):
        im.resize((W, h), Image.LANCZOS).save(os.path.join(out, name), quality=78, optimize=True)
    frames.append({'file': name, 'source': f, 'time': exif_dt, 'east': round(e, 3), 'north': round(n, 3),
                   'relAlt': xmp(p, 'RelativeAltitude'), 'gimbalYaw': xmp(p, 'GimbalYawDegree'), 'gimbalPitch': xmp(p, 'GimbalPitchDegree'),
                   'rtkFlag': xmp(p, 'RtkFlag'), 'rtkStd': [xmp(p, 'RtkStdLon'), xmp(p, 'RtkStdLat')]})
    print(name, f, round(e, 1), round(n, 1))

full_w, focal = 5472, 4404.166667
# Yer kontrol noktaları (GCP): arazide ölçülmüş noktalar ve fotoğraflardaki piksel konumları.
# Kamera modelinden bağımsız doğrulama için kullanılır.
idx = {fr['source']: i for i, fr in enumerate(frames)}
gcps = []
for line in open(os.path.join(src, 'GCP', 'gcp_list.txt')).read().splitlines()[1:]:
    p = line.split()
    if len(p) < 7 or p[5] not in idx: continue
    lon, lat, elev, px, py = map(float, p[:5])
    gcps.append({'frame': idx[p[5]], 'id': p[6], 'x': round(px * W / full_w, 2), 'y': round(py * W / full_w, 2),
                 'east': round((lon - lon0) * math.cos(math.radians(lat0)) * 111320.0, 3), 'north': round((lat - lat0) * 110540.0, 3), 'elev': elev})
meta = {'name': 'helenenschacht', 'title': 'Helenenschacht orman yolu (Autel EVO II Pro RTK)',
        'source': 'https://github.com/OpenDroneMap/odm_data_helenenschacht', 'license': 'GPL-3.0',
        'author': 'Daniel Dobosi, OpenDroneMap ODMData', 'width': W, 'focalPx': focal * W / full_w,
        'origin': {'lat': lat0, 'lon': lon0}, 'frames': frames, 'gcps': gcps}
json.dump(meta, open(os.path.join(out, 'meta.json'), 'w'), indent=1)
shutil.copy(os.path.join(src, 'LICENSE'), os.path.join(out, 'LICENSE.txt'))
with open(os.path.join(out, 'README.md'), 'w') as f:
    f.write('Kaynak: OpenDroneMap ODMData / helenenschacht (Daniel Dobosi), GPL-3.0. '
            'Görüntüler 960 px genişliğe küçültülmüştür; konumlar EXIF/XMP RTK değerleridir. '
            'Üretim: scripts/prepare_helenenschacht.py\n')
