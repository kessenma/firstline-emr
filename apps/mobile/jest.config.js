module.exports = {
  preset: 'react-native',
  // pnpm keeps packages under node_modules/.pnpm/<name>@<version>/node_modules/<name>, so the
  // preset's default pattern leaves react-native's own ESM jest setup untransformed.
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm|react-native|@react-native|@react-native-community)/)',
  ],
};
