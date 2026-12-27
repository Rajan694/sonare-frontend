import { useRef, lazy, Suspense } from 'react';
import { MotionConfig } from 'motion/react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { CAPS } from './lib/caps';
import { namedImport } from './lib/namedImport';
import { ModeContext } from './store/modeContext';
import { PlayerContext } from './store/playerContext';
import { ServerWakeNotice } from './components/ui/ServerWakeNotice';
import { useDocumentTitle } from './lib/useDocumentTitle';
import AppShell from './components/layout/AppShell';
import Home from './screens/Home';
import './styles.css';
import { inPlayerState } from './app/inPlayerState';
import type { PlayerActions } from './app/playerActionsTypes';
import { makeStepQueue } from './app/queueSteps';
import { useMode } from './app/useMode';
import { useQueueRestore } from './app/useQueueRestore';
import { useMediaControls } from './app/useMediaControls';
import { usePlaybackMirror } from './app/usePlaybackMirror';
import { useNextTrack } from './app/useNextTrack';
import { useAutoplay } from './app/useAutoplay';
import { usePlayerActions } from './app/usePlayerActions';
import { AdaptiveTint } from './hooks/useAdaptiveTint';

export { inPlayerState };

// The web build's intro page at "/": its own chunk, so the music app doesn't load it.
const Landing = lazy(namedImport('Landing', () => import('./screens/Landing')));
const Privacy = lazy(namedImport('Privacy', () => import('./screens/Privacy')));

/*
 * Every screen but Home is its own chunk, so a first visit downloads and runs less before Home
 * shows. They are all fetched in the background once the app is up (prefetchScreens), so opening
 * one later doesn't wait on the network, or fail on a connection that has since dropped.
 */
const screens = {
  Search: namedImport('Search', () => import('./screens/Search')),
  Library: namedImport('Library', () => import('./screens/Library')),
  Album: namedImport('Album', () => import('./screens/Album')),
  Artist: namedImport('Artist', () => import('./screens/Artist')),
  PlaylistDetail: namedImport('PlaylistDetail', () => import('./screens/PlaylistDetail')),
  Playlists: namedImport('Playlists', () => import('./screens/Playlists')),
  NowPlaying: namedImport('NowPlaying', () => import('./screens/NowPlaying')),
  Lyrics: namedImport('Lyrics', () => import('./screens/Lyrics')),
  Queue: namedImport('Queue', () => import('./screens/Queue')),
  Equalizer: namedImport('Equalizer', () => import('./screens/Equalizer')),
  ModeSwitch: namedImport('ModeSwitch', () => import('./screens/ModeSwitch')),
  Settings: namedImport('Settings', () => import('./screens/Settings')),
  Downloads: namedImport('Downloads', () => import('./screens/Downloads')),
  SignIn: namedImport('SignIn', () => import('./screens/SignIn')),
  ResetPassword: namedImport('ResetPassword', () => import('./screens/ResetPassword')),
  VerifyEmail: namedImport('VerifyEmail', () => import('./screens/VerifyEmail')),
};
const Search = lazy(screens.Search);
const Library = lazy(screens.Library);
const Album = lazy(screens.Album);
const Artist = lazy(screens.Artist);
const PlaylistDetail = lazy(screens.PlaylistDetail);
const Playlists = lazy(screens.Playlists);
const NowPlaying = lazy(screens.NowPlaying);
const Lyrics = lazy(screens.Lyrics);
const Queue = lazy(screens.Queue);
const Equalizer = lazy(screens.Equalizer);
const ModeSwitch = lazy(screens.ModeSwitch);
const Settings = lazy(screens.Settings);
const Downloads = lazy(screens.Downloads);
const SignIn = lazy(screens.SignIn);
const ResetPassword = lazy(screens.ResetPassword);
const VerifyEmail = lazy(screens.VerifyEmail);

/** Fetches the other screens while nothing else is going on, after the first page is up. */
const prefetchScreens = (): (() => void) => {
  const load = () => {
    for (const screen of Object.values(screens)) screen().catch(() => {});
  };
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(load, { timeout: 4000 });
    return () => window.cancelIdleCallback(handle);
  }
  const timer = setTimeout(load, 1500);
  return () => clearTimeout(timer);
};

