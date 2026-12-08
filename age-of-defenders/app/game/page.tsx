import type { Metadata } from 'next';
import GameClient from '@/components/game/GameClient';

export const metadata: Metadata = {
  title: 'Combate · Age of Defenders',
  description: 'Defiende el núcleo de Drearia en combate lateral.',
};

export default function GamePage() {
  return <GameClient />;
}
