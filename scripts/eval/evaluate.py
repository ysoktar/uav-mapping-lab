"""Bir veri setinde haritalama yöntemlerini GPS türlerine göre karşılaştırır (build.py çıktısı üzerinde).

Başvuru geometrisi: GPS kullanmadan kurulmuş SfM modeli, EXIF GPS'e benzerlik dönüşümüyle oturtulur.
Ölçütler: dikiş hatası (ana), çarpılma (en iyi döndürme+ölçek+kaydırma çıkarılınca kalan yer hatası), şekil (yalnız ortak kayma çıkarılınca), kayma (mutlak).
Dikiş hatası: Bağımsız ortak noktaların (seams.json) bir yöntemin haritasında iki fotoğraftan
kaç metre ayrı düştüğü; yalnızca zemin noktaları (SfM yüzey modeline 1 m'den yakın), çift başına medyan, çiftlerin ortalaması.

Yöntemler (her biri fotoğraf pikseli -> zemin XY):
  gps      Yalnız GPS + IMU, düz zemine izdüşüm (uçuşta canlı, hesap yok)
  gps_dem  Aynısı, düz zemin yerine hazır arazi yükseklik modeline izdüşüm (ağaç ve bina hariç)
  toplu    2B toplu hizalama: her fotoğrafa benzerlik düzeltmesi, komşu eşleşmeleri (SfM izleri) + GPS çapası (uçuş sonrası)
  sfm_duz  SfM (tam fotogrametri) + tek düz zemine ortofoto
  sfm_dsm  SfM + yüzey modeline ortofoto (ODM/Metashape gibi): seyrek noktalardan 2 m hücreli yüzey
  sfm_ideal Aynısı, kusursuz yüzeyle (her noktanın kendi yüksekliği): alt sınır
GPS türleri: rtk (σ 0,02 m), cift (σ 1 m), siradan (σ 2,5 m); hata modeli sitedekiyle aynı (yavaş değişen sapma + beyaz gürültü).
IMU (bütün türlerde aynı): yön σ 1°, eğim σ 0,3° (gimballi kamera).
Kullanım: python evaluate.py <iş klasörü>/<ad> [--seeds 5]
"""
import argparse, json, math, time
from pathlib import Path
import numpy as np
import pycolmap

ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--seeds', type=int, default=5); ap.add_argument('--out', default='eval.json')
ap.add_argument('--imu-yaw', type=float, default=1.0); ap.add_argument('--imu-tilt', type=float, default=0.3)
a = ap.parse_args()
D = Path(a.dir)
meta = json.load(open(D / 'exif.json')); frames = meta['frames']
seams = json.load(open(D / 'seams.json'))
rec = pycolmap.Reconstruction(str(D / 'sparse'))
sfm_log = json.load(open(D / 'sfm_log.json')) if (D / 'sfm_log.json').exists() else {}
GRADES = {'rtk': 0.02, 'cift': 1.0, 'siradan': 2.5}

# ---- SfM kameraları
fidx = {fr['file']: k for k, fr in enumerate(frames)}
cam = {}
for img in rec.images.values():
    if not img.has_pose or img.name not in fidx: continue
    T = img.cam_from_world() if callable(img.cam_from_world) else img.cam_from_world
    cam[fidx[img.name]] = (T.rotation.matrix(), np.asarray(T.translation), rec.cameras[img.camera_id])
reg = sorted(cam)
camera0 = rec.cameras[cam[reg[0]][2].camera_id] if hasattr(cam[reg[0]][2], 'camera_id') else cam[reg[0]][2]
Wd, Hd = camera0.width, camera0.height

def umeyama(src, dst):
    ms, md = src.mean(0), dst.mean(0); S, Dd = src - ms, dst - md
    U, sg, Vt = np.linalg.svd(Dd.T @ S / len(src)); E = np.eye(3)
    if np.linalg.det(U) * np.linalg.det(Vt) < 0: E[2, 2] = -1
    R = U @ E @ Vt; s = np.trace(np.diag(sg) @ E) / S.var(0).sum(); return s, R, md - s * R @ ms

