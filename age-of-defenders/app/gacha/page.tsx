'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GACHA_COST, GACHA_PITY_MAX, GACHA_PITY_STEP, HEROES, HERO_BY_ID } from '@/lib/data';
import { canAffordPull, gachaPool, performPulls, type PullResult } from '@/lib/save';
import { useActiveProfile } from '@/lib/use-active-profile';
import TopBar from '@/components/ui/TopBar';

interface PullView {
  result: PullResult;
  key: string;
  delay: number;
}

export default function GachaPage() {
  const profile = useActiveProfile();
  const [results, setResults] = useState<PullView[]>([]);
  const [toast, setToast] = useState('');
  const [pulling, setPulling] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2200);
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

  const { missingHeroes, missingSkins } = gachaPool(profile);
  const featured = missingHeroes[0] ?? HERO_BY_ID.alise;
  const pityLeft = Math.ceil((GACHA_PITY_MAX - profile.pity) / GACHA_PITY_STEP);
  const heroChance = Math.round((0.55 + (profile.pity / GACHA_PITY_MAX) * 0.45) * 100);

  const pull = (count: number) => {
    if (pulling) return;
    if (!canAffordPull(profile, count)) {
      setToast(`Necesitas ${(GACHA_COST * count).toLocaleString('es-PE')} rubíes blancos`);
      return;
    }
    setPulling(true);
    const pulled = performPulls(count);
    if (!pulled) {
      setToast('No se pudo realizar la tirada');
      setPulling(false);
      return;
    }
    setResults(
      pulled.map((result, i) => ({
        result,
        key: `${Date.now()}-${i}`,
        delay: i * 0.07,
      }))
    );
    setPulling(false);
  };

  const resultHero = (r: PullResult) => {
    if (r.kind === 'hero') return HERO_BY_ID[r.heroId];
    if (r.kind === 'skin') return HERO_BY_ID[r.heroId];
    return null;
  };

  return (
    <main className="screen screen-narrow">
      <TopBar profile={profile} />

      <section className="gacha-banner">
        <img
          className="gacha-banner-art"
          src={`/assets/characters/${featured.id}.png`}
          alt={featured.name}
        />
        <div>
          <div className="tag" style={{ borderColor: 'rgba(255,209,102,0.4)', color: 'var(--gold)' }}>
            Invocación demoníaca
          </div>
          <h1 className="gacha-title" style={{ marginTop: 8 }}>
            Llama a tus
            <br />
            Defensores
          </h1>
          <p className="gacha-sub">
            Cada tirada cuesta {GACHA_COST.toLocaleString('es-PE')} rubíes blancos y suma +10 de
            pity. A 50, héroe garantizado.
          </p>
        </div>
        <div className="pity-box">
          <div className="row-between">
            <span className="small bold">Pity {profile.pity}/{GACHA_PITY_MAX}</span>
            <span className="tiny muted">Garantizado en {pityLeft} tirada{pityLeft === 1 ? '' : 's'}</span>
          </div>
          <div className="pity-bar">
            <div className="pity-fill" style={{ width: `${(profile.pity / GACHA_PITY_MAX) * 100}%` }} />
          </div>
          <div className="row-between" style={{ marginTop: 6 }}>
            <span className="tiny muted">Prob. de héroe: {heroChance}%</span>
            <span className="tiny muted">
              Faltan {missingHeroes.length} héroes · {missingSkins.length} skins
            </span>
          </div>
        </div>
      </section>

      <div className="quick-actions">
        <button
          className="btn btn-primary btn-block"
          onClick={() => pull(1)}
          disabled={!canAffordPull(profile, 1)}
          style={{ flexDirection: 'column', gap: 2, padding: 14 }}
        >
          <span>Tirar ×1</span>
          <span className="tiny" style={{ opacity: 0.85 }}>
            {GACHA_COST.toLocaleString('es-PE')} rubíes
          </span>
        </button>
        <button
          className="btn btn-gold btn-block"
          onClick={() => pull(10)}
          disabled={!canAffordPull(profile, 10)}
          style={{ flexDirection: 'column', gap: 2, padding: 14 }}
        >
          <span>Tirar ×10</span>
          <span className="tiny" style={{ opacity: 0.8 }}>
            {(GACHA_COST * 10).toLocaleString('es-PE')} rubíes
          </span>
        </button>
      </div>

      <div className="row-between">
        <span className="chip chip-gem">
          <i className="icon-gem" />
          {profile.gems.toLocaleString('es-PE')}
        </span>
        <Link href="/hub" className="btn btn-ghost btn-sm">
          Volver al mapa
        </Link>
      </div>

      {results.length > 0 && (
        <section className="panel">
          <div className="panel-title" style={{ fontSize: 14 }}>
            Resultados de la invocación
          </div>
          <div className="pull-results" style={{ marginTop: 10 }}>
            {results.map((view) => {
              const hero = resultHero(view.result);
              const isHero = view.result.kind === 'hero';
              const isSkin = view.result.kind === 'skin';
              const skinId = view.result.kind === 'skin' ? view.result.skinId : 'base';
              return (
                <div
                  key={view.key}
                  className={`pull-card ${isHero ? 'rare' : ''}`}
                  style={{ animationDelay: `${view.delay}s` }}
                >
                  <div className="pull-portrait">
                    {hero ? (
                      <img
                        src={`/assets/characters/${hero.id}${skinId === 'base' ? '' : `-${skinId}`}.png`}
                        alt={hero.name}
                      />
                    ) : (
                      <div
                        style={{
                          height: '100%',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: 26,
                          color: 'var(--gold)',
                          fontWeight: 900,
                        }}
                      >
                        ✦
                      </div>
                    )}
                  </div>
                  <div className="small bold" style={{ marginTop: 6 }}>
                    {isHero && hero ? hero.name : isSkin && hero ? `${hero.name} · Skin` : 'Recursos'}
                  </div>
                  <div className="tiny muted">
                    {isHero && '¡Héroe desbloqueado!'}
                    {isSkin && 'Nueva forma desbloqueada'}
                    {view.result.kind === 'resources' &&
                      `+${view.result.gold.toLocaleString('es-PE')} oro · +${view.result.gems} rubíes`}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-title" style={{ fontSize: 13 }}>
          Detalles del banner
        </div>
        <ul className="small muted" style={{ marginTop: 6, lineHeight: 1.8, paddingLeft: 18 }}>
          <li>Coste: {GACHA_COST.toLocaleString('es-PE')} rubíes blancos por tirada.</li>
          <li>Pity: +{GACHA_PITY_STEP} por tirada, máximo {GACHA_PITY_MAX}. Al llegar, héroe garantizado y reinicio a 0.</li>
          <li>Probabilidad base de héroe 55%, aumenta con el pity.</li>
          <li>Si todos los héroes están desbloqueados, la tirada otorga skins o recursos.</li>
          <li>Puedes conseguir rubíes en las fases (2–4 por victoria) y con el bonus de primera victoria.</li>
        </ul>
      </section>

      {toast && <div className="game-toast">{toast}</div>}
    </main>
  );
}
