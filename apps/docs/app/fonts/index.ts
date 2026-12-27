import localFont from 'next/font/local';

// The font files here are copies from packages/shared/assets/fonts (font-roles.json), placed
// by `pnpm --filter @firstline/shared sync:fonts`; don't edit or add files by hand (this app
// has no workspace dependency, so the copy is how it gets them). Kept in the repo so the build
// never fetches from Google (see README.md). The stacks that use these variables
// (--font-sans, --font-mono) are generated: app/fonts.generated.css. Headings are Inter too
// (one family plus mono, Q4).

// Body text and headings. Preloaded: the first paint needs it.
export const inter = localFont({
  src: './inter.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
  fallback: [],
});

// Code (font-mono). Not preloaded.
export const geistMono = localFont({
  src: './geist-mono.woff2',
  weight: '100 900',
  variable: '--font-geist-mono',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  fallback: [],
});

// Arabic letters only: the unicode-range keeps Latin pages from downloading it.
export const notoSansArabic = localFont({
  src: './noto-sans-arabic.woff2',
  weight: '100 900',
  variable: '--font-noto-sans-arabic',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  fallback: [],
  declarations: [{ prop: 'unicode-range', value: 'U+0600-06FF, U+0750-077F, U+FDF0-FDFF, U+FE70-FEFF' }],
});

/** Classes for <html>: each sets one font variable. */
export const fontVariables = `${inter.variable} ${geistMono.variable} ${notoSansArabic.variable}`;