# başvuru: SfM -> EXIF GPS (doğu, kuzey, yükseklik); aykırıları atarak 3 tur
gps_xyz = np.array([[frames[f]['east'], frames[f]['north'], frames[f]['alt'] if frames[f]['alt'] is not None else 0.0] for f in reg])
sfm_c = np.array([-cam[f][0].T @ cam[f][1] for f in reg])
keep = np.ones(len(reg), bool)
for _ in range(3):
    s0, R0, t0 = umeyama(sfm_c[keep], gps_xyz[keep])
    r = np.linalg.norm((s0 * (R0 @ sfm_c.T)).T + t0 - gps_xyz, axis=1)
    keep = r < max(3 * np.median(r), 0.05)
ref_fit = float(np.median(r))
REF = {}
for k, f in enumerate(reg):
    R, t, c = cam[f]
    Rw = R @ R0.T  # dünya->kamera dönüşü (başvuru çerçevesi)
    C = s0 * R0 @ (-R.T @ t) + t0
    REF[f] = (Rw, C, c)

def ray(Rw, C, c, x, y):
    n = c.cam_from_img(np.array([[x + 0.5, y + 0.5]]))[0]
    d = Rw.T @ np.array([n[0], n[1], 1.0]); return C, d / np.linalg.norm(d)
def hit(C, d, z): return (C + d * (z - C[2]) / d[2])[:2]
def tri(rays):
    A = np.zeros((3, 3)); b = np.zeros(3)
    for C, d in rays: P = np.eye(3) - np.outer(d, d); A += P; b += P @ C
    return np.linalg.solve(A, b)

# yüzey modeli: seyrek SfM noktaları başvuru çerçevesinde; 4 m hücrelerde alt %20 (zemin) yüksekliği
P3 = np.array([s0 * R0 @ p.xyz + t0 for p in rec.points3D.values()])
cell = 4.0
gx, gy = np.floor(P3[:, 0] / cell).astype(int), np.floor(P3[:, 1] / cell).astype(int)
dtm = {}
for key in set(zip(gx, gy)):
    pass
order = np.lexsort((gy, gx)); P3s = P3[order]; kx, ky = gx[order], gy[order]
bounds = np.flatnonzero(np.diff(kx) | np.diff(ky)) + 1
for seg in np.split(np.arange(len(P3s)), bounds):
    if len(seg) >= 3: dtm[(kx[seg[0]], ky[seg[0]])] = float(np.percentile(P3s[seg, 2], 20))
def ground_z(x, y):
    i, j = int(math.floor(x / cell)), int(math.floor(y / cell)); vals = [dtm[(i + u, j + v)] for u in (-1, 0, 1) for v in (-1, 0, 1) if (i + u, j + v) in dtm]
    return float(np.median(vals)) if vals else None
zg_all = float(np.median(list(dtm.values())))
# yüzey modeli (ortofoto yüzeyi, ağaç ve bina dahil): seyrek noktalardan 2 m hücrelerde medyan yükseklik, boşluklar komşulardan.
# Gerçek ortofoto da yoğun nokta bulutundan hücreli bir yüzey kullanır; ağaç kenarlarında yüzey hatası dikişe yansır.
dcell = 2.0
dgx, dgy = np.floor(P3[:, 0] / dcell).astype(int), np.floor(P3[:, 1] / dcell).astype(int)
dsm = {}
o2 = np.lexsort((dgy, dgx)); Z2 = P3[o2, 2]; kx2, ky2 = dgx[o2], dgy[o2]
for seg in np.split(np.arange(len(Z2)), np.flatnonzero(np.diff(kx2) | np.diff(ky2)) + 1):
    dsm[(kx2[seg[0]], ky2[seg[0]])] = float(np.median(Z2[seg]))
def surf_z(x, y):
    i, j = int(math.floor(x / dcell)), int(math.floor(y / dcell))
    if (i, j) in dsm: return dsm[(i, j)]
    for r in (1, 2):
        v = [dsm[(i + u, j + w)] for u in range(-r, r + 1) for w in range(-r, r + 1) if (i + u, j + w) in dsm]
        if v: return float(np.median(v))
    return ground_z(x, y)
relief = float(np.percentile(list(dtm.values()), 95) - np.percentile(list(dtm.values()), 5))
agl = float(np.median([REF[f][1][2] - (ground_z(*REF[f][1][:2]) or zg_all) for f in reg]))

