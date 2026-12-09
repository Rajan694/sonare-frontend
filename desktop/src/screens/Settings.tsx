import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Icon, { type IconName } from '../components/ui/Icon';
import Button from '../components/ui/Button';
import { Switch } from '../components/ui/Switch';
import { Segmented } from '../components/ui/Segmented';
import { Select } from '../components/ui/Select';
import { cn } from '../lib/cn';
import { LYRICS_SCRIPTS, updateDevicePrefs, useDevicePrefs, type LyricsScript } from '../storage/devicePrefs';
import { CAPS } from '../lib/caps';
import { useModeStore } from '../store/modeContext';
import { useLocalLibrary } from '../storage/local';
import MusicFolders from '../components/library/MusicFolders';
import { showToast } from '../store/toasts';
import { useSettings, updateSettings, type AudioQuality, type DownloadFormat } from '../storage/settings';
import {
  canPickWebFolder,
  chooseLocation,
  getLocation,
  loadLocation,
  resetLocation,
  subscribeLocation,
} from '../storage/downloadTargets';
import { useDownloads } from '../storage/downloads';
import { useAuth } from '../api/hooks';
import { signOut } from '../api/auth';
import { AccountDetails } from '../components/account/AccountDetails';
import { VerifyEmailCode } from '../components/account/VerifyEmailCode';
import { formatBytes } from '../lib/format';
import { isInAppYoutubeAllowed } from '../youtube/inApp';
import { MAX_STREAM_CACHE_BYTES, streamCache } from '../youtube/streamCache';
import { MAX_SONG_CACHE_BYTES, songCache } from '../audio/songCache';
import { APP_VERSION, DEV_BUILD } from '../lib/buildInfo';
import { api } from '../api/api';
import type { AppRelease } from '../types';
import { useAppDispatch, useAppSelector } from '../store';
import { checkForUpdates, downloadAppUpdate } from '../store/updateSlice';
import { releaseNotesDialog } from '../store/dialogs';
import { compareVersions } from '../../../shared/releases';
import { SEEK_STEPS, type SeekStep } from '../../../shared/player/seek';
import { openUpdate, showUpdateFolder } from '../storage/appUpdate';
import { SUPPORTED_LANGUAGES } from '../../../shared/i18n/languages';
import { errorText } from '../i18n';

type SettingsT = TFunction<['settings', 'common']>;

const getQualities = (t: SettingsT): { id: AudioQuality; label: string }[] => [
  { id: 'low', label: t('qualities.low') },
  { id: 'normal', label: t('qualities.normal') },
  { id: 'high', label: t('qualities.high') },
];

// What YouTube offers per format: Opus in three steps, AAC in two. There is no lossless.
const getDownloadQualities = (t: SettingsT): Record<DownloadFormat, { id: AudioQuality; label: string }[]> => ({
  opus: [
    { id: 'low', label: t('qualities.lowOpus') },
    { id: 'normal', label: t('qualities.normalOpus') },
    { id: 'high', label: t('qualities.highOpus') },
  ],
  m4a: [
    { id: 'low', label: t('qualities.lowM4a') },
    { id: 'normal', label: t('qualities.normalM4a') },
    { id: 'high', label: t('qualities.highM4a') },
  ],
});

const getDownloadFormats = (t: SettingsT): { id: DownloadFormat; label: string }[] => [
  { id: 'opus', label: t('formats.opus') },
  { id: 'm4a', label: t('formats.m4a') },
];

const seekStepLabel = (step: SeekStep, t: SettingsT): string =>
  step === 0 ? t('seekSteps.off') : t('seekSteps.seconds', { step });

const lyricsScriptLabel = (script: LyricsScript, t: SettingsT): string => {
  switch (script) {
    case 'original':
      return t('audio.lyricsScripts.original');
    case 'latin':
      return t('audio.lyricsScripts.latin');
    case 'devanagari':
      return t('audio.lyricsScripts.devanagari');
    case 'gurmukhi':
      return t('audio.lyricsScripts.gurmukhi');
    case 'arabic':
      return t('audio.lyricsScripts.arabic');
    case 'bengali':
      return t('audio.lyricsScripts.bengali');
    case 'gujarati':
      return t('audio.lyricsScripts.gujarati');
    case 'tamil':
      return t('audio.lyricsScripts.tamil');
    case 'telugu':
      return t('audio.lyricsScripts.telugu');
  }
};

