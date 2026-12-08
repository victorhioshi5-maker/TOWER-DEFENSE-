'use client';

import {
  DIFFICULTY_BY_ID,
  ELEMENT_ADVANTAGE,
  ELEMENTS,
  ENEMY_TYPES,
  STAGE_BY_ID,
  type DifficultyDef,
  type ElementId,
  type HeroDef,
  type StageDef,
} from './data';
import {
  UPGRADE_POOL,
  applyUpgrade,
  makeHero,
  recalcHero,
  type EnemyRuntime,
  type HeroRuntime,
  type Palette,
  type Particle,
  type Projectile,
  type Summon,
  type UpgradeChoice,
} from './game-types';
import {
  CORE_X,
  LANE_Y,
  WORLD_H,
  WORLD_W,
  drawBackground,
  drawBossBar,
  drawCore,
  drawEnemySprite,
  drawHeroSprite,
  drawOffscreenMarkers,
  drawProjectileSprite,
  drawSummon,
  roundRect,
} from './game-render';

export interface HudHero {
  id: string;
  hp: number;
  maxHp: number;
  burst: number;
  alive: boolean;
  level: number;
}

export interface HudState {
  wave: number;
  totalWaves: number;
  coreHp: number;
  coreMax: number;
  enemies: number;
  heroes: HudHero[];
  active: number;
  burstReady: boolean;
  attackCd: number;
  dodgeCd: number;
  skill1Cd: number;
  skill2Cd: number;
  combo: number;
  isAdmin: boolean;
  invincible: boolean;
  corruption: number;
  paused: boolean;
}

export type GameEvent =
  | { type: 'hud'; hud: HudState }
  | { type: 'upgrade'; choices: UpgradeChoice[]; wave: number; totalWaves: number; activeHero: string }
  | { type: 'victory'; coreRatio: number; wavesCleared: number }
  | { type: 'defeat' }
  | { type: 'waveStart'; wave: number }
  | { type: 'toast'; text: string };

interface Zone {
  x: number;
  y: number;
  r: number;
  time: number;
  dps: number;
  color: string;
}

interface SpawnEntry {
  defId: string;
  at: number;
  boss: boolean;
}

export interface EngineOptions {
  stage: StageDef;
  difficulty: DifficultyDef;
  party: HeroDef[];
  palettes: Palette[];
  isAdmin: boolean;
  invincible: boolean;
  onEvent: (event: GameEvent) => void;
}

