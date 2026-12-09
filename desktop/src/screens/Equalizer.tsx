import React from 'react';
import { useTranslation } from 'react-i18next';
import { useModeStore } from '../store/modeContext';
import Icon from '../components/ui/Icon';
import { Switch } from '../components/ui/Switch';
import { Slider } from '../components/ui/Slider';
import { Select } from '../components/ui/Select';
import { cn } from '../lib/cn';
import {
  useDsp,
  setDsp,
  setBandGain,
  applyPreset,
  commitPreset,
  EQ_LABELS,
  EQ_PRESETS,
  EQ_MIN_DB,
  EQ_MAX_DB,
  CUSTOM_PRESET,
} from '../audio/dsp';
import { useSettings, updateSettings } from '../storage/settings';
import { SpatialAudioSection } from '../components/spatial/SpatialAudioSection';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const formatDb = (db: number) => {
  return `${db > 0 ? '+' : ''}${db % 1 === 0 ? db : db.toFixed(1)}`;
};

/** Crossfade length in half seconds: "6 s", "6.5 s". */
const formatSeconds = (ms: number) => `${ms % 1000 ? (ms / 1000).toFixed(1) : ms / 1000} s`;

const Equalizer = () => {
  const { mode } = useModeStore();
  const isOffline = mode === 'offline';
  const dsp = useDsp();
  const settings = useSettings();
  const variant = isOffline ? 'gold' : 'acc';
  const { t } = useTranslation('player');

  const presetLabel = (name: string): string => {
    switch (name) {
      case 'Flat':
        return t('equalizer.presets.flat');
      case 'Sonare':
        return t('equalizer.presets.sonare');
      case 'Bass':
        return t('equalizer.presets.bass');
      case 'Vocal':
        return t('equalizer.presets.vocal');
      case 'Acoustic':
        return t('equalizer.presets.acoustic');
      case 'Late night':
        return t('equalizer.presets.lateNight');
      default:
        return name;
    }
  };

  return (
    <div className="@container flex flex-col p-5 @sm:p-8 @3xl:p-10 pb-12 gap-6 min-h-full shrink-0 w-full max-w-[1280px] mx-auto select-none">
      {/* Header with Title and EQ Bypass Switch */}
      <div className="flex items-center justify-between gap-4 flex-none shrink-0">
        <div className="flex flex-col gap-1">
          <h1 className="phone-shell-hide text-h2 @sm:text-display-m font-bold text-t1 tracking-tight">
            {t('equalizer.audio')}
          </h1>
          <span className="text-body-s @sm:text-body-m text-t2">{t('equalizer.subtitle')}</span>
        </div>
        <label className="flex items-center gap-3 cursor-pointer flex-none">
          <span className="text-label-m @sm:text-title-m font-medium text-t2">{t('equalizer.equalizer')}</span>
          <Switch
            variant={variant}
            checked={dsp.enabled}
            onCheckedChange={(enabled) => setDsp({ enabled })}
            aria-label={t('equalizer.toggleEqualizer')}
          />
        </label>
      </div>

      {/* Preset Chips Row */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none flex-nowrap w-full flex-none shrink-0 min-h-9">
        {Object.keys(EQ_PRESETS).map((name) => (
          <button
            key={name}
            type="button"
            className={cn(
              'chip chip-sm flex-none shrink-0 h-8 transition-colors whitespace-nowrap inline-flex items-center',
              dsp.preset === name && 'chip-on',
            )}
            disabled={!dsp.enabled}
            onClick={() => applyPreset(name)}
          >
            {presetLabel(name)}
          </button>
        ))}
        {dsp.preset === CUSTOM_PRESET && (
          <span
            className="chip chip-sm chip-on flex-none shrink-0 h-8 whitespace-nowrap inline-flex items-center"
            aria-live="polite"
          >
            {t('equalizer.presets.custom')}
          </span>
        )}
      </div>

      {/* Main Grid: EQ card (left) + Settings Toggles (right) */}
      <div className="grid grid-cols-1 @4xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-6 items-start shrink-0">
        {/* Left Column: Graphic EQ + Bass Boost & Virtualizer */}
        <div className="surf p-4 @sm:p-6 flex flex-col gap-6 w-full overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-title-m font-semibold text-t1">{t('equalizer.bandGraphic')}</span>
            <span className="text-mono-s text-t3">{t('equalizer.range')}</span>
          </div>

          {/* Vertical EQ Sliders */}
          <div
            className={cn(
              'flex items-end justify-between px-0 @sm:px-2 py-2 transition-opacity duration-200 gap-1 @sm:gap-2 w-full',
              !dsp.enabled && 'opacity-40 pointer-events-none',
            )}
          >
            {EQ_LABELS.map((band, i) => (
              <div key={band} className="flex flex-col items-center gap-2.5 min-w-0 flex-1 max-w-[48px]">
                <Slider
                  vertical
                  bipolar
                  min={EQ_MIN_DB}
                  max={EQ_MAX_DB}
                  step={0.5}
                  value={dsp.gains[i]}
                  resetValue={0}
                  label={formatDb(dsp.gains[i])}
                  ariaLabel={t('equalizer.hzGain', { band })}
                  disabled={!dsp.enabled}
                  onChange={(v) => setBandGain(i, v)}
                  onCommit={commitPreset}
                />
                <span className="text-caption @sm:text-label-s font-medium text-t3 truncate text-center w-full">
                  {band}
                </span>
              </div>
            ))}
          </div>

          <span className="text-caption text-t4 text-center">{t('equalizer.dragFader')}</span>

          <hr className="hr border-ln" />

          {/* Bass Boost & Virtualizer bottom sliders */}
          <div className="grid grid-cols-1 @md:grid-cols-2 gap-6 pt-1">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-label-m font-medium text-t2">{t('equalizer.bassBoost')}</span>
                <span className="text-mono-s text-t1">{Math.round(dsp.bassBoost)}%</span>
              </div>
              <Slider
                value={dsp.bassBoost}
                variant={variant}
                ariaLabel={t('equalizer.bassBoost')}
                disabled={!dsp.enabled}
                onChange={(bassBoost) => setDsp({ bassBoost })}
                className="w-full"
              />
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-label-m font-medium text-t2">{t('equalizer.virtualizer')}</span>
                <span className="text-mono-s text-t1">{Math.round(dsp.virtualizer)}%</span>
              </div>
              <Slider
                value={dsp.virtualizer}
                variant={variant}
                ariaLabel={t('equalizer.virtualizer')}
                disabled={!dsp.enabled}
                onChange={(virtualizer) => setDsp({ virtualizer })}
                className="w-full"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Audio Options */}
        <div className="flex flex-col gap-5 w-full">
          {/* Toggles list */}
          <div className="surf flex flex-col divide-y divide-ln">
            <label className="lrow cursor-pointer flex items-center justify-between p-4">
              <span className="icobox">
                <Icon name="sync" size={16} />
              </span>
              <span className="flex flex-col grow min-w-0 pr-2">
                <span className="text-body-m font-medium text-t1 truncate">{t('equalizer.crossfade')}</span>
                <span className="text-body-s text-t3 truncate">
                  {t('equalizer.crossfadeBetweenTracks', { seconds: formatSeconds(dsp.crossfadeMs) })}
                </span>
              </span>
              <Switch
                variant={variant}
                checked={dsp.crossfade}
                onCheckedChange={(crossfade) => setDsp({ crossfade })}
                aria-label={t('equalizer.toggleCrossfade')}
              />
            </label>

            {dsp.crossfade && (
              <div className="flex flex-col gap-2 p-4 bg-surf-sub/40">
                <div className="flex items-center justify-between">
                  <span className="text-label-m font-medium text-t2">{t('equalizer.crossfadeLength')}</span>
                  <span className="text-mono-s text-t1">{formatSeconds(dsp.crossfadeMs)}</span>
                </div>
                <Slider
                  min={1000}
                  max={12000}
                  step={500}
                  value={dsp.crossfadeMs}
                  variant={variant}
                  ariaLabel={t('equalizer.crossfadeLength')}
                  onChange={(crossfadeMs) => setDsp({ crossfadeMs })}
                  className="w-full"
                />
              </div>
            )}

            <label className="lrow cursor-pointer flex items-center justify-between p-4">
              <span className="icobox">
                <Icon name="music" size={16} />
              </span>
              <span className="flex flex-col grow min-w-0 pr-2">
                <span className="text-body-m font-medium text-t1 truncate">{t('equalizer.gapless')}</span>
                <span className="text-body-s text-t3 truncate">
                  {dsp.crossfade ? t('equalizer.gaplessCrossfade') : t('equalizer.gaplessSeamless')}
                </span>
              </span>
              <Switch
                variant={variant}
                checked={settings.gapless}
                onCheckedChange={(gapless) => updateSettings({ gapless })}
                aria-label={t('equalizer.toggleGapless')}
              />
            </label>

            <label className="lrow cursor-pointer flex items-center justify-between p-4">
              <span className="icobox">
                <Icon name="sliders" size={16} />
              </span>
              <span className="flex flex-col grow min-w-0 pr-2">
                <span className="text-body-m font-medium text-t1 truncate">{t('equalizer.fadePlayPause')}</span>
                <span className="text-body-s text-t3 truncate">{t('equalizer.fadeDescription')}</span>
              </span>
              <Switch
                variant={variant}
                checked={dsp.fades}
                onCheckedChange={(fades) => setDsp({ fades })}
                aria-label={t('equalizer.toggleFade')}
              />
            </label>

            <label className="lrow cursor-pointer flex items-center justify-between p-4">
              <span className="icobox">
                <Icon name="volume" size={16} />
              </span>
              <span className="flex flex-col grow min-w-0 pr-2">
                <span className="text-body-m font-medium text-t1 truncate">{t('equalizer.volumeNormalization')}</span>
                <span className="text-body-s text-t3 truncate">{t('equalizer.normalizationDescription')}</span>
              </span>
              <Switch
                variant={variant}
                checked={settings.normalization}
                onCheckedChange={(normalization) => updateSettings({ normalization })}
                aria-label={t('equalizer.toggleNormalization')}
              />
            </label>

            <div className="lrow flex items-center justify-between p-4">
              <span className="icobox">
                <Icon name="play" size={16} />
              </span>
              <span className="flex flex-col grow min-w-0 pr-2">
                <span className="text-body-m font-medium text-t1 truncate">{t('equalizer.playbackSpeed')}</span>
                <span className="text-body-s text-t3 truncate">{t('equalizer.pitchPreserved')}</span>
              </span>
              <Select
                size="sm"
                align="end"
                ariaLabel={t('equalizer.playbackSpeed')}
                value={dsp.speed}
                options={SPEEDS.map((s) => ({ value: s, label: t('equalizer.speedLabel', { s }) }))}
                onChange={(speed) => setDsp({ speed })}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Spatial Audio & Soundstage Section */}
      <SpatialAudioSection variant={variant} className="shrink-0" />
    </div>
  );
};
export default Equalizer;
