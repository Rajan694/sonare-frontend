import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../ui/Button';
import { Field } from '../ui/Field';
import { changePassword, deleteAccount, updateDisplayName } from '../../api/auth';
import { api } from '../../api/api';
import { dropPendingPlays } from '../../api/plays';
import { updateSyncStatus } from '../../api/sync';
import { clearRecentPlays } from '../../storage/recentPlays';
import { eraseRecentQueues } from '../../storage/recentQueues';
import { notifyHistoryCleared } from '../../api/hooks';
import { useAppDispatch } from '../../store';
import { setYouMayLike } from '../../store/aiSlice';
import { confirmDialog } from '../../store/dialogs';
import { showToast } from '../../store/toasts';
import type { User } from '../../types';
import { errorText } from '../../i18n';

const messageOf = (err: unknown, fallback: string) => errorText(err, fallback);

const Status = ({ error, done }: { error: string | null; done?: string | null }) =>
  error ? (
    <span className="text-body-s text-red" role="alert">
      {error}
    </span>
  ) : done ? (
    <span className="text-body-s text-acc" role="status">
      {done}
    </span>
  ) : null;

const Card = ({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) => (
  <div className="surf flex flex-col gap-3 p-5">
    <div className="flex flex-col gap-0.5">
      <span className="text-title-m text-t1">{title}</span>
      {description && <span className="text-body-s text-t3">{description}</span>}
    </div>
    {children}
  </div>
);

const NameCard = ({ user }: { user: User }) => {
  const { t } = useTranslation('settings');
  const [name, setName] = useState(user.displayName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const trimmed = name.trim();
  const changed = trimmed !== user.displayName;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed || !changed) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await updateDisplayName(trimmed);
      setDone(t('account.name.saved'));
    } catch (err) {
      setError(messageOf(err, t('account.name.couldNotSave')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t('account.name.title')} description={t('account.name.description')}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <Field
          icon="user"
          value={name}
          maxLength={100}
          onChange={(e) => {
            setName(e.target.value);
            setDone(null);
            setError(null);
          }}
          aria-label={t('account.name.aria')}
          autoComplete="name"
        />
        <Status error={error} done={done} />
        <Button type="submit" variant="solid" className="self-start" disabled={busy || !trimmed || !changed}>
          {busy ? t('account.name.saving') : t('account.name.save')}
        </Button>
      </form>
    </Card>
  );
};

const PasswordCard = () => {
  const { t } = useTranslation('settings');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setDone(null);
    if (next.length < 8) return setError(t('account.password.minLengthError'));
    if (confirm !== next) return setError(t('account.password.passwordsDontMatch'));
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setDone(t('account.password.changed'));
    } catch (err) {
      setError(messageOf(err, t('account.password.couldNotChange')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t('account.password.title')} description={t('account.password.description')}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <Field
          icon="settings"
          type="password"
          placeholder={t('account.password.currentPassword')}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          aria-label={t('account.password.currentPassword')}
          autoComplete="current-password"
          required
        />
        <Field
          icon="settings"
          type="password"
          placeholder={t('account.password.newPassword')}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          aria-label={t('account.password.newPasswordLabel')}
          autoComplete="new-password"
          required
        />
        <Field
          icon="settings"
          type="password"
          placeholder={t('account.password.repeatNewPassword')}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          aria-label={t('account.password.repeatNewPasswordLabel')}
          autoComplete="new-password"
          required
        />
        <Status error={error} done={done} />
        <Button type="submit" variant="solid" className="self-start" disabled={busy}>
          {busy ? t('account.password.changing') : t('account.password.change')}
        </Button>
      </form>
    </Card>
  );
};

const HistoryCard = ({ userId }: { userId: string }) => {
  const { t } = useTranslation('settings');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dispatch = useAppDispatch();

  const clear = async () => {
    setError(null);
    const ok = await confirmDialog({
      title: t('account.history.confirmTitle'),
      description: t('account.history.confirmDescription'),
      confirmLabel: t('account.history.confirmLabel'),
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      await api.clearHistory();
      clearRecentPlays();
      dropPendingPlays(userId);
      updateSyncStatus();
      dispatch(setYouMayLike(null));
      notifyHistoryCleared();
      showToast({ title: t('account.history.cleared'), icon: 'trash' });
    } catch (err) {
      setError(messageOf(err, t('account.history.couldNotClear')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t('account.history.title')} description={t('account.history.description')}>
      <div className="flex flex-col gap-3">
        <Status error={error} />
        <Button
          type="button"
          variant="out"
          icon="trash"
          className="self-start text-red"
          disabled={busy}
          onClick={clear}
        >
          {busy ? t('account.history.clearing') : t('account.history.clear')}
        </Button>
      </div>
    </Card>
  );
};

const DeleteCard = () => {
  const { t } = useTranslation('settings');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return setError(t('account.delete.errorPasswordRequired'));
    const ok = await confirmDialog({
      title: t('account.delete.confirmTitle'),
      description: t('account.delete.confirmDescription'),
      confirmLabel: t('account.delete.confirmLabel'),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
      eraseRecentQueues();
      showToast({ title: t('account.delete.deleted'), description: t('signOut.toastDescription'), icon: 'logout' });
    } catch (err) {
      setError(messageOf(err, t('account.delete.couldNotDelete')));
      setBusy(false);
    }
  };

  return (
    <Card title={t('account.delete.title')} description={t('account.delete.description')}>
      <form onSubmit={remove} className="flex flex-col gap-3">
        <Field
          icon="settings"
          type="password"
          placeholder={t('account.delete.passwordPlaceholder')}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError(null);
          }}
          aria-label={t('account.delete.passwordLabel')}
          autoComplete="current-password"
        />
        <Status error={error} />
        <Button type="submit" variant="out" icon="trash" className="self-start text-red" disabled={busy}>
          {busy ? t('account.delete.deleting') : t('account.delete.delete')}
        </Button>
      </form>
    </Card>
  );
};

/** Settings > Account for a signed-in user: name, password, play history, and deleting the account. */
export const AccountDetails = ({ user }: { user: User }) => (
  <>
    <NameCard user={user} />
    <PasswordCard />
    <HistoryCard userId={user.id} />
    <DeleteCard />
  </>
);
