'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  DIFFICULTY_BY_ID,
  HERO_BY_ID,
  STAGE_BY_ID,
  type DifficultyId,
  type HeroDef,
} from '@/lib/data';
import { activePalette, getActiveProfile, recordVictory, type VictoryReward } from '@/lib/save';
import { GameEngine, type HudState, type UpgradeChoice } from '@/lib/game-engine';
import type { Palette } from '@/lib/game-types';
import HeroPortrait from '@/components/ui/HeroPortrait';
import Joystick from './Joystick';

type Phase = 'loading' | 'playing' | 'upgrade' | 'victory' | 'defeat' | 'paused' | 'invalid';

const DEFAULT_HUD: HudState = {
  wave: 1,
  totalWaves: 1,
  coreHp: 1,
  coreMax: 1,
  enemies: 0,
  heroes: [],
  active: 0,
  burstReady: false,
  attackCd: 0,
  dodgeCd: 0,
  skill1Cd: 0,
  skill2Cd: 0,
  combo: 0,
  isAdmin: false,
  invincible: false,
  corruption: 0,
  paused: false,
  time: 0,
  damage: 0,
  dps: 0,
  autoSkill: false,
  autoMove: false,
  boss: null,
};

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function cdPct(value: number, max: number): number {
  return Math.max(0, Math.min(100, (value / max) * 100));
}

