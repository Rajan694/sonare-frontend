import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { create } from 'zustand';
import { useModeStore } from './mode';
import { useSettingsStore } from '../data/settings';
import { showSnackbar } from './snackbar';
import i18n from '../i18n';

/**
 * Whether the phone has a usable connection, for everything that says "online" or "offline".
 * Android hasn't always checked reachability yet (null): only a definite "no" counts as down.
 */
interface NetworkStore {
  connected: boolean;
}

export const useNetworkStore = create<NetworkStore>(() => ({ connected: true }));

export const isConnected = (state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>): boolean =>
  !!state.isConnected && state.isInternetReachable !== false;

/** Mode changes made here say so in one snackbar (with Undo), not also in the mode toast. */
const setModeQuietly = (mode: 'online' | 'offline') =>
  useModeStore.setState({ mode, toastVisible: false, toastInfo: { mode, silent: true } });

/**
 * The connection came back while in Offline Mode: go Online again, as the Offline Mode sheet
 * promises, unless the listener chose "Stay offline until I switch back". Undo goes back.
 */
export const onConnectionChange = (connected: boolean): void => {
  const was = useNetworkStore.getState().connected;
  useNetworkStore.setState({ connected });
  if (!connected || was) return;
  if (useModeStore.getState().mode !== 'offline' || useSettingsStore.getState().stayOffline) return;
  setModeQuietly('online');
  showSnackbar({
    title: i18n.t('common:toast.backOnline'),
    subtitle: i18n.t('common:toast.connectionReturned'),
    icon: 'cloud',
    action: { label: i18n.t('common:actions.undo'), onPress: () => setModeQuietly('offline') },
  });
};

let started = false;
/** Follows the phone's connection from launch on. */
export const startNetworkWatch = (): void => {
  if (started) return;
  started = true;
  NetInfo.addEventListener((state) => onConnectionChange(isConnected(state)));
};