# ---- ölçüm noktaları: zemin olanlar (başvuru modelinde üçgenlenen nokta yüzey modeline 1 m'den yakın)
S = []  # (i, j, p1, p2)
for i, j, pts in seams['pairs']:
    if i not in REF or j not in REF: continue
    sel = []
    for q in range(0, len(pts), 4):
        p1, p2 = (pts[q], pts[q + 1]), (pts[q + 2], pts[q + 3])
        X = tri([ray(*REF[i], *p1), ray(*REF[j], *p2)]); z = ground_z(X[0], X[1])
        if z is not None and abs(X[2] - z) < 1.0: sel.append((p1, p2, X))
    if len(sel) >= 5: S.append((i, j, sel))

# haritanın kayması: fotoğraf merkezlerinin yöntemin haritasındaki yeri ile başvurudaki yeri (yatay, m)
CEN = {}
for f in reg:
    C, d = ray(*REF[f], Wd / 2, Hd / 2); z = ground_z(*hit(C, d, zg_all)) or zg_all; CEN[f] = hit(C, d, z)
def shift_metric(project):
    P = np.array([project(f, (Wd / 2, Hd / 2), None) for f in reg]); Q = np.array([CEN[f] for f in reg]); e = P - Q
    # çarpılma: haritaya en iyi oturan döndürme + ölçek + kaydırma çıkarıldıktan sonra kalan hata (gerçek şekil bozulması)
    mp, mq = P.mean(0), Q.mean(0); A, B = P - mp, Q - mq
    U, sg, Vt = np.linalg.svd(B.T @ A / len(A)); E = np.eye(2)
    if np.linalg.det(U) * np.linalg.det(Vt) < 0: E[1, 1] = -1
    R2 = U @ E @ Vt; sc = np.trace(np.diag(sg) @ E) / A.var(0).sum()
    warp = (sc * (R2 @ A.T)).T - B
    return float(np.mean(np.linalg.norm(e, axis=1))), float(np.mean(np.linalg.norm(e - e.mean(0), axis=1))), float(np.mean(np.linalg.norm(warp, axis=1)))

def seam_metric(project):
    per = []
    for i, j, sel in S:
        d = [np.linalg.norm(project(i, p1, X) - project(j, p2, X)) for p1, p2, X in sel]
        per.append(np.median(d))
    return float(np.mean(per)), float(np.percentile(per, 90))

# ---- GPS + IMU kestirimi (sitedeki hata modeli; tohum başına farklı dizi)
def sensor(sig, seed):
    rng = np.random.default_rng(seed)
    bx, by, bz = rng.normal(0, sig * 0.8, 3)
    yb, pb, rb = rng.normal(0, [a.imu_yaw * 0.7, a.imu_tilt * 0.7, a.imu_tilt * 0.7])
    out = {}
    for f in reg:
        bx = 0.97 * bx + 0.24 * rng.normal() * sig * 0.8; by = 0.97 * by + 0.24 * rng.normal() * sig * 0.8; bz = 0.97 * bz + 0.24 * rng.normal() * sig * 1.2
        Rw, C, c = REF[f]
        dC = np.array([bx + rng.normal() * sig * 0.6, by + rng.normal() * sig * 0.6, bz + rng.normal() * sig * 0.9])
        ang = np.radians([pb + rng.normal() * a.imu_tilt * 0.7, rb + rng.normal() * a.imu_tilt * 0.7, yb + rng.normal() * a.imu_yaw * 0.7])
        cx, sx, cy, sy, cz, sz = math.cos(ang[0]), math.sin(ang[0]), math.cos(ang[1]), math.sin(ang[1]), math.cos(ang[2]), math.sin(ang[2])
        Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]); Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]); Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
        out[f] = (Rw @ (Rz @ Ry @ Rx).T, C + dC, c, dC)
    return out

# komşu eşleşmeleri (toplu hizalama için): SfM'nin doğrulanmış eşleşmeleri değil, ayrı bir ORB/AKAZE benzeri yerine
# seams.json'dan farklı olsun diye SfM'nin 3B noktalarının gözlemlerini kullanıyoruz (her nokta birden çok fotoğrafta).
tracks = []
for p in rec.points3D.values():
    obs = [(fidx[rec.images[el.image_id].name], rec.images[el.image_id].points2D[el.point2D_idx].xy) for el in p.track.elements if rec.images[el.image_id].name in fidx]
    if len(obs) >= 2: tracks.append(obs)
