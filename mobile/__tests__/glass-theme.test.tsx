import React from 'react';
import { render } from '@testing-library/react-native';
import { GlassWallpaper } from '../src/theme/GlassWallpaper';
import { MiniPlayer } from '../src/components/music/MiniPlayer';
import { TabNavigator } from '../src/navigation/TabNavigator';
import { useAuthStore } from '../src/data/auth';
import { useSettingsStore } from '../src/data/settings';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { alice, makeTrack } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

// The real bottom-tab navigator takes a web-only code path under Jest; this one records the
// screenOptions (where the bar's colours live) and renders the screens' elements only.
const mockTabOptions: { current?: Record<string, any> } = { current: undefined };

jest.mock('@react-navigation/bottom-tabs', () => {
  const R = require('react');
  return {
    createBottomTabNavigator: () => ({
      Navigator: ({ screenOptions, children }: any) => {
        mockTabOptions.current = screenOptions;
        return R.createElement('View', null, children);
      },
      Screen: () => null,
    }),
  };
});

const song = makeTrack({ title: 'Glass Song', artist: 'Glass Artist' });

const asGlass = () => {
  useAuthStore.setState({ status: 'signedIn', user: alice } as never);
  useSettingsStore.setState({ theme: 'glass' } as never);
};
const asDark = () => {
  useAuthStore.setState({ status: 'guest', user: null } as never);
  useSettingsStore.setState({ theme: 'dark' } as never);
};

/** Plain objects merged out of a (possibly nested) style prop. */
const flatten = (style: unknown): Record<string, unknown> | undefined => {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
  return style && typeof style === 'object' ? (style as Record<string, unknown>) : undefined;
};

/** Every flattened style on the Views of a rendered tree. */
const viewStyles = (view: ReturnType<typeof render>) =>
  view
    .UNSAFE_getAllByType('View' as never)
    .map((node) => flatten((node as unknown as { props: { style?: unknown } }).props.style));

beforeEach(() => {
  asDark();
  useModeStore.setState({ mode: 'online' });
  usePlayerStore.setState({
    currentTrack: song,
    queue: [song],
    index: 0,
    isPlaying: true,
    positionMs: 0,
    durationMs: 200_000,
  });
});

describe('glass theme materials (MOB-GLASS)', () => {
  it('MOB-GLASS-001 GlassWallpaper draws the base and four colour glows for glass', () => {
    asGlass();
    const view = render(<GlassWallpaper />);
    expect(view.getByTestId('glass-wallpaper')).toBeTruthy();
    expect(view.UNSAFE_getAllByType('RadialGradient' as never)).toHaveLength(4);
  });

  it('MOB-GLASS-002 GlassWallpaper renders nothing for another theme', () => {
    const view = render(<GlassWallpaper />);
    expect(view.queryByTestId('glass-wallpaper')).toBeNull();
    expect(view.toJSON()).toBeNull();
  });

  it('MOB-GLASS-003 tab bar uses the glass fill and line only under glass', () => {
    asGlass();
    render(<TabNavigator />);
    expect(mockTabOptions.current?.tabBarStyle).toMatchObject({
      backgroundColor: 'rgba(22,24,40,0.97)',
      borderTopColor: 'rgba(255,255,255,0.10)',
    });

    asDark();
    render(<TabNavigator />);
    expect(mockTabOptions.current?.tabBarStyle).toMatchObject({
      backgroundColor: '#060607',
      borderTopColor: '#1a1a1f',
    });
  });

  it('MOB-GLASS-004 mini player uses the glass fill and top highlight only under glass', () => {
    asGlass();
    const glass = viewStyles(render(<MiniPlayer />));
    expect(glass).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ backgroundColor: 'rgba(30,32,52,0.97)', borderTopColor: 'rgba(255,255,255,0.12)' }),
        expect.objectContaining({ backgroundColor: 'rgba(255,255,255,0.24)' }),
      ]),
    );

    asDark();
    const dark = viewStyles(render(<MiniPlayer />));
    expect(dark).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ backgroundColor: 'rgba(30,32,52,0.97)' })]),
    );
    expect(dark).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ backgroundColor: 'rgba(255,255,255,0.24)' })]),
    );
  });
});
