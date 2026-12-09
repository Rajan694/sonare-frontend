import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../ui/Button';
import { Field } from '../ui/Field';
import { AuthRequestError, requestPasswordReset, resetPassword, verifyResetCode } from '../../api/auth';
import { errorText } from '../../i18n';

type Step = 'email' | 'code' | 'password';

const messageOf = (err: unknown, fallback: string) => errorText(err, fallback);

const linkClass = 'text-body-s bg-transparent border-0 cursor-pointer p-0';

/**
 * Forgot password, all in the app: the email gets a 6-digit code, the code is checked here, and
 * then the new password is set. `onDone` gets the email back so sign-in can be filled in.
 */
export const ForgotPassword = ({ initialEmail, onDone }: { initialEmail: string; onDone: (email: string) => void }) => {
  const { t } = useTranslation('auth');
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState<'send' | 'verify' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const address = email.trim().toLowerCase();
  const digits = code.replace(/\D/g, '');

  const sendCode = async (again = false) => {
    setBusy('send');
    setError(null);
    try {
      await requestPasswordReset(address);
      setCode('');
      setResent(again);
      setStep('code');
    } catch (err) {
      setError(messageOf(err, t('forgotPassword.errorCouldNotSendEmail')));
    } finally {
      setBusy(null);
    }
  };

  const verify = async () => {
    setBusy('verify');
    setError(null);
    try {
      setResetToken(await verifyResetCode(address, digits));
      setStep('password');
    } catch (err) {
      setError(messageOf(err, t('forgotPassword.errorCouldNotCheckCode')));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (password.length < 8) return setError(t('forgotPassword.minLengthError'));
    if (confirm !== password) return setError(t('resetPassword.passwordsDontMatch'));
    setBusy('save');
    setError(null);
    try {
      await resetPassword(resetToken, password);
      onDone(address);
    } catch (err) {
      if (err instanceof AuthRequestError && err.code === 'INVALID_TOKEN') {
        // The 15 minutes after the code ran out: start again with a new code.
        setStep('email');
        setError(t('forgotPassword.errorTokenExpired'));
      } else {
        setError(messageOf(err, t('forgotPassword.errorCouldNotSetPassword')));
      }
    } finally {
      setBusy(null);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (step === 'email') void sendCode();
    else if (step === 'code') void verify();
    else void save();
  };

  const errorText = error && (
    <span className="text-body-s text-red" role="alert">
      {error}
    </span>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {step === 'email' && (
        <>
          <Field
            icon="info"
            type="email"
            placeholder={t('forgotPassword.emailLabel')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label={t('forgotPassword.emailLabel')}
            autoComplete="email"
            required
          />
          {errorText}
          <Button type="submit" variant="acc" disabled={busy !== null || !address}>
            {busy === 'send' ? t('forgotPassword.sending') : t('forgotPassword.sendCode')}
          </Button>
        </>
      )}
      {step === 'code' && (
        <>
          <span className="text-body-m text-t2" role="status">
            {resent
              ? t('forgotPassword.codeResent', { email: address })
              : t('forgotPassword.codeSent', { email: address })}
          </span>
          <Field
            icon="check"
            placeholder={t('forgotPassword.codeLabel')}
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/[^\d\s]/g, '').slice(0, 7));
              setError(null);
            }}
            aria-label={t('forgotPassword.codeAriaLabel')}
          />
          {errorText}
          <Button type="submit" variant="acc" disabled={busy !== null || digits.length !== 6}>
            {busy === 'verify' ? t('forgotPassword.checking') : t('forgotPassword.checkCode')}
          </Button>
          <span className="flex justify-between">
            <button
              type="button"
              className={`${linkClass} text-acc`}
              disabled={busy !== null}
              onClick={() => void sendCode(true)}
            >
              {busy === 'send' ? t('forgotPassword.sendingNewCode') : t('forgotPassword.sendNewCode')}
            </button>
            <button
              type="button"
              className={`${linkClass} text-t3 hover:text-t1`}
              onClick={() => {
                setStep('email');
                setError(null);
              }}
            >
              {t('forgotPassword.useAnotherEmail')}
            </button>
          </span>
        </>
      )}
      {step === 'password' && (
        <>
          <span className="text-body-m text-t2">{t('forgotPassword.newPasswordFor', { email: address })}</span>
          <Field
            icon="settings"
            type="password"
            placeholder={t('forgotPassword.newPasswordPlaceholder')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-label={t('resetPassword.newPasswordLabel')}
            autoComplete="new-password"
            required
          />
          <Field
            icon="settings"
            type="password"
            placeholder={t('forgotPassword.repeatNewPasswordPlaceholder')}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            aria-label={t('resetPassword.repeatNewPasswordLabel')}
            autoComplete="new-password"
            required
          />
          {errorText}
          <Button type="submit" variant="acc" disabled={busy !== null}>
            {busy === 'save' ? t('forgotPassword.saving') : t('forgotPassword.setNewPassword')}
          </Button>
        </>
      )}
    </form>
  );
};
