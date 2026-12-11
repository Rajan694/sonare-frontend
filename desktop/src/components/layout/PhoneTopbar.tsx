import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CAPS } from '../../lib/caps';
import { cn } from '../../lib/cn';
import { useTranslation } from 'react-i18next';
import { useModeStore } from '../../store/modeContext';
import { useNetworkUp } from '../../lib/network';
import { useAuth } from '../../api/hooks';
import { BrandMark } from '../ui/BrandMark';
import { Segmented } from '../ui/Segmented';
import { IconButton } from '../ui/Button';
import Icon from '../ui/Icon';
import SearchField from './SearchField';
import { UpdateDot, useProfileLabel } from './UpdateNotice';
import type { Mode } from '../../types';
import type { TFunction } from 'i18next';

type CommonT = TFunction<'common'>;

/**
 * Phone headers (FLOWS M01-M16). The phone shell has no top bar of its own, so this is
 * where search, settings and the profile live, and how sub-screens get back.
 */

/** "← Title" screens (M13, M15, M16); their own big title is hidden on phones. */
const TITLED: Record<string, (t: CommonT) => string> = {
  '/settings': (t) => t('shell.settings'),
  '/downloads': (t) => t('nav.downloads'),
  '/equalizer': (t) => t('shell.audio'),
};

/** Detail screens (M06-M08): a small centred label over the hero. */
const DETAIL: [RegExp, (t: CommonT) => string][] = [
  [/^\/album\//, (t) => t('shell.album')],
  [/^\/artist\//, (t) => t('shell.artist')],
  [/^\/playlist\//, (t) => t('shell.playlist')],
];

const BackButton = () => {
  const navigate = useNavigate();
  const { t } = useTranslation('common');
  // A direct visit has no in-app history to go back to.
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/home'));
  return <IconButton icon="arrow-left" label={t('actions.back')} size={40} onClick={back} className="-ml-2 text-t1" />;
};

const ModeChip = () => {
  const { mode } = useModeStore();
  const networkUp = useNetworkUp();
  const { t } = useTranslation('common');
  // Gold either way: Offline Mode chosen, or Online with no network to stream from.
  const offline = mode === 'offline' || !networkUp;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-label-s font-semibold tracking-[0.4px] flex-none',
        offline ? 'bg-goldbg text-goldtx' : 'bg-accbg text-acc',
      )}
    >
      <span className={cn('dot', offline ? 'dot-gold' : 'dot-acc')} />
      {mode === 'offline'
        ? t('connection.chipOffline')
        : networkUp
          ? t('connection.online')
          : t('connection.noInternet')}
    </span>
  );
};

const HomeHeader = () => {
  const navigate = useNavigate();
  const { mode, setMode } = useModeStore();
  const { user } = useAuth();
  const offline = mode === 'offline';
  const { t } = useTranslation('common');
  const profileLabel = useProfileLabel(t('update.profileAndSettings'));

  return (
    <header className="flex items-center justify-between gap-3 h-16 px-5 flex-none">
      {CAPS.offlineMode ? (
        <Segmented
          options={[
            { id: 'online', label: t('mode.online'), icon: 'cloud' },
            { id: 'offline', label: t('mode.offline'), icon: 'smartphone' },
          ]}
          value={mode}
          onChange={(m) => (m === 'offline' ? navigate('/mode-switch') : setMode(m as Mode))}
          color={offline ? 'gold' : 'acc'}
        />
      ) : (
        <Link to="/home" className="flex items-center gap-2.5 no-underline text-inherit">
          <BrandMark size={28} themed className="flex-none" />
          <span className="text-title-l text-t1 tracking-tight">Sonare</span>
        </Link>
      )}
      <div className="flex items-center gap-1 flex-none">
        <IconButton
          icon="search"
          label={offline ? t('actions.searchThisDevice') : t('actions.search')}
          size={40}
          onClick={() => navigate('/search')}
        />
        {offline && CAPS.localLibrary && (
          <IconButton
            icon="folder"
            label={t('nav.musicFolders')}
            size={40}
            onClick={() => navigate('/settings?section=connection')}
          />
        )}
        {user ? (
          <button
            className="ib w-10 h-10 p-0 ml-0.5 relative"
            aria-label={profileLabel}
            data-tip={user.displayName}
            onClick={() => navigate('/settings')}
          >
            <UpdateDot className="top-1 right-1" />
            <span className="flex items-center justify-center w-8 h-8 rounded-full bg-acc text-accink text-label-l font-semibold">
              {user.displayName.charAt(0).toUpperCase()}
            </span>
          </button>
        ) : (
          // Guests get the same profile spot (M01): Settings, which starts with Sign in / Create account.
          <button
            className="ib w-10 h-10 p-0 ml-0.5 relative"
            aria-label={profileLabel}
            data-tip={t('update.profileAndSettings')}
            onClick={() => navigate('/settings')}
          >
            <UpdateDot className="top-1 right-1" />
            <span className="flex items-center justify-center w-8 h-8 rounded-full bg-s3">
              <Icon name="user" size={16} className="text-t2" />
            </span>
          </button>
        )}
      </div>
    </header>
  );
};

const PhoneTopbar = () => {
  const { pathname } = useLocation();
  const { mode } = useModeStore();
  const { t } = useTranslation(['common', 'search']);

  if (pathname === '/home') return <HomeHeader />;

  if (pathname === '/search') {
    return (
      <header className="flex flex-col gap-3 px-5 pb-2 flex-none">
        <div className="flex items-center justify-between gap-3 h-14">
          <div className="flex items-center gap-1 min-w-0">
            <BackButton />
            <span className="text-title-l text-t1 font-semibold truncate">
              {mode === 'offline' ? t('search:deviceTitle') : t('search:pageTitle')}
            </span>
          </div>
          <ModeChip />
        </div>
        <SearchField enableSlashShortcut={false} enableCtrlKShortcut={false} className="h-12 rounded-full" />
      </header>
    );
  }

  const title = TITLED[pathname]?.(t);
  if (title) {
    return (
      <header className="flex items-center gap-1 h-14 px-5 flex-none">
        <BackButton />
        <span className="text-title-l text-t1 font-semibold truncate">{title}</span>
      </header>
    );
  }

  const detail = DETAIL.find(([re]) => re.test(pathname));
  if (detail) {
    return (
      <header className="relative flex items-center h-14 px-5 flex-none">
        <BackButton />
        <span className="absolute inset-x-0 text-center text-label-l text-t2 pointer-events-none">{detail[1](t)}</span>
      </header>
    );
  }

  return null;
};
export default PhoneTopbar;
