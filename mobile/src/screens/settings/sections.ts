import i18n from '../../i18n';

// Labels are getters, so they follow the app language.
export const SETTINGS_SECTIONS = [
  {
    id: 'connection',
    get label() {
      return i18n.t('settings:connection.section');
    },
  },
  {
    id: 'playback',
    get label() {
      return i18n.t('settings:playback.section');
    },
  },
  {
    id: 'library',
    get label() {
      return i18n.t('settings:library.section');
    },
  },
  {
    id: 'language',
    get label() {
      return i18n.t('settings:language.section');
    },
  },
  {
    id: 'appearance',
    get label() {
      return i18n.t('settings:appearance.section');
    },
  },
  {
    id: 'account',
    get label() {
      return i18n.t('settings:account.section');
    },
  },
  {
    id: 'about',
    get label() {
      return i18n.t('settings:about.section');
    },
  },
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

export const SECTION_LABELS = {} as Record<SettingsSectionId, string>;
SETTINGS_SECTIONS.forEach((s) => Object.defineProperty(SECTION_LABELS, s.id, { get: () => s.label, enumerable: true }));
