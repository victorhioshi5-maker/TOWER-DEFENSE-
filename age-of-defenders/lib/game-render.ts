'use client';

// ---------------------------------------------------------------------------
// Age of Defenders: Demon Souls — Renderizador (estilo GrandChase).
// El campo de batalla usa las imágenes REALES de /assets/characters/*.png
// como sprites de combate. El navegador les recorta el fondo claro una sola
// vez (procesamiento de la imagen del usuario; el código no dibuja rostros).
// Los enemigos son símbolos demoníacos abstractos dibujados con formas.
// ---------------------------------------------------------------------------

import { ELEMENTS, type StageDef } from './data';
import type { EnemyRuntime, HeroRuntime, Particle, Projectile, Summon } from './game-types';

export const VIEW_W = 960;
export const VIEW_H = 540;
export const WORLD_W = 3800;
export const GROUND_Y = 468;
export const LANE_MIN = GROUND_Y - 84;
export const LANE_MAX = GROUND_Y + 26;
export const CORE_X = 96;

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Arte real de los héroes: carga + recorte del fondo claro (una sola vez)
// ---------------------------------------------------------------------------

const artCache = new Map<string, HTMLCanvasElement | 'missing'>();
const artPromises = new Map<string, Promise<HTMLCanvasElement | null>>();

export function heroArtKey(heroId: string, skinId: string): string {
  return `${heroId}|${skinId}`;
}

