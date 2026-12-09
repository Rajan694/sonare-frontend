import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Button from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { resetPassword } from '../api/auth';
import { errorText } from '../i18n';

/** Opened from the emailed reset link: /reset-password?token=… */
const ResetPassword = () => {
  const navigate = useNavigate();
  const token = useSearchParams()[0].get('token') ?? '';
  const { t } = useTranslation('auth');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError(t('resetPassword.passwordsDontMatch'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(errorText(err, t('resetPassword.errorCouldNotReset')));
    } finally {
      setBusy(false);
    }
  };

  const goToSignIn = () => navigate('/signin', { replace: true, state: { mode: 'signin' } });

  return (
    <div className="flex items-center justify-center h-full p-8">
      <form onSubmit={submit} className="surf flex flex-col gap-4 p-8 w-full max-w-[400px]">
        <h1 className="text-h1 text-t1">{t('resetPassword.title')}</h1>
        {!token ? (
          <span className="text-body-m text-t2" role="alert">
            {t('resetPassword.incompleteLink')}
          </span>
        ) : done ? (
          <>
            <span className="text-body-m text-t2" role="status">
              {t('resetPassword.doneDescription')}
            </span>
            <Button type="button" variant="acc" onClick={goToSignIn}>
              {t('resetPassword.signIn')}
            </Button>
          </>
        ) : (
          <>
            <Field
              icon="settings"
              type="password"
              placeholder={t('resetPassword.newPasswordLabel')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-label={t('resetPassword.newPasswordLabel')}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <Field
              icon="settings"
              type="password"
              placeholder={t('resetPassword.repeatNewPasswordLabel')}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              aria-label={t('resetPassword.repeatNewPasswordLabel')}
              autoComplete="new-password"
              minLength={8}
              required
            />
            {error && (
              <span className="text-body-s text-red" role="alert">
                {error}
              </span>
            )}
            <Button type="submit" variant="acc" disabled={busy || !password || !confirm}>
              {busy ? t('resetPassword.changing') : t('resetPassword.changePassword')}
            </Button>
          </>
        )}
      </form>
    </div>
  );
};
export default ResetPassword;
