#!/usr/bin/env python3
"""
Corta el arte oficial en un rig articulado COMPLETO con brazos:
  head, torso (con tira de brazos recortada), armA (brazo trasero), armB
  (brazo delantero/arma), legA, legB.
Particion exacta: cada pixel pertenece a UNA sola pieza (sin fantasmas al rotar).
Los brazos son tiras laterales con pivote en el hombro; el ancho/inicio/fin de
la tira se configura por personaje para no cortar cabellos ni armas cruzadas.

Ademas genera hojas de previsualizacion (poses: reposo, carrera, golpe, conjuro)
y verifica que el ensamblado a rotacion 0 reproduce el original pixel a pixel.
"""
import json
import os
import numpy as np
from PIL import Image, ImageDraw

SRC = '/home/z/my-project/upload/rar_out'
OUT = '/home/z/my-project/age-of-defenders/public/assets/characters/rig'
PREVIEW = '/home/z/my-project/scripts'
IDS = ['alise', 'alucia', 'aria', 'dhan', 'elian', 'erian',
       'jauren', 'lucia', 'mercireless', 'nova', 'seres', 'yuri']

HEAD_CUT = 0.205
SHOULDER = 0.245
HIP_Y = 0.565
OVERLAP = 12

# cfg: lw/rw = ancho de tira (fraccion de W, 0 = sin brazo), top/bot = inicio/fin
# vertical de la tira (fraccion de H), swA/swB = amplitud de balanceo (radianes)
CFG = {
    'alise':       dict(lw=0.24, rw=0.28, topA=0.0,  botA=0.42, topB=0.0,  botB=0.44, swA=0.18, swB=0.26),
    'alucia':      dict(lw=0.24, rw=0.26, topA=0.0,  botA=0.44, topB=0.0,  botB=0.44, swA=0.26, swB=0.30),
    'aria':        dict(lw=0.24, rw=0.26, topA=0.0,  botA=0.44, topB=0.0,  botB=0.44, swA=0.26, swB=0.30),
    'dhan':        dict(lw=0.0,  rw=0.30, topA=0.0,  botA=0.40, topB=0.22, botB=0.48, swA=0.0,  swB=0.28),
    'elian':       dict(lw=0.0,  rw=0.32, topA=0.0,  botA=0.42, topB=0.0,  botB=0.44, swA=0.0,  swB=0.30),
    'erian':       dict(lw=0.28, rw=0.34, topA=0.0,  botA=0.50, topB=0.0,  botB=0.44, swA=0.20, swB=0.30),
    'jauren':      dict(lw=0.24, rw=0.26, topA=0.0,  botA=0.44, topB=0.0,  botB=0.44, swA=0.24, swB=0.28),
    'lucia':       dict(lw=0.24, rw=0.26, topA=0.0,  botA=0.44, topB=0.0,  botB=0.44, swA=0.24, swB=0.28),
    'mercireless': dict(lw=0.24, rw=0.24, topA=0.0,  botA=0.44, topB=0.0,  botB=0.44, swA=0.16, swB=0.16),
    'nova':        dict(lw=0.0,  rw=0.0,  topA=0.0,  botA=0.44, topB=0.0,  botB=0.46, swA=0.0,  swB=0.0),
    'seres':       dict(lw=0.0,  rw=0.28, topA=0.0,  botA=0.44, topB=0.0,  botB=0.46, swA=0.0,  swB=0.10),
    'yuri':        dict(lw=0.0,  rw=0.0,  topA=0.0,  botA=0.44, topB=0.0,  botB=0.44, swA=0.0,  swB=0.0),
}


def crop_content(arr, x0, y0, x1, y1):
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
        lo, hi = int(W * 0.32), int(W * 0.68)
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


