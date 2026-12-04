"""Bir drone veri setini değerlendirmeye hazırlar (her aşama önbelleklenir):
  1) fotoğrafları 960 px'e küçültür, EXIF/XMP'den GPS ve açıları okur  -> <iş>/images, <iş>/exif.json
  2) SfM (pycolmap, GPS kullanmadan, ardışık olmayan çiftler dahil eşleştirme)      -> <iş>/sparse
  3) ölçüm için bağımsız ortak noktalar (OpenCV SIFT + temel matris RANSAC)        -> <iş>/seams.json
Kullanım: python build.py <ad> <kaynak görüntü klasörü> <iş klasörü> [--max N] [--every K]
Gerekenler: pip install pycolmap opencv-python-headless numpy exifread pillow
"""
import argparse, json, math, os, random, re, time
from pathlib import Path
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('name'); ap.add_argument('src'); ap.add_argument('work')
ap.add_argument('--max', type=int, default=0, help='en fazla bu kadar fotoğraf (0: hepsi)')
ap.add_argument('--every', type=int, default=1, help='her K fotoğraftan birini al')
ap.add_argument('--min-pitch', type=float, default=-60, help='bundan daha eğik (gimbal) fotoğrafları at')
a = ap.parse_args()
W = 960
work = Path(a.work) / a.name; work.mkdir(parents=True, exist_ok=True)
imgdir = work / 'images'
log = {}

def xmp_num(d, *keys):
    for k in keys:
        m = re.search(rb'(?:drone-dji|drone|Camera|crs|sensefly):' + k.encode() + rb'(?:="|>)\s*([-+0-9.eE]+)', d)
        if m: return float(m.group(1))
    return None

# ---- 1) küçült + EXIF
if not (work / 'exif.json').exists():
    import exifread
    from PIL import Image
    imgdir.mkdir(exist_ok=True)
    files = sorted(f for f in os.listdir(a.src) if f.lower().endswith(('.jpg', '.jpeg')))[::a.every]
    if a.max: files = files[:a.max]
    rows = []
    for f in files:
        p = os.path.join(a.src, f)
        with open(p, 'rb') as fh: t = exifread.process_file(fh, details=False)
        with open(p, 'rb') as fh: d = fh.read(400000)
        def dms(v, ref):
            if v is None: return None
            x = [float(q.num) / float(q.den) for q in v.values]; s = x[0] + x[1] / 60 + x[2] / 3600
            return -s if ref and str(ref) in ('S', 'W') else s
        lat = dms(t.get('GPS GPSLatitude'), t.get('GPS GPSLatitudeRef')); lon = dms(t.get('GPS GPSLongitude'), t.get('GPS GPSLongitudeRef'))
        alt = t.get('GPS GPSAltitude'); alt = float(alt.values[0].num) / float(alt.values[0].den) if alt else None
        lat = xmp_num(d, 'GpsLatitude') or lat; lon = xmp_num(d, 'GpsLongitude', 'GpsLongtitude') or lon
        f35 = t.get('EXIF FocalLengthIn35mmFilm'); f35 = float(f35.values[0]) if f35 and f35.values[0] else None
        fmm = t.get('EXIF FocalLength'); fmm = float(fmm.values[0].num) / float(fmm.values[0].den) if fmm else None
        pitch = xmp_num(d, 'GimbalPitchDegree')
        if pitch is not None and pitch > a.min_pitch: continue
        im = Image.open(p); w0, h0 = im.size
        name = f'{len(rows):03d}.jpg'
        im.resize((W, round(h0 * W / w0)), Image.LANCZOS).save(imgdir / name, quality=85)
        rows.append({'file': name, 'source': f, 'lat': lat, 'lon': lon, 'alt': alt, 'relAlt': xmp_num(d, 'RelativeAltitude'),
                     'gimbalYaw': xmp_num(d, 'GimbalYawDegree'), 'gimbalPitch': pitch, 'flightYaw': xmp_num(d, 'FlightYawDegree', 'Yaw'),
                     'flightPitch': xmp_num(d, 'FlightPitchDegree', 'Pitch'), 'flightRoll': xmp_num(d, 'FlightRollDegree', 'Roll'),
                     'gpsAcc': xmp_num(d, 'GPSXYAccuracy', 'RtkStdLat'), 'model': str(t.get('Image Model', '')), 'f35': f35, 'fmm': fmm, 'w0': w0, 'h0': h0})
    lat0, lon0 = rows[0]['lat'], rows[0]['lon']
    for r in rows:
        r['east'] = (r['lon'] - lon0) * math.cos(math.radians(lat0)) * 111320.0
        r['north'] = (r['lat'] - lat0) * 110540.0
    json.dump({'name': a.name, 'width': W, 'origin': [lat0, lon0], 'frames': rows}, open(work / 'exif.json', 'w'), indent=1)
    print('fotoğraf', len(rows))
