import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { i18n, currentLanguage, formatLocale } from '../src/i18n';
import { useSettingsStore } from '../src/data/settings';
import { useAuthStore } from '../src/data/auth';
import { api } from '../src/data/api';
import { formatDate, formatNumber, formatRelativeTime, roughDuration, songCount } from '../src/lib/format';
import { SettingsScreen } from '../src/screens/Settings';
import { PlayerSheetsHost } from '../src/components/music/PlayerSheets';
import { sanitizeSettings } from '../../shared/settings';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

describe('Mobile i18n plumbing', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useSettingsStore.setState({ language: null });
    await i18n.changeLanguage('en');
    useAuthStore.setState({ status: 'guest', user: null } as never);
  });

  it('MOB-I18N-001 default English when settings.language is null', () => {
    expect(useSettingsStore.getState().language).toBeNull();
    expect(i18n.language).toBe('en');
    expect(currentLanguage()).toBe('en');
    expect(i18n.t('settings:language.label')).toBe('App language');
  });

  it("MOB-I18N-002 setting language 'hi' in the settings store switches i18n.language", () => {
    useSettingsStore.getState().update({ language: 'hi' });
    expect(useSettingsStore.getState().language).toBe('hi');
    expect(i18n.language).toBe('hi');
    expect(currentLanguage()).toBe('hi');

    useSettingsStore.getState().update({ language: null });
    expect(useSettingsStore.getState().language).toBeNull();
    expect(i18n.language).toBe('en');
    expect(currentLanguage()).toBe('en');
  });

  it('MOB-I18N-003 missing hi key falls back to English', () => {
    // A key only English has yet, the way a new string looks before it is translated.
    i18n.addResource('en', 'common', 'testOnlyInEnglish', 'Only in English');
    useSettingsStore.getState().update({ language: 'hi' });
    expect(i18n.language).toBe('hi');
    // Not a typed key, so t is called as a plain function.
    expect((i18n.t as (key: string) => string)('common:testOnlyInEnglish')).toBe('Only in English');
    expect(i18n.t('settings:language.label')).toBe('ऐप की भाषा');
  });

  it("MOB-I18N-004 the account copy with language: 'hi' switches the app", async () => {
    useAuthStore.setState({
      status: 'signedIn',
      user: { id: 'u1', email: 'user@test.com', displayName: 'User', role: 'user' },
    } as never);
    jest.spyOn(api, 'settings').mockResolvedValue({ language: 'hi' });

    await useSettingsStore.getState().hydrate();

    expect(useSettingsStore.getState().language).toBe('hi');
    expect(i18n.language).toBe('hi');
    expect(currentLanguage()).toBe('hi');
  });

  it("MOB-I18N-005 sanitizeSettings keeps null/'hi' and drops 'xx'", () => {
    expect(sanitizeSettings({ language: null })).toEqual({ language: null });
    expect(sanitizeSettings({ language: 'hi' })).toEqual({ language: 'hi' });
    expect(sanitizeSettings({ language: 'xx' as never })).toEqual({});
  });

  it("MOB-I18N-006 formatDate matches Intl.DateTimeFormat('hi', …) after switching", () => {
    useSettingsStore.getState().update({ language: 'hi' });
    const date = new Date(2026, 11, 8, 14, 30);
    const options = { day: 'numeric', month: 'short', year: 'numeric' } as const;

    expect(formatDate(date)).toBe(new Intl.DateTimeFormat('hi').format(date));
    expect(formatDate(date, options)).toBe(new Intl.DateTimeFormat('hi', options).format(date));

    expect(formatNumber(123456.78)).toBe(new Intl.NumberFormat('hi').format(123456.78));
    expect(formatRelativeTime(Date.now() - 3600 * 1000)).toBe(
      new Intl.RelativeTimeFormat('hi', { numeric: 'auto' }).format(-1, 'hour'),
    );
  });

  it('MOB-I18N-007 the Settings row opens the sheet and picking हिन्दी saves language: hi', () => {
    const { getByLabelText, getByText } = render(
      <>
        <SettingsScreen />
        <PlayerSheetsHost />
      </>,
    );

    const langRow = getByLabelText('App language');
    act(() => {
      fireEvent.press(langRow);
    });

    const hindiOption = getByText('हिन्दी');
    expect(hindiOption).toBeTruthy();

    act(() => {
      fireEvent.press(hindiOption);
    });

    expect(useSettingsStore.getState().language).toBe('hi');
  });

  it('MOB-I18N-008 register sends language only when set', async () => {
    const originalXHR = (globalThis as any).XMLHttpRequest;
    const sentBodies: any[] = [];
    class RegisterXHR {
      status = 200;
      responseText = JSON.stringify({
        accessToken: 'reg_acc',
        refreshToken: 'reg_ref',
        user: { id: 'u1', email: 'test@example.com', displayName: 'Tester', role: 'user' },
      });
      onload: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      send(body?: string) {
        if (body) sentBodies.push(JSON.parse(body));
        setTimeout(() => this.onload?.(), 0);
      }
    }
    (globalThis as any).XMLHttpRequest = RegisterXHR as any;

    try {
      useSettingsStore.setState({ language: null });
      await useAuthStore.getState().signUp('test1@example.com', 'password123', 'Tester 1');
      expect(sentBodies[0]).toEqual({
        email: 'test1@example.com',
        password: 'password123',
        displayName: 'Tester 1',
      });
      expect('language' in sentBodies[0]).toBe(false);

      useSettingsStore.setState({ language: 'hi' });
      await useAuthStore.getState().signUp('test2@example.com', 'password123', 'Tester 2');
      expect(sentBodies[1]).toEqual({
        email: 'test2@example.com',
        password: 'password123',
        displayName: 'Tester 2',
        language: 'hi',
      });
    } finally {
      (globalThis as any).XMLHttpRequest = originalXHR;
    }
  });

  it('MOB-I18N-009 dates and numbers use the phone variant of the app language (en-IN), else the language, with digits 0-9', () => {
    const phone = jest
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({ locale: 'en-IN' } as Intl.ResolvedDateTimeFormatOptions);
    try {
      expect(formatLocale()).toBe('en-IN-u-nu-latn');
      useSettingsStore.setState({ language: 'hi' });
      expect(formatLocale()).toBe('hi-u-nu-latn');
      useSettingsStore.setState({ language: 'bn' });
      expect(new Intl.NumberFormat(formatLocale()).format(1234)).toBe('1,234');
      expect(i18n.services.formatter?.format(1234, 'number', 'bn', {})).toBe('1,234');
    } finally {
      phone.mockRestore();
    }
  });

  it('MOB-I18N-010 Hindi counts: 0 takes the plural, and one hour in a length is घंटा', async () => {
    await i18n.changeLanguage('hi');
    // Hindi's "one" form covers 0 too, so 0 needs its own _zero text.
    expect([0, 1, 2].map(songCount)).toEqual(['0 गाने', '1 गाना', '2 गाने']);
    expect(roughDuration(63 * 60_000)).toBe('1 घंटा 3 मिनट');
    expect(roughDuration(123 * 60_000)).toBe('2 घंटे 3 मिनट');
  });
});
