import localFont from 'next/font/local';

// The font files here are copies from packages/shared/assets/fonts (font-roles.json), placed
// by `pnpm --filter @firstline/shared sync:fonts`; don't edit or add files by hand. Kept in
// the repo so the build never fetches from Google (see README.md). The stacks that use these
// variables (--font-sans, --font-mono) are generated: styles/fonts.generated.css.

// UI text. Preloaded: the first paint needs it. next/font adds a size-adjusted Arial
// fallback face, so the swap doesn't move the layout.
export const inter = localFont({
  src: './inter.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
  fallback: [],
});

// Codes, record numbers, keys, commands (font-mono). Not preloaded.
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
