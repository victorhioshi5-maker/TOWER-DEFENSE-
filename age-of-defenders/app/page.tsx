'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { loadSave, createProfile, deleteProfile, selectProfile, totalStars, type Profile } from '@/lib/save';

export default function Home() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () => {
      const save = loadSave();
      setProfiles(save.profiles);
      setActiveId(save.activeProfileId);
    };
    load();
    setMounted(true);
    window.addEventListener('aod:save', load);
    return () => window.removeEventListener('aod:save', load);
  }, []);

  const active = profiles.find((p) => p.id === activeId) ?? null;

  const handleCreate = () => {
    if (!name.trim()) {
      setError('Escribe un nombre para el perfil.');
      return;
    }
    const profile = createProfile(name, isAdmin);
    setName('');
    setIsAdmin(false);
    setShowForm(false);
    setError('');
    router.push('/hub');
    void profile;
  };

  const handlePlay = () => {
    if (!active) return;
    router.push('/hub');
  };

  const handleSelect = (id: string) => {
    selectProfile(id);
  };

  const handleDelete = (id: string) => {
    if (!confirm('¿Eliminar este perfil y todo su progreso?')) return;
    deleteProfile(id);
  };

  return (
    <main className="title-screen">
      <div className="title-aura" />
      <div className="title-embers" />

      <div className="logo-kicker">Capítulo 1 · Ciudad</div>
      <h1 className="logo">
        Age of
        <br />
        Defenders
      </h1>
      <div className="logo-sub">Demon Souls</div>
      <div className="logo-tag">Defiende el núcleo · 24 fases · 12 defensores</div>

      <section className="panel profile-card">
        {active ? (
          <>
            <div className="row">
              <div className="avatar">{active.name.slice(0, 2).toUpperCase()}</div>
              <div className="spacer">
                <div className="bold">{active.name}</div>
                <div className="tiny muted">
                  {active.isAdmin ? 'Perfil Admin · ' : ''}Escuadrón {active.party.length} ·{' '}
                  {totalStars(active)} estrellas
                </div>
              </div>
              <span className="chip chip-gold">
                <i className="icon-coin" />
                {active.gold.toLocaleString('es-PE')}
              </span>
            </div>
            <div className="quick-actions" style={{ marginTop: 10 }}>
              <button className="btn btn-primary btn-block" onClick={handlePlay}>
                Continuar
              </button>
              <button className="btn btn-ghost" onClick={() => setShowForm((v) => !v)}>
                Nuevo perfil
              </button>
            </div>
          </>
        ) : (
          <div>
            <div className="panel-title">Crea tu perfil</div>
            <p className="panel-sub">
              Guardado local multi-perfil: cada jugador conserva su propio progreso, escuadrón y
              pity de gacha.
            </p>
          </div>
        )}

        {(showForm || !active) && (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              className="field"
              placeholder="Nombre del defensor"
              maxLength={18}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
            />
            <label className="checkbox">
              <input
                type="checkbox"
                checked={isAdmin}
                onChange={(e) => setIsAdmin(e.target.checked)}
              />
              Perfil Admin (recursos, salto de fase, invencibilidad)
            </label>
            {error && <div className="small pink">{error}</div>}
            <button className="btn btn-primary btn-block" onClick={handleCreate}>
              Crear y jugar
            </button>
          </div>
        )}

        {profiles.length > 0 && (
          <div className="profile-list">
            {profiles.map((p) => (
              <div
                key={p.id}
                className={`profile-item ${p.id === activeId ? 'active' : ''}`}
              >
                <button
                  className="avatar avatar-sm"
                  onClick={() => handleSelect(p.id)}
                  title={`Seleccionar ${p.name}`}
                >
                  {p.name.slice(0, 2).toUpperCase()}
                </button>
                <div className="spacer" style={{ minWidth: 0 }}>
                  <div className="small bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {p.name}
                  </div>
                  <div className="tiny muted">
                    {p.isAdmin ? 'Admin · ' : ''}
                    {totalStars(p)} ★ · {p.unlocked.length}/12 héroes
                  </div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => handleSelect(p.id)}>
                  Entrar
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => handleDelete(p.id)}
                >
                  Borrar
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="tiny muted center" style={{ maxWidth: 420 }}>
        Juego offline · Tu progreso se guarda en este dispositivo · Preparado para sincronizar con
        Supabase
      </div>
    </main>
  );
}
