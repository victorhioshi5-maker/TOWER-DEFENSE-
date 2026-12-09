// ---------------------------------------------------------------------------
// Age of Defenders: Demon Souls — Datos de juego (Capítulo 1: Ciudad)
// Todo el contenido es local; el guardado se gestiona en lib/save.ts.
// ---------------------------------------------------------------------------

export type ElementId =
  | 'fire' | 'ice' | 'lightning' | 'light' | 'dark'
  | 'summon' | 'earth' | 'poison' | 'wind';

export type Role = 'vanguard' | 'duelist' | 'ranger' | 'artillery' | 'arcanist' | 'summoner';
export type DifficultyId = 'easy' | 'normal' | 'hard' | 'pandemonium' | 'disaster';

export interface ElementDef {
  id: ElementId;
  name: string;
  color: string;
  icon: string;
  strongVs?: ElementId;
}

export const ELEMENTS: Record<ElementId, ElementDef> = {
  fire: { id: 'fire', name: 'Fuego', color: '#ff5a4e', icon: '✦', strongVs: 'ice' },
  ice: { id: 'ice', name: 'Hielo', color: '#6fe3ff', icon: '❄', strongVs: 'lightning' },
  lightning: { id: 'lightning', name: 'Electricidad', color: '#ffd93b', icon: '⚡', strongVs: 'fire' },
  light: { id: 'light', name: 'Luz', color: '#ffe9a8', icon: '☼', strongVs: 'dark' },
  dark: { id: 'dark', name: 'Oscuridad', color: '#b06bff', icon: '☾', strongVs: 'light' },
  summon: { id: 'summon', name: 'Invocación', color: '#ff7ad9', icon: '✧' },
  earth: { id: 'earth', name: 'Tierra', color: '#d2a24c', icon: '⬢', strongVs: 'poison' },
  poison: { id: 'poison', name: 'Veneno', color: '#7dff6a', icon: '☠', strongVs: 'wind' },
  wind: { id: 'wind', name: 'Aire', color: '#a8ffd8', icon: '≋', strongVs: 'earth' },
};

export const ROLE_INFO: Record<Role, { name: string; desc: string }> = {
  vanguard: { name: 'Vanguardia', desc: 'Sostiene el carril y protege al núcleo.' },
  duelist: { name: 'Duelista', desc: 'Melee veloz, combo y movilidad.' },
  ranger: { name: 'Tiradora', desc: 'Daño a distancia sostenido.' },
  artillery: { name: 'Artillera', desc: 'Explosiones de área y control.' },
  arcanist: { name: 'Arcanista', desc: 'Ráfagas mágicas y burst devastador.' },
  summoner: { name: 'Invocadora', desc: 'Convoca aliados que pelean por ti.' },
};

export interface StatBlock {
  hp: number;
  atk: number;
  range: number;
  atkSpeed: number;
  speed: number;
}

export type BurstKind = 'aoe' | 'barrage' | 'heal' | 'summon' | 'buff' | 'stun' | 'dot' | 'dash';

export interface BurstDef {
  name: string;
  /** Título gigante del Cut-In (estilo anime, en inglés) */
  title: string;
  desc: string;
  kind: BurstKind;
  power: number;
  radius?: number;
}

export type StatKey =
  | 'atkPct' | 'hpPct' | 'atkSpeedPct' | 'critChance' | 'burstPct'
  | 'cdPct' | 'rangePct' | 'lifesteal' | 'movePct';

export interface SkillNodeDef {
  name: string;
  desc: string;
  stat: StatKey;
  value: number;
}

export interface SkillBranchDef {
  name: string;
  nodes: SkillNodeDef[];
}

export interface SkinDef {
  id: string;
  name: string;
  desc: string;
  palette: { hair: string; eye: string; outfit: string; skin: string };
}

export interface SkillInfo {
  name: string;
  desc: string;
}

