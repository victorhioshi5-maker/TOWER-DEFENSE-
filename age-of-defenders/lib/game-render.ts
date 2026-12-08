'use client';

import type { EnemyRuntime, HeroRuntime, Summon } from './game-types';
import type { StageDef } from './data';

export const WORLD_W = 960;
export const WORLD_H = 540;
export const LANE_Y = 424;
export const CORE_X = 74;

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number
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

function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ---------------------------------------------------------------------------
// Fondo: ciudad de Drearia con corrupción progresiva
// ---------------------------------------------------------------------------
export function drawBackground(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  waveRatio: number,
  time: number,
  shakeX: number,
  shakeY: number,
  camX = 0,
  mapW = WORLD_W
): void {
  const corruption = Math.min(1, stage.corruption * 0.7 + waveRatio * 0.3);
  ctx.save();
  ctx.translate(shakeX, shakeY);

  // Cielo
  const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  sky.addColorStop(0, stage.palette.sky);
  sky.addColorStop(0.55, `hsl(${270 - stage.id * 3} 35% ${9 + stage.id * 0.4}%)`);
  sky.addColorStop(1, '#07060c');
  ctx.fillStyle = sky;
  ctx.fillRect(-20, -20, WORLD_W + 40, WORLD_H + 40);

  // Luna rota
  const moonX = 760;
  const moonY = 96;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 6, moonX, moonY, 78);
  moonGlow.addColorStop(0, 'rgba(255,120,170,0.35)');
  moonGlow.addColorStop(1, 'rgba(255,120,170,0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2dce8';
  ctx.globalAlpha = 0.85 - corruption * 0.35;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // grieta fina del eclipse
  ctx.strokeStyle = 'rgba(90,40,70,0.4)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(moonX + 10, moonY - 20);
  ctx.quadraticCurveTo(moonX + 2, moonY - 4, moonX + 14, moonY + 8);
  ctx.stroke();

  // Estrellas
  ctx.fillStyle = 'rgba(255,240,250,0.7)';
  for (let i = 0; i < 26; i++) {
    const sx = seeded(i + 3) * WORLD_W;
    const sy = 20 + seeded(i + 40) * 180;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.8 + i));
    ctx.globalAlpha = tw * (1 - corruption * 0.5);
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;

  // Skyline lejano (capa 1) con parallax
  drawSkyline(ctx, stage, 0.45, 300, 12, 0.55, 0, camX * 0.35, mapW);
  // Skyline cercano (capa 2)
  drawSkyline(ctx, stage, 0.75, 356, 20, 0.8, 7, camX * 0.65, mapW);

  // Niebla demoníaca
  const fog = ctx.createLinearGradient(0, 300, 0, WORLD_H);
  fog.addColorStop(0, 'rgba(120,60,180,0)');
  fog.addColorStop(0.6, `rgba(140,60,200,${0.10 + corruption * 0.18})`);
  fog.addColorStop(1, `rgba(80,20,120,${0.25 + corruption * 0.3})`);
  ctx.fillStyle = fog;
  ctx.fillRect(0, 280, WORLD_W, WORLD_H - 280);

  // Suelo / carril
  const ground = ctx.createLinearGradient(0, LANE_Y + 6, 0, WORLD_H);
  ground.addColorStop(0, '#241b30');
  ground.addColorStop(1, '#0b0812');
  ctx.fillStyle = ground;
  ctx.fillRect(-20, LANE_Y + 6, WORLD_W + 40, WORLD_H - LANE_Y);

  ctx.strokeStyle = 'rgba(255,120,180,0.16)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const y = LANE_Y + 18 + i * 14;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_W, y);
    ctx.stroke();
  }

  // Asfalto brillante
  const sheen = ctx.createLinearGradient(0, LANE_Y + 8, 0, LANE_Y + 40);
  sheen.addColorStop(0, 'rgba(255,180,220,0.10)');
  sheen.addColorStop(1, 'rgba(255,180,220,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, LANE_Y + 8, WORLD_W, 32);

  // Grietas de corrupción
  ctx.save();
  ctx.strokeStyle = stage.palette.accent;
  ctx.shadowColor = stage.palette.accent;
  ctx.shadowBlur = 8;
  const crackCount = 6 + Math.floor(corruption * 16);
  for (let i = 0; i < crackCount; i++) {
    const cx = 180 + seeded(i * 13 + stage.id) * (mapW - 320);
    const sx = cx - camX;
    if (sx < -60 || sx > WORLD_W + 60) continue;
    const cy = LANE_Y + 14 + seeded(i * 7) * 90;
    ctx.save();
    ctx.translate(sx - cx, 0);
    ctx.globalAlpha = 0.25 + corruption * 0.5;
    ctx.lineWidth = 1.2 + corruption * 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    let px = cx;
    let py = cy;
    for (let s = 0; s < 4; s++) {
      px += (seeded(i * 31 + s) - 0.5) * 34;
      py += 8 + seeded(i * 17 + s) * 12;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Portales demoníacos repartidos por el mapa
  const portalCount = Math.max(2, Math.floor(mapW / 520) + Math.floor(corruption * 3));
  for (let i = 0; i < portalCount; i++) {
    const px = 560 + i * 300 + Math.sin(time * 0.6 + i) * 8;
    const sx = px - camX;
    if (sx < -80 || sx > WORLD_W + 80) continue;
    const py = 150 + (i % 2) * 60;
    drawPortal(ctx, sx, py, 26 + corruption * 16, time + i * 2, stage.palette.accent);
  }

  // Motas de corrupción
  for (let i = 0; i < 34; i++) {
    const mx = ((seeded(i * 5 + 2) * WORLD_W + time * (8 + (i % 5) * 4)) % (WORLD_W + 40)) - 20;
    const my = 80 + seeded(i * 9) * 400 - ((time * (10 + (i % 3) * 6)) % 60);
    ctx.globalAlpha = 0.15 + corruption * 0.35;
    ctx.fillStyle = i % 3 === 0 ? '#ff6ad5' : stage.palette.accent;
    ctx.beginPath();
    ctx.arc(mx, my, 1 + (i % 3) * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.restore();
}

function drawSkyline(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  alpha: number,
  baseY: number,
  minH: number,
  scale: number,
  seedOffset: number,
  offset = 0,
  mapW = WORLD_W
): void {
  const corruption = stage.corruption;
  ctx.globalAlpha = alpha;
  const count = Math.ceil(mapW / 58) + 4;
  for (let i = 0; i < count; i++) {
    const bw = 34 + seeded(i * 3 + seedOffset) * 46;
    const bh = minH + seeded(i * 7 + seedOffset + stage.id) * 130 * scale;
    const bx = i * 58 - 30 + seeded(i * 11) * 16 - offset;
    if (bx < -90 || bx > WORLD_W + 90) continue;
    const by = baseY - bh;
    ctx.fillStyle = `hsl(${258 + (i % 5) * 6} 22% ${8 + (i % 4) * 2}%)`;
    ctx.fillRect(bx, by, bw, bh + 60);

    // Ventanas
    const cols = Math.max(1, Math.floor(bw / 12));
    const rows = Math.max(2, Math.floor(bh / 16));
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (seeded(i * 97 + c * 13 + r * 7 + seedOffset) > 0.72 - corruption * 0.2) {
          const wx = bx + 5 + c * 11;
          const wy = by + 8 + r * 15;
          const lit = seeded(i + c * 3 + r) > 0.6;
          ctx.fillStyle = lit
            ? `rgba(255,${140 + (i % 4) * 20},${90 + (i % 5) * 20},${0.5 + corruption * 0.3})`
            : 'rgba(90,200,255,0.18)';
          ctx.fillRect(wx, wy, 5, 6);
        }
      }
    }

    // Antenas
    if (seeded(i * 5 + seedOffset) > 0.7) {
      ctx.strokeStyle = 'rgba(200,180,255,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx + bw / 2, by);
      ctx.lineTo(bx + bw / 2, by - 18);
      ctx.stroke();
      ctx.fillStyle = '#ff3b6b';
      ctx.globalAlpha = alpha * 0.8;
      ctx.beginPath();
      ctx.arc(bx + bw / 2, by - 18, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha;
    }
  }
  ctx.globalAlpha = 1;
}

function drawPortal(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, r: number, t: number, accent: string
): void {
  ctx.save();
  ctx.translate(x, y);
  const pulse = 1 + Math.sin(t * 2) * 0.08;
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.9);
  glow.addColorStop(0, accent);
  glow.addColorStop(0.4, `${accent}66`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.9, r * 1.35, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * pulse, r * 0.72 * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.rotate(t * 0.7);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.4 + i * 0.18), i * 2, i * 2 + 1.4);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Núcleo a defender
// ---------------------------------------------------------------------------
export function drawCore(
  ctx: CanvasRenderingContext2D,
  hpRatio: number,
  time: number,
  invincible: boolean
): void {
  const x = CORE_X;
  const y = LANE_Y + 34;
  ctx.save();
  ctx.translate(x, y);

  const glow = ctx.createRadialGradient(0, -14, 4, 0, -14, 60);
  glow.addColorStop(0, invincible ? 'rgba(255,215,120,0.65)' : 'rgba(120,220,255,0.55)');
  glow.addColorStop(1, 'rgba(120,220,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -14, 60, 0, Math.PI * 2);
  ctx.fill();

  // Pedestal
  ctx.fillStyle = '#2a2440';
  roundRect(ctx, -30, 8, 60, 18, 6);
  ctx.fill();
  ctx.fillStyle = '#3b3260';
  roundRect(ctx, -22, 0, 44, 12, 4);
  ctx.fill();

  // Cristal
  const bob = Math.sin(time * 2) * 2;
  ctx.translate(0, bob - 12);
  ctx.rotate(Math.sin(time * 0.8) * 0.08);
  const crystal = ctx.createLinearGradient(-16, -26, 16, 20);
  crystal.addColorStop(0, '#d9f7ff');
  crystal.addColorStop(0.45, '#6fd8ff');
  crystal.addColorStop(1, '#3b6bff');
  ctx.fillStyle = crystal;
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(17, -6);
  ctx.lineTo(10, 22);
  ctx.lineTo(-10, 22);
  ctx.lineTo(-17, -6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.moveTo(-3, -24);
  ctx.lineTo(3, -6);
  ctx.lineTo(-1, 8);
  ctx.lineTo(-6, -6);
  ctx.closePath();
  ctx.fill();

  // Anillo de energía
  ctx.strokeStyle = invincible ? '#ffd978' : 'rgba(130,230,255,0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, 24, 34 + Math.sin(time * 3) * 3, 8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Barra de vida del núcleo
  const bw = 86;
  const bx = CORE_X - bw / 2;
  const by = LANE_Y - 52;
  ctx.fillStyle = 'rgba(8,6,14,0.8)';
  roundRect(ctx, bx - 3, by - 3, bw + 6, 15, 7);
  ctx.fill();
  const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  grad.addColorStop(0, '#ff3b6b');
  grad.addColorStop(0.5, '#ff8a5c');
  grad.addColorStop(1, '#7dff8a');
  ctx.fillStyle = grad;
  roundRect(ctx, bx, by, Math.max(0, bw * hpRatio), 9, 4);
  ctx.fill();
  ctx.fillStyle = '#e8f6ff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NÚCLEO', CORE_X, by - 7);
  ctx.textAlign = 'left';
}

// ---------------------------------------------------------------------------
// Héroes (sprite chibi anime procedural)
// ---------------------------------------------------------------------------
export function drawHeroSprite(
  ctx: CanvasRenderingContext2D,
  hero: HeroRuntime,
  time: number,
  isActive: boolean
): void {
  if (!hero.alive) return;
  const { x, y, palette } = hero;
  const bob = Math.sin(time * 2.2 + hero.anim) * 1.8;
  const lean = Math.max(-0.22, Math.min(0.22, hero.vx / 520));
  const lunge = hero.attackAnim > 0 ? Math.sin(hero.attackAnim * Math.PI) * 8 * hero.facing : 0;

  ctx.save();
  ctx.translate(x + lunge, y + bob);
  ctx.rotate(lean);
  ctx.scale(hero.facing, 1);

  // Aura de Burst
  if (hero.burstCharge >= 100) {
    const aura = ctx.createRadialGradient(0, -22, 4, 0, -22, 42);
    aura.addColorStop(0, 'rgba(255,215,130,0.5)');
    aura.addColorStop(1, 'rgba(255,120,200,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -22, 42, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sombra
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 17, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const flash = hero.flash > 0;

  // Piernas
  ctx.fillStyle = flash ? '#ffffff' : '#241a30';
  roundRect(ctx, -8, -16, 7, 16, 3);
  ctx.fill();
  roundRect(ctx, 2, -16, 7, 16, 3);
  ctx.fill();
  ctx.fillStyle = flash ? '#fff' : '#0f0b18';
  roundRect(ctx, -9, -3, 8, 5, 2);
  ctx.fill();
  roundRect(ctx, 2, -3, 8, 5, 2);
  ctx.fill();

  // Cuerpo / atuendo
  const outfit = flash ? '#ffffff' : palette.outfit;
  ctx.fillStyle = outfit;
  roundRect(ctx, -12, -42, 24, 28, 7);
  ctx.fill();
  // Detalle del traje
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, -10, -40, 20, 6, 3);
  ctx.fill();
  ctx.fillStyle = palette.eye;
  ctx.globalAlpha = 0.7;
  ctx.fillRect(-1, -38, 2, 20);
  ctx.globalAlpha = 1;

  // Brazos
  ctx.strokeStyle = outfit;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-11, -36);
  ctx.lineTo(-16, -26);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(11, -36);
  ctx.lineTo(15, -27);
  ctx.stroke();

  // Cabeza
  ctx.fillStyle = flash ? '#fff' : palette.skin;
  ctx.beginPath();
  ctx.arc(0, -54, 13.5, 0, Math.PI * 2);
  ctx.fill();

  // Cabello trasero
  ctx.fillStyle = flash ? '#fff' : palette.hair;
  ctx.beginPath();
  ctx.moveTo(-15, -56);
  ctx.quadraticCurveTo(-20, -34, -12, -30);
  ctx.quadraticCurveTo(-4, -38, 0, -40);
  ctx.quadraticCurveTo(6, -38, 12, -30);
  ctx.quadraticCurveTo(20, -34, 15, -56);
  ctx.closePath();
  ctx.fill();

  // Flequillo
  ctx.beginPath();
  ctx.moveTo(-14, -58);
  ctx.quadraticCurveTo(-8, -72, 2, -69);
  ctx.quadraticCurveTo(12, -71, 14, -57);
  ctx.quadraticCurveTo(9, -61, 6, -52);
  ctx.quadraticCurveTo(2, -60, -2, -52);
  ctx.quadraticCurveTo(-6, -60, -8, -50);
  ctx.quadraticCurveTo(-11, -56, -14, -58);
  ctx.closePath();
  ctx.fill();

  // Brillo del cabello
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, -62, 9, Math.PI * 1.15, Math.PI * 1.55);
  ctx.stroke();

  // Ojos
  const blink = Math.sin(time * 1.7 + hero.anim) > 0.985 ? 0.15 : 1;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.ellipse(-5.5, -54, 3.4, 4.2 * blink, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(5.5, -54, 3.4, 4.2 * blink, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.eye;
  ctx.beginPath();
  ctx.ellipse(-5.5, -54, 2.2, 3.2 * blink, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(5.5, -54, 2.2, 3.2 * blink, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1a1024';
  ctx.beginPath();
  ctx.arc(-5.5, -54, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(5.5, -54, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-6.3, -55.4, 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(4.7, -55.4, 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Boca
  ctx.strokeStyle = 'rgba(90,40,60,0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, -47.5, 2.2, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Arma según rol
  drawWeapon(ctx, hero, flash);

  ctx.restore();

  // Barra de vida
  const barW = isActive ? 46 : 34;
  const bx = x - barW / 2;
  const by = y - 82;
  ctx.fillStyle = 'rgba(8,6,14,0.7)';
  roundRect(ctx, bx - 1, by - 1, barW + 2, 6, 3);
  ctx.fill();
  const hpRatio = Math.max(0, hero.hp / hero.maxHp);
  const hpColor = hpRatio > 0.5 ? '#7dff8a' : hpRatio > 0.25 ? '#ffd93b' : '#ff4d6d';
  ctx.fillStyle = hpColor;
  roundRect(ctx, bx, by, Math.max(0, barW * hpRatio), 4, 2);
  ctx.fill();

  if (isActive) {
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ACTIVO', x, by - 5);
    ctx.textAlign = 'left';
  }
}

function drawWeapon(ctx: CanvasRenderingContext2D, hero: HeroRuntime, flash: boolean): void {
  const role = hero.def.role;
  const accent = flash ? '#fff' : hero.palette.eye;
  ctx.save();
  if (role === 'ranger' || role === 'artillery') {
    // Arma de fuego estilizada
    ctx.fillStyle = flash ? '#fff' : '#2a2438';
    roundRect(ctx, 10, -35, 20, 5, 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(26, -34, 5, 3);
    ctx.fillStyle = '#1a1526';
    ctx.fillRect(12, -31, 4, 6);
    if (role === 'artillery') {
      ctx.fillStyle = flash ? '#fff' : '#3a3350';
      roundRect(ctx, 8, -40, 24, 8, 3);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(31, -36, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (role === 'duelist' || role === 'vanguard') {
    // Espada / lanza
    ctx.strokeStyle = flash ? '#fff' : '#cfd6e8';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(12, -32);
    ctx.lineTo(30, -62);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(30, -62, 2.4, 0, Math.PI * 2);
    ctx.fill();
    if (hero.def.weapon === 'Lanza') {
      ctx.strokeStyle = flash ? '#fff' : '#6b5a3a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(8, -24);
      ctx.lineTo(34, -66);
      ctx.stroke();
    }
  } else {
    // Grimorio / orbe
    ctx.fillStyle = flash ? '#fff' : '#3a2a52';
    roundRect(ctx, 10, -38, 13, 15, 2);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(12, -36, 9, 11);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(17, -30, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Enemigos demoníacos
// ---------------------------------------------------------------------------
export function drawEnemySprite(ctx: CanvasRenderingContext2D, e: EnemyRuntime, time: number): void {
  const bob = Math.sin(time * 3 + e.seed) * 2;
  const s = e.size / 24;
  ctx.save();
  ctx.translate(e.x, e.y + bob);
  ctx.scale(e.facing * s, s);

  // Sombra
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 18, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (e.boss) {
    const aura = ctx.createRadialGradient(0, -16, 4, 0, -16, 38);
    aura.addColorStop(0, 'rgba(255,40,90,0.35)');
    aura.addColorStop(1, 'rgba(255,40,90,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -16, 38, 0, Math.PI * 2);
    ctx.fill();
  }

  const body = e.hitFlash > 0 ? '#ffffff' : e.color;
  const dark = e.hitFlash > 0 ? '#dddddd' : '#1a0f22';

  // Patas
  ctx.strokeStyle = dark;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-7, -8);
  ctx.lineTo(-11, 2);
  ctx.moveTo(6, -8);
  ctx.lineTo(10, 2);
  ctx.stroke();

  // Cuerpo
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, -16, 14, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cuernos
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-9, -28);
  ctx.lineTo(-16, -40);
  ctx.lineTo(-4, -30);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(9, -28);
  ctx.lineTo(16, -40);
  ctx.lineTo(4, -30);
  ctx.closePath();
  ctx.fill();

  // Alas (voladores)
  if (e.flying) {
    const flap = Math.sin(time * 8 + e.seed) * 0.4;
    ctx.fillStyle = 'rgba(255,122,217,0.35)';
    ctx.beginPath();
    ctx.ellipse(-17, -24, 12, 5, -0.5 + flap, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(17, -24, 12, 5, 0.5 - flap, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ojos
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.ellipse(-5, -19, 3.2, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(5, -19, 3.2, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = e.boss ? '#ff2e4d' : '#ffd166';
  ctx.beginPath();
  ctx.arc(-5, -19, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(5, -19, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Boca
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, -10, 5, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.stroke();

  // Marcas de elemento
  ctx.fillStyle = e.boss ? '#ff3b5c' : '#b06bff';
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(3, -29);
  ctx.lineTo(-3, -29);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.restore();

  // Barra de vida
  if (e.hp < e.maxHp || e.boss) {
    const w = e.boss ? 54 : 30;
    const bx = e.x - w / 2;
    const by = e.y - (e.boss ? 64 : 48);
    ctx.fillStyle = 'rgba(8,6,14,0.75)';
    roundRect(ctx, bx - 1, by - 1, w + 2, 6, 3);
    ctx.fill();
    ctx.fillStyle = e.boss ? '#ff3b5c' : '#ff8a5c';
    roundRect(ctx, bx, by, Math.max(0, w * (e.hp / e.maxHp)), 4, 2);
    ctx.fill();
  }

  if (e.stun > 0) {
    ctx.strokeStyle = 'rgba(255,240,150,0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(e.x, e.y - 44, 5, time * 6, time * 6 + 2.4);
    ctx.stroke();
  }
}

export function drawBossBar(
  ctx: CanvasRenderingContext2D,
  name: string,
  ratio: number
): void {
  const w = 340;
  const x = WORLD_W / 2 - w / 2;
  const y = 44;
  ctx.save();
  ctx.fillStyle = 'rgba(8,5,15,0.8)';
  roundRect(ctx, x - 4, y - 4, w + 8, 26, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,59,92,0.6)';
  ctx.lineWidth = 1;
  roundRect(ctx, x - 4, y - 4, w + 8, 26, 8);
  ctx.stroke();
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#ff3b5c');
  grad.addColorStop(1, '#b06bff');
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, Math.max(0, w * ratio), 12, 6);
  ctx.fill();
  ctx.fillStyle = '#ffd9e3';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(name.toUpperCase(), WORLD_W / 2, y - 8);
  ctx.textAlign = 'left';
  ctx.restore();
}

export function drawOffscreenMarkers(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number; color: string }>,
  camX: number
): void {
  ctx.save();
  for (const p of points) {
    const sx = p.x - camX;
    if (sx >= 24 && sx <= WORLD_W - 24) continue;
    const left = sx < 24;
    const ax = left ? 26 : WORLD_W - 26;
    const ay = Math.max(90, Math.min(WORLD_H - 120, p.y - 26));
    ctx.globalAlpha = 0.75 + Math.sin(Date.now() / 180) * 0.2;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    if (left) {
      ctx.moveTo(ax - 9, ay);
      ctx.lineTo(ax + 7, ay - 8);
      ctx.lineTo(ax + 7, ay + 8);
    } else {
      ctx.moveTo(ax + 9, ay);
      ctx.lineTo(ax - 7, ay - 8);
      ctx.lineTo(ax - 7, ay + 8);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawSummon(ctx: CanvasRenderingContext2D, s: Summon, time: number): void {
  const pulse = 0.8 + Math.sin(time * 6 + s.x) * 0.2;
  ctx.save();
  ctx.translate(s.x, s.y);
  const glow = ctx.createRadialGradient(0, -12, 2, 0, -12, 20);
  glow.addColorStop(0, s.color);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -12, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = s.color;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(7, -12);
  ctx.lineTo(0, 0);
  ctx.lineTo(-7, -12);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.arc(0, -12, 12 * pulse, 0, Math.PI * 2);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export function drawProjectileSprite(
  ctx: CanvasRenderingContext2D,
  p: { x: number; y: number; color: string; radius: number; trail: Array<{ x: number; y: number }> }
): void {
  ctx.save();
  ctx.strokeStyle = p.color;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = p.radius * 1.4;
  ctx.lineCap = 'round';
  if (p.trail.length > 1) {
    ctx.beginPath();
    ctx.moveTo(p.trail[0].x, p.trail[0].y);
    for (let i = 1; i < p.trail.length; i++) ctx.lineTo(p.trail[i].x, p.trail[i].y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius * 2.4);
  glow.addColorStop(0, '#ffffff');
  glow.addColorStop(0.4, p.color);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.radius * 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.radius * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
