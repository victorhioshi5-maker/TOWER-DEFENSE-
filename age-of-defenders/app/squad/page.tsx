'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  DIFFICULTIES,
  DIFFICULTY_BY_ID,
  ELEMENTS,
  HEROES,
  ROLE_INFO,
  type DifficultyId,
  type HeroDef,
} from '@/lib/data';
import {
  activePalette,
  ownedSkins,
  setActiveSkin,
  setParty,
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

function portraitSrc(heroId: string, skinId: string): string {
  return `/assets/characters/${heroId}${skinId === 'base' ? '' : `-${skinId}`}.png`;
}

export default function SquadPage() {
  const router = useRouter();
  const profile = useActiveProfile();
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const [detail, setDetail] = useState<HeroDef | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    setDifficulty(readDifficulty());
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 1800);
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

  const diff = DIFFICULTY_BY_ID[difficulty];
  const maxParty = diff.partyMax;
  const party = profile.party;

  const toggleHero = (hero: HeroDef) => {
    if (!profile.unlocked.includes(hero.id)) {
      setToast('Héroe bloqueado: consíguelo en el gacha');
      return;
    }
    const has = party.includes(hero.id);
    if (has) {
      if (party.length <= diff.partyMin) {
        setToast(`Mínimo ${diff.partyMin} héroes en ${diff.name}`);
        return;
      }
      setParty(party.filter((id) => id !== hero.id));
      setToast(`${hero.name} fuera del escuadrón`);
    } else {
      if (party.length >= maxParty) {
        setToast(`Máximo ${maxParty} héroes en ${diff.name}`);
        return;
      }
      setParty([...party, hero.id]);
      setToast(`${hero.name} se une al escuadrón`);
    }
  };

  const cycleSkin = (hero: HeroDef) => {
    const owned = ownedSkins(profile, hero.id);
    const current = profile.activeSkin[hero.id] ?? 'base';
    const idx = owned.indexOf(current);
    const next = owned[(idx + 1) % owned.length];
    setActiveSkin(hero.id, next);
    const skinName =
      next === 'base' ? 'Forma base' : hero.skins.find((s) => s.id === next)?.name ?? next;
    setToast(`${hero.name}: ${skinName}`);
  };

  const changeDifficulty = (id: DifficultyId) => {
    setDifficulty(id);
    window.localStorage.setItem(DIFF_KEY, id);
  };

  const detailSkin = detail ? profile.activeSkin[detail.id] ?? 'base' : 'base';

  return (
    <main className="screen screen-narrow">
      <TopBar profile={profile} />

      <div>
        <h1 style={{ fontSize: 24, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          Escuadrón
        </h1>
        <p className="panel-sub">
          {party.length}/{maxParty} héroes · Toca un héroe para añadirlo o quitarlo. Cambia la
          dificultad para ampliar el cupo.
        </p>
      </div>

      <section className="panel">
        <div className="panel-title" style={{ fontSize: 13 }}>
          Dificultad del escuadrón
        </div>
        <div className="diff-scroll" style={{ marginTop: 8 }}>
          {DIFFICULTIES.map((d) => (
            <button
              key={d.id}
              className={`diff-card ${difficulty === d.id ? 'active' : ''}`}
              onClick={() => changeDifficulty(d.id)}
              style={{ minWidth: 128, padding: 9 }}
            >
              <div className="diff-name" style={{ fontSize: 12 }}>
                {d.name}
              </div>
              <div className="diff-party">{d.partyMin}–{d.partyMax}</div>
            </button>
          ))}
        </div>
      </section>

      <div className="row-between">
        <span className="tag">Cupo: {party.length}/${maxParty}</span>
        <span className="tag" style={{ color: party.length >= diff.partyMin ? 'var(--green)' : 'var(--danger)' }}>
          Mínimo {diff.partyMin} · {diff.name}
        </span>
      </div>

      <div className="hero-grid">
        {HEROES.map((hero) => {
          const unlocked = profile.unlocked.includes(hero.id);
          const selected = party.includes(hero.id);
          const skinId = profile.activeSkin[hero.id] ?? 'base';
          const palette = activePalette(profile, hero);
          return (
            <div
              key={hero.id}
              className={`hero-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`}
            >
              <div className="hero-portrait">
                <img
                  src={portraitSrc(hero.id, skinId)}
                  alt={`${hero.name}, ${hero.epithet}`}
                  style={{ background: `radial-gradient(circle at 50% 30%, ${palette.hair}55, #0a0612)` }}
                />
                {selected && <div className="hero-check">✓</div>}
                {!unlocked && <div className="hero-lock">Bloqueado</div>}
              </div>
              <div>
                <div className="hero-name">{hero.name}</div>
                <div className="hero-role">
                  {ROLE_INFO[hero.role].name} · {hero.weapon}
                </div>
              </div>
              <div className="hero-elements">
                {hero.elements.map((el) => (
                  <span
                    key={el}
                    className="elem-dot"
                    style={{ background: ELEMENTS[el].color, color: ELEMENTS[el].color }}
                    title={ELEMENTS[el].name}
                  />
                ))}
              </div>
              <div className="row" style={{ gap: 4 }}>
                <button
                  className="btn btn-sm"
                  style={{ flex: 1, padding: '6px 4px', fontSize: 9 }}
                  onClick={() => toggleHero(hero)}
                >
                  {selected ? 'Quitar' : 'Añadir'}
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '6px 7px', fontSize: 9 }}
                  onClick={() => cycleSkin(hero)}
                  title="Cambiar skin"
                >
                  Skin
                </button>
              </div>
              <button
                className="btn btn-ghost btn-sm"
                style={{ padding: '5px 4px', fontSize: 9 }}
                onClick={() => setDetail(hero)}
              >
                Detalles
              </button>
            </div>
          );
        })}
      </div>

      <div className="quick-actions">
        <Link href="/hub" className="btn btn-ghost">
          Volver al mapa
        </Link>
        <button
          className="btn btn-primary"
          onClick={() => router.push('/hub')}
          disabled={party.length < diff.partyMin}
        >
          Listo
        </button>
      </div>

      {toast && <div className="game-toast">{toast}</div>}

      {detail && (
        <div className="overlay" onClick={() => setDetail(null)}>
          <div className="overlay-card" onClick={(e) => e.stopPropagation()}>
            <div className="overlay-kicker">{ROLE_INFO[detail.role].name}</div>
            <div className="overlay-title" style={{ fontSize: 20 }}>
              {detail.name}
            </div>
            <div className="center small muted" style={{ marginTop: 2 }}>
              {detail.epithet}
            </div>

            <div className="row" style={{ marginTop: 14, gap: 14 }}>
              <div style={{ flex: '0 0 116px' }}>
                <div className="hero-portrait" style={{ aspectRatio: '1 / 1.1' }}>
                  <img
                    src={portraitSrc(detail.id, detailSkin)}
                    alt={detail.name}
                    style={{
                      background: `radial-gradient(circle at 50% 30%, ${activePalette(profile, detail).hair}55, #0a0612)`,
                    }}
                  />
                </div>
                <button
                  className="btn btn-ghost btn-sm btn-block"
                  style={{ marginTop: 6, fontSize: 9 }}
                  onClick={() => cycleSkin(detail)}
                >
                  Cambiar skin ({ownedSkins(profile, detail.id).length})
                </button>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="small bold">
                  {detail.weapon}
                </div>
                <div className="row" style={{ gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                  {detail.elements.map((el) => (
                    <span key={el} className="tag" style={{ color: ELEMENTS[el].color }}>
                      {ELEMENTS[el].icon} {ELEMENTS[el].name}
                    </span>
                  ))}
                </div>
                <div className="small muted" style={{ marginTop: 8, lineHeight: 1.5 }}>
                  {ROLE_INFO[detail.role].desc}
                </div>
                <div className="row" style={{ gap: 6, marginTop: 8 }}>
                  <span className="tag">HP {detail.stats.hp}</span>
                  <span className="tag">ATK {detail.stats.atk}</span>
                  <span className="tag">ALC {detail.stats.range}</span>
                </div>
              </div>
            </div>

            <div className="panel" style={{ marginTop: 12, padding: 12 }}>
              <div className="panel-title" style={{ fontSize: 13, color: 'var(--gold)' }}>
                Burst · {detail.burst.name}
              </div>
              <p className="small muted" style={{ marginTop: 4, lineHeight: 1.5 }}>
                {detail.burst.desc}
              </p>
            </div>

            <div className="panel" style={{ marginTop: 8, padding: 12 }}>
              <div className="panel-title" style={{ fontSize: 13 }}>
                Árbol de habilidades
              </div>
              <div className="grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginTop: 8 }}>
                {detail.tree.map((branch) => (
                  <div key={branch.name} style={{ minWidth: 0 }}>
                    <div className="tiny bold" style={{ color: 'var(--cyan)' }}>
                      {branch.name}
                    </div>
                    {branch.nodes.map((node) => (
                      <div key={node.name} className="tiny muted" style={{ marginTop: 3, lineHeight: 1.3 }}>
                        · {node.name}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            <button className="btn btn-primary btn-block" style={{ marginTop: 12 }} onClick={() => setDetail(null)}>
              Cerrar
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
