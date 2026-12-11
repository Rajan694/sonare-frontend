import Icon from '../ui/Icon';
import { useTranslation } from 'react-i18next';
import { useModeStore } from '../../store/modeContext';
import { useNetworkUp } from '../../lib/network';
import { useLocalLibrary } from '../../storage/local';
import { CAPS } from '../../lib/caps';
import Button from '../ui/Button';

/**
 * Online mode with no network: says so at once, above every screen, with what still works.
 * The desktop app offers its Offline Mode; the web build can only say what needs internet.
 * It leaves by itself when the connection comes back.
 */
const ConnectionBanner = () => {
  const { t } = useTranslation('common');
  const { mode, setMode } = useModeStore();
  const up = useNetworkUp();
  const local = useLocalLibrary();
  if (mode !== 'online' || up) return null;

  const onDevice = CAPS.offlineMode ? local.tracks.length : 0;
  const detail = CAPS.offlineMode
    ? onDevice > 0
      ? t('connection.songsOnDevice', { count: onDevice })
      : t('connection.songsCanPlayOffline')
    : t('banner.needsInternet');

  return (
    <div role="status" className="offstrip gap-3 mx-4 mt-3 @container flex-none" data-testid="connection-banner">
      <Icon name="wifi-off" size={16} className="text-goldtx flex-none" />
      <span className="flex flex-col grow gap-px min-w-0">
        <span className="text-label-l text-goldtx">{t('banner.youreOffline')}</span>
        <span className="text-body-s text-t3">{detail}</span>
      </span>
      {CAPS.offlineMode && (
        <Button variant="out" size="sm" icon="smartphone" className="flex-none" onClick={() => setMode('offline')}>
          {t('banner.switchToOffline')}
        </Button>
      )}
    </div>
  );
};

export default ConnectionBanner;
