import React from 'react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../../components/ui/Segmented';
import { Switch } from '../../components/ui/Switch';
import { useNavigate } from 'react-router-dom';
import { Row } from './Row';
import { MusicFolders } from '../../components/library/MusicFolders';
import { useModeStore } from '../../store/modeContext';
import { useLocalLibrary } from '../../storage/local';
import { useSettings, updateSettings } from '../../storage/settings';
import { formatBytes } from '../../lib/format';
import { CAPS } from '../../lib/caps';
import Icon from '../../components/ui/Icon';

export const ConnectionSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const navigate = useNavigate();
  const { mode, setMode } = useModeStore();
  const local = useLocalLibrary();
  const settings = useSettings();

  const totalLocalBytes = local.folders.reduce((n, f) => n + f.bytes, 0);
  const totalLocalTracks = local.folders.filter((f) => f.included).reduce((n, f) => n + f.trackCount, 0);
  const totalFoldersCount = local.folders.length;

  return (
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
            <span className="text-h1 text-goldtx font-semibold">{totalLocalTracks.toLocaleString()}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-2 text-label-s text-t3 font-medium">
              <Icon name="folder" size={15} />
              <span>{t('connection.scannedFoldersLabel')}</span>
            </span>
            <span className="text-h1 text-goldtx font-semibold">{totalFoldersCount}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-2 text-label-s text-t3 font-medium">
              <Icon name="download" size={15} />
              <span>{t('connection.storageUsedLabel')}</span>
            </span>
            <span className="text-h1 text-goldtx font-semibold">{formatBytes(totalLocalBytes)}</span>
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
};
