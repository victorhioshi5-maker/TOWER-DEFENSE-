'use client';

// ---------------------------------------------------------------------------
// Age of Defenders: Demon Souls — Renderizador (estilo GrandChase).
// El campo de batalla usa las imágenes REALES de /assets/characters/*.png
// como sprites de combate. El navegador les recorta el fondo claro una sola
// vez (procesamiento de la imagen del usuario; el código no dibuja rostros).
// Los enemigos son símbolos demoníacos abstractos dibujados con formas.
// ---------------------------------------------------------------------------

import { ELEMENTS, type StageDef, type StageTheme } from './data';
import type { EnemyRuntime, HeroRuntime, Particle, Projectile, Summon } from './game-types';

export const VIEW_W = 1200;
export const VIEW_H = 675;
export const WORLD_W = 3800;
export const GROUND_Y = 592;
export const CORE_X = 96;

/**
 * Plataformas de un sentido (multi-piso estilo Grand Chase).
 * y = altura del piso superior; se aterriza cayendo desde arriba y se
 * atraviesa bajando con el joystick hacia abajo.
 */
export interface PlatformRect {
  x: number;
  y: number;
  w: number;
}

export const MID_Y = 500;
export const TOP_Y = 408;
export const PLATFORMS: PlatformRect[] = [
  { x: 330, y: MID_Y, w: 330 },
  { x: 880, y: MID_Y, w: 340 },
  { x: 1490, y: MID_Y, w: 330 },
  { x: 2090, y: MID_Y, w: 340 },
  { x: 2690, y: MID_Y, w: 330 },
  { x: 3280, y: MID_Y, w: 360 },
  { x: 560, y: TOP_Y, w: 260 },
  { x: 1180, y: TOP_Y, w: 260 },
  { x: 1900, y: TOP_Y, w: 260 },
  { x: 2540, y: TOP_Y, w: 260 },
  { x: 3120, y: TOP_Y, w: 280 },
];

/** Piso bajo los pies en x al caer desde fromY: top de plataforma o suelo. */
export function floorYAt(x: number, fromY: number): number | null {
  let best: number | null = null;
  for (const p of PLATFORMS) {
    if (x >= p.x - 6 && x <= p.x + p.w + 6 && p.y >= fromY - 10) {
      if (best === null || p.y < best) best = p.y;
    }
  }
  if (GROUND_Y >= fromY - 10 && (best === null || GROUND_Y < best)) best = GROUND_Y;
  return best;
}

/** ¿Hay piso al nivel exacto de y en x? (para caminar por el borde) */
export function hasFloorAt(x: number, y: number): boolean {
  for (const p of PLATFORMS) {
    if (Math.abs(p.y - y) <= 6 && x >= p.x - 6 && x <= p.x + p.w + 6) return true;
  }
  return Math.abs(GROUND_Y - y) <= 6;
}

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

/** Carga un PNG ya recortado (fondo transparente) sin reprocesar. */
function loadPlain(url: string, cacheKey: string): Promise<HTMLCanvasElement | null> {
  const cached = artCache.get(cacheKey);
  if (cached === 'missing') return Promise.resolve(null);
  if (cached) return Promise.resolve(cached);
  const pending = artPromises.get(cacheKey);
  if (pending) return pending;
  const promise = new Promise<HTMLCanvasElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(img, 0, 0);
      artCache.set(cacheKey, ctx ? canvas : 'missing');
      artPromises.delete(cacheKey);
      resolve(ctx ? canvas : null);
    };
    img.onerror = () => {
      artCache.set(cacheKey, 'missing');
      artPromises.delete(cacheKey);
      resolve(null);
    };
    img.src = url;
  });
  artPromises.set(cacheKey, promise);
  return promise;
}

/** Arte de cuerpo completo: pose idle ('') o ataque ('-atk'). */
export function loadBodyArt(heroId: string, pose: '' | '-atk'): Promise<HTMLCanvasElement | null> {
  return loadPlain(`/assets/characters/body/${heroId}${pose}.png`, `body|${heroId}${pose}`);
}

/** Sprite OFICIAL del elenco (ranura de imagen por personaje; color elemental si falta). */
export function loadOfficialArt(heroId: string): Promise<HTMLCanvasElement | null> {
  return loadPlain(`/assets/characters/official/${heroId}.png`, `official|${heroId}`);
}

/** Primer plano del rostro para el Cut-In del Burst. */
export function loadFaceArt(heroId: string): Promise<HTMLCanvasElement | null> {
  return loadPlain(`/assets/characters/official/${heroId}-face.png`, `face|${heroId}`);
}

