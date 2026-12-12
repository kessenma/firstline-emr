import type { Metadata } from 'next';
import { aleo, dmSerifText, figtree, inter } from './fonts';
import { SITE_URL } from '@/lib/links';
import '@/styles/globals.css';
import '@/styles/aboutPage.css';

// Same fonts as the web app (apps/web/app/fonts)

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Firstline: open-source EMR for mission teams and clinics',
  description:
    'Patient intake over Telegram, a shared patient dashboard, charts, care-team messaging and video calls. Open source and self-hostable.',
  openGraph: {
    title: 'Firstline',
    description: 'Open-source EMR for mission teams and clinics.',
    url: SITE_URL,
    siteName: 'Firstline',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${dmSerifText.variable} ${aleo.variable} ${figtree.variable}`}
    >
      <body className={`${inter.className} bg-background text-foreground antialiased`}>{children}</body>
    </html>
  );
}
