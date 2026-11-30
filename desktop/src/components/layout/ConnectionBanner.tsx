import Icon from '../ui/Icon';
import { useModeStore } from '../../store/modeContext';
import { useNetworkUp } from '../../lib/network';
import { useLocalLibrary } from '../../storage/local';
import { CAPS } from '../../lib/caps';

/**
 * Online mode with no network: says so at once, above every screen, with what still works.
 * The desktop app offers its Offline Mode; the web build can only say what needs internet.
 * It leaves by itself when the connection comes back.
 */
const ConnectionBanner = () => {
  const { mode, setMode } = useModeStore();
  const up = useNetworkUp();
  const local = useLocalLibrary();
  if (mode !== 'online' || up) return null;

  const onDevice = CAPS.offlineMode ? local.tracks.length : 0;
  const detail = CAPS.offlineMode
    ? onDevice > 0
      ? `${onDevice.toLocaleString()} ${onDevice === 1 ? 'song' : 'songs'} on this device can still play.`
      : 'Songs on this device can still play in Offline Mode.'
    : 'Songs, search and lyrics need internet. Sonare carries on when you reconnect.';

  return (
    <div role="status" className="offstrip gap-3 mx-4 mt-3 @container flex-none" data-testid="connection-banner">
      <Icon name="wifi-off" size={16} className="text-gold flex-none" />
      <span className="flex flex-col grow gap-px min-w-0">
        <span className="text-label-l text-gold">You're offline</span>
        <span className="text-body-s text-t3">{detail}</span>
      </span>
      {CAPS.offlineMode && (
        <button className="btn btn-sm btn-out flex-none" onClick={() => setMode('offline')}>
          <Icon name="smartphone" size={14} />
          <span>Switch to Offline</span>
        </button>
      )}
    </div>
  );
};

export default ConnectionBanner;
