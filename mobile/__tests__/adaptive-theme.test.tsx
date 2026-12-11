import { render, renderHook, waitFor } from '@testing-library/react-native';
import { NativeModules, StatusBar, Text } from 'react-native';
import { useAdaptiveHueStore } from '../src/theme/adaptive';
import { ThemeProvider, useTheme, useThemeColors } from '../src/theme';
import { Screen } from '../src/components/layout/Screen';
import { useAuthStore } from '../src/data/auth';
import { useSettingsStore } from '../src/data/settings';
import { usePlayerStore } from '../src/store/player';
import { clearArtColorCache } from '../src/hooks/useArtColor';
import { alice, makeTrack } from '../test-utils';

const native = NativeModules.SonareLibrary as {
  scan: jest.Mock;
  artworkFor: jest.Mock;
  artworkPixels: jest.Mock;
};

/** 16 x 16 RGBA pixels of a solid red cover, base64. */
const redCoverBase64 = (): string => {
  const bytes = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < bytes.length; i += 4) {
    bytes[i] = 255;
    bytes[i + 1] = 0;
    bytes[i + 2] = 0;
    bytes[i + 3] = 255;
  }
  return Buffer.from(bytes).toString('base64');
};

const asSignedIn = (theme: string) => {
  useAuthStore.setState({ status: 'signedIn', user: alice } as never);
  useSettingsStore.setState({ theme } as never);
};

const asGuest = () =>
  useAuthStore.setState({ status: 'guest', user: null, accessToken: null, refreshToken: null } as never);

const setHue = (hue: number | null) => {
  useAdaptiveHueStore.getState().setHue(hue);
};

const statusBarProps = (view: ReturnType<typeof render>) => {
  const bar = view.UNSAFE_getByType(StatusBar as never) as unknown as { props: Record<string, unknown> };
  return bar.props;
};

beforeEach(() => {
  asGuest();
  useSettingsStore.setState({ theme: 'dark' } as never);
  setHue(null);
  clearArtColorCache();
  usePlayerStore.setState({ currentTrack: null } as never);
  native.artworkPixels.mockReset().mockResolvedValue(null);
});

describe('adaptive theme tint (MOB-ADAPT)', () => {
  it('MOB-ADAPT-001 adaptive theme + a coloured cover tints surfaces (bg/s2/t2)', () => {
    asSignedIn('adaptive');
    setHue(210); // blue-ish cover hue
    const { result } = renderHook(() => useTheme());
    expect(result.current.colors.bg).toMatch(/^hsl\(210/);
    expect(result.current.colors.s2).toMatch(/^hsl\(210/);
    expect(result.current.colors.t2).toMatch(/^hsl\(210/);
    // accents stay fixed
    expect(result.current.colors.acc).toBe('#00e28a');
    expect(result.current.colors.gold).toBe('#ffc24d');
  });

  it('MOB-ADAPT-002 adaptive theme without a hue keeps the resting dark colours', () => {
    asSignedIn('adaptive');
    setHue(null);
    const { result } = renderHook(() => useTheme());
    expect(result.current.colors.bg).toBe('#000000');
    expect(result.current.colors.s2).toBe('#111114');
    expect(result.current.colors.t2).toBe('#9a9aa8');
  });

  it('MOB-ADAPT-003 a non-adaptive theme is untouched even when a hue is stored', () => {
    asSignedIn('vinyl');
    setHue(210);
    const { result } = renderHook(() => useTheme());
    expect(result.current.colors.bg).toBe('#f1e6d2');
    expect(result.current.colors.s2).toBe('#fbf6ec');
    expect(result.current.colors.t2).toBe('#584231');
    expect(result.current.colors.acc).toBe('#1d6b66');
  });

  it('MOB-ADAPT-004 useThemeColors follows the adaptive tint', () => {
    asSignedIn('adaptive');
    setHue(210);
    const { result } = renderHook(() => useThemeColors());
    expect(result.current.bg).toMatch(/^hsl\(210/);
    expect(result.current.acc).toBe('#00e28a');
  });

  it('MOB-ADAPT-005 guest on adaptive stays resting dark', () => {
    asGuest();
    useSettingsStore.setState({ theme: 'adaptive' } as never);
    setHue(210);
    const { result } = renderHook(() => useTheme());
    expect(result.current.colors.bg).toBe('#000000');
  });

  it('MOB-ADAPT-006 ThemeProvider tints from the current cover art', async () => {
    asSignedIn('adaptive');
    native.artworkPixels.mockResolvedValue(redCoverBase64());
    usePlayerStore.setState({
      currentTrack: makeTrack({ id: 'yt:t1', thumbnail: 'https://i.ytimg.com/vi/abc123/maxresdefault.jpg' }),
    } as never);

    const { result } = renderHook(() => useTheme(), {
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    });

    // The theme tints once the cover reads (red → hue near 0).
    await waitFor(() => expect(result.current.colors.bg).not.toBe('#000000'));
    expect(result.current.colors.bg).toMatch(/^hsl\(/);

    // Root View paints the tinted colour (and no key: the root stays one View).
    const view = render(
      <ThemeProvider>
        <Text>Adaptive</Text>
      </ThemeProvider>,
    );
    const style = (view.UNSAFE_getByType('View' as never) as unknown as { props: { style: unknown } }).props.style;
    const bg = (Array.isArray(style) ? style : [style]).flat()[0];
    expect(bg).toMatchObject({ backgroundColor: result.current.colors.bg });
    view.unmount();
  });

  it('MOB-ADAPT-007 the status bar follows the tinted theme', async () => {
    asSignedIn('adaptive');
    native.artworkPixels.mockResolvedValue(redCoverBase64());
    usePlayerStore.setState({
      currentTrack: makeTrack({ id: 'yt:t2', thumbnail: 'https://i.ytimg.com/vi/def456/maxresdefault.jpg' }),
    } as never);

    const view = render(
      <ThemeProvider>
        <Screen>
          <Text>Adaptive screen</Text>
        </Screen>
      </ThemeProvider>,
    );
    await waitFor(() => expect(statusBarProps(view).backgroundColor).toMatch(/^hsl\(/));
    expect(statusBarProps(view).barStyle).toBe('light-content');
    view.unmount();
  });

  it('MOB-ADAPT-008 a non-adaptive theme reads no cover art', () => {
    asSignedIn('vinyl');
    native.artworkPixels.mockResolvedValue(redCoverBase64());
    usePlayerStore.setState({ currentTrack: makeTrack({ id: 'yt:t3' }) } as never);

    render(
      <ThemeProvider>
        <Text>Vinyl</Text>
      </ThemeProvider>,
    );

    // The native module is not asked at all: only the adaptive theme reads the cover.
    expect(native.artworkPixels).not.toHaveBeenCalled();
  });
});
