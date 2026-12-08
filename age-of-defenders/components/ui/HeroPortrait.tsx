'use client';

import { useEffect, useState } from 'react';
import { ELEMENTS, type HeroDef } from '@/lib/data';

/**
 * Carga la imagen REAL del personaje desde /assets/characters/<archivo>.png.
 * El código nunca dibuja rostros ni personajes: si el archivo aún no existe
 * (por ejemplo antes de colocar tus propias ilustraciones), se muestra una
 * ficha neutra con el color del elemento y la inicial del héroe.
 */
export function portraitFile(heroId: string, skinId: string): string {
  return `/assets/characters/${heroId}${skinId === 'base' ? '' : `-${skinId}`}.png`;
}

interface Props {
  hero: HeroDef;
  skinId?: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
}

export default function HeroPortrait({ hero, skinId = 'base', alt, className, style }: Props) {
  const [failed, setFailed] = useState(false);
  const src = portraitFile(hero.id, skinId);
  const color = ELEMENTS[hero.elements[0]].color;

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        className={`portrait-fallback ${className ?? ''}`}
        style={{
          ...style,
          background: `radial-gradient(circle at 50% 22%, ${color}44, #0a0612 78%)`,
          color,
        }}
        aria-label={alt ?? hero.name}
      >
        <span>{hero.name.slice(0, 1)}</span>
        <i style={{ background: color }} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt ?? `${hero.name}, ${hero.epithet}`}
      className={className}
      style={style}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
