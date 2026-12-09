'use client';

import { useEffect, useState } from 'react';
import { ELEMENTS, type HeroDef } from '@/lib/data';

/**
 * Retrato del personaje: SIEMPRE prioriza el arte oficial del elenco
 * (carpeta /assets/characters/official/, las ilustraciones que pasó el
 * usuario). Solo si falta cae al retrato generado y al final a la ficha
 * neutra con el color del elemento.
 */
export function portraitFile(heroId: string, skinId: string): string {
  return `/assets/characters/official/${heroId}.png`;
}

/** Cadena de imágenes de retrato: oficial (rostro) → oficial (cuerpo) → generado */
function portraitChain(heroId: string, skinId: string): string[] {
  const base = [
    `/assets/characters/official/${heroId}-face.png`,
    `/assets/characters/official/${heroId}.png`,
  ];
  if (skinId === 'base') {
    base.push(`/assets/characters/${heroId}.png`);
  } else {
    base.push(`/assets/characters/${heroId}-${skinId}.png`, `/assets/characters/${heroId}.png`);
  }
  return base;
}

interface Props {
  hero: HeroDef;
  skinId?: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
}

export default function HeroPortrait({ hero, skinId = 'base', alt, className, style }: Props) {
  const chain = portraitChain(hero.id, skinId);
  const [idx, setIdx] = useState(0);
  const color = ELEMENTS[hero.elements[0]].color;
  const exhausted = idx >= chain.length;

  useEffect(() => {
    setIdx(0);
  }, [hero.id, skinId]);

  if (exhausted) {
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
      src={chain[idx]}
      alt={alt ?? `${hero.name}, ${hero.epithet}`}
      className={className}
      style={style}
      loading="lazy"
      onError={() => setIdx((i) => i + 1)}
    />
  );
}
