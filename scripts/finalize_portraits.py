#!/usr/bin/env python3
"""Post-proceso de los retratos IA + ilustraciones del usuario.

- Mantiene el marco COMPLETO (cuerpo entero) para que el motor los use como
  sprites de combate con fondo recortado en el navegador.
- Cuantiza a 256 colores y reduce a 640x853 para mantener el zip ligero.
- Salida: public/assets/characters/<nombre>.png
"""
from PIL import Image
import os

RAW = '/home/z/my-project/aod-portraits-raw'
DST = '/home/z/my-project/age-of-defenders/public/assets/characters'
UPLOAD = '/home/z/my-project/upload'

os.makedirs(DST, exist_ok=True)

def process(src, dst, max_w=640):
    img = Image.open(src).convert('RGB')
    if img.width > max_w:
        ratio = max_w / img.width
        img = img.resize((max_w, round(img.height * ratio)), Image.LANCZOS)
    q = img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
    q.save(dst, 'PNG', optimize=True)
    kb = os.path.getsize(dst) // 1024
    print(f'{os.path.basename(dst):26s} {img.width}x{img.height} {kb} KB')

total = 0
for name in sorted(os.listdir(RAW)):
    if name.endswith('.png'):
        process(os.path.join(RAW, name), os.path.join(DST, name))
        total += 1

# Ilustraciones del usuario: marco completo, sin recortes
for src, dst in [('/home/z/my-project/upload/1.jpg', 'mercireless.png'),
                 ('/home/z/my-project/upload/2.jpg', 'alucia.png')]:
    process(src, os.path.join(DST, dst), max_w=768)
    total += 1

print(f'TOTAL: {total}')