def save_part(arr, name, x0, y0, x1, y1, cid, meta, ox, oy, pivot_art=None, top_ref=None):
    """Recorta (recortando al contenido) y guarda; pivote en coords del arte."""
    crop, pos = crop_content(arr, x0, y0, x1, y1)
    if crop is None:
        return False
    px_x, px_y = pos
    Image.fromarray(crop).save(f'{OUT}/{cid}/{name}.png')
    pw, ph = crop.shape[1], crop.shape[0]
    if pivot_art is None:
        base = arr[y1 - OVERLAP:y1, x0:x1, 3] > 30
        cx = float(centroid_x(base.any(axis=0)))
        pivot_art = (px_x + cx, (top_ref if top_ref is not None else y1) - OVERLAP)
    pxa, pya = pivot_art
    pxc = min(max(pxa - px_x, 2), pw - 2)
    pyc = min(max(pya - px_y, 2), ph - 2)
    meta['parts'][name] = {'file': f'{name}.png', 'dx': px_x - ox, 'dy': px_y - oy,
                           'px': round(pxc, 2), 'py': round(pyc, 2)}
    return True


def build(cid):
    cfg = CFG[cid]
    im = Image.open(os.path.join(SRC, cid.upper() + '.png')).convert('RGBA')
    arr = np.array(im)
    alpha = arr[:, :, 3] > 30
    ys, xs = np.where(alpha)
    bx0, bx1 = int(xs.min()), int(xs.max()) + 1
    by0, by1 = int(ys.min()), int(ys.max()) + 1
    W, H = bx1 - bx0, by1 - by0
    head_cut = by0 + int(H * HEAD_CUT)
    shoulder_y = by0 + int(H * SHOULDER)
    hip_y = by0 + int(H * HIP_Y)
    ox, oy = (bx0 + bx1) // 2, by1

    # regiones de tira de brazos (en coords del arte)
    def strip_xr(side):
        if side == 'A':
            w = int(W * cfg['lw'])
            return (bx0, bx0 + w) if cfg['lw'] > 0 else None
        w = int(W * cfg['rw'])
        return (bx1 - w, bx1) if cfg['rw'] > 0 else None

    def strip_yr(side):
        top = by0 + int(H * cfg[f'top{side}'])
        bot = by0 + int(H * cfg[f'bot{side}'])
        return (top, bot)

    # copia con brazos eliminados para head/torso (particion exacta)
    body_arr = arr.copy()
    for side in ('A', 'B'):
        xr = strip_xr(side)
        if xr is None:
            continue
        yr = strip_yr(side)
        body_arr[yr[0]:yr[1], xr[0]:xr[1], 3] = 0

    os.makedirs(f'{OUT}/{cid}', exist_ok=True)
    meta = {'scaleRef': H, 'parts': {},
            'swA': cfg['swA'], 'swB': cfg['swB'],
            'neckR': int(hip_y - head_cut - OVERLAP)}

    # brazo trasero (A) y delantero (B): pivote = hombro (borde interior de la tira)
    for side, name in (('A', 'armA'), ('B', 'armB')):
        xr = strip_xr(side)
        if xr is None:
            continue
        yr = strip_yr(side)
        inner = xr[1] if side == 'A' else xr[0]
        px_art = inner - 8 if side == 'A' else inner + 8
        ok = save_part(arr, name, xr[0], yr[0], xr[1], yr[1], cid, meta, ox, oy,
                       pivot_art=(px_art, shoulder_y))
        if not ok:
            meta['parts'].pop(name, None)

    # cabeza y torso (sin tiras de brazos)
    if not save_part(body_arr, 'head', bx0, by0, bx1, head_cut + OVERLAP, cid, meta, ox, oy):
        raise RuntimeError(f'{cid}: cabeza vacia')
    if not save_part(body_arr, 'torso', bx0, head_cut, bx1, hip_y + OVERLAP, cid, meta, ox, oy):
        raise RuntimeError(f'{cid}: torso vacio')

    # piernas (sin cambios respecto al rig previo)
    split_x, depth = find_leg_split(arr, bx0, bx1, hip_y, H)
    for name, cx0, cx1 in (('legA', bx0, split_x + 2), ('legB', split_x - 2, bx1)):
        crop, pos = crop_content(arr, cx0, hip_y, cx1, by1)
        if crop is None:
            raise RuntimeError(f'{cid}: pierna vacia {name}')
        px_x, px_y = pos
        Image.fromarray(crop).save(f'{OUT}/{cid}/{name}.png')
        pw = crop.shape[1]
        top = arr[hip_y:hip_y + 10, px_x:px_x + pw, 3] > 30
        cx = float(centroid_x(top.any(axis=0)))
        meta['parts'][name] = {'file': f'{name}.png', 'dx': px_x - ox, 'dy': px_y - oy,
                               'px': round(min(max(cx, 4), pw - 4), 2), 'py': 2}
    meta['splitDepth'] = round(float(depth), 3)
    meta['splitX'] = int(split_x)
    with open(f'{OUT}/{cid}/rig.json', 'w') as f:
        json.dump(meta, f)

    # ---- verificacion: ensamblado a rot 0 == original ----
    comp = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    order = ['armA', 'legB', 'legA', 'torso', 'armB', 'head']
    for name in order:
        p = meta['parts'].get(name)
        if not p:
            continue
        piece = Image.open(f'{OUT}/{cid}/{p["file"]}')
        comp.alpha_composite(piece, (int(p['dx'] + ox - bx0), int(p['dy'] + oy - by0)))
    orig = arr[by0:by1, bx0:bx1]
    c = np.array(comp)
    both = (orig[:, :, 3] > 30) | (c[:, :, 3] > 30)
    diff = np.abs(orig.astype(int) - c.astype(int)).sum(axis=2)
    bad = (diff > 24) & both
    pct = bad.sum() / max(1, both.sum())

    return dict(cid=cid, W=W, H=H, depth=depth, pct=float(pct),
                arms=('armA' in meta['parts'], 'armB' in meta['parts']),
                meta=meta, arr=arr[by0:by1, bx0:bx1], bx=(bx0, by0, bx1, by1))


