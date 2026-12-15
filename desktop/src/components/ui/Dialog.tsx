import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useOpenDialog, type OpenDialog } from '../../store/dialogs';
import { useMyPlaylists } from '../../api/hooks';
import { addTracksWithToast, createPlaylistNamed } from '../../api/newPlaylist';
import { transition } from '../../lib/motion';
import { cn } from '../../lib/cn';
import Button from './Button';
import { EmptyState } from './EmptyState';
import Icon from './Icon';
import { SkeletonRows } from './Skeleton';
import Artwork from '../music/Artwork';
import { Field } from './Field';
import { formatBytes, formatDate } from '../../lib/format';
import { parseReleaseNotes } from '../../../../shared/releaseNotes';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../i18n';
import { isTabKey } from '../../lib/keys';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusableIn = (panel: HTMLElement): HTMLElement[] => Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));

/** Tab never leaves the dialog, and focus that starts outside is brought back in. */
const useFocusTrap = (panelRef: React.RefObject<HTMLDivElement | null>) => {
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTabKey(e)) return;
      const items = focusableIn(panel);
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!(active instanceof Node) || !panel.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    // A body usually focuses its own control first; if none did, start at the top.
    if (!(document.activeElement instanceof Node) || !panel.contains(document.activeElement)) {
      focusableIn(panel)[0]?.focus();
    }
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [panelRef]);
};

/** Escape closes the dialog, without also reaching the shortcuts / menus underneath. */
const useEscapeKey = (onClose: () => void) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
};

interface DialogShellProps {
  role?: 'dialog' | 'alertdialog';
  labelledBy: string;
  /** The panel's width class, e.g. `max-w-[400px]`. */
  maxWidth?: string;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}

/**
 * The shared modal shell: scrim, animated panel, Escape, Tab trapped inside the panel, and
 * focus returned to the control that opened it. Mounted only while the dialog is open.
 */
export const DialogShell = ({
  role = 'dialog',
  labelledBy,
  maxWidth = 'max-w-[400px]',
  onClose,
  className,
  children,
}: DialogShellProps) => {
  const panelRef = useRef<HTMLDivElement>(null);
  // Captured during the first render, before a body moves focus into the panel.
  const opener = useRef<HTMLElement | null>(
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  useFocusTrap(panelRef);
  useEscapeKey(onClose);
  useEffect(() => {
    const el = opener.current;
    return () => {
      if (el?.isConnected) el.focus();
    };
  }, []);

  return (
    <motion.div
      className="fixed inset-0 z-[60] flex items-center justify-center px-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={transition.fast}
    >
      <div className="scrim" aria-hidden onPointerDown={onClose} />
      <motion.div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={cn(
          'relative w-full bg-s2 border border-ln2 rounded-xl shadow-e4 p-6 flex flex-col gap-5',
          maxWidth,
          className,
        )}
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 4, scale: 0.98 }}
        transition={transition.normal}
      >
        {children}
      </motion.div>
    </motion.div>
  );
};

/** Renders the dialog opened with promptDialog / confirmDialog (store/dialogs.ts). */
export const DialogHost = () => {
  const dialog = useOpenDialog();
  return (
    <AnimatePresence>
      {dialog && (
        <DialogShell
          key={dialog.id}
          role={dialog.kind === 'confirm' ? 'alertdialog' : 'dialog'}
          labelledBy={`dialog-${dialog.id}-title`}
          maxWidth={dialog.kind === 'releaseNotes' ? 'max-w-[520px]' : 'max-w-[400px]'}
          onClose={() => cancel(dialog)}
        >
          {dialog.kind === 'prompt' ? (
            <PromptBody dialog={dialog} />
          ) : dialog.kind === 'confirm' ? (
            <ConfirmBody dialog={dialog} />
          ) : dialog.kind === 'releaseNotes' ? (
            <ReleaseNotesBody dialog={dialog} />
          ) : (
            <AddToPlaylistBody dialog={dialog} />
          )}
        </DialogShell>
      )}
    </AnimatePresence>
  );
};

