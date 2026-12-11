import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Pressable } from 'react-native';
import { Text } from '../ui/Text';
import { Switch } from '../ui/Switch';
import { SegmentedControl } from '../ui/Segmented';
import Icon from '../ui/Icon';
import { cn } from '../../lib/cn';
import { presetGroupText } from '../../lib/spatialText';
import { useSpatialStore } from '../../store/spatial';
import { SpatialPresetCard } from './SpatialPresetCard';
import { Soundstage } from './Soundstage';
import { SpatialControls } from './SpatialControls';
import { SPATIAL_PRESET_GROUPS, type SpatialMode } from '../../../../shared/spatial';
import { useThemeColors, useHardShadows, useTokenRings } from '../../theme';

interface SpatialAudioSectionProps {
  variant?: 'default' | 'gold';
  className?: string;
}

export const SpatialAudioSection = ({ variant = 'default', className }: SpatialAudioSectionProps) => {
  const hard = useHardShadows();
  const { t } = useTranslation('player');
  const colors = useThemeColors();
  const tokenRings = useTokenRings();
  const enabled = useSpatialStore((s) => s.enabled);
  const mode = useSpatialStore((s) => s.mode);
  const preset = useSpatialStore((s) => s.preset);
  const custom = useSpatialStore((s) => s.custom);
  const bypass = useSpatialStore((s) => s.bypass);

  const { setEnabled, setMode, setPreset, setCustom, setBypass } = useSpatialStore.getState();

  // Compare is a momentary check: leaving the screen ends it, so nobody stays on the original.
  useEffect(() => () => useSpatialStore.getState().setBypass(false), []);

  return (
    <View className={cn('bg-s1 border border-ln rounded-xl p-4 gap-4', className)} style={hard.card}>
      {/* Header */}
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1 gap-1">
          <View className="flex-row items-center gap-2 flex-wrap">
            <Text className="text-ll font-semibold text-t1">{t('equalizer.spatial.titleShort')}</Text>
            {/* Renderer badge */}
            <View
              className={cn(
                'flex-row items-center gap-1 px-2 py-0.5 rounded-full border',
                enabled
                  ? variant === 'gold'
                    ? tokenRings
                      ? 'bg-goldbg border-goldbg2'
                      : 'bg-goldbg border-[rgba(255,194,77,0.3)]'
                    : tokenRings
                      ? 'bg-accbg border-accbg2'
                      : 'bg-accbg border-[rgba(0,226,138,0.3)]'
                  : 'bg-s3 border-ln',
              )}
            >
              <View
                className={cn(
                  'w-1.5 h-1.5 rounded-full',
                  enabled ? (variant === 'gold' ? 'bg-gold' : 'bg-acc') : 'bg-t3',
                )}
              />
              <Text
                className={cn(
                  'text-mono-s font-mono',
                  enabled ? (variant === 'gold' ? 'text-goldtx' : 'text-acc') : 'text-t3',
                )}
              >
                {t('equalizer.spatial.renderer.stereoStage')}
              </Text>
            </View>

            {/* Headphones badge */}
            <View className="flex-row items-center gap-1 px-2 py-0.5 rounded-full bg-s3 border border-ln">
              <Icon name="headphones" size={11} color={colors.t2} />
              <Text className="text-mono-s text-t3">{t('equalizer.spatial.headphones')}</Text>
            </View>
          </View>
          <Text className="text-bs text-t3">{t('equalizer.spatial.subtitleMobile')}</Text>
        </View>

        <View className="flex-row items-center gap-2.5">
          {enabled && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('equalizer.spatial.compareAria')}
              onPress={() => setBypass(!bypass)}
              className={cn('px-2.5 py-1 rounded-full border', bypass ? 'bg-goldbg border-gold' : 'bg-s3 border-ln')}
            >
              <Text className={cn('text-mono-s font-medium', bypass ? 'text-goldtx' : 'text-t2')}>
                {bypass ? t('equalizer.spatial.bypassed') : t('equalizer.spatial.compare')}
              </Text>
            </Pressable>
          )}

          <Switch
            value={enabled}
            onValueChange={setEnabled}
            accessibilityLabel={t('equalizer.spatial.enabledAria')}
            variant={variant}
          />
        </View>
      </View>

      {/* Mode Segmented Switcher */}
      <View className="gap-2">
        <SegmentedControl
          options={[
            { value: 'presets', label: t('equalizer.spatial.modes.presets') },
            { value: 'custom', label: t('equalizer.spatial.modes.customStage') },
          ]}
          value={mode}
          onChange={(val) => setMode(val as SpatialMode)}
          variant="default"
        />

        {enabled && bypass && (
          <Text className="text-bs text-amber-400 text-center font-medium">{t('equalizer.spatial.bypassedNote')}</Text>
        )}
      </View>

      {/* Mode Content */}
      <View className={cn(!enabled && 'opacity-50')}>
        {mode === 'presets' ? (
          <View className="gap-3" accessibilityRole="radiogroup" accessibilityLabel={t('equalizer.spatial.ariaPreset')}>
            {SPATIAL_PRESET_GROUPS.map((group) => {
              const text = presetGroupText(group.id);
              return (
                <View key={group.id} className="gap-1">
                  <View className="gap-0.5 mb-1.5">
                    <Text className="text-ll text-t2" accessibilityRole="header">
                      {text.label}
                    </Text>
                    {text.hint && <Text className="text-mono-s text-t3">{text.hint}</Text>}
                  </View>
                  {group.presets.map((id) => (
                    <SpatialPresetCard
                      key={id}
                      preset={id}
                      active={preset === id}
                      disabled={!enabled}
                      variant={variant}
                      onSelect={setPreset}
                    />
                  ))}
                </View>
              );
            })}
          </View>
        ) : (
          <View className="gap-4">
            <Soundstage custom={custom} disabled={!enabled} variant={variant} onChange={setCustom} />
            <SpatialControls custom={custom} disabled={!enabled} variant={variant} onChange={setCustom} />
          </View>
        )}
      </View>
    </View>
  );
};