const useDownloadLocation = () => {
  useEffect(() => {
    void loadLocation();
  }, []);
  return useSyncExternalStore(subscribeLocation, getLocation);
};

interface SectionDef {
  id: string;
  label: string;
  icon: IconName;
  title: string;
  description: string;
  available: boolean;
}

/**
 * Songs streamed recently, kept so they play again without a download (least recently played
 * out first): the Linux window's stream cache (300 MB), or the browser's song cache (100 MB).
 */
const StreamCacheRow = ({
  cache,
  max,
}: {
  cache: { bytes: () => Promise<number>; clear: () => Promise<void> };
  max: number;
}) => {
  const { t } = useTranslation(['settings', 'common']);
  const [bytes, setBytes] = useState<number | null>(null);
  const [clearing, setClearing] = useState(false);
  useEffect(() => {
    void cache
      .bytes()
      .then(setBytes)
      .catch(() => setBytes(null));
  }, [cache]);
  const clear = async () => {
    setClearing(true);
    try {
      await cache.clear();
      setBytes(await cache.bytes());
    } catch {
      showToast({ title: t('playback.couldNotClearStreamCache'), icon: 'info' });
    } finally {
      setClearing(false);
    }
  };
  const desc =
    bytes === null
      ? t('playback.streamCacheDescription')
      : bytes > 0
        ? t('playback.streamCacheHeld', { used: formatBytes(bytes), max: formatBytes(max) })
        : t('playback.streamCacheEmpty');
  return (
    <Row icon="download" label={t('playback.streamCache')} desc={desc}>
      <Button variant="out" size="sm" onClick={() => void clear()} disabled={clearing || !bytes}>
        {t('playback.clearStreamCache')}
      </Button>
    </Row>
  );
};

const Row = ({
  icon,
  label,
  desc,
  children,
}: {
  icon: IconName;
  label: string;
  desc?: string;
  children?: React.ReactNode;
}) => {
  return (
    <div className="lrow">
      <span className="icobox">
        <Icon name={icon} size={18} />
      </span>
      <span className="flex flex-col grow min-w-0 gap-0.5">
        <span className="text-body-m text-t1 font-medium">{label}</span>
        {desc && <span className="text-body-s text-t3">{desc}</span>}
      </span>
      {children}
    </div>
  );
};

const chevron = <Icon name="chevron-right" size={16} className="text-t4 flex-none" />;

