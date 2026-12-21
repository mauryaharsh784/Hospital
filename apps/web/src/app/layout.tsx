import type { Metadata, Viewport } from 'next';
import './globals.css';
import './system.css';
import './enterprise.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: 'Niramaya Care Hospital — Appointments and care',
  description:
    'Book OPD appointments online, track live tokens without waiting-room confusion, and access verified prescriptions & reports securely.',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#0D7A6F',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
