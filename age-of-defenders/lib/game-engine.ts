'use client';

// ---------------------------------------------------------------------------
// Age of Defenders: Demon Souls — Motor de juego (estilo GrandChase).
// Mundo ancho con scroll de cámara, el escuadrón avanza por la fase, los
// aliados siguen al héroe activo y las oleadas emergen de portales hacia el
// núcleo. Incluye Auto Skill / Auto Move, DPS, números de daño y parry.
// ---------------------------------------------------------------------------

import {
  ELEMENT_ADVANTAGE,
  ELEMENTS,
  ENEMY_TYPES,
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
  GROUND_Y,
  PLATFORMS,
  TOP_Y,
  VIEW_H,
  VIEW_W,
  WORLD_W,
  floorYAt,
  hasFloorAt,
  drawBackground,
  drawBossBar,
  drawCore,
  drawDescentCinematic,
  drawEnemySprite,
  drawHeroSprite,
  drawOffscreenPortalMarker,
  drawParticle,
  drawPlatforms,
  drawPortal,
  drawProjectileSprite,
  drawSummon,
  drawWaveBanner,
  heroArtKey,
  lerp,
  loadBodyArt,
  loadEnemyArt,
  loadHeroArt,
  type DescentCine,
} from './game-render';

export type { UpgradeChoice } from './game-types';

export interface HudHero {
  id: string;
  hp: number;
  maxHp: number;
  burst: number;
  alive: boolean;
  level: number;
  skill1Cd: number;
  skill2Cd: number;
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
  time: number;
  damage: number;
  dps: number;
  autoSkill: boolean;
  autoMove: boolean;
  boss: { name: string; hp: number; max: number } | null;
}

export type GameEvent =
  | { type: 'hud'; hud: HudState }
  | { type: 'upgrade'; choices: UpgradeChoice[]; wave: number; totalWaves: number; activeHero: string }
  | { type: 'victory'; coreRatio: number; wavesCleared: number }
  | { type: 'defeat' }
  | { type: 'waveStart'; wave: number }
  | { type: 'toast'; text: string };

export interface EngineOptions {
  stage: StageDef;
  difficulty: DifficultyDef;
  party: HeroDef[];
  palettes: Palette[];
  skinIds?: string[];
  isAdmin: boolean;
  invincible: boolean;
  onEvent: (event: GameEvent) => void;
}

interface SpawnOrder {
  defId: string;
  x: number;
  y: number;
  delay: number;
  name?: string;
}

