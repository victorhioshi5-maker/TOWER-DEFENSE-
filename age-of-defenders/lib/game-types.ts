import type { HeroDef, ElementId } from './data';

export interface Palette {
  hair: string;
  eye: string;
  outfit: string;
  skin: string;
}

export interface HeroRuntime {
  def: HeroDef;
  palette: Palette;
  hp: number;
  maxHp: number;
  atk: number;
  range: number;
  atkSpeed: number;
  speed: number;
  crit: number;
  lifesteal: number;
  burstGain: number;
  cdMult: number;
  level: number;
  upgrades: Record<string, number>;
  burstCharge: number; // 0..100
  cooldowns: { attack: number; skill1: number; skill2: number };
  buffTime: number;
  buffMult: number;
  anim: number;
  flash: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  attackAnim: number;
  hitAnim: number;
  alive: boolean;
  grounded: boolean;
  groundY: number;
  respawn: number;
  nodeIndex: number;
  /** Invulnerabilidad activa (esquiva) */
  iframe: number;
  /** Tiempo desde el inicio de la esquiva (para parry perfecto) */
  dodgeTime: number;
  /** Índice de plataforma bajo los pies (-1 = suelo principal) */
  onPlatform: number;
  /** Temporizador para atravesar la plataforma al bajar */
  dropTimer: number;
  /** Retardo del joystick para saltar/bajar con el eje vertical */
  joyLatch: number;
  /** Compresión al aterrizar (0.2s de squash & stretch) */
  landT: number;
  /** Levitación al conjurar (arcanistas/invocadores) */
  castT: number;
  /** Aura persistente post-Burst (8s: +velocidad y +daño) */
  auraT: number;
  /** Giro rápido al lanzar (arrojadizos) */
  spin: number;
  /** Retroceso visual/físico del disparo (tiradores/artillera) */
  recoil: number;
  /** Ciclo de disparo alterno (Dhan: fuego/luz/oscuridad, Alucia: fuego/trueno) */
  shotCycle: number;
  /** Acumulador de la estela elemental al correr */
  trailT: number;
  /** Temporizador de pisada (polvo alterno de pies) */
  stepT: number;
  /** Pie alternante actual (1 / -1) */
  stepSide: 1 | -1;
  /** Temporizador de fantasma al correr a toda velocidad */
  runGhostT: number;
  /** Fase del ciclo de zancada (avanza con la velocidad real: rebote de carrera) */
  runPhase: number;
  /** Tiempo restante de DASH (0.18s explosivo) */
  dashT: number;
  /** Dirección del dash (+1 frente, -1 retroceso) */
  dashDir: 1 | -1;
  /** Enfriamiento del dash */
  dashCd: number;
  /** Anticipación al despegar (agacharse breve antes del salto) */
  jumpSquatT: number;
  /** Fase del ataque actual en 3 tiempos (0..1): anticipación/impacto/recuperación */
  attackT: number;
  /** Duración total del ataque actual */
  attackDur: number;
  /** Variante del golpe en cadena (combo de melé: horizontal → invertido → cargado) */
  attackKind: number;
  /** Última dirección tocada para el dash por doble toque */
  tapDir: number;
  /** Momento del último toque direccional */
  tapT: number;
}

export interface EnemyRuntime {
  id: number;
  defId: string;
  name: string;
  hp: number;
  maxHp: number;
  atk: number;
  speed: number;
  range: number;
  size: number;
  color: string;
  element: ElementId;
  boss: boolean;
  flying: boolean;
  x: number;
  y: number;
  facing: 1 | -1;
  attackCd: number;
  attackAnim: number;
  hitFlash: number;
  slow: number;
  stun: number;
  dot: { dps: number; time: number } | null;
  dead: boolean;
  reachedCore: boolean;
  seed: number;
  /** Velocidad vertical (caída entre pisos) */
  vy: number;
  /** Está cayendo de un piso superior */
  falling: boolean;
  /** IA de jefes: temporizador de embestida (Coloso) */
  dashT: number;
  /** IA de jefes: recarga de la embestida */
  dashCd: number;
  /** IA de jefes: recarga de invocación (Vigía, Caballero) */
  summonCd: number;
  /** IA de jefes: recarga del teletransporte (Segador) */
  teleCd: number;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  element: ElementId;
  color: string;
  radius: number;
  life: number;
  owner: 'hero' | 'enemy';
  pierce: number;
  trail: Array<{ x: number; y: number }>;
  /** Gravedad aplicada (granadas parabólicas de Yuri) */
  grav?: number;
  /** Rebotes restantes contra el suelo (naipes de Alucia) */
  bounce?: number;
  /** Radio de explosión al impactar o expirar */
  explode?: number;
  /** Ralentización aplicada al enemigo golpeado (shurikens de Aria) */
  slowHit?: number;
  /** Veneno aplicado al enemigo golpeado (Mercireless) */
  dotHit?: number;
  /** Variante de dibujo: bala, shuriken, naipe, granada, rayo, orbe */
  kind?: 'bullet' | 'shuriken' | 'card' | 'grenade' | 'ray' | 'orb' | 'wave';
  /** Girar al volar (shuriken/naipes) */
  spinR?: number;
  /** Teledirigido: fuerza de giro hacia el enemigo más cercano (estrellas/orbes) */
  home?: number;
  /** Empuje horizontal al impactar (Embestida de Seres) */
  pushHit?: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  kind: 'spark' | 'ring' | 'text' | 'smoke' | 'slash' | 'arcane';
  text?: string;
  angle?: number;
  /** Giro para partículas arcanas */
  spin?: number;
}

