const i18nextDefaults = require('eslint-plugin-i18next/lib/options/defaults');
const noLiteralString = require('../shared/i18n/eslintNoLiteralString.cjs');

module.exports = {
  root: true,
  // eslint-config-prettier last: formatting is Prettier's job (`npm run format:check`),
  // so the prettier rules in @react-native/eslint-config are switched off.
  extends: ['@react-native', 'prettier'],
  rules: {
    'prettier/prettier': 'off',
  },
  overrides: [
    {
      // Text people read comes from the i18n catalogs.
      files: ['src/**/*.tsx', 'App.tsx'],
      plugins: ['i18next'],
      rules: { 'i18next/no-literal-string': noLiteralString(i18nextDefaults) },
    },
  ],
};
