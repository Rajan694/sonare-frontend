import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../ui/Button';
import { Field } from '../ui/Field';
import { resendVerification, verifyEmailCode } from '../../api/auth';
import { showToast } from '../../store/toasts';
import { errorText } from '../../i18n';

/**
 * The 6-digit code from the verification email, typed in here, and a way to send a new one.
 * The email's link does the same from a browser; the code works in any app.
 */
export const VerifyEmailCode = ({ email, onVerified }: { email: string; onVerified?: () => void }) => {
  const { t } = useTranslation('auth');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'verify' | 'send' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const digits = code.replace(/\D/g, '');

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('verify');
    setError(null);
    try {
      await verifyEmailCode(digits);
      showToast({ title: t('verifyEmailCode.verified'), description: email, icon: 'check', variant: 'acc' });
      onVerified?.();
    } catch (err) {
      setError(errorText(err, t('verifyEmailCode.error')));
    } finally {
      setBusy(null);
    }
  };

  const sendNew = async () => {
    setBusy('send');
    setError(null);
    try {
      await resendVerification();
      setCode('');
      setSent(true);
    } catch (err) {
      setError(errorText(err, t('verifyEmailCode.errorCouldNotSendEmail')));
    } finally {
      setBusy(null);
    }
  };

  return (
    <form onSubmit={verify} className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Field
          icon="check"
          className="grow min-w-0"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/[^\d\s]/g, '').slice(0, 7));
            setError(null);
          }}
          placeholder={t('verifyEmailCode.codeLabel')}
          aria-label={t('verifyEmailCode.codeAriaLabel')}
          inputMode="numeric"
          autoComplete="one-time-code"
        />
        <Button type="submit" variant="acc" disabled={digits.length !== 6 || busy !== null}>
          {busy === 'verify' ? t('verifyEmailCode.verifying') : t('verifyEmailCode.verify')}
        </Button>
      </div>
      {error && (
        <span className="text-body-s text-red" role="alert">
          {error}
        </span>
      )}
      {sent && !error && (
        <span className="text-body-s text-t2" role="status">
          {t('verifyEmailCode.codeSent', { email })}
        </span>
      )}
      <button
        type="button"
        className="self-start text-body-s text-t3 bg-transparent border-0 p-0 cursor-pointer hover:text-t1 disabled:opacity-50"
        onClick={() => void sendNew()}
        disabled={busy !== null}
      >
        {busy === 'send' ? t('verifyEmailCode.sending') : t('verifyEmailCode.sendNewCode')}
      </button>
    </form>
  );
};
