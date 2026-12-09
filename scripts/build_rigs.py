#!/usr/bin/env python3
"""
Corta el arte oficial (864x1152, fondo transparente) en piezas articuladas:
cabeza, torso y pierna izquierda/derecha. Genera rig.json con pivotes para
animar el esqueleto proceduralmente en el motor (paper-doll rig).
"""
import json
import os
import numpy as np
from PIL import Image

SRC = '/home/z/my-project/upload/rar_out'
OUT = '/home/z/my-project/age-of-defenders/public/assets/characters/rig'
IDS = ['alise', 'alucia', 'aria', 'dhan', 'elian', 'erian',
       'jauren', 'lucia', 'mercireless', 'nova', 'seres', 'yuri']

HEAD_CUT = 0.205   # fracción de la altura del bbox a la altura del cuello
HIP_Y = 0.565      # línea de cadera
OVERLAP = 12       # px de solape para que no haya huecos al rotar


def crop_content(arr, x0, y0, x1, y1):
    """Recorta a la caja del contenido visible dentro de la región dada."""
    a = arr[y0:y1, x0:x1, 3] > 30
    rows = np.where(a.any(axis=1))[0]
    cols = np.where(a.any(axis=0))[0]
    if len(rows) == 0 or len(cols) == 0:
        return None, None
    ry0, ry1 = rows[0], rows[-1] + 1
    rx0, rx1 = cols[0], cols[-1] + 1
    return arr[y0 + ry0:y0 + ry1, x0 + rx0:x0 + rx1], (int(x0 + rx0), int(y0 + ry0))


def centroid_x(alpha_cols):
    idx = np.where(alpha_cols)[0]
    if len(idx) == 0:
        return len(alpha_cols) / 2
    return float(idx.mean())


def find_leg_split(arr, bx0, bx1, hip_y, H):
    """Busca el valle vertical (hueco entre piernas) barriendo bandas de altura."""
    W = bx1 - bx0
    best = (bx0 + W // 2, -1.0)
    for f in np.linspace(0.05, 0.42, 13):
        b0 = hip_y + int(H * f)
        b1 = b0 + max(12, int(H * 0.10))
        band = arr[b0:b1, bx0:bx1, 3] > 30
        mass = band.sum(axis=0).astype(float)
        if mass.sum() < 50:
            continue
        k = np.ones(11) / 11
        m = np.convolve(mass, k, 'same')
        lo = int(W * 0.32)
        hi = int(W * 0.68)
        seg = m[lo:hi]
        if len(seg) < 8:
            continue
        i = int(np.argmin(seg)) + lo
        valley = m[i]
        left = m[lo:i].max() if i > lo else 0
        right = m[i + 1:hi].max() if hi > i + 1 else 0
        peak = max(left, right, 1)
        depth = (peak - valley) / peak
        if depth > best[1]:
            best = (bx0 + i, depth)
    return best[0], best[1]


def build(cid):
    im = Image.open(os.path.join(SRC, cid.upper() + '.png')).convert('RGBA')
    arr = np.array(im)
    alpha = arr[:, :, 3] > 30
    ys, xs = np.where(alpha)
    bx0, bx1 = int(xs.min()), int(xs.max()) + 1
    by0, by1 = int(ys.min()), int(ys.max()) + 1
    W, H = bx1 - bx0, by1 - by0
    head_cut = by0 + int(H * HEAD_CUT)
    hip_y = by0 + int(H * HIP_Y)
    ox = (bx0 + bx1) // 2
    oy = by1  # línea de pies

    os.makedirs(f'{OUT}/{cid}', exist_ok=True)
    meta = {'scaleRef': H, 'parts': {}}

    spec = [
        ('head', bx0, by0, bx1, head_cut + OVERLAP),
        ('torso', bx0, head_cut, bx1, hip_y + OVERLAP),
    ]
    for name, x0, y0, x1, y1 in spec:
        crop, pos = crop_content(arr, x0, y0, x1, y1)
        if crop is None:
            raise RuntimeError(f'{cid}: parte vacía {name}')
        px_x, px_y = pos
        Image.fromarray(crop).save(f'{OUT}/{cid}/{name}.png')
        pw, ph = crop.shape[1], crop.shape[0]
        if name == 'head':
            # pivote: nuca (centroide de la base del corte)
            base = arr[y1 - OVERLAP:y1, x0:x1, 3] > 30
            cx = float(centroid_x(base.any(axis=0)))
            pivot = (cx, ph - OVERLAP)
        else:
            base = arr[y1 - OVERLAP:y1, x0:x1, 3] > 30
            cx = float(centroid_x(base.any(axis=0)))
            pivot = (cx, ph - OVERLAP)
        meta['parts'][name] = {
            'file': f'{name}.png',
            'dx': px_x - ox, 'dy': px_y - oy,
            'px': pivot[0], 'py': pivot[1],
        }

    # piernas: dividir por el hueco central
    split_x, depth = find_leg_split(arr, bx0, bx1, hip_y, H)
    for name, cx0, cx1 in (('legA', bx0, split_x + 2), ('legB', split_x - 2, bx1)):
        crop, pos = crop_content(arr, cx0, hip_y, cx1, by1)
        if crop is None:
            raise RuntimeError(f'{cid}: pierna vacía {name}')
        px_x, px_y = pos
        Image.fromarray(crop).save(f'{OUT}/{cid}/{name}.png')
        pw, ph = crop.shape[1], crop.shape[0]
        top = arr[hip_y:hip_y + 10, px_x:px_x + pw, 3] > 30
        cx = float(centroid_x(top.any(axis=0)))
        meta['parts'][name] = {
            'file': f'{name}.png',
            'dx': px_x - ox, 'dy': px_y - oy,
            'px': min(max(cx, 4), pw - 4), 'py': 2,
        }
    meta['splitDepth'] = round(float(depth), 3)
    meta['splitX'] = int(split_x)
    with open(f'{OUT}/{cid}/rig.json', 'w') as f:
        json.dump(meta, f)
    return cid, H, W, depth


report = [build(cid) for cid in IDS]
for cid, H, W, depth in report:
    print(f'{cid:12s} bbox={W}x{H}  valle={depth:.2f}')
print('OK: rigs en', OUT)
