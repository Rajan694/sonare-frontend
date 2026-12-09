/**
 * Options for `i18next/no-literal-string` (eslint-plugin-i18next), shared by the desktop and mobile
 * ESLint configs: text people read must come from the catalogs in shared/i18n/locales.
 *
 * The rule looks at JSX text, string literals inside JSX, and the props in SHOWN, which end up on
 * screen or in a screen reader. Handlers and other props are left alone, so
 * `onClick={() => go('home')}` and `variant="ghost"` pass.
 *
 * Each app passes in the plugin's own defaults (`eslint-plugin-i18next/lib/options/defaults.js`),
 * because an option given here replaces the default instead of adding to it.
 */
const SHOWN = [
  // Web
  'title',
  'alt',
  'placeholder',
  'aria-label',
  'aria-description',
  'aria-valuetext',
  'aria-roledescription',
  // React Native
  'accessibilityLabel',
  'accessibilityHint',
  // Props of our own components that are shown as text
  'label',
  '.*Label',
  '.*Title',
  'subtitle',
  'description',
  'message',
  'hint',
  'heading',
  'text',
  'tooltip',
];

module.exports = (defaults) => [
  'error',
  {
    mode: 'jsx-only',
    // Props, and object keys inside JSX (`{ label: '…', icon: 'disc' }`), named like text.
    'jsx-attributes': { include: SHOWN },
    'object-properties': { include: SHOWN },
    words: {
      exclude: [
        ...defaults.words.exclude,
        // Symbols such as ♪, ° and ·, on top of the ASCII ones in the defaults.
        /^[\p{P}\p{S}\p{N}\s]+$/u,
        // CSS values such as 'var(--gold)'.
        'var\\(--[\\w-]+\\)',
        // Names that are the same in every language, and the keys printed on keycaps.
        'Sonare',
        'YouTube',
        'Ctrl',
        'Shift',
        'Alt',
        'Esc',
        'Tab',
        'Enter',
        'Space',
      ],
    },
  },
];
