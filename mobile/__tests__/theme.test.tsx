import React from 'react';
import { act, render, renderHook } from '@testing-library/react-native';
import { StatusBar, Text } from 'react-native';
import { Screen } from '../src/components/layout/Screen';
import { useAuthStore } from '../src/data/auth';
import { useSettingsStore } from '../src/data/settings';
import { activeThemeId, useThemeColors } from '../src/theme';
import { alice } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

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
});
