#!/usr/bin/env python3
"""Instala el elenco oficial de 'Age of Defenders: Demon Souls'.

Entrada:  /home/z/my-project/upload/rar_out/*.png  (864x1152, fondo ya removido)
Salida:
  public/assets/characters/official/{id}.png       -> sprite de combate (h=576)
  public/assets/characters/official/{id}-face.png  -> primer plano del rostro (cut-in Burst)
  public/assets/characters/{id}.png                -> retrato base para hub/squad/gacha (h=768)
La cadena de respaldo del motor queda: oficial -> body IA -> color elemental.
"""
import os
import numpy as np
from PIL import Image

SRC = "/home/z/my-project/upload/rar_out"
ROOT = "/home/z/my-project/age-of-defenders/public/assets/characters"
OFFICIAL = os.path.join(ROOT, "official")

IDS = ["alise", "aria", "erian", "elian", "nova", "lucia",
       "dhan", "yuri", "jauren", "seres", "alucia", "mercireless"]


def alpha_centroid_x(im: Image.Image, y0: int, y1: int) -> float:
    """Centroide horizontal de los pixeles opacos entre las filas y0..y1."""
    a = np.asarray(im)[y0:y1, :, 3].astype(np.float32)
    total = a.sum()
    if total < 1:
        return im.width / 2
    xs = np.arange(im.width, dtype=np.float32)
    return float((a.sum(axis=0) * xs).sum() / total)


def head_top(im: Image.Image) -> int:
    """Primera fila con alpha significativo (tope del cabello)."""
    a = np.asarray(im)[:, :, 3]
    rows = np.where(a.max(axis=1) > 40)[0]
    return int(rows[0]) if len(rows) else 0


def save_optimized(im: Image.Image, path: str, height: int) -> None:
    w = round(im.width * height / im.height)
    small = im.resize((w, height), Image.LANCZOS)
    small.save(path, optimize=True)
    print(f"  {os.path.basename(path):26s} {w}x{height}  {os.path.getsize(path)//1024} KB")


def make_face(im: Image.Image, out_path: str) -> None:
    """Recuadro cuadrado del rostro (cabeza + hombros) para el Cut-In."""
    top = head_top(im)
    head_h = int(im.height * 0.34)
    cy = top + head_h * 0.52
    cx = alpha_centroid_x(im, top, min(im.height, top + head_h))
    side = int(im.width * 0.44)
    x0 = int(max(0, min(im.width - side, cx - side / 2)))
    y0 = int(max(0, cy - side * 0.46))
    crop = im.crop((x0, y0, min(im.width, x0 + side), min(im.height, y0 + side)))
    crop = crop.resize((360, 360), Image.LANCZOS)
    crop.save(out_path, optimize=True)
    print(f"  {os.path.basename(out_path):26s} 360x360  {os.path.getsize(out_path)//1024} KB")


os.makedirs(OFFICIAL, exist_ok=True)
for hid in IDS:
    src = os.path.join(SRC, f"{hid.upper()}.png")
    im = Image.open(src).convert("RGBA")
    # recorte de margenes transparentes manteniendo proporciones
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    print(hid.upper(), "->", im.size)
    save_optimized(im, os.path.join(OFFICIAL, f"{hid}.png"), 576)
    make_face(im, os.path.join(OFFICIAL, f"{hid}-face.png"))
    save_optimized(im, os.path.join(ROOT, f"{hid}.png"), 768)

total = sum(os.path.getsize(os.path.join(OFFICIAL, f)) for f in os.listdir(OFFICIAL))
print(f"\nofficial/: {total/1024:.0f} KB total")
