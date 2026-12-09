import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import i18next from 'eslint-plugin-i18next';
import i18nextDefaults from 'eslint-plugin-i18next/lib/options/defaults.js';
import noLiteralString from '../shared/i18n/eslintNoLiteralString.cjs';

export default tseslint.config(
  { ignores: ['dist', 'resources', 'bin', 'coverage', 'test-results', 'playwright-report', '.tmp', '.storage'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    // `useMockServer` and friends are test helpers named like hooks, not React hooks.
    files: ['test/**', 'e2e/**'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  {
    // Text people read comes from the i18n catalogs. The landing site, the privacy page and the
    // admin panel stay English, so they are left out.
    files: ['src/**/*.tsx'],
    ignores: [
      'src/admin/**',
      'src/components/landing/**',
      'src/screens/Landing.tsx',
      'src/screens/Privacy.tsx',
      'src/prerender.tsx',
      'src/SiteRoot.tsx',
    ],
    plugins: { i18next },
    rules: { 'i18next/no-literal-string': noLiteralString(i18nextDefaults) },
  },
  prettier,
);
