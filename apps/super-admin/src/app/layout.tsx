import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { Providers } from './providers';
import './globals.css';

// Self-hosted (variable, Latin) so builds never depend on fetching Google Fonts.
const inter = localFont({
  src: './fonts/inter-latin-var.woff2',
  weight: '400 600',
  variable: '--font-sans',
  display: 'swap',
  preload: true,
});
const plusJakarta = localFont({
  src: './fonts/plus-jakarta-sans-latin-var.woff2',
  weight: '500 700',
  variable: '--font-display',
  display: 'swap',
  preload: true,
});

export const metadata: Metadata = {
  title: {
    default: 'Be Electric Super Admin',
    template: '%s · Be Electric Super Admin',
  },
  description: 'Platform command center for Be Electric CMMS operations and technician oversight.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${plusJakarta.variable}`}>
      <body className="font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
