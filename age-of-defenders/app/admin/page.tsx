'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { DIFFICULTIES, STAGES, type DifficultyId } from '@/lib/data';
import {
  grantResources,
  setPity,
  toggleInvincible,
  unlockAllContent,
} from '@/lib/save';
import { useActiveProfile } from '@/lib/use-active-profile';
import TopBar from '@/components/ui/TopBar';

const DIFF_KEY = 'aod.difficulty';

function readDifficulty(): DifficultyId {
  if (typeof window === 'undefined') return 'normal';
  const stored = window.localStorage.getItem(DIFF_KEY);
  if (stored && DIFFICULTIES.some((d) => d.id === stored)) return stored as DifficultyId;
  return 'normal';
}

export default function AdminPage() {
  const router = useRouter();
  const profile = useActiveProfile();
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const [toast, setToast] = useState('');

  useEffect(() => {
    setDifficulty(readDifficulty());
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!profile) {
    return (
      <main className="screen screen-narrow">
        <div className="panel center">
          <div className="panel-title">No hay perfil activo</div>
          <Link href="/" className="btn btn-primary btn-block" style={{ marginTop: 12 }}>
            Volver al título
          </Link>
        </div>
      </main>
    );
  }

  if (!profile.isAdmin) {
    return (
      <main className="screen screen-narrow">
        <TopBar profile={profile} />
        <div className="panel center">
          <div className="panel-title">Acceso restringido</div>
          <p className="panel-sub">
            Este perfil no tiene permisos de administrador. Crea un perfil con la opción «Perfil
            Admin» desde la pantalla de título.
          </p>
          <Link href="/hub" className="btn btn-primary btn-block" style={{ marginTop: 12 }}>
            Volver al mapa
          </Link>
        </div>
      </main>
    );
  }

  const changeDifficulty = (id: DifficultyId) => {
    setDifficulty(id);
    window.localStorage.setItem(DIFF_KEY, id);
  };

  const jump = (stageId: number) => {
    window.localStorage.setItem('aod.stage', String(stageId));
    router.push(`/game?stage=${stageId}&difficulty=${difficulty}`);
  };

  return (
    <main className="screen screen-narrow">
      <TopBar profile={profile} />

      <div>
        <h1 style={{ fontSize: 22, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          Panel Admin
        </h1>
        <p className="panel-sub">
          Herramientas de prueba para el perfil «{profile.name}». Los cambios se guardan al
          instante.
        </p>
      </div>

      <section className="panel">
        <div className="panel-title">Recursos</div>
        <div className="panel-sub">Suma rápida o llena los contadores.</div>
        <div className="admin-grid" style={{ marginTop: 10 }}>
          <button
            className="admin-btn"
            onClick={() => {
              grantResources(10000, 0);
              setToast('+10,000 oro');
            }}
          >
            +10,000 oro
          </button>
          <button
            className="admin-btn"
            onClick={() => {
              grantResources(100000, 0);
              setToast('+100,000 oro');
            }}
          >
            +100,000 oro
          </button>
          <button
            className="admin-btn"
            onClick={() => {
              grantResources(0, 1000);
              setToast('+1,000 rubíes');
            }}
          >
            +1,000 rubíes
          </button>
          <button
            className="admin-btn"
            onClick={() => {
              grantResources(0, 10000);
              setToast('+10,000 rubíes');
            }}
          >
            +10,000 rubíes
          </button>
          <button
            className="admin-btn"
            style={{ gridColumn: '1 / -1' }}
            onClick={() => {
              grantResources(999999, 999999);
              setToast('Recursos al máximo');
            }}
          >
            Llenar todo (999,999)
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="row-between">
          <div>
            <div className="panel-title">Pity del gacha</div>
            <div className="panel-sub">De 0 a 50, en pasos de 10.</div>
          </div>
          <span className="chip chip-gem">{profile.pity}/50</span>
        </div>
        <div className="pity-buttons" style={{ marginTop: 10 }}>
          {[0, 10, 20, 30, 40, 50].map((value) => (
            <button
              key={value}
              className={`btn btn-sm ${profile.pity === value ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                setPity(value);
                setToast(`Pity fijado en ${value}`);
              }}
            >
              {value}
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-title">Desbloqueos</div>
        <div className="panel-sub">
          Desbloquea a los 12 Defensores y todas sus skins/formas.
        </div>
        <button
          className="btn btn-gold btn-block"
          style={{ marginTop: 10 }}
          onClick={() => {
            unlockAllContent();
            setToast('12 héroes y todas las skins desbloqueados');
          }}
        >
          Desbloquear todo
        </button>
        <div className="row" style={{ marginTop: 8, gap: 6, flexWrap: 'wrap' }}>
          <span className="tag">{profile.unlocked.length}/12 héroes</span>
          <span className="tag">
            {Object.values(profile.skins).reduce((acc, arr) => acc + arr.length, 0)}/24 skins
          </span>
        </div>
      </section>

      <section className="panel">
        <div className="row-between">
          <div>
            <div className="panel-title">Invencibilidad</div>
            <div className="panel-sub">
              El núcleo y los héroes no reciben daño durante la partida.
            </div>
          </div>
          <button
            className={`btn btn-sm ${profile.adminInvincible ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              toggleInvincible();
              setToast(profile.adminInvincible ? 'Invencibilidad desactivada' : 'Invencibilidad activada');
            }}
          >
            {profile.adminInvincible ? 'Activada' : 'Desactivada'}
          </button>
        </div>
        <p className="tiny muted" style={{ marginTop: 8 }}>
          Además, durante la partida verás el botón «Matar oleada» en el HUD.
        </p>
      </section>

      <section className="panel">
        <div className="panel-title">Salto directo</div>
        <div className="panel-sub">Elige dificultad y fase. Se ignora el desbloqueo progresivo.</div>
        <div className="diff-scroll" style={{ marginTop: 8 }}>
          {DIFFICULTIES.map((d) => (
            <button
              key={d.id}
              className={`diff-card ${difficulty === d.id ? 'active' : ''}`}
              onClick={() => changeDifficulty(d.id)}
              style={{ minWidth: 118, padding: 8 }}
            >
              <div className="diff-name" style={{ fontSize: 11 }}>
                {d.name}
              </div>
              <div className="diff-party">
                {d.partyMin}–{d.partyMax}
              </div>
            </button>
          ))}
        </div>
        <div className="stage-jump" style={{ marginTop: 10 }}>
          {STAGES.map((stage) => (
            <button key={stage.id} className="jump-btn" onClick={() => jump(stage.id)}>
              {stage.id}
            </button>
          ))}
        </div>
        <p className="tiny muted" style={{ marginTop: 8 }}>
          Selecciona la fase con tu escuadrón actual ({profile.party.length} héroes). En Desastre
          todos los enemigos son jefes.
        </p>
      </section>

      <Link href="/hub" className="btn btn-ghost btn-block">
        Volver al mapa
      </Link>

      {toast && <div className="game-toast">{toast}</div>}
    </main>
  );
}