def rotate_around(img, theta, pivot):
    """Rota como canvas ctx.rotate(theta) (y-down, theta>0 = horario) alrededor
    del pivote; devuelve (imagen, coords del pivote en la salida)."""
    w, h = img.size
    px, py = pivot
    c, s = np.cos(theta), np.sin(theta)
    corners = np.array([[0, 0], [w, 0], [0, h], [w, h]], float)
    rx = c * (corners[:, 0] - px) - s * (corners[:, 1] - py) + px
    ry = s * (corners[:, 0] - px) + c * (corners[:, 1] - py) + py
    minx, miny = float(rx.min()), float(ry.min())
    ow = int(np.ceil(float(rx.max()) - minx))
    oh = int(np.ceil(float(ry.max()) - miny))
    # inversa: entrada = R(-theta)·(salida + esquina_min - pivote) + pivote
    cx = c * (minx - px) + s * (miny - py) + px
    cy = -s * (minx - px) + c * (miny - py) + py
    out = img.transform((ow, oh), Image.AFFINE, (c, s, cx, -s, c, cy),
                        resample=Image.BICUBIC)
    return out, (px - minx, py - miny)


def draw_pose(sheet, cell_x, cell_y, res, meta, pose, ph=210):
    """Compone el rig con una pose dada (rotaciones en radianes, convencion
    canvas: rot>0 = horario). Se compone a escala del arte y se reduce."""
    W, H = res['W'], res['H']
    parts = meta['parts']
    PAD_X, PAD_Y = 260, 40
    buf = Image.new('RGBA', (W + PAD_X * 2, H + PAD_Y + 20), (0, 0, 0, 0))
    ox, oy = (W + PAD_X * 2) // 2, H + 20  # origen = centro-x, linea de pies

    def draw(name, rot=0.0, lift=0.0, dxs=0.0):
        p = parts.get(name)
        if not p:
            return
        img = Image.open(f'{OUT}/{res["cid"]}/{p["file"]}')
        px, py = p['px'], p['py']
        dx = p['dx'] + dxs
        dy = p['dy'] + lift
        if abs(rot) > 0.001:
            img, (pox, poy) = rotate_around(img, rot, (px, py))
            sheet_pos = (int(ox + dx + px - pox), int(oy + dy + py - poy))
        else:
            sheet_pos = (int(ox + dx), int(oy + dy))
        buf.alpha_composite(img, sheet_pos)

    neckR = meta.get('neckR', 360)

    def follow(trot, tdx, own=0.0, lift=0.0):
        """La cabeza sigue rigidamente al torso (costura del cuello cerrada)."""
        return dict(rot=trot + own, dxs=tdx + np.sin(trot) * neckR, lift=lift)

    swA, swB = meta.get('swA', 0), meta.get('swB', 0)
    if pose == 'rest':
        draw('armA'); draw('legB'); draw('legA'); draw('torso'); draw('armB'); draw('head')
    elif pose == 'run':
        draw('armA', rot=+swA); draw('legB', rot=0.38); draw('legA', rot=-0.38, lift=6)
        draw('torso', rot=0.09, dxs=6)
        draw('armB', rot=-swB)
        f = follow(0.09, 6, own=0.03)
        draw('head', rot=f['rot'], dxs=f['dxs'], lift=f['lift'])
    elif pose == 'strike':
        draw('armA', rot=+0.30); draw('legB', rot=0.30); draw('legA', rot=-0.24, lift=8)
        draw('torso', rot=0.28, dxs=10)
        draw('armB', rot=-1.05)
        f = follow(0.28, 10, own=0.08)
        draw('head', rot=f['rot'], dxs=f['dxs'], lift=f['lift'])
    elif pose == 'cast':
        draw('armA', rot=-0.80); draw('legB'); draw('legA')
        draw('torso', rot=-0.08)
        draw('armB', rot=-1.05)
        f = follow(-0.08, 0, own=-0.04)
        draw('head', rot=f['rot'], dxs=f['dxs'], lift=f['lift'])

    # recortar al contenido y escalar a la celda
    bbox = buf.getbbox()
    if bbox:
        buf = buf.crop(bbox)
    target_h = ph
    target_w = max(10, int(buf.width * target_h / buf.height))
    if target_w > 190:
        target_w = 190
        target_h = int(buf.height * target_w / buf.width)
    buf = buf.resize((target_w, target_h), Image.LANCZOS)
    sheet.alpha_composite(buf, (cell_x + (190 - target_w) // 2,
                                cell_y + (ph - target_h)))


