module.exports = {
  preset: 'react-native',
  // pnpm keeps packages under node_modules/.pnpm/<name>@<version>/node_modules/<name>,
  // so the preset's default pattern skips react-native's own ESM setup file and every
  // suite fails with "Cannot use import statement outside a module".
  // The sync SDK's WebSocket bundle (@powersync/shared-internals, ES modules) is transformed
  // too, for src/services/powersync/__tests__/syncSdkWebSocket.test.ts.
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm|react-native|@react-native|@react-native-community|@powersync/shared-internals)/)',
  ],
  // The preset turns bundled images into a stub; sounds and documents are not in its list.
  // The demo's sample voice note (src/assets/demo) is the app's first bundled sound, the
  // Stanford Emergency Manual (src/assets/stanford-emergency-manual) its first bundled PDF.
  transform: {
    '^.+\\.(m4a|pdf)$': require.resolve('react-native/jest/assetFileTransformer.js'),
    // ES module files (.mjs) go through Babel like .js.
    '^.+\\.mjs$': 'babel-jest',
  },
  // What's new: the generated file isn't committed and CI doesn't make it, so tests read the
  // shared fixture instead (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W1).
  moduleNameMapper: {
    '^@firstline/shared/whatsNew/whats-new\\.generated\\.json$':
      '<rootDir>/../../packages/shared/src/whatsNew/fixture.json',
  },
};
