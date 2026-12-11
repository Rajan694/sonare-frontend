import React, { useCallback, useState } from 'react';
import { View, FlatList, RefreshControl } from 'react-native';
import { Text } from '../components/ui/Text';
import { Pressable } from '../components/ui/Pressable';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useNetInfo } from '@react-native-community/netinfo';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { Sheet } from '../components/ui/Sheet';
import { IconButton } from '../components/ui/IconButton';
import { Artwork } from '../components/music/Artwork';
import { StateView } from '../components/ui/StateView';
import { useModeStore } from '../store/mode';
import { useLibraryStore } from '../store/library';
import { useOfflineTracks } from '../store/streamCache';
import { playablePlaylistTracks, useOfflinePlaylistsStore } from '../store/offlinePlaylists';
import { artworkUrl } from '../data/config';
import { api } from '../data/api';
import { useAuthStore } from '../data/auth';
import { requireAccount } from '../data/accountGate';
import { GuestPrompt } from '../components/ui/GuestPrompt';
import { songCount } from '../lib/format';
import { cn } from '../lib/cn';
import { confirmDeletePlaylist } from '../lib/confirmDeletePlaylist';
import type { Playlist, SavedPlaylist } from '../data/types';
import Icon from '../components/ui/Icon';
import { AiPlaylistSheet } from '../components/ai/AiPlaylistSheet';
import { useAiEnabled } from '../store/ai';
import { useTranslation } from 'react-i18next';
import { errorText } from '../i18n';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { showErrorSnackbar, showSnackbar } from '../store/snackbar';
import { longPress as longPressHaptic } from '../lib/haptics';
import { useThemeColors } from '../theme';

