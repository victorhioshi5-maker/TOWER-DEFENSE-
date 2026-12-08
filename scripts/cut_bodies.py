# Recorta el fondo blanco de las imágenes de cuerpo entero (flood-fill desde
# los bordes, igual que hace el navegador) y las deja con transparencia,
# recortadas al contenido y reducidas a altura máxima 512 px.
import os
import numpy as np
from PIL import Image
from scipy import ndimage

RAW = '/home/z/my-project/aod-bodies-raw'
OUT = '/home/z/my-project/age-of-defenders/public/assets/characters/body'
os.makedirs(OUT, exist_ok=True)

T0, T1 = 42.0, 96.0


def process(path_in: str, path_out: str) -> None:
    img = Image.open(path_in).convert('RGBA')
    a = np.asarray(img).astype(np.float32)
    h, w = a.shape[:2]
    rgb = a[:, :, :3]
    alpha = a[:, :, 3]

    # color de fondo = mediana del borde
    border = np.concatenate([
        rgb[0, :, :], rgb[-1, :, :], rgb[:, 0, :], rgb[:, -1, :]
    ])
    bg = np.median(border, axis=0)

    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    near_bg = dist < T1

    # componentes conectadas al borde = fondo
    labels, n = ndimage.label(near_bg)
    border_labels = set(np.unique(np.concatenate([
        labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]
    ])))
    border_labels.discard(0)
    bg_mask = np.isin(labels, list(border_labels))

    # segunda pasada: bolsillos de fondo atrapados dentro de la silueta
    # (entre piernas, bajo el brazo). Son zonas near-bg ADYACENTES al fondo
    # ya removido; el cabello/armadura blancas quedan dentro y no tocan fondo.
    pocket_mask = near_bg & ~bg_mask
    if pocket_mask.any():
        plabels, _ = ndimage.label(pocket_mask)
        grown = ndimage.binary_dilation(bg_mask, iterations=30)
        touch = np.unique(plabels[grown & pocket_mask])
        touch = set(touch.tolist()) - {0}
        # bolsillos blancos planos y brillantes = fondo (la ropa blanca tiene
        # pliegues y sombras: más varianza y brillo menor)
        gray = rgb.mean(axis=2)
        for lab in np.unique(plabels[pocket_mask]):
            if lab == 0:
                continue
            sel = plabels == lab
            area = float(sel.sum())
            if area < 0.003 * w * h:
                continue
            if float(dist[sel].mean()) < 20 and float(gray[sel].std()) < 14:
                touch.add(int(lab))
        if touch:
            bg_mask = bg_mask | np.isin(plabels, list(touch))

    # alpha suave en el borde del recorte
    soft = np.clip((dist - T0) / (T1 - T0), 0.0, 1.0)
    out_alpha = np.where(bg_mask, (soft * 255), alpha)
    out_alpha[dist < T0] = np.where(bg_mask[dist < T0], 0, alpha[dist < T0])

    # limpiar pixeles aislados con ruido de alpha parcial
    out = a.copy()
    out[:, :, 3] = out_alpha.astype(np.uint8)

    # recortar al bbox con margen
    ys, xs = np.where(out_alpha > 8)
    if len(ys) == 0:
        print('VACIO', os.path.basename(path_in))
        return
    m = 6
    y0, y1 = max(0, ys.min() - m), min(h, ys.max() + 1 + m)
    x0, x1 = max(0, xs.min() - m), min(w, xs.max() + 1 + m)
    out = out[y0:y1, x0:x1]

    img2 = Image.fromarray(out.astype(np.uint8), 'RGBA')
    # reducir: altura máx 512
    if img2.height > 512:
        nw = round(img2.width * 512 / img2.height)
        img2 = img2.resize((nw, 512), Image.LANCZOS)
    img2.save(path_out)
    print(f'OK {os.path.basename(path_out)} {img2.width}x{img2.height}')


def main() -> None:
    names = sorted(os.listdir(RAW))
    for name in names:
        if not name.endswith('.png'):
            continue
        src = os.path.join(RAW, name)
        try:
            process(src, os.path.join(OUT, name))
        except Exception as exc:  # noqa: BLE001
            print('ERROR', name, exc)


if __name__ == '__main__':
    main()
