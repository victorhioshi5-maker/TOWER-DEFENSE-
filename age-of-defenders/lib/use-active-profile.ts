'use client';

import { useEffect, useState } from 'react';
import { getActiveProfile, type Profile } from './save';

export function useActiveProfile(): Profile | null {
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    const sync = () => setProfile(getActiveProfile());
    sync();
    window.addEventListener('aod:save', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('aod:save', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return profile;
}
