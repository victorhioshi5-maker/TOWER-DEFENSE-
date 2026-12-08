'use client';

// ---------------------------------------------------------------------------
// Capa de guardado local multi-perfil.
//
// Diseñada para conectarse a Supabase después: toda la lectura/escritura pasa
// por el repositorio `SaveRepository`. Para migrar:
//   1. Implementa `SupabaseRepository` con la misma interfaz usando el SDK.
//   2. Cambia `getRepository()` para devolver el adaptador remoto.
//   3. Añade las claves en .env.local (NUNCA en el repo) y sincroniza en
//      `flushRemote()` tras cada mutación.
// El esquema de datos (SaveData/Profile) es el contrato que viaja a la nube.
// ---------------------------------------------------------------------------

import {
  DIFFICULTY_BY_ID,
  DIFFICULTIES,
  FIRST_CLEAR_GEMS,
  FIRST_CLEAR_GOLD,
  GACHA_COST,
  GACHA_PITY_MAX,
  GACHA_PITY_STEP,
  HEROES,
  HERO_BY_ID,
  STAGES,
  stageGemReward,
  stageGoldReward,
  starsForCoreHp,
  type DifficultyId,
  type HeroDef,
} from './data';

export interface StageProgress {
  stars: number;
  clears: number;
  bestDifficulty: DifficultyId;
}

export interface Profile {
  id: string;
  name: string;
  isAdmin: boolean;
  createdAt: number;
  gold: number;
  gems: number;
  pity: number;
  unlocked: string[];
  skins: Record<string, string[]>;
  activeSkin: Record<string, string>;
  party: string[];
  progress: Record<string, StageProgress>;
  firstClears: number[];
  adminInvincible: boolean;
}

export interface SaveData {
  version: 1;
  activeProfileId: string | null;
  profiles: Profile[];
}

export interface SaveRepository {
  read(): SaveData | null;
  write(data: SaveData): void;
}

class LocalStorageRepository implements SaveRepository {
  read(): SaveData | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SaveData;
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.profiles)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  write(data: SaveData): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Almacenamiento lleno o bloqueado: el juego sigue funcionando en memoria.
    }
  }
}

// class SupabaseRepository implements SaveRepository { ... } // TODO: conectar Supabase
// const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

const SAVE_KEY = 'aod.save.v1';
const MEMORY_FALLBACK: SaveData = { version: 1, activeProfileId: null, profiles: [] };

let repository: SaveRepository = new LocalStorageRepository();
let cache: SaveData | null = null;

export function getRepository(): SaveRepository {
  return repository;
}

// Permite inyectar un adaptador remoto (Supabase) sin tocar la UI.
export function setRepository(next: SaveRepository): void {
  repository = next;
  cache = null;
}

export function emptySave(): SaveData {
  return { version: 1, activeProfileId: null, profiles: [] };
}

export function loadSave(): SaveData {
  if (cache) return cache;
  const stored = repository.read();
  cache = stored ?? MEMORY_FALLBACK;
  return cache;
}

function persist(data: SaveData): SaveData {
  cache = data;
  repository.write(data);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('aod:save'));
  }
  return data;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function getActiveProfile(): Profile | null {
  const save = loadSave();
  if (!save.activeProfileId) return null;
  return save.profiles.find((p) => p.id === save.activeProfileId) ?? null;
}

export function updateActiveProfile(patch: Partial<Profile>): Profile | null {
  const save = loadSave();
  const idx = save.profiles.findIndex((p) => p.id === save.activeProfileId);
  if (idx < 0) return null;
  const next = { ...save.profiles[idx], ...patch };
  const profiles = [...save.profiles];
  profiles[idx] = next;
  persist({ ...save, profiles });
  return next;
}

export function createProfile(name: string, isAdmin = false): Profile {
  const save = loadSave();
  const trimmed = name.trim().slice(0, 18) || 'Defensor';
  const profile: Profile = {
    id: uid(),
    name: trimmed,
    isAdmin,
    createdAt: Date.now(),
    gold: 3000,
    gems: 2000,
    pity: 0,
    unlocked: ['alise', 'aria', 'erian'],
    skins: {},
    activeSkin: {},
    party: ['alise', 'aria', 'erian'],
    progress: {},
    firstClears: [],
    adminInvincible: false,
  };
  const profiles = [...save.profiles, profile];
  persist({ ...save, profiles, activeProfileId: profile.id });
  return profile;
}