const cancel = (dialog: OpenDialog) => {
  if (dialog.kind === 'prompt') dialog.resolve(null);
  else if (dialog.kind === 'confirm' || dialog.kind === 'releaseNotes') dialog.resolve(false);
  else dialog.resolve();
};

const Heading = ({ id, title, description }: { id: string; title: string; description?: string }) => {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 id={id} className="text-title-l text-t1 font-semibold m-0">
        {title}
      </h2>
      {description && <p className="text-body-m text-t2 m-0">{description}</p>}
    </div>
  );
};

const PromptBody = ({ dialog }: { dialog: Extract<OpenDialog, { kind: 'prompt' }> }) => {
  const { t } = useTranslation('common');
  const { options } = dialog;
  const [value, setValue] = useState(options.initialValue ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = value.trim();
    if (!text || saving) return;
    if (options.submit) {
      setSaving(true);
      setError(null);
      const problem = await options.submit(text).catch((err: unknown) => errorText(err));
      setSaving(false);
      // Kept open with the text, so a failed save can be fixed or tried again.
      if (problem) {
        setError(problem);
        inputRef.current?.focus();
        return;
      }
    }
    dialog.resolve(value);
  };

  return (
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <Heading id={`dialog-${dialog.id}-title`} title={options.title} description={options.description} />
      <label className="flex flex-col gap-2">
        {options.label && <span className="text-label-m text-t2">{options.label}</span>}
        <Field
          ref={inputRef}
          square
          value={value}
          placeholder={options.placeholder}
          maxLength={options.maxLength ?? 100}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          aria-label={options.label ?? options.title}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `dialog-${dialog.id}-error` : undefined}
        />
        {error && (
          <span id={`dialog-${dialog.id}-error`} role="alert" className="text-body-s text-red">
            {error}
          </span>
        )}
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => dialog.resolve(null)}>
          {t('actions.cancel')}
        </Button>
        <Button type="submit" variant="acc" disabled={!value.trim() || saving}>
          {options.confirmLabel ?? t('actions.save')}
        </Button>
      </div>
    </form>
  );
};

const ConfirmBody = ({ dialog }: { dialog: Extract<OpenDialog, { kind: 'confirm' }> }) => {
  const { t } = useTranslation('common');
  const { options } = dialog;
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // A destructive one starts on Cancel, so an Enter or Space meant for something else can't delete.
  useEffect(() => {
    (options.danger ? cancelRef : confirmRef).current?.focus();
  }, [options.danger]);

  return (
    <>
      <Heading id={`dialog-${dialog.id}-title`} title={options.title} description={options.description} />
      <div className="flex justify-end gap-2">
        <Button ref={cancelRef} type="button" variant="ghost" onClick={() => dialog.resolve(false)}>
          {options.cancelLabel ?? t('actions.cancel')}
        </Button>
        <Button
          ref={confirmRef}
          type="button"
          variant={options.danger ? 'solid' : 'acc'}
          className={cn(options.danger && 'bg-red text-white border-transparent hover:bg-red hover:brightness-110')}
          onClick={() => dialog.resolve(true)}
        >
          {options.confirmLabel ?? t('actions.ok')}
        </Button>
      </div>
    </>
  );
};

