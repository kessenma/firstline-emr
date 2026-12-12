import localFont from 'next/font/local';

// Kept in the repo so the build never fetches from Google (see README.md).

export const geistSans = localFont({
  src: './geist.woff2',
  weight: '100 900',
  variable: '--font-geist-sans',
  display: 'swap',
  fallback: ['system-ui', 'arial'],
});

export const geistMono = localFont({
  src: './geist-mono.woff2',
  weight: '100 900',
  variable: '--font-geist-mono',
  display: 'swap',
  fallback: ['ui-monospace', 'monospace'],
});

export const dmSerifText = localFont({
  src: [
    { path: './dm-serif-text-normal.woff2', weight: '400', style: 'normal' },
    { path: './dm-serif-text-italic.woff2', weight: '400', style: 'italic' },
  ],
  variable: '--font-dm-serif-text',
  display: 'swap',
  fallback: ['Georgia', 'serif'],
});