export interface HeroDef {
  id: string;
  name: string;
  epithet: string;
  role: Role;
  weapon: string;
  elements: ElementId[];
  burst: BurstDef;
  /** S1 y S2: cada héroe tiene habilidades PROPIAS según su arma/magia */
  skills: [SkillInfo, SkillInfo];
  stats: StatBlock;
  palette: { hair: string; eye: string; outfit: string; skin: string };
  tree: SkillBranchDef[];
  skins: SkinDef[];
}

const T = (name: string, nodes: SkillNodeDef[]): SkillBranchDef => ({ name, nodes });

const OFF = [
  { name: 'Filo Infuso', desc: 'El arma se impregna de energía: +12% ATK.', stat: 'atkPct' as StatKey, value: 12 },
  { name: 'Sobrecarga', desc: 'Canaliza más potencia: +15% ATK.', stat: 'atkPct' as StatKey, value: 15 },
  { name: 'Éxtasis de Batalla', desc: 'El límite se rompe: +20% ATK y +6% crítico.', stat: 'atkPct' as StatKey, value: 20 },
];
const DEF = [
  { name: 'Piel de Hierro', desc: 'Resiste el impacto: +16% HP.', stat: 'hpPct' as StatKey, value: 16 },
  { name: 'Barrera Vital', desc: 'Escudo de energía: +20% HP.', stat: 'hpPct' as StatKey, value: 20 },
  { name: 'Inquebrantable', desc: 'No caerás: +24% HP y +8% robo de vida.', stat: 'hpPct' as StatKey, value: 24 },
];
const TEC = [
  { name: 'Reflejos de Combate', desc: 'Atacas más rápido: +10% velocidad de ataque.', stat: 'atkSpeedPct' as StatKey, value: 10 },
  { name: 'Resonancia de Alma', desc: 'Cargas el Burst antes: +18% generación de Burst.', stat: 'burstPct' as StatKey, value: 18 },
  { name: 'Maestría Absoluta', desc: 'Dominio total: +12% velocidad de ataque y -10% enfriamientos.', stat: 'atkSpeedPct' as StatKey, value: 12 },
];

function tree(offense: string, defense: string, tech: string): SkillBranchDef[] {
  return [T(offense, OFF), T(defense, DEF), T(tech, TEC)];
}

const S = (hair: string, eye: string, outfit: string, skin = '#f6d7c4') => ({ hair, eye, outfit, skin });