export function deleteProfile(id: string): void {
  const save = loadSave();
  const profiles = save.profiles.filter((p) => p.id !== id);
  const activeProfileId =
    save.activeProfileId === id ? (profiles[0]?.id ?? null) : save.activeProfileId;
  persist({ ...save, profiles, activeProfileId });
}

export function selectProfile(id: string): Profile | null {
  const save = loadSave();
  if (!save.profiles.some((p) => p.id === id)) return null;
  persist({ ...save, activeProfileId: id });
  return getActiveProfile();
}

export function createGuestProfile(): Profile {
  return createProfile('Invitado', false);
}

// ---------------------------------------------------------------------------
// Progresión
// ---------------------------------------------------------------------------

export interface VictoryReward {
  stars: 1 | 2 | 3;
  gold: number;
  gems: number;
  firstClear: boolean;
  totalGold: number;
  totalGems: number;
}

export function recordVictory(
  stageId: number,
  difficulty: DifficultyId,
  coreRatio: number
): VictoryReward | null {
  const save = loadSave();
  const idx = save.profiles.findIndex((p) => p.id === save.activeProfileId);
  if (idx < 0) return null;
  const profile = save.profiles[idx];
  const stars = starsForCoreHp(coreRatio);
  const baseGold = stageGoldReward(stageId, difficulty);
  const baseGems = stageGemReward(stageId, difficulty);
  const firstClear = !profile.firstClears.includes(stageId);
  const gold = baseGold + (firstClear ? FIRST_CLEAR_GOLD : 0);
  const gems = baseGems + (firstClear ? FIRST_CLEAR_GEMS : 0);

  const prev = profile.progress[String(stageId)];
  const best = prev?.stars ?? 0;
  const bestDifficulty = prev?.bestDifficulty;
  const diffRank = (d: DifficultyId) => DIFFICULTIES.findIndex((x) => x.id === d);
  const progress = {
    ...profile.progress,
    [String(stageId)]: {
      stars: Math.max(best, stars),
      clears: (prev?.clears ?? 0) + 1,
      bestDifficulty:
        bestDifficulty && diffRank(bestDifficulty) >= diffRank(difficulty)
          ? bestDifficulty
          : difficulty,
    },
  };
  const firstClears = firstClear ? [...profile.firstClears, stageId] : profile.firstClears;
  const nextProfile: Profile = {
    ...profile,
    gold: profile.gold + gold,
    gems: profile.gems + gems,
    progress,
    firstClears,
  };
  const profiles = [...save.profiles];
  profiles[idx] = nextProfile;
  persist({ ...save, profiles });
  return {
    stars,
    gold: baseGold,
    gems: baseGems,
    firstClear,
    totalGold: gold,
    totalGems: gems,
  };
}

export function setParty(heroIds: string[]): Profile | null {
  return updateActiveProfile({ party: heroIds });
}

export function setActiveSkin(heroId: string, skinId: string): Profile | null {
  const profile = getActiveProfile();
  if (!profile) return null;
  return updateActiveProfile({
    activeSkin: { ...profile.activeSkin, [heroId]: skinId },
  });
}

export function ownedSkins(profile: Profile, heroId: string): string[] {
  return ['base', ...(profile.skins[heroId] ?? [])];
}

// ---------------------------------------------------------------------------
// Gacha
// ---------------------------------------------------------------------------

export type PullResult =
  | { kind: 'hero'; heroId: string; guaranteed: boolean }
  | { kind: 'skin'; heroId: string; skinId: string; guaranteed: false }
  | { kind: 'resources'; gold: number; gems: number; guaranteed: false };

function randomOf<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function gachaPool(profile: Profile) {
  const missingHeroes = HEROES.filter((h) => !profile.unlocked.includes(h.id));
  const missingSkins: Array<{ heroId: string; skinId: string }> = [];
  for (const hero of HEROES) {
    if (!profile.unlocked.includes(hero.id)) continue;
    const owned = profile.skins[hero.id] ?? [];
    for (const skin of hero.skins) {
      if (!owned.includes(skin.id)) missingSkins.push({ heroId: hero.id, skinId: skin.id });
    }
  }
  return { missingHeroes, missingSkins };
}

export function canAffordPull(profile: Profile, count = 1): boolean {
  return profile.gems >= GACHA_COST * count;
}

/**
 * Realiza `count` tiradas. Cada tirada suma +10 de pity (máx. 50).
 * Al llegar a 50 la tirada es un héroe garantizado y el pity vuelve a 0.
 */
