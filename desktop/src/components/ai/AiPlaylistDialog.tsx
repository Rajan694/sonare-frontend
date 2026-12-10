import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/api';
import { showToast } from '../../store/toasts';
import { DialogShell } from '../ui/Dialog';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { Field } from '../ui/Field';
import { Segmented } from '../ui/Segmented';
import { AI_PLAYLIST_SIZES, createAiPlaylist } from './aiPlaylist';
import { errorText } from '../../i18n';

type Step = { at: 'form'; error?: string } | { at: 'asking' } | { at: 'finding'; searched: number; total: number };

/** "Create with AI" on the Playlists screen: describe a playlist, the AI picks the songs. */
export const AiPlaylistDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const navigate = useNavigate();
  const { t } = useTranslation(['library', 'common']);
  const [prompt, setPrompt] = useState('');
  const [size, setSize] = useState<number>(25);
  const [step, setStep] = useState<Step>({ at: 'form' });
  const controller = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = () => {
    controller.current?.abort();
    controller.current = null;
    setStep({ at: 'form' });
    onClose();
  };
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const text = prompt.trim();
  const busy = step.at !== 'form';

  const create = async () => {
    if (text.length < 3 || busy) return;
    const mine = new AbortController();
    controller.current = mine;
    setStep({ at: 'asking' });
    try {
      const result = await createAiPlaylist({
        prompt: text,
        count: size,
        signal: mine.signal,
        onProgress: (searched, total) => !mine.signal.aborted && setStep({ at: 'finding', searched, total }),
      });
      if (mine.signal.aborted) return;
      if (result.kind === 'too-few') {
        setStep({ at: 'form', error: t('ai.tooFew') });
        return;
      }
      setPrompt('');
      close();
      navigate(`/playlist/${result.playlist.id}`);
      showToast(
        result.kind === 'created'
          ? {
              title: t('ai.created', { name: result.playlist.name }),
              description: t('common:count.songs', { count: result.songs }),
              icon: 'playlist',
              variant: 'acc',
            }
          : { title: t('ai.songsNotAdded'), icon: 'info' },
      );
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
    <AnimatePresence>
      {open && (
        <DialogShell onClose={close} labelledBy="ai-playlist-title" maxWidth="max-w-[440px]">
          <div className="flex flex-col gap-1.5">
            <h2
              id="ai-playlist-title"
              className="inline-flex items-center gap-2 text-title-l text-t1 font-semibold m-0"
            >
              <Icon name="sparkles" size={18} className="text-acc" />
              {t('ai.title')}
            </h2>
            <p className="text-body-m text-t2 m-0">{t('ai.desc')}</p>
          </div>

          <label className="flex flex-col gap-2">
            <span className="text-label-m text-t2">{t('ai.describe')}</span>
            <Field
              ref={inputRef}
              square
              value={prompt}
              placeholder={t('ai.placeholder')}
              maxLength={300}
              disabled={busy}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void create()}
            />
          </label>

          <div className="flex items-center justify-between gap-3">
            <span className="text-label-m text-t2">{t('ai.songs')}</span>
            <Segmented
              options={AI_PLAYLIST_SIZES.map((n) => ({ id: String(n), label: String(n) }))}
              value={String(size)}
              onChange={(id) => !busy && setSize(Number(id))}
            />
          </div>

          {step.at === 'form' && step.error && (
            <p className="text-body-s text-red m-0" role="alert">
              {step.error}
            </p>
          )}
          {busy && (
            <p className="inline-flex items-center gap-2 text-body-s text-t2 m-0" role="status">
              <Icon name="sync" size={14} className="animate-spin" />
              {step.at === 'finding' ? t('ai.find', { searched: step.searched, total: step.total }) : t('ai.asking')}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" variant="acc" disabled={busy || text.length < 3} onClick={() => void create()}>
              {t('common:dialog.create')}
            </Button>
          </div>
        </DialogShell>
      )}
    </AnimatePresence>
  );
};
