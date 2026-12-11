import React from 'react';
import { render } from '@testing-library/react-native';
import { AppearanceSection } from '../src/screens/settings/AppearanceSection';
import { TabNavigator } from '../src/navigation/TabNavigator';
import { MiniPlayer } from '../src/components/music/MiniPlayer';
import { themeTokens } from '../../shared/theme/tokens';
import { useAuthStore } from '../src/data/auth';
import { useSettingsStore } from '../src/data/settings';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { makeTrack } from '../test-utils';
import { Text } from '../src/components/ui/Text';
import { Button } from '../src/components/ui/Button';
import { Artwork } from '../src/components/music/Artwork';
import { THEME_IDS } from '../../shared/theme/ids';

const { mockSonarePlayerNative } = require('../jest.setup');

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const mockTabOptions: { current?: Record<string, any> } = { current: undefined };
const mockTabBar: { current?: (props: any) => React.ReactNode } = { current: undefined };

jest.mock('@react-navigation/bottom-tabs', () => {
  const R = require('react');
  return {
    createBottomTabNavigator: () => ({
      Navigator: ({ screenOptions, tabBar, children }: any) => {
        mockTabOptions.current = screenOptions;
        mockTabBar.current = tabBar;
        return R.createElement('View', null, children);
      },
      Screen: () => null,
    }),
    BottomTabBar: () => R.createElement('View', { testID: 'bottom-tab-bar' }),
  };
});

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

const song = makeTrack({ title: 'Brutal Song', artist: 'Brutal Artist' });

const asBrutal = () => {
  useAuthStore.setState({ status: 'signedIn', user: { id: 'a', name: 'Brutal User' } } as never);
  useSettingsStore.setState({ theme: 'brutal' } as never);
};
const asDark = () => {
  useAuthStore.setState({ status: 'guest', user: null } as never);
  useSettingsStore.setState({ theme: 'dark' } as never);
};

describe('Neo-brutalist look (MOB-BRUTAL)', () => {
  it('MOB-BRUTAL-001 theme tokens: bg #f2eee4, lines #111, all radii 0, Space Grotesk', () => {
    asBrutal();
    const brutal = themeTokens('brutal');
    expect(brutal.colors.bg).toBe('#f2eee4');
    expect(brutal.colors.ln).toBe('#111111');
    expect(brutal.radius.xs).toBe(0);
    expect(brutal.radius.md).toBe(0);
    expect(brutal.radius.art).toBe(0);
    expect(brutal.fontDisplay).toBe('Space Grotesk');
  });

  it('MOB-BRUTAL-003 tab bar gets a hard 2px #111 top border under brutal', () => {
    asBrutal();
    render(<TabNavigator />);
    expect(mockTabOptions.current?.tabBarStyle).toMatchObject({
      borderTopWidth: 2,
      borderTopColor: '#111111',
    });

    asDark();
    render(<TabNavigator />);
    expect(mockTabOptions.current?.tabBarStyle).toMatchObject({
      borderTopWidth: 1,
    });
  });

  it('MOB-BRUTAL-004 mini player white bg + hard 2px #111 top border under brutal', () => {
    asBrutal();
    useModeStore.setState({ mode: 'online' });
    usePlayerStore.setState({
      currentTrack: song,
      queue: [song],
      index: 0,
      isPlaying: true,
      positionMs: 0,
      durationMs: 200_000,
    });
    const view = render(<MiniPlayer />);
    expect(viewStyles(view)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ backgroundColor: '#ffffff', borderTopWidth: 2, borderTopColor: '#111111' }),
      ]),
    );

    asDark();
    const darkView = render(<MiniPlayer />);
    expect(viewStyles(darkView)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ backgroundColor: '#ffffff', borderTopWidth: 2 })]),
    );
  });

  it('MOB-BRUTAL-005 AppearanceSection shows Neo-brutalist tile under brutal', () => {
    asBrutal();
    const { getByText } = render(<AppearanceSection layout={() => () => {}} />);
    expect(getByText('Neo-brutalist')).toBeTruthy();
  });

  it('MOB-BRUTAL-002 headings go bold and uppercase only under brutal; body text never', () => {
    asBrutal();
    const view = render(
      <>
        <Text className="text-h1">Heading</Text>
        <Text className="text-bm">Body</Text>
      </>,
    );
    expect(flatten(view.getByText('Heading').props.style)).toMatchObject({
      textTransform: 'uppercase',
      fontWeight: '700',
    });
    expect(flatten(view.getByText('Body').props.style)?.textTransform).toBeUndefined();

    asDark();
    const dark = render(<Text className="text-h1">Heading</Text>);
    expect(flatten(dark.getByText('Heading').props.style)?.textTransform).toBeUndefined();
  });

  it('MOB-BRUTAL-006 picker shows the five themes in order, the chosen one ringed', () => {
    asBrutal();
    const view = render(<AppearanceSection layout={() => () => {}} />);
    const tiles = view.getAllByTestId(/^theme-option-/).map((node) => node.props.testID);
    expect(tiles).toEqual(THEME_IDS.map((id) => `theme-option-${id}`));
    expect(THEME_IDS).toEqual(['dark', 'glass', 'adaptive', 'vinyl', 'brutal']);
    expect(view.getByTestId('theme-ring-brutal')).toBeTruthy();
    expect(view.queryByTestId('theme-ring-dark')).toBeNull();
  });

  it('MOB-BRUTAL-007 filled buttons take a hard 3px #111 shadow only under brutal', () => {
    asBrutal();
    const view = render(<Button onPress={() => {}}>Play</Button>);
    expect(flatten(view.UNSAFE_getByProps({ accessibilityRole: 'button' }).props.style)).toMatchObject({
      boxShadow: '3px 3px 0 #111111',
    });

    asDark();
    const dark = render(<Button onPress={() => {}}>Play</Button>);
    expect(flatten(dark.UNSAFE_getByProps({ accessibilityRole: 'button' }).props.style)?.boxShadow).toBeUndefined();
  });

  afterEach(() => {
    mockSonarePlayerNative.setNotificationAccent.mockClear();
  });

  it('MOB-BRUTAL-008 generated cover art fits inside the hard border, clipped to the corners', () => {
    asBrutal();
    const view = render(<Artwork size={48} gradient={['#111111', '#222222']} />);
    expect(viewStyles(view)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ width: 48, height: 48, borderWidth: 2, borderColor: '#111111' }),
      ]),
    );
    // A full-size Svg would start inside the border and cover its right and bottom edges.
    const svg = view.UNSAFE_getByType('Svg' as never);
    expect(svg.props).toMatchObject({ width: 44, height: 44 });
    expect(view.UNSAFE_getByType('ClipPath' as never).findByType('Rect' as never).props).toMatchObject({
      width: 44,
      height: 44,
    });

    asDark();
    const dark = render(<Artwork size={48} gradient={['#111111', '#222222']} />);
    expect(dark.UNSAFE_getByType('Svg' as never).props).toMatchObject({ width: 48, height: 48 });
  });
});
