import React from 'react';
import { render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { RootNavigator } from '../src/navigation/RootNavigator';
import { BrandMark } from '../src/components/ui/BrandMark';
import { useAuthStore } from '../src/data/auth';
import { useDownloadsStore } from '../src/store/downloads';
import { useLocalMusicStore } from '../src/store/localMusic';
import { useDevicePrefsStore } from '../src/store/devicePrefs';
import { useRecentSearchesStore } from '../src/store/recentSearches';
import { useOfflinePlaylistsStore } from '../src/store/offlinePlaylists';
import { useSettingsStore } from '../src/data/settings';
import { useLibraryStore } from '../src/store/library';

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  const { BaseNavigationContainer } = jest.requireActual('@react-navigation/core');
  const mockLinking = actual.LinkingContext;
  const mockR = require('react');
  const mockNavContainer = mockR.forwardRef((props: any, ref: any) =>
    mockR.createElement(
      mockLinking.Provider,
      { value: { options: undefined } },
      mockR.createElement(BaseNavigationContainer, { ...props, ref }),
    ),
  );
  return { ...actual, NavigationContainer: mockNavContainer };
});

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  useAuthStore.setState({ hydrate: jest.fn() } as never);
  useDownloadsStore.setState({ hydrate: jest.fn(async () => {}) } as never);
  useLocalMusicStore.setState({ hydrate: jest.fn(async () => {}) } as never);
  useDevicePrefsStore.setState({ hydrate: jest.fn() } as never);
  useRecentSearchesStore.setState({ hydrate: jest.fn() } as never);
  useOfflinePlaylistsStore.setState({ hydrate: jest.fn() } as never);
  useSettingsStore.setState({ hydrate: jest.fn(async () => {}) } as never);
  useLibraryStore.setState({ favouriteIds: {}, playlists: [], playlistsLoaded: false, followingArtistIds: {} });
});

describe('Step 3f — cold start (JS parts)', () => {
  it('MOB-P3-025 the boot view shows the BrandMark over the spinner while the session loads', () => {
    useAuthStore.setState({ status: 'loading' });
    const { UNSAFE_getByType } = render(<RootNavigator />);
    expect(UNSAFE_getByType(BrandMark as never)).toBeTruthy();
    expect(UNSAFE_getByType('ActivityIndicator' as never)).toBeTruthy();
  });

  it('MOB-P3-026 the NavigationContainer gets the app dark theme colours', () => {
    useAuthStore.setState({ status: 'guest', user: null } as never);
    const { UNSAFE_getByType } = render(<RootNavigator />);
    const container = UNSAFE_getByType(NavigationContainer as never) as unknown as { props: any };
    expect(container.props.theme.colors).toMatchObject({
      background: '#060607',
      card: '#0b0b0d',
      primary: '#ffffff',
      text: '#ffffff',
      border: '#1a1a1f',
      notification: '#00e28a',
    });
  });
});
