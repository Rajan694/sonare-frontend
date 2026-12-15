import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../ui/Segmented';
import { CAPS } from '../../lib/caps';
import { useModeStore } from '../../store/modeContext';
import { BrandMark } from '../ui/BrandMark';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import SearchField from './SearchField';
import { UpdateDot, useProfileLabel } from './UpdateNotice';
import { useAuth } from '../../api/hooks';
import type { Mode } from '../../types';
import { cn } from '../../lib/cn';
import { glass } from '../../styles/themes/glass';

const TabletTopbar = () => {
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
      className={cn(
        'relative flex items-center gap-4 flex-none h-[60px] px-5 border-b border-ln bg-s0/90 z-40',
        glass.bar,
      )}
    >
      <Link to="/home" className="flex items-center gap-2.5 flex-none no-underline text-inherit">
        <BrandMark size={26} themed className="flex-none" />
        <span className="text-title-l text-t1 tracking-tight">Sonare</span>
      </Link>

      <div className="flex grow min-w-0">
        <SearchField shortcut="/" enableSlashShortcut enableCtrlKShortcut className="h-[36px]" />
      </div>

      {CAPS.offlineMode && (
        <Segmented
          options={[
            { id: 'online', label: t('mode.online'), icon: 'cloud' },
            { id: 'offline', label: t('mode.offline'), icon: 'smartphone' },
          ]}
          value={mode}
          onChange={(m) => handleModeSwitch(m as Mode)}
          color={mode === 'offline' ? 'gold' : 'acc'}
        />
      )}

      <div className="flex items-center gap-1 flex-none">
        {!user ? (
          <>
            <Button variant="acc" size="sm" onClick={() => navigate('/signin', { state: { mode: 'signin' } })}>
              {t('actions.signIn')}
            </Button>
            {/* Settings lives behind the profile button on every layout, for guests too. */}
            <button
              className="ib ib-32 flex-none p-0 ml-1 relative"
              aria-label={profileLabel}
              data-tip={t('update.profileAndSettings')}
              onClick={() => navigate('/settings')}
            >
              <UpdateDot />
              <span className="flex items-center justify-center w-[26px] h-[26px] rounded-full bg-s3">
                <Icon name="user" size={14} className="text-t2" />
              </span>
            </button>
          </>
        ) : (
          <button
            className="ib ib-32 flex-none p-0 relative"
            aria-label={profileLabel}
            data-tip={t('shell.profileTip', { name: user.displayName, label: profileLabel })}
            onClick={() => navigate('/settings')}
          >
            <UpdateDot />
            <span className="flex items-center justify-center w-[26px] h-[26px] rounded-full bg-acc text-accink text-label-l font-semibold">
              {user.displayName.charAt(0).toUpperCase()}
            </span>
          </button>
        )}
      </div>
    </header>
  );
};
export default TabletTopbar;