export const HEROES: HeroDef[] = [
  {
    id: 'alise', name: 'Alise', epithet: 'La Pistola del Alba', role: 'ranger', weapon: 'Pistolas de energía',
    elements: ['fire'],
    skills: [
      { name: 'Ráfaga del Alba', desc: 'Seis balas solares perforantes en ráfaga.' },
      { name: 'Lluvia Solar', desc: 'Bombardeo de balas en arco sobre toda la zona.' },
    ],
    burst: { name: 'Juicio Solar', title: 'HELLFIRE CASCADE', desc: 'Descarga una lluvia de balas solares en un área.', kind: 'barrage', power: 420, radius: 150 },
    stats: { hp: 900, atk: 104, range: 330, atkSpeed: 1.9, speed: 165 },
    palette: S('#f4f1ff', '#bfe8ff', '#3b2a4d'),
    tree: tree('Pistolas del Alba', 'Cazadora Inmune', 'Ráfaga Celeste'),
    skins: [
      { id: 'crimson', name: 'Alba Carmesí', desc: 'Traje ceremonial de la orden del sol.', palette: S('#ffd9c9', '#ff9d7a', '#7a1f2b') },
      { id: 'midnight', name: 'Noche Blanca', desc: 'Uniforme nocturno de Drearia.', palette: S('#cfd6ff', '#8fb7ff', '#101a33') },
    ],
  },
  {
    id: 'aria', name: 'Aria', epithet: 'La Hoja Silente', role: 'ranger', weapon: 'Shurikens',
    elements: ['ice'],
    skills: [
      { name: 'Danza Silente', desc: 'Triple embestida cortando a todos en el camino.' },
      { name: 'Prisión Glacial', desc: 'Congela en área y clava estalactitas de hielo.' },
    ],
    burst: { name: 'Lotus Glacial', title: 'FROZEN STORM', desc: 'Congela a los enemigos en un radio.', kind: 'stun', power: 240, radius: 170 },
    stats: { hp: 880, atk: 98, range: 300, atkSpeed: 2.1, speed: 180 },
    palette: S('#c22b3f', '#e8eef7', '#2a1f33'),
    tree: tree('Shuriken Escarlata', 'Danza del Hielo', 'Paso Fantasma'),
    skins: [
      { id: 'azure', name: 'Loto Azul', desc: 'Vestimenta del clan del hielo eterno.', palette: S('#2f6fd0', '#bfe9ff', '#14213d') },
      { id: 'onyx', name: 'Sombra Carmesí', desc: 'Atuendo de infiltración nocturna.', palette: S('#8f1d2c', '#ff6b8a', '#0d0a12') },
    ],
  },
  {
    id: 'erian', name: 'Erian', epithet: 'El Puño Voltaje', role: 'duelist', weapon: 'Guantes de poder',
    elements: ['lightning'],
    skills: [
      { name: 'Cometa de Voltaje', desc: 'Embestida eléctrica que aturde a la fila.' },
      { name: 'Torbellino de Acero', desc: 'Ráfaga giratoria de ondas de choque en 360°.' },
    ],
    burst: { name: 'Voltaje Carmesí', title: 'VOLTAGE OVERDRIVE', desc: 'Golpe eléctrico que aturde en cadena.', kind: 'stun', power: 300, radius: 140 },
    stats: { hp: 1080, atk: 112, range: 120, atkSpeed: 1.65, speed: 190 },
    palette: S('#ff9ec4', '#ff5a5a', '#3a2340'),
    tree: tree('Puños de Chispa', 'Cuerpo Tempestuoso', 'Impulso Gemelo'),
    skins: [
      { id: 'sakura', name: 'Sakura Eléctrica', desc: 'Uniforme de entrenamiento del dojo.', palette: S('#ffc2dd', '#ff8a8a', '#5b2340') },
      { id: 'violet', name: 'Chispa Violeta', desc: 'Traje de combate experimental.', palette: S('#d38bff', '#ffd93b', '#1d1030') },
    ],
  },
  {
    id: 'elian', name: 'Elian', epithet: 'La Espada Gemela', role: 'duelist', weapon: 'Espadas',
    elements: ['light'],
    skills: [
      { name: 'Cruz Radiante', desc: 'Cruces de luz perforantes que cruzan el mapa.' },
      { name: 'Columnas del Juicio', desc: 'Pilares de luz caen sobre los demonios.' },
    ],
    burst: { name: 'Estela Radiante', title: 'RADIANT CROSS', desc: 'Avanza dejando un rastro de luz cortante.', kind: 'dash', power: 340, radius: 130 },
    stats: { hp: 1060, atk: 116, range: 125, atkSpeed: 1.55, speed: 185 },
    palette: S('#ff9ec4', '#ff5a5a', '#3a2340'),
    tree: tree('Acero Luminoso', 'Coraza de Luz', 'Doble Filo'),
    skins: [
      { id: 'ivory', name: 'Marta de Marfil', desc: 'Armadura ceremonial de la orden.', palette: S('#fff0f5', '#ffd166', '#e8e0f0') },
      { id: 'rose', name: 'Rosa Nocturna', desc: 'Vestido de duelo de la luna roja.', palette: S('#ff5f8f', '#ff2e4d', '#1a0e1c') },
    ],
  },
  {
    id: 'nova', name: 'Nova', epithet: 'El Rifle del Vacío', role: 'ranger', weapon: 'Rifle de asalto',
    elements: ['dark'],
    skills: [
      { name: 'Railgun del Vacío', desc: 'Rayo cargado que atraviesa toda la línea.' },
      { name: 'Singularidad', desc: 'Agujero negro que atrae y desgarra en un punto.' },
    ],
    burst: { name: 'Agujero Negro', title: 'VOID IMPLOSION', desc: 'Atrae y aplasta a los demonios en un punto.', kind: 'aoe', power: 380, radius: 200 },
    stats: { hp: 920, atk: 118, range: 370, atkSpeed: 1.45, speed: 155 },
    palette: S('#f2c14e', '#6fb7ff', '#20263d'),
    tree: tree('Tiro Gravitatorio', 'Coraza del Vacío', 'Órbita Fatal'),
    skins: [
      { id: 'gold', name: 'Dorado Eterno', desc: 'Uniforme de gala de la guardia real.', palette: S('#ffe08a', '#7fdcff', '#3a2a12') },
      { id: 'cobalt', name: 'Cobalto', desc: 'Camuflaje de asalto nocturno.', palette: S('#8fa3c8', '#4b7bff', '#0b1220') },
    ],
  },
  {
    id: 'lucia', name: 'Lucia', epithet: 'La Invocadora Estelar', role: 'summoner', weapon: 'Plasma de energía',
    elements: ['summon'],
    skills: [
      { name: 'Legión Menor', desc: 'Convoca tres centinelas de plasma.' },
      { name: 'Coro Estelar', desc: 'Cuatro estrellas teledirigidas persiguen a los demonios.' },
    ],
    burst: { name: 'Legión Estelar', title: 'STELLAR LEGION', desc: 'Invoca centinelas de plasma que combaten por ti.', kind: 'summon', power: 190, radius: 160 },
    stats: { hp: 860, atk: 96, range: 310, atkSpeed: 1.15, speed: 150 },
    palette: S('#9fe8ff', '#7dffb0', '#233a5c'),
    tree: tree('Plasma Estelar', 'Coro Celestial', 'Constelación'),
    skins: [
      { id: 'pearl', name: 'Perla Lunar', desc: 'Túnica de la sacerdotisa lunar.', palette: S('#f7f3ff', '#b8ffdd', '#4b3f6b') },
      { id: 'aqua', name: 'Agua Viva', desc: 'Traje de buceo profundo adaptado.', palette: S('#5fd0ff', '#7dffb0', '#0b2a3a') },
    ],
  },
  {
    id: 'dhan', name: 'Dhan', epithet: 'El Verdugo Trino', role: 'ranger', weapon: 'Desert Eagle duales',
    elements: ['fire', 'dark', 'light'],
    skills: [
      { name: 'Ronda Tridente', desc: 'Tres disparos grandes: quema, perfora y ralentiza.' },
      { name: 'Paso del Verdugo', desc: 'Se teletransporta al enemigo más lejano y descarga.' },
    ],
    burst: { name: 'Trinidad', title: 'TRINITY VERDICT', desc: 'Tres disparos elementales que arrasan el carril.', kind: 'barrage', power: 360, radius: 180 },
    stats: { hp: 980, atk: 122, range: 340, atkSpeed: 1.5, speed: 165 },
    palette: S('#d8d8e8', '#ff4d4d', '#2b2036'),
    tree: tree('Balas del Juicio', 'Pacto de Tres Almas', 'Pistolas Gemelas'),
    skins: [
      { id: 'ash', name: 'Ceniza Blanca', desc: 'Abrigo del verdugo de la orden.', palette: S('#f0eee8', '#ff9d3b', '#2e2a28') },
      { id: 'crimson', name: 'Crimson Duelista', desc: 'Traje de duelo del callejón rojo.', palette: S('#a8323f', '#ff2e4d', '#120a0c') },
    ],
  },
  {
    id: 'yuri', name: 'Yuri', epithet: 'La Artillera Imparable', role: 'artillery', weapon: 'Lanzagranadas',
    elements: ['earth', 'fire'],
    skills: [
      { name: 'Bombardeo Total', desc: 'Seis granadas cubren todo el campo.' },
      { name: 'Muro Ígneo', desc: 'Línea de explosiones que arde y empuja.' },
    ],
    burst: { name: 'Meteoro Táctico', title: 'TACTICAL METEOR', desc: 'Bombardeo masivo en toda la zona.', kind: 'aoe', power: 460, radius: 240 },
    stats: { hp: 940, atk: 120, range: 380, atkSpeed: 0.95, speed: 150 },
    palette: S('#ff9b3d', '#7dff8a', '#33402a'),
    tree: tree('Fuego de Cobertura', 'Blindaje Táctico', 'Lluvia de Acero'),
    skins: [
      { id: 'olive', name: 'Oliva de Guerra', desc: 'Uniforme de campaña del ejército libre.', palette: S('#a8b06a', '#7dff8a', '#2b331d') },
      { id: 'blaze', name: 'Brasa Naranja', desc: 'Traje resistente al calor demoníaco.', palette: S('#ff5a2e', '#ffd166', '#3a1408') },
    ],
  },
  {
    id: 'jauren', name: 'Jauren', epithet: 'El Grimorio Viviente', role: 'summoner', weapon: 'Grimorio',
    elements: ['summon', 'dark'],
    skills: [
      { name: 'Espíritus Devoradores', desc: 'Tres orbes hambrientos persiguen presas.' },
      { name: 'Sello de Tinta', desc: 'Maldición de tinta: veneno y lentitud en área.' },
    ],
    burst: { name: 'Grimorio Abierto', title: 'DARK DEVOURER', desc: 'Invoca espíritus oscuros que devoran a los enemigos.', kind: 'summon', power: 210, radius: 170 },
    stats: { hp: 900, atk: 108, range: 320, atkSpeed: 1.05, speed: 150 },
    palette: S('#58d6a0', '#9fe8ff', '#1e332b'),
    tree: tree('Páginas Prohibidas', 'Tinta Protectora', 'Sello Demoníaco'),
    skins: [
      { id: 'emerald', name: 'Esmeralda Arcana', desc: 'Túnica del archivista real.', palette: S('#2fbf8f', '#c8ff5a', '#123326') },
      { id: 'shadow', name: 'Tinta Nocturna', desc: 'Grimorio de la orden de las sombras.', palette: S('#1f4d3d', '#ff7ad9', '#0a1410') },
    ],
  },
  {
    id: 'seres', name: 'Seres', epithet: 'La Lanza del Eclipse', role: 'vanguard', weapon: 'Lanza',
    elements: ['dark', 'light'],
    skills: [
      { name: 'Ciclón del Eclipse', desc: 'Giro de lanza que golpea 360° tres veces.' },
      { name: 'Embestida Eterna', desc: 'Carga larga que atraviesa y empuja todo.' },
    ],
    burst: { name: 'Eclipse de Lanza', title: 'ECLIPSE FINALE', desc: 'Barrido de luz y oscuridad que empuja a los demonios.', kind: 'dash', power: 330, radius: 160 },
    stats: { hp: 1420, atk: 92, range: 145, atkSpeed: 1.15, speed: 140 },
    palette: S('#24202e', '#ffe9a8', '#2e2a3a'),
    tree: tree('Lanza Eclipse', 'Muro de Drearia', 'Guardia Nocturna'),
    skins: [
      { id: 'silver', name: 'Plata Lunar', desc: 'Armadura de la guardia real.', palette: S('#cfd6e8', '#ffe9a8', '#4a4f66') },
      { id: 'obsidian', name: 'Obsidiana', desc: 'Armadura forjada con núcleo demoníaco.', palette: S('#3b3648', '#ff4d6d', '#0c0a12') },
    ],
  },
  {
    id: 'alucia', name: 'Alucia', epithet: 'La Reina de los Naipes', role: 'ranger', weapon: 'Naipes',
    elements: ['fire', 'lightning'],
    skills: [
      { name: 'Truco Real', desc: 'Abanico de cinco naipes con efectos al azar.' },
      { name: 'Juego Sucio', desc: 'Naipes que rebotan por todo el mapa explotando.' },
    ],
    burst: { name: 'Póker de la Reina', title: 'ROYAL FLUSH', desc: 'Lanza cinco naipes explosivos en abanico.', kind: 'barrage', power: 350, radius: 190 },
    stats: { hp: 880, atk: 110, range: 320, atkSpeed: 1.75, speed: 170 },
    palette: S('#e8394f', '#7b3fa8', '#16101a'),
    tree: tree('Mazo Real', 'Trampa de Corazones', 'Ases y Truenos'),
    skins: [
      { id: 'joker', name: 'Joker Dorado', desc: 'Traje de gala del casino infernal.', palette: S('#ffd166', '#ff2e4d', '#1a0e1c') },
      { id: 'white', name: 'Reina Blanca', desc: 'Vestido de la corte invertida.', palette: S('#fff2f6', '#ff5a8a', '#f0e6ef') },
    ],
  },
  {
    id: 'mercireless', name: 'Mercireless', epithet: 'El Grimorio Endemoniado', role: 'arcanist', weapon: 'Grimorio endemoniado',
    elements: ['poison', 'fire', 'wind'],
    skills: [
      { name: 'Miasma', desc: 'Charcos venenosos que persisten en el suelo.' },
      { name: 'Vórtice Abisal', desc: 'Torbellino que atrae y desgarra sin piedad.' },
    ],
    burst: { name: 'Apocalipsis Verdoso', title: 'POISON APOCALYPSE', desc: 'Nube venenosa que quema y dispersa en área.', kind: 'dot', power: 300, radius: 220 },
    stats: { hp: 920, atk: 126, range: 330, atkSpeed: 1.25, speed: 150 },
    palette: S('#2a2630', '#1a1418', '#1d1420'),
    tree: tree('Toxina Ancestral', 'Piel del Abismo', 'Viento Maldito'),
    skins: [
      { id: 'void', name: 'Vacío Absoluto', desc: 'Forma del grimorio al despertar.', palette: S('#1a1720', '#7dff6a', '#08070c') },
      { id: 'ash', name: 'Ceniza Verde', desc: 'Restos del pacto demoníaco.', palette: S('#5c6b52', '#7dff6a', '#1c2418') },
    ],
  },
];

