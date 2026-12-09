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
import type { HeroRig } from './game-render';
import {
  CORE_X,
  GROUND_Y,
  PLATFORMS,
  TOP_Y,
  VIEW_H,
  VIEW_W,
  WORLD_W,
  floorYAt,
  handHeight,
  hasFloorAt,
  drawBackground,
  drawBossBar,
  drawCore,
  drawDescentCinematic,
  drawEnemySprite,
  drawHeroGhost,
  drawHeroSprite,
  drawOffscreenPortalMarker,
  drawParticle,
  drawPlatforms,
  drawPortal,
  drawProjectileSprite,
  drawSummon,
  drawWaveBanner,
  drawZone,
  heroArtKey,
  lerp,
  loadBodyArt,
  loadEnemyArt,
  loadFaceArt,
  loadHeroRig,
  loadHeroArt,
  loadOfficialArt,
  type DescentCine,
  type GhostAfterimage,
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

/** Zona persistente en el suelo (miasma, muro ígneo, sello, vórtice) */
interface Zone {
  x: number;
  y: number;
  r: number;
  /** Daño por segundo */
  dps: number;
  time: number;
  color: string;
  element: ElementId;
  /** Ralentización dentro de la zona */
  slow?: number;
  /** Fuerza de atracción hacia el centro (vórtice/singularidad) */
  pull?: number;
  tick: number;
}

const DODGE_CD = 0.95; // dash más disponible para encadenar movimiento
const DODGE_IFRAME = 0.34;
const PERFECT_PARRY_WINDOW = 0.16;
const RESPAWN_TIME = 16;
const GRAVITY_UP = 1500; // subida firme
const GRAVITY_DOWN = 2350; // caída más rápida que la subida (salto con peso)
const MAX_FALL = 940;
const JUMP_VY = -600;
const JUMP_SQUAT = 0.07; // anticipación al despegar (se agacha antes de saltar)
const DASH_T = 0.18; // dash explosivo y seco
const DASH_V = 760; // impulso inicial del dash
const TAP_WINDOW = 0.26; // doble toque direccional → dash
const ACCEL_GROUND = 7.4; // aceleración con peso al arrancar
const DECEL_GROUND = 15; // frenado seco al soltar la dirección
const ACCEL_AIR = 4.6;

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private opts: EngineOptions;
  private heroes: HeroRuntime[];
  private arts = new Map<string, HTMLCanvasElement | null>();
  private atkArts = new Map<string, HTMLCanvasElement | null>();
  private enemyArts = new Map<string, HTMLCanvasElement | null>();
  /** Primer plano del rostro para el Cut-In del Burst */
  private faces = new Map<string, HTMLCanvasElement | null>();
  /** Imágenes fantasma de la esquiva (ESQ) */
  private ghosts: GhostAfterimage[] = [];
  private ghostT = 0;
  /** Explosión masiva del Burst que se ejecuta al terminar el Cut-In */
  private pendingBurst: (() => void) | null = null;
  private activeIdx = 0;
  private enemies: EnemyRuntime[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private summons: Summon[] = [];
  private zones: Zone[] = [];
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
  /** Acciones diferidas al momento de IMPACTO del ataque (3 fases) */
  private delayed: Array<{ t: number; fn: () => void }> = [];
  /** Temporizador de efectos del dash (fantasmas + estela de viento) */
  private dashFxT = 0;
  /** Rigs articulados por héroe (cabeza/torso/piernas) */
  private rigs = new Map<string, HeroRig>();
  /** Escala del backing store respecto a las coordenadas lógicas 960×540 */
  private viewScale = 1;
  private viewOx = 0;
  private viewOy = 0;

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    this.canvas = canvas;
    this.opts = opts;
    const ctx0 = canvas.getContext('2d');
    if (!ctx0) throw new Error('Canvas 2D no disponible');
    this.ctx = ctx0;
    // Render a resolución real del dispositivo (anti pixelado en móvil)
    this.resize();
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
      // ELenco oficial: sprite principal del juego (ranura de imagen por personaje).
      // Si no existe, el motor usa el arte IA (body) y al final el color elemental.
      loadOfficialArt(opts.party[i].id).then((art) => {
        this.arts.set(`official|${opts.party[i].id}`, art);
      });
      loadFaceArt(opts.party[i].id).then((art) => {
        this.faces.set(opts.party[i].id, art);
      });
      // esqueleto articulado (paper-doll): si existe, anima zancadas y torsión
      loadHeroRig(opts.party[i].id).then((rig) => {
        if (rig) this.rigs.set(opts.party[i].id, rig);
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

  /** Ajusta el backing store al tamaño CSS × DPR (llamar en resize/orientación) */
  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = rect.width || this.canvas.clientWidth || VIEW_W;
    const ch = rect.height || this.canvas.clientHeight || VIEW_H;
    const bw = Math.max(320, Math.round(cw * dpr));
    const bh = Math.max(180, Math.round(ch * dpr));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    const s = Math.min(bw / VIEW_W, bh / VIEW_H);
    this.viewScale = s;
    this.viewOx = (bw - VIEW_W * s) / 2;
    this.viewOy = (bh - VIEW_H * s) / 2;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
  }

  setJoystick(x: number, y: number): void {
    // borde de entrada direccional: alimenta el dash por doble toque
    if (Math.abs(x) > 0.55 && Math.abs(this.joystick.x) <= 0.55) {
      this.tapDir(x > 0 ? 1 : -1);
    }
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
    // dirección: hacia donde apunte el joystick; sin entrada, retroceso evasivo
    const back = !(this.joystick.active && Math.abs(this.joystick.x) > 0.25);
    const dir: 1 | -1 = back ? ((hero.facing * -1) as 1 | -1) : ((Math.sign(this.joystick.x) || hero.facing) as 1 | -1);
    this.startDash(hero, dir, !back);
    this.dodgeCdValue = DODGE_CD;
    hero.iframe = DODGE_IFRAME;
    hero.dodgeTime = 0;
    hero.flash = 0.4;
    this.burstParticles(hero.x, hero.y - 34, 8, '#bfe8ff', 'spark');
  }

  /** DASH explosivo (0.18s, impulso alto y frenado limpio). Cancela ataques. */
  private startDash(hero: HeroRuntime, dir: 1 | -1, flipFacing = true): void {
    hero.dashT = DASH_T;
    hero.dashDir = dir;
    if (flipFacing) hero.facing = dir;
    // cancelación instantánea: dash/salto rompen el ataque y la recuperación
    hero.attackAnim = 0;
    hero.attackDur = 0.01;
    hero.spin = 0;
    hero.castT = Math.min(hero.castT, 0.08);
    hero.jumpSquatT = 0;
  }

  /** Salto con anticipación: agacharse breve y despegar (cancela ataques). */
  private doJump(hero: HeroRuntime, instant = false): void {
    if (!hero.alive || !hero.grounded) return;
    if (instant) {
      hero.vy = JUMP_VY;
      hero.grounded = false;
      return;
    }
    if (hero.jumpSquatT > 0) return;
    hero.jumpSquatT = JUMP_SQUAT;
    hero.attackAnim = 0;
    hero.attackDur = 0.01;
    hero.spin = 0;
    this.burstParticles(hero.x, hero.y - 6, 3, '#bfe8ff', 'spark');
  }

  /** Doble toque en una dirección → dash explosivo (estilo Grand Chase). */
  tapDir(dir: 1 | -1): void {
    const hero = this.active();
    if (!hero.alive || this.blocked() || this.dodgeCdValue > 0) return;
    if (hero.tapDir === dir && this.time - hero.tapT < TAP_WINDOW) {
      hero.tapT = -1;
      this.startDash(hero, dir, true);
      this.dodgeCdValue = DODGE_CD;
      hero.iframe = Math.max(hero.iframe, 0.16);
      hero.flash = 0.35;
      this.burstParticles(hero.x, hero.y - 34, 6, '#bfe8ff', 'spark');
    } else {
      hero.tapDir = dir;
      hero.tapT = this.time;
    }
  }

  /** Destello de Parry perfecto: aturde, recarga Burst y blinda al héroe. */
  private parryFlash(h: HeroRuntime): void {
    h.iframe = Math.max(h.iframe, 0.5);
    h.burstCharge = Math.min(100, h.burstCharge + 35 * h.burstGain);
    h.flash = 0.6;
    this.floatText(h.x, h.y - 84, '¡PARRY!', '#ffd166', true);
    this.pushEvent({ type: 'toast', text: 'Perfect Parry — Burst +35' });
    this.shake = Math.max(this.shake, 9);
    this.particles.push({
      x: h.x, y: h.y - 36, vx: 0, vy: 0, life: 0.5, maxLife: 0.5, size: 26,
      color: '#ffd166', gravity: 0, kind: 'ring',
    });
    this.burstParticles(h.x, h.y - 36, 14, '#ffd166', 'spark');
  }

  jump(): void {
    const hero = this.active();
    if (!hero.alive || !hero.grounded || this.blocked()) return;
    this.doJump(hero);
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
      this.heroSkill(hero, 0);
    } else if (index === 1 && cd.skill2 <= 0) {
      cd.skill2 = 12 * hero.cdMult;
      this.heroSkill(hero, 1);
    }
  }

  burst(): void {
    const hero = this.active();
    if (!hero.alive || hero.burstCharge < 100 || this.blocked()) return;
    hero.burstCharge = 0;
    const def = hero.def.burst;
    const el = hero.def.elements[0];
    const color = ELEMENTS[el].color;
    this.shake = Math.max(this.shake, 8);
    this.hitStop = 0.1;
    // Cut-In cinematográfico de 1.2s: el tiempo del fondo se congela y la
    // explosión elemental masiva estalla AL TERMINAR el primer plano.
    this.cine = {
      name: hero.def.name,
      title: def.title,
      color,
      artKey: `official|${hero.def.id}`,
      t: 0,
      dur: 1.2,
      damage: 0,
    };
    const caster = hero;
    this.pushEvent({ type: 'toast', text: `BURST: ${def.title}` });
    this.burstParticles(hero.x, hero.y - 40, 20, color, 'spark');
    this.pendingBurst = () => {
      if (this.ended || !caster.alive) return;
      // aura resplandeciente persistente 8s: +velocidad y +daño
      caster.auraT = 8;
      caster.flash = 0.6;
      this.shake = 18;
      this.explosionAt(caster.x, caster.y - 42, def.radius ?? 210, color);
      let burstDamage = 0;
      const dealBurst = (e: EnemyRuntime, raw: number) => {
        burstDamage += this.damageEnemy(e, raw, el, true);
      };
      switch (def.kind) {
        case 'aoe':
        case 'dot': {
          const dmg = this.atkOf(caster) * (def.power / 100);
          for (const e of this.enemies) {
            if (e.dead) continue;
            if (Math.abs(e.x - caster.x) < (def.radius ?? 200) && Math.abs(e.y - caster.y) < 150) {
              dealBurst(e, dmg);
              if (def.kind === 'dot') e.dot = { dps: this.atkOf(caster) * 0.22, time: 4 };
            }
          }
          break;
        }
        case 'barrage': {
          for (let i = 0; i < 12; i++) {
            const target = this.nearestEnemy(caster.x, caster.y, 1e9);
            const angle = -0.55 + i * 0.1 + (target ? Math.atan2(target.y - caster.y, target.x - caster.x) : 0);
            this.spawnProjectile(caster, caster.x + Math.cos(angle) * 20, caster.y - 40 + Math.sin(angle) * 20,
              Math.cos(angle) * 560, Math.sin(angle) * 560, this.atkOf(caster) * (def.power / 900), el, color, 1);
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
              x: caster.x + 40 + i * 34, y: caster.y - 10 - i * 18, life: 12, maxLife: 12,
              damage: this.atkOf(caster) * (def.power / 100), attackCd: 0.8, color,
              element: el, owner: caster.def.id,
            });
          }
          break;
        }
        case 'buff': {
          for (const h of this.heroes) {
            h.buffTime = 9;
            h.buffMult = 1.5;
            h.auraT = Math.max(h.auraT, 8);
          }
          break;
        }
        case 'stun': {
          for (const e of this.enemies) {
            if (!e.dead && Math.abs(e.x - caster.x) < (def.radius ?? 170)) {
              e.stun = Math.max(e.stun, 2.4);
              dealBurst(e, this.atkOf(caster) * (def.power / 220));
            }
          }
          break;
        }
        case 'dash': {
          const dashRange = 220;
          for (const e of this.enemies) {
            if (e.dead) continue;
            const dx = e.x - caster.x;
            if (dx * caster.facing > 0 && Math.abs(dx) < dashRange && Math.abs(e.y - caster.y) < 140) {
              dealBurst(e, this.atkOf(caster) * (def.power / 110));
            }
          }
          caster.x = Math.max(CORE_X + 40, Math.min(WORLD_W - 60, caster.x + caster.facing * dashRange));
          caster.flash = 0.5;
          for (let i = 0; i < 8; i++) {
            this.particles.push({
              x: caster.x - caster.facing * i * 26, y: caster.y - 30 - i * 4, vx: 0, vy: 0,
              life: 0.35, maxLife: 0.35, size: 14, color, gravity: 0, kind: 'spark',
            });
          }
          break;
        }
      }
      // número gigante con el daño total del Burst
      if (burstDamage > 0) {
        this.particles.push({
          x: caster.x, y: caster.y - 130, vx: 0, vy: -30, life: 1.1, maxLife: 1.1,
          size: 1, color: '#ffd166', gravity: 60, kind: 'text',
          text: String(Math.round(burstDamage)), angle: 1,
        });
      }
      if (this.cine) this.cine.damage = Math.round(burstDamage);
    };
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
    fromEnemy = false,
    kind: Projectile['kind'] = 'bullet'
  ): Projectile {
    const p: Projectile = {
      x, y, vx, vy, damage, element, color,
      radius: fromEnemy ? 7 : kind === 'ray' ? 4 : 5.5, life: kind === 'grenade' ? 3 : 2.2,
      owner: fromEnemy ? 'enemy' : 'hero', pierce, trail: [], kind,
    };
    this.projectiles.push(p);
    void owner;
    return p;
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
    // el Caballero Herético reduce el daño mientras no esté aturdido
    const shield = e.defId === 'boss_knight' && e.stun <= 0 ? 0.68 : 1;
    const crit = allowCrit && Math.random() < 0.12;
    const dmg = Math.max(1, Math.round(raw * mult * shield * (crit ? 1.7 : 1)));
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
  /** Roster de mini-jefes con IA propia (rota por oleada/fase) */
  private static readonly MINI_BOSSES = ['boss_brute', 'boss_watcher', 'boss_reaper', 'boss_knight'];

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
    const flyY = (x: number) => pickFloor(x) - 130 - Math.random() * 50;
    const bossTypes = GameEngine.MINI_BOSSES;

    if (diff.allBosses) {
      const count = 3 + Math.min(3, n);
      for (let i = 0; i < count; i++) {
        const x = this.portalX + 60 + i * 110;
        // en Desastre todos son jefes: rota entre los 5 tipos
        const defId = i === 0 ? bossTypes[(n - 1) % bossTypes.length] : i % 2 === 0 ? 'boss' : bossTypes[(n + i) % bossTypes.length];
        queue.push({ defId, x, y: pickFloor(x), delay: 0.4 + i * 0.9 });
      }
    } else {
      let budget = 5 + n * 2.6 + stage.id * 0.32;
      const pool: Array<{ id: string; cost: number; weight: number }> = [
        { id: 'imp', cost: 1, weight: 10 },
        { id: 'stalker', cost: 1.25, weight: n >= 2 ? 8 : 3 },
        { id: 'caster', cost: 1.7, weight: n >= 2 ? 5 : 1 },
        { id: 'brute', cost: 2.3, weight: n >= 3 || stage.id > 6 ? 6 : 1 },
      ];
      // élites: desde la oleada 2, siempre hay al menos uno
      const elites = n >= 2 ? 1 + (n >= 5 ? 1 : 0) : 0;
      budget = Math.max(budget - elites * 2, 4);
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
      for (let i = 0; i < elites; i++) {
        const x = this.portalX + 30 + Math.random() * 200;
        queue.push({ defId: 'elite', x, y: pickFloor(x), delay: 1.4 + Math.random() * 1.6 });
      }
      const isLast = n >= stage.waves;
      if (isLast) {
        // JEFE FINAL de la fase
        const x = this.portalX + 120;
        queue.push({ defId: 'boss', x, y: pickFloor(x), delay: 2.2, name: stage.boss });
      } else if (n % 3 === 0) {
        // mini-jefe con IA propia cada 3 oleadas (rota entre 4 tipos)
        const defId = bossTypes[(Math.floor(n / 3) - 1 + stage.id) % bossTypes.length];
        const x = this.portalX + 120;
        queue.push({ defId, x, y: pickFloor(x), delay: 2.2 });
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
      dashT: 0,
      dashCd: 2.5 + Math.random() * 2,
      summonCd: 3.5 + Math.random() * 3,
      teleCd: 3.5 + Math.random() * 2.5,
    };
    this.enemies.push(e);
    this.burstParticles(order.x, order.y - 24, def.boss ? 16 : 8, def.boss ? ELEMENTS[def.element].color : '#b06bff', 'spark');
  }

  // -------------------------------------------------------------- ataques
  /** ATK efectivo (aura del Burst: +30% daño durante 8s) */
  private atkOf(hero: HeroRuntime): number {
    return hero.atk * (hero.auraT > 0 ? 1.3 : 1);
  }

  /** Arquetipo de combate del elenco oficial */
  private archetype(hero: HeroRuntime): 'shooter' | 'thrower' | 'melee' | 'artillery' | 'caster' {
    switch (hero.def.id) {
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

  private aimAt(hero: HeroRuntime, target: EnemyRuntime | null, offY = 42): number {
    return target
      ? Math.atan2(target.y - 28 - (hero.y - offY), target.x - hero.x)
      : hero.facing === 1 ? 0 : Math.PI;
  }

  /** Explosión elemental de área (granadas, naipes, burst) */
  private explosionAt(x: number, y: number, radius: number, color: string): void {
    this.particles.push({
      x, y, vx: 0, vy: 0, life: 0.55, maxLife: 0.55, size: radius * 0.42, color, gravity: 0, kind: 'ring',
    });
    this.particles.push({
      x, y, vx: 0, vy: 0, life: 0.5, maxLife: 0.5, size: radius * 0.3, color, gravity: 0, kind: 'arcane', spin: 4,
    });
    this.burstParticles(x, y, 24, color, 'spark');
    for (let i = 0; i < 6; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * radius, y: y + (Math.random() - 0.5) * 30,
        vx: (Math.random() - 0.5) * 60, vy: -70 - Math.random() * 90,
        life: 0.6 + Math.random() * 0.3, maxLife: 0.9, size: 6 + Math.random() * 8,
        color, gravity: 150, kind: 'smoke',
      });
    }
    this.shake = Math.max(this.shake, 8);
  }

  private performAttack(hero: HeroRuntime, manual: boolean): void {
    const arch = this.archetype(hero);
    const cd = 1 / Math.max(0.4, hero.atkSpeed);
    // duración de la animación en 3 fases: anticipación → impacto → recuperación
    const dur = Math.min(0.42, cd * (arch === 'melee' ? 0.62 : 0.5));
    hero.attackAnim = dur;
    hero.attackT = 0;
    hero.attackDur = dur;
    hero.cooldowns.attack = cd;
    const atk = this.atkOf(hero);
    const dmgMult = manual ? 1 : 0.85;
    const target = this.nearestEnemy(hero.x, hero.y, hero.range * 1.35);
    if (target) hero.facing = target.x >= hero.x ? 1 : -1;
    if (arch === 'melee') hero.attackKind = (hero.attackKind + 1) % 3; // combo encadenable
    const strikeDelay = arch === 'melee' ? dur * 0.32 : arch === 'shooter' ? dur * 0.3 : dur * 0.38;
    this.delayed.push({
      t: strikeDelay,
      fn: () => {
        if (!hero.alive) return;
        switch (arch) {
          case 'shooter':
            this.attackShooter(hero, atk, dmgMult, target);
            break;
          case 'thrower':
            this.attackThrower(hero, atk, dmgMult, target);
            break;
          case 'melee':
            this.attackMelee(hero, atk, dmgMult);
            break;
          case 'artillery':
            this.attackArtillery(hero, atk, dmgMult, target);
            break;
          case 'caster':
            this.attackCaster(hero, atk, dmgMult, target);
            break;
        }
      },
    });
  }

  /** Tiradores (Alise, Dhan, Nova): retroceso por disparo y proyectiles propios */
  private attackShooter(hero: HeroRuntime, atk: number, dmgMult: number, target: EnemyRuntime | null): void {
    const aim = this.aimAt(hero, target);
    const mx = hero.x + hero.facing * 24;
    const my = hero.y - handHeight(hero);
    const id = hero.def.id;
    if (id === 'dhan') {
      // Desert Eagle duales: disparos alternos de fuego, luz y oscuridad
      const cycle: ElementId[] = ['fire', 'light', 'dark'];
      const el = cycle[hero.shotCycle % 3];
      const gunUp = hero.shotCycle % 2 === 0;
      this.spawnProjectile(hero, mx, hero.y - (gunUp ? handHeight(hero) + 12 : handHeight(hero) - 12), Math.cos(aim) * 620, Math.sin(aim) * 620,
        atk * dmgMult, el, ELEMENTS[el].color, 1, false, 'bullet');
      hero.shotCycle += 1;
      hero.recoil = 0.16;
      hero.x -= hero.facing * 5;
      this.particles.push({ x: mx + hero.facing * 8, y: hero.y - (gunUp ? handHeight(hero) + 12 : handHeight(hero) - 12), vx: 0, vy: 0,
        life: 0.12, maxLife: 0.12, size: 11, color: ELEMENTS[el].color, gravity: 0, kind: 'spark' });
    } else if (id === 'nova') {
      // rayos oscuros de alta velocidad que perforan a los demonios
      this.spawnProjectile(hero, mx, my, Math.cos(aim) * 920, Math.sin(aim) * 920,
        atk * dmgMult * 0.78, 'dark', ELEMENTS.dark.color, 3, false, 'ray');
      hero.recoil = 0.2;
      hero.x -= hero.facing * 7;
      this.particles.push({ x: mx + hero.facing * 12, y: my, vx: 0, vy: 0,
        life: 0.14, maxLife: 0.14, size: 13, color: ELEMENTS.dark.color, gravity: 0, kind: 'spark' });
    } else {
      // Alise: ráfagas de proyectiles de fuego (cada 3º disparo es triple)
      const shots = hero.shotCycle % 3 === 2 ? 3 : 1;
      for (let i = 0; i < shots; i++) {
        const spread = (i - (shots - 1) / 2) * 0.09;
        this.spawnProjectile(hero, mx, my, Math.cos(aim + spread) * 610, Math.sin(aim + spread) * 610,
          atk * dmgMult * (shots > 1 ? 0.6 : 1), 'fire', ELEMENTS.fire.color, 1, false, 'bullet');
      }
      hero.shotCycle += 1;
      hero.recoil = 0.16;
      hero.x -= hero.facing * 6;
      this.particles.push({ x: mx + hero.facing * 10, y: my, vx: 0, vy: 0,
        life: 0.12, maxLife: 0.12, size: 12, color: ELEMENTS.fire.color, gravity: 0, kind: 'spark' });
    }
    if (target) this.onHeroHitLanded(hero, true);
  }

  /** Arrojadizos (Aria, Alucia): giro rápido al lanzar */
  private attackThrower(hero: HeroRuntime, atk: number, dmgMult: number, target: EnemyRuntime | null): void {
    const aim = this.aimAt(hero, target, 46);
    const mx = hero.x + hero.facing * 18;
    const my = hero.y - handHeight(hero);
    hero.spin = 0.28;
    if (hero.def.id === 'aria') {
      // abanico de shurikens de hielo que ralentizan
      for (let i = -1; i <= 1; i++) {
        const a = aim + i * 0.17;
        const p = this.spawnProjectile(hero, mx, my, Math.cos(a) * 520, Math.sin(a) * 520,
          atk * dmgMult * 0.58, 'ice', ELEMENTS.ice.color, 1, false, 'shuriken');
        p.slowHit = 1.4;
        p.spinR = 14;
      }
    } else {
      // naipes cargados de fuego y trueno que rebotan y explotan
      const el: ElementId = hero.shotCycle % 2 === 0 ? 'fire' : 'lightning';
      const p = this.spawnProjectile(hero, mx, my, Math.cos(aim) * 470, Math.min(-120, Math.sin(aim) * 470),
        atk * dmgMult * 0.9, el, ELEMENTS[el].color, 1, false, 'card');
      p.grav = 300;
      p.bounce = 1;
      p.explode = 62;
      p.spinR = 17;
      hero.shotCycle += 1;
    }
    if (target) this.onHeroHitLanded(hero, true);
  }

  /** Cuerpo a cuerpo ágil (Erian, Elian, Seres): lunge al atacar */
  private attackMelee(hero: HeroRuntime, atk: number, dmgMult: number): void {
    const id = hero.def.id;
    const el = hero.def.elements[0];
    const color = ELEMENTS[el].color;
    // impulso hacia adelante (lunge / dash de ataque)
    hero.x = Math.max(CORE_X + 34, Math.min(WORLD_W - 40, hero.x + hero.facing * 30));
    const reach = hero.range * 1.1;
    let hitAny = false;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - hero.x;
      const dy = Math.abs(e.y - hero.y);
      if (dx * hero.facing >= -14 && Math.abs(dx) < reach && dy < 66) {
        this.damageEnemy(e, atk * dmgMult, el, true);
        hitAny = true;
        if (id === 'erian') {
          // chispas eléctricas de los puños
          this.burstParticles(e.x, e.y - 30, 5, ELEMENTS.lightning.color, 'spark');
          if (Math.random() < 0.3) e.stun = Math.max(e.stun, 0.5);
        }
      }
    }
    if (id === 'elian') {
      // corte amplio de espada de luz (dos arcos cruzados)
      const slashY = hero.y - Math.round(handHeight(hero) * 0.92);
      for (const tilt of [0, Math.PI]) {
        this.particles.push({
          x: hero.x + hero.facing * reach * 0.62, y: slashY + tilt * 6,
          vx: 0, vy: 0, life: 0.22, maxLife: 0.22, size: 40,
          color: ELEMENTS.light.color, gravity: 0, kind: 'slash',
          angle: (hero.facing === 1 ? 0 : Math.PI) + tilt,
        });
      }
    } else if (id === 'seres') {
      // estocada de lanza: onda de luz u oscuridad alterna
      const waveEl: ElementId = hero.shotCycle % 2 === 0 ? 'light' : 'dark';
      const wave = this.spawnProjectile(hero, hero.x + hero.facing * 30, hero.y - handHeight(hero),
        hero.facing * 430, 0, atk * dmgMult * 0.55, waveEl, ELEMENTS[waveEl].color, 2, false, 'wave');
      void wave;
      hero.shotCycle += 1;
      this.particles.push({
        x: hero.x + hero.facing * reach * 0.7, y: hero.y - handHeight(hero), vx: 0, vy: 0,
        life: 0.2, maxLife: 0.2, size: 22, color, gravity: 0, kind: 'slash', angle: 0,
      });
    } else {
      this.particles.push({
        x: hero.x + hero.facing * reach * 0.7, y: hero.y - Math.round(handHeight(hero) * 0.82), vx: 0, vy: 0,
        life: 0.22, maxLife: 0.22, size: 28, color, gravity: 0, kind: 'slash',
        angle: hero.facing === 1 ? 0 : Math.PI,
      });
    }
    // estela del arma rápida + silueta residual en cada golpe del combo
    this.pushGhost(hero);
    for (let i = 0; i < 2; i++) {
      this.particles.push({
        x: hero.x - hero.facing * (8 + i * 12),
        y: hero.y - Math.round(handHeight(hero)) + 8 - i * 12,
        vx: 0, vy: 0, life: 0.2, maxLife: 0.2, size: 12 + i * 6,
        color: 'rgba(225,232,255,0.5)', gravity: 0, kind: 'slash',
        angle: hero.facing === 1 ? 1.35 : Math.PI - 1.35,
      });
    }
    if (hitAny) this.onHeroHitLanded(hero);
  }

  /** Artillería (Yuri): retroceso fuerte y granadas parabólicas que explotan */
  private attackArtillery(hero: HeroRuntime, atk: number, dmgMult: number, target: EnemyRuntime | null): void {
    const el: ElementId = hero.shotCycle % 2 === 0 ? 'earth' : 'fire';
    const aim = this.aimAt(hero, target, 50);
    const p = this.spawnProjectile(hero, hero.x + hero.facing * 26, hero.y - handHeight(hero),
      Math.cos(aim) * 430, Math.min(-140, Math.sin(aim) * 430 - 60),
      atk * dmgMult, el, ELEMENTS[el].color, 0, false, 'grenade');
    p.grav = 660;
    p.explode = 80;
    p.life = 3;
    hero.shotCycle += 1;
    // retroceso fuerte
    hero.recoil = 0.3;
    hero.x -= hero.facing * 16;
    this.shake = Math.max(this.shake, 3);
    for (let i = 0; i < 4; i++) {
      this.particles.push({
        x: hero.x + hero.facing * 26, y: hero.y - handHeight(hero), vx: -hero.facing * (30 + Math.random() * 50),
        vy: -20 - Math.random() * 40, life: 0.5, maxLife: 0.5, size: 7 + Math.random() * 5,
        color: '#cfd6e8', gravity: -30, kind: 'smoke',
      });
    }
    if (target) this.onHeroHitLanded(hero, true);
  }

  /** Invocadores y grimorios (Lucia, Jauren, Mercireless): levitación al castear */
  private attackCaster(hero: HeroRuntime, atk: number, dmgMult: number, target: EnemyRuntime | null): void {
    const id = hero.def.id;
    // levitación ligera con aura mágica
    hero.castT = 0.55;
    this.particles.push({
      x: hero.x, y: hero.y - 4, vx: 0, vy: 0, life: 0.5, maxLife: 0.5, size: 24,
      color: ELEMENTS[hero.def.elements[0]].color, gravity: 0, kind: 'arcane', spin: 5,
    });
    const aim = this.aimAt(hero, target);
    const mx = hero.x + hero.facing * 20;
    const my = hero.y - handHeight(hero);
    if (id === 'lucia') {
      // rayos de plasma perforantes; cada 3º cast invoca un dron aliado
      const p = this.spawnProjectile(hero, mx, my, Math.cos(aim) * 700, Math.sin(aim) * 700,
        atk * dmgMult * 0.85, 'summon', ELEMENTS.summon.color, 2, false, 'ray');
      void p;
      if (hero.shotCycle % 3 === 1) {
        this.summons.push({
          x: hero.x + hero.facing * 36, y: hero.y - 64, life: 7, maxLife: 7,
          damage: atk * 0.5, attackCd: 0.7, color: ELEMENTS.summon.color,
          element: 'summon', owner: hero.def.id,
        });
        this.burstParticles(mx, my, 8, ELEMENTS.summon.color, 'spark');
      }
    } else if (id === 'jauren') {
      // apertura del grimorio: orbe oscuro que devora
      const p = this.spawnProjectile(hero, mx, my, Math.cos(aim) * 380, Math.sin(aim) * 380,
        atk * dmgMult * 1.05, 'dark', ELEMENTS.dark.color, 1, false, 'orb');
      void p;
      this.burstParticles(mx, my, 6, ELEMENTS.dark.color, 'spark');
    } else {
      // Mercireless: círculos arcanos de veneno, fuego y aire
      const cycle: ElementId[] = ['poison', 'fire', 'wind'];
      const el = cycle[hero.shotCycle % 3];
      const p = this.spawnProjectile(hero, mx, my, Math.cos(aim) * 480, Math.sin(aim) * 480,
        atk * dmgMult * 0.8, el, ELEMENTS[el].color, 1, false, 'orb');
      p.dotHit = atk * 0.24;
      hero.shotCycle += 1;
      this.burstParticles(mx, my, 7, ELEMENTS[el].color, 'spark');
    }
    if (target) this.onHeroHitLanded(hero, true);
  }

  /** Añade una imagen fantasma detrás del héroe (esquiva/impulso) */
  private pushGhost(hero: HeroRuntime): void {
    const art = this.arts.get(`official|${hero.def.id}`)
      ?? this.arts.get(`body|${hero.def.id}`)
      ?? null;
    this.ghosts.push({
      x: hero.x, y: hero.y, facing: hero.facing, t: 0,
      color: ELEMENTS[hero.def.elements[0]].color, art,
    });
  }

  private onHeroHitLanded(hero: HeroRuntime, projectile = false): void {
    hero.burstCharge = Math.min(100, hero.burstCharge + 5 * hero.burstGain);
    this.combo += 1;
    this.comboT = 2;
    if (hero.lifesteal > 0 && !projectile) {
      hero.hp = Math.min(hero.maxHp, hero.hp + hero.atk * hero.lifesteal);
    }
  }

  /**
   * HABILIDADES PROPIAS POR HÉROE (24 en total): cada S1/S2 sale del arma y la
   * magia de su dueño — nada de plantillas compartidas con otro color.
   */
  private heroSkill(h: HeroRuntime, idx: 0 | 1): void {
    const atk = this.atkOf(h);
    const el = h.def.elements[0];
    const color = ELEMENTS[el].color;
    const id = h.def.id;
    const hand = handHeight(h);
    const mx = h.x + h.facing * 22;
    const target = this.nearestEnemy(h.x, h.y, 1e9);
    const aim = target
      ? Math.atan2(target.y - 26 - (h.y - hand), target.x - h.x)
      : (h.facing === 1 ? 0 : Math.PI);
    this.pushEvent({ type: 'toast', text: `${h.def.name} · ${h.def.skills[idx].name}` });
    switch (id) {
      case 'alise':
        if (idx === 0) {
          // Ráfaga del Alba: 6 balas perforantes en abanico cerrado
          for (let i = 0; i < 6; i++) {
            const a = aim + (i - 2.5) * 0.045;
            this.spawnProjectile(h, mx, h.y - hand, Math.cos(a) * 780, Math.sin(a) * 780,
              atk * 0.52, el, color, 2, false, 'bullet');
          }
          h.recoil = 0.2;
          h.attackAnim = 0.32;
          this.burstParticles(mx, h.y - hand, 6, color, 'spark');
        } else {
          // Lluvia Solar: bombardeo en arco sobre toda la zona delantera
          h.castT = 0.45;
          for (let i = 0; i < 10; i++) {
            const tx = h.x + h.facing * (110 + i * 44 + Math.random() * 50);
            const p = this.spawnProjectile(h, h.x, h.y - hand - 16, (tx - h.x) / 1.2,
              -430 - Math.random() * 90, atk * 0.5, el, color, 0, false, 'bullet');
            p.grav = 640;
            p.explode = 48;
            p.life = 2.6;
          }
        }
        break;
      case 'aria':
        if (idx === 0) {
          // Danza Silente: triple embestida cortando por el camino
          for (let step = 0; step < 3; step++) {
            h.x = Math.max(CORE_X + 34, Math.min(WORLD_W - 40, h.x + h.facing * 115));
            this.pushGhost(h);
            for (const e of this.enemies) {
              if (e.dead) continue;
              if (Math.abs(e.x - h.x) < 95 && Math.abs(e.y - h.y) < 72) {
                this.damageEnemy(e, atk * 0.72, el, true);
                e.slow = Math.max(e.slow, 1.6);
                this.particles.push({
                  x: e.x, y: e.y - 30, vx: 0, vy: 0, life: 0.22, maxLife: 0.22, size: 26,
                  color, gravity: 0, kind: 'slash', angle: step * 1.1,
                });
              }
            }
          }
          h.flash = 0.5;
          h.attackAnim = 0.32;
        } else {
          // Prisión Glacial: congela en área + estalactitas
          h.castT = 0.5;
          const cx = target ? target.x : h.x + h.facing * 150;
          this.particles.push({
            x: cx, y: (target ? target.y : h.y) - 20, vx: 0, vy: 0, life: 0.6, maxLife: 0.6,
            size: 110, color, gravity: 0, kind: 'ring',
          });
          for (let i = 0; i < 8; i++) {
            this.particles.push({
              x: cx + (Math.random() - 0.5) * 150, y: (target ? target.y : h.y) - 60,
              vx: 0, vy: 90, life: 0.4, maxLife: 0.4, size: 5 + Math.random() * 5,
              color, gravity: 300, kind: 'spark',
            });
          }
          for (const e of this.enemies) {
            if (e.dead) continue;
            if (Math.abs(e.x - cx) < 130 && Math.abs(e.y - h.y) < 110) {
              e.stun = Math.max(e.stun, 2.4);
              this.damageEnemy(e, atk * 0.9, el, true);
            }
          }
          this.shake = Math.max(this.shake, 4);
        }
        break;
      case 'erian':
        if (idx === 0) {
          // Cometa de Voltaje: embestida eléctrica al enemigo cercano
          const t0 = this.nearestEnemy(h.x, h.y, 300);
          h.flash = 0.5;
          if (t0) {
            h.x = Math.max(CORE_X + 34, t0.x - h.facing * 34);
            this.damageEnemy(t0, atk * 1.5, el, true);
            t0.stun = Math.max(t0.stun, 0.9);
            for (const e of this.enemies) {
              if (e.dead || e === t0) continue;
              if (Math.abs(e.x - t0.x) < 110 && Math.abs(e.y - t0.y) < 70) {
                this.damageEnemy(e, atk * 0.6, el, true);
                e.stun = Math.max(e.stun, 0.5);
              }
            }
          } else {
            h.x = Math.max(CORE_X + 34, Math.min(WORLD_W - 40, h.x + h.facing * 210));
          }
          this.pushGhost(h);
          this.burstParticles(h.x, h.y - 40, 12, color, 'spark');
          h.attackAnim = 0.32;
        } else {
          // Torbellino de Acero: ondas de choque en 360°
          h.spin = 0.45;
          for (const a of [-1.1, -0.55, 0, 0.55, 1.1]) {
            const p = this.spawnProjectile(h, h.x, h.y - hand,
              Math.cos(aim + a) * 440, Math.sin(aim + a) * 440,
              atk * 0.62, el, color, 2, false, 'wave');
            void p;
          }
          this.particles.push({
            x: h.x, y: h.y - 34, vx: 0, vy: 0, life: 0.4, maxLife: 0.4,
            size: 74, color, gravity: 0, kind: 'ring',
          });
          for (const e of this.enemies) {
            if (e.dead) continue;
            if (Math.hypot(e.x - h.x, e.y - h.y) < 120) e.stun = Math.max(e.stun, 0.45);
          }
        }
        break;
      case 'elian':
        if (idx === 0) {
          // Cruz Radiante: dos cruces de luz que cruzan el mapa
          h.attackAnim = 0.34;
          for (const tilt of [-0.16, 0.16]) {
            const p = this.spawnProjectile(h, mx, h.y - hand,
              Math.cos(aim + tilt) * 540, Math.sin(aim + tilt) * 540,
              atk * 0.95, el, color, 6, false, 'wave');
            void p;
          }
          this.burstParticles(mx, h.y - hand, 8, color, 'spark');
        } else {
          // Columnas del Juicio: pilares de luz caen sobre los demonios
          h.castT = 0.5;
          const picks = this.enemies.filter((e) => !e.dead && Math.abs(e.x - h.x) < 520).slice(0, 5);
          const spots = picks.length > 0
            ? picks.map((e) => ({ x: e.x, y: e.y }))
            : [{ x: h.x + h.facing * 160, y: h.y }];
          for (const s of spots) {
            this.particles.push({
              x: s.x, y: s.y - 110, vx: 0, vy: 460, life: 0.28, maxLife: 0.28, size: 34,
              color: ELEMENTS.light.color, gravity: 0, kind: 'slash', angle: Math.PI / 2,
            });
            this.explosionAt(s.x, s.y - 24, 52, ELEMENTS.light.color);
            for (const e of this.enemies) {
              if (e.dead) continue;
              if (Math.abs(e.x - s.x) < 62 && Math.abs(e.y - s.y) < 90) {
                this.damageEnemy(e, atk * 1.1, 'light', true);
              }
            }
          }
          this.shake = Math.max(this.shake, 5);
        }
        break;
      case 'nova':
        if (idx === 0) {
          // Railgun del Vacío: rayo cargado que atraviesa la línea entera
          h.attackAnim = 0.36;
          h.recoil = 0.3;
          h.x -= h.facing * 14;
          this.shake = Math.max(this.shake, 4);
          const p = this.spawnProjectile(h, mx, h.y - hand,
            Math.cos(aim) * 1350, Math.sin(aim) * 1350,
            atk * 2.3, el, color, 12, false, 'ray');
          void p;
          this.burstParticles(mx, h.y - hand, 10, color, 'spark');
        } else {
          // Singularidad: agujero negro que atrae y desgarra
          h.castT = 0.55;
          const sx = target ? target.x : h.x + h.facing * 200;
          const sy = target ? target.y - 20 : h.y - 40;
          this.zones.push({
            x: sx, y: sy, r: 90, dps: atk * 1.15, time: 2.4, color, element: 'dark',
            pull: 200, tick: 0.2,
          });
          this.particles.push({
            x: sx, y: sy, vx: 0, vy: 0, life: 0.7, maxLife: 0.7, size: 120, color,
            gravity: 0, kind: 'ring',
          });
          this.shake = Math.max(this.shake, 5);
        }
        break;
      case 'lucia':
        if (idx === 0) {
          // Legión Menor: 3 centinelas de plasma
          h.castT = 0.55;
          for (let i = 0; i < 3; i++) {
            this.summons.push({
              x: h.x + (i - 1) * 44, y: h.y - 66 - (i % 2) * 18, life: 9, maxLife: 9,
              damage: atk * 0.5, attackCd: 0.55, color, element: 'summon',
              owner: h.def.id,
            });
          }
          this.burstParticles(h.x, h.y - 60, 14, color, 'spark');
        } else {
          // Coro Estelar: 4 estrellas teledirigidas
          h.castT = 0.5;
          for (let i = 0; i < 4; i++) {
            const a = aim + (i - 1.5) * 0.3;
            const p = this.spawnProjectile(h, h.x + (i - 1.5) * 20, h.y - hand - 26,
              Math.cos(a) * 420, Math.sin(a) * 420 - 60,
              atk * 0.72, 'summon', color, 1, false, 'orb');
            p.home = 3.4;
            p.life = 3;
            p.spinR = 12;
          }
        }
        break;
      case 'dhan':
        if (idx === 0) {
          // Ronda Tridente: fuego quema, luz perfora, oscuridad ralentiza
          const rounds: Array<{ el: ElementId; pierce: number; extra: (p: Projectile) => void }> = [
            { el: 'fire', pierce: 0, extra: (p) => { p.dotHit = atk * 0.3; } },
            { el: 'light', pierce: 3, extra: () => undefined },
            { el: 'dark', pierce: 0, extra: (p) => { p.slowHit = 2; } },
          ];
          rounds.forEach((r, i) => {
            const a = aim + (i - 1) * 0.07;
            const p = this.spawnProjectile(h, mx, h.y - hand,
              Math.cos(a) * 820, Math.sin(a) * 820,
              atk * 0.85, r.el, ELEMENTS[r.el].color, r.pierce, false, 'bullet');
            r.extra(p);
          });
          h.recoil = 0.26;
          h.x -= h.facing * 8;
          this.burstParticles(mx, h.y - hand, 8, color, 'spark');
        } else {
          // Paso del Verdugo: teletransporte al enemigo más lejano + descarga
          let far: EnemyRuntime | null = null;
          let farD = 180;
          for (const e of this.enemies) {
            if (e.dead) continue;
            const d = Math.hypot(e.x - h.x, (e.y - h.y) * 1.4);
            if (d > farD) { farD = d; far = e; }
          }
          this.pushGhost(h);
          if (far) {
            h.x = Math.max(CORE_X + 34, far.x + (h.x < far.x ? -44 : 44));
            h.y = far.y;
            h.grounded = far.y >= GROUND_Y - 1 || h.grounded;
          }
          h.flash = 0.6;
          h.iframe = Math.max(h.iframe, 0.35);
          for (let i = 0; i < 5; i++) {
            const a = aim + (i - 2) * 0.05;
            this.spawnProjectile(h, h.x + h.facing * 20, h.y - hand,
              Math.cos(a) * 760, Math.sin(a) * 760, atk * 0.6, el, color, 1, false, 'bullet');
          }
          h.recoil = 0.22;
          this.pushGhost(h);
        }
        break;
      case 'yuri':
        if (idx === 0) {
          // Bombardeo Total: 6 granadas cubren todo el campo
          h.castT = 0.5;
          for (let i = 0; i < 6; i++) {
            const tx = h.x + h.facing * (90 + i * 150 + Math.random() * 80);
            const p = this.spawnProjectile(h, h.x, h.y - hand,
              (tx - h.x) / 1.15, -460 - Math.random() * 90,
              atk * 0.72, i % 2 ? 'fire' : 'earth', ELEMENTS[i % 2 ? 'fire' : 'earth'].color,
              0, false, 'grenade');
            p.grav = 660;
            p.explode = 92;
            p.life = 3;
          }
          this.shake = Math.max(this.shake, 4);
        } else {
          // Muro Ígneo: línea de explosiones que arde y empuja
          h.attackAnim = 0.36;
          h.recoil = 0.3;
          for (let i = 0; i < 4; i++) {
            const wx = h.x + h.facing * (70 + i * 90);
            this.explosionAt(wx, h.y - 18, 74, ELEMENTS.fire.color);
            this.zones.push({
              x: wx, y: h.y - 12, r: 60, dps: atk * 0.42, time: 2.6,
              color: ELEMENTS.fire.color, element: 'fire', tick: 0.22,
            });
            for (const e of this.enemies) {
              if (e.dead) continue;
              if (Math.abs(e.x - wx) < 70 && Math.abs(e.y - h.y) < 90) {
                this.damageEnemy(e, atk * 0.65, 'fire', true);
                e.x += Math.sign(e.x - h.x || h.facing) * 26;
              }
            }
          }
          this.shake = Math.max(this.shake, 7);
        }
        break;
      case 'jauren':
        if (idx === 0) {
          // Espíritus Devoradores: 3 orbes hambrientos con guía
          h.castT = 0.55;
          for (let i = 0; i < 3; i++) {
            const a = aim + (i - 1) * 0.4;
            const p = this.spawnProjectile(h, mx, h.y - hand,
              Math.cos(a) * 380, Math.sin(a) * 380,
              atk * 0.85, 'dark', ELEMENTS.dark.color, 1, false, 'orb');
            p.home = 2.6;
            p.life = 3.2;
            p.dotHit = atk * 0.2;
          }
          this.burstParticles(mx, h.y - hand, 8, ELEMENTS.dark.color, 'spark');
        } else {
          // Sello de Tinta: maldición de veneno y lentitud
          h.castT = 0.55;
          const cx = target ? target.x : h.x + h.facing * 170;
          this.zones.push({
            x: cx, y: (target ? target.y : h.y) - 14, r: 120, dps: atk * 0.5,
            time: 4, color: ELEMENTS.poison.color, element: 'poison', slow: 1.5, tick: 0.25,
          });
          this.particles.push({
            x: cx, y: (target ? target.y : h.y) - 16, vx: 0, vy: 0, life: 0.6, maxLife: 0.6,
            size: 120, color: ELEMENTS.poison.color, gravity: 0, kind: 'arcane', spin: 4,
          });
        }
        break;
      case 'seres':
        if (idx === 0) {
          // Ciclón del Eclipse: giro de lanza 360° triple
          h.spin = 0.5;
          h.attackAnim = 0.36;
          for (let pass = 0; pass < 3; pass++) {
            this.particles.push({
              x: h.x, y: h.y - 44, vx: 0, vy: 0, life: 0.26, maxLife: 0.26,
              size: 64 - pass * 8, color: pass % 2 ? ELEMENTS.light.color : ELEMENTS.dark.color,
              gravity: 0, kind: 'slash', angle: pass * 2.1, spin: 9,
            });
            for (const e of this.enemies) {
              if (e.dead) continue;
              if (Math.hypot(e.x - h.x, (e.y - h.y) * 1.2) < 135 && Math.abs(e.y - h.y) < 84) {
                this.damageEnemy(e, atk * 0.58, pass % 2 ? 'light' : 'dark', true);
              }
            }
          }
          this.pushGhost(h);
          this.shake = Math.max(this.shake, 4);
        } else {
          // Embestida Eterna: carga larga que atraviesa y empuja
          const x0 = h.x;
          h.x = Math.max(CORE_X + 34, Math.min(WORLD_W - 40, h.x + h.facing * 300));
          h.attackAnim = 0.36;
          h.flash = 0.4;
          for (let k = 0; k < 4; k++) this.pushGhost(h);
          for (const e of this.enemies) {
            if (e.dead) continue;
            const inPath = (e.x - x0) * h.facing >= -10 && (e.x - h.x) * h.facing <= 10;
            if (inPath && Math.abs(e.y - h.y) < 76) {
              this.damageEnemy(e, atk * 1.45, el, true);
              e.x = Math.max(CORE_X + 10, Math.min(WORLD_W - 20, e.x + h.facing * 100));
              e.stun = Math.max(e.stun, 0.6);
            }
          }
          for (let k = 0; k < 5; k++) {
            this.particles.push({
              x: x0 + (h.x - x0) * (k / 4), y: h.y - 20 - k * 8, vx: 0, vy: 0,
              life: 0.3, maxLife: 0.3, size: 26, color, gravity: 0, kind: 'slash',
              angle: h.facing === 1 ? 0 : Math.PI,
            });
          }
          this.shake = Math.max(this.shake, 5);
        }
        break;
      case 'alucia':
        if (idx === 0) {
          // Truco Real: abanico de 5 naipes con efecto al azar
          h.spin = 0.3;
          for (let i = 0; i < 5; i++) {
            const a = aim + (i - 2) * 0.16;
            const cel: ElementId = Math.random() < 0.5 ? 'fire' : 'lightning';
            const p = this.spawnProjectile(h, mx, h.y - hand,
              Math.cos(a) * 500, Math.sin(a) * 500,
              atk * 0.66, cel, ELEMENTS[cel].color, 0, false, 'card');
            p.grav = 210;
            p.explode = 56;
            p.bounce = 1;
            p.spinR = 17;
          }
          this.burstParticles(mx, h.y - hand, 6, color, 'spark');
        } else {
          // Juego Sucio: naipes que rebotan por todo el mapa
          h.castT = 0.4;
          for (let i = 0; i < 6; i++) {
            const a = -0.5 - Math.random() * 0.5;
            const dir = i % 2 === 0 ? 1 : -1;
            const p = this.spawnProjectile(h, h.x, h.y - hand,
              dir * (300 + Math.random() * 160), Math.sin(a) * 430,
              atk * 0.6, i % 2 ? 'lightning' : 'fire',
              ELEMENTS[i % 2 ? 'lightning' : 'fire'].color, 0, false, 'card');
            p.grav = 320;
            p.bounce = 3;
            p.explode = 52;
            p.spinR = 20;
            p.life = 3.4;
          }
        }
        break;
      default: {
        // MERCIRELESS
        if (idx === 0) {
          // Miasma: charcos venenosos persistentes
          h.castT = 0.55;
          for (let i = 0; i < 3; i++) {
            const zx = h.x + h.facing * (90 + i * 95 + Math.random() * 30);
            this.zones.push({
              x: zx, y: h.y - 10, r: 66, dps: atk * 0.4, time: 4.5,
              color: ELEMENTS.poison.color, element: 'poison', slow: 0.9, tick: 0.25,
            });
            this.particles.push({
              x: zx, y: h.y - 12, vx: 0, vy: -18, life: 0.7, maxLife: 0.7, size: 60,
              color: ELEMENTS.poison.color, gravity: 0, kind: 'arcane', spin: 3,
            });
          }
        } else {
          // Vórtice Abisal: torbellino que atrae y desgarra
          h.castT = 0.55;
          const vx0 = target ? target.x : h.x + h.facing * 190;
          const vy0 = target ? target.y - 22 : h.y - 40;
          this.zones.push({
            x: vx0, y: vy0, r: 84, dps: atk * 0.6, time: 2.6,
            color: ELEMENTS.wind.color, element: 'wind', pull: 240, tick: 0.2,
          });
          this.particles.push({
            x: vx0, y: vy0, vx: 0, vy: 0, life: 0.7, maxLife: 0.7, size: 130,
            color: ELEMENTS.wind.color, gravity: 0, kind: 'arcane', spin: -7,
          });
          this.shake = Math.max(this.shake, 4);
        }
        break;
      }
    }
    if (target && id !== 'aria' && id !== 'seres') this.onHeroHitLanded(h, true);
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
    // Cut-In del Burst: congelación temporal del fondo durante TODO el close-up;
    // la explosión elemental masiva estalla justo al terminar.
    if (this.cine) {
      this.cine.t += dt;
      if (this.cine.t >= this.cine.dur) {
        this.cine = null;
        if (this.pendingBurst) {
          const fn = this.pendingBurst;
          this.pendingBurst = null;
          fn();
        }
      } else {
        dt *= 0.12;
      }
    }
    // imágenes fantasma de la esquiva
    for (const g of this.ghosts) g.t += dt;
    this.ghosts = this.ghosts.filter((g) => g.t < 0.38);
    // golpes diferidos: el daño y el arma golpean en la fase de IMPACTO
    for (const d of this.delayed) d.t -= dt;
    const due = this.delayed.filter((d) => d.t <= 0);
    this.delayed = this.delayed.filter((d) => d.t > 0);
    for (const d of due) d.fn();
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
    this.updateZones(dt);
    this.updateParticles(dt);
    this.shake = Math.max(0, this.shake - dt * 26);
  }

  /** Zonas persistentes: miasma, muro ígneo, sello de tinta, singularidad, vórtice */
  private updateZones(dt: number): void {
    for (const z of this.zones) {
      z.time -= dt;
      z.tick -= dt;
      if (z.tick <= 0) {
        z.tick = 0.25;
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.x - z.x, e.y - 20 - z.y) < z.r + e.size * 0.6) {
            if (z.dps > 0) this.damageEnemy(e, z.dps * 0.25, z.element, false);
            if (z.slow) e.slow = Math.max(e.slow, z.slow);
          }
        }
        // partícula ambiental de la zona
        this.particles.push({
          x: z.x + (Math.random() - 0.5) * z.r * 1.6, y: z.y - Math.random() * 26,
          vx: (Math.random() - 0.5) * 20, vy: -22 - Math.random() * 26,
          life: 0.5, maxLife: 0.5, size: 3 + Math.random() * 4,
          color: z.color, gravity: -30, kind: z.pull ? 'arcane' : 'smoke',
          spin: z.pull ? 6 : undefined,
        });
      }
      if (z.pull) {
        for (const e of this.enemies) {
          if (e.dead) continue;
          const dx = z.x - e.x;
          const dy = z.y - (e.y - 20);
          const d = Math.max(12, Math.hypot(dx, dy));
          if (d < z.r * 2.4) {
            e.x += (dx / d) * z.pull * dt;
            e.y = Math.max(TOP_Y, Math.min(GROUND_Y, e.y + (dy / d) * z.pull * dt * 0.4));
          }
        }
      }
    }
    this.zones = this.zones.filter((z) => z.time > 0);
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
      h.landT += dt;
      h.castT = Math.max(0, h.castT - dt);
      h.auraT = Math.max(0, h.auraT - dt);
      h.spin = Math.max(0, h.spin - dt);
      h.recoil = Math.max(0, h.recoil - dt * 1.7);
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
      const wasGrounded = h.grounded;
      if (!h.grounded) {
        const g = h.vy < 0 ? GRAVITY_UP : GRAVITY_DOWN;
        h.vy = Math.min(MAX_FALL, h.vy + g * dt);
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
      // aterrizaje: compresión leve + polvo
      if (!wasGrounded && h.grounded) {
        h.landT = 0;
        for (let k = 0; k < 5; k++) {
          this.particles.push({
            x: h.x + (Math.random() - 0.5) * 22, y: h.y - 2,
            vx: (Math.random() - 0.5) * 90, vy: -20 - Math.random() * 30,
            life: 0.4, maxLife: 0.4, size: 3 + Math.random() * 3,
            color: 'rgba(210,200,230,0.8)', gravity: 160, kind: 'smoke',
          });
        }
      }
      h.dropTimer = Math.max(0, h.dropTimer - dt);
      h.dodgeTime = h.dodgeTime >= 0 ? h.dodgeTime + dt : -1;
      h.attackT += dt;
      h.dashCd = Math.max(0, h.dashCd - dt);
      // anticipación del salto: se planta un instante y despega con el impulso
      if (h.jumpSquatT > 0) {
        h.jumpSquatT = Math.max(0, h.jumpSquatT - dt);
        h.vx *= Math.exp(-dt * 9);
        if (h.jumpSquatT <= 0 && h.grounded) {
          h.vy = JUMP_VY;
          h.grounded = false;
          this.burstParticles(h.x, h.y - 2, 4, 'rgba(220,212,240,0.85)', 'smoke');
        }
      }
      // fase de zancada sincronizada con la velocidad real (rebote de carrera)
      if (h.grounded && Math.abs(h.vx) > 24) h.runPhase += (Math.abs(h.vx) / 17) * dt;

      // estela elemental al correr / durante el aura del Burst
      h.trailT -= dt;
      const elColor = ELEMENTS[h.def.elements[0]].color;
      const trailOn = (Math.abs(h.vx) > 46 && h.grounded) || h.auraT > 0;
      if (trailOn && h.trailT <= 0) {
        h.trailT = 0.07;
        this.particles.push({
          x: h.x - Math.sign(h.vx || h.facing) * 8, y: h.y - 10 - Math.random() * 22,
          vx: -(h.vx || h.facing * 60) * 0.16, vy: -26 - Math.random() * 30,
          life: 0.42, maxLife: 0.42, size: 2.6 + Math.random() * 2.4,
          color: elColor, gravity: -40, kind: 'spark',
        });
      }
      // pisadas: polvo alternando pies al correr sobre el suelo
      if (h.grounded && Math.abs(h.vx) > 150) {
        h.stepT -= dt;
        if (h.stepT <= 0) {
          h.stepT = Math.max(0.13, 30 / Math.max(80, Math.abs(h.vx)));
          h.stepSide = (h.stepSide === 1 ? -1 : 1) as 1 | -1;
          this.particles.push({
            x: h.x + h.stepSide * 7, y: h.y - 2,
            vx: -h.vx * 0.14 + (Math.random() - 0.5) * 34, vy: -16 - Math.random() * 24,
            life: 0.34, maxLife: 0.34, size: 2 + Math.random() * 2.8,
            color: 'rgba(206,198,226,0.7)', gravity: 150, kind: 'smoke',
          });
        }
      } else {
        h.stepT = 0;
      }
      // fantasmas de velocidad al correr a fondo (sensación de agilidad)
      if (h.grounded && Math.abs(h.vx) > 230) {
        h.runGhostT -= dt;
        if (h.runGhostT <= 0) {
          h.runGhostT = 0.075;
          this.pushGhost(h);
        }
      }
      // imágenes fantasma durante la esquiva (ESQ)
      if (h.iframe > 0.14) {
        this.ghostT -= dt;
        if (this.ghostT <= 0) {
          this.ghostT = 0.05;
          this.pushGhost(h);
        }
      }
      // DASH: impulso explosivo con frenado limpio + fantasmas y ráfagas de viento
      if (h.dashT > 0) {
        h.dashT = Math.max(0, h.dashT - dt);
        const p = 1 - h.dashT / DASH_T;
        const s2 = Math.max(0, Math.min(1, (p - 0.55) / 0.45));
        const brake = p < 0.55 ? 1 : 1 - s2 * s2 * (3 - 2 * s2);
        h.vx = h.dashDir * DASH_V * brake;
        this.dashFxT -= dt;
        if (this.dashFxT <= 0) {
          this.dashFxT = 0.04;
          this.pushGhost(h);
          this.particles.push({
            x: h.x - h.dashDir * (10 + Math.random() * 20), y: h.y - 24 - Math.random() * 48,
            vx: -h.dashDir * 70, vy: (Math.random() - 0.5) * 36,
            life: 0.26, maxLife: 0.26, size: 5 + Math.random() * 6,
            color: 'rgba(215,225,255,0.5)', gravity: 0, kind: 'smoke',
          });
        }
      }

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
    const speed = h.speed * h.buffMult * (h.auraT > 0 ? 1.3 : 1);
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
          this.doJump(h, true);
        } else if (dy > 42 && h.grounded && h.onPlatform >= 0 && Math.abs(dx) < 120) {
          this.dropDown();
        }
        if (dist <= h.range * 1.05 && h.cooldowns.attack <= 0) this.performAttack(h, false);
        // autonomía: esquivar automáticamente el golpe inminente
        this.tryAutoDodge(h);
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

    // eje vertical del joystick: arriba salta (con anticipación), abajo baja
    if (jy < -0.55 && h.joyLatch !== 1) {
      h.joyLatch = 1;
      this.doJump(h);
    } else if (jy > 0.55 && h.joyLatch !== 2) {
      h.joyLatch = 2;
      this.dropDown();
    } else if (Math.abs(jy) < 0.3 && h.joyLatch !== 0) {
      h.joyLatch = 0;
    }

    // durante el dash o la anticipación del salto el impulso manda; el control
    // se retoma al terminar (encadenado fluido sin peleas de velocidades)
    if (h.dashT > 0 || h.jumpSquatT > 0) {
      h.x += h.vx * dt;
      return;
    }

    // aceleración con peso al arrancar y frenado seco al soltar la dirección
    const nx = Math.abs(jx) > 0.12 ? Math.sign(jx) : 0;
    const targetVx = nx * speed;
    const k = nx !== 0 ? (h.grounded ? ACCEL_GROUND : ACCEL_AIR) : h.grounded ? DECEL_GROUND : 2.6;
    h.vx += (targetVx - h.vx) * (1 - Math.exp(-dt * k));
    if (nx === 0 && Math.abs(h.vx) < 5) h.vx = 0;
    h.x += h.vx * dt;
    if (Math.abs(nx) > 0.05) h.facing = nx > 0 ? 1 : -1;
  }

  /** Esquiva automática ante un golpe inminente (AUTO MOVE y aliados IA) */
  private tryAutoDodge(h: HeroRuntime): void {
    if (h.iframe > 0 || !h.grounded) return;
    for (const e of this.enemies) {
      if (e.dead || e.attackCd > 0.3) continue;
      if (Math.hypot(e.x - h.x, e.y - h.y) < e.range + 34) {
        // deslizamiento evasivo con imágenes fantasma
        h.iframe = DODGE_IFRAME * 0.8;
        h.dodgeTime = 0;
        h.flash = 0.4;
        h.x += (Math.random() < 0.5 ? -1 : 1) * 34;
        this.burstParticles(h.x, h.y - 30, 6, '#bfe8ff', 'spark');
        return;
      }
    }
  }

  private controlAlly(h: HeroRuntime, index: number, dt: number): void {
    const active = this.active();
    const followX = Math.max(CORE_X + 50, active.x - 88 - index * 74);
    const dx = followX - h.x;
    const speed = h.speed * 0.92 * (h.auraT > 0 ? 1.3 : 1);
    const target = this.nearestEnemy(h.x, h.y, 330);
    let moving = false;
    const climb = (ex: number, ey: number) => {
      if (ey < -42 && h.grounded && Math.abs(ex) < 160) {
        this.doJump(h, true);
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
      // autonomía IA: esquivar el golpe inminente
      this.tryAutoDodge(h);
      // burst automático de aliados (con aura de 6s y explosión elemental)
      if (h.burstCharge >= 100) {
        h.burstCharge = 0;
        const color = ELEMENTS[h.def.elements[0]].color;
        h.auraT = 6;
        this.explosionAt(h.x, h.y - 36, 150, color);
        this.particles.push({
          x: h.x, y: h.y - 36, vx: 0, vy: 0, life: 0.55, maxLife: 0.55,
          size: 70, color, gravity: 0, kind: 'ring',
        });
        for (const e of this.enemies) {
          if (!e.dead && Math.abs(e.x - h.x) < 170 && Math.abs(e.y - h.y) < 150) {
            this.damageEnemy(e, this.atkOf(h) * 2.4, h.def.elements[0], true);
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
    // velocidad visual suavizada (inercia para la inclinación y el rebote)
    const vTarget = moving ? h.facing * speed * 0.85 : 0;
    h.vx += (vTarget - h.vx) * (1 - Math.exp(-dt * 8));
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
          e.vy = Math.min(MAX_FALL, e.vy + GRAVITY_DOWN * dt);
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
        const atkRange = e.range + (e.boss ? 10 : 0);

        // ---------- IA PROPIA POR JEFE: cada uno pelea distinto ----------
        if (e.defId === 'boss_brute') {
          // Coloso Rampante: embestida cargada + impactón sísmico
          e.dashCd -= dt;
          if (e.dashT > 0) {
            e.dashT -= dt;
            e.x += Math.sign(dx) * Math.min(sp * 3.4 * dt, Math.abs(dx) + 400 * dt);
            if (Math.random() < 0.5) {
              this.particles.push({
                x: e.x - Math.sign(dx) * 16, y: e.y - 6, vx: -Math.sign(dx) * 40,
                vy: -30 - Math.random() * 30, life: 0.4, maxLife: 0.4,
                size: 5 + Math.random() * 5, color: 'rgba(190,190,210,0.7)',
                gravity: 140, kind: 'smoke',
              });
            }
            if (e.dashT <= 0) {
              this.explosionAt(e.x, e.y - 22, 92, ELEMENTS[e.element].color);
              this.shake = Math.max(this.shake, 11);
              for (const h of this.heroes) {
                if (h.alive && Math.abs(h.x - e.x) < 115 && Math.abs(h.y - e.y) < 95) {
                  this.damageHero(h, e.atk * 1.25);
                }
              }
            }
          } else if (e.dashCd <= 0 && dist > 150 && dist < 560) {
            e.dashT = 0.85;
            e.dashCd = 5.5;
            e.attackAnim = 0.3;
            this.particles.push({
              x: e.x, y: e.y - 40, vx: 0, vy: 0, life: 0.45, maxLife: 0.45,
              size: 60, color: ELEMENTS[e.element].color, gravity: 0, kind: 'ring',
            });
          }
        } else if (e.defId === 'boss_reaper') {
          // Segador de Almas: se teletransporta a la espalda del objetivo
          e.teleCd -= dt;
          if (e.teleCd <= 0) {
            e.teleCd = 6;
            this.burstParticles(e.x, e.y - 30, 10, ELEMENTS.dark.color, 'spark');
            e.x = Math.max(CORE_X + 40, Math.min(WORLD_W - 30,
              target.x + (Math.random() < 0.5 ? -48 : 48)));
            e.y = target.y;
            e.falling = false;
            e.attackCd = 0.55;
            this.burstParticles(e.x, e.y - 30, 10, ELEMENTS.dark.color, 'spark');
          }
        } else if (e.defId === 'boss_watcher' || e.defId === 'boss_knight') {
          // Vigía / Caballero: invocan refuerzos cada pocos segundos
          e.summonCd -= dt;
          if (e.summonCd <= 0) {
            e.summonCd = 7;
            e.attackAnim = 0.3;
            const minionId = e.defId === 'boss_knight' ? 'stalker' : 'imp';
            const cnt = e.defId === 'boss_knight' ? 2 : 3;
            for (let k = 0; k < cnt; k++) {
              this.spawnQueue.push({
                defId: minionId,
                x: e.x + (k - 1) * 46,
                y: e.y,
                delay: k * 0.18,
              });
            }
            this.burstParticles(e.x, e.y - 44, 12, ELEMENTS[e.element].color, 'spark');
          }
        }

        if (e.dashT <= 0 && dist > atkRange * 0.9) {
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
          e.attackCd = e.boss ? 2 : 1.5;
          if (e.defId === 'caster' || e.defId === 'boss_watcher') {
            // proyectil mágico (el Vigía dispara abanico triple)
            const aim = Math.atan2(target.y - 34 - e.y + 24, target.x - e.x);
            const shots = e.defId === 'boss_watcher' ? 3 : 1;
            for (let k = 0; k < shots; k++) {
              const a = aim + (k - (shots - 1) / 2) * 0.18;
              this.spawnProjectile(null, e.x, e.y - 26, Math.cos(a) * 340, Math.sin(a) * 340,
                e.atk, e.element, ELEMENTS[e.element].color, 0, true);
            }
          } else if (target.dodgeTime >= 0 && target.dodgeTime < PERFECT_PARRY_WINDOW) {
            // Parry perfecto: aturde al demonio y recarga el Burst
            e.stun = 2.2;
            this.parryFlash(target);
          } else {
            this.damageHero(target, e.atk);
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
      if (p.grav) p.vy += p.grav * dt;
      // teledirigido: gira hacia el enemigo más cercano (estrellas/orbes)
      if (p.home) {
        const tgt = this.nearestEnemy(p.x, p.y, 520);
        if (tgt) {
          const want = Math.atan2(tgt.y - 26 - p.y, tgt.x - p.x);
          const cur = Math.atan2(p.vy, p.vx);
          let d = want - cur;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          const na = cur + Math.max(-p.home * dt, Math.min(p.home * dt, d));
          const spd = Math.hypot(p.vx, p.vy);
          p.vx = Math.cos(na) * spd;
          p.vy = Math.sin(na) * spd;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      // rebote contra el suelo (naipes de Alucia)
      if (p.bounce && p.bounce > 0 && p.y > GROUND_Y - 6 && p.vy > 0) {
        p.bounce -= 1;
        p.vy = -Math.abs(p.vy) * 0.72;
        p.y = GROUND_Y - 6;
        this.burstParticles(p.x, p.y, 5, p.color, 'spark');
      }
      if (p.owner === 'hero') {
        for (const e of this.enemies) {
          if (e.dead || p.pierce < 0) continue;
          if (Math.hypot(e.x - p.x, (e.y - 26 - p.y)) < e.size * 0.9 + p.radius) {
            this.damageEnemy(e, p.damage, p.element, true);
            if (p.slowHit) e.slow = Math.max(e.slow, p.slowHit);
            if (p.dotHit) e.dot = { dps: p.dotHit, time: 3 };
            if (p.pushHit) e.x = Math.max(CORE_X - 10, Math.min(WORLD_W - 20, e.x + Math.sign(p.vx) * p.pushHit));
            p.pierce -= 1;
            this.burstParticles(p.x, p.y, 4, p.color, 'spark');
            if (p.explode) {
              // explosión de área al impactar (granadas y naipes)
              this.explosionAt(p.x, p.y, p.explode, p.color);
              for (const e2 of this.enemies) {
                if (e2.dead) continue;
                if (Math.hypot(e2.x - p.x, (e2.y - 26 - p.y)) < p.explode) {
                  if (e2 !== e) this.damageEnemy(e2, p.damage * 0.6, p.element, false);
                }
              }
              p.life = 0;
            }
            if (p.pierce < 0 && !p.explode) p.life = 0;
          }
        }
      } else {
        for (const h of this.heroes) {
          if (!h.alive) continue;
          if (Math.hypot(h.x - p.x, h.y - 40 - p.y) < 26) {
            // Parry perfecto también contra proyectiles
            if (h.dodgeTime >= 0 && h.dodgeTime < PERFECT_PARRY_WINDOW) {
              p.life = 0;
              this.parryFlash(h);
              break;
            }
            this.damageHero(h, p.damage);
            p.life = 0;
          }
        }
        if (p.x < CORE_X + 40) {
          this.damageCore(p.damage * 0.8);
          p.life = 0;
        }
      }
      // granadas y naipes explotan al expirar
      if (p.life <= 0 && p.explode && p.owner === 'hero') {
        this.explosionAt(p.x, p.y, p.explode, p.color);
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.x - p.x, (e.y - 26 - p.y)) < p.explode) {
            this.damageEnemy(e, p.damage * 0.6, p.element, false);
          }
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
    // cámara con adelanto en la dirección del movimiento (protagonismo de la acción)
    const lead = Math.max(-72, Math.min(72, active.vx * 0.26));
    const targetCam = Math.max(0, Math.min(WORLD_W - VIEW_W, active.x - VIEW_W * 0.42 + lead));
    this.camX = lerp(this.camX, targetCam, 0.12);
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;

    // resolución nativa del dispositivo: limpiar todo y montar el espacio lógico 960×540
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.viewScale, 0, 0, this.viewScale, this.viewOx, this.viewOy);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    drawBackground(ctx, this.opts.stage, t, this.camX);

    ctx.save();
    ctx.translate(-this.camX + shakeX, shakeY);

    drawPortal(ctx, this.portalX, t, this.waveState === 'fighting' && this.spawnQueue.length > 0);
    drawCore(ctx, this.coreHp / this.coreMax, t, this.opts.invincible);
    drawPlatforms(ctx, this.opts.stage, t);

    // zonas persistentes (miasma, fuego, vórtices) bajo los personajes
    for (const z of this.zones) drawZone(ctx, z, t);

    // profundidad: orden por Y
    const drawables: Array<{ y: number; draw: () => void }> = [];
    // imágenes fantasma de la esquiva (detrás de todo)
    for (const g of this.ghosts) {
      drawables.push({
        y: g.y - 1,
        draw: () => drawHeroGhost(ctx, g),
      });
    }
    for (let i = 0; i < this.heroes.length; i++) {
      const h = this.heroes[i];
      if (!h.alive) continue;
      const skin = this.opts.skinIds?.[i] ?? 'base';
      // cadena de arte: elenco oficial → cuerpo IA → retrato
      const official = this.arts.get(`official|${h.def.id}`) ?? null;
      const bodyArt = official
        ?? this.arts.get(`body|${h.def.id}`)
        ?? this.arts.get(heroArtKey(h.def.id, skin))
        ?? null;
      // con arte oficial, la acción se expresa con movimiento (sin pose IA)
      const atkArt = official ? null : this.atkArts.get(h.def.id) ?? null;
      const sortY = h.y + (i === this.activeIdx ? 28 : 0);
      const rig = this.rigs.get(h.def.id) ?? null;
      drawables.push({ y: sortY, draw: () => drawHeroSprite(ctx, h, t, bodyArt, atkArt, i === this.activeIdx, rig) });
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      // arte por tipo; los mini-jefes heredan el arte del jefe y el élite el del bruto
      const eArt = this.enemyArts.get(e.defId)
        ?? (e.defId === 'elite' ? this.enemyArts.get('brute') ?? null : null)
        ?? (e.boss ? this.enemyArts.get('boss') ?? null : null);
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

    // Cut-In del Burst por encima de todo
    if (this.cine) {
      const skin = this.opts.skinIds?.[this.activeIdx] ?? 'base';
      const art = this.arts.get(this.cine.artKey)
        ?? this.arts.get(`body|${this.active().def.id}`)
        ?? this.arts.get(heroArtKey(this.active().def.id, skin))
        ?? null;
      const face = this.faces.get(this.active().def.id) ?? null;
      drawDescentCinematic(ctx, this.cine, art, face);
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
