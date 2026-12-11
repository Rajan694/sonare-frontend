import React from 'react';
import { useTranslation } from 'react-i18next';
import { View, ActivityIndicator } from 'react-native';
import { Text } from '../ui/Text';
import { Artwork } from './Artwork';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import Icon from '../ui/Icon';
import { artworkUrl } from '../../data/config';
import { albumMeta, playlistMeta } from '../../../../shared/catalog/meta';
import { requireAccount } from '../../data/accountGate';
import { useSavedAlbum } from '../../data/savedAlbums';
import { usePlayerStore } from '../../store/player';
import { useCollectionMenuStore, type CollectionTarget } from '../../store/collectionMenu';
import { showErrorSnackbar, showQueuedSnackbar } from '../../store/snackbar';
import { PlaylistPicker } from './TrackMenuHost';
import { useThemeColors } from '../../theme';
import type { Track } from '../../data/types';

const MenuItem = ({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: React.ComponentProps<typeof Icon>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) => {
  const colors = useThemeColors();
  return (
    <Button
      variant="ghost"
      className="justify-start px-2 py-3"
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
    >
      <View className="mr-3 w-[18px] items-center">
        <Icon name={icon} size={18} color={disabled ? colors.t3 : colors.t1} />
      </View>
      <Text className={`text-tm ${disabled ? 'text-t3' : 'text-t1'}`}>{label}</Text>
    </Button>
  );
};

const CollectionMenu = ({ target }: { target: CollectionTarget }) => {
  const { t } = useTranslation(['library', 'common']);
  const colors = useThemeColors();
  const { close, tracks, loading, error, loadTracks } = useCollectionMenuStore();

  const isAlbum = target.kind === 'album';
  const reason = isAlbum ? t('account.saveAlbums') : t('account.savePlaylists');

  const meta = isAlbum ? albumMeta(target.item) : playlistMeta(target.item);

  const { isSaved, toggle: toggleSaved } = useSavedAlbum(target.item.id, reason, meta);

  const pendingActionRef = React.useRef<((tracks: Track[]) => void) | null>(null);

  const performWithTracks = (action: (tracks: Track[]) => void) => {
    pendingActionRef.current = action;
    loadTracks()
      .then((loaded) => {
        if (pendingActionRef.current) {
          const fn = pendingActionRef.current;
          pendingActionRef.current = null;
          fn(loaded);
        }
      })
      .catch((e) =>
        showErrorSnackbar(
          e,
          () => pendingActionRef.current && performWithTracks(pendingActionRef.current),
          t('menu.couldNotLoadTracks'),
        ),
      );
  };

  const handleAddToQueue = () => {
    performWithTracks((loaded) => {
      close();
      showQueuedSnackbar(loaded, usePlayerStore.getState().addToQueue(loaded));
    });
  };

  const handleAddToPlaylist = () => {
    // Closes first so a guest's sign-in screen isn't hidden under this sheet; signed in,
    // it reopens straight away on the picker. Guests land back here after signing in.
    close();
    requireAccount(t('account.createPlaylists'), () => {
      useCollectionMenuStore.getState().open(target, {
        view: 'playlists',
        tracks: tracks ?? undefined,
      });
    });
  };

  const handleSaveToggle = () => {
    close();
    toggleSaved();
  };

  const handleRetry = () => {
    if (pendingActionRef.current) {
      performWithTracks(pendingActionRef.current);
    } else {
      loadTracks().catch((e) => showErrorSnackbar(e, handleRetry, t('menu.couldNotLoadTracks')));
    }
  };

  return (
    <View className="gap-2">
      {loading && (
        <View className="py-4 items-center justify-center flex-row gap-2">
          <ActivityIndicator color={colors.acc} />
          <Text className="text-t2 text-bs">{t('menu.loading')}</Text>
        </View>
      )}
      {error && (
        <View className="flex-row items-center justify-between py-2 px-1">
          <Text className="text-red text-bs flex-1 mr-2">{error}</Text>
          <Button variant="ghost" size="sm" onPress={handleRetry} accessibilityLabel={t('menu.retryLoadingAria')}>
            {t('common:actions.retry')}
          </Button>
        </View>
      )}
      <MenuItem icon="playlist" label={t('menu.addToQueue')} disabled={loading} onPress={handleAddToQueue} />
      <MenuItem icon="plus" label={t('common:dialog.addToPlaylist')} disabled={loading} onPress={handleAddToPlaylist} />
      <MenuItem
        icon="heart"
        label={
          isSaved
            ? isAlbum
              ? t('menu.removeSavedAlbum')
              : t('menu.removeSavedPlaylist')
            : isAlbum
              ? t('menu.saveAlbum')
              : t('menu.savePlaylist')
        }
        disabled={loading}
        onPress={handleSaveToggle}
      />
    </View>
  );
};

const CollectionPlaylistPicker = ({
  target,
  tracks,
  close,
}: {
  target: CollectionTarget;
  tracks: Track[] | null;
  close: () => void;
}) => {
  const { t } = useTranslation(['library', 'common']);
  const colors = useThemeColors();
  const loading = useCollectionMenuStore((s) => s.loading);
  const error = useCollectionMenuStore((s) => s.error);
  const loadTracks = useCollectionMenuStore((s) => s.loadTracks);

  const retryLoad = React.useCallback(
    () => loadTracks().catch((e) => showErrorSnackbar(e, retryLoad, t('menu.couldNotLoadTracks'))),
    [loadTracks, t],
  );

  React.useEffect(() => {
    if (tracks === null && !loading && !error) {
      retryLoad();
    }
  }, [tracks, loading, error, retryLoad]);

  if (error) {
    return (
      <View className="py-6 items-center justify-center gap-4">
        <Text className="text-red text-bs text-center px-4">{error}</Text>
        <Button variant="ghost" size="sm" onPress={retryLoad} accessibilityLabel={t('menu.retryLoadingAria')}>
          {t('common:actions.retry')}
        </Button>
      </View>
    );
  }

  if (tracks === null || loading) {
    return (
      <View className="py-8 items-center justify-center flex-row gap-2">
        <ActivityIndicator color={colors.acc} />
        <Text className="text-t2 text-bs">{t('menu.loading')}</Text>
      </View>
    );
  }

  return <PlaylistPicker key={target.item.id} tracks={tracks} onClose={close} />;
};

export const CollectionMenuHost = () => {
  const current = useCollectionMenuStore((s) => s.target);
  const view = useCollectionMenuStore((s) => s.view);
  const tracks = useCollectionMenuStore((s) => s.tracks);
  const close = useCollectionMenuStore((s) => s.close);
  const { t } = useTranslation('library');

  const last = React.useRef<CollectionTarget | null>(null);
  if (current) last.current = current;
  const target = current ?? last.current;

  if (!target) return null;

  const title =
    target.kind === 'album' ? target.item.title || t('album.fallback') : target.item.name || t('playlist.fallback');

  const subtitle =
    target.kind === 'album' ? target.item.artist || t('album.fallback') : (target.item.owner ?? t('playlist.fallback'));

  return (
    <Sheet visible={!!current} onClose={close}>
      <View className="px-6 pb-6">
        <View className="flex-row items-center gap-4 mb-6">
          <Artwork uri={artworkUrl(target.item, 140)} size={56} />
          <View className="flex-1">
            <Text className="text-t1 text-h2 font-medium" numberOfLines={1}>
              {title}
            </Text>
            <Text className="text-t3 text-tl" numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        </View>
        {view === 'playlists' ? (
          <CollectionPlaylistPicker target={target} tracks={tracks} close={close} />
        ) : (
          <CollectionMenu target={target} />
        )}
      </View>
    </Sheet>
  );
};