export const HERO_BY_ID: Record<string, HeroDef> = Object.fromEntries(HEROES.map((h) => [h.id, h]));

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  partyMin: number;
  partyMax: number;
  enemyHp: number;
  enemyAtk: number;
  rewardMult: number;
  allBosses: boolean;
  desc: string;
}

export const DIFFICULTIES: DifficultyDef[] = [
  { id: 'easy', name: 'Fácil', partyMin: 3, partyMax: 3, enemyHp: 0.8, enemyAtk: 0.8, rewardMult: 1, allBosses: false, desc: '3 personajes. Enemigos reducidos.' },
  { id: 'normal', name: 'Intermedio', partyMin: 4, partyMax: 4, enemyHp: 1, enemyAtk: 1, rewardMult: 1.15, allBosses: false, desc: '4 personajes. Experiencia estándar.' },
  { id: 'hard', name: 'Difícil', partyMin: 5, partyMax: 5, enemyHp: 1.25, enemyAtk: 1.3, rewardMult: 1.35, allBosses: false, desc: '5 personajes. Demonios reforzados.' },
  { id: 'pandemonium', name: 'Pandemónium', partyMin: 6, partyMax: 7, enemyHp: 1.55, enemyAtk: 1.55, rewardMult: 1.6, allBosses: false, desc: '6 a 7 personajes. Hordas caóticas.' },
  { id: 'disaster', name: 'Desastre', partyMin: 6, partyMax: 7, enemyHp: 1.8, enemyAtk: 1.8, rewardMult: 1.9, allBosses: true, desc: '6 a 7 personajes. Todos los enemigos son jefes.' },
];