rngt = np.random.default_rng(0); rngt.shuffle(tracks); tracks = tracks[:20000]

def toplu(sens, sig, zplane):
    """2B toplu hizalama (sitedeki 'toplu' ile aynı fikir): fotoğraf başına (dx, dy, dθ, ds), Cauchy ağırlıklı en küçük kareler."""
    n = len(reg); pos = {f: k for k, f in enumerate(reg)}
    base = {f: hit(*ray(*sens[f][:3], Wd / 2, Hd / 2), zplane) for f in reg}
    rows = []
    for obs in tracks:
        g = [(pos[f], hit(*ray(*sens[f][:3], x - 0.5, y - 0.5), zplane) - base[f], base[f]) for f, (x, y) in obs if f in pos]
        for u in range(len(g) - 1): rows.append((g[u], g[u + 1]))
    # çapa belirsizliği: GPS + eğim hatasının zeminde yarattığı kayma (irtifa × eğim). Gevşek çapa dikişi düzeltir ama haritayı
    # çarpıtır (izdüşüm hatası); bu yüzden fiziksel belirsizlik kullanılır.
    sT, sR, sS = math.hypot(max(sig, 0.05), agl * math.radians(a.imu_tilt)), math.radians(max(a.imu_yaw, 0.5)), 0.03
    x = np.zeros(4 * n); w = None
    for it in range(5):
        A = np.zeros((4 * n, 4 * n)); b = np.zeros(4 * n)
        for k in range(n):
            for q, sd in enumerate((sT, sT, sR, sS)): A[4 * k + q, 4 * k + q] += 1 / sd ** 2
        res = []
        for (ki, ri, bi), (kj, rj, bj) in rows:
            # p = b + r + [dx, dy] + dθ * perp(r) + ds * r
            Ji = np.array([[1, 0, -ri[1], ri[0]], [0, 1, ri[0], ri[1]]]); Jj = np.array([[1, 0, -rj[1], rj[0]], [0, 1, rj[0], rj[1]]])
            pi = bi + ri + Ji @ x[4 * ki:4 * ki + 4]; pj = bj + rj + Jj @ x[4 * kj:4 * kj + 4]
            res.append((ki, kj, Ji, Jj, pi - pj))
        e = np.array([np.linalg.norm(r[4]) for r in res]); c = 1.5
        wts = 1 / (1 + (e / c) ** 2) / 0.7 ** 2
        for (ki, kj, Ji, Jj, r), wt in zip(res, wts):
            r0 = r - (Ji @ x[4 * ki:4 * ki + 4] - Jj @ x[4 * kj:4 * kj + 4])
            for (ka, Ja), (kb, Jb) in (((ki, Ji), (ki, Ji)), ((ki, Ji), (kj, -Jj)), ((kj, -Jj), (ki, Ji)), ((kj, -Jj), (kj, -Jj))):
                A[4 * ka:4 * ka + 4, 4 * kb:4 * kb + 4] += wt * Ja.T @ Jb
            b[4 * ki:4 * ki + 4] -= wt * Ji.T @ r0; b[4 * kj:4 * kj + 4] += wt * Jj.T @ r0
        x = np.linalg.solve(A, b)
    def project(f, p, X):
        k = pos[f]; r = hit(*ray(*sens[f][:3], *p), zplane) - base[f]
        J = np.array([[1, 0, -r[1], r[0]], [0, 1, r[0], r[1]]]); return base[f] + r + J @ x[4 * k:4 * k + 4]
    return project

out = {'name': meta['name'], 'images': len(frames), 'registered': len(reg), 'pairs': len(S), 'points': sum(len(s[2]) for s in S),
       'aglM': agl, 'reliefM': relief, 'refFitM': ref_fit, 'sfm': sfm_log, 'imu': {'yawDeg': a.imu_yaw, 'tiltDeg': a.imu_tilt}, 'results': {}}
