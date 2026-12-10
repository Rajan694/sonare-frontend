import React, { useCallback, useState } from 'react';
import { View, ScrollView, Alert } from 'react-native';
import { Text } from '../components/ui/Text';
import { Pressable } from '../components/ui/Pressable';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { IconButton } from '../components/ui/IconButton';
import { SegmentedControl } from '../components/ui/Segmented';
import { Button } from '../components/ui/Button';
import { Switch } from '../components/ui/Switch';
import { Chip } from '../components/ui/Chip';
import { useSectionJump } from '../hooks/useSectionJump';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { useModeStore } from '../store/mode';
import { useNetworkStore } from '../store/network';
import { useAuthStore } from '../data/auth';
import { useSyncStatus } from '../data/sync';
import { useSettingsStore, type AudioQuality, type DownloadFormat } from '../data/settings';
import { useDownloadsStore } from '../store/downloads';
import { cn } from '../lib/cn';
import Icon from '../components/ui/Icon';
import { usePlayerSheets } from '../components/music/PlayerSheets';
import { headsetActionLabel, lyricsScriptLabel, useDevicePrefsStore } from '../store/devicePrefs';
import { useAppUpdateStore } from '../store/appUpdate';
import { appVersion, isLocalBuild } from '../native/SonareBuild';
import { VerifyEmailCode } from '../components/account/VerifyEmailCode';
import { ReleaseNotesSheet, formatSize } from '../components/ReleaseNotesSheet';
import { installUpdate } from '../components/UpdatePrompt';
import { SEEK_STEPS, sanitizeSeekStep } from '../../../shared/player/seek';
import { SUPPORTED_LANGUAGES } from '../../../shared/i18n/languages';
import { SonarePlayer } from '../native/SonarePlayer';
import { formatBytes } from '../lib/format';
import { musicFolders, useLocalMusicStore } from '../store/localMusic';
import i18n from '../i18n';
import { showSnackbar, showErrorSnackbar } from '../store/snackbar';