export const DIFFICULTY_BY_ID: Record<DifficultyId, DifficultyDef> = Object.fromEntries(
  DIFFICULTIES.map((d) => [d.id, d])
) as Record<DifficultyId, DifficultyDef>;

export type StageTheme = 'city' | 'woods' | 'ruins' | 'industrial' | 'cave' | 'abyss' | 'palace';

export interface StageDef {
  id: number;
  name: string;
  subtitle: string;
  waves: number;
  corruption: number; // 0..1
  boss: string;
  theme: StageTheme;
  palette: { sky: string; fog: string; ground: string; accent: string };
}

const stageNames: Array<[string, string, string]> = [
  ['Plaza de la Aurora', 'El primer grito de la corrupción', 'Heraldo de Ceniza'],
  ['Avenida Neon', 'Carteles rotos y sangre en el asfalto', 'Corredor Carmesí'],
  ['Callejón de las Sombras', 'Algo te observa desde las paredes', 'Aullador Nocturno'],
  ['Mercado Corrompido', 'La fruta madura en veneno', 'Bruto del Mercado'],
  ['Catedral en Ruinas', 'Los vitrales ya no muestran santos', 'Obispo del Vacío'],
  ['Distrito Industrial', 'Chimeneas que respiran azufre', 'Coloso de Hierro'],
  ['Puente del Eclipse', 'El río corre hacia abajo, hacia el abismo', 'Salteador de Puentes'],
  ['Torres Gemelas', 'Dos agujas apuntan al cielo roto', 'Centinela Doble'],
  ['Estación Abandonada', 'El último tren nunca llegó', 'Maquinista Hueco'],
  ['Alcantarillas', 'La ciudad sangra por debajo', 'Nadador de Cieno'],
  ['Laboratorio Arcano', 'Aquí invocaron a los demonios', 'Cirujano de Almas'],
  ['Nido de Imps', 'El techo se mueve. Son cientos de ojos', 'Madre de Imps'],
  ['Barrera de Luz', 'El último escudo de Drearia', 'Devorador de Barreras'],
  ['Cementerio de Máquinas', 'Los robots también tuvieron alma', 'Titán Oxidado'],
  ['Templo Invertido', 'Rezas a un dios que ya no escucha', 'Sumo Sacerdote'],
  ['Skyline Carmesí', 'La ciudad arde en silencio', 'Halcón de Fuego'],
  ['Nexo Demoníaco', 'El corazón de la invocación', 'Nexo Viviente'],
  ['Puerta del Abismo', 'No mires demasiado tiempo', 'Guardián de la Puerta'],
  ['Distrito Cero', 'Donde todo empezó y nada terminó', 'Alfa Demoníaco'],
  ['Corazón de la Ciudad', 'Late. Está vivo. Te odia', 'Corazón Palpitante'],
  ['Palacio de Drearia', 'Los salones de la antigua realeza', 'Guardia Real Caído'],
  ['Trono del Rey Demonio', 'El trono está ocupado', 'Rey Demonio Menor'],
  ['Grieta Final', 'El cielo se parte en dos', 'Heraldo del Fin'],
  ['Alma del Núcleo', 'Drearia resiste. Demuestra por qué', 'Alma del Núcleo'],
];

