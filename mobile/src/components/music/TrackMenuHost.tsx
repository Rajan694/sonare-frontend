import React from 'react';
import { View, ScrollView } from 'react-native';
import { Text } from '../ui/Text';
import { Pressable } from '../ui/Pressable';
import { Artwork } from './Artwork';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { EmptyState } from '../ui/EmptyState';
import Icon from '../ui/Icon';
import { artworkUrl } from '../../data/config';
import { StackActions } from '@react-navigation/native';
import { navigationRef, requireAccount } from '../../data/accountGate';
import { openInCurrentTab } from '../../navigation/openInCurrentTab';
import { songCount } from '../../lib/format';
import { usePlayerStore } from '../../store/player';
import { toggleFavouriteOrSay, useLibraryStore } from '../../store/library';
import { useTrackMenuStore } from '../../store/trackMenu';
import { useDownloadsStore } from '../../store/downloads';
import { useModeStore } from '../../store/mode';
import { showQueuedSnackbar, showSnackbar, songsSubtitle } from '../../store/snackbar';
import { confirmRemoveDownloads } from '../../lib/confirmRemoveDownloads';
import type { Track } from '../../data/types';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../i18n';
import { useThemeColors } from '../../theme';

const MenuItem = ({
  icon,
  label,
  onPress,
}: {
  icon: React.ComponentProps<typeof Icon>['name'];
  label: string;
  onPress: () => void;
}) => {
  const colors = useThemeColors();
  return (
    <Button variant="ghost" className="justify-start px-2 py-3" onPress={onPress} accessibilityLabel={label}>
      <View className="mr-3 w-[18px] items-center">
        <Icon name={icon} size={18} color={colors.t1} />
      </View>
      <Text className="text-t1 text-tm">{label}</Text>
    </Button>
  );
};

/** Opens an album or artist page; from Now Playing, Queue or Lyrics (above the tabs) those close first. */
const goTo = (screen: 'Album' | 'Artist', id: string) => {
  if (navigationRef.isReady()) {
    const root = navigationRef.getRootState();
    if (root && root.routes[root.index]?.name !== 'Tabs') navigationRef.dispatch(StackActions.popToTop());
  }
  openInCurrentTab(screen, { id });
};

export interface PlaylistPickerProps {
  track?: Track;
  tracks?: Track[];
  onClose?: () => void;
}

export const PlaylistPicker = ({ track, tracks, onClose }: PlaylistPickerProps) => {
  const storeClose = useTrackMenuStore((s) => s.close);
  const handleClose = onClose ?? storeClose;
  const { t } = useTranslation(['library', 'common']);
  const playlists = useLibraryStore((s) => s.playlists);
  const [newName, setNewName] = React.useState('');
  const [note, setNote] = React.useState<string | null>(null);

  const addTo = async (playlistId: string, playlistName: string) => {
    const adding = tracks ?? (track ? [track] : []);
    try {
      await useLibraryStore.getState().addToPlaylist(playlistId, adding);
      showSnackbar({
        title: t('playlist.addedTo', { name: playlistName }),
        subtitle: songsSubtitle(adding),
        icon: 'playlist',
      });
      handleClose();
    } catch (e: unknown) {
      setNote(errorText(e, t('playlist.couldNotAdd')));
    }
  };

  // Submitting from the keyboard passes the field's text: state can lag the last keystrokes.
  const createAndAdd = async (text: string = newName) => {
    if (!text.trim()) return;
    try {
      const playlist = await useLibraryStore.getState().createPlaylist(text.trim());
      await addTo(playlist.id, playlist.name);
    } catch (e: unknown) {
      setNote(errorText(e, t('playlist.couldNotCreate')));
    }
  };

  return (
    <View className="gap-2">
      <Text className="text-t2 text-bm mb-1">{t('common:dialog.addToPlaylist')}</Text>
      <View className="flex-row gap-2 mb-2">
        <Field
          className="flex-1"
          placeholder={t('common:dialog.newPlaylistName')}
          value={newName}
          maxLength={100}
          onChangeText={setNewName}
          onSubmitEditing={(e) => createAndAdd(e.nativeEvent.text)}
          returnKeyType="done"
          accessibilityLabel={t('common:dialog.newPlaylistName')}
        />
        <Button
          variant="accent"
          onPress={() => createAndAdd()}
          disabled={!newName.trim()}
          accessibilityLabel={t('playlist.createAria')}
        >
          {t('common:dialog.create')}
        </Button>
      </View>
      <ScrollView style={{ maxHeight: 260 }}>
        {playlists.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => addTo(p.id, p.name)}
            className="flex-row items-center gap-3 py-2.5"
            accessibilityRole="button"
            accessibilityLabel={t('playlist.addToNamed', { name: p.name })}
          >
            <Artwork
              uri={
                artworkUrl(p, 64) ??
                (p.trackCount ? artworkUrl({ thumbnail: `/api/v1/playlists/${p.id}/artwork` }, 64) : undefined)
              }
              size={40}
            />
            <View className="flex-1">
              <Text className="text-t1 text-tm" numberOfLines={1}>
                {p.name}
              </Text>
              <Text className="text-t3 text-bs">{songCount(p.trackCount)}</Text>
            </View>
          </Pressable>
        ))}
        {playlists.length === 0 && <EmptyState icon="playlist" title={t('common:dialog.noPlaylistsYet')} compact />}
      </ScrollView>
      {note && <Text className="text-red text-bs">{note}</Text>}
    </View>
  );
};

