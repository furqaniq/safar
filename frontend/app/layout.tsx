import type { Metadata, Viewport } from 'next';
// Fonts are bundled from npm so builds don't depend on reaching Google Fonts.
import '@fontsource-variable/anybody/standard.css';
import '@fontsource-variable/hanken-grotesk/index.css';
import '@fontsource/noto-nastaliq-urdu/arabic-700.css';
import 'leaflet/dist/leaflet.css';
import './globals.css';
import Header from '@/components/Header';

export const metadata: Metadata = {
  title: 'Safar · Rides across Lahore',
  description: 'Book a ride at a fare you agree to. Drivers keep 90%.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#1E2150' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header />
        <main>{children}</main>
      </body>
    </html>
  );
}
