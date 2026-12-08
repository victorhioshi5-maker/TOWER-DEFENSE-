import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Age of Defenders: Demon Souls',
  description:
    'RPG de defensa lateral anime. Defiende el núcleo de Drearia con 12 Defensores, 24 fases, gacha y 5 dificultades.',
  applicationName: 'Age of Defenders',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#07050d',
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
