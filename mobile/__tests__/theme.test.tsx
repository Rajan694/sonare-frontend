import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { StatusBar, Text } from 'react-native';
import { AppearanceSection } from '../src/screens/settings/AppearanceSection';
import { Screen } from '../src/components/layout/Screen';
import { useAuthStore } from '../src/data/auth';
import { useSettingsStore } from '../src/data/settings';
import { activeThemeId, useThemeColors } from '../src/theme';
import { alice } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const SRC = path.join(__dirname, '..', 'src');

/** Every .ts/.tsx file under a directory. */
const sourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });

// The dark-theme hexes the app used to hard-code; theme tokens replace them.
const LEGACY_HEX = /#(00e28a|9a9aa8|7e7e8c|5a5a66|ffc24d)\b/i;
const offenders = (files: string[]) =>
  files.filter((file) => LEGACY_HEX.test(fs.readFileSync(file, 'utf8'))).map((file) => path.relative(SRC, file));

const asGuest = () =>
  useAuthStore.setState({ status: 'guest', user: null, accessToken: null, refreshToken: null } as never);
const asSignedIn = (theme: string) => {
  useAuthStore.setState({ status: 'signedIn', user: alice } as never);
  useSettingsStore.setState({ theme } as never);
};

const statusBarProps = (view: ReturnType<typeof render>) => {
  const bar = view.UNSAFE_getByType(StatusBar as never) as unknown as { props: Record<string, unknown> };
  return bar.props;
};

beforeEach(() => {
  asGuest();
  useSettingsStore.setState({ theme: 'dark' } as never);
});

describe('active theme (MOB-THEME)', () => {
  it('MOB-THEME-001 active theme is dark for a guest', () => {
    asGuest();
    expect(useSettingsStore.getState().theme).toBe('dark');
  });

  it('MOB-THEME-002 active theme follows settings.theme for a signed-in user', () => {
    asSignedIn('vinyl');
    expect(activeThemeId()).toBe('vinyl');
  });

  it('MOB-THEME-003 falls back to dark after sign-out', () => {
    asSignedIn('vinyl');
    asGuest();
    expect(activeThemeId()).toBe('dark');
  });

  it('MOB-THEME-004 useThemeColors returns vinyl bg for a signed-in vinyl user', () => {
    asSignedIn('vinyl');
    const { result } = renderHook(() => useThemeColors());
    expect(result.current.bg).toBe('#f1e6d2');
  });

  it('MOB-THEME-005 Screen paints the themed status bar colour on dark', () => {
    asGuest();
    const view = render(
      <Screen>
        <Text>Themed screen</Text>
      </Screen>,
    );
    expect(statusBarProps(view).barStyle).toBe('light-content');
    expect(statusBarProps(view).backgroundColor).toBe('#000000');
  });

  it('MOB-THEME-006 Screen paints the themed status bar colour on light', () => {
    asSignedIn('vinyl');
    const view = render(
      <Screen>
        <Text>Themed screen</Text>
      </Screen>,
    );
    expect(statusBarProps(view).barStyle).toBe('dark-content');
    expect(statusBarProps(view).backgroundColor).toBe('#f1e6d2');
  });

  it('MOB-THEME-007 useThemeColors re-renders when the theme or sign-in changes', () => {
    asSignedIn('dark');
    const { result } = renderHook(() => useThemeColors());
    expect(result.current.bg).toBe('#000000');
    act(() => useSettingsStore.setState({ theme: 'vinyl' } as never));
    expect(result.current.bg).toBe('#f1e6d2');
    act(() => asGuest());
    expect(result.current.bg).toBe('#000000');
  });

  it('MOB-THEME-010 AppearanceSection renders both theme cards', () => {
    asSignedIn('dark');
    const { getByText } = render(<AppearanceSection layout={() => () => {}} />);

    expect(getByText('Sonare Dark')).toBeTruthy();
    expect(getByText('Retro Vinyl')).toBeTruthy();
  });

  it('MOB-THEME-011 picking vinyl switches settings.theme', () => {
    asSignedIn('dark');
    const { getByText } = render(<AppearanceSection layout={() => () => {}} />);

    fireEvent.press(getByText('Retro Vinyl'));

    expect(useSettingsStore.getState().theme).toBe('vinyl');
  });

  it('MOB-THEME-012 guest hint shows and pressing does nothing', () => {
    asGuest();
    const { getByText } = render(<AppearanceSection layout={() => () => {}} />);

    expect(getByText('Sign in to choose a theme')).toBeTruthy();

    fireEvent.press(getByText('Retro Vinyl'));
    expect(useSettingsStore.getState().theme).toBe('dark');
  });

  it('MOB-THEME-013 settings.theme is ignored for guests: active theme stays dark', () => {
    useSettingsStore.setState({ theme: 'vinyl' } as never);
    asGuest();
    expect(activeThemeId()).toBe('dark');
  });

  it('MOB-THEME-030 screens take their colours from the theme tokens', () => {
    expect(offenders(sourceFiles(path.join(SRC, 'screens')))).toEqual([]);
  });

  it('MOB-THEME-040 components and navigation take their colours from the theme tokens', () => {
    // BrandMark is the logo: its green and black are the mark's own colours.
    const files = [...sourceFiles(path.join(SRC, 'components')), ...sourceFiles(path.join(SRC, 'navigation'))].filter(
      (file) => path.basename(file) !== 'BrandMark.tsx',
    );
    expect(offenders(files)).toEqual([]);
  });
});
