"""Dikiş (stitching) kalitesini ölçmek için bağımsız eşleşmeler üretir.

Örtüşen her fotoğraf çifti için (ardışık olmayanlar, yani yan şeritler dahil) SIFT + RANSAC ile
güvenilir ortak noktalar bulunur. Tarayıcıdaki yöntemler bu noktaları kullanmaz; yalnızca ölçüm içindir:
bir yöntemin haritasında aynı nokta iki fotoğraftan iki farklı yere düşüyorsa harita orada "dikişli" görünür.

Kullanım: python3 scripts/seams_helenenschacht.py
Çıktı: public/data/helenenschacht/seams.json  {"width": 960, "pairs": [[i, j, [x_i, y_i, x_j, y_j, ...]], ...]}
"""
import json, math, os, random
import cv2
import numpy as np

root = os.path.join(os.path.dirname(__file__), '..', 'public', 'data', 'helenenschacht')
meta = json.load(open(os.path.join(root, 'meta.json')))
fr = meta['frames']
n = len(fr)

def ground_center(f):
    # kamera ~10° eğik: görüntü merkezi zeminde yaw yönünde alt*tan(eğim) kadar ileride
    tilt = math.radians(90 + f['gimbalPitch'])
    d = f['relAlt'] * math.tan(tilt)
    yaw = math.radians(f['gimbalYaw'])
    return f['east'] + d * math.sin(yaw), f['north'] + d * math.cos(yaw)

centers = [ground_center(f) for f in fr]
sift = cv2.SIFT_create(4000)
feats = []
for f in fr:
    g = cv2.imread(os.path.join(root, f['file']), cv2.IMREAD_GRAYSCALE)
    feats.append(sift.detectAndCompute(g, None))
matcher = cv2.BFMatcher(cv2.NORM_L2)
rnd = random.Random(1)
pairs = []
for i in range(n):
    for j in range(i + 1, n):
        if math.dist(centers[i], centers[j]) > 40: continue
        (ka, da), (kb, db) = feats[i], feats[j]
        if da is None or db is None: continue
        mm = matcher.knnMatch(da, db, k=2)
        good = [m for m, s in (x for x in mm if len(x) == 2) if m.distance < 0.75 * s.distance]
        if len(good) < 40: continue
        a = np.float32([ka[m.queryIdx].pt for m in good]); b = np.float32([kb[m.trainIdx].pt for m in good])
        H, mask = cv2.findHomography(a, b, cv2.RANSAC, 2.0)
        if H is None: continue
        inl = [k for k in range(len(good)) if mask[k]]
        if len(inl) < 40: continue
        # 4x4 ızgarada dengeli dağılmış en fazla 32 nokta
        cells = {}
        for k in inl: cells.setdefault((int(a[k][0] // 240), int(a[k][1] // 180)), []).append(k)
        pick = []
        while len(pick) < 32 and any(cells.values()):
            for c in list(cells):
                if cells[c]: pick.append(cells[c].pop(rnd.randrange(len(cells[c]))))
        pts = []
        for k in pick[:32]: pts += [round(float(a[k][0]), 1), round(float(a[k][1]), 1), round(float(b[k][0]), 1), round(float(b[k][1]), 1)]
        pairs.append([i, j, pts])
    print(i, len(pairs), flush=True) if i % 20 == 0 else None
json.dump({'width': meta['width'], 'method': 'SIFT 4000 + oran testi 0.75 + RANSAC 2 px, en az 40 iç nokta', 'pairs': pairs},
          open(os.path.join(root, 'seams.json'), 'w'), separators=(',', ':'))
print('çift', len(pairs), 'ardışık olmayan', sum(1 for p in pairs if p[1] - p[0] > 1))
