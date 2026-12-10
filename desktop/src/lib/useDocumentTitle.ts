import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CAPS } from './caps';
import { usePlayerStore } from '../store/playerContext';

/**
 * The route's title key, or null for routes that carry their own content title
 * (a song, album, artist or playlist page), where the tab just says "Sonare".
 * Detail routes also cover the ?view= variants (library, playlists).
 */
const routeTitleKey = (pathname: string): string | null => {
  if (pathname === '/home') return 'common:nav.home';
  if (pathname === '/search') return 'common:nav.search';
  if (pathname === '/library') return 'common:nav.library';
  if (pathname === '/playlists' || pathname === '/playlist') return 'common:nav.playlists';
  if (pathname === '/now-playing') return 'player:nowPlaying.title';
  if (pathname === '/lyrics') return 'player:lyrics.title';
  if (pathname === '/queue') return 'player:queuePanel.title';
  if (pathname === '/equalizer') return 'player:equalizer.equalizer';
  if (pathname === '/settings') return 'settings:title';
  if (pathname === '/downloads') return 'library:downloads.title';
  if (pathname === '/mode-switch') return 'settings:modeSwitch';
  if (pathname === '/signin' || pathname === '/reset-password' || pathname === '/verify-email')
    return 'auth:signIn.title';
  return null;
};

/**
 * Keeps the browser tab title in step with the route (translated), and — on the web only,
 * while music is playing — names the song: "Reckoner · Radiohead · Sonare". The desktop
 * window's title is managed by Neutralino, so this does nothing there.
 */
export const useDocumentTitle = () => {
  const { pathname } = useLocation();
  const { t } = useTranslation(['common', 'player', 'settings', 'library', 'auth']);
  const { currentTrack, isPlaying } = usePlayerStore();

  useEffect(() => {
    if (CAPS.offlineMode) return;
    const track = CAPS.songCache && isPlaying ? currentTrack : null;
    const key = routeTitleKey(pathname);
    document.title = track
      ? [track.title, track.artist, 'Sonare'].filter(Boolean).join(' · ')
      : key
        ? t(key, { defaultValue: 'Sonare' })
        : 'Sonare';
  }, [pathname, currentTrack, isPlaying, t]);
};