meta = json.load(open(work / 'exif.json'))

# ---- 2) SfM (GPS kullanılmadan)
import pycolmap
if not (work / 'sparse' / 'images.bin').exists():
    db = work / 'db.db'
    if db.exists(): db.unlink()
    t0 = time.time()
    ext = pycolmap.FeatureExtractionOptions(); ext.sift.max_num_features = 4000
    ro = pycolmap.ImageReaderOptions(); ro.camera_model = 'SIMPLE_RADIAL'
    pycolmap.extract_features(db, imgdir, camera_mode=pycolmap.CameraMode.SINGLE, reader_options=ro, extraction_options=ext)
    log['extract_s'] = time.time() - t0; t0 = time.time()
    pycolmap.match_exhaustive(db)
    log['match_s'] = time.time() - t0; t0 = time.time()
    tmp = work / 'models'; tmp.mkdir(exist_ok=True)
    recs = pycolmap.incremental_mapping(db, imgdir, tmp)
    log['map_s'] = time.time() - t0
    best = max(recs.values(), key=lambda r: r.num_reg_images())
    (work / 'sparse').mkdir(exist_ok=True); best.write(work / 'sparse')
    log.update(models=len(recs), registered=best.num_reg_images(), images=len(meta['frames']), points=best.num_points3D(), reproj=best.compute_mean_reprojection_error())
    json.dump(log, open(work / 'sfm_log.json', 'w'), indent=1)
    print('SfM', log)

# ---- 3) bağımsız ortak noktalar
if not (work / 'seams.json').exists():
    import cv2
    rec = pycolmap.Reconstruction(str(work / 'sparse'))
    pos = {}
    for img in rec.images.values():
        if img.has_pose:
            T = img.cam_from_world() if callable(img.cam_from_world) else img.cam_from_world
            pos[img.name] = -T.rotation.matrix().T @ T.translation
    names = sorted(pos)
    C = np.array([pos[n] for n in names])
    # komşuluk: SfM'de kamera merkezleri arası mesafe, medyan ardışık mesafenin 6 katından az
    step = np.median(np.linalg.norm(np.diff(C, axis=0), axis=1))
    sift = cv2.SIFT_create(4000); bf = cv2.BFMatcher(cv2.NORM_L2); rnd = random.Random(1)
    feats = {n: sift.detectAndCompute(cv2.imread(str(imgdir / n), cv2.IMREAD_GRAYSCALE), None) for n in names}
    fidx = {fr['file']: k for k, fr in enumerate(meta['frames'])}
    pairs = []
    # her fotoğrafın en yakın 8 komşusu (SfM merkezleri), en çok 6 adım uzaklıkta
    cand = set()
    for x in range(len(names)):
        dist = np.linalg.norm(C - C[x], axis=1)
        for y in np.argsort(dist)[1:9]:
            if dist[y] <= 6 * step: cand.add((min(x, int(y)), max(x, int(y))))
    for x, y in sorted(cand):
        if True:
            (ka, da), (kb, db_) = feats[names[x]], feats[names[y]]
            if da is None or db_ is None: continue
            good = [m for m, s in (q for q in bf.knnMatch(da, db_, k=2) if len(q) == 2) if m.distance < 0.75 * s.distance]
            if len(good) < 40: continue
            pa = np.float32([ka[m.queryIdx].pt for m in good]); pb = np.float32([kb[m.trainIdx].pt for m in good])
            Fm, mask = cv2.findFundamentalMat(pa, pb, cv2.FM_RANSAC, 1.0, 0.999)
            if Fm is None: continue
            inl = [k for k in range(len(good)) if mask[k]]
            if len(inl) < 40: continue
            cells = {}
            for k in inl: cells.setdefault((int(pa[k][0] // 240), int(pa[k][1] // 180)), []).append(k)
            pick = []
            while len(pick) < 32 and any(cells.values()):
                for c in list(cells):
                    if cells[c]: pick.append(cells[c].pop(rnd.randrange(len(cells[c]))))
            pts = []
            for k in pick[:32]: pts += [round(float(pa[k][0]), 1), round(float(pa[k][1]), 1), round(float(pb[k][0]), 1), round(float(pb[k][1]), 1)]
            pairs.append([fidx[names[x]], fidx[names[y]], pts])
    json.dump({'width': W, 'method': 'SIFT 4000 + oran 0.75 + temel matris RANSAC 1 px, en az 40 iç nokta', 'pairs': pairs}, open(work / 'seams.json', 'w'), separators=(',', ':'))
    print('ortak nokta çiftleri', len(pairs))
