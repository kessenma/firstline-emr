import localFont from 'next/font/local';

// Kept in the repo so the build never fetches from Google (see README.md).

export const inter = localFont({
  src: './inter.woff2',
  weight: '100 900',
  display: 'swap',
  fallback: ['system-ui', 'arial'],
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

export const aleo = localFont({
  src: './aleo.woff2',
  weight: '600 700',
  variable: '--font-aleo',
  display: 'swap',
  fallback: ['Georgia', 'serif'],
});

export const figtree = localFont({
  src: './figtree.woff2',
  weight: '400 600',
  variable: '--font-figtree',
  display: 'swap',
  fallback: ['system-ui', 'arial'],
});