// Labels are getters, so they follow the app language.
export const SETTINGS_SECTIONS = [
  {
    id: 'connection',
    get label() {
      return i18n.t('settings:connection.section');
    },
  },
  {
    id: 'playback',
    get label() {
      return i18n.t('settings:playback.section');
    },
  },
  {
    id: 'library',
    get label() {
      return i18n.t('settings:library.section');
    },
  },
  {
    id: 'account',
    get label() {
      return i18n.t('settings:account.section');
    },
  },
  {
    id: 'language',
    get label() {
      return i18n.t('settings:language.section');
    },
  },
  {
    id: 'about',
    get label() {
      return i18n.t('settings:about.section');
    },
  },
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

export const SECTION_LABELS = {} as Record<SettingsSectionId, string>;
SETTINGS_SECTIONS.forEach((s) => Object.defineProperty(SECTION_LABELS, s.id, { get: () => s.label, enumerable: true }));

export const SettingsScreen = () => {
  const { t } = useTranslation(['settings', 'common', 'auth']);
  // Music folders: how many, or that Sonare may not read them yet.
  const musicPermission = useLocalMusicStore((state) => state.permission);
  const phoneSongs = useLocalMusicStore((state) => state.songs);
  const hiddenFolders = useLocalMusicStore((state) => state.hidden);
  const bottom = useBottomOverlayHeight();
  const foldersSummary = React.useMemo(() => {
    if (musicPermission !== 'granted') return t('folders.allowAccess');
    const folders = musicFolders({ songs: phoneSongs, hidden: hiddenFolders });
    const shown = folders.filter((f) => !f.hidden).length;
    return folders.length === 0 ? t('folders.none') : t('folders.shown', { shown, count: folders.length });
  }, [musicPermission, phoneSongs, hiddenFolders, t]);
  const sync = useSyncStatus();
  const navigation = useNavigation<any>();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const mode = useModeStore((s) => s.mode);
  const setMode = useModeStore((s) => s.setMode);

  const confirmSignOut = () =>
    Alert.alert(t('signOut.title'), t('signOut.body'), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      { text: t('signOut.confirm'), style: 'destructive', onPress: () => signOut() },
    ]);

  const isGold = mode === 'offline';
  const connected = useNetworkStore((s) => s.connected);
  const showSheet = usePlayerSheets((st) => st.show);
  const lyricsScript = useDevicePrefsStore((st) => st.lyricsScript);
  const autoplaySimilar = useDevicePrefsStore((st) => st.autoplaySimilar);
  const setAutoplaySimilar = useDevicePrefsStore((st) => st.setAutoplaySimilar);
  const seekStep = useDevicePrefsStore((st) => st.seekStep);
  const setSeekStep = useDevicePrefsStore((st) => st.setSeekStep);
  const headsetActions = useDevicePrefsStore((st) => st.headsetActions);
  const headsetSummary = React.useMemo(
    () =>
      `${headsetActionLabel(headsetActions.single)} · ${headsetActionLabel(headsetActions.double)} · ${headsetActionLabel(headsetActions.triple)}`,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t changes with the language, so the labels do too
    [headsetActions, t],
  );
  const streamQuality = useSettingsStore((s) => s.streamQuality);
  const downloadQuality = useSettingsStore((s) => s.downloadQuality);
  const downloadFormat = useSettingsStore((s) => s.downloadFormat);
  const language = useSettingsStore((s) => s.language);
  const updateSettings = useSettingsStore((s) => s.update);
  const languageName = SUPPORTED_LANGUAGES.find((l) => l.code === (language ?? 'en'))?.name ?? 'English';
  const location = useDownloadsStore((s) => s.location);
  const doneCount = useDownloadsStore((s) => Object.values(s.items).filter((d) => d.status === 'done').length);
  const activeCount = useDownloadsStore(
    (s) => Object.values(s.items).filter((d) => d.status === 'queued' || d.status === 'downloading').length,
  );

  const changeLocation = async () => {
    try {
      await useDownloadsStore.getState().chooseLocation();
    } catch (e: any) {
      showErrorSnackbar(e, changeLocation, t('downloads.couldNotChangeFolder'));
    }
  };

  const locationOptions = () =>
    Alert.alert(t('downloads.downloadLocation'), t('downloads.locationBody', { location: location.label }), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      ...(location.treeUri
        ? [
            {
              text: t('downloads.useFolder', { folder: 'Music/Sonare' }),
              onPress: () => useDownloadsStore.getState().resetLocation(),
            },
          ]
        : []),
      { text: t('downloads.chooseFolder'), onPress: () => changeLocation() },
    ]);

  // The Account section exists only when signed in; its chip with it.
  const signedIn = !!user;
  const visibleIds = React.useMemo(
    () => SETTINGS_SECTIONS.filter((s) => s.id !== 'account' || signedIn).map((s) => s.id),
    [signedIn],
  );
  const sections = useSectionJump(visibleIds);

  return (
    <Screen scrollable={false} className="bg-bg">
      <Header
        titleAlign="start"
        title={<Text className="text-tl font-semibold text-t1">{t('title')}</Text>}
        left={
          <IconButton
            icon={<Icon name="back" size={20} color="#FFFFFF" />}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('common:actions.goBack')}
          />
        }
      />

      {/* Sticky Quick-jump Chips */}
      <View className="border-b border-ln bg-bg">
        <ScrollView
          ref={sections.chipRowRef}
          testID="settings-chips-scroll"
          horizontal
          showsHorizontalScrollIndicator={false}
          className="py-2.5"
          contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
          accessibilityRole="tablist"
        >
          {visibleIds.map((id) => (
            <View key={id} testID={`settings-chip-container-${id}`} onLayout={sections.chipLayout(id)}>
              <Chip label={SECTION_LABELS[id]} active={sections.active === id} onPress={() => sections.jumpTo(id)} />
            </View>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        ref={sections.listRef}
        testID="settings-main-scroll"
        onScroll={sections.onScroll}
        onScrollBeginDrag={sections.onScrollBeginDrag}
        scrollEventThrottle={16}
        className="flex-1 px-5 pt-2"
        contentContainerStyle={{ paddingBottom: bottom, gap: 18 }}
      >
        {/* Account Profile Card */}
        <View className="bg-s1 border border-ln rounded-lg p-3.5 flex-row items-center gap-3.5">
          <View className="w-[52px] h-[52px] rounded-full bg-s3 items-center justify-center overflow-hidden">
            {user?.displayName ? (
              <Text className="text-t1 text-h2 font-semibold">{user.displayName.charAt(0).toUpperCase()}</Text>
            ) : (
              <Icon name="user" size={24} color="#9A9AA8" />
            )}
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tl font-semibold text-t1 truncate" numberOfLines={1}>
              {user?.displayName || t('account.guestTitle')}
            </Text>
            <Text className="text-bs text-t2 truncate" numberOfLines={1}>
              {user?.email || t('account.guestSyncHint')}
            </Text>
          </View>
          <View
            className={cn(
              'h-[26px] px-2.5 rounded-full flex-row items-center gap-1.5',
              isGold || !connected ? 'bg-goldbg' : 'bg-accbg',
            )}
          >
            <View className={cn('w-1.5 h-1.5 rounded-full', isGold || !connected ? 'bg-gold' : 'bg-acc')} />
            <Text className={cn('text-ls font-semibold uppercase', isGold || !connected ? 'text-gold' : 'text-acc')}>
              {isGold
                ? t('common:connection.chipOffline')
                : connected
                  ? t('common:connection.online')
                  : t('common:connection.noInternet')}
            </Text>
          </View>
        </View>

        {/* Guests: the way in (signed-in people find Sign out at the bottom) */}
        {!user ? (
          <View className="flex-row gap-2.5">
            <Button
              variant="accent"
              size="sm"
              className="flex-1"
              onPress={() => navigation.navigate('SignIn', { mode: 'signup' })}
            >
              {t('account.createAccount')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onPress={() => navigation.navigate('SignIn', { mode: 'signin' })}
            >
              {t('account.signIn')}
            </Button>
          </View>
        ) : null}

        {user?.emailVerified === false && (
          <View className="bg-s1 border border-ln rounded-lg p-3.5 gap-3">
            <View className="gap-0.5">
              <Text className="text-tm font-semibold text-t1">{t('account.emailNotVerified')}</Text>
              <Text className="text-bs text-t3">{t('account.emailNotVerifiedCode', { email: user.email })}</Text>
            </View>
            <VerifyEmailCode
              email={user.email}
              onVerified={() =>
                showSnackbar({
                  title: t('auth:verifyEmailCode.verified'),
                  subtitle: t('account.emailVerifiedBody', { email: user.email }),
                  icon: 'check',
                })
              }
            />
          </View>
        )}

        {/* Connection Mode Section */}
        <View
          testID="settings-section-connection"
          className="bg-s1 border border-ln rounded-lg p-3.5 gap-3"
          onLayout={sections.sectionLayout('connection')}
        >
          <View className="gap-0.5">
            <Text className="text-tm font-semibold text-t1">{SECTION_LABELS.connection}</Text>
            <Text className="text-bs text-t3">{t('connection.descriptionShort')}</Text>
          </View>
          <SegmentedControl
            options={[
              { value: 'online', label: t('common:mode.online') },
              { value: 'offline', label: t('common:mode.offline') },
            ]}
            value={mode}
            onChange={(value) => {
              if (value === 'offline' && mode === 'online') {
                navigation.navigate('ModeSwitch', { targetMode: 'offline' });
              } else {
                setMode(value as 'online' | 'offline');
              }
            }}
            variant="cloud-device"
          />
          {isGold ? (
            <View className="flex-row items-center gap-2 p-2.5 px-3 bg-goldbg border border-[rgba(255,194,77,0.22)] rounded-md">
              <View className="w-1.5 h-1.5 rounded-full bg-gold" />
              <Text className="text-bs text-t2 flex-1">
                {sync.pending ? t('connection.offlinePending', { count: sync.pending }) : t('connection.offlinePhone')}
              </Text>
            </View>
          ) : (
            <View className="flex-row items-center gap-2 p-2.5 px-3 bg-accbg border border-[rgba(0,226,138,0.22)] rounded-md">
              <View className="w-1.5 h-1.5 rounded-full bg-acc" />
              <Text className="text-bs text-t2 flex-1">
                {sync.syncing
                  ? t('connection.onlineSyncing', { count: sync.pending })
                  : sync.pending
                    ? t('connection.onlineWaiting', { count: sync.pending })
                    : t('connection.onlineActive')}
              </Text>
            </View>
          )}
        </View>

        {/* Playback Settings Group */}
        <View testID="settings-section-playback" className="gap-2" onLayout={sections.sectionLayout('playback')}>
          <Text className="text-ov font-semibold text-t3 uppercase pl-1">{SECTION_LABELS.playback}</Text>
          <View className="bg-s1 border border-ln rounded-lg py-1 overflow-hidden">
            <View className="px-4 py-3.5 gap-2.5 border-b border-ln">
              <View className="gap-0.5">
                <Text className="text-tm font-medium text-t1">{t('playback.streamingQuality')}</Text>
                <Text className="text-bs text-t3">{t('playback.appliesNextSongLowSaves')}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'low', label: t('qualities.lowShort') },
                  { value: 'normal', label: t('qualities.normal') },
                  { value: 'high', label: t('qualities.high') },
                ]}
                value={streamQuality}
                onChange={(v) => updateSettings({ streamQuality: v as AudioQuality })}
              />
            </View>
            <View className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln">
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{t('playback.autoplay')}</Text>
                <Text className="text-bs text-t3">{t('playback.autoplayDescription')}</Text>
              </View>
              <Switch
                value={autoplaySimilar}
                onValueChange={setAutoplaySimilar}
                accessibilityLabel={t('playback.autoplay')}
              />
            </View>
            <View className="px-4 py-3.5 gap-2.5 border-b border-ln">
              <View className="gap-0.5">
                <Text className="text-tm font-medium text-t1">{t('playback.rewindFastForward')}</Text>
                <Text className="text-bs text-t3">{t('playback.rewindFastForwardDescription')}</Text>
              </View>
              <SegmentedControl
                options={SEEK_STEPS.map((step) => ({
                  value: String(step),
                  label: step === 0 ? t('seekSteps.off') : t('seekSteps.seconds', { step }),
                }))}
                value={String(seekStep)}
                onChange={(v) => setSeekStep(sanitizeSeekStep(Number(v)))}
              />
            </View>
            <Pressable
              onPress={() => navigation.navigate('Equalizer')}
              className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
            >
              <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                <Icon name="equalizer" size={18} color="#9A9AA8" />
              </View>
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{t('playback.equalizerEffects')}</Text>
                <Text className="text-bs text-t3 truncate">{t('playback.equalizerEffectsDescription')}</Text>
              </View>
              <Icon name="chevron-right" size={16} color="#7E7E8C" />
            </Pressable>

            <Pressable
              onPress={() => showSheet('lyrics')}
              className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
              accessibilityRole="button"
              accessibilityLabel={t('audio.lyricsLanguage')}
            >
              <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                <Icon name="lyrics" size={18} color="#9A9AA8" />
              </View>
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{t('audio.lyricsLanguage')}</Text>
                <Text className="text-bs text-t3 truncate" numberOfLines={1}>
                  {lyricsScriptLabel(lyricsScript)}
                </Text>
              </View>
              <Icon name="chevron-right" size={16} color="#7E7E8C" />
            </Pressable>

            <Pressable
              onPress={() => showSheet('headset')}
              className="flex-row items-center gap-3.5 px-4 py-3.5"
              accessibilityRole="button"
              accessibilityLabel={t('headset.title')}
            >
              <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                <Icon name="headphones" size={18} color="#9A9AA8" />
              </View>
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{t('headset.title')}</Text>
                <Text className="text-bs text-t3 truncate" numberOfLines={1}>
                  {headsetSummary}
                </Text>
              </View>
              <Icon name="chevron-right" size={16} color="#7E7E8C" />
            </Pressable>
          </View>
        </View>

        {/* Downloads */}
        <View testID="settings-section-library" className="gap-2" onLayout={sections.sectionLayout('library')}>
          <Text className="text-ov font-semibold text-t3 uppercase pl-1">{SECTION_LABELS.library}</Text>
          <View className="bg-s1 border border-ln rounded-lg overflow-hidden">
            <Pressable
              onPress={() => navigation.navigate('Folders')}
              className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
            >
              <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                <Icon name="folder" size={18} color="#9A9AA8" />
              </View>
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{t('common:nav.musicFolders')}</Text>
                <Text className="text-bs text-t3 truncate">{foldersSummary}</Text>
              </View>
              <Icon name="chevron-right" size={16} color="#7E7E8C" />
            </Pressable>

            <View className="px-4 py-3.5 gap-2.5 border-b border-ln">
              <View className="gap-0.5">
                <Text className="text-tm font-medium text-t1">{t('downloads.downloadQuality')}</Text>
                <Text className="text-bs text-t3">
                  {downloadFormat === 'm4a' ? t('downloads.qualityHintM4a') : t('downloads.qualityHintOpus')}
                </Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'low', label: t('qualities.lowShort') },
                  { value: 'normal', label: t('qualities.normal') },
                  { value: 'high', label: t('qualities.high') },
                ]}
                value={downloadQuality}
                onChange={(v) => updateSettings({ downloadQuality: v as AudioQuality })}
              />
            </View>
            <View className="px-4 py-3.5 gap-2.5 border-b border-ln">
              <View className="gap-0.5">
                <Text className="text-tm font-medium text-t1">{t('downloads.fileFormat')}</Text>
                <Text className="text-bs text-t3">{t('downloads.fileFormatDescription')}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'opus', label: t('formats.opus') },
                  { value: 'm4a', label: t('formats.m4a') },
                ]}
                value={downloadFormat}
                onChange={(v) => updateSettings({ downloadFormat: v as DownloadFormat })}
              />
            </View>
            <Pressable
              onPress={locationOptions}
              className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
              accessibilityRole="button"
              accessibilityLabel={t('downloads.downloadLocation')}
            >
              <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                <Icon name="folder" size={18} color="#9A9AA8" />
              </View>
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{t('downloads.downloadLocation')}</Text>
                <Text className="text-bs text-t3" numberOfLines={1}>
                  {location.label}
                </Text>
              </View>
              <Text className="text-bs text-acc">{t('downloads.changeFolder')}</Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('Downloads')}
              className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
              accessibilityRole="button"
              accessibilityLabel={t('downloads.manageDownloads')}
            >
              <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                <Icon name="download" size={18} color="#9A9AA8" />
              </View>
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{t('downloads.manageDownloads')}</Text>
                <Text className="text-bs text-t3">
                  {activeCount > 0
                    ? t('downloads.inProgressAndDownloaded', { activeCount, doneCount })
                    : t('downloads.downloadedOnly', { doneCount })}
                </Text>
              </View>
              <Icon name="chevron-right" size={16} color="#7E7E8C" />
            </Pressable>
            <StreamCacheRow />
          </View>
        </View>

        {user && (
          <View testID="settings-section-account" className="gap-2" onLayout={sections.sectionLayout('account')}>
            <Text className="text-ov font-semibold text-t3 uppercase pl-1">{SECTION_LABELS.account}</Text>
            <View className="bg-s1 border border-ln rounded-lg py-1 overflow-hidden">
              <Pressable
                onPress={() => navigation.navigate('Account')}
                className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
                accessibilityRole="button"
                accessibilityLabel={t('account.details')}
              >
                <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                  <Icon name="user" size={18} color="#9A9AA8" />
                </View>
                <View className="flex-1 gap-0.5 min-w-0">
                  <Text className="text-tm font-medium text-t1">{t('account.details')}</Text>
                  <Text className="text-bs text-t3 truncate" numberOfLines={1}>
                    {t('account.detailsDescription')}
                  </Text>
                </View>
                <Icon name="chevron-right" size={16} color="#7E7E8C" />
              </Pressable>
              <Pressable
                onPress={confirmSignOut}
                className="flex-row items-center gap-3.5 px-4 py-3.5"
                accessibilityRole="button"
                accessibilityLabel={t('signOut.confirm')}
              >
                <View className="w-9 h-9 items-center justify-center rounded-sm bg-[rgba(255,77,94,0.12)]">
                  <Icon name="logout" size={18} color="#FF4D5E" />
                </View>
                <View className="flex-1 gap-0.5 min-w-0">
                  <Text className="text-tm font-medium text-red">{t('signOut.confirm')}</Text>
                  <Text className="text-bs text-t3 truncate" numberOfLines={1}>
                    {t('signOut.thisPhoneOnly')}
                  </Text>
                </View>
              </Pressable>
            </View>
          </View>
        )}

        {/* Language */}
        <View testID="settings-section-language" onLayout={sections.sectionLayout('language')} className="gap-2">
          <Text className="text-ov font-semibold text-t3 uppercase pl-1">{t('language.section')}</Text>
          <View className="bg-s1 border border-ln rounded-lg py-1 overflow-hidden">
            <Pressable
              onPress={() => showSheet('language')}
              className="flex-row items-center gap-3.5 px-4 py-3.5"
              accessibilityRole="button"
              accessibilityLabel={t('language.label')}
            >
              <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
                <Icon name="globe" size={18} color="#9A9AA8" />
              </View>
              <View className="flex-1 gap-0.5 min-w-0">
                <Text className="text-tm font-medium text-t1">{t('language.label')}</Text>
                <Text className="text-bs text-t3 truncate" numberOfLines={1}>
                  {languageName}
                </Text>
              </View>
              <Icon name="chevron-right" size={16} color="#7E7E8C" />
            </Pressable>
          </View>
        </View>

        <View testID="settings-section-about" onLayout={sections.sectionLayout('about')}>
          <AboutSection online={mode !== 'offline'} />
        </View>
      </ScrollView>
    </Screen>
  );
};

