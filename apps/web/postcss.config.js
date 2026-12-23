// Languages (docs/features/languages): when UI_LANGUAGES offers a language besides English,
// one more step turns left/right CSS into start/end so Arabic screens mirror. Unset, which
// is the default, nothing of the feature is loaded and the list of plugins is as it was.
const mirror =
  !!process.env.UI_LANGUAGES &&
  require('@firstline/shared/i18n-tools/setting').markerOn(process.env.UI_LANGUAGES);

// The step is named by its full path: the bundler runs this config from its own build
// folder, where a relative path does not resolve.
function logicalCssPath() {
  const path = require('path');
  const fs = require('fs');
  const places = [__dirname, process.cwd()].map((dir) => path.join(dir, 'lib/i18n/logicalCss.cjs'));
  return places.find((file) => fs.existsSync(file)) || places[0];
}

module.exports = {
  plugins: {
    '@tailwindcss/postcss': {},
    ...(mirror ? { [logicalCssPath()]: {} } : {}),
  },
};
