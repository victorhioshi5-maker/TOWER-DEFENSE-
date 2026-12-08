#!/usr/bin/env python3
"""Genera retratos anime estilizados para Age of Defenders.

Salida: public/assets/characters/<id>.png y <id>-<skin>.png (512x512).
Ejecutar desde la raiz del proyecto: python3 tools/generate_portraits.py
"""
import math
import os
import random
from PIL import Image, ImageDraw, ImageFilter

SS = 2
SIZE = 512 * SS
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'characters')

HEROES = [
    dict(id='alise', hair='#f4f1ff', eye='#bfe8ff', outfit='#3b2a4d', skin='#f6d7c4',
         style='long', shape='sharp', expr='cold', elem='#ff5a4e', mark='sun'),
    dict(id='aria', hair='#c22b3f', eye='#e8eef7', outfit='#2a1f33', skin='#f3cdb8',
         style='twin', shape='sharp', expr='fierce', elem='#6fe3ff', mark='shuriken'),
    dict(id='erian', hair='#ff9ec4', eye='#ff5a5a', outfit='#3a2340', skin='#f7d8c6',
         style='short', shape='round', expr='fierce', elem='#ffd93b', mark='bolt'),
    dict(id='elian', hair='#ff9ec4', eye='#ff5a5a', outfit='#3a2340', skin='#f7d8c6',
         style='long', shape='soft', expr='smile', elem='#ffe9a8', mark='blade'),
    dict(id='nova', hair='#f2c14e', eye='#6fb7ff', outfit='#20263d', skin='#f2cdb6',
         style='bob', shape='sharp', expr='calm', elem='#b06bff', mark='void'),
    dict(id='lucia', hair='#9fe8ff', eye='#7dffb0', outfit='#233a5c', skin='#f8dcc9',
         style='long', shape='soft', expr='smile', elem='#ff7ad9', mark='star'),
    dict(id='dhan', hair='#d8d8e8', eye='#ff4d4d', outfit='#2b2036', skin='#e8c3ad',
         style='short', shape='sharp', expr='cold', elem='#ff5a4e', mark='trinity'),
    dict(id='yuri', hair='#ff9b3d', eye='#7dff8a', outfit='#33402a', skin='#f0c8ae',
         style='short', shape='round', expr='smile', elem='#d2a24c', mark='meteor'),
    dict(id='jauren', hair='#58d6a0', eye='#9fe8ff', outfit='#1e332b', skin='#eec9b3',
         style='bob', shape='soft', expr='calm', elem='#b06bff', mark='book'),
    dict(id='seres', hair='#24202e', eye='#ffe9a8', outfit='#2e2a3a', skin='#e6c0a8',
         style='long', shape='sharp', expr='cold', elem='#ffe9a8', mark='spear'),
    dict(id='alucia', hair='#ff2e4d', eye='#241026', outfit='#3a0f1f', skin='#f5d2bf',
         style='long', shape='sharp', expr='smile', elem='#ffd93b', mark='card'),
    dict(id='mercireless', hair='#3d3a45', eye='#101014', outfit='#23202b', skin='#d9c2c9',
         style='wild', shape='sharp', expr='cold', elem='#7dff6a', mark='skull'),
]

