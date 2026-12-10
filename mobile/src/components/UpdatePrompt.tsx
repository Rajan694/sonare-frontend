import React from 'react';
import { AppState } from 'react-native';
import { useAppUpdateStore } from '../store/appUpdate';
import { useModeStore } from '../store/mode';
import { ReleaseNotesSheet } from './ReleaseNotesSheet';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { showSnackbar } from '../store/snackbar';

/** Back in the app after this long counts as opening it again. */
const REOPEN_MS = 12 * 60 * 60 * 1000;

/**
 * A newer build was found and isn't installed yet (found, downloading or downloaded). Never in a
 * local run: the store keeps `release` empty there.
 */
export const useUpdateWaiting = (): boolean =>
  useAppUpdateStore(
    (s) => s.release !== null && (s.status === 'available' || s.status === 'downloading' || s.status === 'downloaded'),
  );

/** Hands the downloaded APK to Android's installer, explaining the one-time permission. */
export const installUpdate = async () => {
  if ((await useAppUpdateStore.getState().install()) === 'permission') {
    showSnackbar({
      title: i18n.t('settings:about.installPermissionTitle'),
      subtitle: i18n.t('settings:about.installPermissionBody'),
      icon: 'warning',
    });
  }
};

/**
 * When the app opens (and when it comes back after half a day) it looks for a newer release in
 * Online mode and, when there is one, shows its changes with Download (or Install once the APK is
 * on the phone). "Later" leaves the red dot on the profile button; Settings → About has the rest.
 */
export const UpdatePrompt = () => {
  const { t } = useTranslation(['settings', 'common']);
  const online = useModeStore((s) => s.mode === 'online');
  const release = useAppUpdateStore((s) => s.release);
  const status = useAppUpdateStore((s) => s.status);
  const [open, setOpen] = React.useState(false);
  const lastAsked = React.useRef(0);

  React.useEffect(() => {
    if (!online) return;
    const ask = async () => {
      const now = Date.now();
      if (lastAsked.current && now - lastAsked.current < REOPEN_MS) return;
      lastAsked.current = now;
      const { check } = useAppUpdateStore.getState();
      await check();
      const after = useAppUpdateStore.getState();
      if (after.release && (after.status === 'available' || after.status === 'downloaded')) setOpen(true);
    };
    ask();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') ask();
    });
    return () => sub.remove();
  }, [online]);

  if (!release) return null;
  const action =
    status === 'downloaded'
      ? t('common:actions.install')
      : status === 'available'
        ? t('common:actions.download')
        : undefined;
  return (
    <ReleaseNotesSheet
      visible={open && !!action}
      release={release}
      title={t('about.updateAvailable', { version: release.version })}
      action={action}
      onAction={() => {
        setOpen(false);
        if (status === 'downloaded') installUpdate();
        else useAppUpdateStore.getState().download();
      }}
      onClose={() => setOpen(false)}
    />
  );
};
