import { afterEach, describe, expect, it } from 'vitest';
import i18n, { setPseudoLocale } from '../../src/i18n';
import { updateSettings } from '../../src/storage/settings';
import { PSEUDO_LANGUAGE, pseudoLocalize } from '../../../shared/i18n/pseudo';

describe('the dev pseudo-locale', () => {
  afterEach(async () => {
    setPseudoLocale(false);
    updateSettings({ language: null });
    await i18n.changeLanguage('en');
  });

  it('WEB-I18N-PSEUDO-001 accents every letter, adds about 30% and brackets the text, keeping what i18next reads', () => {
    expect(pseudoLocalize('Play {{name}} now')).toBe('[Þļåý {{name}} ñöŵ~~~]');
    expect(pseudoLocalize('<1>Sign in</1> to sync')).toBe('[<1>Šîĝñ îñ</1> ţö šýñç~~~~]');
    expect(pseudoLocalize('New? <accent>Join</accent>')).toBe('[Ñéŵ? <accent>Ĵöîñ</accent>~~~]');
    expect(pseudoLocalize('$t(common:actions.play) · 3:45')).toBe('[$t(common:actions.play) · 3:45]');
  });

  it('WEB-I18N-PSEUDO-002 turning it on shows every namespace in it, plurals too, and turning it off goes back to the chosen language', () => {
    updateSettings({ language: 'hi' });
    setPseudoLocale(true);
    expect(i18n.language).toBe(PSEUDO_LANGUAGE);
    expect(i18n.t('settings:language.label')).toBe('[Åþþ ļåñĝûåĝé~~~~]');
    expect(i18n.t('common:count.albums', { count: 1 })).toBe('[1 åļƀûṁ~~]');
    expect(i18n.t('common:count.albums', { count: 1200 })).toBe('[1,200 åļƀûṁš~~]');

    // Changing the language underneath keeps the pseudo-locale on until it is turned off.
    updateSettings({ language: null });
    expect(i18n.language).toBe(PSEUDO_LANGUAGE);
    updateSettings({ language: 'hi' });
    setPseudoLocale(false);
    expect(i18n.language).toBe('hi');
  });
});
