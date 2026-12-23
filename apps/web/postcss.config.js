// Languages (docs/features/languages): when UI_LANGUAGES offers a language besides English,
// one more step turns left/right CSS into start/end so Arabic screens mirror. Unset, which
// is the default, nothing of the feature is loaded and the list of plugins is as it was.
const mirror =
  !!process.env.UI_LANGUAGES &&
  require('@firstline/shared/i18n-tools/setting').markerOn(process.env.UI_LANGUAGES);

module.exports = {
  plugins: {
    '@tailwindcss/postcss': {},
    ...(mirror ? { './lib/i18n/logicalCss.cjs': {} } : {}),
  },
};