/** Runs inside the router + player providers so the tab title can follow both. */
const DocumentTitle = () => {
  useDocumentTitle();
  return null;
};

const App = () => {
  const { effectiveMode, setMode, modeRef } = useMode();
  const {
    playerState,
    setPlayerState,
    currentTrack,
    currentTrackRef,
    playerStateRef,
    resume,
    playedThisLaunch,
    queueSavedAt,
    lastPositionSave,
    seenPlayId,
    awaitingSound,
    adopted,
    replaced,
    loadingList,
    startAt,
    wasPlaying,
    mutedHintAt,
    playback,
    setPlayback,
    playStartedAt,
    positionNow,
  } = useQueueRestore({ prefetchScreens });
  const actionsRef = useRef<PlayerActions>(null as unknown as PlayerActions);
  const stepQueue = makeStepQueue(modeRef);
  useMediaControls({ actionsRef, currentTrack, playing: playback.playing });
  usePlaybackMirror({
    playerState,
    setPlayerState,
    currentTrack,
    currentTrackRef,
    playerStateRef,
    resume,
    awaitingSound,
    adopted,
    startAt,
    lastPositionSave,
    seenPlayId,
    wasPlaying,
    mutedHintAt,
    playedThisLaunch,
    queueSavedAt,
    effectiveMode,
    playStartedAt,
    setPlayback,
    stepQueue,
  });
  useNextTrack({ playerState, currentTrack, stepQueue });
  useAutoplay({ playerState, playerStateRef, setPlayerState, modeRef, loadingList });
  const { playerValue } = usePlayerActions({
    playerState,
    setPlayerState,
    currentTrack,
    currentTrackRef,
    playerStateRef,
    modeRef,
    resume,
    playedThisLaunch,
    replaced,
    loadingList,
    startAt,
    playStartedAt,
    playback,
    stepQueue,
    actionsRef,
    positionNow,
  });

  return (
    // Motion follows the OS setting: transforms are dropped under reduced motion.
    <MotionConfig reducedMotion="user">
      <ModeContext.Provider value={{ mode: effectiveMode, setMode }}>
        <PlayerContext.Provider value={playerValue}>
          <AdaptiveTint />
          <BrowserRouter>
            <DocumentTitle />
            <ServerWakeNotice />
            <Routes>
              {CAPS.landing ? (
                <Route
                  path="/"
                  element={
                    <Suspense fallback={<div className="min-h-[100dvh] bg-bg" />}>
                      <Landing />
                    </Suspense>
                  }
                />
              ) : (
                <Route path="/" element={<Navigate to="/home" replace />} />
              )}
              {CAPS.landing && (
                <Route
                  path="/privacy"
                  element={
                    <Suspense fallback={<div className="min-h-[100dvh] bg-bg" />}>
                      <Privacy />
                    </Suspense>
                  }
                />
              )}
              <Route element={<AppShell />}>
                <Route path="/home" element={<Home />} />
                <Route path="/search" element={<Search />} />
                <Route path="/library" element={<Library />} />
                <Route path="/album/:id?" element={<Album />} />
                <Route path="/artist/:id?" element={<Artist />} />
                <Route path="/playlists" element={<Playlists />} />
                <Route path="/playlist" element={<Navigate to="/playlists" replace />} />
                <Route path="/playlist/:id" element={<PlaylistDetail />} />
                <Route path="/now-playing" element={<NowPlaying />} />
                <Route path="/lyrics" element={<Lyrics />} />
                <Route path="/queue" element={<Queue />} />
                <Route path="/equalizer" element={<Equalizer />} />
                {CAPS.offlineMode && <Route path="/mode-switch" element={<ModeSwitch />} />}
                <Route path="/settings" element={<Settings />} />
                <Route path="/signin" element={<SignIn />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/verify-email" element={<VerifyEmail />} />
                <Route path="/folders" element={<Navigate to="/settings?section=connection" replace />} />
                {CAPS.downloads && <Route path="/downloads" element={<Downloads />} />}
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </PlayerContext.Provider>
      </ModeContext.Provider>
    </MotionConfig>
  );
};

export default App;