export interface Summon {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  damage: number;
  attackCd: number;
  color: string;
  element: ElementId;
  owner: string;
}

export interface UpgradeChoice {
  id: string;
  name: string;
  desc: string;
  stat: string;
  value: number;
  branch: string;
}

export const UPGRADE_POOL: UpgradeChoice[] = [
  { id: 'atk1', name: 'Filo Infuso', desc: '+12% de ataque', stat: 'atkPct', value: 12, branch: 'Ofensiva' },
  { id: 'atk2', name: 'Sobrecarga', desc: '+15% de ataque', stat: 'atkPct', value: 15, branch: 'Ofensiva' },
  { id: 'atk3', name: 'Éxtasis de Batalla', desc: '+20% ATK y +6% crítico', stat: 'atkPct', value: 20, branch: 'Ofensiva' },
  { id: 'hp1', name: 'Piel de Hierro', desc: '+16% de vida', stat: 'hpPct', value: 16, branch: 'Defensa' },
  { id: 'hp2', name: 'Barrera Vital', desc: '+20% de vida', stat: 'hpPct', value: 20, branch: 'Defensa' },
  { id: 'hp3', name: 'Inquebrantable', desc: '+24% HP y +8% robo de vida', stat: 'hpPct', value: 24, branch: 'Defensa' },
  { id: 'asp1', name: 'Reflejos de Combate', desc: '+10% velocidad de ataque', stat: 'atkSpeedPct', value: 10, branch: 'Técnica' },
  { id: 'asp2', name: 'Resonancia de Alma', desc: '+18% generación de Burst', stat: 'burstPct', value: 18, branch: 'Técnica' },
  { id: 'asp3', name: 'Maestría Absoluta', desc: '+12% vel. de ataque', stat: 'atkSpeedPct', value: 12, branch: 'Técnica' },
];

export function applyUpgrade(hero: HeroRuntime, choice: UpgradeChoice): void {
  hero.upgrades[choice.stat] = (hero.upgrades[choice.stat] ?? 0) + choice.value;
  hero.level += 1;
  recalcHero(hero);
}

export function recalcHero(hero: HeroRuntime): void {
  const u = hero.upgrades;
  const base = hero.def.stats;
  const hpMult = 1 + (u.hpPct ?? 0) / 100;
  const atkMult = 1 + (u.atkPct ?? 0) / 100;
  const aspMult = 1 + (u.atkSpeedPct ?? 0) / 100;
  const maxHp = Math.round(base.hp * hpMult);
  const ratio = hero.maxHp > 0 ? hero.hp / hero.maxHp : 1;
  hero.maxHp = maxHp;
  hero.hp = Math.min(maxHp, Math.max(1, Math.round(maxHp * ratio)));
  hero.atk = base.atk * atkMult;
  hero.range = base.range * (1 + (u.rangePct ?? 0) / 100);
  hero.atkSpeed = base.atkSpeed * aspMult;
  hero.speed = base.speed * (1 + (u.movePct ?? 0) / 100);
  hero.crit = (u.critChance ?? 0) / 100;
  hero.lifesteal = (u.lifesteal ?? 0) / 100;
  hero.burstGain = 1 + (u.burstPct ?? 0) / 100;
  hero.cdMult = 1 - Math.min(0.5, (u.cdPct ?? 0) / 100);
}

export function makeHero(def: HeroDef, palette: Palette, x: number, y: number): HeroRuntime {
  const hero: HeroRuntime = {
    def, palette,
    hp: def.stats.hp, maxHp: def.stats.hp,
    atk: def.stats.atk, range: def.stats.range, atkSpeed: def.stats.atkSpeed,
    speed: def.stats.speed, crit: 0, lifesteal: 0, burstGain: 1, cdMult: 1,
    level: 1, upgrades: {}, burstCharge: 0,
    cooldowns: { attack: 0, skill1: 0, skill2: 0 },
    buffTime: 0, buffMult: 1,
    anim: Math.random() * Math.PI * 2,
    flash: 0, x, y, vx: 0, vy: 0, facing: 1,
    attackAnim: 0, hitAnim: 0, alive: true, respawn: 0, nodeIndex: 0,
    grounded: true, groundY: y, iframe: 0, dodgeTime: -1,
    onPlatform: -1, dropTimer: 0, joyLatch: 0,
    landT: 1, castT: 0, auraT: 0, spin: 0, recoil: 0, shotCycle: 0, trailT: 0,
    stepT: 0, stepSide: 1, runGhostT: 0,
    runPhase: 0, dashT: 0, dashDir: 1, dashCd: 0,
    jumpSquatT: 0, attackT: 1, attackDur: 1, attackKind: 0,
    tapDir: 0, tapT: -1,
  };
  recalcHero(hero);
  return hero;
}