function removeFlatBackground(img: HTMLImageElement): HTMLCanvasElement | null {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  let data: ImageData;
  try {
    data = ctx.getImageData(0, 0, w, h);
  } catch {
    return canvas;
  }
  const px = data.data;
  // Color de fondo = mediana del borde (las ilustraciones usan fondo claro liso)
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const step = Math.max(1, Math.floor(w / 48));
  const sample = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    rs.push(px[i]);
    gs.push(px[i + 1]);
    bs.push(px[i + 2]);
  };
  for (let x = 0; x < w; x += step) {
    sample(x, 0);
    sample(x, h - 1);
  }
  for (let y = 0; y < h; y += step) {
    sample(0, y);
    sample(w - 1, y);
  }
  const med = (arr: number[]) => {
    arr.sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)];
  };
  const br = med(rs);
  const bg = med(gs);
  const bb = med(bs);
  // Flood-fill desde los bordes: solo elimina el fondo CONECTADO al borde,
  // protegiendo zonas claras del interior (cabello blanco, armaduras).
  const t0 = 42;
  const t1 = 96;
  const visited = new Uint8Array(w * h);
  const stack: number[] = [];
  const pushIfBackground = (x: number, y: number) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    const i = idx * 4;
    const dr = px[i] - br;
    const dg = px[i + 1] - bg;
    const db = px[i + 2] - bb;
    const d = Math.sqrt(dr * dr + dg * dg + db * db);
    if (d >= t1) return;
    visited[idx] = 1;
    px[i + 3] = d < t0 ? 0 : Math.round(((d - t0) / (t1 - t0)) * px[i + 3]);
    stack.push(idx);
  };
  for (let x = 0; x < w; x++) {
    pushIfBackground(x, 0);
    pushIfBackground(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    pushIfBackground(0, y);
    pushIfBackground(w - 1, y);
  }
  while (stack.length > 0) {
    const idx = stack.pop() as number;
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) pushIfBackground(x - 1, y);
    if (x < w - 1) pushIfBackground(x + 1, y);
    if (y > 0) pushIfBackground(x, y - 1);
    if (y < h - 1) pushIfBackground(x, y + 1);
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

export function loadHeroArt(heroId: string, skinId: string): Promise<HTMLCanvasElement | null> {
  const key = heroArtKey(heroId, skinId);
  const cached = artCache.get(key);
  if (cached === 'missing') return Promise.resolve(null);
  if (cached) return Promise.resolve(cached);
  const pending = artPromises.get(key);
  if (pending) return pending;
  const src = `/assets/characters/${heroId}${skinId === 'base' ? '' : `-${skinId}`}.png`;
  const promise = new Promise<HTMLCanvasElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const processed = removeFlatBackground(img);
      artCache.set(key, processed ?? 'missing');
      artPromises.delete(key);
      resolve(processed);
    };
    img.onerror = () => {
      artCache.set(key, 'missing');
      artPromises.delete(key);
      resolve(null);
    };
    img.src = src;
  });
  artPromises.set(key, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Sombra y utilidades de dibujo
// ---------------------------------------------------------------------------

function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, alpha = 0.34): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#02010a';
  ctx.beginPath();
  ctx.ellipse(x, y + 6, w, w * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Héroes: sprite real con animación de combate
// ---------------------------------------------------------------------------

const HERO_DRAW_H = 128;

export function drawHeroSprite(
  ctx: CanvasRenderingContext2D,
  hero: HeroRuntime,
  t: number,
  art: HTMLCanvasElement | null
): void {
  const el = ELEMENTS[hero.def.elements[0]];
  const running = Math.abs(hero.vx) > 12;
  const bob = running ? Math.abs(Math.sin(hero.anim * 11)) * -5 : Math.sin(hero.anim * 2.6) * 2.4;
  const attack = Math.max(0, hero.attackAnim);
  const lunging = attack > 0 ? Math.sin(Math.min(1, attack * 3.2) * Math.PI) : 0;

  drawShadow(ctx, hero.x, hero.y, 26, hero.grounded ? 0.34 : 0.18);

  ctx.save();
  ctx.translate(hero.x, hero.y + bob);

  // Aura de Burst listo
  if (hero.burstCharge >= 100) {
    const pulse = 0.6 + Math.sin(t * 6) * 0.4;
    ctx.save();
    ctx.globalAlpha = 0.5 + pulse * 0.3;
    ctx.strokeStyle = el.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 2, 30 + pulse * 6, 11 + pulse * 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = el.color;
    ctx.beginPath();
    ctx.ellipse(0, 2, 34, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.scale(hero.facing, 1);
  if (running) ctx.rotate(Math.sin(hero.anim * 11) * 0.05);
  if (!hero.grounded) ctx.rotate(-0.08);
  if (lunging > 0) ctx.translate(lunging * 14, -lunging * 3);

  if (art) {
    const ratio = art.width / art.height;
    const h = HERO_DRAW_H;
    const w = h * ratio;
    const flash = hero.hitAnim > 0 ? Math.min(1, hero.hitAnim * 4) : 0;
    if (hero.flash > 0 || hero.hitAnim > 0) {
      ctx.filter = flash > 0
        ? `brightness(${1 + flash * 1.4}) saturate(${1 - flash * 0.7})`
        : 'brightness(1.7)';
    }
    if (hero.buffTime > 0) ctx.filter = `brightness(1.15) drop-shadow(0 0 8px ${el.color})`;
    ctx.drawImage(art, -w * 0.42, -h + 10, w, h);
    ctx.filter = 'none';
    if (hero.hitAnim > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flash * 0.35;
      ctx.drawImage(art, -w * 0.42, -h + 10, w, h);
      ctx.restore();
    }
  } else {
    // Sin archivo todavía: marcador abstracto de espíritu (sin rostro)
    const flick = 0.8 + Math.sin(t * 5 + hero.anim) * 0.2;
    ctx.save();
    ctx.translate(0, -34);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = el.color;
    ctx.shadowColor = el.color;
    ctx.shadowBlur = 18 * flick;
    ctx.beginPath();
    ctx.moveTo(0, -26 * flick);
    ctx.lineTo(16 * flick, 0);
    ctx.lineTo(0, 26 * flick);
    ctx.lineTo(-16 * flick, 0);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(el.icon, 0, 5);
    for (let i = 0; i < 3; i++) {
      const a = t * 2.4 + (i * Math.PI * 2) / 3;
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = el.color;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 24, Math.sin(a) * 10 - 6, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Estela de esquiva
  if (hero.flash > 0.2) {
    ctx.save();
    ctx.globalAlpha = hero.flash * 0.4;
    ctx.filter = 'brightness(2)';
    if (art) {
      const ratio = art.width / art.height;
      const h = HERO_DRAW_H;
      const w = h * ratio;
      ctx.drawImage(art, -w * 0.42 - hero.facing * 18, -h + 10, w, h);
    }
    ctx.restore();
  }

  ctx.restore();

  // Nombre del héroe activo
  ctx.save();
  ctx.font = '800 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(hero.def.name.toUpperCase(), hero.x, hero.y - HERO_DRAW_H - 14);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Enemigos: demonios abstractos animados
// ---------------------------------------------------------------------------

export function drawEnemySprite(ctx: CanvasRenderingContext2D, e: EnemyRuntime, t: number): void {
  const walk = Math.sin(t * 9 + e.seed * 40);
  const bodyColor = e.hitFlash > 0 ? '#ffffff' : e.color;
  const darkColor = e.hitFlash > 0 ? '#ffd6de' : shade(e.color, -0.42);
  const glowColor = e.hitFlash > 0 ? '#ffffff' : '#ffe08a';
  const s = e.size / 22;

  drawShadow(ctx, e.x, e.y, e.size * 1.15, e.flying ? 0.16 : 0.3);

  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.scale(e.facing, 1);

  switch (e.defId) {
    case 'imp': {
      const flap = Math.sin(t * 16 + e.seed * 30);
      // alas
      ctx.fillStyle = darkColor;
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.translate(-4 * s, -26 * s);
        ctx.rotate(dir * (0.5 + flap * 0.35));
        ctx.beginPath();
        ctx.ellipse(0, -6 * s, 5 * s, 13 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // piernas
      ctx.strokeStyle = darkColor;
      ctx.lineWidth = 3.4 * s;
      for (const off of [-5, 5]) {
        ctx.beginPath();
        ctx.moveTo(off * s, -12 * s);
        ctx.lineTo(off * s + walk * 4 * s, 0);
        ctx.stroke();
      }
      // cuerpo
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.ellipse(0, -20 * s + walk * s, 11 * s, 12 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      // cuernos
      ctx.strokeStyle = '#2a1018';
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(-6 * s, -29 * s);
      ctx.quadraticCurveTo(-9 * s, -36 * s, -4 * s, -37 * s);
      ctx.moveTo(6 * s, -29 * s);
      ctx.quadraticCurveTo(9 * s, -36 * s, 4 * s, -37 * s);
      ctx.stroke();
      // ojos
      ctx.fillStyle = glowColor;
      ctx.beginPath();
      ctx.arc(-4 * s, -22 * s, 2.2 * s, 0, Math.PI * 2);
      ctx.arc(4 * s, -22 * s, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
      // cola
      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath();
      ctx.moveTo(-8 * s, -16 * s);
      ctx.quadraticCurveTo(-16 * s, -12 * s, -13 * s, -4 * s);
      ctx.stroke();
      break;
    }
    case 'stalker': {
      const sway = Math.sin(t * 7 + e.seed * 20) * 2;
      ctx.fillStyle = bodyColor;
      // cuerpo encorvado
      ctx.beginPath();
      ctx.moveTo(-9 * s, 0);
      ctx.quadraticCurveTo(-12 * s, -34 * s + sway, 0, -40 * s);
      ctx.quadraticCurveTo(12 * s, -34 * s + sway, 9 * s, 0);
      ctx.closePath();
      ctx.fill();
      // pinchos
      ctx.strokeStyle = darkColor;
      ctx.lineWidth = 2.6 * s;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-6 * s + i * 6 * s, -30 * s + sway);
        ctx.lineTo(-4 * s + i * 6 * s, -44 * s - i * 3 * s);
        ctx.stroke();
      }
      // garras
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = 2.2 * s;
      ctx.beginPath();
      ctx.moveTo(8 * s, -26 * s);
      ctx.lineTo(16 * s, -20 * s + walk * 3 * s);
      ctx.stroke();
      // ojo único
      ctx.fillStyle = glowColor;
      ctx.beginPath();
      ctx.ellipse(2 * s, -34 * s + sway, 3.4 * s, 2.4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'brute': {
      const breathe = Math.sin(t * 3.4 + e.seed * 15) * 1.6;
      // piernas toscas
      ctx.fillStyle = darkColor;
      ctx.fillRect(-12 * s, -14 * s, 9 * s, 14 * s + walk * 2 * s);
      ctx.fillRect(3 * s, -14 * s, 9 * s, 14 * s - walk * 2 * s);
      // cuerpo rocoso
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.moveTo(-16 * s, -12 * s);
      ctx.quadraticCurveTo(-20 * s, -34 * s + breathe, -6 * s, -40 * s + breathe);
      ctx.quadraticCurveTo(12 * s, -46 * s + breathe, 17 * s, -30 * s + breathe);
      ctx.quadraticCurveTo(20 * s, -10 * s, 12 * s, -10 * s);
      ctx.closePath();
      ctx.fill();
      // grietas brillantes
      ctx.strokeStyle = ELEMENTS[e.element].color;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.moveTo(-6 * s, -32 * s);
      ctx.lineTo(-2 * s, -24 * s);
      ctx.lineTo(-7 * s, -16 * s);
      ctx.moveTo(6 * s, -34 * s);
      ctx.lineTo(9 * s, -24 * s);
      ctx.stroke();
      ctx.globalAlpha = 1;
      // ojos pequeños hundidos
      ctx.fillStyle = glowColor;
      ctx.beginPath();
      ctx.arc(2 * s, -36 * s + breathe, 2 * s, 0, Math.PI * 2);
      ctx.arc(9 * s, -34 * s + breathe, 2 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'caster': {
      const hover = Math.sin(t * 3 + e.seed * 25) * 4;
      ctx.translate(0, hover);
      // círculo mágico
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = ELEMENTS[e.element].color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 8, 20 * s, 7 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(t * 2);
      ctx.beginPath();
      ctx.rect(-12 * s, -12 * s, 24 * s, 24 * s);
      ctx.stroke();
      ctx.restore();
      // alas
      ctx.fillStyle = darkColor;
      const flap = Math.sin(t * 12 + e.seed * 30);
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.translate(0, -30 * s);
        ctx.rotate(dir * (0.4 + flap * 0.3));
        ctx.beginPath();
        ctx.ellipse(dir * 12 * s, -4 * s, 14 * s, 5 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // ojo gigante
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.ellipse(0, -26 * s, 13 * s, 15 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8f4ff';
      ctx.beginPath();
      ctx.ellipse(0, -26 * s, 8 * s, 9 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ELEMENTS[e.element].color;
      ctx.beginPath();
      ctx.arc(0, -26 * s, 4.4 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0a0410';
      ctx.beginPath();
      ctx.arc(0, -26 * s, 2 * s, 0, Math.PI * 2);
      ctx.fill();
      // pestañas/tentáculos
      ctx.strokeStyle = darkColor;
      ctx.lineWidth = 2 * s;
      for (let i = 0; i < 4; i++) {
        const a = -0.6 + i * 0.4 + Math.sin(t * 6 + i) * 0.1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - Math.PI) * 11 * s, -26 * s + Math.sin(a - Math.PI) * 12 * s);
        ctx.lineTo(Math.cos(a - Math.PI) * 17 * s, -26 * s + Math.sin(a - Math.PI) * 19 * s);
        ctx.stroke();
      }
      break;
    }
    default: {
      // jefe: demonio coronado con alas y aura
      const breathe = Math.sin(t * 3 + e.seed * 10) * 2;
      const flap = Math.sin(t * 8 + e.seed * 20);
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = ELEMENTS[e.element].color;
      ctx.beginPath();
      ctx.arc(0, -34 * s, 34 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // alas grandes
      ctx.fillStyle = darkColor;
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.translate(0, -52 * s);
        ctx.rotate(dir * (0.35 + flap * 0.22));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(dir * 30 * s, -26 * s, dir * 38 * s, 4 * s);
        ctx.quadraticCurveTo(dir * 22 * s, 8 * s, 0, 8 * s);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      // piernas
      ctx.strokeStyle = darkColor;
      ctx.lineWidth = 5 * s;
      for (const off of [-8, 8]) {
        ctx.beginPath();
        ctx.moveTo(off * s, -24 * s);
        ctx.lineTo(off * s + walk * 3 * s, 0);
        ctx.stroke();
      }
      // torso
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.moveTo(-13 * s, -22 * s);
      ctx.quadraticCurveTo(-17 * s, -52 * s + breathe, 0, -58 * s + breathe);
      ctx.quadraticCurveTo(17 * s, -52 * s + breathe, 13 * s, -22 * s);
      ctx.closePath();
      ctx.fill();
      // cuernos coronados
      ctx.strokeStyle = '#1a0a12';
      ctx.lineWidth = 3.4 * s;
      ctx.beginPath();
      ctx.moveTo(-7 * s, -56 * s + breathe);
      ctx.quadraticCurveTo(-14 * s, -70 * s, -5 * s, -72 * s);
      ctx.moveTo(7 * s, -56 * s + breathe);
      ctx.quadraticCurveTo(14 * s, -70 * s, 5 * s, -72 * s);
      ctx.stroke();
      // ojos ardientes
      ctx.fillStyle = glowColor;
      ctx.save();
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(-5 * s, -50 * s + breathe, 2.6 * s, 0, Math.PI * 2);
      ctx.arc(5 * s, -50 * s + breathe, 2.6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
  }
  ctx.restore();

  // barra de vida (estilo GrandChase: verde)
  if (e.hp < e.maxHp) {
    const w = e.boss ? 64 : 40;
    const pct = Math.max(0, e.hp / e.maxHp);
    const yy = e.y - (e.flying ? 66 : e.boss ? 92 : 58) - (e.defId === 'caster' ? 8 : 0);
    ctx.save();
    ctx.fillStyle = 'rgba(4,2,10,0.72)';
    roundRect(ctx, e.x - w / 2 - 2, yy - 5, w + 4, 8, 3);
    ctx.fill();
    ctx.fillStyle = pct > 0.5 ? '#7dff8a' : pct > 0.25 ? '#ffd166' : '#ff4d6d';
    roundRect(ctx, e.x - w / 2, yy - 3.4, Math.max(1, w * pct), 4.8, 2);
    ctx.fill();
    ctx.restore();
  }

  // aturdido: estrellas orbitando
  if (e.stun > 0) {
    for (let i = 0; i < 3; i++) {
      const a = t * 5 + (i * Math.PI * 2) / 3;
      const sx = e.x + Math.cos(a) * 16;
      const sy = e.y - (e.boss ? 96 : 62) + Math.sin(a) * 6;
      ctx.fillStyle = '#ffd166';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★', sx, sy);
    }
  }
  // veneno
  if (e.dot) {
    ctx.fillStyle = 'rgba(125,255,106,0.8)';
    for (let i = 0; i < 3; i++) {
      const a = t * 4 + i * 2.1;
      ctx.beginPath();
      ctx.arc(e.x + Math.cos(a) * 14, e.y - 20 + Math.sin(a) * 8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function shade(hex: string, amount: number): string {
  const m = hex.replace('#', '');
  const num = parseInt(m.length === 3 ? m.split('').map((c) => c + c).join('') : m, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + Math.round(255 * amount)));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + Math.round(255 * amount)));
  const b = Math.max(0, Math.min(255, (num & 255) + Math.round(255 * amount)));
  return `rgb(${r},${g},${b})`;
}

// ---------------------------------------------------------------------------
// Invocados, proyectiles y partículas
// ---------------------------------------------------------------------------

export function drawSummon(ctx: CanvasRenderingContext2D, s: Summon, t: number): void {
  const pulse = 0.85 + Math.sin(t * 7 + s.x) * 0.15;
  ctx.save();
  ctx.globalAlpha = Math.min(1, s.life / 0.6);
  ctx.fillStyle = s.color;
  ctx.shadowColor = s.color;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(s.x, s.y - 26, 8 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(s.x - 2, s.y - 29, 2.6, 0, Math.PI * 2);
  ctx.fill();
  const a = t * 4 + s.x;
  ctx.fillStyle = s.color;
  ctx.globalAlpha *= 0.7;
  ctx.beginPath();
  ctx.arc(s.x + Math.cos(a) * 13, s.y - 30 + Math.sin(a) * 5, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawProjectileSprite(ctx: CanvasRenderingContext2D, p: Projectile): void {
  ctx.save();
  ctx.translate(p.x, p.y);
  const ang = Math.atan2(p.vy, p.vx);
  ctx.rotate(ang);
  // estela
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = p.color;
  ctx.beginPath();
  ctx.moveTo(-p.radius * 3.2, 0);
  ctx.lineTo(0, -p.radius * 0.7);
  ctx.lineTo(0, p.radius * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.shadowColor = p.color;
  ctx.shadowBlur = 10;
  // naipe (cartas giratorias) vs orbe
  if (p.element === 'summon') {
    ctx.fillStyle = '#fff6fa';
    ctx.fillRect(-p.radius, -p.radius * 1.4, p.radius * 2, p.radius * 2.8);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.radius * 0.7, -p.radius * 1.1, p.radius * 1.4, p.radius * 2.2);
  } else {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(-p.radius * 0.25, -p.radius * 0.3, p.radius * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
  const lifeRatio = Math.max(0, p.life / p.maxLife);
  ctx.save();
  ctx.globalAlpha = Math.min(1, lifeRatio * 1.6);
  if (p.kind === 'text') {
    ctx.font = `${p.angle && p.angle > 0 ? 800 : 700} ${p.angle && p.angle > 0 ? 17 : 13}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(2,1,8,0.85)';
    ctx.strokeText(p.text ?? '', p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text ?? '', p.x, p.y);
  } else if (p.kind === 'ring') {
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1 - lifeRatio) * 2.6 + 4, 0, Math.PI * 2);
    ctx.stroke();
  } else if (p.kind === 'slash') {
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3;
    ctx.rotate(p.angle ?? 0);
    ctx.beginPath();
    ctx.arc(0, 0, p.size, -0.7, 0.7);
    ctx.stroke();
  } else if (p.kind === 'smoke') {
    ctx.globalAlpha *= 0.34;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1.6 - lifeRatio), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.6, p.size * lifeRatio), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Núcleo, portal y fondo con scroll parallax
// ---------------------------------------------------------------------------

export function drawCore(
  ctx: CanvasRenderingContext2D,
  ratio: number,
  t: number,
  invincible: boolean
): void {
  const x = CORE_X;
  const baseY = GROUND_Y + 8;
  const pulse = 0.9 + Math.sin(t * 3) * 0.1;
  const color = invincible ? '#ffd166' : ratio > 0.5 ? '#7de3ff' : ratio > 0.25 ? '#ffd166' : '#ff4d6d';

  drawShadow(ctx, x, baseY, 34, 0.4);

  // pedestal
  ctx.fillStyle = '#181226';
  roundRect(ctx, x - 26, baseY - 12, 52, 16, 5);
  ctx.fill();
  ctx.fillStyle = '#241a3a';
  roundRect(ctx, x - 20, baseY - 18, 40, 10, 4);
  ctx.fill();

  // cristal
  ctx.save();
  ctx.translate(x, baseY - 52);
  ctx.rotate(Math.sin(t * 1.4) * 0.05);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.92;
  ctx.shadowColor = color;
  ctx.shadowBlur = 26;
  ctx.beginPath();
  ctx.moveTo(0, -40);
  ctx.lineTo(17, -8);
  ctx.lineTo(9, 30);
  ctx.lineTo(-9, 30);
  ctx.lineTo(-17, -8);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.moveTo(-6, -22);
  ctx.lineTo(2, -10);
  ctx.lineTo(-4, 4);
  ctx.lineTo(-11, -10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // anillo de vida
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(x, baseY - 52, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(x, baseY - 52, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, ratio));
  ctx.stroke();
  ctx.restore();

  if (invincible) {
    ctx.save();
    ctx.globalAlpha = 0.3 + Math.sin(t * 5) * 0.12;
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(x, baseY - 46, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawPortal(ctx: CanvasRenderingContext2D, x: number, t: number, open: boolean): void {
  const y = GROUND_Y - 40;
  ctx.save();
  ctx.translate(x, y);
  // grieta vertical
  ctx.strokeStyle = 'rgba(255,80,140,0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -84);
  for (let i = 0; i <= 6; i++) {
    const yy = -84 + i * 14;
    ctx.lineTo(Math.sin(i * 2.7 + t) * 5, yy);
  }
  ctx.stroke();
  if (open) {
    const r = 44 + Math.sin(t * 5) * 5;
    ctx.globalAlpha = 0.5;
    const g = ctx.createRadialGradient(0, -40, 4, 0, -40, r);
    g.addColorStop(0, 'rgba(176,107,255,0.95)');
    g.addColorStop(0.55, 'rgba(90,30,150,0.6)');
    g.addColorStop(1, 'rgba(20,6,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, -40, r * 0.7, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#c9a0ff';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const rr = r * (0.4 + i * 0.2);
      const a0 = t * (2 + i) % (Math.PI * 2);
      ctx.beginPath();
      ctx.ellipse(0, -40, rr * 0.55, rr, 0, a0, a0 + Math.PI * 1.2);
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const a = t * 3 + i * 1.26;
      ctx.fillStyle = 'rgba(255,180,255,0.85)';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 20, -40 + Math.sin(a) * 34, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  t: number,
  camX: number
): void {
  const corruption = stage.corruption;
  // cielo
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, stage.palette.sky);
  sky.addColorStop(0.72, shade(stage.palette.sky, -0.07));
  sky.addColorStop(1, '#0a0512');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // estrellas
  for (let i = 0; i < 46; i++) {
    const sx = (hash(i * 7.3) * 1400 - camX * 0.04) % VIEW_W;
    const x = sx < 0 ? sx + VIEW_W : sx;
    const y = hash(i * 3.1) * 220;
    const tw = 0.4 + hash(i * 9.7) * 0.6;
    ctx.globalAlpha = (0.35 + Math.sin(t * 1.6 + i) * 0.25) * tw;
    ctx.fillStyle = '#efe6ff';
    ctx.fillRect(x, y, 1.7, 1.7);
  }
  ctx.globalAlpha = 1;

  // luna sangrienta
  const moonX = 760 - camX * 0.03;
  const moonY = 92;
  const mg = ctx.createRadialGradient(moonX, moonY, 10, moonX, moonY, 90);
  mg.addColorStop(0, 'rgba(255,120,140,0.5)');
  mg.addColorStop(1, 'rgba(255,120,140,0)');
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = corruption > 0.5 ? '#ffb3ad' : '#f5d9ff';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(120,20,60,0.35)';
  ctx.beginPath();
  ctx.arc(moonX - 9, moonY - 7, 7, 0, Math.PI * 2);
  ctx.arc(moonX + 10, moonY + 8, 5, 0, Math.PI * 2);
  ctx.fill();

  // capa lejana: skyline
  ctx.fillStyle = shade(stage.palette.sky, -0.55);
  drawSkyline(ctx, camX * 0.16, 300, 118, 27, 0.55);
  // capa media: edificios rotos
  ctx.fillStyle = shade(stage.palette.sky, -0.68);
  drawSkyline(ctx, camX * 0.38 + 60, 360, 170, 19, 0.75 + corruption * 0.6);
  // venas de corrupción en capa media
  ctx.strokeStyle = stage.palette.accent;
  ctx.globalAlpha = 0.24 + corruption * 0.3;
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const bx = ((hash(i * 5.5) * 2600 - camX * 0.38) % 1400 + 1400) % 1400 - 200;
    const bh = 170 * (0.55 + hash(i * 2.2) * 0.5);
    const by = 360 - bh;
    ctx.beginPath();
    ctx.moveTo(bx + 20, by + bh * 0.3);
    ctx.quadraticCurveTo(bx + 34, by + bh * 0.6, bx + 12, by + bh);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // niebla
  ctx.fillStyle = stage.palette.fog;
  ctx.fillRect(0, 240, VIEW_W, 160);

  // suelo
  const groundGrad = ctx.createLinearGradient(0, GROUND_Y - 10, 0, VIEW_H);
  groundGrad.addColorStop(0, shade(stage.palette.ground, 0.04));
  groundGrad.addColorStop(1, '#060310');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, GROUND_Y - 10, VIEW_W, VIEW_H - GROUND_Y + 10);
  // borde de acera
  ctx.fillStyle = shade(stage.palette.ground, 0.12);
  ctx.fillRect(0, GROUND_Y - 10, VIEW_W, 3);
  // baldosas y grietas brillantes (parallax 1:1)
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  const tileW = 64;
  const off = camX % tileW;
  for (let x = -off; x < VIEW_W; x += tileW) {
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y - 7);
    ctx.lineTo(x - 14, VIEW_H);
    ctx.stroke();
  }
  ctx.strokeStyle = stage.palette.accent;
  for (let i = 0; i < 12; i++) {
    const cx = ((hash(i * 11.3) * WORLD_W - camX) % (VIEW_W + 200) + VIEW_W + 200) % (VIEW_W + 200) - 100;
    const cy = GROUND_Y + 18 + hash(i * 6.1) * 52;
    ctx.globalAlpha = 0.3 + Math.sin(t * 2 + i) * 0.12;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 14, cy + 7);
    ctx.lineTo(cx + 8, cy + 16);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // escombros
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 14; i++) {
    const dx = ((hash(i * 13.7) * WORLD_W - camX) % (VIEW_W + 100) + VIEW_W + 100) % (VIEW_W + 100) - 50;
    const dy = GROUND_Y + 12 + hash(i * 4.9) * 56;
    ctx.fillRect(dx, dy, 6 + hash(i) * 10, 3);
  }

  // brasas de corrupción flotando
  const emberCount = Math.round(14 + corruption * 26);
  for (let i = 0; i < emberCount; i++) {
    const ex = ((hash(i * 17.1) * 2000 + t * (9 + hash(i) * 16) - camX * 0.9) % (VIEW_W + 60) + VIEW_W + 60) % (VIEW_W + 60) - 30;
    const ey = 180 + hash(i * 3.7) * 320 - ((t * 14 * (0.4 + hash(i * 2.9))) % 260);
    ctx.globalAlpha = 0.5 * Math.max(0, Math.min(1, (ey - 60) / 300));
    ctx.fillStyle = i % 3 === 0 ? stage.palette.accent : '#ff9a5a';
    ctx.beginPath();
    ctx.arc(ex, ey, 1.4 + hash(i * 8.3) * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawSkyline(
  ctx: CanvasRenderingContext2D,
  offset: number,
  baseY: number,
  maxH: number,
  count: number,
  broken: number
): void {
  const span = 220;
  const start = -((offset % span) + span) % span;
  for (let i = -1; i < VIEW_W / span + 2; i++) {
    const idx = Math.abs(Math.floor((offset / span) + i)) + 1;
    const x = start + i * span;
    const h = maxH * (0.4 + hash(idx * 3.7) * 0.6);
    const w = 60 + hash(idx * 7.9) * 70;
    ctx.fillRect(x, baseY - h, w, h + 40);
    // antena
    if (hash(idx * 2.3) > 0.6) {
      ctx.fillRect(x + w / 2 - 1, baseY - h - 22, 2, 22);
    }
    // ventanas rotas encendidas
    if (hash(idx * 5.1) < broken) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,180,90,0.24)';
      for (let wy = 0; wy < h - 20; wy += 18) {
        for (let wx = 6; wx < w - 8; wx += 16) {
          if (hash(idx * 31.7 + wy * wx) > 0.82) {
            ctx.fillRect(x + wx, baseY - h + 10 + wy, 5, 7);
          }
        }
      }
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// Overlays de pantalla (sin cámara)
// ---------------------------------------------------------------------------

export function drawBossBar(
  ctx: CanvasRenderingContext2D,
  name: string,
  hp: number,
  max: number
): void {
  const w = 300;
  const h = 14;
  const x = 18;
  const y = 46;
  const pct = Math.max(0, hp / max);
  ctx.save();
  ctx.font = '800 12px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(name.toUpperCase(), x, y - 5);
  ctx.fillStyle = 'rgba(4,2,10,0.75)';
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, '#ff4d6d');
  g.addColorStop(1, '#ff9a5a');
  ctx.fillStyle = g;
  roundRect(ctx, x + 2, y + 2, Math.max(2, (w - 4) * pct), h - 4, 3);
  ctx.fill();
  // segmentos
  ctx.strokeStyle = 'rgba(4,2,10,0.65)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(x + (w / 6) * i, y);
    ctx.lineTo(x + (w / 6) * i, y + h);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawWaveBanner(
  ctx: CanvasRenderingContext2D,
  title: string,
  sub: string,
  alpha: number
): void {
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.textAlign = 'center';
  ctx.font = '900 44px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(4,2,10,0.6)';
  ctx.fillText(title, VIEW_W / 2 + 2, 198 + 2);
  const g = ctx.createLinearGradient(0, 160, 0, 210);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#ff9ab8');
  ctx.fillStyle = g;
  ctx.fillText(title, VIEW_W / 2, 198);
  ctx.font = '800 15px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(sub, VIEW_W / 2, 226);
  ctx.restore();
}

export function drawOffscreenPortalMarker(
  ctx: CanvasRenderingContext2D,
  portalX: number,
  camX: number,
  t: number
): void {
  const screenX = portalX - camX;
  if (screenX > 30 && screenX < VIEW_W - 30) return;
  const x = screenX <= 30 ? 26 : VIEW_W - 26;
  const dir = screenX <= 30 ? -1 : 1;
  ctx.save();
  ctx.globalAlpha = 0.65 + Math.sin(t * 6) * 0.25;
  ctx.fillStyle = '#c9a0ff';
  ctx.beginPath();
  ctx.moveTo(x + dir * 10, VIEW_H / 2);
  ctx.lineTo(x - dir * 8, VIEW_H / 2 - 12);
  ctx.lineTo(x - dir * 8, VIEW_H / 2 + 12);
  ctx.closePath();
  ctx.fill();
  ctx.font = '800 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PORTAL', x, VIEW_H / 2 + 30);
  ctx.restore();
}

export { lerp };