def main():
    results = [build(cid) for cid in IDS]
    for r in results:
        a, b = 'si' if r['arms'][0] else 'NO', 'si' if r['arms'][1] else 'NO'
        print(f"{r['cid']:12s} bbox={r['W']}x{r['H']} valle={r['depth']:.2f} "
              f"armA={a} armB={b} reconstr={r['pct']*100:.3f}% difiere")

    # hojas de previsualizacion: 6 personajes por hoja, 4 poses cada uno
    CELL_H = 250
    POSES = ['rest', 'run', 'strike', 'cast']
    for sheet_i in range(2):
        chunk = results[sheet_i * 6:(sheet_i + 1) * 6]
        cell_w = 196
        sheet = Image.new('RGBA', (cell_w * 4 + 16, CELL_H * len(chunk) + 16),
                          (154, 162, 173, 255))
        dr = ImageDraw.Draw(sheet)
        for ri, r in enumerate(chunk):
            for ci, pose in enumerate(POSES):
                cx = 8 + ci * cell_w
                cy = 8 + ri * CELL_H
                draw_pose(sheet, cx, cy, r, r['meta'], pose, ph=CELL_H - 34)
            dr.text((14, 8 + ri * CELL_H + CELL_H - 24),
                    f"{r['cid']}  reconstr={r['pct']*100:.2f}%", fill=(10, 10, 20, 255))
        sheet.convert('RGB').save(f'{PREVIEW}/preview_rigs_{sheet_i + 1}.png')
    print('Previews:', f'{PREVIEW}/preview_rigs_1.png, preview_rigs_2.png')


if __name__ == '__main__':
    main()