/** Tema visual de cada fase (mundo variado: no todo es la misma ciudad) */
const stageThemes: StageTheme[] = [
  'city', 'city', 'city', 'woods',      // Plaza · Avenida · Callejón · Mercado
  'ruins', 'industrial', 'city', 'city', // Catedral · Distrito · Puente · Torres
  'industrial', 'cave', 'industrial', 'cave', // Estación · Alcantarillas · Lab · Nido
  'ruins', 'industrial', 'ruins', 'city', // Barrera · Cementerio · Templo · Skyline
  'abyss', 'abyss', 'city', 'abyss',     // Nexo · Puerta · Distrito Cero · Corazón
  'palace', 'palace', 'abyss', 'abyss',  // Palacio · Trono · Grieta · Alma
];

export const STAGES: StageDef[] = stageNames.map(([name, subtitle, boss], i) => {
  const corruption = (i + 1) / 24;
  const theme = stageThemes[i];
  const themeAccents: Record<StageTheme, string> = {
    city: '#ff5a8a', woods: '#8bff7a', ruins: '#ffe08a', industrial: '#6be4ff',
    cave: '#7dffb0', abyss: '#b06bff', palace: '#ffd166',
  };
  return {
    id: i + 1,
    name,
    subtitle,
    waves: 3 + Math.floor(i / 4),
    corruption,
    boss,
    theme,
    palette: {
      sky: `hsl(${268 - i * 4} ${38 + i}% ${12 + Math.round(i * 0.6)}%)`,
      fog: `hsla(${280 - i * 3} 60% ${18 + Math.round(i * 0.9)}% / 0.55)`,
      ground: `hsl(${250 + i * 2} 22% ${10 + Math.round(i * 0.4)}%)`,
      accent: themeAccents[theme],
    },
  };
});

