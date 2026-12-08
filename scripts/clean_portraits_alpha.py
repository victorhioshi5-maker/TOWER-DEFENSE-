#!/usr/bin/env python3
"""Limpieza v2: convierte el fondo de los retratos en alpha transparente.
- Flood-fill desde los bordes con BARRERA DE BORDES (Sobel): el fill no cruza
  la lineart del personaje (estilo anime con contornos marcados).
- Tolerancia adaptativa: si la validacion detecta que se comio al personaje
  (< 12% visible) o que sobra demasiado fondo (> 95%), reintenta con T menor.
- Si no logra un corte seguro, deja la imagen original sin tocar."""
import os
import shutil
import numpy as np
from PIL import Image, ImageFilter

SRC = '/home/z/my-project/age-of-defenders/public/assets/characters'
BACKUP = '/home/z/my-project/aod-portraits-original'

def edge_magnitude(rgb: np.ndarray) -> np.ndarray:
    gx = np.abs(np.diff(rgb, axis=1, prepend=rgb[:, :1, :])).sum(axis=2)
    gy = np.abs(np.diff(rgb, axis=0, prepend=rgb[:1, :, :])).sum(axis=2)
    return gx + gy

def clean_once(a: np.ndarray, T: float, edge_barrier: np.ndarray) -> np.ndarray | None:
    h, w = a.shape[:2]
    rgb = a[..., :3].astype(np.float32)
    border = np.concatenate([rgb[0, :, :], rgb[-1, :, :], rgb[:, 0, :], rgb[:, -1, :]])
    bg = np.median(border, axis=0)
    dist = np.linalg.norm(rgb - bg, axis=2)
    EDGE = np.percentile(edge_barrier, 82) * 1.35

    visited = np.zeros((h, w), dtype=bool)
    stack = []
    def consider(y, x):
        if visited[y, x] or dist[y, x] >= T or edge_barrier[y, x] > EDGE:
            return
        visited[y, x] = True
        stack.append((y, x))
    for x in range(w):
        consider(0, x); consider(h-1, x)
    for y in range(h):
        consider(y, 0); consider(y, w-1)
    while stack:
        y, x = stack.pop()
        if x > 0: consider(y, x-1)
        if x < w-1: consider(y, x+1)
        if y > 0: consider(y-1, x)
        if y < h-1: consider(y+1, x)

    frac = visited.mean()
    if frac < 0.10 or frac > 0.97:
        return None  # Corte inseguro: se comio al personaje o no hizo nada
    band = visited & (dist > T * 0.45)
    new_alpha = np.where(visited, 0, 255).astype(np.float32)
    new_alpha[band] = ((dist[band] - T * 0.45) / (T * 0.55)).clip(0.15, 1.0) * 255
    out = a.copy()
    out[..., 3] = new_alpha.astype(np.uint8)
    return out

def process(path: str) -> str:
    img = Image.open(path).convert('RGBA')
    a = np.asarray(img).copy()
    edges = edge_magnitude(a[..., :3].astype(np.float32))
    result = None
    for T in (128.0, 96.0, 72.0, 52.0):
        result = clean_once(a, T, edges)
        if result is not None:
            break
    if result is None:
        return 'sin corte seguro -> original conservado'
    img2 = Image.fromarray(result)
    al = img2.getchannel('A').filter(ImageFilter.GaussianBlur(1.0))
    img2.putalpha(al)
    img2.save(path, 'PNG', optimize=True)
    vis = (result[..., 3] > 128).mean() * 100
    return f'ok, visible {vis:.1f}%'

if __name__ == '__main__':
    shutil.rmtree(SRC); shutil.copytree(BACKUP, SRC)
    for name in sorted(os.listdir(SRC)):
        if name.endswith('.png'):
            print(f'{name}: {process(os.path.join(SRC, name))}')
