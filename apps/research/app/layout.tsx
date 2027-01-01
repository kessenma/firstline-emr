import type { Metadata, Viewport } from 'next';
import { fontVariables } from './fonts';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { RESEARCH_URL } from '@/lib/links';
import { THEME_SCRIPT } from '@/lib/theme';
import '@/styles/globals.css';

// Fonts: packages/shared/assets/fonts, copied into app/fonts (the same Inter as firstline.care)

export const metadata: Metadata = {
  metadataBase: new URL(RESEARCH_URL),
  title: {
    default: 'Firstline Research',
    template: '%s · Firstline Research',
  },
  description: 'Notes from building Firstline, an open-source EMR: what we tested, how, and what it changed.',
  openGraph: {
    siteName: 'Firstline Research',
    url: RESEARCH_URL,
  },
  alternates: {
    types: { 'application/rss+xml': [{ url: '/feed.xml', title: 'Firstline Research' }] },
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafafa' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The theme script sets class="dark" before React hydrates.
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-screen flex-col bg-background text-foreground antialiased">
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