export const STAGE_BY_ID: Record<number, StageDef> = Object.fromEntries(STAGES.map((s) => [s.id, s]));

export interface EnemyDef {
  id: string;
  name: string;
  hp: number;
  atk: number;
  speed: number;
  range: number;
  size: number;
  color: string;
  element: ElementId;
  boss: boolean;
  flying?: boolean;
}

export const ENEMY_TYPES: EnemyDef[] = [
  { id: 'imp', name: 'Imp Ceniciento', hp: 175, atk: 15, speed: 50, range: 46, size: 20, color: '#c25a3a', element: 'fire', boss: false },
  { id: 'stalker', name: 'Acechador', hp: 145, atk: 21, speed: 72, range: 52, size: 22, color: '#7a4fb0', element: 'dark', boss: false, flying: false },
  { id: 'brute', name: 'Bruto de Piedra', hp: 390, atk: 27, speed: 30, range: 58, size: 32, color: '#5c6b4a', element: 'earth', boss: false },
  { id: 'caster', name: 'Ojo Maldito', hp: 195, atk: 23, speed: 38, range: 240, size: 22, color: '#ff7ad9', element: 'summon', boss: false, flying: true },
  { id: 'elite', name: 'Élite Corrupto', hp: 640, atk: 33, speed: 55, range: 58, size: 27, color: '#ff8a3d', element: 'dark', boss: false },
  { id: 'boss', name: 'Jefe Demoníaco', hp: 1500, atk: 50, speed: 28, range: 74, size: 44, color: '#ff3b5c', element: 'dark', boss: true },
  // --- jefes con IA propia: cada uno pelea distinto ---
  { id: 'boss_brute', name: 'Coloso Rampante', hp: 3200, atk: 56, speed: 40, range: 70, size: 42, color: '#8bd06b', element: 'earth', boss: true },
  { id: 'boss_watcher', name: 'Vigía del Abismo', hp: 2300, atk: 42, speed: 34, range: 320, size: 36, color: '#ff7ad9', element: 'summon', boss: true, flying: true },
  { id: 'boss_reaper', name: 'Segador de Almas', hp: 2100, atk: 47, speed: 96, range: 62, size: 34, color: '#b06bff', element: 'dark', boss: true },
  { id: 'boss_knight', name: 'Caballero Herético', hp: 3600, atk: 48, speed: 26, range: 68, size: 38, color: '#6fe3ff', element: 'ice', boss: true },
];