const Settings = () => {
  const navigate = useNavigate();
  const { t } = useTranslation(['settings', 'common']);
  const [searchParams, setSearchParams] = useSearchParams();
  const settings = useSettings();
  const devicePrefs = useDevicePrefs();
  const { mode, setMode } = useModeStore();
  const { user } = useAuth();
  const local = useLocalLibrary();
  const location = useDownloadLocation();
  const { items: downloadItems, activeCount } = useDownloads();

  const sections: SectionDef[] = [
    {
      id: 'account',
      label: t('account.section'),
      icon: 'user',
      title: t('account.section'),
      description: t('account.description'),
      available: true,
    },
    {
      id: 'connection',
      label: t('connection.section'),
      icon: 'smartphone',
      title: t('connection.section'),
      description: t('connection.description'),
      available: CAPS.offlineMode,
    },
    {
      id: 'playback',
      label: t('playback.section'),
      icon: 'play',
      title: t('playback.section'),
      description: t('playback.description'),
      available: true,
    },
    {
      id: 'downloads',
      label: t('downloads.section'),
      icon: 'download',
      title: t('downloads.section'),
      description: t('downloads.description'),
      available: CAPS.downloads,
    },
    {
      id: 'audio',
      label: t('audio.section'),
      icon: 'sliders',
      title: t('audio.section'),
      description: t('audio.description'),
      available: true,
    },
    {
      id: 'language',
      label: t('language.section'),
      icon: 'globe',
      title: t('language.section'),
      description: t('language.sectionDescription'),
      available: true,
    },
    {
      id: 'about',
      label: t('about.section'),
      icon: 'info',
      title: t('about.section'),
      description: t('about.description'),
      available: true,
    },
  ];

  const activeSections = sections.filter((s) => s.available);
  const currentSectionId = searchParams.get('section') || 'account';
  const currentSection = activeSections.find((s) => s.id === currentSectionId) || activeSections[0];

  const setSection = (id: string) => {
    setSearchParams({ section: id });
  };

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const chipRowRef = useRef<HTMLDivElement | null>(null);

  const sectionParam = searchParams.get('section');
  const [activePhoneSection, setActivePhoneSection] = useState<string>(() => {
    if (sectionParam && activeSections.some((s) => s.id === sectionParam)) {
      return sectionParam;
    }
    return activeSections[0]?.id || 'account';
  });

  // After a jump (a chip, or ?section=) the chip picked stays highlighted until the user scrolls
  // the list themselves: a section near the end can't reach the top, and the scroll-position rule
  // below would highlight a later one.
  const jumped = useRef(false);
  const userScrolls = () => {
    jumped.current = false;
  };

  // Only when ?section= changes (a link such as the /folders redirect): `activeSections` is a
  // new array every render, and re-running on it would pull the page back on every scroll.
  const sectionShown = !!sectionParam && activeSections.some((s) => s.id === sectionParam);
  useEffect(() => {
    if (!sectionParam || !sectionShown) return;
    jumped.current = true;
    setActivePhoneSection(sectionParam);
    sectionRefs.current[sectionParam]?.scrollIntoView?.({ block: 'start' });
  }, [sectionParam, sectionShown]);

  useEffect(() => {
    // 'nearest' on both axes: only the chip row scrolls, never the page under it.
    chipRefs.current[activePhoneSection]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activePhoneSection]);

  // The highlighted chip is the last section whose header has reached the chip row. Scrolled to
  // the very bottom it is the last section, whose header may never get that far up.
  const handleScroll = () => {
    const container = scrollContainerRef.current;
    if (!container || jumped.current) return;
    const threshold = (chipRowRef.current ?? container).getBoundingClientRect().bottom;
    let currentId = activeSections[0]?.id;
    for (const sec of activeSections) {
      const top = sectionRefs.current[sec.id]?.getBoundingClientRect().top;
      // + the sections' 12px scroll margin, so a section a chip just jumped to counts as reached.
      if (top !== undefined && top <= threshold + 16) currentId = sec.id;
    }
    const atBottom =
      container.scrollTop > 0 && container.scrollTop + container.clientHeight >= container.scrollHeight - 2;
    if (atBottom) currentId = activeSections[activeSections.length - 1]?.id;
    if (currentId) setActivePhoneSection(currentId);
  };

  const scrollToSection = (id: string) => {
    jumped.current = true;
    setActivePhoneSection(id);
    const target = sectionRefs.current[id];
    if (target) {
      target.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSignOut = async () => {
    await signOut();
    showToast({ title: t('signOut.toastTitle'), description: t('signOut.toastDescription'), icon: 'logout' });
  };

  const totalLocalBytes = local.folders.reduce((n, f) => n + f.bytes, 0);
  const totalLocalTracks = local.folders.filter((f) => f.included).reduce((n, f) => n + f.trackCount, 0);
  const totalFoldersCount = local.folders.length;

  const renderAccount = () => (
    <div className="flex flex-col gap-6">
      <div className="surf flex flex-wrap items-center gap-4 p-5 rounded-2xl">
        {user ? (
          <>
            <span className="flex items-center justify-center flex-none w-12 h-12 rounded-full bg-acc text-black text-title-l font-semibold">
              {user.displayName.charAt(0).toUpperCase() || 'U'}
            </span>
            <span className="flex flex-col grow basis-40 min-w-0">
              <span className="text-title-l text-t1 truncate">{user.displayName || t('account.signedIn')}</span>
              <span className="text-body-s text-t3 truncate">{user.email}</span>
            </span>
            <Button variant="out" icon="logout" onClick={handleSignOut}>
              {t('signOut.confirm')}
            </Button>
          </>
        ) : (
          <>
            <span className="flex items-center justify-center flex-none w-12 h-12 rounded-full bg-s4 text-t2">
              <Icon name="user" size={22} />
            </span>
            <span className="flex flex-col grow basis-40 min-w-0">
              <span className="text-title-l text-t1">{t('account.guestTitle')}</span>
              <span className="text-body-s text-t3">{t('account.guestDescription')}</span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Button variant="acc" onClick={() => navigate('/signin', { state: { mode: 'signup' } })}>
                {t('account.createAccount')}
              </Button>
              <Button variant="out" onClick={() => navigate('/signin', { state: { mode: 'signin' } })}>
                {t('account.signIn')}
              </Button>
            </span>
          </>
        )}
      </div>
      {user?.emailVerified === false && (
        <div className="surf flex flex-col gap-4 p-5 rounded-2xl">
          <span className="flex flex-col min-w-0 gap-0.5">
            <span className="text-body-m text-t1 font-medium">{t('account.emailNotVerified')}</span>
            <span className="text-body-s text-t3">
              {t('account.emailNotVerifiedDescription', { email: user.email })}
            </span>
          </span>
          <VerifyEmailCode email={user.email} />
        </div>
      )}
      {user && <AccountDetails key={user.id} user={user} />}
    </div>
  );

  const renderPlayback = () => (
    <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
      <div className="lrow">
        <span className="icobox">
          <Icon name="music" size={18} />
        </span>
        <span className="flex flex-col grow min-w-0 gap-0.5">
          <span className="text-body-m text-t1 font-medium">{t('playback.streamingQuality')}</span>
          <span className="text-body-s text-t3">{t('playback.appliesNextTrack')}</span>
        </span>
        <Select
          align="end"
          ariaLabel={t('playback.streamingQuality')}
          value={settings.streamQuality}
          options={getQualities(t).map((q) => ({ value: q.id, label: q.label }))}
          onChange={(streamQuality) => updateSettings({ streamQuality })}
        />
      </div>
      <label className="cursor-pointer">
        <Row icon="music2" label={t('playback.gaplessPlayback')} desc={t('playback.gaplessDescription')}>
          <Switch
            checked={settings.gapless}
            onCheckedChange={(gapless) => updateSettings({ gapless })}
            aria-label={t('playback.gaplessAria')}
          />
        </Row>
      </label>
      <label className="cursor-pointer">
        <Row icon="radio" label={t('playback.autoplay')} desc={t('playback.autoplayDescription')}>
          <Switch
            checked={devicePrefs.autoplaySimilar}
            onCheckedChange={(autoplaySimilar) => updateDevicePrefs({ autoplaySimilar })}
            aria-label={t('playback.autoplayAria')}
          />
        </Row>
      </label>
      <Row
        icon="fast-forward"
        label={t('playback.rewindFastForward')}
        desc={t('playback.rewindFastForwardDescription')}
      >
        <Select
          align="end"
          ariaLabel={t('playback.seekStepAria')}
          value={devicePrefs.seekStep}
          options={SEEK_STEPS.map((step) => ({ value: step, label: seekStepLabel(step, t) }))}
          onChange={(seekStep) => updateDevicePrefs({ seekStep })}
        />
      </Row>
      <label className="cursor-pointer">
        <Row
          icon="volume"
          label={t('playback.volumeNormalization')}
          desc={t('playback.volumeNormalizationDescription')}
        >
          <Switch
            checked={settings.normalization}
            onCheckedChange={(normalization) => updateSettings({ normalization })}
            aria-label={t('playback.normalizationAria')}
          />
        </Row>
      </label>
      {isInAppYoutubeAllowed() && <StreamCacheRow cache={streamCache} max={MAX_STREAM_CACHE_BYTES} />}
      {CAPS.songCache && <StreamCacheRow cache={songCache} max={MAX_SONG_CACHE_BYTES} />}
    </div>
  );

  const changeLocation = async () => {
    try {
      if (await chooseLocation())
        showToast({
          title: t('downloads.downloadLocationChanged'),
          description: t('downloads.newDownloadsSavedThere'),
          icon: 'folder',
          variant: 'gold',
        });
    } catch (e) {
      showToast({
        title: t('downloads.couldNotChangeLocation'),
        description: errorText(e),
        icon: 'info',
      });
    }
  };

  const doneCount = downloadItems.filter((d) => d.status === 'done').length;
  const canChangeLocation = CAPS.offlineDownloads || canPickWebFolder;
  const locationDesc =
    location.kind === 'browser'
      ? canPickWebFolder
        ? t('downloads.browserDownloadsDefault')
        : t('downloads.browserDownloadsOnly')
      : location.label;

  const renderDownloads = () => (
    <div className="flex flex-col gap-4">
      <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
        <div className="lrow">
          <span className="icobox">
            <Icon name="music" size={18} />
          </span>
          <span className="flex flex-col grow min-w-0 gap-0.5">
            <span className="text-body-m text-t1 font-medium">{t('downloads.downloadQuality')}</span>
            <span className="text-body-s text-t3">{t('downloads.appliesNewDownloads')}</span>
          </span>
          <Select
            align="end"
            ariaLabel={t('downloads.downloadQuality')}
            value={settings.downloadQuality}
            options={getDownloadQualities(t)[settings.downloadFormat].map((q) => ({ value: q.id, label: q.label }))}
            onChange={(downloadQuality) => updateSettings({ downloadQuality })}
          />
        </div>
        <div className="lrow">
          <span className="icobox">
            <Icon name="disc" size={18} />
          </span>
          <span className="flex flex-col grow min-w-0 gap-0.5">
            <span className="text-body-m text-t1 font-medium">{t('downloads.fileFormat')}</span>
            <span className="text-body-s text-t3 truncate">{t('downloads.fileFormatDescription')}</span>
          </span>
          <Select
            align="end"
            ariaLabel={t('downloads.fileFormatAria')}
            value={settings.downloadFormat}
            options={getDownloadFormats(t).map((f) => ({ value: f.id, label: f.label }))}
            onChange={(downloadFormat) => updateSettings({ downloadFormat })}
          />
        </div>
        <div className="lrow">
          <span className="icobox">
            <Icon name="folder" size={18} />
          </span>
          <span className="flex flex-col grow min-w-0 gap-0.5">
            <span className="text-body-m text-t1 font-medium">{t('downloads.downloadLocation')}</span>
            <span
              className="text-body-s text-t3 truncate"
              title={location.kind === 'browser' ? t('downloads.browserDownloads') : location.label}
            >
              {locationDesc}
            </span>
          </span>
          {canChangeLocation && (
            <span className="flex items-center gap-2 flex-none">
              {location.custom && (
                <Button variant="ghost" size="sm" onClick={() => void resetLocation()}>
                  {t('downloads.resetToDefault')}
                </Button>
              )}
              <Button variant="out" size="sm" icon="folder" onClick={() => void changeLocation()}>
                {location.kind === 'browser' ? t('downloads.chooseFolder') : t('downloads.changeFolder')}
              </Button>
            </span>
          )}
        </div>
      </div>
      <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
        <Link to="/downloads" className="no-underline block">
          <Row
            icon="download"
            label={t('downloads.manageDownloads')}
            desc={
              activeCount > 0
                ? t('downloads.inProgressAndDownloaded', { activeCount, doneCount })
                : t('downloads.downloadedOnly', { doneCount })
            }
          >
            {chevron}
          </Row>
        </Link>
      </div>
      <span className="text-body-s text-t4 pl-1">{t('downloads.locationChangeOnlyNew')}</span>
    </div>
  );

  const renderAudio = () => (
    <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
      <Link to="/equalizer" className="no-underline block">
        <Row icon="sliders" label={t('audio.equalizerAndAudio')} desc={t('audio.equalizerDescription')}>
          {chevron}
        </Row>
      </Link>
      <Row icon="lyrics" label={t('audio.lyricsLanguage')} desc={t('audio.lyricsLanguageDescription')}>
        <Select
          align="end"
          ariaLabel={t('audio.lyricsLanguage')}
          value={devicePrefs.lyricsScript}
          options={LYRICS_SCRIPTS.map((s) => ({ value: s.value, label: lyricsScriptLabel(s.value, t) }))}
          onChange={(lyricsScript) => updateDevicePrefs({ lyricsScript })}
        />
      </Row>
    </div>
  );

  const renderLanguage = () => (
    <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
      <Row icon="globe" label={t('language.label')} desc={t('language.hint')}>
        <Select
          align="end"
          ariaLabel={t('language.label')}
          value={settings.language ?? 'en'}
          options={SUPPORTED_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))}
          onChange={(language) => updateSettings({ language })}
        />
      </Row>
    </div>
  );

  const renderConnection = () => (
    <div className="flex flex-col gap-6">
      <div className="surf flex flex-col p-6 gap-5 rounded-2xl">
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-1">
            <span className="text-title-l text-t1 font-semibold">{t('connection.currentMode')}</span>
            <span className="text-body-s text-t3">
              {mode === 'offline' ? t('connection.offlineDescription') : t('connection.onlineDescription')}
            </span>
          </div>
          <Segmented
            options={[
              { id: 'online', label: t('common:mode.online'), icon: 'cloud' },
              { id: 'offline', label: t('common:mode.offline'), icon: 'smartphone' },
            ]}
            value={mode}
            onChange={(m) => {
              if (m === mode) return;
              if (m === 'offline') navigate('/mode-switch');
              else setMode('online');
            }}
            color={mode === 'offline' ? 'gold' : 'acc'}
          />
        </div>
        <hr className="border-0 h-px bg-ln" />
        <div className="grid grid-cols-2 @md:grid-cols-4 gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-2 text-label-s text-t3 font-medium">
              <Icon name="smartphone" size={15} />
              <span>{t('connection.songsOnDeviceLabel')}</span>
            </span>
            <span className="text-h1 text-gold font-semibold">{totalLocalTracks.toLocaleString()}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-2 text-label-s text-t3 font-medium">
              <Icon name="folder" size={15} />
              <span>{t('connection.scannedFoldersLabel')}</span>
            </span>
            <span className="text-h1 text-gold font-semibold">{totalFoldersCount}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-2 text-label-s text-t3 font-medium">
              <Icon name="download" size={15} />
              <span>{t('connection.storageUsedLabel')}</span>
            </span>
            <span className="text-h1 text-gold font-semibold">{formatBytes(totalLocalBytes)}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-2 text-label-s text-t3 font-medium">
              <Icon name="cloud" size={15} />
              <span>{t('connection.connectionLabel')}</span>
            </span>
            <span className="text-h1 text-t1 font-semibold">
              {mode === 'offline' ? t('common:mode.offline') : t('common:mode.online')}
            </span>
          </div>
        </div>
      </div>

      <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
        <label className="cursor-pointer">
          <Row icon="wifi-off" label={t('connection.stayOffline')} desc={t('connection.stayOfflineDescription')}>
            <Switch
              variant="gold"
              checked={settings.stayOffline}
              onCheckedChange={(stayOffline) => updateSettings({ stayOffline })}
              aria-label={t('connection.stayOfflineAria')}
            />
          </Row>
        </label>
      </div>

      {CAPS.localLibrary && <MusicFolders />}
    </div>
  );

  const renderAbout = () => <AboutSection />;

  const renderSectionContent = (id: string) => {
    switch (id) {
      case 'account':
        return renderAccount();
      case 'playback':
        return renderPlayback();
      case 'downloads':
        return renderDownloads();
      case 'audio':
        return renderAudio();
      case 'language':
        return renderLanguage();
      case 'connection':
        return renderConnection();
      case 'about':
        return renderAbout();
      default:
        return renderAccount();
    }
  };

  return (
    <div className="@container flex flex-col h-full overflow-hidden bg-bg">
      {/* Mobile / Small screen: M15 single scrolling list with overline headers, under a row of
          chips that jump to each section. The chips sit outside the scrolling list, so nothing
          scrolls behind them. */}
      <div className="flex @[480px]:hidden flex-col h-full min-h-0">
        <h1 className="phone-shell-hide text-title-l text-t1 font-semibold px-4 pt-4">{t('title')}</h1>

        <div
          ref={chipRowRef}
          role="tablist"
          aria-label={t('sectionsLabel')}
          className="flex-none flex items-center gap-2 overflow-x-auto no-scrollbar pl-4 pr-10 py-[10px] border-b border-ln [mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)] [-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)]"
        >
          {activeSections.map((sec) => {
            const isSelected = activePhoneSection === sec.id;
            return (
              <button
                key={sec.id}
                ref={(el) => {
                  chipRefs.current[sec.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => scrollToSection(sec.id)}
                className={cn('chip flex-none gap-1.5 whitespace-nowrap cursor-pointer', isSelected && 'chip-on')}
              >
                <Icon name={sec.icon} size={14} className="flex-none" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>

        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          onWheel={userScrolls}
          onTouchStart={userScrolls}
          onPointerDown={userScrolls}
          onKeyDown={userScrolls}
          className="flex flex-col grow min-h-0 p-4 gap-6 overflow-y-auto pb-8"
        >
          {activeSections.map((sec) => (
            <div
              key={sec.id}
              data-section={sec.id}
              ref={(el) => {
                sectionRefs.current[sec.id] = el;
              }}
              className="flex flex-col gap-2 scroll-mt-[12px]"
            >
              <span className="text-overline text-t3 pl-1">{sec.title}</span>
              {renderSectionContent(sec.id)}
            </div>
          ))}
        </div>
      </div>

      {/* Desktop / Wide: W15 / D15 sub-nav on left + selected section on right */}
      <div className="hidden @[480px]:flex flex-row grow overflow-hidden h-full">
        {/* Left Sub-nav */}
        <div className="flex flex-col flex-none w-56 border-r border-ln p-6 gap-1 overflow-y-auto">
          <h1 className="text-overline text-t3 px-3 pb-3">{t('title')}</h1>
          {activeSections.map((sec) => {
            const on = sec.id === currentSection.id;
            return (
              <button
                key={sec.id}
                onClick={() => setSection(sec.id)}
                className={`sitem w-full text-left bg-transparent border-0 cursor-pointer ${on ? 'on' : ''}`}
              >
                <Icon name={sec.icon} size={18} />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Section Content */}
        <div className="flex flex-col grow overflow-y-auto p-8 @[768px]:p-10 gap-7 min-w-0">
          <div className="flex flex-col gap-1">
            <span className="text-display-s text-t1 font-bold tracking-tight">{currentSection.title}</span>
            <span className="text-body-m text-t2">{currentSection.description}</span>
          </div>

          <div className="flex flex-col gap-6 max-w-[800px]">{renderSectionContent(currentSection.id)}</div>
        </div>
      </div>
    </div>
  );
};
export default Settings;

// ---- About: version, and the desktop window's update check ----

const FORMAT_LABELS: Record<string, string> = {
  apk: 'APK',
  appimage: 'AppImage',
  deb: '.deb',
  'tar.gz': '.tar.gz',
  exe: '.exe',
};

/**
 * The desktop window's update check: compares this app's version with the latest GitHub
 * release (GET /releases) and downloads a newer one into the Downloads folder
 * (store/updateSlice.ts). The web build has no downloads here: the intro page at / offers them.
 */
const UpdatesCard = () => {
  const { t } = useTranslation(['settings', 'common']);
  const dispatch = useAppDispatch();
  const update = useAppSelector((s) => s.update);
  const { mode } = useModeStore();
  const online = mode !== 'offline';

  // Look once each time About opens (a finished or running download is kept).
  useEffect(() => {
    if (online) void dispatch(checkForUpdates());
  }, [dispatch, online]);

  const { status, release, latest, progress, path, error } = update;
  const fileKind = release ? (FORMAT_LABELS[release.format] ?? release.format) : '';

  // The changes, with the download one click away when there is a newer build.
  const showChanges = async (of: AppRelease) => {
    const canDownload = of === release && (status === 'available' || status === 'error');
    if ((await releaseNotesDialog(of, canDownload ? t('about.download', { format: fileKind }) : null)) && canDownload) {
      void dispatch(downloadAppUpdate(of));
    }
  };
  const whatsNew = (of: AppRelease | null) =>
    of && (
      <Button variant="out" size="sm" onClick={() => void showChanges(of)}>
        {t('about.whatsNew')}
      </Button>
    );
  const checkAgain = (
    <Button variant="out" size="sm" onClick={() => void dispatch(checkForUpdates())}>
      {t('about.checkAgain')}
    </Button>
  );

  let row: React.ReactNode;
  if (!online) {
    row = <Row icon="wifi-off" label={t('about.updatesNeedOnline')} desc={t('about.updatesNeedOnlineDescription')} />;
  } else if (status === 'checking' || status === 'idle') {
    row = <Row icon="loader" label={t('about.checkingForUpdates')} />;
  } else if (status === 'current') {
    // On the latest release: its notes are this version's. Ahead of it (a local run): none.
    const onLatest = latest?.version === APP_VERSION;
    row = (
      <Row
        icon="check"
        label={onLatest ? t('about.onLatestVersion') : t('about.upToDate')}
        desc={t('about.versionIsNewest', { version: APP_VERSION })}
      >
        <span className="flex items-center gap-2 flex-none">
          {onLatest && whatsNew(latest)}
          {checkAgain}
        </span>
      </Row>
    );
  } else if (status === 'dev' && latest) {
    row = (
      <Row icon="info" label={t('about.devBuild')} desc={t('about.devBuildDescription', { version: latest.version })}>
        <span className="flex items-center gap-2 flex-none">
          {whatsNew(latest)}
          {checkAgain}
        </span>
      </Row>
    );
  } else if (status === 'available' && release) {
    row = (
      <Row
        icon="download"
        label={t('about.updateAvailable', { version: release.version })}
        desc={t('about.updateAvailableDescription', { version: release.version, size: formatBytes(release.sizeBytes) })}
      >
        <span className="flex items-center gap-2 flex-none">
          {whatsNew(release)}
          <Button variant="acc" size="sm" onClick={() => void dispatch(downloadAppUpdate(release))}>
            {t('about.download', { format: fileKind })}
          </Button>
        </span>
      </Row>
    );
  } else if (status === 'downloading' && release) {
    row = (
      <Row
        icon="loader"
        label={t('about.downloading', { version: release.version })}
        desc={t('about.downloadProgress', {
          progress: Math.round(progress * 100),
          size: formatBytes(release.sizeBytes),
        })}
      >
        <span
          className="w-24 h-1.5 rounded-full bg-s3 overflow-hidden flex-none"
          role="progressbar"
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('about.downloadProgressLabel')}
        >
          <span className="block h-full bg-acc" style={{ width: `${progress * 100}%` }} />
        </span>
      </Row>
    );
  } else if (status === 'downloaded' && release && path) {
    row = (
      <Row
        icon="check"
        label={t('about.downloaded', { version: release.version })}
        desc={t('about.downloadedDescription', { path })}
      >
        <span className="flex items-center gap-2 flex-none">
          {whatsNew(release)}
          <Button variant="out" size="sm" onClick={() => void showUpdateFolder(path)}>
            {t('about.showInFolder')}
          </Button>
          <Button variant="acc" size="sm" onClick={() => void openUpdate(path)}>
            {t('about.openUpdate')}
          </Button>
        </span>
      </Row>
    );
  } else {
    row = (
      <Row
        icon="info"
        label={release ? t('about.couldNotDownloadUpdate') : t('about.couldNotCheckUpdates')}
        desc={error ?? undefined}
      >
        <Button
          variant="out"
          size="sm"
          onClick={() => void (release ? dispatch(downloadAppUpdate(release)) : dispatch(checkForUpdates()))}
        >
          {t('about.tryAgain')}
        </Button>
      </Row>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-overline text-t3 pl-1">{t('about.updates')}</span>
      <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">{row}</div>
    </div>
  );
};

/**
 * The web build has no downloads here (the intro page at / offers them), but shows what the
 * latest release changed. The web app is deployed with each release, so it is that version.
 */
const WebWhatsNew = () => {
  const { t } = useTranslation(['settings', 'common']);
  const { mode } = useModeStore();
  const [latest, setLatest] = useState<AppRelease | null>(null);
  useEffect(() => {
    if (mode === 'offline') return;
    let alive = true;
    api
      .getReleases()
      .then(({ items }) => {
        // Every file of a release carries the same notes; the newest release's are wanted.
        const newest = [...items].sort((a, b) => compareVersions(b.version, a.version))[0];
        if (alive) setLatest(newest ?? null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [mode]);
  if (!latest) return null;
  return (
    <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
      <Row
        icon="sparkles"
        label={t('about.whatsNewIn', { version: latest.version })}
        desc={t('about.whatsNewDescription')}
      >
        <Button variant="out" size="sm" onClick={() => void releaseNotesDialog(latest)}>
          {t('about.whatsNew')}
        </Button>
      </Row>
    </div>
  );
};

const AboutSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  return (
    <div className="flex flex-col gap-4">
      <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
        <Row
          icon="info"
          label={t('about.aboutSonare')}
          desc={
            DEV_BUILD
              ? t('about.aboutVersionDev', { version: APP_VERSION })
              : t('about.aboutVersion', { version: APP_VERSION })
          }
        />
      </div>
      {CAPS.appUpdates ? <UpdatesCard /> : <WebWhatsNew />}
    </div>
  );
};
