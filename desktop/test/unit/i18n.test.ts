import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n, { currentLanguage, formatLocale, syncDocumentLanguage } from '../../src/i18n';
import { getSettings, updateSettings } from '../../src/storage/settings';
import { sanitizeSettings } from '../../../shared/settings';
import type { LanguageCode } from '../../../shared/i18n/languages';
import { formatDate, formatNumber, formatRelativeTime } from '../../src/lib/format';
import { API, HttpResponse, http, server, useMockServer } from '../helpers/server';
import { testUser } from '../helpers/fixtures';

useMockServer();

describe('i18n plumbing and format helpers', () => {
  beforeAll(() => syncDocumentLanguage());

  beforeEach(async () => {
    localStorage.clear();
    updateSettings({ language: null });
    await i18n.changeLanguage('en');
  });

  it('WEB-I18N-001 defaults to English with <html lang="en"> when settings.language is null', () => {
    expect(getSettings().language).toBeNull();
    expect(i18n.language).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(currentLanguage()).toBe('en');
  });

  it('WEB-I18N-002 updateSettings({ language: "hi" }) switches i18n.language and <html lang>', async () => {
    updateSettings({ language: 'hi' });
    expect(getSettings().language).toBe('hi');
    expect(i18n.language).toBe('hi');
    expect(document.documentElement.lang).toBe('hi');
    expect(currentLanguage()).toBe('hi');
  });

  it('WEB-I18N-003 missing keys in Hindi fall back to English text', async () => {
    // A key only English has yet, the way a new string looks before it is translated.
    i18n.addResource('en', 'common', 'testOnlyInEnglish', 'Only in English');
    await i18n.changeLanguage('hi');
    expect(i18n.t('common:testOnlyInEnglish')).toBe('Only in English');
    expect(i18n.t('settings:language.section')).toBe('भाषा');
  });

  it('WEB-I18N-004 account copy from loadSettings with language: "hi" switches the app', async () => {
    localStorage.clear();
    vi.resetModules();
    const { setSession } = await import('../../src/api/auth');
    const { loadSettings, getSettings, subscribeSettings } = await import('../../src/storage/settings');
    const { default: i18nInstance } = await import('../../src/i18n');

    server.use(
      http.get(`${API}/me/settings`, () =>
        HttpResponse.json({
          language: 'hi',
        }),
      ),
      http.put(`${API}/me/settings`, () => HttpResponse.json({})),
    );

    setSession('acc-token', 'ref-token', testUser);
    const changed = new Promise<void>((resolve) => subscribeSettings(resolve));
    loadSettings();
    await changed;

    expect(getSettings().language).toBe('hi');
    expect(i18nInstance.language).toBe('hi');
    expect(document.documentElement.lang).toBe('hi');
  });

  it('WEB-I18N-005 sanitizeSettings keeps null and "hi", drops unknown codes like "xx"', () => {
    expect(sanitizeSettings({ language: null }).language).toBeNull();
    expect(sanitizeSettings({ language: 'hi' }).language).toBe('hi');
    expect(sanitizeSettings({ language: 'en' }).language).toBe('en');
    expect(sanitizeSettings({ language: 'xx' as unknown as LanguageCode }).language).toBeUndefined();
  });

  it('WEB-I18N-006 formatDate, formatNumber and formatRelativeTime output match Intl formatters for Hindi', async () => {
    updateSettings({ language: 'hi' });
    const date = new Date(2026, 11, 8, 12, 0, 0);

    const expectedDate = new Intl.DateTimeFormat('hi', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
    expect(formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' })).toBe(expectedDate);

    const expectedNumber = new Intl.NumberFormat('hi').format(123456);
    expect(formatNumber(123456)).toBe(expectedNumber);

    const pastDate = new Date(Date.now() - 3 * 3600 * 1000);
    const expectedRel = new Intl.RelativeTimeFormat('hi', { numeric: 'auto' }).format(-3, 'hour');
    expect(formatRelativeTime(pastDate)).toBe(expectedRel);
  });

  it('WEB-I18N-007 dates and numbers use the device variant of the app language (en-IN), else the language, with digits 0-9', () => {
    const device = vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-IN');
    try {
      expect(formatLocale()).toBe('en-IN-u-nu-latn');
      updateSettings({ language: 'hi' });
      expect(formatLocale()).toBe('hi-u-nu-latn');
      updateSettings({ language: 'bn' });
      expect(new Intl.NumberFormat(formatLocale()).format(1234)).toBe('1,234');
      expect(i18n.services.formatter?.format(1234, 'number', 'bn', {})).toBe('1,234');
    } finally {
      device.mockRestore();
    }
  });
});