const DODGE_CD = 1.6;
const DODGE_IFRAME = 0.42;
const PERFECT_PARRY_WINDOW = 0.16;
const RESPAWN_TIME = 16;
const GRAVITY = 1250;
const JUMP_VY = -540;

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private opts: EngineOptions;
  private heroes: HeroRuntime[];
  private arts = new Map<string, HTMLCanvasElement | null>();
  private atkArts = new Map<string, HTMLCanvasElement | null>();
  private enemyArts = new Map<string, HTMLCanvasElement | null>();
  private activeIdx = 0;
  private enemies: EnemyRuntime[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private summons: Summon[] = [];
  private enemySeq = 1;
  private coreHp: number;
  private coreMax: number;
  private waveIdx = 0;
  private waveState: 'banner' | 'fighting' | 'upgrade' | 'done' = 'banner';
  private spawnQueue: SpawnOrder[] = [];
  private portalX = 620;
  private bannerT = 2.2;
  private time = 0;
  private damageTotal = 0;
  private combo = 0;
  private comboT = 0;
  private shake = 0;
  private camX = 0;
  private hitStop = 0;
  private paused = false;
  private autoSkill = false;
  private autoMove = false;
  private joystick: { x: number; y: number; active: boolean } = { x: 0, y: 0, active: false };
  private raf = 0;
  private last = 0;
  private running = false;
  private hudT = 0;
  private ended = false;
  private cine: DescentCine | null = null;

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    this.canvas = canvas;
    this.opts = opts;
    this.canvas.width = VIEW_W;
    this.canvas.height = VIEW_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.ctx = ctx;
    this.coreMax = 2200 + opts.stage.id * 160;
    this.coreHp = this.coreMax;
    this.heroes = opts.party.map((def, i) =>
      makeHero(def, opts.palettes[i] ?? makeFallbackPalette(), CORE_X + 60 + i * 56, GROUND_Y)
    );
    for (let i = 0; i < opts.party.length; i++) {
      const skin = opts.skinIds?.[i] ?? 'base';
      loadHeroArt(opts.party[i].id, skin).then((art) => {
        this.arts.set(heroArtKey(opts.party[i].id, skin), art);
      });
      loadBodyArt(opts.party[i].id, '').then((art) => {
        this.arts.set(`body|${opts.party[i].id}`, art);
      });
      loadBodyArt(opts.party[i].id, '-atk').then((art) => {
        this.atkArts.set(opts.party[i].id, art);
      });
    }
    for (const def of ['imp', 'stalker', 'brute', 'caster', 'boss']) {
      loadEnemyArt(def).then((art) => {
        this.enemyArts.set(def, art);
      });
    }
  }

  // -------------------------------------------------------------- ciclo de vida
  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.render(now / 1000);
      this.emitHud(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    this.pushEvent({ type: 'waveStart', wave: 1 });
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  setPaused(p: boolean): void {
    this.paused = p;
    this.last = performance.now();
  }

  setJoystick(x: number, y: number): void {
    this.joystick.x = x;
    this.joystick.y = y;
    this.joystick.active = x !== 0 || y !== 0;
  }

  setAutoSkill(v: boolean): void {
    this.autoSkill = v;
  }

  setAutoMove(v: boolean): void {
    this.autoMove = v;
  }

  getAutoSkill(): boolean {
    return this.autoSkill;
  }

  getAutoMove(): boolean {
    return this.autoMove;
  }

  // -------------------------------------------------------------- acciones
  attack(): void {
    const hero = this.active();
    if (!hero.alive || hero.cooldowns.attack > 0 || this.blocked()) return;
    this.performAttack(hero, true);
  }

  dodge(): void {
    const hero = this.active();
    if (!hero.alive || this.blocked()) return;
    if (this.dodgeCdValue > 0) return;
    this.dodgeCdValue = DODGE_CD;
    hero.iframe = DODGE_IFRAME;
    hero.dodgeTime = 0;
    hero.flash = 0.4;
    hero.vx = hero.facing * -320;
    this.burstParticles(hero.x, hero.y - 30, 8, '#bfe8ff', 'spark');
  }

  jump(): void {
    const hero = this.active();
    if (!hero.alive || !hero.grounded || this.blocked()) return;
    hero.vy = JUMP_VY;
    hero.grounded = false;
  }

  /** Bajar de una plataforma (atravesándola) */
  dropDown(): void {
    const hero = this.active();
    if (!hero.alive || !hero.grounded || hero.onPlatform < 0 || this.blocked()) return;
    hero.dropTimer = 0.24;
    hero.grounded = false;
    hero.vy = 80;
    this.burstParticles(hero.x, hero.y, 5, '#bfe8ff', 'spark');
  }

  skill(index: 0 | 1): void {
    const hero = this.active();
    if (!hero.alive || this.blocked()) return;
    const cd = hero.cooldowns;
    if (index === 0 && cd.skill1 <= 0) {
      cd.skill1 = 6 * hero.cdMult;
      this.skillNova(hero, 1.1);
    } else if (index === 1 && cd.skill2 <= 0) {
      cd.skill2 = 12 * hero.cdMult;
      this.skillVolley(hero);
    }
  }

  burst(): void {
    const hero = this.active();
    if (!hero.alive || hero.burstCharge < 100 || this.blocked()) return;
    hero.burstCharge = 0;
    this.shake = Math.max(this.shake, 10);
    this.hitStop = 0.12;
    const def = hero.def.burst;
    const el = hero.def.elements[0];
    const color = ELEMENTS[el].color;
    // cinemática estilo Descent Skill (solo el héroe activo)
    this.cine = {
      name: hero.def.name,
      title: def.name,
      color,
      artKey: `body|${hero.def.id}`,
      t: 0,
      dur: 1.9,
      damage: 0,
    };
    let burstDamage = 0;
    const dealBurst = (e: EnemyRuntime, raw: number) => {
      burstDamage += this.damageEnemy(e, raw, el, true);
    };
    this.pushEvent({ type: 'toast', text: def.name.toUpperCase() });
    this.burstParticles(hero.x, hero.y - 40, 26, color, 'spark');
    this.particles.push({
      x: hero.x, y: hero.y - 40, vx: 0, vy: 0, life: 0.7, maxLife: 0.7,
      size: def.radius ? def.radius * 0.4 : 60, color, gravity: 0, kind: 'ring',
    });
    switch (def.kind) {
      case 'aoe':
      case 'dot': {
        const dmg = hero.atk * (def.power / 100);
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.abs(e.x - hero.x) < (def.radius ?? 200) && Math.abs(e.y - hero.y) < 150) {
            dealBurst(e, dmg);
            if (def.kind === 'dot') e.dot = { dps: hero.atk * 0.22, time: 4 };
          }
        }
        this.shake = 14;
        break;
      }
      case 'barrage': {
        for (let i = 0; i < 9; i++) {
          const target = this.nearestEnemy(hero.x, hero.y, 1e9);
          const angle = -0.5 + i * 0.125 + (target ? Math.atan2(target.y - hero.y, target.x - hero.x) : 0);
          this.spawnProjectile(hero, hero.x + Math.cos(angle) * 20, hero.y - 40 + Math.sin(angle) * 20,
            Math.cos(angle) * 520, Math.sin(angle) * 520, hero.atk * (def.power / 900), el, color, 1);
        }
        break;
      }
      case 'heal': {
        for (const h of this.heroes) {
          if (h.alive) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.3);
          this.floatText(h.x, h.y - 60, `+${Math.round(h.maxHp * 0.3)}`, '#7dff8a');
        }
        break;
      }
      case 'summon': {
        for (let i = 0; i < 3; i++) {
          this.summons.push({
            x: hero.x + 40 + i * 34, y: hero.y - 10 - i * 18, life: 12, maxLife: 12,
            damage: hero.atk * (def.power / 100), attackCd: 0.8, color,
            element: el, owner: hero.def.id,
          });
        }
        break;
      }
      case 'buff': {
        for (const h of this.heroes) {
          h.buffTime = 9;
          h.buffMult = 1.5;
        }
        break;
      }
      case 'stun': {
        for (const e of this.enemies) {
          if (!e.dead && Math.abs(e.x - hero.x) < (def.radius ?? 170)) {
            e.stun = Math.max(e.stun, 2.4);
            dealBurst(e, hero.atk * (def.power / 220));
          }
        }
        break;
      }
      case 'dash': {
        const dashRange = 220;
        for (const e of this.enemies) {
          if (e.dead) continue;
          const dx = e.x - hero.x;
          if (dx * hero.facing > 0 && Math.abs(dx) < dashRange && Math.abs(e.y - hero.y) < 140) {
            dealBurst(e, hero.atk * (def.power / 110));
          }
        }
        hero.x = Math.max(CORE_X + 40, Math.min(WORLD_W - 60, hero.x + hero.facing * dashRange));
        hero.flash = 0.5;
        for (let i = 0; i < 8; i++) {
          this.particles.push({
            x: hero.x - hero.facing * i * 26, y: hero.y - 30 - i * 4, vx: 0, vy: 0,
            life: 0.35, maxLife: 0.35, size: 14, color, gravity: 0, kind: 'spark',
          });
        }
        break;
      }
    }
    if (this.cine) this.cine.damage = Math.round(burstDamage);
  }

  switchHero(index: number): void {
    if (index < 0 || index >= this.heroes.length) return;
    const target = this.heroes[index];
    if (!target.alive) return;
    if (index === this.activeIdx) return;
    this.activeIdx = index;
    const hero = this.active();
    hero.flash = 0.5;
    this.burstParticles(hero.x, hero.y - 40, 10, ELEMENTS[hero.def.elements[0]].color, 'spark');
  }

  adminKillWave(): void {
    if (!this.opts.isAdmin) return;
    for (const e of this.enemies) {
      if (!e.dead) {
        e.hp = 0;
        e.dead = true;
        this.burstParticles(e.x, e.y - 24, 14, '#ff4d6d', 'spark');
      }
    }
    this.spawnQueue = [];
  }

  chooseUpgrade(choice: UpgradeChoice): void {
    const hero = this.active();
    applyUpgrade(hero, choice);
    // Los aliados reciben un bonus menor automático.
    for (let i = 0; i < this.heroes.length; i++) {
      const ally = this.heroes[i];
      if (i === this.activeIdx) continue;
      const stat = choice.stat === 'hpPct' ? 'hpPct' : choice.stat === 'atkPct' ? 'atkPct' : 'atkSpeedPct';
      ally.upgrades[stat] = (ally.upgrades[stat] ?? 0) + 4;
      recalcHero(ally);
    }
    this.waveState = 'banner';
    this.bannerT = 1.2;
    this.pushEvent({ type: 'waveStart', wave: this.waveIdx + 1 });
  }

  // -------------------------------------------------------------- helpers
  private active(): HeroRuntime {
    return this.heroes[this.activeIdx];
  }

  private blocked(): boolean {
    return this.paused || this.ended || this.waveState === 'upgrade';
  }

  private pushEvent(event: GameEvent): void {
    this.opts.onEvent(event);
  }

  private floatText(x: number, y: number, text: string, color: string, crit = false): void {
    this.particles.push({
      x, y, vx: (Math.random() - 0.5) * 24, vy: -58 - (crit ? 18 : 0),
      life: 0.85, maxLife: 0.85, size: 1, color, gravity: 120, kind: 'text', text,
      angle: crit ? 1 : 0,
    });
  }

  private burstParticles(x: number, y: number, count: number, color: string, kind: Particle['kind']): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 180;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: 0.5 + Math.random() * 0.4, maxLife: 0.9, size: 2 + Math.random() * 3,
        color, gravity: 260, kind,
      });
    }
  }

  private spawnProjectile(
    owner: HeroRuntime | null,
    x: number, y: number, vx: number, vy: number,
    damage: number, element: ElementId, color: string, pierce: number,
    fromEnemy = false
  ): void {
    this.projectiles.push({
      x, y, vx, vy, damage, element, color,
      radius: fromEnemy ? 7 : 5.5, life: 2.2, owner: fromEnemy ? 'enemy' : 'hero',
      pierce, trail: [],
    });
    void owner;
  }

  private nearestEnemy(x: number, y: number, maxDist: number): EnemyRuntime | null {
    let best: EnemyRuntime | null = null;
    let bestD = maxDist;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, (e.y - y) * 1.6);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private elementMult(attacker: ElementId, target: ElementId): number {
    if (ELEMENT_ADVANTAGE[attacker] === target) return 1.3;
    if (ELEMENT_ADVANTAGE[target] === attacker) return 0.85;
    return 1;
  }

  private damageEnemy(e: EnemyRuntime, raw: number, element: ElementId, allowCrit: boolean): number {
    if (e.dead) return 0;
    const mult = this.elementMult(element, e.element);
    const crit = allowCrit && Math.random() < 0.12;
    const dmg = Math.max(1, Math.round(raw * mult * (crit ? 1.7 : 1)));
    e.hp -= dmg;
    e.hitFlash = 0.12;
    this.damageTotal += dmg;
    this.floatText(e.x + (Math.random() - 0.5) * 16, e.y - 46, String(dmg), crit ? '#ffd166' : '#ffffff', crit);
    if (e.hp <= 0) {
      e.dead = true;
      this.burstParticles(e.x, e.y - 24, 12, e.color, 'spark');
      this.particles.push({
        x: e.x, y: e.y - 20, vx: 0, vy: 0, life: 0.5, maxLife: 0.5, size: e.size,
        color: e.color, gravity: 0, kind: 'ring',
      });
    }
    return dmg;
  }

  private damageHero(h: HeroRuntime, raw: number): void {
    if (h.iframe > 0 || !h.alive || this.opts.invincible) return;
    const dmg = Math.max(1, Math.round(raw));
    h.hp -= dmg;
    h.hitAnim = 0.3;
    this.floatText(h.x, h.y - 70, String(dmg), '#ff4d6d');
    this.shake = Math.max(this.shake, 4);
    if (h.hp <= 0) {
      h.hp = 0;
      h.alive = false;
      h.respawn = RESPAWN_TIME;
      this.burstParticles(h.x, h.y - 30, 16, '#ff4d6d', 'spark');
      if (this.activeIdx === this.heroes.indexOf(h)) {
        const next = this.heroes.findIndex((x) => x.alive);
        if (next >= 0) this.activeIdx = next;
      }
    }
  }

  private damageCore(raw: number): void {
    if (this.opts.invincible) return;
    this.coreHp = Math.max(0, this.coreHp - raw);
    this.shake = Math.max(this.shake, 6);
    this.floatText(CORE_X + 30, GROUND_Y - 110, String(Math.round(raw)), '#ff9a5a');
    if (this.coreHp <= 0 && !this.ended) {
      this.ended = true;
      this.pushEvent({ type: 'defeat' });
    }
  }

  // -------------------------------------------------------------- oleadas
  private buildWave(n: number): void {
    const stage = this.opts.stage;
    const diff = this.opts.difficulty;
    this.portalX = Math.min(640 + (n - 1) * 300, WORLD_W - 300);
    const queue: SpawnOrder[] = [];
    // piso de aparición: suelo o alguna plataforma bajo el punto de spawn
    const pickFloor = (x: number) => {
      const options: number[] = [GROUND_Y];
      for (const p of PLATFORMS) {
        if (x >= p.x + 16 && x <= p.x + p.w - 16) options.push(p.y);
      }
      return options[Math.floor(Math.random() * options.length)];
    };
    const flyY = (x: number) => pickFloor(x) - 110 - Math.random() * 40;

    if (diff.allBosses) {
      const count = 3 + Math.min(3, n);
      for (let i = 0; i < count; i++) {
        const x = this.portalX + 60 + i * 110;
        queue.push({ defId: 'boss', x, y: pickFloor(x), delay: 0.4 + i * 0.9 });
      }
    } else {
      let budget = 5 + n * 2.6 + stage.id * 0.32;
      const pool: Array<{ id: string; cost: number; weight: number }> = [
        { id: 'imp', cost: 1, weight: 10 },
        { id: 'stalker', cost: 1.25, weight: n >= 2 ? 8 : 3 },
        { id: 'caster', cost: 1.7, weight: n >= 2 ? 5 : 1 },
        { id: 'brute', cost: 2.3, weight: n >= 3 || stage.id > 6 ? 6 : 1 },
      ];
      while (budget > 0) {
        const total = pool.reduce((s, p) => s + p.weight, 0);
        let roll = Math.random() * total;
        let chosen = pool[0];
        for (const p of pool) {
          roll -= p.weight;
          if (roll <= 0) {
            chosen = p;
            break;
          }
        }
        const x = this.portalX + 40 + Math.random() * 160;
        const flying = Boolean(ENEMY_TYPES.find((d) => d.id === chosen.id)?.flying);
        queue.push({
          defId: chosen.id,
          x,
          y: flying ? flyY(x) : pickFloor(x),
          delay: Math.random() * 2.4,
        });
        budget -= chosen.cost;
      }
      const isLast = n >= stage.waves;
      if (isLast || stage.id % 6 === 0) {
        const x = this.portalX + 120;
        queue.push({ defId: 'boss', x, y: pickFloor(x), delay: 2.2, name: isLast ? stage.boss : undefined });
      }
    }
    this.spawnQueue = queue.sort((a, b) => a.delay - b.delay);
  }

  private makeEnemy(order: SpawnOrder): void {
    const def = ENEMY_TYPES.find((d) => d.id === order.defId) ?? ENEMY_TYPES[0];
    const diff = this.opts.difficulty;
    const waveMult = 1 + this.waveIdx * 0.14;
    const hp = def.hp * diff.enemyHp * waveMult * (def.boss && diff.allBosses ? 0.55 : 1);
    const e: EnemyRuntime = {
      id: this.enemySeq++,
      defId: def.id,
      name: order.name ?? def.name,
      hp, maxHp: hp,
      atk: def.atk * diff.enemyAtk * waveMult,
      speed: def.speed * (0.9 + Math.random() * 0.25),
      range: def.range,
      size: def.size,
      color: def.color,
      element: def.element,
      boss: def.boss,
      flying: Boolean(def.flying),
      x: order.x,
      y: order.y,
      facing: -1,
      attackCd: 0.6 + Math.random(),
      attackAnim: 0,
      hitFlash: 0,
      slow: 0,
      stun: 0,
      dot: null,
      dead: false,
      reachedCore: false,
      seed: Math.random(),
      vy: 0,
      falling: false,
    };
    this.enemies.push(e);
    this.burstParticles(order.x, order.y - 24, 8, '#b06bff', 'spark');
  }

  // -------------------------------------------------------------- ataques
  private performAttack(hero: HeroRuntime, manual: boolean): void {
    const el = hero.def.elements[0];
    const color = ELEMENTS[el].color;
    const melee = hero.range < 170;
    hero.attackAnim = 0.32;
    hero.cooldowns.attack = 1 / Math.max(0.4, hero.atkSpeed);
    const target = this.nearestEnemy(hero.x, hero.y, hero.range * 1.25);
    if (melee) {
      hero.facing = target ? (target.x >= hero.x ? 1 : -1) : hero.facing;
      const reach = hero.range * 0.9;
      let hitAny = false;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dx = e.x - hero.x;
        const dy = Math.abs(e.y - hero.y);
        if (dx * hero.facing >= -14 && Math.abs(dx) < reach && dy < 64) {
          this.damageEnemy(e, hero.atk * (manual ? 1 : 0.85), el, true);
          hitAny = true;
        }
      }
      this.particles.push({
        x: hero.x + hero.facing * reach * 0.7, y: hero.y - 34,
        vx: 0, vy: 0, life: 0.22, maxLife: 0.22, size: 26,
        color, gravity: 0, kind: 'slash', angle: hero.facing === 1 ? 0 : Math.PI,
      });
      if (hitAny) this.onHeroHitLanded(hero);
    } else {
      hero.facing = target ? (target.x >= hero.x ? 1 : -1) : hero.facing;
      const aim = target
        ? Math.atan2(target.y - 30 - (hero.y - 40), target.x - hero.x)
        : hero.facing === 1 ? 0 : Math.PI;
      this.spawnProjectile(hero, hero.x + hero.facing * 22, hero.y - 42,
        Math.cos(aim) * 560, Math.sin(aim) * 560,
        hero.atk * (manual ? 1 : 0.85), el, color, hero.def.id === 'dhan' ? 2 : 1);
      if (target) this.onHeroHitLanded(hero, true);
    }
  }

  private onHeroHitLanded(hero: HeroRuntime, projectile = false): void {
    hero.burstCharge = Math.min(100, hero.burstCharge + 5 * hero.burstGain);
    this.combo += 1;
    this.comboT = 2;
    if (hero.lifesteal > 0 && !projectile) {
      hero.hp = Math.min(hero.maxHp, hero.hp + hero.atk * hero.lifesteal);
    }
  }

  private skillNova(hero: HeroRuntime, mult: number): void {
    const el = hero.def.elements[0];
    const color = ELEMENTS[el].color;
    this.particles.push({
      x: hero.x, y: hero.y - 34, vx: 0, vy: 0, life: 0.5, maxLife: 0.5,
      size: 90 * mult, color, gravity: 0, kind: 'ring',
    });
    this.burstParticles(hero.x, hero.y - 34, 16, color, 'spark');
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (Math.abs(e.x - hero.x) < 150 * mult && Math.abs(e.y - hero.y) < 110) {
        this.damageEnemy(e, hero.atk * 1.9, el, true);
        if (hero.def.role === 'vanguard') e.slow = 1.6;
      }
    }
    this.shake = Math.max(this.shake, 5);
  }

  private skillVolley(hero: HeroRuntime): void {
    const el = hero.def.elements[0];
    const color = ELEMENTS[el].color;
    const n = hero.def.role === 'artillery' ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const spread = (i - (n - 1) / 2) * 0.14;
      const target = this.nearestEnemy(hero.x, hero.y, 1e9);
      const aim = target
        ? Math.atan2(target.y - 26 - (hero.y - 40), target.x - hero.x) + spread
        : (hero.facing === 1 ? 0 : Math.PI) + spread;
      this.spawnProjectile(hero, hero.x + hero.facing * 20, hero.y - 44,
        Math.cos(aim) * 480, Math.sin(aim) * 480, hero.atk * 0.9, el, color, 1);
    }
  }

  // -------------------------------------------------------------- update
  private update(dt: number): void {
    if (this.paused || this.ended) {
      this.updateParticles(Math.min(dt, 0.016));
      return;
    }
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      dt *= 0.25;
    }
    // cámara lenta durante el arranque de la cinemática de Descent Skill
    if (this.cine) {
      this.cine.t += dt;
      if (this.cine.t >= this.cine.dur) {
        this.cine = null;
      } else if (this.cine.t < 0.5) {
        dt *= 0.18;
      }
    }
    this.time += dt;
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }

    // banner → spawn
    if (this.waveState === 'banner') {
      this.bannerT -= dt;
      if (this.bannerT <= 0) {
        this.waveState = 'fighting';
        this.buildWave(this.waveIdx + 1);
      }
    }
    if (this.waveState === 'fighting') {
      for (const order of [...this.spawnQueue]) {
        order.delay -= dt;
        if (order.delay <= 0) {
          this.makeEnemy(order);
          this.spawnQueue = this.spawnQueue.filter((o) => o !== order);
        }
      }
      const remaining = this.enemies.some((e) => !e.dead) || this.spawnQueue.length > 0;
      if (!remaining) {
        this.waveIdx += 1;
        if (this.waveIdx >= this.opts.stage.waves) {
          this.waveState = 'done';
          this.ended = true;
          this.pushEvent({ type: 'victory', coreRatio: this.coreHp / this.coreMax, wavesCleared: this.waveIdx });
        } else {
          this.waveState = 'upgrade';
          const choices = this.rollUpgrades();
          this.pushEvent({
            type: 'upgrade', choices, wave: this.waveIdx,
            totalWaves: this.opts.stage.waves, activeHero: this.active().def.name,
          });
        }
      }
    }

    this.updateHeroes(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateSummons(dt);
    this.updateParticles(dt);
    this.shake = Math.max(0, this.shake - dt * 26);
  }

  private rollUpgrades(): UpgradeChoice[] {
    const pool = [...UPGRADE_POOL];
    const picks: UpgradeChoice[] = [];
    while (picks.length < 3 && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      picks.push(pool[idx]);
      pool.splice(idx, 1);
    }
    return picks;
  }

  private updateHeroes(dt: number): void {
    const active = this.active();
    for (let i = 0; i < this.heroes.length; i++) {
      const h = this.heroes[i];
      h.anim += dt;
      if (!h.alive) {
        h.respawn -= dt;
        if (h.respawn <= 0) {
          h.alive = true;
          h.hp = h.maxHp;
          h.x = Math.max(CORE_X + 60, active.x - 80);
          h.y = GROUND_Y;
          h.vy = 0;
          h.grounded = true;
          h.onPlatform = -1;
          h.iframe = 1.2;
          this.burstParticles(h.x, h.y - 30, 10, ELEMENTS[h.def.elements[0]].color, 'spark');
        }
        continue;
      }
      // cooldowns
      h.cooldowns.attack = Math.max(0, h.cooldowns.attack - dt);
      h.cooldowns.skill1 = Math.max(0, h.cooldowns.skill1 - dt);
      h.cooldowns.skill2 = Math.max(0, h.cooldowns.skill2 - dt);
      h.iframe = Math.max(0, h.iframe - dt);
      h.flash = Math.max(0, h.flash - dt * 2);
      h.hitAnim = Math.max(0, h.hitAnim - dt);
      h.attackAnim = Math.max(0, h.attackAnim - dt);
      h.buffTime = Math.max(0, h.buffTime - dt);
      if (h.buffTime <= 0) h.buffMult = 1;
      // física de plataformas multi-piso (estilo Grand Chase)
      const prevY = h.y;
      if (!h.grounded) {
        h.vy += GRAVITY * dt;
        h.y += h.vy * dt;
        if (h.vy > 0) {
          for (let pi = -1; pi < PLATFORMS.length; pi++) {
            const top = pi < 0 ? GROUND_Y : PLATFORMS[pi].y;
            const inX = pi < 0 || (h.x >= PLATFORMS[pi].x - 8 && h.x <= PLATFORMS[pi].x + PLATFORMS[pi].w + 8);
            if (!inX) continue;
            if (prevY <= top + 2 && h.y >= top && !(pi >= 0 && h.dropTimer > 0)) {
              h.y = top;
              h.vy = 0;
              h.grounded = true;
              h.onPlatform = pi;
              break;
            }
          }
        }
        if (!h.grounded && h.y > GROUND_Y) {
          h.y = GROUND_Y;
          h.vy = 0;
          h.grounded = true;
          h.onPlatform = -1;
        }
      } else if (h.onPlatform >= 0) {
        const p = PLATFORMS[h.onPlatform];
        if (h.x < p.x - 8 || h.x > p.x + p.w + 8) {
          h.grounded = false;
          h.vy = 40;
          h.onPlatform = -1;
        }
      }
      h.dropTimer = Math.max(0, h.dropTimer - dt);
      h.dodgeTime = h.dodgeTime >= 0 ? h.dodgeTime + dt : -1;

      if (i === this.activeIdx) {
        this.controlActive(h, dt);
      } else {
        this.controlAlly(h, i, dt);
      }
      h.x = Math.max(CORE_X + 34, Math.min(WORLD_W - 40, h.x));
      h.y = Math.max(TOP_Y - 130, Math.min(GROUND_Y, h.y));
      h.groundY = h.y;
    }
    if (this.dodgeCdValue > 0) this.dodgeCdValue -= dt;
  }

  private dodgeCdValue = 0;

  private controlActive(h: HeroRuntime, dt: number): void {
    const speed = h.speed * h.buffMult;
    let jx = this.joystick.x;
    let jy = this.joystick.y;
    const idle = !this.joystick.active && Math.abs(jx) + Math.abs(jy) < 0.05;

    if (idle && this.autoMove) {
      const target = this.nearestEnemy(h.x, h.y, 1e9);
      if (target) {
        const dx = target.x - h.x;
        const dy = target.y - h.y;
        const dist = Math.hypot(dx, dy);
        if (dist > h.range * 0.72) {
          jx = Math.abs(dx) > 18 ? Math.sign(dx) : 0;
        }
        // perseguir entre pisos: saltar si está arriba, bajar si está abajo
        if (dy < -42 && h.grounded && Math.abs(dx) < 160) {
          h.vy = JUMP_VY;
          h.grounded = false;
        } else if (dy > 42 && h.grounded && h.onPlatform >= 0 && Math.abs(dx) < 120) {
          this.dropDown();
        }
        if (dist <= h.range * 1.05 && h.cooldowns.attack <= 0) this.performAttack(h, false);
      } else if (this.waveState === 'fighting' || this.waveState === 'banner') {
        const gx = this.portalX;
        if (h.x < gx - 60) jx = 1;
        else if (h.x > gx + 160) jx = -1;
      }
    }

    if (this.autoSkill) {
      if (h.burstCharge >= 100) this.burst();
      const enemyNear = this.nearestEnemy(h.x, h.y, h.range * 1.6);
      if (enemyNear) {
        if (h.cooldowns.skill1 <= 0) this.skill(0);
        else if (h.cooldowns.skill2 <= 0) this.skill(1);
      }
    }

    // eje vertical del joystick: arriba salta, abajo baja de la plataforma
    if (jy < -0.55 && h.joyLatch !== 1) {
      h.joyLatch = 1;
      if (h.grounded) {
        h.vy = JUMP_VY;
        h.grounded = false;
      }
    } else if (jy > 0.55 && h.joyLatch !== 2) {
      h.joyLatch = 2;
      this.dropDown();
    } else if (Math.abs(jy) < 0.3 && h.joyLatch !== 0) {
      h.joyLatch = 0;
    }

    const nx = Math.abs(jx) > 0.12 ? Math.sign(jx) : 0;
    h.vx = nx * speed;
    h.x += h.vx * dt;
    if (Math.abs(nx) > 0.05) h.facing = nx > 0 ? 1 : -1;
    // rebote de esquiva
    if (h.iframe > DODGE_IFRAME * 0.4) h.x += h.vx * dt * 1.8;
  }

  private controlAlly(h: HeroRuntime, index: number, dt: number): void {
    const active = this.active();
    const followX = Math.max(CORE_X + 50, active.x - 88 - index * 74);
    const dx = followX - h.x;
    const speed = h.speed * 0.92;
    const target = this.nearestEnemy(h.x, h.y, 330);
    let moving = false;
    const climb = (ex: number, ey: number) => {
      if (ey < -42 && h.grounded && Math.abs(ex) < 160) {
        h.vy = JUMP_VY;
        h.grounded = false;
      } else if (ey > 42 && h.grounded && h.onPlatform >= 0 && Math.abs(ex) < 120) {
        this.dropDown();
      }
    };
    if (target && Math.hypot(target.x - h.x, target.y - h.y) < 330) {
      const ex = target.x - h.x;
      const ey = target.y - h.y;
      const dist = Math.hypot(ex, ey);
      if (dist > h.range * 0.85) {
        h.x += Math.sign(ex) * Math.min(speed * dt, Math.abs(ex));
        moving = true;
      }
      climb(ex, ey);
      h.facing = ex >= 0 ? 1 : -1;
      if (dist < h.range * 1.1 && h.cooldowns.attack <= 0) this.performAttack(h, false);
      // burst automático de aliados
      if (h.burstCharge >= 100) {
        h.burstCharge = 0;
        this.burstParticles(h.x, h.y - 40, 18, ELEMENTS[h.def.elements[0]].color, 'spark');
        this.particles.push({
          x: h.x, y: h.y - 36, vx: 0, vy: 0, life: 0.55, maxLife: 0.55,
          size: 70, color: ELEMENTS[h.def.elements[0]].color, gravity: 0, kind: 'ring',
        });
        for (const e of this.enemies) {
          if (!e.dead && Math.abs(e.x - h.x) < 170 && Math.abs(e.y - h.y) < 150) {
            this.damageEnemy(e, h.atk * 2.4, h.def.elements[0], true);
          }
        }
      }
    } else {
      if (Math.abs(dx) > 8) {
        h.x += Math.sign(dx) * Math.min(speed * dt, Math.abs(dx));
        moving = true;
        h.facing = dx >= 0 ? 1 : -1;
      }
      // seguir al héroe activo entre pisos
      const dy2 = active.y - h.y;
      if (Math.abs(dx) < 140) climb(dx, dy2);
    }
    // separación: los aliados no se apilan sobre el héroe activo
    const gap = h.x - active.x;
    if (Math.abs(gap) < 44 && Math.abs(active.y - h.y) < 40) {
      const push = Math.sign(gap) || (index % 2 === 0 ? 1 : -1);
      h.x += push * speed * 0.8 * dt;
      moving = true;
    }
    h.vx = moving ? h.facing * speed * 0.6 : 0;
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.stun = Math.max(0, e.stun - dt);
      e.attackCd = Math.max(0, e.attackCd - dt);
      e.attackAnim = Math.max(0, e.attackAnim - dt);
      if (e.dot) {
        e.dot.time -= dt;
        e.hp -= e.dot.dps * dt;
        if (Math.random() < dt * 3) {
          this.particles.push({
            x: e.x + (Math.random() - 0.5) * 20, y: e.y - 24, vx: 0, vy: -30,
            life: 0.5, maxLife: 0.5, size: 2.4, color: '#7dff6a', gravity: 0, kind: 'spark',
          });
        }
        if (e.dot.time <= 0) e.dot = null;
        if (e.hp <= 0) {
          e.dead = true;
          this.burstParticles(e.x, e.y - 20, 10, '#7dff6a', 'spark');
          continue;
        }
      }
      if (e.stun > 0) continue;

      // objetivo: héroe cercano o núcleo
      let target: HeroRuntime | null = null;
      let bestD = 380;
      for (const h of this.heroes) {
        if (!h.alive) continue;
        const d = Math.hypot(h.x - e.x, (h.y - e.y) * 1.4);
        if (d < bestD) {
          bestD = d;
          target = h;
        }
      }

      const sp = e.speed * (e.slow > 0 ? 0.45 : 1);
      if (e.slow > 0) e.slow -= dt;

      // física vertical: caer entre pisos (los terrestres no saltan)
      if (!e.flying) {
        if (e.falling) {
          e.vy += GRAVITY * dt;
          e.y += e.vy * dt;
          const land = floorYAt(e.x, e.y - e.vy * dt);
          if (land !== null && e.y >= land) {
            e.y = land;
            e.vy = 0;
            e.falling = false;
          }
        } else if (!hasFloorAt(e.x, e.y)) {
          e.falling = true;
          e.vy = 0;
        }
      }

      if (target) {
        const dx = target.x - e.x;
        const dy = target.y - e.y;
        const dist = Math.hypot(dx, dy * 1.2);
        e.facing = dx >= 0 ? 1 : -1;
        const atkRange = e.range + (e.defId === 'boss' ? 10 : 0);
        if (dist > atkRange * 0.9) {
          const step = Math.sign(dx) * Math.min(sp * dt, Math.abs(dx));
          const nextX = e.x + step;
          if (!e.flying && !e.falling && !hasFloorAt(nextX, e.y)) {
            e.x = nextX;
            e.falling = true;
            e.vy = 0;
          } else {
            e.x = nextX;
          }
        } else if (e.attackCd <= 0) {
          e.attackAnim = 0.3;
          e.attackCd = e.defId === 'boss' ? 2 : 1.5;
          if (e.defId === 'caster') {
            const aim = Math.atan2(target.y - 34 - e.y + 24, target.x - e.x);
            this.spawnProjectile(null, e.x, e.y - 26, Math.cos(aim) * 320, Math.sin(aim) * 320,
              e.atk, e.element, ELEMENTS[e.element].color, 0, true);
          } else {
            if (target.dodgeTime >= 0 && target.dodgeTime < PERFECT_PARRY_WINDOW) {
              e.stun = 2.2;
              target.iframe = 0.5;
              this.floatText(target.x, target.y - 84, '¡PARRY!', '#ffd166', true);
              this.pushEvent({ type: 'toast', text: 'Perfect Parry' });
              this.shake = 8;
            } else {
              this.damageHero(target, e.atk);
            }
          }
        }
      } else {
        // marchar hacia el núcleo
        e.facing = -1;
        const step = Math.min(sp * dt, Math.abs(e.x - (CORE_X + 46)));
        const nextX = e.x - step;
        if (!e.flying && !e.falling && !hasFloorAt(nextX, e.y)) {
          e.x = nextX;
          e.falling = true;
          e.vy = 0;
        } else {
          e.x = nextX;
        }
        if (e.x <= CORE_X + 46 && e.attackCd <= 0) {
          e.attackAnim = 0.3;
          e.attackCd = 1.4;
          this.damageCore(e.atk * 0.55);
          this.burstParticles(CORE_X + 10, GROUND_Y - 50, 8, '#ff9a5a', 'spark');
        }
      }
      e.x = Math.max(CORE_X - 10, Math.min(WORLD_W - 20, e.x));
      if (!e.flying) e.y = Math.min(GROUND_Y, e.y);
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      p.life -= dt;
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 6) p.trail.shift();
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.owner === 'hero') {
        for (const e of this.enemies) {
          if (e.dead || p.pierce < 0) continue;
          if (Math.hypot(e.x - p.x, (e.y - 26 - p.y)) < e.size * 0.9 + p.radius) {
            this.damageEnemy(e, p.damage, p.element, true);
            p.pierce -= 1;
            this.burstParticles(p.x, p.y, 4, p.color, 'spark');
            if (p.pierce < 0) p.life = 0;
          }
        }
      } else {
        for (const h of this.heroes) {
          if (!h.alive) continue;
          if (Math.hypot(h.x - p.x, h.y - 40 - p.y) < 26) {
            this.damageHero(h, p.damage);
            p.life = 0;
          }
        }
        if (p.x < CORE_X + 40) {
          this.damageCore(p.damage * 0.8);
          p.life = 0;
        }
      }
      if (p.x < 0 || p.x > WORLD_W || p.y < -40 || p.y > VIEW_H + 40) p.life = 0;
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0);
  }

  private updateSummons(dt: number): void {
    for (const s of this.summons) {
      s.life -= dt;
      s.attackCd -= dt;
      const target = this.nearestEnemy(s.x, s.y, 240);
      if (target && s.attackCd <= 0) {
        s.attackCd = 0.7;
        this.damageEnemy(target, s.damage * 0.4, s.element, false);
        this.burstParticles(target.x, target.y - 30, 3, s.color, 'spark');
      }
      if (target) {
        s.x += Math.sign(target.x - s.x) * Math.min(60 * dt, Math.abs(target.x - s.x));
        s.y += Math.sign(target.y - s.y) * Math.min(40 * dt, Math.abs(target.y - s.y));
      }
    }
    this.summons = this.summons.filter((s) => s.life > 0);
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      if (p.kind === 'text' && p.y > GROUND_Y + 40) p.vy = Math.min(p.vy, 0);
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  // -------------------------------------------------------------- render
  private render(t: number): void {
    const ctx = this.ctx;
    const active = this.active();
    const targetCam = Math.max(0, Math.min(WORLD_W - VIEW_W, active.x - VIEW_W * 0.42));
    this.camX = lerp(this.camX, targetCam, 0.14);
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;

    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    drawBackground(ctx, this.opts.stage, t, this.camX);

    ctx.save();
    ctx.translate(-this.camX + shakeX, shakeY);

    drawPortal(ctx, this.portalX, t, this.waveState === 'fighting' && this.spawnQueue.length > 0);
    drawCore(ctx, this.coreHp / this.coreMax, t, this.opts.invincible);
    drawPlatforms(ctx, this.opts.stage, t);

    // profundidad: orden por Y
    const drawables: Array<{ y: number; draw: () => void }> = [];
    for (let i = 0; i < this.heroes.length; i++) {
      const h = this.heroes[i];
      if (!h.alive) continue;
      const skin = this.opts.skinIds?.[i] ?? 'base';
      const bodyArt = this.arts.get(`body|${h.def.id}`) ?? this.arts.get(heroArtKey(h.def.id, skin)) ?? null;
      const atkArt = this.atkArts.get(h.def.id) ?? null;
      const sortY = h.y + (i === this.activeIdx ? 28 : 0);
      drawables.push({ y: sortY, draw: () => drawHeroSprite(ctx, h, t, bodyArt, atkArt, i === this.activeIdx) });
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      const eArt = this.enemyArts.get(e.defId) ?? null;
      drawables.push({ y: e.y, draw: () => drawEnemySprite(ctx, e, t, eArt) });
    }
    for (const s of this.summons) {
      drawables.push({ y: s.y, draw: () => drawSummon(ctx, s, t) });
    }
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();

    for (const p of this.projectiles) drawProjectileSprite(ctx, p);
    for (const p of this.particles) drawParticle(ctx, p);
    ctx.restore();

    // overlays de pantalla
    const boss = this.enemies.find((e) => e.boss && !e.dead);
    if (boss) drawBossBar(ctx, boss.name, boss.hp, boss.maxHp);
    drawOffscreenPortalMarker(ctx, this.portalX, this.camX, t);
    if (this.waveState === 'banner' && this.bannerT > 0) {
      const alpha = Math.min(1, this.bannerT / 0.4);
      drawWaveBanner(
        ctx,
        `OLEADA ${this.waveIdx + 1}`,
        `${this.opts.stage.name} — ${this.opts.difficulty.name}`,
        alpha
      );
    }
    const coreRatio = this.coreHp / this.coreMax;
    if (coreRatio < 0.3 && !this.ended) {
      ctx.save();
      ctx.globalAlpha = 0.24 + Math.sin(t * 5) * 0.08;
      const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.82);
      g.addColorStop(0, 'rgba(255,40,70,0)');
      g.addColorStop(1, 'rgba(255,40,70,0.85)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.restore();
    }

    // cinemática de Descent Skill por encima de todo
    if (this.cine) {
      const skin = this.opts.skinIds?.[this.activeIdx] ?? 'base';
      const art = this.arts.get(this.cine.artKey)
        ?? this.arts.get(heroArtKey(this.active().def.id, skin))
        ?? null;
      drawDescentCinematic(ctx, this.cine, art);
    }
  }

  private emitHud(dt: number): void {
    this.hudT -= dt;
    if (this.hudT > 0) return;
    this.hudT = 0.1;
    const active = this.active();
    const boss = this.enemies.find((e) => e.boss && !e.dead);
    const hud: HudState = {
      wave: Math.min(this.waveIdx + 1, this.opts.stage.waves),
      totalWaves: this.opts.stage.waves,
      coreHp: Math.round(this.coreHp),
      coreMax: this.coreMax,
      enemies: this.enemies.filter((e) => !e.dead).length + this.spawnQueue.length,
      heroes: this.heroes.map((h) => ({
        id: h.def.id,
        hp: Math.round(h.hp),
        maxHp: h.maxHp,
        burst: Math.round(h.burstCharge),
        alive: h.alive,
        level: h.level,
        skill1Cd: h.cooldowns.skill1,
        skill2Cd: h.cooldowns.skill2,
      })),
      active: this.activeIdx,
      burstReady: active.burstCharge >= 100,
      attackCd: active.cooldowns.attack,
      dodgeCd: Math.max(0, this.dodgeCdValue),
      skill1Cd: active.cooldowns.skill1,
      skill2Cd: active.cooldowns.skill2,
      combo: this.combo,
      isAdmin: this.opts.isAdmin,
      invincible: this.opts.invincible,
      corruption: this.opts.stage.corruption,
      paused: this.paused,
      time: this.time,
      damage: Math.round(this.damageTotal),
      dps: Math.round(this.damageTotal / Math.max(1, this.time)),
      autoSkill: this.autoSkill,
      autoMove: this.autoMove,
      boss: boss ? { name: boss.name, hp: Math.round(boss.hp), max: Math.round(boss.maxHp) } : null,
    };
    this.pushEvent({ type: 'hud', hud });
  }
}

function makeFallbackPalette(): Palette {
  return { hair: '#f4f1ff', eye: '#bfe8ff', outfit: '#3b2a4d', skin: '#f6d7c4' };
}