export function performPulls(count: number): PullResult[] | null {
  const save = loadSave();
  const idx = save.profiles.findIndex((p) => p.id === save.activeProfileId);
  if (idx < 0) return null;
  let profile = save.profiles[idx];
  const totalCost = GACHA_COST * count;
  if (profile.gems < totalCost) return null;

  const results: PullResult[] = [];
  let pity = profile.pity;
  let unlocked = [...profile.unlocked];
  const skins = { ...profile.skins };
  let gold = profile.gold;
  let gems = profile.gems - totalCost;

  for (let i = 0; i < count; i++) {
    pity = Math.min(GACHA_PITY_MAX, pity + GACHA_PITY_STEP);
    const { missingHeroes, missingSkins } = gachaPool({ ...profile, unlocked, skins });
    const guaranteed = pity >= GACHA_PITY_MAX || missingSkins.length === 0;
    let result: PullResult;

    if (guaranteed && missingHeroes.length > 0) {
      const hero = randomOf(missingHeroes);
      unlocked = [...unlocked, hero.id];
      result = { kind: 'hero', heroId: hero.id, guaranteed: true };
      pity = 0;
    } else {
      const heroChance = 0.55 + (pity / GACHA_PITY_MAX) * 0.45;
      const roll = Math.random();
      if (missingHeroes.length > 0 && roll < heroChance) {
        const hero = randomOf(missingHeroes);
        unlocked = [...unlocked, hero.id];
        result = { kind: 'hero', heroId: hero.id, guaranteed: false };
      } else if (missingSkins.length > 0 && roll < heroChance + 0.28) {
        const pick = randomOf(missingSkins);
        skins[pick.heroId] = [...(skins[pick.heroId] ?? []), pick.skinId];
        result = { kind: 'skin', heroId: pick.heroId, skinId: pick.skinId, guaranteed: false };
      } else {
        const g = 800 + Math.floor(Math.random() * 1200);
        const r = 40 + Math.floor(Math.random() * 80);
        gold += g;
        gems += r;
        result = { kind: 'resources', gold: g, gems: r, guaranteed: false };
      }
    }
    results.push(result);
  }

  // Mantener el escuadrón válido si un héroe nuevo entra al roster.
  const nextProfile: Profile = {
    ...profile,
    gold,
    gems,
    pity,
    unlocked,
    skins,
  };
  const profiles = [...save.profiles];
  profiles[idx] = nextProfile;
  persist({ ...save, profiles });
  return results;
}

export function setPity(value: number): Profile | null {
  const clamped = Math.max(0, Math.min(GACHA_PITY_MAX, Math.round(value / 10) * 10));
  return updateActiveProfile({ pity: clamped });
}

export function grantResources(gold: number, gems: number): Profile | null {
  const p = getActiveProfile();
  if (!p) return null;
  return updateActiveProfile({ gold: p.gold + gold, gems: p.gems + gems });
}

export function unlockAllContent(): Profile | null {
  const p = getActiveProfile();
  if (!p) return null;
  const skins: Record<string, string[]> = {};
  for (const hero of HEROES) skins[hero.id] = hero.skins.map((s) => s.id);
  return updateActiveProfile({
    unlocked: HEROES.map((h) => h.id),
    skins,
    party: p.party.length ? p.party : HEROES.slice(0, 3).map((h) => h.id),
  });
}

export function toggleInvincible(): Profile | null {
  const p = getActiveProfile();
  if (!p) return null;
  return updateActiveProfile({ adminInvincible: !p.adminInvincible });
}

export function heroUnlocked(profile: Profile, hero: HeroDef): boolean {
  return profile.unlocked.includes(hero.id);
}

export function activePalette(profile: Profile | null, hero: HeroDef) {
  if (!profile) return hero.palette;
  const skinId = profile.activeSkin[hero.id];
  if (!skinId || skinId === 'base') return hero.palette;
  const skin = hero.skins.find((s) => s.id === skinId);
  return skin ? skin.palette : hero.palette;
}

export function totalStars(profile: Profile): number {
  return STAGES.reduce((acc, s) => acc + (profile.progress[String(s.id)]?.stars ?? 0), 0);
}

export function nextUnclearedStage(profile: Profile): number {
  for (const stage of STAGES) {
    if (!profile.firstClears.includes(stage.id)) return stage.id;
  }
  return 24;
}

export function difficultyLabel(id: DifficultyId): string {
  return DIFFICULTY_BY_ID[id].name;
}
