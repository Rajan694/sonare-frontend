import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../ui/Segmented';
import { CAPS } from '../../lib/caps';
import { useModeStore } from '../../store/modeContext';
import Icon from '../ui/Icon';
import Button, { IconButton } from '../ui/Button';
import { useAuth } from '../../api/hooks';
import type { Mode } from '../../types';
import { cn } from '../../lib/cn';
import { glass } from '../../styles/themes/glass';
import { brutal } from '../../styles/themes/brutal';
import SearchField from './SearchField';
import { UpdateDot, useProfileLabel } from './UpdateNotice';

const Topbar = () => {
  const navigate = useNavigate();
  const { mode, setMode } = useModeStore();
  const { user } = useAuth();
  const { t } = useTranslation('common');
  const profileLabel = useProfileLabel(t('update.profileAndSettings'));

  const handleModeSwitch = (target: Mode) => {
    if (target === mode) return;
    if (target === 'offline') {
      navigate('/mode-switch');
    } else {
      setMode('online');
    }
  };

  return (
    <header
      // border-*-1, not border-*: Brutal's 2px .border-r/.border-b/.border-t rule must miss the bars (1px).
      className={cn(
        'relative z-40 flex h-16 flex-none items-center gap-4 border-b-1 border-b-ln bg-[color-mix(in_srgb,var(--color-s0)_86%,transparent)] px-6',
        glass.bar,
      )}
    >
      <span className={cn('flex items-center gap-1 flex-none', brutal.topbarNav)}>
        <IconButton icon="chevron-left" label={t('actions.back')} size={32} onClick={() => navigate(-1)} />
        <IconButton icon="chevron-right" label={t('actions.forward')} size={32} onClick={() => navigate(1)} />
      </span>

      <div className="flex-none w-[380px]">
        <SearchField shortcut="Ctrl K" enableSlashShortcut={false} enableCtrlKShortcut={true} />
      </div>

      <span className="grow min-w-0" />

      {CAPS.offlineMode && (
        <>
          <Segmented
            options={[
              { id: 'online', label: t('mode.online'), icon: 'cloud' },
              { id: 'offline', label: t('mode.offline'), icon: 'smartphone' },
            ]}
            value={mode}
            onChange={(m) => handleModeSwitch(m as Mode)}
            color={mode === 'offline' ? 'gold' : 'acc'}
          />
          <span className="flex-none h-6" />
        </>
      )}

      {!user && (
        <Button variant="acc" size="sm" onClick={() => navigate('/signin', { state: { mode: 'signin' } })}>
          {t('actions.signIn')}
        </Button>
      )}

      {/* Profile and settings are one page, so this is its only way in. */}
      <button
        className="ib ib-32 flex-none p-0 relative"
        aria-label={profileLabel}
        data-tip={user ? `${user.displayName} · ${profileLabel}` : profileLabel}
        onClick={() => navigate('/settings')}
      >
        <UpdateDot />
        {user ? (
          <span className="flex items-center justify-center w-[26px] h-[26px] rounded-full bg-acc text-accink text-label-l font-semibold">
            {user.displayName.charAt(0).toUpperCase()}
          </span>
        ) : (
          <span className="flex items-center justify-center w-[26px] h-[26px] rounded-full bg-s4 text-t2">
            <Icon name="user" size={15} />
          </span>
        )}
      </button>
    </header>
  );
};
export default Topbar;