const AddToPlaylistBody = ({ dialog }: { dialog: Extract<OpenDialog, { kind: 'addToPlaylist' }> }) => {
  const { t } = useTranslation();
  const { tracks } = dialog;
  const { data, loading } = useMyPlaylists();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const playlists = data?.items ?? [];
  const what = tracks.length === 1 ? tracks[0].title : t('count.songs', { count: tracks.length });

  const addTo = async (p: { id: string; name: string }) => {
    setBusy(true);
    const ok = await addTracksWithToast(p, tracks);
    setBusy(false);
    if (ok) dialog.resolve();
  };

  const createAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const created = await createPlaylistNamed(name.trim());
    setBusy(false);
    if (created) await addTo(created);
  };

  return (
    <>
      <Heading id={`dialog-${dialog.id}-title`} title={t('dialog.addToPlaylist')} description={what} />
      <form className="flex gap-2" onSubmit={createAndAdd}>
        <Field
          square
          icon="plus"
          className="grow min-w-0"
          value={name}
          placeholder={t('dialog.newPlaylistName')}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          aria-label={t('dialog.newPlaylistName')}
        />
        <Button type="submit" variant="acc" disabled={!name.trim() || busy}>
          {t('dialog.create')}
        </Button>
      </form>
      <div className="flex flex-col gap-0.5 max-h-[280px] overflow-auto -mx-2">
        {loading && playlists.length === 0 ? (
          <SkeletonRows count={3} className="px-2 py-2" />
        ) : playlists.length === 0 ? (
          <EmptyState icon="playlist" title={t('dialog.noPlaylists')} description={t('dialog.noPlaylistsYet')} />
        ) : (
          playlists.map((p, i) => (
            <button
              key={p.id}
              type="button"
              disabled={busy}
              onClick={() => void addTo(p)}
              className="flex items-center gap-3 px-2 py-1.5 rounded-sm bg-transparent border-0 cursor-pointer text-left hover:bg-s3 disabled:opacity-60"
            >
              <Artwork src={p.thumbnail} alt="" variant={`a${(i % 12) + 1}` as 'a1'} size={36} radius="xs" />
              <span className="flex flex-col min-w-0 grow">
                <span className="text-label-l text-t1 truncate">{p.name}</span>
                <span className="text-label-s text-t3">{t('count.songs', { count: p.trackCount ?? 0 })}</span>
              </span>
              <Icon name="plus" size={16} className="text-t3 flex-none" />
            </button>
          ))
        )}
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="ghost" onClick={() => dialog.resolve()}>
          {t('dialog.done')}
        </Button>
      </div>
    </>
  );
};

const ReleaseNotesBody = ({ dialog }: { dialog: Extract<OpenDialog, { kind: 'releaseNotes' }> }) => {
  const { t } = useTranslation();
  const { release } = dialog;
  const notes = parseReleaseNotes(release.notes);
  const actionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    actionRef.current?.focus();
  }, []);

  const date = new Date(release.uploadedAt);
  const meta = [
    Number.isNaN(date.getTime()) ? null : formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }),
    // The size is the download's, so only when the dialog offers it.
    dialog.action && release.sizeBytes ? formatBytes(release.sizeBytes) : null,
  ].filter(Boolean);

  return (
    <>
      <Heading
        id={`dialog-${dialog.id}-title`}
        title={dialog.title ?? `What's new in Sonare ${release.version}`}
        description={meta.join(' · ') || undefined}
      />
      <div className="flex flex-col gap-2 max-h-[360px] overflow-auto pr-1" aria-label={t('dialog.changes')}>
        {notes.length === 0 ? (
          <p className="text-body-m text-t3 m-0">{t('dialog.noNotes')}</p>
        ) : (
          notes.map((block, i) =>
            block.kind === 'heading' ? (
              <h3 key={i} className="text-label-l text-t1 font-semibold m-0 pt-1">
                {block.text}
              </h3>
            ) : block.kind === 'item' ? (
              <div key={i} className="flex gap-2.5 text-body-m text-t2">
                <span className="mt-[9px] w-1.5 h-1.5 rounded-full bg-acc flex-none" aria-hidden />
                <span>{block.text}</span>
              </div>
            ) : (
              <p key={i} className="text-body-m text-t2 m-0">
                {block.text}
              </p>
            ),
          )
        )}
      </div>
      <div className="flex justify-end gap-2">
        {dialog.action ? (
          <>
            <Button type="button" variant="ghost" onClick={() => dialog.resolve(false)}>
              {t('actions.later')}
            </Button>
            <Button ref={actionRef} type="button" variant="acc" onClick={() => dialog.resolve(true)}>
              {dialog.action}
            </Button>
          </>
        ) : (
          <Button ref={actionRef} type="button" variant="acc" onClick={() => dialog.resolve(false)}>
            {t('actions.close')}
          </Button>
        )}
      </div>
    </>
  );
};