for g, sig in GRADES.items():
    acc = {m: [] for m in ('gps', 'gps_dem', 'toplu', 'sfm_duz', 'sfm_dsm', 'sfm_ideal')}; sh = {m: [] for m in acc}; tt = []
    for seed in range(a.seeds):
        sens = sensor(sig, 1000 * seed + 17)
        zplane = float(np.median([sens[f][1][2] for f in reg])) - agl  # düz zemin: kalkış noktasına göre irtifadan
        pg = lambda f, p, X: hit(*ray(*sens[f][:3], *p), zplane)
        acc['gps'].append(seam_metric(pg)); sh['gps'].append(shift_metric(pg))
        # canlı mozaik + hazır arazi yükseklik modeli (zemin; ağaç/bina yok). Gerçekte ör. USGS 3DEP 1 m; burada SfM'in zemin modeli.
        def pdem(f, p, X):
            C, d = ray(*sens[f][:3], *p); z = zplane
            for _ in range(6):
                xy = hit(C, d, z); gz = ground_z(*xy); z = gz if gz is not None else z  # uçağın kendi ölçtüğü yükseklikle (GPS dikey hatası dahil)
            return hit(C, d, z)
        acc['gps_dem'].append(seam_metric(pdem)); sh['gps_dem'].append(shift_metric(pdem))
        t0 = time.time(); proj = toplu(sens, sig, zplane); tt.append(time.time() - t0)
        acc['toplu'].append(seam_metric(proj)); sh['toplu'].append(shift_metric(proj))
        # SfM: göreli geometri SfM'den, dünyaya oturtma gürültülü GPS ile (benzerlik dönüşümü)
        src = np.array([REF[f][1] for f in reg]); dst = np.array([sens[f][1] for f in reg])
        s1, R1, t1 = umeyama(src, dst)
        def sray(f, p):
            C, d = ray(*REF[f], *p); return s1 * R1 @ C + t1, R1 @ d
        zs = s1 * zg_all + t1[2]
        pd = lambda f, p, X: hit(*sray(f, p), zs)
        acc['sfm_duz'].append(seam_metric(pd)); sh['sfm_duz'].append(shift_metric(pd))
        # alt sınır: her noktanın kendi gerçek yüksekliği (kusursuz yüzey modeli)
        acc['sfm_ideal'].append(seam_metric(lambda f, p, X: hit(*sray(f, p), (s1 * R1 @ X + t1)[2])))
        # gerçekçi: ışın 2 m hücreli yüzey modeliyle kesiştirilir (başvuru çerçevesinde), sonra GPS'e oturtulur
        def psurf(f, p, X):
            C, d = ray(*REF[f], *p); z = zg_all
            for _ in range(8):
                xy = hit(C, d, z); gz = surf_z(*xy); z = gz if gz is not None else z
            q = np.r_[hit(C, d, z), z]; return (s1 * R1 @ q + t1)[:2]
        acc['sfm_dsm'].append(seam_metric(psurf))
        def pc(f, p, X):
            C, d = sray(f, p); z0 = hit(C, d, zs); z = ground_z(*((np.linalg.inv(R1) @ (np.r_[z0, zs] - t1)) / s1)[:2])
            return hit(C, d, s1 * (z if z is not None else zg_all) + t1[2])
        sh['sfm_dsm'].append(shift_metric(pc)); sh['sfm_ideal'].append(shift_metric(pc))
    out['results'][g] = {m: {'seam': float(np.mean([v[0] for v in vs])), 'seamSd': float(np.std([v[0] for v in vs])), 'seamP90': float(np.mean([v[1] for v in vs])),
                             'shift': float(np.mean([v[0] for v in sh[m]])), 'shape': float(np.mean([v[1] for v in sh[m]])), 'warp': float(np.mean([v[2] for v in sh[m]]))} for m, vs in acc.items()}
    out['results'][g]['toplu']['secondsPython'] = float(np.mean(tt))
json.dump(out, open(D / a.out, 'w'), indent=1)
print(json.dumps({k: v for k, v in out.items() if k != 'results'}, indent=1))
for g, r in out['results'].items(): print(g, {m: (round(v['seam'], 3), round(v['warp'], 2), round(v['shape'], 2), round(v['shift'], 2)) for m, v in r.items()})
