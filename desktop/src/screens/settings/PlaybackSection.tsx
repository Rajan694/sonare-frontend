import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Select } from '../../components/ui/Select';
import { Switch } from '../../components/ui/Switch';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import { Row } from './Row';
import { showToast } from '../../store/toasts';
import { useSettings, updateSettings, type AudioQuality } from '../../storage/settings';
import { useDevicePrefs, updateDevicePrefs } from '../../storage/devicePrefs';
import { SEEK_STEPS, type SeekStep } from '../../../../shared/player/seek';
import { CAPS } from '../../lib/caps';
import { isInAppYoutubeAllowed } from '../../youtube/inApp';
import { MAX_STREAM_CACHE_BYTES, streamCache } from '../../youtube/streamCache';
import { MAX_SONG_CACHE_BYTES, songCache } from '../../audio/songCache';
import { formatBytes } from '../../lib/format';

type SettingsT = TFunction<['settings', 'common']>;

const getQualities = (t: SettingsT): { id: AudioQuality; label: string }[] => [
  { id: 'low', label: t('qualities.low') },
  { id: 'normal', label: t('qualities.normal') },
  { id: 'high', label: t('qualities.high') },
];

const seekStepLabel = (step: SeekStep, t: SettingsT): string =>
  step === 0 ? t('seekSteps.off') : t('seekSteps.seconds', { step });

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

export const PlaybackSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const settings = useSettings();
  const devicePrefs = useDevicePrefs();

  return (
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
};
