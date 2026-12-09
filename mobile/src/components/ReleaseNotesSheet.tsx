import React from 'react';
import { View, ScrollView, Dimensions } from 'react-native';
import { Text } from './ui/Text';
import { Button } from './ui/Button';
import { Sheet } from './ui/Sheet';
import { parseReleaseNotes } from '../../../shared/releaseNotes';
import { formatDate } from '../lib/format';
import type { AppRelease } from '../data/types';
import { useTranslation } from 'react-i18next';

export const formatSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** What changed in a newer build (the release's notes), with its download or install. */
export const ReleaseNotesSheet = ({
  visible,
  release,
  action,
  onAction,
  onClose,
  title,
}: {
  visible: boolean;
  release: AppRelease;
  /** "What's new in Sonare 1.6.0" unless given. */
  title?: string;
  action?: string;
  onAction: () => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation(['settings', 'common']);
  const notes = parseReleaseNotes(release.notes);
  const date = new Date(release.uploadedAt);
  const meta = [
    Number.isNaN(date.getTime()) ? null : formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }),
    // The size is the download's, so only when the sheet offers it.
    action ? formatSize(release.sizeBytes) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View className="px-6 pb-6 gap-4">
        <View className="gap-1">
          <Text className="text-h2 font-semibold text-t1">
            {title ?? t('about.whatsNewIn', { version: release.version })}
          </Text>
          <Text className="text-bs text-t3">{meta}</Text>
        </View>
        <ScrollView
          style={{ maxHeight: Dimensions.get('window').height * 0.45 }}
          contentContainerStyle={{ gap: 10 }}
          accessibilityLabel={t('common:dialog.changes')}
        >
          {notes.length === 0 ? (
            <Text className="text-bm text-t3">{t('common:dialog.noNotes')}</Text>
          ) : (
            notes.map((block, i) =>
              block.kind === 'heading' ? (
                <Text key={i} className="text-tm font-semibold text-t1 pt-1">
                  {block.text}
                </Text>
              ) : block.kind === 'item' ? (
                <View key={i} className="flex-row gap-2.5">
                  <View className="w-1.5 h-1.5 rounded-full bg-acc mt-[9px]" />
                  <Text className="flex-1 text-bm text-t2">{block.text}</Text>
                </View>
              ) : (
                <Text key={i} className="text-bm text-t2">
                  {block.text}
                </Text>
              ),
            )
          )}
        </ScrollView>
        <View className="flex-row gap-2.5">
          <Button variant="outline" className="flex-1" onPress={onClose}>
            {action ? t('common:actions.later') : t('common:actions.close')}
          </Button>
          {action ? (
            <Button variant="accent" className="flex-1" onPress={onAction}>
              {action}
            </Button>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
};