SKINS = {
    'alise': [
        ('crimson', '#ffd9c9', '#ff9d7a', '#7a1f2b'),
        ('midnight', '#cfd6ff', '#8fb7ff', '#101a33'),
    ],
    'aria': [
        ('azure', '#2f6fd0', '#bfe9ff', '#14213d'),
        ('onyx', '#8f1d2c', '#ff6b8a', '#0d0a12'),
    ],
    'erian': [
        ('sakura', '#ffc2dd', '#ff8a8a', '#5b2340'),
        ('violet', '#d38bff', '#ffd93b', '#1d1030'),
    ],
    'elian': [
        ('ivory', '#fff0f5', '#ffd166', '#e8e0f0'),
        ('rose', '#ff5f8f', '#ff2e4d', '#1a0e1c'),
    ],
    'nova': [
        ('gold', '#ffe08a', '#7fdcff', '#3a2a12'),
        ('cobalt', '#8fa3c8', '#4b7bff', '#0b1220'),
    ],
    'lucia': [
        ('pearl', '#f7f3ff', '#b8ffdd', '#4b3f6b'),
        ('aqua', '#5fd0ff', '#7dffb0', '#0b2a3a'),
    ],
    'dhan': [
        ('ash', '#f0eee8', '#ff9d3b', '#2e2a28'),
        ('crimson', '#a8323f', '#ff2e4d', '#120a0c'),
    ],
    'yuri': [
        ('olive', '#a8b06a', '#7dff8a', '#2b331d'),
        ('blaze', '#ff5a2e', '#ffd166', '#3a1408'),
    ],
    'jauren': [
        ('emerald', '#2fbf8f', '#c8ff5a', '#123326'),
        ('shadow', '#1f4d3d', '#ff7ad9', '#0a1410'),
    ],
    'seres': [
        ('silver', '#cfd6e8', '#ffe9a8', '#4a4f66'),
        ('obsidian', '#3b3648', '#ff4d6d', '#0c0a12'),
    ],
    'alucia': [
        ('joker', '#ffd166', '#ff2e4d', '#1a0e1c'),
        ('white', '#fff2f6', '#ff5a8a', '#f0e6ef'),
    ],
    'mercireless': [
        ('void', '#1a1720', '#7dff6a', '#08070c'),
        ('ash', '#5c6b52', '#7dff6a', '#1c2418'),
    ],
}


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(c1, c2, t):
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))


def lerp(a, b, t):
    return a + (b - a) * t


