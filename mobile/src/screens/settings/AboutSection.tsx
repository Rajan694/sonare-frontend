import React from 'react';
import { View } from 'react-native';
import { Text } from '../../components/ui/Text';
import { Pressable } from '../../components/ui/Pressable';
import { Button } from '../../components/ui/Button';
import { Switch } from '../../components/ui/Switch';
import Icon from '../../components/ui/Icon';
import { useThemeColors, useHardShadows } from '../../theme';
import { useAppUpdateStore } from '../../store/appUpdate';
import { useDevicePrefsStore } from '../../store/devicePrefs';
import { appVersion, isLocalBuild } from '../../native/SonareBuild';
import { ReleaseNotesSheet, formatSize } from '../../components/ReleaseNotesSheet';
import { installUpdate } from '../../components/UpdatePrompt';
import { useTranslation } from 'react-i18next';

export const AboutSection = ({ online }: { online: boolean }) => {
  const hard = useHardShadows();
  const { t } = useTranslation(['settings', 'common']);
  const colors = useThemeColors();
  const { status, release, latest, progress, error, check, download } = useAppUpdateStore();
  const errorReports = useDevicePrefsStore((st) => st.errorReports);
  const setErrorReports = useDevicePrefsStore((st) => st.setErrorReports);
  const [notesOpen, setNotesOpen] = React.useState(false);

  // Look each time Settings opens (a download in progress carries on).
  React.useEffect(() => {
    if (online) check();
  }, [online, check]);

  const onInstall = installUpdate;

  let icon: React.ComponentProps<typeof Icon>['name'] = 'refresh';
  let label = t('about.checkingForUpdates');
  let desc: string | undefined;
  let action: React.ReactNode = null;
  if (!online) {
    icon = 'wifi-off';
    label = t('about.updatesNeedOnline');
    desc = t('about.updatesNeedOnlineDescription');
  } else if (status === 'current') {
    icon = 'check';
    label = latest?.version === appVersion ? t('about.onLatestVersion') : t('about.upToDate');
    desc = t('about.versionIsNewest', { version: appVersion });
    action = (
      <Button variant="outline" size="sm" onPress={() => check()}>
        {t('about.checkAgain')}
      </Button>
    );
  } else if (status === 'dev' && latest) {
    icon = 'info';
    label = t('about.devBuild');
    desc = t('about.devBuildDescription', { version: latest.version });
    action = (
      <Button variant="outline" size="sm" onPress={() => check()}>
        {t('about.checkAgain')}
      </Button>
    );
  } else if (status === 'available' && release) {
    icon = 'download';
    label = t('about.updateAvailable', { version: release.version });
    desc = t('about.availableTapForNotes', { size: formatSize(release.sizeBytes) });
    action = (
      <Button size="sm" onPress={() => download()}>
        {t('common:actions.download')}
      </Button>
    );
  } else if (status === 'downloading' && release) {
    icon = 'download';
    label = t('about.downloading', { version: release.version });
    desc = t('about.downloadProgress', { progress: Math.round(progress * 100), size: formatSize(release.sizeBytes) });
  } else if (status === 'downloaded' && release) {
    icon = 'check';
    label = t('about.downloaded', { version: release.version });
    desc = t('about.downloadedInstall');
    action = (
      <Button size="sm" onPress={onInstall}>
        {t('common:actions.install')}
      </Button>
    );
  } else if (status === 'error') {
    icon = 'warning';
    label = release ? t('about.couldNotDownloadUpdate') : t('about.couldNotCheckUpdates');
    desc = error ?? undefined;
    action = (
      <Button variant="outline" size="sm" onPress={() => (release ? download() : check())}>
        {t('about.tryAgain')}
      </Button>
    );
  }

  // A newer build's changes, or (on the latest release, or a local run) the latest release's.
  const notesRelease =
    release && (status === 'available' || status === 'downloaded')
      ? release
      : (status === 'current' && latest?.version === appVersion) || status === 'dev'
        ? latest
        : null;
  const hasNotes = online && !!notesRelease;
  const notesAction =
    status === 'available'
      ? { label: t('common:actions.download'), run: () => download() }
      : status === 'downloaded'
        ? { label: t('common:actions.install'), run: onInstall }
        : null;

  return (
    <View className="gap-2">
      {notesRelease && (
        <ReleaseNotesSheet
          visible={notesOpen && hasNotes}
          release={notesRelease}
          action={notesAction?.label}
          onAction={() => {
            setNotesOpen(false);
            notesAction?.run();
          }}
          onClose={() => setNotesOpen(false)}
        />
      )}
      <Text className="text-ov font-semibold text-t3 uppercase pl-1">{t('about.section')}</Text>
      <View className="bg-s1 border border-ln rounded-lg overflow-hidden" style={hard.card}>
        <View className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln">
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="info" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">Sonare</Text>
            <Text className="text-bs text-t3">
              {isLocalBuild
                ? t('about.versionDev', { version: appVersion })
                : t('about.version', { version: appVersion })}
            </Text>
          </View>
        </View>
        {/* Off: nothing goes to /client-errors (lib/errorReporting.ts). */}
        <View className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln">
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="warning" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('about.errorReports')}</Text>
            <Text className="text-bs text-t3">{t('about.errorReportsDescription')}</Text>
          </View>
          <Switch value={errorReports} onValueChange={setErrorReports} accessibilityLabel={t('about.errorReports')} />
        </View>
        <View className="px-4 py-3.5 gap-2.5" accessibilityLabel={t('about.updates')}>
          <View className="flex-row items-center gap-3.5">
            {/* A newer build: the row opens its changes. */}
            <Pressable
              className="flex-1 flex-row items-center gap-3.5 min-w-0"
              disabled={!hasNotes}
              onPress={() => setNotesOpen(true)}
              accessibilityRole={hasNotes ? 'button' : undefined}
              accessibilityLabel={hasNotes ? t('about.whatsNew') : undefined}
            >
              <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                <Icon name={icon} size={18} color={colors.t2} />
              </View>
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{label}</Text>
                {desc ? (
                  <Text className="text-bs text-t3" numberOfLines={2}>
                    {desc}
                  </Text>
                ) : null}
              </View>
            </Pressable>
            {action}
          </View>
          {hasNotes && (
            <Button variant="outline" size="sm" className="self-start" onPress={() => setNotesOpen(true)}>
              {t('about.whatsNew')}
            </Button>
          )}
          {status === 'downloading' && (
            <View
              className="h-1.5 rounded-full bg-s3 overflow-hidden"
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
            >
              <View className="h-full bg-acc" style={{ width: `${progress * 100}%` }} />
            </View>
          )}
        </View>
      </View>
    </View>
  );
};