/** Arte IA de enemigo (si no existe el archivo, el motor dibuja su demonio vectorial). */
export function loadEnemyArt(defId: string): Promise<HTMLCanvasElement | null> {
  return loadPlain(`/assets/characters/body/enemy-${defId}.png`, `enemy|${defId}`);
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
  // Si el PNG ya trae transparencia (limpieza offline), no se procesa:
  // re-umbralizar podría comerse partes oscuras del personaje.
  try {
    const probe = ctx.getImageData(0, 0, w, 2).data;
    let transparent = 0;
    for (let i = 3; i < probe.length; i += 4) if (probe[i] < 200) transparent++;
    if (transparent > probe.length / 8) return canvas;
  } catch {
    /* sin acceso a pixeles: continuar con el recorte clásico */
  }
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
// Héroes: arte IA de cuerpo entero con animación de combate
// ---------------------------------------------------------------------------

const HERO_BODY_H = 168; // +33% de presencia en escena (antes 126): se aprecian extremidades y armas

/** Altura de las manos/arma sobre los pies: el ancla real del disparo.
 *  Alineada con la pose dibujada (hombro a ~0.75H, mano extendida). */
export function handHeight(hero: HeroRuntime): number {
  const id = hero.def.id;
  if (id === 'yuri') return Math.round(HERO_BODY_H * 0.74); // lanzagranadas al hombro
  if (id === 'nova') return Math.round(HERO_BODY_H * 0.71); // rifle apoyado
  if (id === 'aria' || id === 'alucia') return Math.round(HERO_BODY_H * 0.76); // lanzar sobre la cabeza
  if (id === 'lucia' || id === 'jauren' || id === 'mercireless') return Math.round(HERO_BODY_H * 0.68); // grimorio flotante
  if (id === 'erian' || id === 'elian' || id === 'seres') return Math.round(HERO_BODY_H * 0.52); // puños/lanza
  return Math.round(HERO_BODY_H * 0.7); // pistolas a la altura de la mano extendida
}

/** Imagen fantasma de la esquiva / impulso (estela del ESQ) */
export interface GhostAfterimage {
  x: number;
  y: number;
  facing: 1 | -1;
  /** Segundos desde que nació el fantasma */
  t: number;
  color: string;
  art: HTMLCanvasElement | null;
}

export function drawHeroGhost(ctx: CanvasRenderingContext2D, g: GhostAfterimage): void {
  const life = Math.max(0, 1 - g.t / 0.38);
  ctx.save();
  ctx.translate(g.x, g.y);
  ctx.scale(g.facing, 1);
  if (g.art) {
    const ratio = g.art.width / g.art.height;
    const h = HERO_BODY_H;
    const w = h * ratio;
    // aditivo en vez de ctx.filter: mucho más barato en móvil a alta resolución
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = life * 0.4;
    ctx.drawImage(g.art, -w * 0.5, -h + 2, w, h);
    ctx.globalAlpha = life * 0.22;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = g.color;
    ctx.globalAlpha = life * 0.16;
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.45, w * 0.3, h * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // sin arte: silueta de color elemental
    ctx.globalAlpha = life * 0.4;
    ctx.fillStyle = g.color;
    ctx.shadowColor = g.color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.ellipse(0, -36, 14, 34, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Dibuja el sprite en tiras horizontales con onda orgánica: la cabeza lidera al
 * correr, el torso ondea con retardo y el idle respira. Da vida a una sola
 * imagen estática (animación procedural estilo paper-doll).
 */
function drawSpriteSlices(
  ctx: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  x0: number,
  y0: number,
  w: number,
  h: number,
  lean: number,
  waveAmp: number,
  phase: number
): void {
  const slices = 12;
  const srcSliceH = img.height / slices;
  const dstSliceH = h / slices;
  for (let i = 0; i < slices; i++) {
    // u = 0 en los pies, 1 en la cabeza (la fuente crece hacia arriba)
    const u = 1 - i / (slices - 1);
    const offX =
      lean * Math.pow(u, 1.7) +
      Math.sin(phase - i * 0.62) * waveAmp * u +
      Math.cos(phase * 1.9 - i * 1.1) * waveAmp * 0.3 * u;
    ctx.drawImage(
      img,
      0,
      srcSliceH * i,
      img.width,
      srcSliceH,
      x0 + offX,
      y0 + dstSliceH * i,
      w,
      dstSliceH + 0.7 // solape mínimo para que no aparezcan líneas
    );
  }
}

/** Parte articulada del rig: imagen + posición relativa al origen (pies) + pivote local */
export interface RigPart {
  img: HTMLCanvasElement;
  /** Offset de la esquina de la pieza respecto al origen (centro-x, línea de pies) en px del arte */
  dx: number;
  dy: number;
  /** Pivote de rotación en coords locales de la pieza */
  px: number;
  py: number;
}

/** Esqueleto del personaje: cabeza, torso, dos piernas y brazos opcionales */
export interface HeroRig {
  /** Altura del bbox del arte en px (referencia de escala) */
  scale: number;
  parts: { head: RigPart; torso: RigPart; legA: RigPart; legB: RigPart; armA?: RigPart; armB?: RigPart };
  /** Amplitud de balanceo de brazos (radianes) */
  swA: number;
  swB: number;
  /** Distancia pivote-torso → línea del cuello (px del arte) para seguimiento rígido */
  neckR: number;
}

/** Carga el rig articulado generado por scripts/build_rigs.py (null si falta) */
export async function loadHeroRig(heroId: string): Promise<HeroRig | null> {
  try {
    const res = await fetch(`/assets/characters/rig/${heroId}/rig.json`);
    if (!res.ok) return null;
    const meta = (await res.json()) as {
      scaleRef: number;
      swA?: number;
      swB?: number;
      neckR?: number;
      parts: Record<string, { file: string; dx: number; dy: number; px: number; py: number }>;
    };
    const base = ['head', 'torso', 'legA', 'legB'] as const;
    const optional = ['armA', 'armB'] as const;
    const parts = {} as HeroRig['parts'];
    for (const k of base) {
      const m = meta.parts[k];
      if (!m) return null;
      const img = await loadPlain(`/assets/characters/rig/${heroId}/${m.file}`, `rig|${heroId}|${k}`);
      if (!img) return null;
      parts[k] = { img, dx: m.dx, dy: m.dy, px: m.px, py: m.py };
    }
    for (const k of optional) {
      const m = meta.parts[k];
      if (!m) continue;
      const img = await loadPlain(`/assets/characters/rig/${heroId}/${m.file}`, `rig|${heroId}|${k}`);
      if (!img) continue;
      parts[k] = { img, dx: m.dx, dy: m.dy, px: m.px, py: m.py };
    }
    return {
      scale: meta.scaleRef,
      parts,
      swA: typeof meta.swA === 'number' ? meta.swA : 0,
      swB: typeof meta.swB === 'number' ? meta.swB : 0,
      neckR: typeof meta.neckR === 'number' ? meta.neckR : Math.round(meta.scaleRef * 0.36),
    };
  } catch {
    return null;
  }
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - x, 3);
}

/** Arquetipo de combate por héroe (espejo del motor, para poses de ataque) */
function heroArchetype(id: string): 'shooter' | 'thrower' | 'melee' | 'artillery' | 'caster' {
  switch (id) {
    case 'alise':
    case 'dhan':
    case 'nova':
      return 'shooter';
    case 'aria':
    case 'alucia':
      return 'thrower';
    case 'erian':
    case 'elian':
    case 'seres':
      return 'melee';
    case 'yuri':
      return 'artillery';
    default:
      return 'caster';
  }
}

// ---------------------------------------------------------------------------
// ESQUELETO PROCEDURAL v2 (action-RPG): pelvis con rebote de zancada, torso con
// inclinación dinámica (hasta 30-40°), piernas de DOS HUESOS resueltas por IK
// (rodilla real: la tira de imagen se curva sobre la poligonal cadera→rodilla→pie),
// brazos con arma en diagonal y cabeza con seguimiento rígido del torso.
// Unidades = px del arte original (escala = HERO_BODY_H / rig.scale).
// ---------------------------------------------------------------------------

interface Vec2 { x: number; y: number }

interface RigSkeleton {
  pelvis: Vec2;
  neck: Vec2;
  shA: Vec2;
  shB: Vec2;
  hipA: Vec2;
  hipB: Vec2;
  legLenA: number;
  legLenB: number;
  legSrcA: number;
  legSrcB: number;
}

const skeletonCache = new WeakMap<HeroRig, RigSkeleton>();

function rigSkeleton(rig: HeroRig): RigSkeleton {
  let sk = skeletonCache.get(rig);
  if (sk) return sk;
  const piv = (p: RigPart): Vec2 => ({ x: p.dx + p.px, y: p.dy + p.py });
  const torso = piv(rig.parts.torso);
  const legA = rig.parts.legA;
  const legB = rig.parts.legB;
  sk = {
    pelvis: torso,
    neck: piv(rig.parts.head),
    shA: rig.parts.armA ? piv(rig.parts.armA) : { x: torso.x - 70, y: torso.y - 290 },
    shB: rig.parts.armB ? piv(rig.parts.armB) : { x: torso.x + 70, y: torso.y - 290 },
    hipA: piv(legA),
    hipB: piv(legB),
    legLenA: legA.img.height - legA.py,
    legLenB: legB.img.height - legB.py,
    legSrcA: legA.py,
    legSrcB: legB.py,
  };
  skeletonCache.set(rig, sk);
  return sk;
}

const BEND_SLICES = 12;

/** Pierna de 2 huesos: resuelve la rodilla por IK y curva la tira de imagen a
 *  lo largo de una BÉZIER cadera→rodilla→pie (flexión suave y continua). */
function drawLegIK(
  ctx: CanvasRenderingContext2D,
  part: RigPart,
  srcY: number,
  legLen: number,
  hx: number,
  hy: number,
  fx: number,
  fy: number,
  bendDir: number,
  flash: number
): void {
  const img = part.img;
  // los dos huesos suman EXACTAMENTE la longitud del arte: así la pierna recta
  // tilea sin huecos (al doblar, el arco se acorta y las bandas solapan)
  const srcH0 = img.height - srcY;
  const L1 = srcH0 * 0.5;
  const L2 = srcH0 * 0.5;
  void legLen;
  let dx = fx - hx;
  let dy = fy - hy;
  let d = Math.hypot(dx, dy);
  const minD = 16;
  const maxD = L1 + L2 - 1.5;
  if (d < minD) {
    const k = minD / (d || 1);
    dx *= k; dy *= k; d = minD;
  } else if (d > maxD) {
    const k = maxD / (d || 1);
    dx *= k; dy *= k; d = maxD;
  }
  const base = Math.atan2(dy, dx);
  const cosA = Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const a = Math.acos(cosA) * bendDir;
  const kx = hx + Math.cos(base + a) * L1;
  const ky = hy + Math.sin(base + a) * L1;

  // Bézier cuadrática por la rodilla: curva continua, sin acodo visual
  const SAMPLES = 26;
  const lens: number[] = [0];
  let pxPrev = hx;
  let pyPrev = hy;
  for (let i = 1; i <= SAMPLES; i++) {
    const u = i / SAMPLES;
    const v = 1 - u;
    const bx = v * v * hx + 2 * v * u * kx + u * u * fx;
    const by = v * v * hy + 2 * v * u * ky + u * u * fy;
    lens.push(lens[i - 1] + Math.hypot(bx - pxPrev, by - pyPrev));
    pxPrev = bx;
    pyPrev = by;
  }
  const total = lens[SAMPLES];
  const w = img.width;
  const bandH = srcH0 / BEND_SLICES;
  for (let i = 0; i < BEND_SLICES; i++) {
    const s = ((i + 0.5) / BEND_SLICES) * total;
    let idx = 1;
    while (idx < SAMPLES && lens[idx] < s) idx++;
    const u0 = (idx - 1) / SAMPLES;
    const f = (s - lens[idx - 1]) / Math.max(0.0001, lens[idx] - lens[idx - 1]);
    const u = Math.min(1, u0 + (f / SAMPLES));
    const v = 1 - u;
    const bx = v * v * hx + 2 * v * u * kx + u * u * fx;
    const by = v * v * hy + 2 * v * u * ky + u * u * fy;
    const tx = 2 * v * (kx - hx) + 2 * u * (fx - kx);
    const ty = 2 * v * (ky - hy) + 2 * u * (fy - ky);
    const ang = Math.atan2(ty, tx);
    // franja fuente con solape para que no se abran huecos al doblar
    const sy = srcY + i * bandH - 0.7;
    const sh = bandH + 2.4;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(ang - Math.PI / 2); // el arte vertical (pie abajo) = tangente +π/2
    if (flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flash;
    }
    ctx.drawImage(img, 0, sy, w, sh, -part.px, -sh * 0.5, w, sh);
    ctx.restore();
  }
}

function rotV(v: Vec2, ox: number, oy: number, a: number): Vec2 {
  const dx = v.x - ox;
  const dy = v.y - oy;
  const c = Math.cos(a);
  const n = Math.sin(a);
  return { x: ox + dx * c - dy * n, y: oy + dx * n + dy * c };
}

/**
 * Motor de poses: cada estado del héroe define objetivos de pie (IK), ángulos de
 * cadera/pelvis, inclinación de torso, brazos con arma y cabeza. Se llama ya
 * dentro de translate(pies) + scale(facing,1); unidades = px del arte.
 */
function drawRigged(
  ctx: CanvasRenderingContext2D,
  hero: HeroRuntime,
  rig: HeroRig,
  t: number,
  flash = 0
): void {
  const s = HERO_BODY_H / rig.scale;
  const sk = rigSkeleton(rig);
  const inAir = !hero.grounded;
  const dashOn = hero.dashT > 0;
  const maxV = Math.max(120, hero.speed * (hero.auraT > 0 ? 1.3 : 1) * (hero.buffTime > 0 ? hero.buffMult : 1));
  const speedRatio = Math.min(1, Math.abs(hero.vx) / maxV);
  const moving = speedRatio > 0.08 && !inAir && !dashOn;
  const phase = hero.runPhase;
  const attackDur = hero.attackDur > 0.01 ? hero.attackDur : 0.32;
  const attackLeft = Math.max(0, hero.attackAnim);
  const q = 1 - Math.min(1, attackLeft / attackDur); // 0 → 1 dentro del ataque
  const arch = heroArchetype(hero.def.id);

  // ---- raíz (pelvis): rebote de zancada, respiración, flexiones ----
  let rootDy = 0;
  if (dashOn) rootDy += 16; // cuerpo agachado en el impulso
  else if (moving) rootDy += Math.abs(Math.sin(phase)) * 7 * (0.35 + 0.65 * speedRatio);
  else if (!inAir) rootDy += Math.sin(t * 2.1 + hero.anim) * 2.4; // respiración en guardia
  if (hero.jumpSquatT > 0) rootDy += 30 * (1 - hero.jumpSquatT / 0.07); // anticipación del salto
  if (!inAir && hero.landT < 0.16) rootDy += 26 * Math.sin((hero.landT / 0.16) * Math.PI); // amortiguación al aterrizar

  // ---- torso: inclinación dinámica (carrera ~24°, dash 30-37°) ----
  const fwd = Math.max(-1, Math.min(1, (hero.vx * hero.facing) / maxV));
  let torsoRot = 0.06; // guardia activa
  if (moving) torsoRot += fwd * (0.16 + 0.26 * speedRatio);
  if (dashOn) torsoRot += 0.30 + 0.22 * (hero.dashT / 0.18);
  if (inAir) torsoRot += Math.max(-0.18, Math.min(0.24, hero.vy * 0.00042));
  if (hero.jumpSquatT > 0) torsoRot -= 0.10 * (1 - hero.jumpSquatT / 0.07);
  if (!inAir && hero.landT < 0.16) torsoRot += 0.14 * Math.sin((hero.landT / 0.16) * Math.PI);
  let torsoDx = 0;
  if (hero.recoil > 0) {
    torsoRot -= hero.recoil * 1.0;
    torsoDx -= hero.recoil * 12;
  }
  if (hero.castT > 0) torsoRot -= 0.12 * Math.sin(Math.min(1, 1 - hero.castT / 0.55) * Math.PI);
  const swingAtk = (arch === 'melee' || arch === 'thrower') && attackLeft > 0 && hero.spin <= 0;
  if (swingAtk) {
    // anticipación (carga atrás) → impacto (flagelo) → recuperación
    if (q < 0.32) torsoRot -= 0.14 * easeOutCubic(q / 0.32);
    else if (q < 0.58) torsoRot += 0.34 * easeOutCubic((q - 0.32) / 0.26);
    else torsoRot += 0.34 * (1 - (q - 0.58) / 0.42);
  } else if ((arch === 'shooter' || arch === 'artillery') && q < 0.35 && attackLeft > 0) {
    torsoRot -= 0.07 * (q / 0.35); // micro-anticipación del gatillo
  }

  // ---- piernas: objetivos del pie por estado (la rodilla sale por IK) ----
  const hyA = sk.hipA.y + rootDy;
  void hyA;
  const hyB = sk.hipB.y + rootDy;
  void hyB;
  let fxA = sk.hipA.x * 0.94;
  let fyA = 0;
  let fxB = sk.hipB.x * 0.94;
  let fyB = 0;
  if (dashOn) {
    // zancada explosiva: delantera extendida al frente, trasera empuja recogida
    fxA = sk.hipA.x * 0.4 + 108;
    fyA = -6;
    fxB = sk.hipB.x * 0.5 - 52;
    fyB = -86;
  } else if (inAir) {
    if (hero.vy < 0) {
      fxA = sk.hipA.x + 44; fyA = -78; // subida: piernas recogidas
      fxB = sk.hipB.x - 30; fyB = -46;
    } else {
      fxA = sk.hipA.x + 58; fyA = -26; // caída: prepara el contacto
      fxB = sk.hipB.x - 42; fyB = -72;
    }
  } else if (moving) {
    // ciclo de zancada: la punta del pie dibuja una elipse; aterriza al frente
    const amp = 42 + 68 * speedRatio;
    const lift = 10 + 26 * speedRatio;
    fxA = sk.hipA.x * 0.9 + Math.sin(phase) * amp;
    fyA = -Math.max(0, Math.cos(phase)) * lift;
    fxB = sk.hipB.x * 0.9 - Math.sin(phase) * amp;
    fyB = -Math.max(0, -Math.cos(phase)) * lift;
  }

  // ---- hombros y cuello siguen al torso (rotación alrededor de la pelvis) ----
  const pelvis: Vec2 = { x: sk.pelvis.x, y: sk.pelvis.y + rootDy };
  const neckW = rotV(sk.neck, pelvis.x, pelvis.y, torsoRot);
  const shAW = rotV(sk.shA, pelvis.x, pelvis.y, torsoRot);
  const shBW = rotV(sk.shB, pelvis.x, pelvis.y, torsoRot);

  // ---- brazos: arma en guardia / diagonal de carrera / fases de ataque ----
  const sw = Math.sin(phase);
  let armARot = 0.10 + Math.sin(t * 1.7 + hero.anim) * 0.03;
  let armBRot = -0.12 + Math.sin(t * 1.7 + hero.anim + 0.9) * 0.03;
  if (moving) {
    // arma cargada atrás en diagonal (~45°) con la mano dominante; la libre equilibra
    armBRot = -0.5 - 0.18 * sw * speedRatio;
    armARot = 0.34 * sw * speedRatio + 0.05;
  } else if (inAir) {
    armARot = hero.vy < 0 ? 0.42 : 0.1;
    armBRot = hero.vy < 0 ? -0.9 : -0.5;
  }
  if (dashOn) {
    armARot = 0.62; // brazos recogidos atrás durante el impulso
    armBRot = 0.30;
  }
  const aiming = (arch === 'shooter' || arch === 'artillery') && attackLeft > 0;
  if (aiming) {
    const gunBase = arch === 'artillery' ? -1.02 : -1.3;
    armBRot = gunBase + hero.recoil * 0.55;
    armARot = arch === 'artillery' ? -0.7 : -0.45;
  } else if (swingAtk) {
    // cada golpe del combo con dirección propia (horizontal → invertido → cargado)
    const kind = hero.attackKind % 3;
    const startA = kind === 1 ? -1.15 : kind === 2 ? 0.85 : 1.05;
    const endA = kind === 1 ? 0.8 : kind === 2 ? -1.15 : -1.5;
    if (q < 0.32) armBRot += easeOutCubic(q / 0.32) * (startA - armBRot);
    else if (q < 0.58) armBRot = startA + easeOutCubic((q - 0.32) / 0.26) * (endA - startA);
    else armBRot = endA + ((q - 0.58) / 0.42) * (0.1 - endA);
    armARot += Math.sin(Math.min(1, q) * Math.PI) * 0.24;
  }
  if (hero.spin > 0) {
    // arrojadizo: armado atrás → látigo hacia adelante
    const q2 = 1 - hero.spin / 0.28;
    const whip = q2 < 0.4 ? (q2 / 0.4) * 1.1 : 1.1 + easeOutCubic((q2 - 0.4) / 0.6) * -2.45;
    armBRot = whip;
    armARot += Math.sin(q2 * Math.PI) * 0.28;
  }
  if (hero.castT > 0) {
    // conjuro: ambos brazos se alzan
    const raise = Math.sin(Math.min(1, 1 - hero.castT / 0.55) * Math.PI);
    armBRot -= raise * 1.0;
    armARot -= raise * 0.8;
  }
  const headBob = moving ? Math.sin(phase - 0.9) * 0.05 * speedRatio : Math.sin(t * 1.3 + hero.anim) * 0.03;
  const headRot = torsoRot * 0.72 + headBob;

  const drawPartAt = (part: RigPart, rot: number, wx: number, wy: number) => {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(rot);
    if (flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flash;
    }
    ctx.drawImage(part.img, -part.px, -part.py);
    ctx.restore();
  };

  ctx.save();
  ctx.scale(s, s);
  // squash al aterrizar y estirón en el aire (anclado a los pies)
  if (!inAir && hero.landT < 0.18) ctx.scale(1, 1 - 0.13 * Math.sin((hero.landT / 0.18) * Math.PI));
  else if (inAir) ctx.scale(1, 1 + Math.min(0.09, Math.abs(hero.vy) * 0.00022));

  const bendDir = -1; // rodilla hacia adelante
  // orden: brazo trasero (fondo), pierna trasera, pierna delantera, torso,
  // brazo del arma y cabeza siguiendo al torso
  if (rig.parts.armA) drawPartAt(rig.parts.armA, torsoRot + armARot, shAW.x, shAW.y);
  drawLegIK(ctx, rig.parts.legB, sk.legSrcB, sk.legLenB, sk.hipB.x, sk.hipB.y + rootDy, fxB, fyB, bendDir, flash);
  drawLegIK(ctx, rig.parts.legA, sk.legSrcA, sk.legLenA, sk.hipA.x, sk.hipA.y + rootDy, fxA, fyA, bendDir, flash);
  drawPartAt(rig.parts.torso, torsoRot, pelvis.x + torsoDx, pelvis.y);
  if (rig.parts.armB) drawPartAt(rig.parts.armB, torsoRot + armBRot, shBW.x + torsoDx * 0.5, shBW.y);
  drawPartAt(rig.parts.head, headRot, neckW.x + torsoDx, neckW.y);

  ctx.restore();
}

export function drawHeroSprite(
  ctx: CanvasRenderingContext2D,
  hero: HeroRuntime,
  t: number,
  art: HTMLCanvasElement | null,
  atkArt: HTMLCanvasElement | null,
  isActive = true,
  rig: HeroRig | null = null
): void {
  const el = ELEMENTS[hero.def.elements[0]];
  const running = Math.abs(hero.vx) > 12;
  const bob = rig ? 0 : running ? Math.abs(Math.sin(hero.anim * 12)) * -6 : Math.sin(hero.anim * 2.6) * 2.6;
  const attack = Math.max(0, hero.attackAnim);
  const lunging = attack > 0 ? Math.sin(Math.min(1, attack * 3.2) * Math.PI) : 0;
  const inAir = !hero.grounded;
  // levitación ligera al conjurar (invocadores / grimorios)
  const castLift = hero.castT > 0 ? Math.sin(Math.min(1, hero.castT / 0.55) * Math.PI) * 9 : 0;

  // sombra que acompaña la zancada (se encoge con la pisada)
  const stride = rig ? Math.abs(Math.sin(hero.anim * (8 + Math.min(1, Math.abs(hero.vx) / 320) * 6.5))) : 0;
  drawShadow(ctx, hero.x, hero.y, 31 - (rig && running ? stride * 4 : 0), hero.grounded ? 0.34 : 0.16);

  ctx.save();
  ctx.translate(hero.x, hero.y + (inAir ? 0 : bob) - castLift);

  // Aura resplandeciente persistente del Burst (8s): +velocidad y +daño
  if (hero.auraT > 0) {
    const pulse = 0.6 + Math.sin(t * 7) * 0.4;
    ctx.save();
    const fade = Math.min(1, hero.auraT / 1.2);
    ctx.globalAlpha = 0.4 * pulse * fade;
    const ag = ctx.createRadialGradient(0, -46, 8, 0, -46, 62);
    ag.addColorStop(0, `${el.color}aa`);
    ag.addColorStop(1, `${el.color}00`);
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.arc(0, -46, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.7 * fade;
    ctx.strokeStyle = el.color;
    ctx.lineWidth = 2;
    ctx.shadowColor = el.color;
    ctx.shadowBlur = 10;
    for (let k = 0; k < 3; k++) {
      const rr = 20 + k * 9 + Math.sin(t * 5 + k * 2) * 3;
      ctx.beginPath();
      ctx.ellipse(0, -46, rr * 0.72, rr, t * (1.4 + k * 0.5) + k, 0, Math.PI * 1.35);
      ctx.stroke();
    }
    ctx.restore();
  }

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

  // círculo mágico al conjurar (arcane casters)
  if (hero.castT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, hero.castT / 0.3) * 0.8;
    ctx.strokeStyle = el.color;
    ctx.shadowColor = el.color;
    ctx.shadowBlur = 8;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 3, 26, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(t * 6);
    ctx.beginPath();
    ctx.rect(-13, -5, 26, 10);
    ctx.stroke();
    ctx.restore();
  }

  ctx.scale(hero.facing, 1);
  const speedRatio = Math.min(1, Math.abs(hero.vx) / 320);
  if (rig) {
    // ---- esqueleto articulado: zancadas reales, torso y cabeza animados
    // (las poses de inclinación/recoil/lunge las aplica el propio rig)
    drawRigged(ctx, hero, rig, t);
    if (hero.hitAnim > 0) {
      drawRigged(ctx, hero, rig, t, Math.min(1, hero.hitAnim * 4) * 0.5);
    }
  } else {
    if (speedRatio > 0.05) ctx.rotate(speedRatio * 0.085 * Math.sin(hero.anim * (9 + speedRatio * 7)) * 0.6 + speedRatio * 0.05);
    if (inAir) ctx.rotate(Math.max(-0.16, Math.min(0.16, hero.vy * 0.00035)));
    if (lunging > 0) ctx.translate(lunging * 16, -lunging * 4);
    // retroceso del disparo (tiradores / artillera)
    if (hero.recoil > 0) ctx.translate(-hero.recoil * 46, 0);
  }

  const useAtk = attack > 0.08 && Boolean(atkArt);
  const chosen = useAtk ? atkArt : art;
  if (rig) {
    // el flash de daño lo dibuja drawRigged (capa aditiva sobre el esqueleto)
  } else if (chosen) {
    const ratio = chosen.width / chosen.height;
    // compresión al aterrizar (squash & stretch) y estirón en el aire
    let sy = 1;
    if (hero.landT < 0.18) sy = 1 - 0.16 * Math.sin((hero.landT / 0.18) * Math.PI);
    else if (inAir) sy = 1 + Math.min(0.09, Math.abs(hero.vy) * 0.00022);
    const h = HERO_BODY_H * (useAtk ? 1 + lunging * 0.05 : 1) * sy;
    const w = h * ratio;
    const x0 = -w * 0.5;
    const y0 = -h + 2;
    const flash = hero.hitAnim > 0 ? Math.min(1, hero.hitAnim * 4) : 0;

    // ---- animación orgánica por tiras (cabeza lidera, torso ondea, idle respira)
    const movingBody = speedRatio > 0.08 || inAir;
    const lean = Math.max(-0.6, Math.min(1, (hero.vx * hero.facing) / 320)) * 13;
    const waveAmp = movingBody ? 1.5 + speedRatio * 2.4 : 0.55;
    const phase = movingBody
      ? hero.anim * (9 + speedRatio * 7)
      : hero.anim * 2.1 + Math.sin(hero.anim * 0.7) * 2;
    drawSpriteSlices(ctx, chosen, x0, y0, w, h, lean, waveAmp, phase);

    // destello al recibir daño: capa aditiva (barata, sin ctx.filter)
    if (hero.hitAnim > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flash * 0.55;
      ctx.drawImage(chosen, x0, y0, w, h);
      ctx.restore();
    }
    // resplandor elemental al golpear
    if (useAtk) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = lunging * 0.32;
      ctx.drawImage(chosen, x0, y0, w, h);
      ctx.globalAlpha = lunging * 0.3;
      ctx.fillStyle = el.color;
      ctx.beginPath();
      ctx.ellipse(0, -h * 0.45, w * 0.32, h * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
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
    ctx.restore();
  }

  // Estela de esquiva
  if (hero.flash > 0.2) {
    ctx.save();
    ctx.globalAlpha = hero.flash * 0.45;
    ctx.globalCompositeOperation = 'lighter';
    if (art) {
      const ratio = art.width / art.height;
      const h = HERO_BODY_H;
      const w = h * ratio;
      ctx.drawImage(art, -w * 0.5 - hero.facing * 20, -h + 2, w, h);
    }
    ctx.restore();
  }

  ctx.restore();

  // Nombre y flecha del héroe activo únicamente
  if (isActive) {
    ctx.save();
    ctx.font = '800 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    const nm = hero.def.name.toUpperCase();
    ctx.fillStyle = 'rgba(2,1,8,0.6)';
    const tw = ctx.measureText(nm).width;
    roundRect(ctx, hero.x - tw / 2 - 7, hero.y - HERO_BODY_H - 24, tw + 14, 16, 8);
    ctx.fill();
    ctx.fillStyle = '#ffe08a';
    ctx.fillText(nm, hero.x, hero.y - HERO_BODY_H - 12);
    ctx.beginPath();
    ctx.moveTo(hero.x - 5, hero.y - HERO_BODY_H - 7);
    ctx.lineTo(hero.x + 5, hero.y - HERO_BODY_H - 7);
    ctx.lineTo(hero.x, hero.y - HERO_BODY_H - 1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Enemigos: demonios abstractos animados
// ---------------------------------------------------------------------------

export function drawEnemySprite(ctx: CanvasRenderingContext2D, e: EnemyRuntime, t: number, art: HTMLCanvasElement | null = null): void {
  const walk = Math.sin(t * 9 + e.seed * 40);
  const s = e.size / 22;

  // aura distintiva en el suelo: jefes y élites se reconocen de un vistazo
  if (e.boss) {
    const pulse = 0.6 + Math.sin(t * 4 + e.seed * 10) * 0.4;
    const aura = ELEMENTS[e.element].color;
    ctx.save();
    ctx.globalAlpha = 0.42 * pulse;
    const g = ctx.createRadialGradient(e.x, e.y, 4, e.x, e.y, e.size * 2.8);
    g.addColorStop(0, `${aura}99`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, e.size * 2.8, e.size * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    // orbes de poder orbitando
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = aura;
    ctx.shadowColor = aura;
    ctx.shadowBlur = 8;
    for (let k = 0; k < 3; k++) {
      const a = t * 2.2 + (k * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(e.x + Math.cos(a) * e.size * 2.0, e.y - e.size * 1.7 + Math.sin(a) * e.size * 0.5, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (e.defId === 'elite') {
    ctx.save();
    ctx.globalAlpha = 0.3 + Math.sin(t * 5 + e.seed * 20) * 0.12;
    ctx.strokeStyle = '#ff8a3d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, e.size * 1.7, e.size * 0.6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (art) {
    // Arte IA de cuerpo entero (PNG recortado)
    drawShadow(ctx, e.x, e.y, e.size * 1.15, e.flying ? 0.16 : 0.3);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(e.facing, 1);
    if (!e.flying) ctx.rotate(Math.sin(t * 9 + e.seed * 30) * 0.04);
    const h = e.size * (e.boss ? 3.1 : 3.3);
    const w = h * (art.width / art.height);
    const flyBob = e.flying ? Math.sin(t * 3 + e.seed * 25) * 4 : 0;
    if (e.hitFlash > 0) ctx.filter = 'brightness(1.8) saturate(0.4)';
    ctx.drawImage(art, -w * 0.5, -h + flyBob, w, h);
    ctx.filter = 'none';
    if (e.attackAnim > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35;
      ctx.filter = `brightness(1.6) drop-shadow(0 0 12px ${ELEMENTS[e.element].color})`;
      ctx.drawImage(art, -w * 0.5, -h + flyBob, w, h);
      ctx.restore();
    }
    ctx.restore();
  } else {
    drawVectorDemon(ctx, e, t, walk, s);
  }

  // barra de vida (estilo GrandChase: verde)
  if (e.hp < e.maxHp) {
    const w = e.boss ? 64 : 40;
    const pct = Math.max(0, e.hp / e.maxHp);
    const yy = e.y - (e.flying ? 66 : e.boss ? 92 : 58) - (art ? e.size * 0.9 : 0) - (e.defId === 'caster' ? 8 : 0);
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

/** Demonio vectorial procedural (fallback sin arte). */
function drawVectorDemon(ctx: CanvasRenderingContext2D, e: EnemyRuntime, t: number, walk: number, s: number): void {
  const bodyColor = e.hitFlash > 0 ? '#ffffff' : e.color;
  const darkColor = e.hitFlash > 0 ? '#ffd6de' : shade(e.color, -0.42);
  const glowColor = e.hitFlash > 0 ? '#ffffff' : '#ffe08a';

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
  const spinning = Boolean(p.spinR);
  const rot = spinning ? ((p.life * 997) % 6.283) * (p.spinR ?? 1) * 0.7 + ang : ang;
  ctx.rotate(rot);
  // estela
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = p.color;
  ctx.beginPath();
  ctx.moveTo(-p.radius * (p.kind === 'ray' ? 8 : 3.2), 0);
  ctx.lineTo(0, -p.radius * 0.7);
  ctx.lineTo(0, p.radius * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.shadowColor = p.color;
  ctx.shadowBlur = 10;
  switch (p.kind) {
    case 'shuriken': {
      // estrella de 4 puntas giratoria (Aria)
      ctx.fillStyle = '#eaf6ff';
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        ctx.lineTo(Math.cos(a) * p.radius * 2.1, Math.sin(a) * p.radius * 2.1);
        ctx.lineTo(Math.cos(a + Math.PI / 4) * p.radius * 0.7, Math.sin(a + Math.PI / 4) * p.radius * 0.7);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 0.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'card': {
      // naipe cargado (Alucia)
      ctx.fillStyle = '#fff6fa';
      roundRect(ctx, -p.radius * 0.9, -p.radius * 1.4, p.radius * 1.8, p.radius * 2.8, 2);
      ctx.fill();
      ctx.fillStyle = p.color;
      roundRect(ctx, -p.radius * 0.62, -p.radius * 1.12, p.radius * 1.24, p.radius * 2.24, 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${p.radius * 1.2}px serif`;
      ctx.textAlign = 'center';
      ctx.fillText(p.element === 'lightning' ? '⚡' : '✦', 0, p.radius * 0.5);
      break;
    }
    case 'grenade': {
      // granada parabólica (Yuri)
      ctx.fillStyle = '#3d4436';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.radius * 1.15, -p.radius * 0.24, p.radius * 2.3, p.radius * 0.48);
      ctx.fillStyle = Math.sin(p.life * 30) > 0 ? '#ff4d4d' : '#7dffb0';
      ctx.beginPath();
      ctx.arc(0, -p.radius * 1.3, p.radius * 0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'ray': {
      // rayo de alta velocidad (Nova / Lucia)
      const g = ctx.createLinearGradient(-p.radius * 9, 0, p.radius * 3, 0);
      g.addColorStop(0, `${p.color}00`);
      g.addColorStop(0.7, p.color);
      g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g;
      roundRect(ctx, -p.radius * 9, -p.radius * 0.8, p.radius * 12, p.radius * 1.6, p.radius * 0.8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.radius * 2.2, 0, p.radius * 0.9, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'orb': {
      // orbe mágico (Jauren / Mercireless)
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 1.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(6,4,12,0.85)';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 1.5, ang * 2, ang * 2 + 1.4);
      ctx.stroke();
      break;
    }
    case 'wave': {
      // onda cortante de lanza (Seres)
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.6;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 2.4, -1.1, 1.1);
      ctx.stroke();
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 1.5, -0.9, 0.9);
      ctx.stroke();
      break;
    }
    default: {
      // bala elemental clásica
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(-p.radius * 0.25, -p.radius * 0.3, p.radius * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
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
  } else if (p.kind === 'arcane') {
    // círculo arcano giratorio (grimorios / invocaciones / explosiones)
    const rot = (p.spin ?? 4) * (p.maxLife - p.life);
    ctx.translate(p.x, p.y);
    ctx.rotate(rot);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 9;
    const r = p.size * (1.15 - lifeRatio * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.scale(1, 0.4);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // runas orbitando
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      const a = rot * 1.6 + (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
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
// Plataformas multi-piso (estilo Grand Chase)
// ---------------------------------------------------------------------------

export function drawPlatforms(ctx: CanvasRenderingContext2D, stage: StageDef, t: number): void {
  for (let i = 0; i < PLATFORMS.length; i++) {
    const p = PLATFORMS[i];
    const h = 18;
    // cuerpo de losa de piedra
    const g = ctx.createLinearGradient(0, p.y, 0, p.y + h);
    g.addColorStop(0, shade(stage.palette.ground, 0.34));
    g.addColorStop(0.35, shade(stage.palette.ground, 0.05));
    g.addColorStop(1, '#08040f');
    ctx.fillStyle = g;
    roundRect(ctx, p.x, p.y, p.w, h, 5);
    ctx.fill();
    // canto superior brillante
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(p.x + 3, p.y, p.w - 6, 2.4);
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = stage.palette.accent;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(p.x + 3, p.y + 3.4);
    ctx.lineTo(p.x + p.w - 3, p.y + 3.4);
    ctx.stroke();
    ctx.restore();
    // luces rúnicas que pulsan
    const runes = Math.max(2, Math.round(p.w / 110));
    for (let r = 0; r < runes; r++) {
      const rx = p.x + ((r + 0.5) * p.w) / runes;
      const on = 0.4 + Math.sin(t * 2.4 + i * 1.7 + r * 2.1) * 0.3;
      ctx.save();
      ctx.globalAlpha = on;
      ctx.fillStyle = stage.palette.accent;
      ctx.shadowColor = stage.palette.accent;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(rx, p.y + h * 0.62, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // soportes suspendidos
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = '#3a2f52';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x + p.w * 0.2, p.y + h);
    ctx.lineTo(p.x + p.w * 0.2, p.y + h + 10 + Math.sin(t * 1.8 + i) * 2);
    ctx.moveTo(p.x + p.w * 0.8, p.y + h);
    ctx.lineTo(p.x + p.w * 0.8, p.y + h + 10 + Math.cos(t * 1.6 + i) * 2);
    ctx.stroke();
    ctx.restore();
  }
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
  sky.addColorStop(0, shade(stage.palette.sky, 0.06));
  sky.addColorStop(0.55, stage.palette.sky);
  sky.addColorStop(0.82, shade(stage.palette.sky, -0.16));
  sky.addColorStop(1, '#0a0512');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // bandas de nebulosa (dos halos anchos que derivan lento)
  for (let i = 0; i < 2; i++) {
    const nx = ((i * 620 - camX * 0.05 + t * (i === 0 ? 6 : -4)) % (VIEW_W + 500) + VIEW_W + 500) % (VIEW_W + 500) - 250;
    const ny = 120 + i * 90;
    const g = ctx.createRadialGradient(nx, ny, 10, nx, ny, 260);
    g.addColorStop(0, i === 0 ? 'rgba(176,107,255,0.20)' : 'rgba(80,180,255,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(nx - 260, ny - 260, 520, 520);
  }

  // estrellas
  for (let i = 0; i < 60; i++) {
    const sx = (hash(i * 7.3) * 1400 - camX * 0.04) % VIEW_W;
    const x = sx < 0 ? sx + VIEW_W : sx;
    const y = hash(i * 3.1) * 230;
    const tw = 0.4 + hash(i * 9.7) * 0.6;
    ctx.globalAlpha = (0.4 + Math.sin(t * 1.6 + i) * 0.28) * tw;
    ctx.fillStyle = i % 7 === 0 ? '#9fdcff' : '#efe6ff';
    ctx.fillRect(x, y, 1.8, 1.8);
  }
  ctx.globalAlpha = 1;

  // luna sangrienta con halo doble
  const moonX = 760 - camX * 0.03;
  const moonY = 96;
  const mg = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 120);
  mg.addColorStop(0, 'rgba(255,120,140,0.42)');
  mg.addColorStop(0.5, 'rgba(255,120,160,0.13)');
  mg.addColorStop(1, 'rgba(255,120,140,0)');
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,170,180,0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 58 + Math.sin(t * 1.2) * 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = corruption > 0.5 ? '#ffb3ad' : '#f7dcff';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(120,20,60,0.35)';
  ctx.beginPath();
  ctx.arc(moonX - 9, moonY - 7, 7, 0, Math.PI * 2);
  ctx.arc(moonX + 10, moonY + 8, 5, 0, Math.PI * 2);
  ctx.fill();

  // capas de escenario según el tema de la fase (mundo variado)
  switch (stage.theme) {
    case 'woods':
      drawWoodsLayer(ctx, stage, camX, t, 0);
      drawWoodsLayer(ctx, stage, camX, t, 1);
      break;
    case 'ruins':
      drawRuinsLayer(ctx, stage, camX, t, 0);
      drawRuinsLayer(ctx, stage, camX, t, 1);
      break;
    case 'industrial':
      drawIndustrialLayer(ctx, stage, camX, t, 0);
      drawIndustrialLayer(ctx, stage, camX, t, 1);
      break;
    case 'cave':
      drawCaveLayer(ctx, stage, camX, t, 0);
      drawCaveLayer(ctx, stage, camX, t, 1);
      break;
    case 'abyss':
      drawAbyssLayer(ctx, stage, camX, t, 0);
      drawAbyssLayer(ctx, stage, camX, t, 1);
      break;
    case 'palace':
      drawPalaceLayer(ctx, stage, camX, t, 0);
      drawPalaceLayer(ctx, stage, camX, t, 1);
      break;
    default:
      // capa lejana: skyline
      drawSkyline(ctx, camX * 0.16, 400, 150, shade(stage.palette.sky, -0.5), 0.75, 0);
      // capa media: edificios rotos con ventanas neón
      drawSkyline(ctx, camX * 0.38 + 60, 500, 210, shade(stage.palette.sky, -0.66), 0.95 + corruption * 0.5, corruption);
      // venas de corrupción en capa media
      ctx.strokeStyle = stage.palette.accent;
      ctx.globalAlpha = 0.3 + corruption * 0.35;
      ctx.lineWidth = 2;
      for (let i = 0; i < 9; i++) {
        const bx = ((hash(i * 5.5) * 2600 - camX * 0.38) % 1400 + 1400) % 1400 - 200;
        const bh = 210 * (0.55 + hash(i * 2.2) * 0.5);
        const by = 500 - bh;
        ctx.beginPath();
        ctx.moveTo(bx + 20, by + bh * 0.3);
        ctx.quadraticCurveTo(bx + 34, by + bh * 0.6, bx + 12, by + bh);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
  }

  // niebla en dos bandas que derivan
  for (let i = 0; i < 2; i++) {
    const fy = 320 + i * 70;
    ctx.save();
    ctx.globalAlpha = 0.34 - i * 0.1;
    ctx.fillStyle = stage.palette.fog;
    const drift = ((t * (10 + i * 7) - camX * 0.12) % (VIEW_W + 240) + VIEW_W + 240) % (VIEW_W + 240) - 120;
    ctx.beginPath();
    ctx.moveTo(-20, fy + 40);
    for (let x = -20; x <= VIEW_W + 20; x += 60) {
      ctx.lineTo(x, fy + Math.sin((x + drift) * 0.011 + i * 2.2) * 16);
    }
    ctx.lineTo(VIEW_W + 20, fy + 90);
    ctx.lineTo(-20, fy + 90);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // suelo
  const groundGrad = ctx.createLinearGradient(0, GROUND_Y - 10, 0, VIEW_H);
  groundGrad.addColorStop(0, shade(stage.palette.ground, 0.16));
  groundGrad.addColorStop(0.4, shade(stage.palette.ground, 0.02));
  groundGrad.addColorStop(1, '#060310');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, GROUND_Y - 10, VIEW_W, VIEW_H - GROUND_Y + 10);
  // línea de acera brillante (guía del carril, estilo GrandChase)
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, GROUND_Y - 10, VIEW_W, 3);
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = stage.palette.accent;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y - 12.5);
  ctx.lineTo(VIEW_W, GROUND_Y - 12.5);
  ctx.stroke();
  ctx.restore();
  // baldosas y grietas brillantes (parallax 1:1)
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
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
    ctx.globalAlpha = 0.35 + Math.sin(t * 2 + i) * 0.14;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 14, cy + 7);
    ctx.lineTo(cx + 8, cy + 16);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // escombros
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 14; i++) {
    const dx = ((hash(i * 13.7) * WORLD_W - camX) % (VIEW_W + 100) + VIEW_W + 100) % (VIEW_W + 100) - 50;
    const dy = GROUND_Y + 12 + hash(i * 4.9) * 56;
    ctx.fillRect(dx, dy, 6 + hash(i) * 10, 3);
  }

  // brasas de corrupción flotando (color según el tema)
  const emberCount = Math.round(14 + corruption * 26);
  const emberBase = stage.theme === 'cave' || stage.theme === 'woods' ? 260 : 220;
  for (let i = 0; i < emberCount; i++) {
    const ex = ((hash(i * 17.1) * 2000 + t * (9 + hash(i) * 16) - camX * 0.9) % (VIEW_W + 60) + VIEW_W + 60) % (VIEW_W + 60) - 30;
    const ey = emberBase + hash(i * 3.7) * 340 - ((t * 14 * (0.4 + hash(i * 2.9))) % 280);
    ctx.globalAlpha = 0.55 * Math.max(0, Math.min(1, (ey - 60) / 300));
    ctx.fillStyle = i % 3 === 0 ? stage.palette.accent : '#ff9a5a';
    ctx.beginPath();
    ctx.arc(ex, ey, 1.4 + hash(i * 8.3) * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // viñeta para profundidad
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.44, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(1,0,6,0.5)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawSkyline(
  ctx: CanvasRenderingContext2D,
  offset: number,
  baseY: number,
  maxH: number,
  bodyColor: string,
  broken: number,
  neon: number
): void {
  const span = 220;
  const start = -((offset % span) + span) % span;
  for (let i = -1; i < VIEW_W / span + 2; i++) {
    const idx = Math.abs(Math.floor((offset / span) + i)) + 1;
    const x = start + i * span;
    const h = maxH * (0.4 + hash(idx * 3.7) * 0.6);
    const w = 60 + hash(idx * 7.9) * 70;
    // cuerpo del edificio con degradado vertical (más claro arriba)
    const bg = ctx.createLinearGradient(0, baseY - h, 0, baseY + 40);
    bg.addColorStop(0, shade(bodyColor, 0.1));
    bg.addColorStop(1, shade(bodyColor, -0.35));
    ctx.fillStyle = bg;
    ctx.fillRect(x, baseY - h, w, h + 40);
    // antena con luz roja parpadeante
    if (hash(idx * 2.3) > 0.6) {
      ctx.fillRect(x + w / 2 - 1, baseY - h - 22, 2, 22);
      ctx.save();
      ctx.globalAlpha = 0.4 + Math.sin(offset * 0.05 + idx * 3) * 0.35;
      ctx.fillStyle = '#ff5470';
      ctx.beginPath();
      ctx.arc(x + w / 2, baseY - h - 24, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // grid de ventanas encendidas (cálidas y frías mezcladas)
    if (hash(idx * 5.1) < broken) {
      for (let wy = 0; wy < h - 20; wy += 18) {
        for (let wx = 6; wx < w - 8; wx += 16) {
          const seed = hash(idx * 31.7 + wy * wx);
          if (seed > 0.68) {
            ctx.fillStyle = seed > 0.9 ? 'rgba(125,214,255,0.34)' : 'rgba(255,180,90,0.3)';
            ctx.fillRect(x + wx, baseY - h + 10 + wy, 5, 7);
          }
        }
      }
    }
    // letreros de neón verticales en la capa media
    if (neon > 0 && hash(idx * 13.1) > 0.55) {
      const nx = x + 10 + hash(idx * 17.3) * (w - 26);
      const ny = baseY - h + 16;
      const nh = 26 + hash(idx * 19.7) * 30;
      const flick = 0.55 + Math.sin(offset * 0.09 + idx * 7.7) * 0.3;
      ctx.save();
      ctx.globalAlpha = Math.max(0.25, flick) * (0.5 + neon * 0.4);
      ctx.fillStyle = hash(idx * 23.9) > 0.5 ? '#ff6bd6' : '#6be4ff';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 9;
      ctx.fillRect(nx, ny, 4, nh);
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// Capas de escenario por tema (layer 0 = lejana, 1 = cercana)
// ---------------------------------------------------------------------------

/** Repite un adorno a lo largo del mundo con parallax (índice estable por seed) */
function layerItems(camX: number, par: number, span: number, pad = 2): Array<{ i: number; x: number }> {
  const start = Math.floor(camX * par / span) - 1;
  const out: Array<{ i: number; x: number }> = [];
  for (let k = 0; k < Math.ceil(VIEW_W / span) + pad; k++) {
    const i = start + k;
    out.push({ i, x: i * span - camX * par });
  }
  return out;
}

function drawWoodsLayer(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  camX: number,
  t: number,
  layer: 0 | 1
): void {
  const far = layer === 0;
  const par = far ? 0.22 : 0.42;
  const baseY = far ? 500 : 570;
  const span = far ? 200 : 270;
  const trunk = far ? shade(stage.palette.sky, -0.4) : shade(stage.palette.sky, -0.62);
  const canopy = far ? '#14261b' : '#1b3626';
  for (const { i, x } of layerItems(camX, par, span)) {
    const seed = hash(i * 13.3 + (far ? 0 : 51));
    const tx = x + hash(i * 7.7) * span * 0.45;
    const h = (far ? 200 : 320) * (0.7 + seed * 0.55);
    const w = (far ? 13 : 22) * (0.8 + seed);
    // tronco
    ctx.fillStyle = trunk;
    ctx.beginPath();
    ctx.moveTo(tx - w * 0.5, baseY);
    ctx.lineTo(tx - w * 0.3, baseY - h);
    ctx.lineTo(tx + w * 0.3, baseY - h);
    ctx.lineTo(tx + w * 0.55, baseY);
    ctx.closePath();
    ctx.fill();
    // raíces
    ctx.beginPath();
    ctx.moveTo(tx - w * 0.7, baseY);
    ctx.lineTo(tx - w * 0.2, baseY - 8);
    ctx.lineTo(tx + w * 0.3, baseY);
    ctx.closePath();
    ctx.fill();
    // copa en 3 bloques
    const cy = baseY - h;
    ctx.fillStyle = canopy;
    ctx.globalAlpha = far ? 0.9 : 1;
    ctx.beginPath();
    ctx.ellipse(tx, cy - 8, w * 3.2, h * 0.2 + 18, 0, 0, Math.PI * 2);
    ctx.ellipse(tx - w * 1.8, cy + 14, w * 2.2, h * 0.14 + 12, 0, 0, Math.PI * 2);
    ctx.ellipse(tx + w * 2.0, cy + 10, w * 2.4, h * 0.16 + 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (!far) {
      // lianas colgantes
      ctx.strokeStyle = shade(canopy, 0.12);
      ctx.lineWidth = 2;
      for (let v = 0; v < 2; v++) {
        const vx = tx + (v === 0 ? -w : w * 1.6);
        const vy = cy + 18 + hash(i * 3.1 + v) * 30;
        const sway = Math.sin(t * 1.4 + i + v * 2) * 5;
        ctx.beginPath();
        ctx.moveTo(vx, cy + 10);
        ctx.quadraticCurveTo(vx + sway, (cy + vy) / 2, vx + sway * 0.6, vy);
        ctx.stroke();
      }
      // musgo luminoso al pie
      ctx.globalAlpha = 0.5 + Math.sin(t * 2 + i) * 0.2;
      ctx.fillStyle = stage.palette.accent;
      ctx.beginPath();
      ctx.ellipse(tx, baseY - 2, w * 1.6, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

function drawRuinsLayer(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  camX: number,
  t: number,
  layer: 0 | 1
): void {
  const far = layer === 0;
  const par = far ? 0.24 : 0.44;
  const baseY = far ? 500 : 570;
  const span = far ? 210 : 250;
  const stone = far ? shade(stage.palette.sky, -0.36) : shade(stage.palette.sky, -0.6);
  const gold = stage.palette.accent;
  for (const { i, x } of layerItems(camX, par, span)) {
    const seed = hash(i * 17.9 + (far ? 3 : 87));
    const cx = x + hash(i * 5.3) * span * 0.4;
    const h = (far ? 180 : 300) * (0.55 + seed * 0.6);
    const w = (far ? 22 : 34);
    const broken = seed > 0.72;
    // fuste de la columna
    ctx.fillStyle = stone;
    ctx.fillRect(cx - w / 2, baseY - h, w, h);
    // estrías verticales
    ctx.strokeStyle = shade(stone, -0.3);
    ctx.lineWidth = 1.4;
    for (const fx of [-0.28, 0, 0.28]) {
      ctx.beginPath();
      ctx.moveTo(cx + w * fx, baseY - h + 4);
      ctx.lineTo(cx + w * fx, baseY - 2);
      ctx.stroke();
    }
    // capitel / base (solo si no está rota)
    ctx.fillStyle = shade(stone, 0.14);
    if (!broken) {
      ctx.fillRect(cx - w * 0.72, baseY - h - 12, w * 1.44, 12);
    } else {
      // canto roto
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, baseY - h);
      ctx.lineTo(cx + w * 0.3, baseY - h + 9);
      ctx.lineTo(cx + w / 2, baseY - h + 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillRect(cx - w * 0.66, baseY - 10, w * 1.32, 10);
    if (!far && seed > 0.5) {
      // arco roto hacia la siguiente columna
      const nx = cx + span;
      const ny = baseY - h;
      ctx.strokeStyle = stone;
      ctx.lineWidth = 12;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(cx + w / 2, ny);
      ctx.quadraticCurveTo(cx + span * 0.5, ny - 70, nx, ny + 20);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (!far) {
      // runa dorada flotando frente a la columna
      const gx = cx + w * 0.9;
      const gy = baseY - h * 0.55 + Math.sin(t * 1.6 + i * 2) * 7;
      ctx.save();
      ctx.globalAlpha = 0.55 + Math.sin(t * 2.2 + i) * 0.25;
      ctx.strokeStyle = gold;
      ctx.lineWidth = 1.6;
      ctx.shadowColor = gold;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(gx, gy, 7, 0, Math.PI * 2);
      ctx.moveTo(gx - 4, gy + 9);
      ctx.lineTo(gx + 4, gy + 9);
      ctx.stroke();
      ctx.restore();
      // escombros al pie
      ctx.fillStyle = shade(stone, -0.2);
      ctx.fillRect(cx - w * 1.5, baseY - 5, 10, 5);
      ctx.fillRect(cx + w * 0.9, baseY - 7, 8, 7);
    }
  }
}

function drawIndustrialLayer(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  camX: number,
  t: number,
  layer: 0 | 1
): void {
  const far = layer === 0;
  const par = far ? 0.24 : 0.44;
  const baseY = far ? 500 : 570;
  const span = far ? 230 : 300;
  const metal = far ? shade(stage.palette.sky, -0.4) : shade(stage.palette.sky, -0.62);
  for (const { i, x } of layerItems(camX, par, span)) {
    const seed = hash(i * 9.1 + (far ? 11 : 33));
    const cx = x + hash(i * 4.7) * span * 0.4;
    const chimney = seed > 0.45;
    if (chimney) {
      const h = (far ? 230 : 340) * (0.65 + seed * 0.4);
      const w = far ? 26 : 40;
      ctx.fillStyle = metal;
      ctx.fillRect(cx - w / 2, baseY - h, w, h);
      // anillos
      ctx.fillStyle = shade(metal, 0.16);
      for (let ry = baseY - h + 26; ry < baseY; ry += 46) {
        ctx.fillRect(cx - w / 2 - 3, ry, w + 6, 7);
      }
      // luz de aviso
      ctx.save();
      ctx.globalAlpha = 0.5 + Math.sin(t * 3 + i * 2) * 0.4;
      ctx.fillStyle = '#ff5470';
      ctx.beginPath();
      ctx.arc(cx, baseY - h - 7, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (!far) {
        // humo que sale de la chimenea
        for (let s = 0; s < 4; s++) {
          const ph = (t * 26 + s * 40 + i * 13) % 130;
          const sy = baseY - h - 10 - ph;
          const sx = cx + Math.sin(t + s * 1.7 + i) * 9 + ph * 0.14;
          ctx.globalAlpha = Math.max(0, 0.3 - ph / 500);
          ctx.fillStyle = '#3a3448';
          ctx.beginPath();
          ctx.arc(sx, sy, 9 + ph * 0.14, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        // rejilla brillante al pie
        ctx.strokeStyle = stage.palette.accent;
        ctx.globalAlpha = 0.5;
        for (let g = 0; g < 4; g++) {
          ctx.beginPath();
          ctx.moveTo(cx - 14 + g * 8, baseY - 12);
          ctx.lineTo(cx - 14 + g * 8, baseY);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    } else {
      // tanque de almacenamiento
      const h = (far ? 90 : 140) * (0.7 + seed);
      const w = far ? 70 : 110;
      ctx.fillStyle = metal;
      roundRect(ctx, cx, baseY - h, w, h, 10);
      ctx.fill();
      ctx.fillStyle = shade(metal, 0.18);
      ctx.fillRect(cx, baseY - h - 8, w, 10);
      if (!far) {
        // ventana de operación con luz
        ctx.save();
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = '#ffb35a';
        ctx.shadowColor = '#ffb35a';
        ctx.shadowBlur = 10;
        ctx.fillRect(cx + w * 0.3, baseY - h * 0.62, w * 0.24, 10);
        ctx.restore();
        // tubería hacia el suelo
        ctx.strokeStyle = shade(metal, 0.1);
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(cx + w * 0.72, baseY - h * 0.5);
        ctx.lineTo(cx + w * 0.72, baseY);
        ctx.stroke();
      }
    }
  }
}

function drawCaveLayer(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  camX: number,
  t: number,
  layer: 0 | 1
): void {
  const far = layer === 0;
  const par = far ? 0.2 : 0.4;
  const rock = far ? shade(stage.palette.sky, -0.34) : shade(stage.palette.sky, -0.58);
  const glow = stage.palette.accent;
  // estalactitas desde el techo
  for (const { i, x } of layerItems(camX, par, far ? 150 : 190)) {
    const seed = hash(i * 7.9 + (far ? 5 : 71));
    const cx = x + hash(i * 3.3) * 90;
    const len = (far ? 90 : 190) * (0.5 + seed);
    const w = far ? 26 : 40;
    ctx.fillStyle = rock;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, 0);
    ctx.lineTo(cx + w / 2, 0);
    ctx.lineTo(cx + (seed - 0.5) * 10, len);
    ctx.closePath();
    ctx.fill();
    if (!far) {
      // gota que cae de la punta
      const drop = (t * 130 + i * 97) % 340;
      ctx.globalAlpha = Math.max(0, 0.5 - drop / 680);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx + (seed - 0.5) * 10, len + drop, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  // estalagmites y cristales desde el suelo
  for (const { i, x } of layerItems(camX, par, far ? 220 : 260)) {
    const seed = hash(i * 11.7 + (far ? 9 : 63));
    const cx = x + hash(i * 6.1) * 120;
    const h = (far ? 110 : 190) * (0.45 + seed);
    const w = far ? 34 : 52;
    ctx.fillStyle = rock;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, GROUND_Y);
    ctx.lineTo(cx, GROUND_Y - h);
    ctx.lineTo(cx + w / 2, GROUND_Y);
    ctx.closePath();
    ctx.fill();
    if (!far && seed > 0.4) {
      // cristal luminoso incrustado
      const gx = cx + w * 0.24;
      const gy = GROUND_Y - h * 0.42;
      const pulse = 0.55 + Math.sin(t * 2.4 + i * 2) * 0.3;
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = glow;
      ctx.shadowColor = glow;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(gx, gy - 16);
      ctx.lineTo(gx + 7, gy);
      ctx.lineTo(gx, gy + 8);
      ctx.lineTo(gx - 7, gy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawAbyssLayer(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  camX: number,
  t: number,
  layer: 0 | 1
): void {
  const far = layer === 0;
  const par = far ? 0.18 : 0.36;
  const rock = far ? shade(stage.palette.sky, -0.3) : shade(stage.palette.sky, -0.55);
  const rift = stage.palette.accent;
  // rocas flotantes que suben y bajan
  for (const { i, x } of layerItems(camX, par, far ? 240 : 300)) {
    const seed = hash(i * 19.3 + (far ? 13 : 41));
    const cx = x + hash(i * 8.1) * 130;
    const cy = 190 + seed * (far ? 200 : 250) + Math.sin(t * 0.9 + i * 2.4) * (far ? 6 : 11);
    const w = (far ? 60 : 110) * (0.6 + hash(i * 2.9));
    const h = w * 0.42;
    ctx.fillStyle = rock;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, cy);
    ctx.lineTo(cx - w * 0.3, cy - h);
    ctx.lineTo(cx + w * 0.24, cy - h * 0.8);
    ctx.lineTo(cx + w / 2, cy);
    ctx.lineTo(cx + w * 0.2, cy + h * 0.75);
    ctx.lineTo(cx - w * 0.28, cy + h * 0.5);
    ctx.closePath();
    ctx.fill();
    if (!far) {
      // grieta brillante en la roca
      ctx.save();
      ctx.globalAlpha = 0.6 + Math.sin(t * 2.6 + i) * 0.25;
      ctx.strokeStyle = rift;
      ctx.lineWidth = 1.8;
      ctx.shadowColor = rift;
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.18, cy - h * 0.4);
      ctx.lineTo(cx - w * 0.02, cy);
      ctx.lineTo(cx - w * 0.14, cy + h * 0.4);
      ctx.stroke();
      ctx.restore();
      // escombros que suben (gravedad invertida)
      const dy = (t * 30 + i * 61) % 320;
      ctx.globalAlpha = Math.max(0, 0.4 - dy / 800);
      ctx.fillStyle = rock;
      ctx.fillRect(cx + w * 0.2, cy - dy, 4, 4);
      ctx.globalAlpha = 1;
    }
  }
  // rasgos del cielo: grietas del abismo
  if (far) {
    ctx.save();
    for (let k = 0; k < 4; k++) {
      const rx = ((hash(k * 23.7) * 2200 - camX * 0.1) % (VIEW_W + 300) + VIEW_W + 300) % (VIEW_W + 300) - 150;
      const ry = 90 + hash(k * 4.4) * 160;
      ctx.globalAlpha = 0.4 + Math.sin(t * 1.8 + k) * 0.2;
      ctx.strokeStyle = rift;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = rift;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + 34, ry + 12);
      ctx.lineTo(rx + 52, ry + 4);
      ctx.lineTo(rx + 84, ry + 20);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawPalaceLayer(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  camX: number,
  t: number,
  layer: 0 | 1
): void {
  const far = layer === 0;
  const par = far ? 0.22 : 0.44;
  const baseY = far ? 500 : 570;
  const span = far ? 220 : 280;
  const wall = far ? shade(stage.palette.sky, -0.34) : shade(stage.palette.sky, -0.58);
  const gold = '#ffd166';
  const crimson = '#8f1d2c';
  for (const { i, x } of layerItems(camX, par, span)) {
    const seed = hash(i * 15.1 + (far ? 7 : 29));
    const cx = x + hash(i * 4.9) * span * 0.4;
    const h = (far ? 260 : 380) * (0.6 + seed * 0.45);
    const w = far ? 34 : 48;
    // pilar
    ctx.fillStyle = wall;
    ctx.fillRect(cx - w / 2, baseY - h, w, h);
    // capitel y base dorados
    ctx.fillStyle = shade(gold, -0.55);
    ctx.fillRect(cx - w * 0.78, baseY - h - 12, w * 1.56, 12);
    ctx.fillRect(cx - w * 0.72, baseY - 10, w * 1.44, 10);
    if (!far) {
      // estandarte colgante
      const bw = w * 1.7;
      const by = baseY - h + 20;
      const bh = 110 + seed * 70;
      const sway = Math.sin(t * 1.3 + i) * 4;
      ctx.fillStyle = crimson;
      ctx.beginPath();
      ctx.moveTo(cx - bw / 2, by);
      ctx.lineTo(cx + bw / 2, by);
      ctx.lineTo(cx + bw / 2 + sway, by + bh);
      ctx.lineTo(cx, by + bh - 16);
      ctx.lineTo(cx - bw / 2 + sway, by + bh);
      ctx.closePath();
      ctx.fill();
      // emblema dorado
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.arc(cx + sway * 0.5, by + bh * 0.4, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // antorcha con llama viva
      const fx = cx + w * 0.95;
      const fy = baseY - h * 0.5;
      ctx.fillStyle = shade(gold, -0.3);
      ctx.fillRect(fx - 3, fy, 6, 26);
      const flick = Math.sin(t * 11 + i * 3) * 2;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#ffb35a';
      ctx.shadowColor = '#ffb35a';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.ellipse(fx, fy - 6 + flick * 0.4, 4.4, 9 + flick, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** Zona persistente en el suelo (miasma, muro ígneo, sello, vórtice, singularidad) */
export function drawZone(
  ctx: CanvasRenderingContext2D,
  z: { x: number; y: number; r: number; time: number; color: string; pull?: number },
  t: number
): void {
  const fade = Math.min(1, z.time / 0.8);
  ctx.save();
  ctx.globalAlpha = 0.42 * fade;
  const g = ctx.createRadialGradient(z.x, z.y, 2, z.x, z.y, z.r);
  g.addColorStop(0, `${z.color}8c`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(z.x, z.y, z.r, z.r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  // remolino giratorio (más rápido si atrae)
  ctx.globalAlpha = 0.8 * fade;
  ctx.strokeStyle = z.color;
  ctx.lineWidth = 1.6;
  const arms = z.pull ? 3 : 2;
  for (let k = 0; k < arms; k++) {
    ctx.beginPath();
    const a0 = t * (z.pull ? 4.2 : 1.7) + (k * Math.PI * 2) / arms;
    for (let s = 0; s <= 10; s++) {
      const rr = z.r * (1 - s / 10);
      const aa = a0 + s * 0.6 * (z.pull ? 1 : 0.6);
      const px = z.x + Math.cos(aa) * rr;
      const py = z.y + Math.sin(aa) * rr * 0.42;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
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

// ---------------------------------------------------------------------------
// Cinemática de Descent Skill (estilo GrandChase Mobile)
// ---------------------------------------------------------------------------

export interface DescentCine {
  name: string;
  /** Título gigante del Cut-In (ej. 'HELLFIRE CASCADE') */
  title: string;
  color: string;
  artKey: string;
  t: number;
  dur: number;
  /** Daño total del burst para el número gigante */
  damage?: number;
}

function easeOutExpo(x: number): number {
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

/**
 * SISTEMA DE BURST CINEMÁTICO — Cut-In de 1.2s estilo anime:
 * congela el tiempo del fondo, oscurece con líneas de velocidad, cruza un
 * banner diagonal con el primer plano del personaje (ojos brillando con el
 * destello elemental) y el texto gigante 'BURST: TITULO'. Al terminar,
 * el motor ejecuta la explosión elemental masiva (game-engine).
 */
export function drawDescentCinematic(
  ctx: CanvasRenderingContext2D,
  cine: DescentCine,
  art: HTMLCanvasElement | null,
  face: HTMLCanvasElement | null = null
): void {
  const { color, name, title } = cine;
  const p = cine.t / cine.dur;
  const W = VIEW_W;
  const H = VIEW_H;

  // --- oscurecimiento dramático del fondo (la acción sigue a cámara lenta) ---
  const dark = Math.min(1, p * 4) * 0.82;
  ctx.fillStyle = `rgba(2,0,8,${dark})`;
  ctx.fillRect(0, 0, W, H);

  // --- ráfagas de energía elemental + líneas de velocidad diagonales ---
  ctx.save();
  ctx.globalAlpha = 0.3 + Math.sin(cine.t * 22) * 0.12;
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.16);
  for (let i = 0; i < 16; i++) {
    const yy = ((i * 47 + cine.t * 620) % (H + 140)) - 70;
    ctx.globalAlpha = 0.1 + hash(i * 3.7) * 0.2;
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : color;
    ctx.fillRect(-W, yy, W * 2, 2 + hash(i) * 3);
  }
  ctx.restore();
  // ráfagas radiales desde el centro
  ctx.save();
  ctx.translate(W * 0.5, H * 0.5);
  ctx.rotate(p * 1.1);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const inner = 150 + (i % 3) * 50;
    const len = 120 + hash(i * 3.3) * 220;
    ctx.save();
    ctx.rotate(a);
    ctx.globalAlpha = 0.14 + hash(i * 7.7) * 0.2;
    ctx.strokeStyle = i % 4 === 0 ? '#ffffff' : color;
    ctx.lineWidth = 2 + hash(i) * 2.6;
    ctx.beginPath();
    ctx.moveTo(inner, 0);
    ctx.lineTo(inner + len, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // =========================================================
  // BANNER DIAGONAL 'CUT-IN' que cruza la pantalla
  // entra (p 0.05→0.3) — sostiene — sale (p 0.72→1.0)
  // =========================================================
  const slideIn = easeOutExpo(Math.min(1, Math.max(0, (p - 0.05) / 0.25)));
  const slideOut = easeOutExpo(Math.min(1, Math.max(0, (p - 0.72) / 0.28)));
  const offX = -W + slideIn * W + slideOut * W * 1.15;

  ctx.save();
  ctx.translate(offX, 0);
  ctx.rotate(-0.075);

  // banda diagonal (dos capas: color y oscura)
  const bandH = H * 0.5;
  const bandY = H * 0.2;
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = `rgba(6,3,14,0.94)`;
  ctx.fillRect(-80, bandY, W + 160, bandH);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(-80, bandY, W + 160, 7);
  ctx.fillRect(-80, bandY + bandH - 7, W + 160, 7);
  ctx.globalAlpha = 0.3;
  for (let i = 0; i < 5; i++) {
    const sy = bandY + 16 + i * (bandH / 5);
    ctx.fillRect(-80, sy, W + 160, 1.6);
  }
  ctx.restore();

  // --- arte en primer plano dentro del banner ---
  const closeArt = face ?? art;
  if (closeArt) {
    const artH = bandH * 1.28;
    const artW = artH * (closeArt.width / closeArt.height);
    const ax = W * 0.6 - artW * 0.5;
    const ay = bandY + bandH * 0.5 - artH * 0.52;
    const zoom = 1 + (1 - slideIn) * 0.25;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-80, bandY, W + 160, bandH);
    ctx.clip();
    // resplandor del elemento detrás del personaje
    const gg = ctx.createRadialGradient(W * 0.6, bandY + bandH * 0.5, 20, W * 0.6, bandY + bandH * 0.5, artH * 0.62);
    gg.addColorStop(0, `${color}77`);
    gg.addColorStop(1, `${color}00`);
    ctx.fillStyle = gg;
    ctx.fillRect(-80, bandY, W + 160, bandH);
    ctx.shadowColor = color;
    ctx.shadowBlur = 30;
    ctx.drawImage(
      closeArt,
      ax + artW * (1 - zoom) * 0.5, ay + artH * (1 - zoom) * 0.5,
      artW * zoom, artH * zoom
    );
    ctx.shadowBlur = 0;
    // --- ojos brillando con destello elemental ---
    const exX = ax + artW * 0.5;
    const exY = ay + artH * (face ? 0.44 : 0.24);
    const eyeFlash = Math.max(0, Math.min(1, (p - 0.18) * 3)) * (0.72 + Math.sin(cine.t * 18) * 0.28);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = eyeFlash;
    const eg = ctx.createRadialGradient(exX, exY, 2, exX, exY, 60);
    eg.addColorStop(0, '#ffffff');
    eg.addColorStop(0.28, color);
    eg.addColorStop(1, `${color}00`);
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(exX, exY, 60, 0, Math.PI * 2);
    ctx.fill();
    // destellos cruzados desde los ojos
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(exX - 90, exY);
    ctx.lineTo(exX + 90, exY);
    ctx.moveTo(exX, exY - 60);
    ctx.lineTo(exX, exY + 60);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  // --- textos del banner ---
  ctx.save();
  ctx.textAlign = 'left';
  const tx = 62;
  const kickIn = easeOutExpo(Math.min(1, Math.max(0, (p - 0.12) * 3.4)));
  // kicker 'BURST'
  ctx.globalAlpha = kickIn;
  ctx.font = '900 26px "Trebuchet MS", sans-serif';
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.fillText('BURST', tx + (1 - kickIn) * 60, bandY + 52);
  ctx.shadowBlur = 0;
  // línea divisoria
  ctx.globalAlpha = kickIn * 0.7;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx, bandY + 62);
  ctx.lineTo(tx + 240, bandY + 62);
  ctx.stroke();
  // título gigante estilizado (ej. 'BURST: HELLFIRE CASCADE')
  const titleIn = easeOutExpo(Math.min(1, Math.max(0, (p - 0.2) * 2.6)));
  ctx.globalAlpha = titleIn;
  ctx.font = '900 44px "Trebuchet MS", sans-serif';
  const big = `BURST: ${title.toUpperCase()}`;
  const grad = ctx.createLinearGradient(tx, bandY + bandH * 0.42, tx + 520, bandY + bandH * 0.6);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, color);
  ctx.fillStyle = grad;
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(2,0,8,0.92)';
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.strokeText(big, tx + (1 - titleIn) * 90, bandY + bandH * 0.52);
  ctx.fillText(big, tx + (1 - titleIn) * 90, bandY + bandH * 0.52);
  ctx.shadowBlur = 0;
  // nombre del héroe
  ctx.globalAlpha = kickIn * 0.92;
  ctx.font = '800 17px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(`${name.toUpperCase()} — DESCENT SKILL`, tx + 2, bandY + bandH * 0.72);
  ctx.restore();

  // partículas de energía dentro del banner
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const px = ((hash(i * 5.1) * W + cine.t * (260 + hash(i) * 300)) % (W + 120)) - 60;
    const py = bandY + hash(i * 8.3) * bandH;
    ctx.globalAlpha = 0.4 + hash(i * 2.2) * 0.4;
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : color;
    ctx.beginPath();
    ctx.arc(px, py, 1.6 + hash(i * 4.4) * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore(); // fin del banner deslizante

  // --- flash blanco al final del close-up (paso a la explosión) ---
  const flashT = p - 0.86;
  if (flashT > 0) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, flashT / 0.14) * 0.9})`;
    ctx.fillRect(0, 0, W, H);
  }
  // número gigante de daño si la explosión ya ocurrió (cine extendido)
  if (cine.damage && p > 0.5) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - (p - 0.72) * 3);
    ctx.font = '900 54px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(2,0,8,0.9)';
    ctx.strokeText(String(cine.damage), W * 0.5, H * 0.86);
    ctx.fillStyle = '#ffd166';
    ctx.fillText(String(cine.damage), W * 0.5, H * 0.86);
    ctx.restore();
  }
}

export { lerp };