export function maxPartyForDifficulty(d: DifficultyId): number {
  return DIFFICULTY_BY_ID[d].partyMax;
}

export function minPartyForDifficulty(d: DifficultyId): number {
  return DIFFICULTY_BY_ID[d].partyMin;
}

export const GACHA_COST = 2000;
export const GACHA_PITY_STEP = 10;
export const GACHA_PITY_MAX = 50;
export const FIRST_CLEAR_GOLD = 10000;
export const FIRST_CLEAR_GEMS = 150;

export function stageGoldReward(stageId: number, difficulty: DifficultyId): number {
  const base = 1500 + Math.round(((stageId - 1) * 900) / 23);
  return Math.round(base * DIFFICULTY_BY_ID[difficulty].rewardMult);
}

export function stageGemReward(stageId: number, difficulty: DifficultyId): number {
  const base = 2 + (stageId % 3);
  return Math.max(2, Math.round(base * DIFFICULTY_BY_ID[difficulty].rewardMult));
}

export function starsForCoreHp(ratio: number): 1 | 2 | 3 {
  if (ratio >= 0.8) return 3;
  if (ratio >= 0.5) return 2;
  return 1;
}

export const ELEMENT_ADVANTAGE: Partial<Record<ElementId, ElementId>> = {
  fire: 'ice', ice: 'lightning', lightning: 'fire', light: 'dark', dark: 'light',
  earth: 'poison', poison: 'wind', wind: 'earth',
};
