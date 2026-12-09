import { i18n, togglePseudoLocale } from '../src/i18n';
import { useSettingsStore } from '../src/data/settings';
import { PSEUDO_LANGUAGE } from '../../shared/i18n/pseudo';

describe('the dev pseudo-locale', () => {
  afterEach(async () => {
    if (i18n.language === PSEUDO_LANGUAGE) togglePseudoLocale();
    useSettingsStore.getState().update({ language: null });
    await i18n.changeLanguage('en');
  });

  it('MOB-I18N-PSEUDO-001 the dev menu toggle shows the pseudo-locale in place of the chosen language, then goes back', () => {
    useSettingsStore.getState().update({ language: 'hi' });
    togglePseudoLocale();
    expect(i18n.language).toBe(PSEUDO_LANGUAGE);
    expect(i18n.t('settings:language.label')).toBe('[Åþþ ļåñĝûåĝé~~~~]');
    expect(i18n.t('common:count.albums', { count: 2 })).toBe('[2 åļƀûṁš~~]');

    // Changing the language underneath keeps the pseudo-locale on until it is toggled off.
    useSettingsStore.getState().update({ language: null });
    expect(i18n.language).toBe(PSEUDO_LANGUAGE);
    useSettingsStore.getState().update({ language: 'hi' });
    togglePseudoLocale();
    expect(i18n.language).toBe('hi');
  });
});
