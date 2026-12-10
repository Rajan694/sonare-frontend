import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Select } from '../../components/ui/Select';
import { Link } from 'react-router-dom';
import Icon from '../../components/ui/Icon';
import Button from '../../components/ui/Button';
import { Row, chevron } from './Row';
import { useDownloadLocation } from './useDownloadLocation';
import { useSettings, updateSettings, type AudioQuality, type DownloadFormat } from '../../storage/settings';
import { canPickWebFolder, chooseLocation, resetLocation } from '../../storage/downloadTargets';
import { useDownloads } from '../../storage/downloads';
import { errorText } from '../../i18n';
import { showToast } from '../../store/toasts';
import { CAPS } from '../../lib/caps';

type SettingsT = TFunction<['settings', 'common']>;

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

export const DownloadsSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const settings = useSettings();
  const { items: downloadItems, activeCount } = useDownloads();
  const location = useDownloadLocation();

  const doneCount = downloadItems.filter((d) => d.status === 'done').length;
  const canChangeLocation = CAPS.offlineDownloads || canPickWebFolder;
  const locationDesc =
    location.kind === 'browser'
      ? canPickWebFolder
        ? t('downloads.browserDownloadsDefault')
        : t('downloads.browserDownloadsOnly')
      : location.label;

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

  return (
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
};