export default function GameClient() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudState>(DEFAULT_HUD);
  const [phase, setPhase] = useState<Phase>('loading');
  const [choices, setChoices] = useState<UpgradeChoice[]>([]);
  const [reward, setReward] = useState<VictoryReward | null>(null);
  const [toast, setToast] = useState('');
  const [toastKey, setToastKey] = useState(0);
  const [rotateDismissed, setRotateDismissed] = useState(false);
  const [invalidReason, setInvalidReason] = useState('');
  /** Ocultar la interfaz para ver la acción sin estorbos */
  const [hudHidden, setHudHidden] = useState(false);
  const [context, setContext] = useState<{ stageId: number; difficulty: DifficultyId; hero: HeroDef | null }>({
    stageId: 1,
    difficulty: 'normal',
    hero: null,
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const stageId = Number(params.get('stage')) || 1;
    const rawDiff = params.get('difficulty');
    const difficulty = (rawDiff && DIFFICULTY_BY_ID[rawDiff as DifficultyId]
      ? rawDiff
      : 'normal') as DifficultyId;
    const stage = STAGE_BY_ID[stageId];
    const diff = DIFFICULTY_BY_ID[difficulty];

    if (!stage) {
      setInvalidReason('La fase indicada no existe.');
      setPhase('invalid');
      return;
    }

    const profile = getActiveProfile();
    if (!profile) {
      router.replace('/');
      return;
    }

    let party = profile.party
      .map((id) => HERO_BY_ID[id])
      .filter((h): h is HeroDef => Boolean(h) && profile.unlocked.includes(h.id));
    if (party.length === 0) {
      party = profile.unlocked.map((id) => HERO_BY_ID[id]).filter(Boolean).slice(0, 3);
    }
    if (party.length < diff.partyMin) {
      setInvalidReason(
        `Necesitas al menos ${diff.partyMin} héroes para ${diff.name}. Tu escuadrón tiene ${party.length}.`
      );
      setPhase('invalid');
      return;
    }
    if (party.length > diff.partyMax) party = party.slice(0, diff.partyMax);

    const palettes: Palette[] = party.map((h) => activePalette(profile, h));
    const skinIds = party.map((h) => profile.activeSkin[h.id] ?? 'base');
    const canvas = canvasRef.current;
    if (!canvas) return;

    setContext({ stageId, difficulty, hero: party[0] ?? null });

    const engine = new GameEngine(canvas, {
      stage,
      difficulty: diff,
      party,
      palettes,
      skinIds,
      isAdmin: profile.isAdmin,
      invincible: profile.adminInvincible,
      onEvent: (event) => {
        if (event.type === 'hud') {
          setHud(event.hud);
        } else if (event.type === 'upgrade') {
          setChoices(event.choices);
          setPhase('upgrade');
        } else if (event.type === 'victory') {
          const result = recordVictory(stageId, difficulty, event.coreRatio);
          setReward(result);
          setPhase('victory');
        } else if (event.type === 'defeat') {
          setPhase('defeat');
        } else if (event.type === 'waveStart') {
          setToast(`Oleada ${event.wave}`);
          setToastKey((k) => k + 1);
        } else if (event.type === 'toast') {
          setToast(event.text);
          setToastKey((k) => k + 1);
        }
      },
    });
    engineRef.current = engine;
    engine.start();
    setPhase('playing');
    // re-medir en rotación / cambio de tamaño (render nítido al DPR real)
    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    // gancho de depuración (QA: disparar cinemática y estado desde consola)
    (window as unknown as { __aodEngine?: GameEngine }).__aodEngine = engine;

    const keys = new Set<string>();
    const syncJoystick = () => {
      let x = 0;
      let y = 0;
      if (keys.has('a') || keys.has('arrowleft')) x -= 1;
      if (keys.has('d') || keys.has('arrowright')) x += 1;
      if (keys.has('w') || keys.has('arrowup')) y -= 1;
      if (keys.has('s') || keys.has('arrowdown')) y += 1;
      engine.setJoystick(x, y);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
      keys.add(key);
      syncJoystick();
      if (e.repeat) return;
      // doble toque de dirección = dash explosivo (estilo Grand Chase)
      if (key === 'a' || key === 'arrowleft') engine.tapDir(-1);
      else if (key === 'd' || key === 'arrowright') engine.tapDir(1);
      if (key === 'j') engine.attack();
      else if (key === 'k') engine.dodge();
      else if (key === 'l') engine.jump();
      else if (key === 'q') engine.skill(0);
      else if (key === 'e') engine.skill(1);
      else if (key === ' ') engine.burst();
      else if (key === 'p') {
        if (engineRef.current?.getAutoMove() === undefined) return;
        setPhase((prev) => {
          if (prev === 'paused') {
            engine.setPaused(false);
            return 'playing';
          }
          if (prev === 'playing') {
            engine.setPaused(true);
            return 'paused';
          }
          return prev;
        });
      } else if (/^[1-7]$/.test(key)) engine.switchHero(Number(key) - 1);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
      syncJoystick();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      engine.stop();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 1900);
    return () => clearTimeout(t);
  }, [toast, toastKey]);

  const engine = engineRef.current;

  const chooseUpgrade = (choice: UpgradeChoice) => {
    if (!engineRef.current) return;
    engineRef.current.chooseUpgrade(choice);
    setPhase('playing');
  };

  const pause = () => {
    engineRef.current?.setPaused(true);
    setPhase('paused');
  };

  const resume = () => {
    engineRef.current?.setPaused(false);
    setPhase('playing');
  };

  const retry = () => {
    window.location.reload();
  };

  const goMap = () => {
    router.push('/hub');
  };

  const nextStage = () => {
    const next = Math.min(24, context.stageId + 1);
    window.location.assign(`/game?stage=${next}&difficulty=${context.difficulty}`);
  };

  const corePct = Math.max(0, Math.min(100, (hud.coreHp / Math.max(1, hud.coreMax)) * 100));
  const activeHero = hud.heroes[hud.active];
  const activeDef = activeHero ? HERO_BY_ID[activeHero.id] : null;
  const profile = getActiveProfile();

  return (
    <div className={`game-shell ${hudHidden ? 'hud-hidden' : ''}`}>
      <div className="game-stage">
        <canvas ref={canvasRef} className="game-canvas" />
      </div>

      {/* ------------------------------------------------ barra superior estilo GrandChase */}
      <div className="gch-top">
        <div className="gch-top-left">
          <div className="gch-progress">
            {Array.from({ length: hud.totalWaves }).map((_, i) => (
              <i key={i} className={i < hud.wave - 1 ? 'done' : i === hud.wave - 1 ? 'current' : ''} />
            ))}
          </div>
          <div className="gch-corebar">
            <span className="gch-corelabel">NÚCLEO</span>
            <div className="gch-coretrack">
              <div className="gch-corefill" style={{ width: `${corePct}%` }} />
            </div>
          </div>
          {hud.boss && (
            <div className="gch-bossmini">
              <span>{hud.boss.name}</span>
              <div>
                <i style={{ width: `${Math.max(0, (hud.boss.hp / Math.max(1, hud.boss.max)) * 100)}%` }} />
              </div>
            </div>
          )}
        </div>
        <div className="gch-top-right">
          <div className="gch-timer">{formatTime(hud.time)}</div>
          <button
            className={`gch-auto ${hudHidden ? 'on' : ''}`}
            onClick={() => setHudHidden((v) => !v)}
            title="Ocultar/mostrar interfaz para ver todo el campo"
          >
            {hudHidden ? 'UI +' : 'UI -'}
          </button>
          <button
            className={`gch-auto ${hud.autoSkill ? 'on' : ''}`}
            onClick={() => engineRef.current?.setAutoSkill(!hud.autoSkill)}
          >
            Auto<br />Skill
          </button>
          <button
            className={`gch-auto ${hud.autoMove ? 'on' : ''}`}
            onClick={() => engineRef.current?.setAutoMove(!hud.autoMove)}
          >
            Auto<br />Move
          </button>
          <button className="gch-pause" onClick={pause} aria-label="Pausa">
            II
          </button>
          {hud.isAdmin && (
            <button className="gch-admin" onClick={() => engineRef.current?.adminKillWave()}>
              MATAR
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------ panel de daño / DPS */}
      <div className="gch-dmg">
        <div className="gch-dmg-row">
          <span>Damage</span>
          <b>{hud.damage.toLocaleString('es-PE')}</b>
        </div>
        <div className="gch-dmg-row dps">
          <span>DPS</span>
          <b>{hud.dps.toLocaleString('es-PE')}</b>
        </div>
        {hud.combo > 1 && <div className="gch-combo">COMBO ×{hud.combo}</div>}
        {hud.invincible && <div className="gch-combo gold">INVENCIBLE</div>}
      </div>

      <Joystick onChange={(x, y) => engineRef.current?.setJoystick(x, y)} />

      {/* ------------------------------------------------ acciones */}
      <div className="action-cluster">
        <span className="skill-label s1-label">{activeDef?.skills[0]?.name ?? ''}</span>
        <span className="skill-label s2-label">{activeDef?.skills[1]?.name ?? ''}</span>
        <button
          className="action-btn attack"
          onPointerDown={(e) => {
            e.preventDefault();
            engineRef.current?.attack();
          }}
        >
          ATK
        </button>
        <button
          className={`action-btn dodge ${hud.dodgeCd > 0 ? 'cooldown' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            engineRef.current?.dodge();
          }}
        >
          ESQ
          <div className="cd-mask" style={{ ['--cd' as string]: `${cdPct(hud.dodgeCd, 1.6)}%` }} />
        </button>
        <button
          className={`action-btn skill1 ${hud.skill1Cd > 0 ? 'cooldown' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            engineRef.current?.skill(0);
          }}
          title={activeDef?.skills[0] ? `${activeDef.skills[0].name}: ${activeDef.skills[0].desc}` : ''}
        >
          S1
          <div className="cd-mask" style={{ ['--cd' as string]: `${cdPct(hud.skill1Cd, 6)}%` }} />
        </button>
        <button
          className={`action-btn skill2 ${hud.skill2Cd > 0 ? 'cooldown' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            engineRef.current?.skill(1);
          }}
          title={activeDef?.skills[1] ? `${activeDef.skills[1].name}: ${activeDef.skills[1].desc}` : ''}
        >
          S2
          <div className="cd-mask" style={{ ['--cd' as string]: `${cdPct(hud.skill2Cd, 12)}%` }} />
        </button>
        <button
          className="action-btn jump"
          onPointerDown={(e) => {
            e.preventDefault();
            engineRef.current?.jump();
          }}
        >
          SALTO
        </button>
        <button
          className={`action-btn burst ${hud.burstReady ? 'ready' : 'cooldown'}`}
          onPointerDown={(e) => {
            e.preventDefault();
            engineRef.current?.burst();
          }}
        >
          {hud.burstReady ? '⚡' : `${Math.round(activeHero?.burst ?? 0)}%`}
          <div className="cd-mask" style={{ ['--cd' as string]: `${100 - Math.min(100, activeHero?.burst ?? 0)}%` }} />
        </button>
      </div>

      {/* ------------------------------------------------ barra del escuadrón */}
      <div className="gch-party">
        {hud.heroes.map((h, i) => {
          const def = HERO_BY_ID[h.id];
          if (!def) return null;
          const skin = profile?.activeSkin[h.id] ?? 'base';
          const hpPct = Math.max(0, Math.min(100, (h.hp / Math.max(1, h.maxHp)) * 100));
          const s1 = Math.ceil(h.skill1Cd);
          const s2 = Math.ceil(h.skill2Cd);
          return (
            <button
              key={h.id}
              className={`gch-slot ${i === hud.active ? 'active' : ''} ${h.alive ? '' : 'dead'}`}
              onClick={() => engineRef.current?.switchHero(i)}
              title={`${def.name} — ${def.epithet}`}
            >
              <div className="gch-portrait">
                <HeroPortrait hero={def} skinId={skin} alt={def.name} />
                <span className="gch-lv">{h.level}</span>
              </div>
              <div className="gch-slot-hp">
                <i style={{ width: `${hpPct}%` }} />
              </div>
              <div className="gch-slot-skills">
                <span className={s1 > 0 ? 'cd' : ''} title={def.skills[0]?.name}>{s1 > 0 ? s1 : 'S1'}</span>
                <span className={s2 > 0 ? 'cd' : ''} title={def.skills[1]?.name}>{s2 > 0 ? s2 : 'S2'}</span>
              </div>
              <div className="switch-burst">
                <i style={{ width: `${h.burst}%` }} />
              </div>
            </button>
          );
        })}
      </div>

      {toast && (
        <div className="game-toast" key={toastKey}>
          {toast}
        </div>
      )}

      {phase === 'upgrade' && (
        <div className="overlay">
          <div className="overlay-card">
            <div className="overlay-kicker">Pausa táctica</div>
            <div className="overlay-title" style={{ fontSize: 20 }}>
              Mejora a {activeDef?.name ?? 'tu héroe'}
            </div>
            <p className="panel-sub center" style={{ marginTop: 6 }}>
              Oleada {hud.wave} superada. Elige una mejora del árbol de habilidades. Tus aliados
              reciben +4% automáticamente.
            </p>
            <div className="upgrade-cards">
              {choices.map((choice) => (
                <button
                  key={choice.id}
                  className="upgrade-card"
                  onClick={() => chooseUpgrade(choice)}
                >
                  <div className="upgrade-icon">{choice.name.slice(0, 1)}</div>
                  <div>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="tiny bold" style={{ color: 'var(--cyan)' }}>
                        {choice.branch}
                      </span>
                    </div>
                    <div className="upgrade-name">{choice.name}</div>
                    <div className="upgrade-desc">{choice.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {phase === 'victory' && (
        <div className="overlay">
          <div className="overlay-card">
            <div className="overlay-kicker">Fase completada</div>
            <div className="overlay-title" style={{ fontSize: 24 }}>
              Victoria
            </div>
            <div className="victory-stars">
              {[1, 2, 3].map((n) => (
                <span key={n} className={reward && n <= reward.stars ? '' : 'empty'}>
                  ★
                </span>
              ))}
            </div>
            <div className="grid" style={{ gap: 6 }}>
              <div className="reward-row">
                <span>Oro base</span>
                <b className="gold">+{(reward?.gold ?? 0).toLocaleString('es-PE')}</b>
              </div>
              <div className="reward-row">
                <span>Rubíes blancos</span>
                <b className="gem">+{reward?.gems ?? 0}</b>
              </div>
              {reward?.firstClear && (
                <div className="reward-row" style={{ borderColor: 'rgba(255,209,102,0.4)' }}>
                  <span className="gold">Bonus primera victoria</span>
                  <b className="gold">+10,000 · +150</b>
                </div>
              )}
              <div className="reward-row">
                <span>Total recibido</span>
                <b>
                  <span className="gold">+{(reward?.totalGold ?? 0).toLocaleString('es-PE')}</span>
                  {' · '}
                  <span className="gem">+{reward?.totalGems ?? 0}</span>
                </b>
              </div>
            </div>
            <div className="quick-actions" style={{ marginTop: 12 }}>
              <button className="btn btn-primary" onClick={nextStage} disabled={context.stageId >= 24}>
                Siguiente fase
              </button>
              <button className="btn btn-ghost" onClick={retry}>
                Repetir
              </button>
            </div>
            <button className="btn btn-ghost btn-block" style={{ marginTop: 8 }} onClick={goMap}>
              Volver al mapa
            </button>
          </div>
        </div>
      )}

      {phase === 'defeat' && (
        <div className="overlay">
          <div className="overlay-card">
            <div className="overlay-kicker">Fin de la partida</div>
            <div className="overlay-title" style={{ fontSize: 22, color: 'var(--danger)' }}>
              El núcleo ha caído
            </div>
            <p className="panel-sub center" style={{ marginTop: 8 }}>
              Los demonios atravesaron la defensa. Activa Auto Move para interceptarlos antes del
              portal o cambia el escuadrón.
            </p>
            <div className="quick-actions" style={{ marginTop: 14 }}>
              <button className="btn btn-primary" onClick={retry}>
                Reintentar
              </button>
              <button className="btn btn-ghost" onClick={goMap}>
                Mapa
              </button>
            </div>
            <Link href="/squad" className="btn btn-ghost btn-block" style={{ marginTop: 8 }}>
              Cambiar escuadrón
            </Link>
          </div>
        </div>
      )}

      {phase === 'paused' && (
        <div className="overlay">
          <div className="overlay-card">
            <div className="overlay-kicker">Partida en pausa</div>
            <div className="overlay-title" style={{ fontSize: 22 }}>
              Pausa
            </div>
            <div className="quick-actions" style={{ marginTop: 14 }}>
              <button className="btn btn-primary" onClick={resume}>
                Continuar
              </button>
              <button className="btn btn-ghost" onClick={goMap}>
                Abandonar
              </button>
            </div>
            <p className="tiny muted center" style={{ marginTop: 10 }}>
              Teclado: WASD mover · J atacar · L saltar · K esquivar (Parry) · Q/E habilidades ·
              Espacio Burst · 1–7 cambiar héroe
            </p>
          </div>
        </div>
      )}

      {phase === 'invalid' && (
        <div className="overlay">
          <div className="overlay-card">
            <div className="overlay-kicker">No se pudo iniciar</div>
            <div className="overlay-title" style={{ fontSize: 20 }}>
              Escuadrón incompleto
            </div>
            <p className="panel-sub center" style={{ marginTop: 8 }}>
              {invalidReason}
            </p>
            <Link href="/squad" className="btn btn-primary btn-block" style={{ marginTop: 14 }}>
              Ir al escuadrón
            </Link>
            <Link href="/hub" className="btn btn-ghost btn-block" style={{ marginTop: 8 }}>
              Volver al mapa
            </Link>
          </div>
        </div>
      )}

      <div
        className="rotate-hint"
        style={rotateDismissed ? { display: 'none' } : undefined}
      >
        <div>
          <div className="panel-title" style={{ fontSize: 18 }}>
            Gira tu móvil
          </div>
          <p className="panel-sub" style={{ marginTop: 6 }}>
            Age of Defenders se juega en horizontal para ver el carril completo y los controles.
          </p>
          <button
            className="btn btn-primary"
            style={{ marginTop: 14 }}
            onClick={() => setRotateDismissed(true)}
          >
            Jugar en vertical
          </button>
        </div>
      </div>
    </div>
  );
}