const Menu = ({ track }: { track: Track }) => {
  const { close, open, extraAction } = useTrackMenuStore();
  const favourite = useLibraryStore((s) => !!s.favouriteIds[track.id]);
  const download = useDownloadsStore((s) => s.items[track.id]);
  const online = useModeStore((s) => s.mode) === 'online';
  const { t } = useTranslation(['library', 'common']);

  const run = (fn: () => unknown) => () => {
    close();
    fn();
  };

  return (
    <View className="gap-2">
      <MenuItem
        icon="play"
        label={t('menu.playNext')}
        onPress={run(() => {
          const queued = usePlayerStore.getState().playNextInQueue(track);
          showSnackbar({
            title: queued ? t('common:toast.playingNext') : t('common:toast.alreadyPlaying'),
            subtitle: track.title,
            icon: 'list',
          });
        })}
      />
      <MenuItem
        icon="playlist"
        label={t('menu.addToQueue')}
        onPress={run(() => {
          showQueuedSnackbar([track], usePlayerStore.getState().addToQueue(track));
        })}
      />
      <MenuItem
        icon="heart"
        label={favourite ? t('row.removeFavourite') : t('row.addFavourite')}
        onPress={run(() => requireAccount(t('account.saveSongs'), () => toggleFavouriteOrSay(track)))}
      />
      <MenuItem
        icon="plus"
        label={t('common:dialog.addToPlaylist')}
        // Closes first so a guest's sign-in screen isn't hidden under this sheet; signed in,
        // it reopens straight away on the picker. Guests land back here after signing in.
        onPress={run(() => requireAccount(t('account.createPlaylists'), () => open(track, { view: 'playlists' })))}
      />
      {track.source === 'server' &&
        (download?.status === 'done' ? (
          <MenuItem
            icon="trash"
            label={t('menu.deleteDownload')}
            onPress={run(() => confirmRemoveDownloads([download]))}
          />
        ) : download?.status === 'queued' || download?.status === 'downloading' ? (
          <MenuItem
            icon="pause"
            label={t('menu.pauseDownload')}
            onPress={run(() => useDownloadsStore.getState().pause(track.id))}
          />
        ) : download ? (
          <MenuItem
            icon="download"
            label={t('menu.resumeDownload')}
            onPress={run(() => useDownloadsStore.getState().resume(track.id))}
          />
        ) : online ? (
          <MenuItem
            icon="download"
            label={t('menu.download')}
            onPress={run(() => {
              useDownloadsStore.getState().enqueue([track]);
            })}
          />
        ) : null)}
      {track.albumId && (
        <MenuItem icon="disc" label={t('menu.goToAlbum')} onPress={run(() => goTo('Album', track.albumId!))} />
      )}
      {track.artistId && !String(track.artistId).startsWith('local:') && (
        <MenuItem icon="user" label={t('menu.goToArtist')} onPress={run(() => goTo('Artist', track.artistId))} />
      )}
      {extraAction && <MenuItem icon="more" label={extraAction.label} onPress={run(extraAction.onPress)} />}
    </View>
  );
};

/** The one long-press sheet for songs; open it with useTrackMenuStore().open(track). */
export const TrackMenuHost = () => {
  const current = useTrackMenuStore((s) => s.track);
  const view = useTrackMenuStore((s) => s.view);
  const close = useTrackMenuStore((s) => s.close);
  // Keep showing the last track while the sheet slides away.
  const last = React.useRef<Track | null>(null);
  if (current) last.current = current;
  const track = current ?? last.current;

  return (
    <Sheet visible={!!current} onClose={close}>
      {track && (
        <View className="px-6 pb-6">
          <View className="flex-row items-center gap-4 mb-6">
            <Artwork uri={artworkUrl(track, 140)} size={56} />
            <View className="flex-1">
              <Text className="text-t1 text-h2 font-medium" numberOfLines={1}>
                {track.title}
              </Text>
              <Text className="text-t3 text-tl" numberOfLines={1}>
                {track.artist}
              </Text>
            </View>
          </View>
          {view === 'playlists' ? <PlaylistPicker key={track.id} track={track} /> : <Menu track={track} />}
        </View>
      )}
    </Sheet>
  );
};