def bez(p0, p1, p2, p3, n=24):
    pts = []
    for i in range(n + 1):
        t = i / n
        x = (1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * p1[0] + 3 * (1 - t) * t ** 2 * p2[0] + t ** 3 * p3[0]
        y = (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * p1[1] + 3 * (1 - t) * t ** 2 * p2[1] + t ** 3 * p3[1]
        pts.append((x, y))
    return pts


def strand(draw, pts, width, color, taper=True):
    """Dibuja un mechon grueso con extremos suavizados."""
    draw.line(pts, fill=color, width=width, joint='curve')
    r = width // 2
    draw.ellipse([pts[0][0] - r, pts[0][1] - r, pts[0][0] + r, pts[0][1] + r], fill=color)
    if taper:
        tip = pts[-1]
        draw.polygon(
            [(tip[0] - r * 0.8, tip[1] - r * 0.3), (tip[0] + r * 0.8, tip[1] - r * 0.3), (tip[0], tip[1] + r * 2.4)],
            fill=color,
        )
    else:
        draw.ellipse([pts[-1][0] - r, pts[-1][1] - r, pts[-1][0] + r, pts[-1][1] + r], fill=color)


def glow_layer(size):
    layer = Image.new('RGBA', size, (0, 0, 0, 0))
    return layer, ImageDraw.Draw(layer)


def background(img, draw, elem, outfit):
    # Gradiente vertical
    top = mix((12, 8, 20), elem, 0.38)
    bottom = (5, 3, 10)
    for y in range(SIZE):
        t = y / SIZE
        draw.line([(0, y), (SIZE, y)], fill=mix(top, bottom, t ** 0.8))

    # Halo del elemento
    layer, ld = glow_layer((SIZE, SIZE))
    cx, cy = SIZE * 0.5, SIZE * 0.42
    for r in range(300, 40, -12):
        a = int(3 + (300 - r) * 0.24)
        ld.ellipse([cx - r, cy - r, cx + r, cy + r], fill=elem + (a,))
    layer = layer.filter(ImageFilter.GaussianBlur(18))
    img.alpha_composite(layer)

    # Rayos de luz
    layer, ld = glow_layer((SIZE, SIZE))
    for i in range(9):
        a = i * math.pi * 2 / 9 + 0.2
        x2 = cx + math.cos(a) * SIZE * 1.2
        y2 = cy + math.sin(a) * SIZE * 1.2
        ld.polygon([(cx, cy), (cx + math.cos(a - 0.10) * SIZE * 1.2, cy + math.sin(a - 0.10) * SIZE * 1.2),
                    (cx + math.cos(a + 0.10) * SIZE * 1.2, cy + math.sin(a + 0.10) * SIZE * 1.2)],
                   fill=elem + (18,))
    layer = layer.filter(ImageFilter.GaussianBlur(6))
    img.alpha_composite(layer)

    # Anillos magicos
    layer, ld = glow_layer((SIZE, SIZE))
    for i, r in enumerate((330, 360, 392)):
        ld.ellipse([cx - r, cy - r * 0.92, cx + r, cy + r * 0.92], outline=elem + (26,), width=2)
    layer = layer.filter(ImageFilter.GaussianBlur(1.4))
    img.alpha_composite(layer)

    # Particulas
    rnd = random.Random(hash(outfit) & 0xffff)
    layer, ld = glow_layer((SIZE, SIZE))
    for _ in range(46):
        x = rnd.uniform(30, SIZE - 30)
        y = rnd.uniform(30, SIZE - 30)
        r = rnd.uniform(1.5, 4.5)
        ld.ellipse([x - r, y - r, x + r, y + r], fill=elem + (rnd.randint(50, 130),))
    layer = layer.filter(ImageFilter.GaussianBlur(1.1))
    img.alpha_composite(layer)


def draw_mark(img, draw, mark, elem, cx, cy, scale=1.0):
    s = 92 * scale
    col = elem + (95,)
    lw = max(3, int(5 * scale))
    if mark == 'sun':
        for i in range(8):
            a = i * math.pi / 4
            draw.line([(cx + math.cos(a) * s * 0.55, cy + math.sin(a) * s * 0.55),
                       (cx + math.cos(a) * s, cy + math.sin(a) * s)], fill=col, width=lw)
        draw.ellipse([cx - s * 0.38, cy - s * 0.38, cx + s * 0.38, cy + s * 0.38], outline=col, width=lw)
    elif mark == 'shuriken':
        pts = []
        for i in range(8):
            a = i * math.pi / 4 - math.pi / 2
            r = s if i % 2 == 0 else s * 0.32
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
        draw.polygon(pts, outline=col, width=lw)
        draw.ellipse([cx - 12, cy - 12, cx + 12, cy + 12], outline=col, width=lw)
    elif mark == 'bolt':
        draw.line([(cx + 10 * scale, cy - s), (cx - 22 * scale, cy + 6 * scale),
                   (cx + 4 * scale, cy + 4 * scale), (cx - 12 * scale, cy + s)], fill=col, width=lw, joint='curve')
    elif mark == 'blade':
        draw.line([(cx - s * 0.7, cy + s * 0.7), (cx + s * 0.7, cy - s * 0.7)], fill=col, width=lw)
        draw.line([(cx - s * 0.35, cy - s * 0.5), (cx + s * 0.1, cy - s * 0.05)], fill=col, width=lw)
    elif mark == 'void':
        draw.ellipse([cx - s * 0.55, cy - s * 0.55, cx + s * 0.55, cy + s * 0.55], outline=col, width=lw)
        draw.ellipse([cx - s * 0.2, cy - s * 0.2, cx + s * 0.2, cy + s * 0.2], outline=col, width=lw)
        for i in range(3):
            a = i * 2.1
            draw.arc([cx - s * 0.9, cy - s * 0.9, cx + s * 0.9, cy + s * 0.9], math.degrees(a), math.degrees(a) + 70, fill=col, width=lw)
    elif mark == 'star':
        pts = []
        for i in range(10):
            a = i * math.pi / 5 - math.pi / 2
            r = s if i % 2 == 0 else s * 0.42
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
        draw.polygon(pts, outline=col, width=lw)
    elif mark == 'trinity':
        for i in range(3):
            a = -math.pi / 2 + i * 2 * math.pi / 3
            x = cx + math.cos(a) * s * 0.45
            y = cy + math.sin(a) * s * 0.45
            draw.ellipse([x - s * 0.3, y - s * 0.3, x + s * 0.3, y + s * 0.3], outline=col, width=lw)
    elif mark == 'meteor':
        draw.ellipse([cx - s * 0.4, cy - s * 0.4, cx + s * 0.4, cy + s * 0.4], outline=col, width=lw)
        for i in range(4):
            draw.line([(cx - s * 0.7 + i * 12 * scale, cy + s * 0.7), (cx + s * 0.2 + i * 12 * scale, cy - s * 0.1)], fill=col, width=lw)
    elif mark == 'book':
        draw.rectangle([cx - s * 0.55, cy - s * 0.62, cx + s * 0.55, cy + s * 0.62], outline=col, width=lw)
        draw.line([(cx, cy - s * 0.62), (cx, cy + s * 0.62)], fill=col, width=lw)
        draw.line([(cx - s * 0.4, cy - s * 0.3), (cx - s * 0.1, cy - s * 0.3)], fill=col, width=lw)
    elif mark == 'spear':
        draw.line([(cx - s * 0.65, cy + s * 0.65), (cx + s * 0.65, cy - s * 0.65)], fill=col, width=lw)
        draw.polygon([(cx + s * 0.65, cy - s * 0.65), (cx + s * 0.3, cy - s * 0.62),
                      (cx + s * 0.62, cy - s * 0.3)], outline=col, width=lw)
    elif mark == 'card':
        draw.rectangle([cx - s * 0.42, cy - s * 0.6, cx + s * 0.42, cy + s * 0.6], outline=col, width=lw)
        draw.line([(cx - s * 0.2, cy), (cx, cy - s * 0.2), (cx + s * 0.2, cy), (cx, cy + s * 0.2), (cx - s * 0.2, cy)], fill=col, width=lw)
    elif mark == 'skull':
        draw.ellipse([cx - s * 0.42, cy - s * 0.55, cx + s * 0.42, cy + s * 0.3], outline=col, width=lw)
        draw.rectangle([cx - s * 0.22, cy + s * 0.2, cx + s * 0.22, cy + s * 0.5], outline=col, width=lw)
        draw.ellipse([cx - s * 0.24, cy - s * 0.2, cx - s * 0.02, cy + s * 0.02], fill=col)
        draw.ellipse([cx + s * 0.02, cy - s * 0.2, cx + s * 0.24, cy + s * 0.02], fill=col)


def hair_back(img, draw, hair, style):
    cx, cy = SIZE * 0.5, SIZE * 0.47
    dark = mix(hair, (0, 0, 0), 0.35)
    if style == 'long':
        draw.ellipse([cx - SIZE * 0.28, cy - SIZE * 0.24, cx + SIZE * 0.28, cy + SIZE * 0.24], fill=dark)
        for side in (-1, 1):
            for k in range(2):
                x0 = cx + side * (SIZE * 0.205 + k * 12)
                pts = bez((x0, cy + 10), (x0 + side * 24, cy + 70),
                          (x0 + side * 6, cy + 150), (x0 + side * 18, cy + 200), 20)
                strand(draw, pts, 30 - k * 6, dark)
    elif style == 'twin':
        draw.ellipse([cx - SIZE * 0.26, cy - SIZE * 0.24, cx + SIZE * 0.26, cy + SIZE * 0.26], fill=dark)
        for side in (-1, 1):
            x = cx + side * SIZE * 0.30
            draw.ellipse([x - 34, cy - 10, x + 34, cy + 190], fill=dark)
            draw.ellipse([x - 26, cy + 40, x + 26, cy + 200], fill=hair)
            draw.line([(x, cy + 60), (x + side * 8, cy + 190)], fill=mix(hair, (255, 255, 255), 0.25), width=6)
    elif style == 'short':
        draw.ellipse([cx - SIZE * 0.27, cy - SIZE * 0.26, cx + SIZE * 0.27, cy + SIZE * 0.18], fill=dark)
        for i in range(7):
            a = math.pi * (0.15 + i * 0.11)
            x = cx + math.cos(a) * SIZE * 0.25
            y = cy + math.sin(a) * SIZE * 0.18
            strand(draw, bez((x, y), (x + (i - 3) * 6, y + 40), (x + (i - 3) * 10, y + 60), (x + (i - 3) * 14, y + 74), 10), 24, dark)
    elif style == 'bob':
        draw.ellipse([cx - SIZE * 0.28, cy - SIZE * 0.26, cx + SIZE * 0.28, cy + SIZE * 0.22], fill=dark)
        for side in (-1, 1):
            pts = bez((cx + side * 30, cy - 60), (cx + side * 120, cy - 10),
                      (cx + side * 130, cy + 80), (cx + side * 100, cy + 120), 18)
            strand(draw, pts, 40, dark)
    else:  # wild
        draw.ellipse([cx - SIZE * 0.27, cy - SIZE * 0.25, cx + SIZE * 0.27, cy + SIZE * 0.20], fill=dark)
        for i in range(11):
            a = -math.pi * 0.9 + i * 0.32
            x = cx + math.cos(a) * SIZE * 0.23
            y = cy + math.sin(a) * SIZE * 0.18
            pts = bez((x, y), (x + (i - 5) * 14, y - 50), (x + (i - 5) * 22, y - 80), (x + (i - 5) * 30, y - 100), 12)
            strand(draw, pts, 18, dark)


def face(img, draw, skin, hair, shape, expr):
    cx = SIZE * 0.5
    # Cuello
    draw.rounded_rectangle([cx - 42, SIZE * 0.58, cx + 42, SIZE * 0.84], radius=24, fill=mix(skin, (0, 0, 0), 0.10))
    # Cara
    outline = mix(skin, (70, 30, 50), 0.62)
    draw.ellipse([cx - 128, SIZE * 0.255, cx + 128, SIZE * 0.70], fill=skin, outline=outline, width=3)
    draw.polygon([(cx - 108, SIZE * 0.55), (cx + 108, SIZE * 0.55), (cx + 36, SIZE * 0.725), (cx - 36, SIZE * 0.725)], fill=skin)
    draw.line([(cx - 108, SIZE * 0.56), (cx - 36, SIZE * 0.722)], fill=outline, width=3)
    draw.line([(cx + 108, SIZE * 0.56), (cx + 36, SIZE * 0.722)], fill=outline, width=3)
    # Orejas
    draw.ellipse([cx - 142, SIZE * 0.46, cx - 116, SIZE * 0.56], fill=skin, outline=outline, width=2)
    draw.ellipse([cx + 116, SIZE * 0.46, cx + 142, SIZE * 0.56], fill=skin, outline=outline, width=2)
    # Sombra del cabello en la frente
    layer, ld = glow_layer((SIZE, SIZE))
    ld.ellipse([cx - 150, SIZE * 0.24, cx + 150, SIZE * 0.44], fill=mix(hair, (0, 0, 0), 0.4) + (90,))
    layer = layer.filter(ImageFilter.GaussianBlur(10))
    img.alpha_composite(layer)


def bangs(img, draw, hair, style):
    cx = SIZE * 0.5
    light = mix(hair, (255, 255, 255), 0.22)
    # Base del flequillo
    draw.ellipse([cx - 152, SIZE * 0.185, cx + 152, SIZE * 0.375], fill=hair, outline=mix(hair, (0, 0, 0), 0.45), width=3)
    # Mechones cortos que enmarcan la frente (no tapan cejas)
    n = 7
    for i in range(n):
        x0 = cx - 132 + i * 44
        length = 16 + (i % 3) * 7
        pts = bez((x0, SIZE * 0.275), (x0 - 14, SIZE * 0.275 + length * 0.5),
                  (x0 + 16, SIZE * 0.275 + length * 0.8), (x0 + (i - 3) * 8, SIZE * 0.275 + length), 12)
        strand(draw, pts, 38, hair)
        # brillo del mechon
        hl = bez((x0 - 4, SIZE * 0.29), (x0 - 8, SIZE * 0.29 + length * 0.4),
                 (x0 + 6, SIZE * 0.29 + length * 0.6), (x0 + (i - 3) * 6, SIZE * 0.29 + length * 0.8), 8)
        draw.line(hl, fill=light + (110,), width=5, joint='curve')
    # Mechones laterales
    for side in (-1, 1):
        pts = bez((cx + side * 132, SIZE * 0.27), (cx + side * 172, SIZE * 0.40),
                  (cx + side * 158, SIZE * 0.54), (cx + side * 128, SIZE * 0.64), 16)
        strand(draw, pts, 32, hair)
        pts2 = bez((cx + side * 118, SIZE * 0.30), (cx + side * 148, SIZE * 0.42),
                   (cx + side * 136, SIZE * 0.50), (cx + side * 118, SIZE * 0.56), 12)
        draw.line(pts2, fill=light + (90,), width=5, joint='curve')


def hair_shine(draw, hair):
    cx, cy = SIZE * 0.5, SIZE * 0.33
    light = mix(hair, (255, 255, 255), 0.55)
    for r, w in ((96, 9), (74, 6), (118, 5)):
        draw.arc([cx - r, cy - r * 0.55, cx + r, cy + r * 0.55], 200, 340, fill=light + (150,), width=w)


def eyes(draw, eye, shape, expr):
    skin_shadow = (90, 55, 70, 90)
    lash = (28, 16, 30, 255)
    for side in (-1, 1):
        cx = SIZE * 0.5 + side * 62
        cy = SIZE * 0.525
        rx, ry = 39, 47
        tilt = 0 if shape == 'soft' else (-side * 7 if shape == 'sharp' else -side * 3)
        # Esclerotica
        draw.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(252, 248, 252, 255))
        # Iris degradado
        for k in range(8, 0, -1):
            t = k / 8
            col = mix(eye, (10, 6, 16), t * 0.65)
            rr_x = 28 * t
            rr_y = 38 * t
            draw.ellipse([cx - rr_x, cy - rr_y + 2, cx + rr_x, cy + rr_y + 2], fill=col + (255,))
        draw.ellipse([cx - 9, cy - 15, cx + 9, cy + 15], fill=(18, 10, 24, 255))
        draw.ellipse([cx - 5, cy - 12, cx + 5, cy + 4], fill=(8, 4, 12, 255))
        # Brillos
        draw.ellipse([cx - 16, cy - 24, cx - 2, cy - 8], fill=(255, 255, 255, 235))
        draw.ellipse([cx + 6, cy + 8, cx + 14, cy + 16], fill=(255, 255, 255, 170))
        # Pestanas superiores
        pts = bez((cx - rx - 2, cy - 18 + tilt), (cx - 10, cy - ry - 10 + tilt),
                  (cx + 16, cy - ry - 6 + tilt), (cx + rx + 2, cy - 20 + tilt), 16)
        draw.line(pts, fill=lash, width=9, joint='curve')
        draw.polygon([(cx + rx - 4, cy - 26 + tilt), (cx + rx + 14, cy - 34 + tilt), (cx + rx + 2, cy - 12 + tilt)], fill=lash)
        # Parpadeo inferior suave
        draw.line([(cx - rx + 4, cy + ry - 10), (cx + rx - 4, cy + ry - 12)], fill=skin_shadow, width=2)
        # Cejas
        brow_y = cy - 56 - (4 if expr in ('cold', 'fierce') else 0)
        if shape == 'sharp':
            bp = bez((cx - 36, brow_y + 8), (cx - 10, brow_y - 4), (cx + 16, brow_y - 8), (cx + 36, brow_y - 14), 12)
        else:
            bp = bez((cx - 34, brow_y + 4), (cx - 8, brow_y - 6), (cx + 18, brow_y - 6), (cx + 34, brow_y + 2), 12)
        draw.line(bp, fill=(40, 24, 38, 255), width=7, joint='curve')


def mouth_nose(draw, expr, skin):
    cx = SIZE * 0.5
    # Nariz
    draw.line([(cx - 4, SIZE * 0.615), (cx + 2, SIZE * 0.618)], fill=mix(skin, (90, 40, 50), 0.6) + (180,), width=4)
    # Boca
    my = SIZE * 0.665
    if expr == 'smile':
        draw.arc([cx - 24, my - 18, cx + 24, my + 14], 15, 165, fill=(150, 45, 65, 255), width=6)
    elif expr == 'fierce':
        draw.line([(cx - 20, my), (cx + 20, my - 6)], fill=(150, 40, 60, 255), width=6)
    elif expr == 'cold':
        draw.line([(cx - 18, my), (cx + 18, my)], fill=(140, 50, 65, 255), width=5)
    else:
        draw.arc([cx - 18, my - 12, cx + 18, my + 10], 20, 160, fill=(150, 50, 65, 255), width=5)


def blush(draw):
    layer, ld = glow_layer((SIZE, SIZE))
    for side in (-1, 1):
        cx = SIZE * 0.5 + side * 92
        cy = SIZE * 0.60
        ld.ellipse([cx - 26, cy - 12, cx + 26, cy + 12], fill=(255, 110, 150, 70))
    layer = layer.filter(ImageFilter.GaussianBlur(8))
    return layer


def outfit(img, draw, outfit, skin, elem):
    cx = SIZE * 0.5
    base = mix(outfit, (0, 0, 0), 0.25)
    # Hombros
    pts = bez((cx - 300, SIZE + 20), (cx - 250, SIZE * 0.83), (cx - 190, SIZE * 0.79), (cx - 110, SIZE * 0.775), 20)
    pts += bez((cx - 110, SIZE * 0.775), (cx - 40, SIZE * 0.76), (cx + 40, SIZE * 0.76), (cx + 110, SIZE * 0.775), 20)
    pts += bez((cx + 110, SIZE * 0.775), (cx + 190, SIZE * 0.79), (cx + 250, SIZE * 0.83), (cx + 300, SIZE + 20), 20)
    draw.polygon(pts, fill=base)
    # Cuello del traje
    draw.polygon([(cx - 110, SIZE * 0.78), (cx - 40, SIZE * 0.765), (cx - 20, SIZE * 0.83), (cx - 90, SIZE * 0.87)], fill=mix(outfit, (255, 255, 255), 0.12))
    draw.polygon([(cx + 110, SIZE * 0.78), (cx + 40, SIZE * 0.765), (cx + 20, SIZE * 0.83), (cx + 90, SIZE * 0.87)], fill=mix(outfit, (255, 255, 255), 0.12))
    # Detalle central
    draw.polygon([(cx - 26, SIZE * 0.78), (cx + 26, SIZE * 0.78), (cx + 10, SIZE * 0.97), (cx - 10, SIZE * 0.97)], fill=mix(outfit, (255, 255, 255), 0.18))
    draw.line([(cx, SIZE * 0.79), (cx, SIZE * 0.96)], fill=elem + (140,), width=5)
    # Hombreras
    for side in (-1, 1):
        draw.ellipse([cx + side * 196 - 42, SIZE * 0.815 - 16, cx + side * 196 + 42, SIZE * 0.815 + 16], fill=mix(outfit, (255, 255, 255), 0.10), outline=elem + (70,), width=2)
    # Gema
    draw.polygon([(cx, SIZE * 0.78), (cx + 13, SIZE * 0.80), (cx, SIZE * 0.825), (cx - 13, SIZE * 0.80)], fill=elem + (230,))
    draw.ellipse([cx - 4, SIZE * 0.795, cx + 4, SIZE * 0.805], fill=(255, 255, 255, 220))


def accessories(draw, elem, style):
    cx = SIZE * 0.5
    # Diadema
    draw.arc([cx - 150, SIZE * 0.255, cx + 150, SIZE * 0.40], 200, 340, fill=(255, 255, 255, 110), width=5)
    draw.polygon([(cx, SIZE * 0.265), (cx + 14, SIZE * 0.285), (cx, SIZE * 0.305), (cx - 14, SIZE * 0.285)], fill=elem + (240,))
    # Pendientes
    for side in (-1, 1):
        x = cx + side * 145
        draw.line([(x, SIZE * 0.55), (x, SIZE * 0.575)], fill=(255, 215, 130, 220), width=4)
        draw.ellipse([x - 9, SIZE * 0.575, x + 9, SIZE * 0.595], fill=(255, 209, 102, 220))


def vignette(img):
    layer, ld = glow_layer((SIZE, SIZE))
    for i in range(40):
        a = int(2 + i * 3.2)
        inset = i * 10
        ld.rectangle([inset, inset, SIZE - inset, SIZE - inset], outline=(0, 0, 0, a), width=10)
    layer = layer.filter(ImageFilter.GaussianBlur(14))
    img.alpha_composite(layer)


def render(hero, skin_id, hair, eye, outfit_col):
    img = Image.new('RGBA', (SIZE, SIZE), (8, 6, 14, 255))
    draw = ImageDraw.Draw(img)
    elem = hex_rgb(hero['elem'])
    skin = hex_rgb(hero['skin'])
    background(img, draw, elem, outfit_col)

    # Marca de elemento detras del personaje
    draw_mark(img, draw, hero['mark'], elem, SIZE * 0.5, SIZE * 0.34, 1.0)

    hair_back(img, draw, hair, hero['style'])
    outfit(img, draw, outfit_col, skin, elem)
    face(img, draw, skin, hair, hero['shape'], hero['expr'])
    bangs(img, draw, hair, hero['style'])
    hair_shine(draw, hair)
    eyes(draw, eye, hero['shape'], hero['expr'])
    mouth_nose(draw, hero['expr'], skin)
    img.alpha_composite(blush(draw))
    accessories(draw, elem, hero['style'])
    # linea de cuello y sombra de menton
    cx0 = SIZE * 0.5
    draw.arc([cx0 - 44, SIZE * 0.70, cx0 + 44, SIZE * 0.80], 15, 165, fill=mix(skin, (70, 30, 50), 0.5) + (140,), width=3)
    vignette(img)

    out = img.convert('RGB').resize((512, 512), Image.LANCZOS)
    name = f"{hero['id']}{'' if skin_id == 'base' else '-' + skin_id}.png"
    out.save(os.path.join(OUT, name), optimize=True)
    return name


def main():
    os.makedirs(OUT, exist_ok=True)
    made = []
    for hero in HEROES:
        made.append(render(hero, 'base', hex_rgb(hero['hair']), hex_rgb(hero['eye']), hex_rgb(hero['outfit'])))
        for skin_id, hair, eye, outfit_col in SKINS.get(hero['id'], []):
            made.append(render(hero, skin_id, hex_rgb(hair), hex_rgb(eye), hex_rgb(outfit_col)))
    print(f"{len(made)} retratos generados en {OUT}")


if __name__ == '__main__':
    main()
