#!/usr/bin/env python3
"""Optimiza los retratos limpios: redimensiona a 600x800 y cuantiza a 256
colores con alpha (PNG8). El arte cel-shaded cuantiza sin perdida visible."""
import os
import numpy as np
from PIL import Image

SRC = '/home/z/my-project/age-of-defenders/public/assets/characters'

for name in sorted(os.listdir(SRC)):
    if not name.endswith('.png'):
        continue
    p = os.path.join(SRC, name)
    img = Image.open(p).convert('RGBA')
    w, h = img.size
    if w > 600:
        img = img.resize((600, round(h * 600 / w)), Image.LANCZOS)
    q = img.quantize(colors=255, method=Image.FASTOCTREE, dither=Image.NONE)
    q.save(p, 'PNG', optimize=True)
    kb = os.path.getsize(p) / 1024
    # validacion: que no se haya vuelto opaca ni destruido
    chk = np.asarray(Image.open(p).convert('RGBA'))
    vis = (chk[..., 3] > 128).mean() * 100
    print(f'{name}: {kb:.0f} KB, visible {vis:.1f}%')
