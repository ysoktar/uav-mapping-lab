"""Bir uçuşu Deney sayfasının okuyacağı biçime çevirir: public/data/<ad>/ (meta.json, seams.json, fotoğraflar).

Deney sayfası her fotoğrafın "gerçek" yerini konum (doğu, kuzey, yerden yükseklik) ve kamera açısından
(yön, eğim; yan yatma 0 kabul) düz zemine izdüşümle bulur. Helenenschacht'ta bunlar RTK kaydından ve gimbal
açısından geliyor. Burada aynı değerler GPS kullanmadan kurulan SfM modelinden (GPS'e benzerlik dönüşümüyle
oturtulmuş) çıkarılır; sıradan GPS'li uçuşlarda da kamera yerleri santimetre-desimetre düzeyinde tutarlı olur.
Yan yatma (kameranın görüntü ekseninde değil, yana eğilmesi) modelde yok; her uçuş için ne kadar olduğu yazdırılır.

Kullanım: python export_lab.py <iş klasörü>/<ad> <public/data>
"""
import json, math, shutil, sys
from pathlib import Path
import numpy as np
import pycolmap

D, OUT = Path(sys.argv[1]), Path(sys.argv[2])
meta = json.load(open(D / 'exif.json')); frames = meta['frames']
rec = pycolmap.Reconstruction(str(D / 'sparse'))
fidx = {fr['file']: k for k, fr in enumerate(frames)}
cam = {}
for img in rec.images.values():
    if not img.has_pose or img.name not in fidx: continue
    T = img.cam_from_world() if callable(img.cam_from_world) else img.cam_from_world
    cam[fidx[img.name]] = (T.rotation.matrix(), np.asarray(T.translation), rec.cameras[img.camera_id])
reg = sorted(cam)

def umeyama(src, dst):
    ms, md = src.mean(0), dst.mean(0); S, Dd = src - ms, dst - md
    U, sg, Vt = np.linalg.svd(Dd.T @ S / len(src)); E = np.eye(3)
    if np.linalg.det(U) * np.linalg.det(Vt) < 0: E[2, 2] = -1
    R = U @ E @ Vt; s = np.trace(np.diag(sg) @ E) / S.var(0).sum(); return s, R, md - s * R @ ms

gps = np.array([[frames[f]['east'], frames[f]['north'], frames[f]['alt'] or 0.0] for f in reg])
sc = np.array([-cam[f][0].T @ cam[f][1] for f in reg])
keep = np.ones(len(reg), bool)
for _ in range(3):
    s0, R0, t0 = umeyama(sc[keep], gps[keep])
    r = np.linalg.norm((s0 * (R0 @ sc.T)).T + t0 - gps, axis=1); keep = r < max(3 * np.median(r), 0.05)

# zemin: seyrek noktaların alt %20'si (4 m hücre), sonra tek düzlem yüksekliği = medyan
P3 = np.array([s0 * R0 @ p.xyz + t0 for p in rec.points3D.values()])
cells = {}
for x, y, z in P3: cells.setdefault((int(x // 4), int(y // 4)), []).append(z)
zg = float(np.median([np.percentile(v, 20) for v in cells.values() if len(v) >= 3]))

c0 = cam[reg[0]][2]
f_px = float(c0.params[0]) * 960 / c0.width
out = OUT / meta['name']; out.mkdir(parents=True, exist_ok=True)
fr_out, rolls, newidx = [], [], {}
for f in reg:
    R, t, _ = cam[f]
    Rw = R @ R0.T                      # dünya (doğu, kuzey, yukarı) -> kamera
    C = s0 * R0 @ (-R.T @ t) + t0
    ax = Rw.T @ np.array([0, 0, 1.0])  # bakış yönü
    up = Rw.T @ np.array([0, -1.0, 0]) # görüntünün üstü
    tilt = math.degrees(math.acos(max(-1, min(1, -ax[2]))))
    yaw = math.degrees(math.atan2(up[0], up[1]))
    # yan yatma: bakış yönünün yatay bileşeni, görüntünün üst yönünden ne kadar sapıyor (eğimin yana düşen kısmı)
    hx, hy = ax[0], ax[1]; side = (hx * math.cos(math.radians(yaw)) - hy * math.sin(math.radians(yaw)))
    rolls.append(math.degrees(math.asin(max(-1, min(1, side)))))
    k = len(fr_out); newidx[f] = k
    name = f'{k:03d}.jpg'
    shutil.copy(D / 'images' / frames[f]['file'], out / name)
    fr_out.append({'file': name, 'source': frames[f].get('source'), 'time': frames[f].get('time'),
                   'east': round(float(C[0]), 3), 'north': round(float(C[1]), 3), 'relAlt': round(float(C[2] - zg), 2),
                   'gimbalYaw': round(yaw, 2), 'gimbalPitch': round(tilt - 90, 2)})
rolls = np.abs(rolls)
info = {'name': meta['name'], 'title': meta.get('title', meta['name']), 'width': 960, 'focalPx': f_px,
        'poseSource': 'GPS kullanmadan kurulan SfM modeli, GPS\'e oturtulmuş', 'gcps': [], 'frames': fr_out}
json.dump(info, open(out / 'meta.json', 'w'), ensure_ascii=False)
seams = json.load(open(D / 'seams.json'))
pairs = [[newidx[i], newidx[j], p] for i, j, p in seams['pairs'] if i in newidx and j in newidx]
json.dump({**seams, 'pairs': pairs}, open(out / 'seams.json', 'w'))
print(meta['name'], len(fr_out), 'kare · yan yatma medyan', round(float(np.median(rolls)), 2), '° · %90', round(float(np.percentile(rolls, 90)), 2), '° · zemin', round(zg, 1))
