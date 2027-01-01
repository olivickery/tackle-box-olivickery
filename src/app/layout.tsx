import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import './globals.css';

// Variable font with its width axis: names and headings are set wide (125%), small text at normal width.
const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo', display: 'swap' });

export const metadata: Metadata = {
  title: 'Tacklebox IQ – Smart gear management',
  description: 'AI-assisted fishing tackle inventory manager and trip planner.',
  applicationName: 'Tacklebox IQ',
  // Home-screen app: a white status bar with dark text. Like the old black one it is opaque, so the
  // page starts below it and iOS has nothing to blur behind the clock.
  appleWebApp: { capable: true, title: 'Tacklebox IQ', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Lets env(safe-area-inset-bottom) report the iPhone home-indicator space for the bottom bar.
  viewportFit: 'cover',
  // Safari tints the status-bar strip from this; match the app header so it reads as one white bar.
  themeColor: '#ffffff',
  colorScheme: 'light',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        {/* Solid strip behind the iPhone status bar on every page (incl. sign-in, which has no
            header), so iOS tints it white instead of blurring the page into a grey band.
            Zero height where there's no status bar. */}
        <div aria-hidden="true" className="fixed inset-x-0 top-0 z-[100] h-[env(safe-area-inset-top)] bg-white pointer-events-none" />
        {children}
      </body>
    </html>
  );
}
