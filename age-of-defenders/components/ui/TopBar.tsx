'use client';

import Link from 'next/link';
import type { Profile } from '@/lib/save';

export default function TopBar({ profile }: { profile: Profile }) {
  return (
    <header className="topbar">
      <div style={{ minWidth: 0 }}>
        <div className="topbar-title">Age of Defenders</div>
        <div className="topbar-sub">{profile.name} · Capítulo 1</div>
      </div>
      <div className="resources">
        <span className="chip chip-gold">
          <i className="icon-coin" />
          {profile.gold.toLocaleString('es-PE')}
        </span>
        <span className="chip chip-gem">
          <i className="icon-gem" />
          {profile.gems.toLocaleString('es-PE')}
        </span>
        {profile.isAdmin && (
          <Link href="/admin" className="chip chip-admin">
            Admin
          </Link>
        )}
        <Link href="/" className="btn btn-ghost btn-sm">
          Perfil
        </Link>
      </div>
    </header>
  );
}
