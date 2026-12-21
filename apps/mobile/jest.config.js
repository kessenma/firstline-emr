module.exports = {
  preset: 'react-native',
  // pnpm keeps packages under node_modules/.pnpm/<name>@<version>/node_modules/<name>,
  // so the preset's default pattern skips react-native's own ESM setup file and every
  // suite fails with "Cannot use import statement outside a module".
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm|react-native|@react-native|@react-native-community)/)',
  ],
  // The preset turns bundled images into a stub; sounds and documents are not in its list.
  // The demo's sample voice note (src/assets/demo) is the app's first bundled sound, the
  // Stanford Emergency Manual (src/assets/stanford-emergency-manual) its first bundled PDF.
  transform: {
    '^.+\\.(m4a|pdf)$': require.resolve('react-native/jest/assetFileTransformer.js'),
  },
};