/** The app's version, and the update check against the builds uploaded on the admin page. */
/** Songs played recently stay on the phone (300 MB, oldest first out), so a replay doesn't download. */
const StreamCacheRow = () => {
  const { t } = useTranslation('settings');
  const [bytes, setBytes] = useState<number | null>(null);
  const [clearing, setClearing] = useState(false);
  useFocusEffect(
    useCallback(() => {
      SonarePlayer.streamCacheBytes()
        .then(setBytes)
        .catch(() => setBytes(null));
    }, []),
  );
  const clear = () => {
    setClearing(true);
    SonarePlayer.clearStreamCache()
      .then(setBytes)
      .catch(() => {})
      .finally(() => setClearing(false));
  };
  return (
    <View className="flex-row items-center gap-3.5 px-4 py-3.5">
      <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
        <Icon name="history" size={18} color="#9A9AA8" />
      </View>
      <View className="flex-1 gap-0.5 min-w-0">
        <Text className="text-tm font-medium text-t1">{t('playback.streamCache')}</Text>
        <Text className="text-bs text-t3" numberOfLines={2}>
          {bytes === null
            ? t('playback.streamCacheRecent')
            : bytes > 0
              ? t('playback.streamCacheUsed', { used: formatBytes(bytes) })
              : t('playback.streamCacheEmptyShort')}
        </Text>
      </View>
      <Button
        variant="outline"
        size="sm"
        onPress={clear}
        disabled={clearing || !bytes}
        accessibilityLabel={t('playback.clearStreamCacheAria')}
      >
        {t('playback.clearStreamCache')}
      </Button>
    </View>
  );
};

const AboutSection = ({ online }: { online: boolean }) => {
  const { t } = useTranslation(['settings', 'common']);
  const { status, release, latest, progress, error, check, download } = useAppUpdateStore();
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
      <View className="bg-s1 border border-ln rounded-lg overflow-hidden">
        <View className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln">
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="info" size={18} color="#9A9AA8" />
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
                <Icon name={icon} size={18} color="#9A9AA8" />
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
