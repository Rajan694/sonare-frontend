import { useEffect } from 'react';
import { cn } from '../../lib/cn';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { Switch } from '../ui/Switch';
import { Segmented } from '../ui/Segmented';
import {
  useSpatial,
  useSpatialBypass,
  useSpatialSupport,
  setSpatial,
  setSpatialCustom,
  setSpatialBypass,
} from '../../audio/spatial';
import { SpatialPresetCard } from './SpatialPresetCard';
import { Soundstage } from './Soundstage';
import { SpatialControls } from './SpatialControls';
import { SPATIAL_PRESET_GROUPS, type SpatialMode, type SpatialPresetId } from '../../../../shared/spatial';

interface SpatialAudioSectionProps {
  variant?: 'acc' | 'gold';
  className?: string;
}

export const SpatialAudioSection = ({ variant = 'acc', className }: SpatialAudioSectionProps) => {
  const spatial = useSpatial();
  const bypass = useSpatialBypass();
  const support = useSpatialSupport();
  const gold = variant === 'gold';
  const { t } = useTranslation('player');
  // Without Web Audio there is nothing to process with.
  const disabled = !spatial.enabled || support === 'none';

  // Compare is a momentary check: leaving the screen ends it, so nobody stays on the original.
  useEffect(() => () => setSpatialBypass(false), []);

  const handleModeChange = (modeId: string) => {
    setSpatial({ mode: modeId as SpatialMode });
  };

  const handlePresetSelect = (preset: SpatialPresetId) => {
    setSpatial({ preset });
  };

  const groupText = (id: 'stage' | 'background'): { label: string; hint?: string } => {
    switch (id) {
      case 'stage':
        return { label: t('equalizer.spatialPreset.stage') };
      case 'background':
        return {
          label: t('equalizer.spatialPreset.backgroundMusic'),
          hint: t('equalizer.spatialPreset.backgroundHint'),
        };
    }
  };

  const getRendererLabel = () => {
    switch (support) {
      case 'hrtf':
        return t('equalizer.spatial.renderer.hrtF');
      case 'headModel':
        return t('equalizer.spatial.renderer.headModel');
      case 'none':
        return t('equalizer.spatial.renderer.unavailable');
      default:
        return t('equalizer.spatial.renderer.startsOnPlay');
    }
  };

  return (
    <div className={cn('surf p-4 @sm:p-6 flex flex-col gap-6 w-full overflow-hidden', className)}>
      {/* Header */}
      <div className="flex flex-col @sm:flex-row @sm:items-center justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-title-m font-semibold text-t1">{t('equalizer.spatial.title')}</span>
            {/* Renderer indicator badge */}
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-mono-s border',
                support === 'hrtf'
                  ? gold
                    ? 'bg-goldbg text-goldtx border-gold/20'
                    : 'bg-accbg text-acc border-acc/20'
                  : 'bg-s3 text-t3 border-ln',
              )}
            >
              <span
                className={cn('w-1.5 h-1.5 rounded-full', support === 'hrtf' ? (gold ? 'bg-gold' : 'bg-acc') : 'bg-t4')}
              />
              {getRendererLabel()}
            </span>
            {/* Headphones recommendation badge */}
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-label-s text-t3 bg-s3 border border-ln">
              <Icon name="headphones" size={11} />
              <span>{t('equalizer.spatial.headphonesRecommended')}</span>
            </span>
          </div>
          <span className="text-body-s text-t3">{t('equalizer.spatial.subtitle')}</span>
        </div>

        {/* Master toggles: Compare (Bypass) and Master Enable */}
        <div className="flex items-center gap-3 self-end @sm:self-auto flex-none">
          {spatial.enabled && support !== 'none' && (
            <button
              type="button"
              aria-pressed={bypass}
              onClick={() => setSpatialBypass(!bypass)}
              className={cn('chip chip-sm h-8 transition-colors', bypass && 'chip-on')}
              title={t('equalizer.spatial.compareTitle')}
            >
              {bypass ? t('equalizer.spatial.hearingOriginal') : t('equalizer.spatial.compare')}
            </button>
          )}

          <label className="flex items-center gap-2 cursor-pointer select-none">
            <span className="text-label-m font-medium text-t2">{t('equalizer.spatial.enabled')}</span>
            <Switch
              variant={variant}
              checked={spatial.enabled}
              disabled={support === 'none'}
              onCheckedChange={(enabled) => setSpatial({ enabled })}
              aria-label={t('equalizer.spatial.toggleSpatial')}
            />
          </label>
        </div>
      </div>

      {/* Mode Segmented Switcher */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <Segmented
          layoutId="spatial-mode-seg"
          value={spatial.mode}
          onChange={handleModeChange}
          color={variant}
          options={[
            { id: 'presets', label: t('equalizer.spatial.modes.presets'), icon: 'music' },
            { id: 'custom', label: t('equalizer.spatial.modes.customSoundstage'), icon: 'compass' },
          ]}
        />

        {spatial.enabled && bypass && (
          <span className="text-label-s text-t2" aria-live="polite">
            {t('equalizer.spatial.playingOriginal')}
          </span>
        )}
      </div>

      {support === 'none' && <p className="text-body-s text-t3">{t('equalizer.spatial.webAudioUnavailable')}</p>}
      {support === 'headModel' && spatial.enabled && (
        <p className="text-body-s text-t3">{t('equalizer.spatial.headModelNote')}</p>
      )}

      {/* Mode Content */}
      {spatial.mode === 'presets' ? (
        <div role="radiogroup" aria-label={t('equalizer.spatial.ariaPreset')} className="flex flex-col gap-5">
          {SPATIAL_PRESET_GROUPS.map((group) => {
            const text = groupText(group.id);
            return (
              <div
                key={group.id}
                role="group"
                aria-labelledby={`spatial-group-${group.id}`}
                className="flex flex-col gap-2.5"
              >
                <div className="flex flex-col gap-0.5">
                  <span id={`spatial-group-${group.id}`} className="text-label-m font-medium text-t2">
                    {text.label}
                  </span>
                  {text.hint && <span className="text-label-s text-t3">{text.hint}</span>}
                </div>
                <div className="grid grid-cols-1 @md:grid-cols-3 gap-3.5">
                  {group.presets.map((preset) => (
                    <SpatialPresetCard
                      key={preset}
                      preset={preset}
                      active={spatial.preset === preset}
                      disabled={disabled}
                      variant={variant}
                      onSelect={handlePresetSelect}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 @2xl:grid-cols-[280px_minmax(0,1fr)] gap-6 items-start">
          <Soundstage custom={spatial.custom} disabled={disabled} variant={variant} onChange={setSpatialCustom} />
          <SpatialControls custom={spatial.custom} disabled={disabled} variant={variant} onChange={setSpatialCustom} />
        </div>
      )}
    </div>
  );
};
