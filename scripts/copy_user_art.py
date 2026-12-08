#!/usr/bin/env python3
"""Convierte las ilustraciones subidas por el usuario en arte oficial del juego.

1.jpg  -> mercireless.png  (grimorio endemoniado, fuego verde + naranja)
2.jpg  -> alucia.png       (reina de los naipes, cartas en llamas + rayos)
Salida: 512x512 PNG centrado (la ilustracion ya es casi cuadrada).
"""
from PIL import Image
import os

SRC = '/home/z/my-project/upload'
DST = '/home/z/my-project/age-of-defenders/public/assets/characters'

def square(src, dst, size=512):
    img = Image.open(src).convert('RGB')
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    img = img.crop((left, top, left + side, top + side))
    img = img.resize((size, size), Image.LANCZOS)
    img.save(dst, 'PNG', optimize=True)
    print(f'{os.path.basename(dst)} <- {os.path.basename(src)} ({w}x{h})')

square(os.path.join(SRC, '1.jpg'), os.path.join(DST, 'mercireless.png'))
square(os.path.join(SRC, '2.jpg'), os.path.join(DST, 'alucia.png'))
print('OK')
