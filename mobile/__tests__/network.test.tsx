import { act } from '@testing-library/react-native';
import { isConnected, onConnectionChange, useNetworkStore } from '../src/store/network';
import { useModeStore } from '../src/store/mode';
import { useSettingsStore } from '../src/data/settings';
import { useSnackbarStore } from '../src/store/snackbar';

const initialSettings = useSettingsStore.getState();

beforeEach(() => {
  useSettingsStore.setState(initialSettings, true);
  useNetworkStore.setState({ connected: true });
  useModeStore.setState({ mode: 'online', toastVisible: false, toastInfo: null });
  useSnackbarStore.setState({ current: null, visible: false });
});

describe('connection status', () => {
  it('MOB-NET-001 only a definite "no internet" counts as offline', () => {
    expect(isConnected({ isConnected: true, isInternetReachable: true })).toBe(true);
    // Android hasn't checked reachability yet: still connected.
    expect(isConnected({ isConnected: true, isInternetReachable: null })).toBe(true);
    expect(isConnected({ isConnected: true, isInternetReachable: false })).toBe(false);
    expect(isConnected({ isConnected: false, isInternetReachable: null })).toBe(false);
  });

  it('MOB-NET-002 the connection returning in Offline Mode goes back online, with Undo', () => {
    act(() => {
      useModeStore.setState({ mode: 'offline' });
      onConnectionChange(false);
    });
    expect(useNetworkStore.getState().connected).toBe(false);
    act(() => onConnectionChange(true));
    expect(useModeStore.getState().mode).toBe('online');
    // One notice: the snackbar with Undo, not also the mode toast.
    expect(useModeStore.getState().toastInfo?.silent).toBe(true);
    const snack = useSnackbarStore.getState().current!;
    expect(snack).toMatchObject({ title: 'Back online', action: { label: 'Undo' } });
    act(() => snack.action!.onPress());
    expect(useModeStore.getState().mode).toBe('offline');
  });

  it('MOB-NET-003 "Stay offline until I switch back" keeps Offline Mode when the connection returns', () => {
    act(() => {
      useSettingsStore.setState({ stayOffline: true });
      useModeStore.setState({ mode: 'offline' });
      onConnectionChange(false);
      onConnectionChange(true);
    });
    expect(useModeStore.getState().mode).toBe('offline');
    expect(useSnackbarStore.getState().current).toBeNull();
  });

  it('MOB-NET-004 staying connected, or Online Mode, changes nothing', () => {
    act(() => onConnectionChange(true));
    expect(useModeStore.getState().mode).toBe('online');
    act(() => {
      onConnectionChange(false);
      onConnectionChange(true);
    });
    expect(useModeStore.getState().mode).toBe('online');
    expect(useSnackbarStore.getState().current).toBeNull();
  });
});
