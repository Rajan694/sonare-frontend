import React, { useRef, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Text } from '../ui/Text';
import Icon from '../ui/Icon';
import { Sheet } from '../ui/Sheet';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import { SegmentedControl } from '../ui/Segmented';
import { api, ApiError } from '../../data/api';
import { useLibraryStore } from '../../store/library';
import { AI_PLAYLIST_SIZES, createAiPlaylist } from '../../../../shared/ai/aiPlaylist';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../i18n';
import { showErrorSnackbar } from '../../store/snackbar';
import { useThemeColors } from '../../theme';

type Step = { at: 'form'; error?: string } | { at: 'asking' } | { at: 'finding'; searched: number; total: number };

/** The shared flow (shared/ai/aiPlaylist.ts) with this app's calls. */
const makeAiPlaylist = (options: Parameters<typeof createAiPlaylist>[1]) =>
  createAiPlaylist(
    {
      draft: api.aiPlaylistDraft,
      search: api.songSearch,
      create: async (draft) => {
        const playlist = await useLibraryStore.getState().createPlaylist(draft.name);
        if (draft.description)
          await api
            .updatePlaylist(playlist.id, { description: draft.description })
            .catch((e) =>
              showErrorSnackbar(
                e,
                () => void api.updatePlaylist(playlist.id, { description: draft.description }).catch(() => {}),
              ),
            );
        return playlist;
      },
      addTracks: api.addToPlaylist,
    },
    options,
  );

/** "Create with AI" on the Playlists screen: describe a playlist, the AI picks the songs. */
export const AiPlaylistSheet = ({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  /** The new playlist, and whether its songs went in. */
  onCreated: (playlistId: string, songs: number | null) => void;
}) => {
  const { t } = useTranslation(['library', 'common']);
  const colors = useThemeColors();
  const [prompt, setPrompt] = useState('');
  const [size, setSize] = useState<number>(25);
  const [step, setStep] = useState<Step>({ at: 'form' });
  const controller = useRef<AbortController | null>(null);

  const text = prompt.trim();
  const busy = step.at !== 'form';

  const close = () => {
    controller.current?.abort();
    controller.current = null;
    setStep({ at: 'form' });
    onClose();
  };

  const create = async () => {
    if (text.length < 3 || busy) return;
    const mine = new AbortController();
    controller.current = mine;
    setStep({ at: 'asking' });
    try {
      const result = await makeAiPlaylist({
        prompt: text,
        count: size,
        signal: mine.signal,
        onProgress: (searched, total) => {
          if (!mine.signal.aborted) setStep({ at: 'finding', searched, total });
        },
      });
      if (mine.signal.aborted) return;
      if (result.kind === 'too-few') {
        setStep({ at: 'form', error: t('ai.tooFew') });
        return;
      }
      useLibraryStore
        .getState()
        .reloadPlaylists()
        .catch((e) =>
          showErrorSnackbar(
            e,
            () =>
              void useLibraryStore
                .getState()
                .reloadPlaylists()
                .catch(() => {}),
            t('error.couldNotLoadPlaylists'),
          ),
        );
      setPrompt('');
      close();
      onCreated(result.playlist.id, result.kind === 'created' ? result.songs : null);
    } catch (err) {
      if (mine.signal.aborted) return;
      const message =
        err instanceof ApiError && (err.code === 'RATE_LIMITED' || (err.code !== 'AI_UNAVAILABLE' && err.status < 500))
          ? errorText(err)
          : t('ai.busy');
      setStep({ at: 'form', error: message });
    }
  };

  return (
    <Sheet visible={visible} onClose={close}>
      <View className="px-6 pb-6 gap-4">
        <View className="gap-1">
          <View className="flex-row items-center gap-2">
            <Icon name="sparkles" size={18} color={colors.acc} />
            <Text className="text-t1 text-h2 font-medium">{t('ai.title')}</Text>
          </View>
          <Text className="text-t2 text-bs">{t('ai.desc')}</Text>
        </View>
        <Field
          placeholder={t('ai.placeholder')}
          value={prompt}
          onChangeText={setPrompt}
          maxLength={300}
          editable={!busy}
          autoFocus
          onSubmitEditing={create}
          returnKeyType="done"
          accessibilityLabel={t('ai.describe')}
        />
        <View className="gap-2">
          <Text className="text-t2 text-ll">{t('ai.songs')}</Text>
          <SegmentedControl
            options={AI_PLAYLIST_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
            value={String(size)}
            onChange={(v) => !busy && setSize(Number(v))}
          />
        </View>

        {step.at === 'form' && step.error ? (
          <Text className="text-red text-bs" accessibilityLiveRegion="polite">
            {step.error}
          </Text>
        ) : null}
        {busy ? (
          <View className="flex-row items-center gap-2" accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={colors.acc} />
            <Text className="text-t2 text-bs">
              {step.at === 'finding' ? t('ai.find', { searched: step.searched, total: step.total }) : t('ai.asking')}
            </Text>
          </View>
        ) : null}

        <View className="flex-row gap-3">
          <Button variant="outline" onPress={close} className="flex-1">
            {t('common:actions.cancel')}
          </Button>
          <Button variant="accent" onPress={create} disabled={busy || text.length < 3} className="flex-1">
            {t('common:dialog.create')}
          </Button>
        </View>
      </View>
    </Sheet>
  );
};
