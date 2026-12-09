import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import Button from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { signIn, signUp } from '../api/auth';
import { getSettings } from '../storage/settings';
import { clearPendingAction, takePendingAction } from '../api/accountGate';
import { showToast } from '../store/toasts';
import { VerifyEmailCode } from '../components/account/VerifyEmailCode';
import { ForgotPassword } from '../components/account/ForgotPassword';

type Mode = 'signin' | 'signup' | 'forgot';

/**
 * Sign in, create an account, or set a new password with an emailed code. Reached from Settings / the
 * top bar, or from the account gate when a guest tries something that saves to an account —
 * then `reason` says why, and what they were doing finishes once they're in. Uses the existing
 * surface / field / button primitives only; the design system has no login screen yet.
 */
/** A field's name above it, still there while typing (a placeholder alone disappears). */
const FieldLabel = ({ id, label, children }: { id: string; label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-1.5">
    <label htmlFor={id} className="text-label-m text-t2">
      {label}
    </label>
    {children}
  </div>
);

const SignIn = () => {
  const navigate = useNavigate();
  const state = useLocation().state as { reason?: string; mode?: 'signin' | 'signup' } | null;
  const { t } = useTranslation('auth');
  const [mode, setMode] = useState<Mode>(state?.mode === 'signup' ? 'signup' : 'signin');
  const succeeded = useRef(false);

  // Leaving without signing in abandons the guest's pending action.
  useEffect(
    () => () => {
      if (!succeeded.current) clearPendingAction();
    },
    [],
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Said after a forgotten password was replaced.
  const [notice, setNotice] = useState<string | null>(null);
  // A new account's email gets a code; it can be typed here before carrying on.
  const [verifying, setVerifying] = useState<string | null>(null);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user =
        mode === 'signup'
          ? await signUp(email.trim(), password, name.trim() || email.split('@')[0], getSettings().language)
          : await signIn(email.trim(), password);
      succeeded.current = true;
      showToast({ title: t('signIn.welcome', { name: user.displayName }), icon: 'check', variant: 'acc' });
      if (mode === 'signup' && user.emailVerified === false) setVerifying(user.email);
      else await carryOn();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('signIn.errorCouldNotSignIn'));
    } finally {
      setBusy(false);
    }
  };

  // Back to where they were (a direct visit has nowhere to go back to), then finish
  // whatever they tried as a guest — the like, the new playlist.
  const carryOn = async () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/home', { replace: true });
    await takePendingAction()?.();
  };

  if (verifying) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="surf flex flex-col gap-4 p-8 w-full max-w-[400px]">
          <div className="flex flex-col gap-1">
            <h1 className="text-h1 text-t1">{t('verifyEmailCode.title')}</h1>
            <span className="text-body-m text-t2">{t('verifyEmailCode.subtitle', { email: verifying })}</span>
          </div>
          <VerifyEmailCode email={verifying} onVerified={() => void carryOn()} />
          <Button variant="ghost" onClick={() => void carryOn()}>
            {t('verifyEmailCode.skipForNow')}
          </Button>
        </div>
      </div>
    );
  }

  const subtitle = mode === 'forgot' ? t('forgotPassword.subtitle') : (state?.reason ?? t('signIn.subtitle'));

  if (mode === 'forgot') {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="surf flex flex-col gap-4 p-8 w-full max-w-[400px]">
          <div className="flex flex-col gap-1">
            <h1 className="text-h1 text-t1">{t('forgotPassword.title')}</h1>
            <span className="text-body-m text-t2">{subtitle}</span>
          </div>
          <ForgotPassword
            initialEmail={email}
            onDone={(address) => {
              setEmail(address);
              setPassword('');
              switchMode('signin');
              setNotice(t('forgotPassword.passwordChanged'));
            }}
          />
          <button
            type="button"
            className="text-body-s text-t3 bg-transparent border-0 cursor-pointer hover:text-t1"
            onClick={() => switchMode('signin')}
          >
            {t('forgotPassword.backToSignIn')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center h-full p-8">
      <form onSubmit={submit} className="surf flex flex-col gap-4 p-8 w-full max-w-[400px]">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1 text-t1">
            {mode === 'signin' ? t('signIn.title') : mode === 'signup' ? t('signUp.title') : t('forgotPassword.title')}
          </h1>
          <span className="text-body-m text-t2">{subtitle}</span>
        </div>
        {mode === 'signup' && (
          <FieldLabel id="signin-name" label={t('signIn.displayNameLabel')}>
            <Field
              id="signin-name"
              icon="user"
              placeholder={t('signIn.displayNamePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="nickname"
            />
          </FieldLabel>
        )}
        <FieldLabel id="signin-email" label={t('signIn.emailLabel')}>
          <Field
            id="signin-email"
            icon="mail"
            type="email"
            placeholder={t('signIn.emailPlaceholder')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </FieldLabel>
        <FieldLabel id="signin-password" label={t('signIn.passwordLabel')}>
          <Field
            id="signin-password"
            icon="lock"
            type="password"
            placeholder={
              mode === 'signup' ? t('signIn.passwordPlaceholderSignup') : t('signIn.passwordPlaceholderSignin')
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            minLength={mode === 'signup' ? 8 : undefined}
            required
          />
        </FieldLabel>
        {error && (
          <span className="text-body-s text-red" role="alert">
            {error}
          </span>
        )}
        {notice && (
          <span className="text-body-s text-acc" role="status">
            {notice}
          </span>
        )}
        <Button type="submit" variant="acc" disabled={busy || !email || !password}>
          {busy
            ? t('signIn.submitting')
            : mode === 'signin'
              ? t('signIn.title')
              : mode === 'signup'
                ? t('signUp.title')
                : t('forgotPassword.title')}
        </Button>
        {mode === 'signin' && (
          <button
            type="button"
            className="text-body-s text-t3 bg-transparent border-0 cursor-pointer hover:text-t1"
            onClick={() => switchMode('forgot')}
          >
            {t('signIn.forgotPassword')}
          </button>
        )}
        <button
          type="button"
          className="text-body-s text-t3 bg-transparent border-0 cursor-pointer hover:text-t1"
          onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
        >
          {mode === 'signin' ? t('signIn.switchToSignup') : t('signIn.switchToSignin')}
        </button>
      </form>
    </div>
  );
};
export default SignIn;