const HERO_NODE_X = [420, 560, 660, 320, 740, 280, 800];
const MAX_PARTICLES = 260;
const GRAVITY = 1600;

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private opts: EngineOptions;
  private stage: StageDef;
  private difficulty: DifficultyDef;
  private heroes: HeroRuntime[] = [];
  private enemies: EnemyRuntime[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private summons: Summon[] = [];
  private zones: Zone[] = [];
  private spawnQueue: SpawnEntry[] = [];
  private spawnClock = 0;
  private wave = 1;
  private totalWaves: number;
  private coreHp: number;
  private coreMax: number;
  private active = 0;
  private state: 'fighting' | 'upgrade' | 'victory' | 'defeat' = 'fighting';
  private paused = false;
  private time = 0;
  private last = 0;
  private raf = 0;
  private running = false;
  private joy = { x: 0, y: 0 };
  private dodgeCd = 0;
  private invuln = 0;
  private combo = 0;
  private comboTimer = 0;
  private shake = 0;
  private hitstop = 0;
  private camX = 0;
  private mapW = 2400;
  private hudTimer = 0;
  private victorySent = false;
  private defeatSent = false;
  private summonTimer = 0;
  private upgradeChoices: UpgradeChoice[] = [];

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    this.canvas = canvas;
    this.opts = opts;
    this.stage = opts.stage;
    this.difficulty = opts.difficulty;
    this.totalWaves = opts.stage.waves;
    this.coreMax = 1500 + this.stage.id * 45;
    this.coreHp = this.coreMax;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.ctx = ctx;

    this.mapW = 1800 + this.stage.id * 45;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    canvas.width = Math.round(WORLD_W * dpr);
    canvas.height = Math.round(WORLD_H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = opts.party.length;
    for (let i = 0; i < count; i++) {
      const def = opts.party[i];
      const palette = opts.palettes[i] ?? def.palette;
      const nodeX = 250 + i * 62;
      const hero = makeHero(def, palette, nodeX, LANE_Y + 8);
      hero.nodeIndex = i;
      this.heroes.push(hero);
    }
    this.buildWave(1);
  }

  // ------------------------------------------------------------------ ciclo
  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      if (!this.paused) this.update(dt);
      this.render();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.emitHud();
  }

  // ------------------------------------------------------------------ input
  setJoystick(x: number, y: number): void {
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    this.joy.x = x;
    this.joy.y = y;
  }

  attack(): void {
    const hero = this.activeHero();
    if (!hero || !hero.alive || this.state !== 'fighting') return;
    if (hero.cooldowns.attack > 0) return;
    hero.cooldowns.attack = 1 / Math.max(0.4, hero.atkSpeed);
    hero.attackAnim = 1;
    if (this.comboTimer > 0) this.combo = Math.min(3, this.combo + 1);
    else this.combo = 1;
    this.comboTimer = 0.75;

    const mult = 0.8 + this.combo * 0.18;
    const dmgBase = hero.atk * mult * hero.buffMult;
    const ranged = hero.range > 170;
    hero.x = Math.max(140, Math.min(this.mapW - 50, hero.x + hero.facing * 9));

    if (!hero.grounded) {
      // Ataque aereo: golpe de descenso
      hero.vy = 780;
      hero.grounded = false;
      const cx = hero.x;
      const cy = hero.y - 6;
      this.ring(cx, cy, 96, hero.palette.eye);
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - cx, e.y - cy) < 110 + e.size) {
          this.damageEnemy(e, dmgBase * 1.3, hero.def.elements[0], hero);
        }
      }
      this.shake = Math.max(this.shake, 7);
      this.hitstop = 0.05;
      return;
    }

    if (ranged) {
      const target = this.nearestEnemy(hero.x, hero.y, 620);
      const angle = target
        ? Math.atan2(target.y - (hero.y - 26), target.x - hero.x)
        : hero.facing > 0 ? 0 : Math.PI;
      this.spawnProjectile(
        hero.x + hero.facing * 16,
        hero.y - 26,
        Math.cos(angle) * 640,
        Math.sin(angle) * 640,
        dmgBase,
        hero.def.elements[0],
        hero.palette.eye,
        4.5,
        'hero',
        0
      );
      this.burstCharge(hero, 3);
    } else {
      const hits = this.enemies.filter(
        (e) => !e.dead && Math.abs(e.y - hero.y) < 70 && (e.x - hero.x) * hero.facing > -18 && Math.abs(e.x - hero.x) < 96
      );
      const isThird = this.combo === 3;
      const radius = isThird ? 124 : 96;
      this.particles.push({
        x: hero.x + hero.facing * 42, y: hero.y - 26, vx: 0, vy: 0,
        life: 0.14, maxLife: 0.14, size: isThird ? 58 : 44,
        color: hero.palette.eye, gravity: 0, kind: 'slash',
        angle: hero.facing > 0 ? (isThird ? -0.5 : 0.15) : Math.PI - (isThird ? -0.5 : 0.15),
      });
      for (const e of hits) {
        this.damageEnemy(e, dmgBase * (isThird ? 1.3 : 1), hero.def.elements[0], hero);
        if (isThird) {
          e.x += hero.facing * 34;
          e.stun = Math.max(e.stun, 0.18);
        }
      }
      if (isThird) {
        this.ring(hero.x + hero.facing * 50, hero.y - 20, radius, hero.palette.eye);
        this.addParticles(hero.x + hero.facing * 55, hero.y - 20, 10, hero.palette.eye, 170);
        this.shake = Math.max(this.shake, 5);
        this.hitstop = 0.06;
      } else {
        this.addParticles(hero.x + hero.facing * 40, hero.y - 24, 5, hero.palette.eye, 120);
        this.hitstop = 0.025;
      }
      this.burstCharge(hero, hits.length > 0 ? 5 : 2);
    }
    this.emitHud();
  }

  jump(): void {
    const hero = this.activeHero();
    if (!hero || !hero.alive || this.state !== 'fighting') return;
    if (!hero.grounded) return;
    hero.grounded = false;
    hero.vy = -560;
    hero.groundY = hero.y;
    this.addParticles(hero.x, hero.y, 5, '#cfd6e8', 110);
    this.emitHud();
  }

  dodge(): void {
    const hero = this.activeHero();
    if (!hero || !hero.alive || this.state !== 'fighting') return;
    if (this.dodgeCd > 0) return;
    this.dodgeCd = 2.2;
    this.invuln = 0.3;
    let dx = this.joy.x;
    let dy = this.joy.y;
    if (Math.hypot(dx, dy) < 0.2) {
      dx = hero.facing;
      dy = 0;
    }
    const len = Math.hypot(dx, dy) || 1;
    hero.x = Math.max(150, Math.min(900, hero.x + (dx / len) * 140));
    hero.y = Math.max(LANE_Y - 46, Math.min(LANE_Y + 84, hero.y + (dy / len) * 70));
    this.addParticles(hero.x, hero.y - 20, 12, '#9fe8ff', 200);

    // Parry perfecto: enemigos cuerpo a cuerpo muy cerca quedan aturdidos.
    const nearby = this.enemies.filter(
      (e) => !e.dead && Math.hypot(e.x - hero.x, e.y - hero.y) < 78
    );
    if (nearby.length > 0) {
      for (const e of nearby) e.stun = Math.max(e.stun, 1.1);
      this.opts.onEvent({ type: 'toast', text: '¡PARRY PERFECTO!' });
      this.ring(hero.x, hero.y - 20, 90, '#ffe9a8');
    }
    this.emitHud();
  }

  skill(index: 0 | 1): void {
    const hero = this.activeHero();
    if (!hero || !hero.alive || this.state !== 'fighting') return;
    if (index === 0) {
      if (hero.cooldowns.skill1 > 0) return;
      hero.cooldowns.skill1 = 6 * hero.cdMult;
      const el = hero.def.elements[0];
      const cx = hero.x + hero.facing * 70;
      const cy = hero.y - 16;
      const radius = 120;
      this.ring(cx, cy, radius, ELEMENTS[el].color);
      this.addParticles(cx, cy, 18, ELEMENTS[el].color, 240);
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - cx, e.y - cy) < radius + e.size) {
          this.damageEnemy(e, hero.atk * 2.2 * hero.buffMult, el, hero);
          this.applyElement(e, el);
        }
      }
      this.shake = Math.max(this.shake, 6);
    } else {
      if (hero.cooldowns.skill2 > 0) return;
      hero.cooldowns.skill2 = 12 * hero.cdMult;
      for (const h of this.heroes) {
        if (!h.alive) continue;
        h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.2);
        h.buffTime = 6;
        h.buffMult = 1.4;
      }
      this.ring(hero.x, hero.y - 20, 110, '#7dff8a');
      this.opts.onEvent({ type: 'toast', text: '¡Bendición del escuadrón!' });
    }
    this.emitHud();
  }

  burst(): void {
    const hero = this.activeHero();
    if (!hero || !hero.alive || this.state !== 'fighting') return;
    if (hero.burstCharge < 100) return;
    hero.burstCharge = 0;
    const def = hero.def.burst;
    const power = def.power * (1 + hero.atk / 160) * hero.buffMult;
    const el = hero.def.elements[0];
    const color = ELEMENTS[el].color;
    this.shake = 14;
    this.opts.onEvent({ type: 'toast', text: `¡${def.name}!` });

    switch (def.kind) {
      case 'barrage': {
        const targets = this.enemies.filter((e) => !e.dead).slice(0, 10);
        const n = Math.max(6, targets.length);
        for (let i = 0; i < n; i++) {
          const t = targets[i % Math.max(1, targets.length)];
          const tx = t ? t.x : hero.x + hero.facing * (120 + i * 30);
          const ty = t ? t.y - 20 : hero.y - 30;
          const ang = Math.atan2(ty - (hero.y - 30), tx - hero.x);
          this.spawnProjectile(
            hero.x, hero.y - 30,
            Math.cos(ang) * 760, Math.sin(ang) * 760,
            power / Math.max(4, n * 0.55), el, color, 6, 'hero', 1
          );
        }
        this.addParticles(hero.x, hero.y - 30, 26, color, 320);
        break;
      }
      case 'aoe': {
        const center = this.densestPoint(220) ?? { x: hero.x + hero.facing * 140, y: hero.y };
        this.zones.push({ x: center.x, y: center.y, r: def.radius ?? 200, time: 1.2, dps: power / 1.2, color });
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.x - center.x, e.y - center.y) < (def.radius ?? 200) + e.size) {
            this.damageEnemy(e, power, el, hero);
            e.x += 40;
          }
        }
        this.ring(center.x, center.y, def.radius ?? 200, color);
        this.addParticles(center.x, center.y, 30, color, 340);
        break;
      }
      case 'stun': {
        const radius = def.radius ?? 160;
        this.ring(hero.x, hero.y - 20, radius, color);
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.x - hero.x, e.y - hero.y) < radius + e.size) {
            this.damageEnemy(e, power, el, hero);
            e.stun = Math.max(e.stun, 2);
          }
        }
        this.addParticles(hero.x, hero.y - 20, 24, color, 300);
        break;
      }
      case 'summon': {
        for (let i = 0; i < 3; i++) {
          this.summons.push({
            x: hero.x + (i - 1) * 46,
            y: hero.y - 10,
            life: 12, maxLife: 12,
            damage: power / 3,
            attackCd: 0.4 + i * 0.2,
            color,
            element: el,
            owner: hero.def.id,
          });
        }
        this.addParticles(hero.x, hero.y - 20, 18, color, 220);
        break;
      }
      case 'dash': {
        const from = hero.x;
        const to = Math.max(150, Math.min(900, hero.x + hero.facing * 190));
        this.ring(to, hero.y - 20, def.radius ?? 130, color);
        for (const e of this.enemies) {
          if (e.dead) continue;
          const between = e.x > Math.min(from, to) - 40 && e.x < Math.max(from, to) + 40;
          if (between && Math.abs(e.y - hero.y) < 90) {
            this.damageEnemy(e, power, el, hero);
            e.x += hero.facing * 30;
          }
        }
        hero.x = to;
        this.invuln = Math.max(this.invuln, 0.5);
        this.addParticles(hero.x, hero.y - 20, 22, color, 300);
        break;
      }
      case 'dot': {
        const radius = def.radius ?? 200;
        this.zones.push({ x: hero.x + hero.facing * 130, y: hero.y - 10, r: radius, time: 6, dps: power / 6, color });
        this.ring(hero.x + hero.facing * 130, hero.y - 10, radius, color);
        break;
      }
      case 'heal': {
        for (const h of this.heroes) {
          if (!h.alive) continue;
          h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.35);
          this.addParticles(h.x, h.y - 30, 10, '#7dff8a', 140);
        }
        break;
      }
      case 'buff': {
        for (const h of this.heroes) {
          h.buffTime = 8;
          h.buffMult = 1.5;
        }
        break;
      }
    }
    this.emitHud();
  }

  switchHero(index: number): void {
    if (index === this.active) return;
    if (index < 0 || index >= this.heroes.length) return;
    const target = this.heroes[index];
    if (!target.alive) {
      this.opts.onEvent({ type: 'toast', text: `${target.def.name} está caído` });
      return;
    }
    this.active = index;
    this.combo = 0;
    this.addParticles(target.x, target.y - 24, 14, target.palette.eye, 200);
    this.emitHud();
  }

  adminKillWave(): void {
    if (!this.opts.isAdmin) return;
    for (const e of this.enemies) {
      if (!e.dead) {
        e.hp = 0;
        e.dead = true;
        this.addParticles(e.x, e.y - 20, 10, '#ffe9a8', 200);
      }
    }
    this.spawnQueue = [];
    this.opts.onEvent({ type: 'toast', text: 'Oleada eliminada (Admin)' });
  }

  // ------------------------------------------------------------------ update
  private update(rawDt: number): void {
    if (this.hitstop > 0) {
      this.hitstop -= rawDt;
      return;
    }
    const dt = rawDt;
    this.time += dt;
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer <= 0) this.combo = 0;
    this.shake = Math.max(0, this.shake - dt * 40);

    if (this.state === 'fighting') {
      this.updateHeroes(dt);
      this.updateEnemies(dt);
      this.updateSummons(dt);
      this.updateZones(dt);
      this.updateSpawns(dt);
      this.checkWave();
    }

    this.updateProjectiles(dt);
    this.updateParticles(dt);

    for (const h of this.heroes) {
      h.anim += dt;
      h.attackAnim = Math.max(0, h.attackAnim - dt * 4.5);
      h.hitAnim = Math.max(0, h.hitAnim - dt);
      h.flash = Math.max(0, h.flash - dt * 5);
      h.cooldowns.attack = Math.max(0, h.cooldowns.attack - dt);
      h.cooldowns.skill1 = Math.max(0, h.cooldowns.skill1 - dt);
      h.cooldowns.skill2 = Math.max(0, h.cooldowns.skill2 - dt);
      if (h.buffTime > 0) {
        h.buffTime -= dt;
        if (h.buffTime <= 0) h.buffMult = 1;
      }
      if (!h.alive) {
        h.respawn -= dt;
        if (h.respawn <= 0) this.respawnHero(h);
      }
      h.burstCharge = Math.min(100, h.burstCharge + dt * 1.6 * h.burstGain);
    }

    for (const e of this.enemies) {
      e.hitFlash = Math.max(0, e.hitFlash - dt * 4);
      e.attackAnim = Math.max(0, e.attackAnim - dt * 3);
    }

    this.hudTimer += dt;
    if (this.hudTimer > 0.12) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private updateHeroes(dt: number): void {
    const active = this.activeHero();
    if (active && active.alive) {
      const len = Math.hypot(this.joy.x, this.joy.y);
      if (len > 0.12) {
        const nx = this.joy.x / Math.max(1, len);
        const ny = this.joy.y / Math.max(1, len);
        active.x += nx * active.speed * dt;
        if (active.grounded) {
          active.y += ny * active.speed * 0.5 * dt;
          active.y = Math.max(LANE_Y - 46, Math.min(LANE_Y + 84, active.y));
          active.groundY = active.y;
        }
        active.vx = nx * active.speed;
        if (Math.abs(nx) > 0.15) active.facing = nx > 0 ? 1 : -1;
      } else {
        active.vx *= 0.8;
      }
      if (!active.grounded) {
        active.vy += GRAVITY * dt;
        active.y += active.vy * dt;
        if (active.vy > 0 && active.y >= active.groundY) {
          active.y = active.groundY;
          active.grounded = true;
          active.vy = 0;
          this.addParticles(active.x, active.y, 6, '#cfd6e8', 130);
        }
      }
      active.x = Math.max(140, Math.min(this.mapW - 50, active.x));
      this.camX = Math.max(0, Math.min(this.mapW - WORLD_W, active.x - WORLD_W * 0.42));
    }

    for (let i = 0; i < this.heroes.length; i++) {
      if (i === this.active) continue;
      const hero = this.heroes[i];
      if (!hero.alive) continue;
      this.updateAlly(hero, dt);
    }
  }

  private updateAlly(hero: HeroRuntime, dt: number): void {
    const target = this.nearestEnemy(hero.x, hero.y, 520);
    const leaderX = this.activeHero()?.x ?? 420;
    const homeX = Math.max(160, leaderX - 90 - hero.nodeIndex * 52);
    const isRanged = hero.range > 170;

    if (!target) {
      const dx = homeX - hero.x;
      if (Math.abs(dx) > 6) {
        hero.x += Math.sign(dx) * Math.min(Math.abs(dx), hero.speed * 0.55 * dt);
        hero.vx = Math.sign(dx) * hero.speed * 0.5;
        hero.facing = dx > 0 ? 1 : -1;
      } else {
        hero.vx *= 0.8;
      }
      return;
    }

    const dist = Math.hypot(target.x - hero.x, target.y - hero.y);
    const desired = isRanged ? hero.range * 0.72 : hero.range * 0.55;
    if (dist > desired) {
      const dx = target.x - hero.x;
      const dy = target.y - hero.y;
      const d = Math.hypot(dx, dy) || 1;
      const step = Math.min(hero.speed * 0.7 * dt, dist - desired);
      hero.x += (dx / d) * step;
      hero.y += (dy / d) * step * 0.5;
      hero.facing = dx > 0 ? 1 : -1;
      hero.vx = (dx / d) * hero.speed;
    } else {
      hero.vx *= 0.85;
    }
    hero.x = Math.max(150, Math.min(this.mapW - 50, hero.x));
    hero.y = Math.max(LANE_Y - 40, Math.min(LANE_Y + 80, hero.y));

    if (dist <= hero.range + target.size && hero.cooldowns.attack <= 0) {
      hero.cooldowns.attack = 1 / Math.max(0.4, hero.atkSpeed);
      hero.attackAnim = 1;
      if (isRanged) {
        const ang = Math.atan2(target.y - (hero.y - 26), target.x - hero.x);
        this.spawnProjectile(
          hero.x, hero.y - 26,
          Math.cos(ang) * 600, Math.sin(ang) * 600,
          hero.atk * hero.buffMult, hero.def.elements[0], hero.palette.eye, 4, 'hero', 0
        );
      } else {
        this.damageEnemy(target, hero.atk * hero.buffMult, hero.def.elements[0], hero);
        this.addParticles(target.x, target.y - 20, 4, hero.palette.eye, 120);
      }
      this.burstCharge(hero, 2);
    }

  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.stun > 0) {
        e.stun -= dt;
        continue;
      }
      if (e.slow > 0) e.slow -= dt;
      if (e.dot) {
        e.dot.time -= dt;
        this.damageEnemy(e, e.dot.dps * dt, 'poison', null, true);
        if (e.dot.time <= 0) e.dot = null;
        if (e.dead) continue;
      }
      const speed = e.speed * (e.slow > 0 ? 0.5 : 1);
      const targetHero = this.nearestHero(e.x, e.y, 300);
      const target = targetHero ?? null;

      if (target && target.alive) {
        const dx = target.x - e.x;
        const dy = target.y - e.y;
        const dist = Math.hypot(dx, dy);
        e.facing = dx > 0 ? 1 : -1;
        if (e.defId === 'caster') {
          if (dist > 230) {
            e.x += (dx / (dist || 1)) * speed * dt;
          } else if (e.attackCd <= 0) {
            e.attackCd = 2.2;
            e.attackAnim = 1;
            const ang = Math.atan2(target.y - 20 - e.y, target.x - e.x);
            this.spawnProjectile(e.x, e.y - 20, Math.cos(ang) * 330, Math.sin(ang) * 330, e.atk, e.element, e.color, 5, 'enemy', 0);
          }
        } else {
          const reach = e.range + (e.boss ? 16 : 0);
          if (dist > reach) {
            e.x += (dx / (dist || 1)) * speed * dt;
            e.y += (dy / (dist || 1)) * speed * 0.35 * dt;
          } else if (e.attackCd <= 0) {
            e.attackCd = e.boss ? 1.5 : 1.15;
            e.attackAnim = 1;
            this.damageHero(target, e.atk);
            this.addParticles(target.x, target.y - 26, 5, '#ff6b8a', 140);
          }
        }
      } else {
        // Avanza hacia el núcleo
        const distCore = e.x - (CORE_X + 55);
        if (distCore > 8) {
          e.x -= speed * dt;
          e.facing = -1;
        } else {
          e.facing = -1;
          if (e.attackCd <= 0) {
            e.attackCd = e.boss ? 1.6 : 1.2;
            e.attackAnim = 1;
            if (!this.opts.invincible) {
              this.coreHp = Math.max(0, this.coreHp - e.atk * 1.9);
              this.shake = Math.max(this.shake, e.boss ? 10 : 4);
              this.addParticles(CORE_X + 30, LANE_Y - 10, 8, '#ff5a8a', 180);
            }
            if (this.coreHp <= 0 && !this.defeatSent) {
              this.defeatSent = true;
              this.state = 'defeat';
              this.opts.onEvent({ type: 'defeat' });
            }
          }
        }
      }
      e.attackCd = Math.max(0, e.attackCd - dt);
    }
    this.enemies = this.enemies.filter((e) => !e.dead || e.hitFlash > 0);
  }

  private updateSpawns(dt: number): void {
    this.spawnClock += dt;
    while (this.spawnQueue.length && this.spawnQueue[0].at <= this.spawnClock) {
      const next = this.spawnQueue.shift();
      if (!next) break;
      if (this.enemies.filter((e) => !e.dead).length < 26) {
        const progress = (this.wave - 1) / Math.max(1, this.totalWaves - 1);
        const frontX = 520 + progress * (this.mapW - 780);
        const x = next.boss
          ? this.mapW - 230
          : Math.random() < 0.3
            ? this.mapW + 30 + Math.random() * 60
            : frontX + Math.random() * 260;
        this.spawnEnemy(next.defId, next.boss, x);
      }
    }
  }

  private updateSummons(dt: number): void {
    for (const s of this.summons) {
      s.life -= dt;
      s.attackCd -= dt;
      if (s.life <= 0) continue;
      const target = this.nearestEnemy(s.x, s.y, 170);
      if (target && s.attackCd <= 0) {
        s.attackCd = 0.8;
        this.damageEnemy(target, s.damage, s.element, null, true);
        this.addParticles(target.x, target.y - 16, 3, s.color, 100);
      }
    }
    this.summons = this.summons.filter((s) => s.life > 0);

    // Invocador del escuadrón: espíritu gratuito periódico.
    this.summonTimer += dt;
    if (this.summonTimer > 6) {
      this.summonTimer = 0;
      const summoner = this.heroes.find((h) => h.alive && h.def.role === 'summoner');
      if (summoner && this.summons.length < 4) {
        this.summons.push({
          x: summoner.x + 40, y: summoner.y - 6, life: 10, maxLife: 10,
          damage: summoner.atk * 0.9, attackCd: 0.3,
          color: summoner.palette.eye, element: summoner.def.elements[0], owner: summoner.def.id,
        });
      }
    }
  }

  private updateZones(dt: number): void {
    for (const z of this.zones) {
      z.time -= dt;
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - z.x, e.y - z.y) < z.r + e.size) {
          this.damageEnemy(e, z.dps * dt, 'poison', null, true);
        }
      }
    }
    this.zones = this.zones.filter((z) => z.time > 0);
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 7) p.trail.shift();
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.owner === 'hero') {
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.x - p.x, e.y - 20 - p.y) < e.size + p.radius) {
            this.damageEnemy(e, p.damage, p.element, null);
            this.addParticles(p.x, p.y, 4, p.color, 140);
            p.life = 0;
            break;
          }
        }
      } else {
        for (const h of this.heroes) {
          if (!h.alive) continue;
          if (Math.hypot(h.x - p.x, h.y - 30 - p.y) < 26 + p.radius) {
            this.damageHero(h, p.damage);
            this.addParticles(p.x, p.y, 4, p.color, 120);
            p.life = 0;
            break;
          }
        }
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0 && p.x > -60 && p.x < WORLD_W + 80);
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 0.98;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
  }

  private checkWave(): void {
    if (this.state !== 'fighting') return;
    if (this.spawnQueue.length > 0) return;
    if (this.enemies.some((e) => !e.dead)) return;

    if (this.wave < this.totalWaves) {
      this.state = 'upgrade';
      this.upgradeChoices = this.rollUpgrades();
      this.opts.onEvent({
        type: 'upgrade',
        choices: this.upgradeChoices,
        wave: this.wave,
        totalWaves: this.totalWaves,
        activeHero: this.activeHero()?.def.name ?? '',
      });
    } else if (!this.victorySent) {
      this.victorySent = true;
      this.state = 'victory';
      this.opts.onEvent({ type: 'victory', coreRatio: this.coreHp / this.coreMax, wavesCleared: this.wave });
    }
  }

  chooseUpgrade(choice: UpgradeChoice): void {
    if (this.state !== 'upgrade') return;
    const hero = this.activeHero();
    if (hero) applyUpgrade(hero, choice);

    // Mejora automática de los aliados según su rol.
    for (const h of this.heroes) {
      if (h === hero || !h.alive) continue;
      h.upgrades.atkPct = (h.upgrades.atkPct ?? 0) + 6;
      h.upgrades.hpPct = (h.upgrades.hpPct ?? 0) + 6;
      recalcHero(h);
      h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.18);
    }
    for (const h of this.heroes) {
      if (h.alive) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.08);
    }

    this.state = 'fighting';
    this.wave += 1;
    this.buildWave(this.wave);
    this.opts.onEvent({ type: 'waveStart', wave: this.wave });
    this.emitHud();
  }

  private rollUpgrades(): UpgradeChoice[] {
    const hero = this.activeHero();
    const pool = [...UPGRADE_POOL];
    const picks: UpgradeChoice[] = [];
    const branches = new Set<string>();
    for (let i = 0; i < 40 && picks.length < 3; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      const choice = pool[idx];
      if (!choice) continue;
      if (picks.some((p) => p.id === choice.id)) continue;
      const key = `node:${choice.id}`;
      const stacks = hero?.upgrades[key] ?? 0;
      if (stacks >= 3) continue;
      if (branches.has(choice.branch) && picks.length < 2) continue;
      branches.add(choice.branch);
      picks.push(choice);
    }
    while (picks.length < 3) {
      const fallback = UPGRADE_POOL[picks.length % UPGRADE_POOL.length];
      if (fallback && !picks.some((p) => p.id === fallback.id)) picks.push(fallback);
      else picks.push(UPGRADE_POOL[picks.length % UPGRADE_POOL.length]);
    }
    return picks;
  }

  // ------------------------------------------------------------------ helpers
  private activeHero(): HeroRuntime | null {
    return this.heroes[this.active] ?? null;
  }

  private buildWave(wave: number): void {
    this.spawnClock = 0;
    this.spawnQueue = [];
    const disaster = this.difficulty.allBosses;
    let budget = (4.5 + this.stage.id * 0.95 + wave * 1.5) * (disaster ? 0.75 : 1);
    const isBossWave = wave === this.totalWaves || wave % 3 === 0;
    const entries: SpawnEntry[] = [];
    let at = 0.8;

    if (isBossWave && !disaster) {
      entries.push({ defId: 'boss', at, boss: true });
      budget -= 5;
      at += 1.2;
    }
    if (disaster) {
      const bosses = Math.max(1, Math.round(budget / 4.5));
      for (let i = 0; i < bosses; i++) {
        entries.push({ defId: 'boss', at, boss: true });
        at += 1.6;
      }
      budget = 0;
    }

    const pool = disaster ? [] : ['imp', 'imp', 'stalker', 'brute', 'caster'];
    while (budget > 0) {
      const defId = pool[Math.floor(Math.random() * pool.length)] ?? 'imp';
      const cost = defId === 'brute' ? 2.6 : defId === 'caster' ? 1.9 : defId === 'stalker' ? 1.4 : 1;
      if (cost > budget + 0.9) break;
      entries.push({ defId, at, boss: false });
      budget -= cost;
      at += 0.65 + Math.random() * 0.45;
    }
    if (!disaster && entries.length === 0) {
      entries.push({ defId: 'imp', at: 1.0, boss: false });
    }
    entries.sort((a, b) => a.at - b.at);
    this.spawnQueue = entries;
  }

  private spawnEnemy(defId: string, boss: boolean, spawnX?: number): void {
    const base = ENEMY_TYPES.find((e) => e.id === defId) ?? ENEMY_TYPES[0];
    const stageScaleHp = 1 + (this.stage.id - 1) * 0.22;
    const stageScaleAtk = 1 + (this.stage.id - 1) * 0.16;
    const waveScale = 1 + (this.wave - 1) * 0.08;
    const isBoss = boss || base.boss;
    const hp = base.hp * stageScaleHp * waveScale * this.difficulty.enemyHp * (isBoss ? 1 : 1);
    const atk = base.atk * stageScaleAtk * this.difficulty.enemyAtk * (isBoss ? 1.1 : 1);
    this.enemies.push({
      id: Math.random() * 1e9,
      defId,
      name: isBoss ? this.stage.boss : base.name,
      hp,
      maxHp: hp,
      atk,
      speed: base.speed * (1 + (this.difficulty.id === 'disaster' ? 0.12 : 0)),
      range: base.range,
      size: isBoss ? base.size * 1.35 : base.size,
      color: base.color,
      element: base.element,
      boss: isBoss,
      flying: base.flying,
      x: spawnX ?? WORLD_W + 30,
      y: LANE_Y + (base.flying ? -58 : Math.random() * 8 - 4),
      facing: -1,
      attackCd: 0.8 + Math.random() * 0.8,
      attackAnim: 0,
      hitFlash: 0,
      slow: 0,
      stun: 0,
      dot: null,
      dead: false,
      reachedCore: false,
      seed: Math.random() * 10,
    });
  }

  private damageEnemy(
    e: EnemyRuntime,
    amount: number,
    element: ElementId,
    source: HeroRuntime | null,
    silent = false
  ): void {
    if (e.dead) return;
    let dmg = amount;
    const advantage = ELEMENT_ADVANTAGE[element];
    if (advantage && advantage === e.element) dmg *= 1.25;
    if (source && Math.random() < source.crit) dmg *= 1.7;
    e.hp -= dmg;
    e.hitFlash = 0.16;
    if (source && source.lifesteal > 0) {
      source.hp = Math.min(source.maxHp, source.hp + dmg * source.lifesteal);
    }
    if (!silent) {
      this.addDamageText(e.x, e.y - (e.boss ? 62 : 44), Math.round(dmg), ELEMENTS[element].color);
    }
    if (e.hp <= 0) {
      e.dead = true;
      this.addParticles(e.x, e.y - 20, e.boss ? 24 : 8, e.color, 220);
      if (e.boss) {
        this.shake = Math.max(this.shake, 8);
        this.opts.onEvent({ type: 'toast', text: `${e.name} destruido` });
      }
      if (source) this.burstCharge(source, e.boss ? 22 : 6);
    }
  }

  private damageHero(hero: HeroRuntime, amount: number): void {
    if (!hero.alive) return;
    if (this.invuln > 0 && hero === this.activeHero()) return;
    if (this.opts.invincible) return;
    hero.hp -= amount;
    hero.flash = 0.18;
    hero.hitAnim = 0.2;
    this.burstCharge(hero, 2);
    if (hero.hp <= 0) {
      hero.hp = 0;
      hero.alive = false;
      hero.respawn = 7;
      this.addParticles(hero.x, hero.y - 20, 16, '#ff6b8a', 200);
      this.opts.onEvent({ type: 'toast', text: `${hero.def.name} ha caído` });
      if (hero === this.activeHero()) {
        const next = this.heroes.findIndex((h) => h.alive);
        if (next >= 0) {
          this.active = next;
          this.opts.onEvent({ type: 'toast', text: `Cambio a ${this.heroes[next].def.name}` });
        }
      }
    }
  }

  private respawnHero(hero: HeroRuntime): void {
    hero.alive = true;
    hero.hp = Math.round(hero.maxHp * 0.4);
    const leaderX = this.activeHero()?.x ?? 420;
    hero.x = Math.max(160, leaderX - 90 - hero.nodeIndex * 52);
    hero.y = LANE_Y + 8;
    hero.groundY = hero.y;
    hero.grounded = true;
    hero.vy = 0;
    hero.burstCharge = 0;
    this.ring(hero.x, hero.y - 20, 50, '#9fe8ff');
  }

  private burstCharge(hero: HeroRuntime, amount: number): void {
    hero.burstCharge = Math.min(100, hero.burstCharge + amount * hero.burstGain);
  }

  private applyElement(e: EnemyRuntime, element: ElementId): void {
    if (element === 'fire' || element === 'poison') {
      e.dot = { dps: 14 + this.stage.id * 1.6, time: 3.5 };
    } else if (element === 'ice') {
      e.slow = 2.6;
    } else if (element === 'lightning' || element === 'earth') {
      e.stun = Math.max(e.stun, 0.9);
    } else if (element === 'wind') {
      e.x += 26;
    }
  }

  private nearestEnemy(x: number, y: number, maxDist: number): EnemyRuntime | null {
    let best: EnemyRuntime | null = null;
    let bestD = maxDist;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private nearestHero(x: number, y: number, maxDist: number): HeroRuntime | null {
    let best: HeroRuntime | null = null;
    let bestD = maxDist;
    for (const h of this.heroes) {
      if (!h.alive) continue;
      const d = Math.hypot(h.x - x, h.y - y);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    }
    return best;
  }

  private densestPoint(radius: number): { x: number; y: number } | null {
    const alive = this.enemies.filter((e) => !e.dead);
    if (alive.length === 0) return null;
    let best = alive[0];
    let bestCount = -1;
    for (const e of alive) {
      const count = alive.filter((o) => Math.hypot(o.x - e.x, o.y - e.y) < radius).length;
      if (count > bestCount) {
        bestCount = count;
        best = e;
      }
    }
    return { x: best.x, y: best.y };
  }

  private spawnProjectile(
    x: number, y: number, vx: number, vy: number,
    damage: number, element: ElementId, color: string,
    radius: number, owner: 'hero' | 'enemy', pierce: number
  ): void {
    this.projectiles.push({
      x, y, vx, vy, damage, element, color, radius, life: 2.2, owner, pierce, trail: [],
    });
  }

  private addParticles(x: number, y: number, count: number, color: string, speed: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 40,
        life: 0.3 + Math.random() * 0.5,
        maxLife: 0.8,
        size: 1.5 + Math.random() * 3,
        color,
        gravity: 260,
        kind: 'spark',
      });
    }
  }

  private addDamageText(x: number, y: number, value: number, color: string): void {
    this.particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 30,
      vy: -80,
      life: 0.7,
      maxLife: 0.7,
      size: 13,
      color,
      gravity: 0,
      kind: 'text',
      text: String(value),
    });
  }

  private ring(x: number, y: number, radius: number, color: string): void {
    this.particles.push({
      x, y, vx: 0, vy: 0, life: 0.4, maxLife: 0.4,
      size: radius, color, gravity: 0, kind: 'ring',
    });
  }

  private emitHud(): void {
    const hero = this.activeHero();
    this.opts.onEvent({
      type: 'hud',
      hud: {
        wave: this.wave,
        totalWaves: this.totalWaves,
        coreHp: Math.max(0, Math.round(this.coreHp)),
        coreMax: this.coreMax,
        enemies: this.enemies.filter((e) => !e.dead).length,
        heroes: this.heroes.map((h) => ({
          id: h.def.id,
          hp: Math.max(0, Math.round(h.hp)),
          maxHp: h.maxHp,
          burst: Math.round(h.burstCharge),
          alive: h.alive,
          level: h.level,
        })),
        active: this.active,
        burstReady: (hero?.burstCharge ?? 0) >= 100,
        attackCd: hero?.cooldowns.attack ?? 0,
        dodgeCd: this.dodgeCd,
        skill1Cd: hero?.cooldowns.skill1 ?? 0,
        skill2Cd: hero?.cooldowns.skill2 ?? 0,
        combo: this.combo,
        isAdmin: this.opts.isAdmin,
        invincible: this.opts.invincible,
        corruption: Math.min(1, this.stage.corruption * 0.7 + ((this.wave - 1) / this.totalWaves) * 0.3),
        paused: this.paused,
      },
    });
  }

  // ------------------------------------------------------------------ render
  private render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, WORLD_W, WORLD_H);
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.6 : 0;
    const waveRatio = (this.wave - 1) / Math.max(1, this.totalWaves - 1);
    const camX = this.camX;
    drawBackground(ctx, this.stage, waveRatio, this.time, shakeX, shakeY, camX, this.mapW);

    // Mundo (se desplaza con la camara, estilo side-scroller)
    ctx.save();
    ctx.translate(-camX + shakeX, shakeY);

    // Zonas de daño
    for (const z of this.zones) {
      ctx.save();
      const g = ctx.createRadialGradient(z.x, z.y, 4, z.x, z.y, z.r);
      g.addColorStop(0, `${z.color}aa`);
      g.addColorStop(0.7, `${z.color}33`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.r, z.r * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawCore(ctx, this.coreHp / this.coreMax, this.time, this.opts.invincible);

    // Indicador de avance del mapa
    const gateX = Math.min(this.mapW - 40, 520 + ((this.wave - 1) / Math.max(1, this.totalWaves - 1)) * (this.mapW - 780));
    ctx.strokeStyle = 'rgba(255,209,102,0.18)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(gateX, LANE_Y - 120);
    ctx.lineTo(gateX, WORLD_H - 10);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,209,102,0.55)';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ZONA ' + this.wave, gateX, LANE_Y - 132);
    ctx.textAlign = 'left';

    for (const s of this.summons) drawSummon(ctx, s, this.time);

    for (let i = 0; i < this.heroes.length; i++) {
      if (i === this.active) continue;
      drawHeroSprite(ctx, this.heroes[i], this.time, false);
    }
    const active = this.activeHero();
    if (active) drawHeroSprite(ctx, active, this.time, true);

    for (const e of this.enemies) {
      if (e.dead) continue;
      drawEnemySprite(ctx, e, this.time);
    }

    for (const p of this.projectiles) {
      drawProjectileSprite(ctx, p);
    }

    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === 'text') {
        ctx.font = `bold ${p.size}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 3;
        ctx.strokeText(p.text ?? '', p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text ?? '', p.x, p.y);
      } else if (p.kind === 'ring') {
        const progress = 1 - p.life / p.maxLife;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * (1 - progress);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * (0.4 + progress * 0.9), p.size * 0.45 * (0.4 + progress * 0.9), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'slash') {
        const sway = (1 - p.life / p.maxLife);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle ?? 0);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 6 * (1 - sway) + 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, p.size, -1.1 + sway * 0.6, 1.1 + sway * 0.6);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();

    // Flechas de enemigos fuera de pantalla + nucleo
    const markers: Array<{ x: number; y: number; color: string }> = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      markers.push({ x: e.x, y: e.y, color: e.boss ? '#ff3b5c' : '#ff8a5c' });
    }
    if (CORE_X < camX) markers.push({ x: CORE_X, y: LANE_Y - 10, color: '#7de3ff' });
    drawOffscreenMarkers(ctx, markers, camX);

    // Barra de jefe activo
    const boss = this.enemies.find((e) => e.boss && !e.dead);
    if (boss) drawBossBar(ctx, boss.name, Math.max(0, boss.hp / boss.maxHp));

    // Viñeta
    const vignette = ctx.createRadialGradient(WORLD_W / 2, WORLD_H / 2, 200, WORLD_W / 2, WORLD_H / 2, 620);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(6,2,12,0.72)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Indicador de oleada dentro del canvas
    ctx.fillStyle = 'rgba(255,235,250,0.65)';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`OLEADA ${this.wave} / ${this.totalWaves}`, WORLD_W / 2, 26);
    ctx.textAlign = 'left';

    if (this.state === 'victory') {
      this.renderBanner('VICTORIA', '#ffe9a8');
    } else if (this.state === 'defeat') {
      this.renderBanner('EL NÚCLEO HA CAÍDO', '#ff4d6d');
    }
  }

  private renderBanner(text: string, color: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = 'rgba(6,3,12,0.72)';
    ctx.fillRect(0, WORLD_H / 2 - 54, WORLD_W, 108);
    ctx.fillStyle = color;
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.fillText(text, WORLD_W / 2, WORLD_H / 2 + 14);
    ctx.restore();
  }

  getHud(): HudState {
    const hero = this.activeHero();
    return {
      wave: this.wave,
      totalWaves: this.totalWaves,
      coreHp: Math.max(0, Math.round(this.coreHp)),
      coreMax: this.coreMax,
      enemies: this.enemies.filter((e) => !e.dead).length,
      heroes: this.heroes.map((h) => ({
        id: h.def.id, hp: Math.max(0, Math.round(h.hp)), maxHp: h.maxHp,
        burst: Math.round(h.burstCharge), alive: h.alive, level: h.level,
      })),
      active: this.active,
      burstReady: (hero?.burstCharge ?? 0) >= 100,
      attackCd: hero?.cooldowns.attack ?? 0,
      dodgeCd: this.dodgeCd,
      skill1Cd: hero?.cooldowns.skill1 ?? 0,
      skill2Cd: hero?.cooldowns.skill2 ?? 0,
      combo: this.combo,
      isAdmin: this.opts.isAdmin,
      invincible: this.opts.invincible,
      corruption: Math.min(1, this.stage.corruption * 0.7 + ((this.wave - 1) / this.totalWaves) * 0.3),
      paused: this.paused,
    };
  }

  getUpgradeChoices(): UpgradeChoice[] {
    return this.upgradeChoices;
  }
}

export { STAGE_BY_ID, DIFFICULTY_BY_ID };
export type { UpgradeChoice } from './game-types';
