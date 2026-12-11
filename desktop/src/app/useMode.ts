import { useEffect, useRef, useState } from 'react';
import type { Mode } from '../types';
import { CAPS } from '../lib/caps';
import { hasInternet } from '../lib/connectivity';
import { updateSettings, useSettings } from '../storage/settings';
import { localLibrary } from '../storage/local';
import { showToast } from '../store/toasts';
import { t } from './commonT';

export const useMode = () => {
  const [mode, setModeRaw] = useState<Mode>('online');
  const effectiveMode: Mode = CAPS.offlineMode ? mode : 'online';
  const { stayOffline } = useSettings();
  const stayOfflineRef = useRef(stayOffline);
  stayOfflineRef.current = stayOffline;
  // Track whether user explicitly changed mode in this session
  const userChangedMode = useRef(false);
  // Ensure connectivity check starts at most once per launch
  const launchCheckStarted = useRef(false);
  // Read inside queue updaters, which must not close over a stale mode.
  const modeRef = useRef<Mode>(effectiveMode);
  modeRef.current = effectiveMode;
  const setMode = (m: Mode) => {
    userChangedMode.current = true;
    if (!CAPS.offlineMode || m === mode) return;
    setModeRaw(m);
    if (m === 'online') {
      updateSettings({ stayOffline: false });
      showToast({ title: t('toast.connected'), icon: 'cloud', variant: 'acc' });
    } else {
      showToast({
        title: t('toast.switchedToOffline'),
        description: t('toast.showingMusicOnDevice'),
        icon: 'smartphone',
        variant: 'gold',
      });
    }
  };

  // On the way into Offline Mode (a switch, a lost connection, or a launch that starts there), scan
  // the music folders again: songs may have been deleted or moved since the last scan, and the
  // offline library is all there is to play. Unchanged files aren't re-read, so this stays quick.
  useEffect(() => {
    if (effectiveMode === 'offline') void localLibrary.rescan().catch(() => {});
  }, [effectiveMode]);

  // "Stay offline until I switch back" survives restarts (FLOWS 1.1).
  useEffect(() => {
    if (CAPS.offlineMode && stayOffline) setModeRaw('offline');
  }, [stayOffline]);

  // Check internet connectivity once on launch for Neutralino window builds
  useEffect(() => {
    if (!CAPS.offlineMode || launchCheckStarted.current) return;
    launchCheckStarted.current = true;
    hasInternet().then((online) => {
      if (online || userChangedMode.current || stayOfflineRef.current) return;
      setModeRaw('offline');
      showToast({
        title: t('toast.noInternet'),
        description: t('toast.noInternetDesc'),
        icon: 'smartphone',
        variant: 'gold',
      });
    });
  }, []);
  // The connection came back while in Offline Mode: unless the listener chose "Stay offline until
  // I switch back", go Online again, as the Offline Mode dialog promises. Undo puts it back.
  useEffect(() => {
    if (!CAPS.offlineMode) return;
    const onOnline = () => {
      void hasInternet().then((online) => {
        if (!online || modeRef.current !== 'offline' || stayOfflineRef.current) return;
        setModeRaw('online');
        showToast({
          title: t('toast.backOnline'),
          description: t('toast.backOnlineDesc'),
          icon: 'cloud',
          variant: 'acc',
          action: { label: t('actions.undo'), onClick: () => setModeRaw('offline') },
        });
      });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  return { mode, effectiveMode, setMode, modeRef };
};
