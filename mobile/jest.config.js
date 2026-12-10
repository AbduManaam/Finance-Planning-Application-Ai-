module.exports = {
  preset: '@react-native/jest-preset',
  // React Navigation ships ES modules; let Babel compile them like React Native's own.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation)/)',
  ],
};