export const PlaylistsScreen = () => {
  const { t } = useTranslation(['library', 'common', 'errors']);
  const bottom = useBottomOverlayHeight();
  const colors = useThemeColors();
  const navigation = useNavigation<any>();
  const mode = useModeStore((state) => state.mode);
  const net = useNetInfo();
  const playlists = useLibraryStore((state) => state.playlists);
  const playlistsLoaded = useLibraryStore((state) => state.playlistsLoaded);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [creating, setCreating] = useState(false);
  // A failed create is said in the sheet, which keeps the name: the page's list is still fine.
  const [createError, setCreateError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const aiEnabled = useAiEnabled();
  const [name, setName] = useState('');
  // The options sheet keeps its playlist while it slides away, so the title doesn't blank out.
  const [options, setOptions] = useState<Playlist | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const openOptions = (playlist: Playlist) => {
    setOptions(playlist);
    setOptionsOpen(true);
  };
  const deleteFromOptions = () => {
    setOptionsOpen(false);
    if (options) confirmDeletePlaylist(options);
  };

  const signedIn = useAuthStore((state) => state.status === 'signedIn');
  const [savedYtPlaylists, setSavedYtPlaylists] = useState<SavedPlaylist[]>([]);
  const reloadSavedPlaylists = useCallback(() => {
    if (useAuthStore.getState().status !== 'signedIn') {
      setSavedYtPlaylists([]);
      return;
    }
    api
      .savedPlaylists()
      .then((res) => setSavedYtPlaylists(res.items))
      .catch((e) => showErrorSnackbar(e, reloadSavedPlaylists, t('error.couldNotLoadSavedPlaylists')));
  }, [t]);

  const reload = useCallback(() => {
    if (useAuthStore.getState().status !== 'signedIn') return;
    setRefreshing(true);
    useLibraryStore
      .getState()
      .reloadPlaylists()
      .then(() => setError(null), setError)
      .finally(() => setRefreshing(false));
    reloadSavedPlaylists();
  }, [reloadSavedPlaylists]);
  const startCreating = () =>
    requireAccount(t('account.createPlaylists'), () => {
      setCreateError(null);
      setCreating(true);
    });
  useFocusEffect(reload);

  // Submitting from the keyboard passes the field's text: state can lag the last keystrokes.
  const create = async (text: string = name) => {
    if (!text.trim() || saving) return;
    setSaving(true);
    setCreateError(null);
    try {
      const playlist = await useLibraryStore.getState().createPlaylist(text.trim());
      setCreating(false);
      setName('');
      navigation.navigate('Playlist', { id: playlist.id });
    } catch (e: unknown) {
      setCreateError(errorText(e, t('playlist.couldNotCreatePrompt')));
    } finally {
      setSaving(false);
    }
  };

  const online = mode === 'online' && !!net.isConnected && net.isInternetReachable !== false;
  // Offline, the playlists this phone saved are listed, showing what plays without a network.
  const savedPlaylists = useOfflinePlaylistsStore((state) => state.playlists);
  const savedTracks = useOfflinePlaylistsStore((state) => state.tracks);
  const phoneTracks = useOfflineTracks();
  const playableCount = (playlist: Playlist) =>
    playablePlaylistTracks(savedTracks[playlist.id] ?? [], phoneTracks).playable.length;
  const lists = online ? playlists : savedPlaylists;
  const favouriteIds = useLibraryStore((state) => state.favouriteIds);
  const favouriteCount = Object.keys(favouriteIds).length;
  // Offline, Liked Songs counts what is on this phone, like every playlist under it.
  const likedOnPhone = online ? 0 : phoneTracks.filter((track) => favouriteIds[track.id]).length;
  const showLiked = signedIn;
  const showMostPlayed = signedIn && online;

  return (
    <Screen scrollable={false}>
      <Header
        left={
          <Text className="text-h1 font-semibold text-t1" numberOfLines={1}>
            {t('playlist.title')}
          </Text>
        }
        right={
          online ? (
            <View className="flex-row items-center gap-1">
              {aiEnabled && (
                <IconButton
                  icon={<Icon name="sparkles" size={20} color={colors.acc} />}
                  onPress={() => setAiOpen(true)}
                  accessibilityLabel={t('ai.title')}
                />
              )}
              <IconButton
                icon={<Icon name="plus" size={20} color={colors.t1} />}
                onPress={startCreating}
                accessibilityLabel={t('playlist.new')}
              />
            </View>
          ) : undefined
        }
      />

      <FlatList
        data={lists}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          showLiked || showMostPlayed ? (
            <View className="mb-1">
              {showLiked && (
                <Pressable
                  onPress={() => navigation.navigate('TrackList', { kind: 'liked' })}
                  className="flex-row items-center px-2.5 py-2.5 rounded-md gap-3"
                  accessibilityRole="button"
                  accessibilityLabel={t('library.liked')}
                >
                  <View className="w-[56px] h-[56px] rounded-md bg-accbg border-btn border-ln items-center justify-center">
                    <Icon name="heart-filled" size={24} color={colors.acc} />
                  </View>
                  <View className="flex-1 gap-1 min-w-0">
                    <Text className="text-tm font-medium text-t1 truncate" numberOfLines={1}>
                      {t('library.liked')}
                    </Text>
                    <Text className="text-bs text-t2">
                      {online
                        ? songCount(favouriteCount)
                        : likedOnPhone === 0
                          ? t('playlist.noSongsOnPhone')
                          : t('playlist.someOnPhone', { playable: likedOnPhone, count: favouriteCount })}
                    </Text>
                  </View>
                </Pressable>
              )}
              {showMostPlayed && (
                <Pressable
                  onPress={() => navigation.navigate('TrackList', { kind: 'mostPlayed' })}
                  className="flex-row items-center px-2.5 py-2.5 rounded-md gap-3"
                  accessibilityRole="button"
                  accessibilityLabel={t('library.mostPlayed')}
                >
                  <View className="w-[56px] h-[56px] rounded-md bg-goldbg border-btn border-ln items-center justify-center">
                    <Icon name="visualizer" size={24} color={colors.goldtx} />
                  </View>
                  <View className="flex-1 gap-1 min-w-0">
                    <Text className="text-tm font-medium text-t1 truncate" numberOfLines={1}>
                      {t('library.mostPlayed')}
                    </Text>
                    <Text className="text-bs text-t2">{t('common:nav.mostPlayedSub')}</Text>
                  </View>
                </Pressable>
              )}
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const playable = playableCount(item);
          const total = item.trackCount ?? savedTracks[item.id]?.length ?? 0;
          // A playlist with nothing on the phone still shows, dimmed.
          const dim = !online && playable === 0;
          return (
            <Pressable
              onPress={() => navigation.navigate('Playlist', { id: item.id })}
              onLongPress={
                online
                  ? () => {
                      longPressHaptic();
                      openOptions(item);
                    }
                  : undefined
              }
              className={cn('flex-row items-center px-2.5 py-2.5 rounded-md gap-3', dim && 'opacity-60')}
              accessibilityRole="button"
              accessibilityLabel={item.name}
              accessibilityHint={online ? t('playlist.longPressHint') : undefined}
            >
              <Artwork
                uri={
                  item.thumbnail
                    ? artworkUrl(item, 140)
                    : item.trackCount
                      ? artworkUrl({ thumbnail: `/api/v1/playlists/${item.id}/artwork` }, 140)
                      : undefined
                }
                size={56}
                rings
                className="rounded-md"
              />
              <View className="flex-1 gap-1 min-w-0">
                <Text className="text-tm font-medium text-t1 truncate" numberOfLines={1}>
                  {item.name}
                </Text>
                <View className="flex-row items-center gap-2">
                  <Text className="text-bs text-t2">
                    {online
                      ? songCount(item.trackCount)
                      : playable === 0
                        ? t('playlist.noSongsOnPhone')
                        : t('playlist.someOnPhone', { playable, count: total })}
                  </Text>
                  {online && item.kind === 'synced' && (
                    <Badge
                      label={t('common:playlistKind.synced')}
                      variant="neutral"
                      icon={<Icon name="refresh" size={10} color={colors.t2} />}
                    />
                  )}
                  {online && item.kind === 'local' && (
                    <Badge
                      label={t('common:playlistKind.local')}
                      variant="local"
                      icon={<Icon name="smartphone" size={10} color={colors.goldtx} />}
                    />
                  )}
                  {online && item.kind === 'online' && (
                    <Badge
                      label={t('common:playlistKind.online')}
                      variant="cloud"
                      icon={<Icon name="cloud" size={10} color={colors.acc} />}
                    />
                  )}
                </View>
              </View>
              {online && (
                <IconButton
                  icon={<Icon name="more" size={18} color={colors.t3} />}
                  size={32}
                  onPress={() => openOptions(item)}
                  accessibilityLabel={t('playlist.optionsFor', { name: item.name })}
                />
              )}
            </Pressable>
          );
        }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={colors.acc} colors={[colors.acc]} />
        }
        ListEmptyComponent={
          online && !signedIn ? (
            <GuestPrompt icon="playlist" title={t('playlist.guestTitle')} body={t('playlist.guestBody')} />
          ) : online ? (
            <StateView
              loading={!playlistsLoaded}
              variant="rows"
              error={error}
              onRetry={reload}
              empty={t('playlist.noneYet')}
              emptyIcon="playlist"
              emptyAction={!error && playlistsLoaded ? { label: t('playlist.new'), onPress: startCreating } : undefined}
            />
          ) : (
            <StateView empty={t('playlist.noneOnPhone')} emptyIcon="playlist" />
          )
        }
        ListFooterComponent={
          online && signedIn && savedYtPlaylists.length > 0 ? (
            <View className="mt-6 gap-2">
              <Text className="text-h2 font-semibold text-t1 px-2.5">{t('playlist.savedFromYouTube')}</Text>
              {savedYtPlaylists.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => navigation.navigate('Playlist', { id: item.id })}
                  className="flex-row items-center px-2.5 py-2.5 rounded-md gap-3"
                  accessibilityRole="button"
                  accessibilityLabel={item.name}
                >
                  <Artwork
                    uri={item.thumbnail ? artworkUrl(item, 140) : undefined}
                    size={56}
                    rings
                    className="rounded-md"
                  />
                  <View className="flex-1 gap-1 min-w-0">
                    <Text className="text-tm font-medium text-t1 truncate" numberOfLines={1}>
                      {item.name}
                    </Text>
                    <View className="flex-row items-center gap-2">
                      <Text className="text-bs text-t2" numberOfLines={1}>
                        {/* An unknown count says nothing rather than "0 songs". */}
                        {[item.owner, item.trackCount != null ? songCount(item.trackCount) : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                      <Badge
                        label={t('common:playlistKind.online')}
                        variant="cloud"
                        icon={<Icon name="cloud" size={10} color={colors.acc} />}
                      />
                    </View>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : undefined
        }
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: bottom }}
      />

      <Sheet visible={creating} onClose={() => setCreating(false)}>
        <View className="px-6 pb-6 gap-4">
          <Text className="text-t1 text-h2 font-medium">{t('playlist.new')}</Text>
          <Field
            placeholder={t('playlist.nameField')}
            value={name}
            onChangeText={(v) => {
              setName(v);
              setCreateError(null);
            }}
            maxLength={100}
            autoFocus
            onSubmitEditing={(e) => create(e.nativeEvent.text)}
            returnKeyType="done"
            accessibilityLabel={t('playlist.nameField')}
          />
          {createError && (
            <Text className="text-red text-bs" accessibilityRole="alert">
              {createError}
            </Text>
          )}
          <Button variant="accent" onPress={() => create()} disabled={!name.trim() || saving}>
            {t('common:dialog.create')}
          </Button>
        </View>
      </Sheet>

      <AiPlaylistSheet
        visible={aiOpen}
        onClose={() => setAiOpen(false)}
        onCreated={(id, songs) => {
          navigation.navigate('Playlist', { id });
          if (songs === null)
            showSnackbar({ title: t('ai.madeTitle'), subtitle: t('ai.songsNotAddedBody'), icon: 'sparkles' });
        }}
      />

      <Sheet visible={optionsOpen} onClose={() => setOptionsOpen(false)}>
        <View className="px-6 pb-6 gap-2">
          <Text className="text-t1 text-h2 font-medium" numberOfLines={1}>
            {options?.name}
          </Text>
          <Button
            variant="ghost"
            className="justify-start px-2 py-3"
            onPress={deleteFromOptions}
            accessibilityLabel={t('menu.deletePlaylist')}
          >
            <Text className="text-red text-tm">{t('menu.deletePlaylist')}</Text>
          </Button>
        </View>
      </Sheet>
    </Screen>
  );
};
