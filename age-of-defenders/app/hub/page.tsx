'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  DIFFICULTIES,
  DIFFICULTY_BY_ID,
  HERO_BY_ID,
  STAGES,
  type DifficultyId,
} from '@/lib/data';
import { totalStars } from '@/lib/save';
import { useActiveProfile } from '@/lib/use-active-profile';
import TopBar from '@/components/ui/TopBar';
import HeroPortrait from '@/components/ui/HeroPortrait';

const DIFF_KEY = 'aod.difficulty';

function readDifficulty(): DifficultyId {
  if (typeof window === 'undefined') return 'normal';
  const stored = window.localStorage.getItem(DIFF_KEY);
  if (stored && DIFFICULTIES.some((d) => d.id === stored)) return stored as DifficultyId;
  return 'normal';
}

export default function HubPage() {
  const router = useRouter();
  const profile = useActiveProfile();
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const [selectedStage, setSelectedStage] = useState(1);

  useEffect(() => {
    setDifficulty(readDifficulty());
    const storedStage = Number(window.localStorage.getItem('aod.stage'));
    if (storedStage >= 1 && storedStage <= 24) setSelectedStage(storedStage);
  }, []);

  useEffect(() => {
    if (profile && !window.localStorage.getItem('aod.stage')) {
      setSelectedStage(Math.min(24, profile.firstClears.length + 1));
    }
  }, [profile]);

  const diff = DIFFICULTY_BY_ID[difficulty];
  const stage = STAGES.find((s) => s.id === selectedStage) ?? STAGES[0];

  const unlockedStages = new Set<number>();
  if (profile) {
    unlockedStages.add(1);
    for (let i = 2; i <= 24; i++) {
      if (profile.firstClears.includes(i - 1) || profile.isAdmin) unlockedStages.add(i);
    }
  }

  if (!profile) {
    return (
      <main className="screen screen-narrow">
        <div className="panel center">
          <div className="panel-title">No hay perfil activo</div>
          <p className="panel-sub">Crea o selecciona un perfil para comenzar.</p>
          <Link href="/" className="btn btn-primary btn-block" style={{ marginTop: 12 }}>
            Volver al título
          </Link>
        </div>
      </main>
    );
  }

  const partyOk =
    profile.party.length >= diff.partyMin && profile.party.length <= diff.partyMax;

  const changeDifficulty = (id: DifficultyId) => {
    setDifficulty(id);
    window.localStorage.setItem(DIFF_KEY, id);
  };

  const chooseStage = (id: number) => {
    if (!unlockedStages.has(id)) return;
    setSelectedStage(id);
    window.localStorage.setItem('aod.stage', String(id));
  };

  const deploy = () => {
    if (!partyOk) {
      router.push('/squad');
      return;
    }
    router.push(`/game?stage=${selectedStage}&difficulty=${difficulty}`);
  };

  return (
    <main className="screen">
      <TopBar profile={profile} />

      <section className="hero-banner">
        <HeroPortrait
          hero={HERO_BY_ID.alise}
          className="hero-banner-art"
          alt="Alise, Defensora de Drearia"
        />
        <div className="tag" style={{ alignSelf: 'flex-start', position: 'relative' }}>
          Capítulo 1 · Ciudad
        </div>
        <h1>Drearia resiste</h1>
        <p>
          La ciudad fue corrompida cuando la ciencia invocó a los demonios. Defiende el núcleo,
          limpia las 24 fases y recupera el alma de Drearia.
        </p>
      </section>

      <div className="stat-row">
        <div className="stat-box">
          <b>{totalStars(profile)}</b>
          <span>Estrellas</span>
        </div>
        <div className="stat-box">
          <b>{profile.firstClears.length}/24</b>
          <span>Fases</span>
        </div>
        <div className="stat-box">
          <b>{profile.unlocked.length}/12</b>
          <span>Defensores</span>
        </div>
      </div>

      <section className="panel">
        <div className="row-between">
          <div>
            <div className="panel-title">Dificultad</div>
            <div className="panel-sub">
              Escuadrón de {diff.partyMin}
              {diff.partyMax !== diff.partyMin ? ` a ${diff.partyMax}` : ''} · Recompensas ×
              {diff.rewardMult}
            </div>
          </div>
          <span className="chip">{profile.party.length} en escuadrón</span>
        </div>
        <div className="diff-scroll" style={{ marginTop: 10 }}>
          {DIFFICULTIES.map((d) => (
            <button
              key={d.id}
              className={`diff-card ${difficulty === d.id ? 'active' : ''}`}
              onClick={() => changeDifficulty(d.id)}
            >
              <div className="diff-name">{d.name}</div>
              <div className="diff-desc">{d.desc}</div>
              <div className="diff-party">
                {d.partyMin === d.partyMax ? `${d.partyMin} héroes` : `${d.partyMin}–${d.partyMax} héroes`}
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="row-between">
          <div>
            <div className="panel-title">Mapa de la Ciudad</div>
            <div className="panel-sub">
              La corrupción crece con cada fase. Superar una fase desbloquea la siguiente.
            </div>
          </div>
          <span className="tag">24 fases</span>
        </div>
        <div className="stage-grid" style={{ marginTop: 12 }}>
          {STAGES.map((s) => {
            const unlocked = unlockedStages.has(s.id);
            const stars = profile.progress[String(s.id)]?.stars ?? 0;
            return (
              <button
                key={s.id}
                className={`stage-node ${unlocked ? '' : 'locked'} ${
                  selectedStage === s.id ? 'current' : ''
                } ${stars > 0 ? 'cleared' : ''}`}
                onClick={() => chooseStage(s.id)}
                aria-label={`Fase ${s.id}: ${s.name}`}
              >
                <div className="stage-num">{s.id}</div>
                <div className="stage-name">{s.name}</div>
                <div className="stage-stars">
                  {unlocked ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : 'LOCK'}
                </div>
                <div className="stage-corrupt" style={{ opacity: 0.2 + s.corruption * 0.8 }} />
              </button>
            );
          })}
        </div>
      </section>

      <section className="panel stage-detail">
        <div className="stage-detail-art" style={{ color: stage.palette.accent }}>
          {String(stage.id).padStart(2, '0')}
        </div>
        <div className="stage-detail-body">
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <span className="tag">Fase {stage.id}</span>
            <span className="tag" style={{ color: stage.palette.accent }}>
              Corrupción {Math.round(stage.corruption * 100)}%
            </span>
          </div>
          <h2 style={{ fontSize: 18, marginTop: 6 }}>{stage.name}</h2>
          <p className="small muted" style={{ marginTop: 2, lineHeight: 1.45 }}>
            {stage.subtitle}. {stage.waves} oleadas · Jefe: {stage.boss}
          </p>
          <div className="row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 6 }}>
            <span className="tag">Dificultad: {diff.name}</span>
            <span className="tag">{partyOk ? 'Escuadrón listo' : 'Escuadrón incompleto'}</span>
          </div>
        </div>
      </section>

      <div className="quick-actions">
        <button className="quick-action" onClick={() => router.push('/squad')}>
          <div className="quick-icon">⚔</div>
          <div>
            <b>Escuadrón</b>
            <span>
              {profile.party.length}/{diff.partyMax} héroes
            </span>
          </div>
        </button>
        <button className="quick-action" onClick={() => router.push('/gacha')}>
          <div className="quick-icon">✦</div>
          <div>
            <b>Gacha</b>
            <span>Pity {profile.pity}/50</span>
          </div>
        </button>
      </div>

      <button
        className="btn btn-primary btn-block"
        style={{ padding: 16, fontSize: 15 }}
        onClick={deploy}
      >
        {partyOk ? 'Desplegar escuadrón' : 'Completar escuadrón'}
      </button>

      {profile.isAdmin && (
        <button className="btn btn-ghost btn-block" onClick={() => router.push('/admin')}>
          Panel Admin
        </button>
      )}

      <div className="tiny muted center">
        Progreso guardado localmente en el perfil «{profile.name}»
      </div>
    </main>
  );
}
