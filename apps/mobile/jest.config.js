module.exports = {
  preset: 'react-native',
  // pnpm keeps packages under node_modules/.pnpm/<name>@<version>/node_modules/<name>,
  // so the preset's default pattern skips react-native's own ESM setup file and every
  // suite fails with "Cannot use import statement outside a module".
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm|react-native|@react-native|@react-native-community)/)',
  ],
};
