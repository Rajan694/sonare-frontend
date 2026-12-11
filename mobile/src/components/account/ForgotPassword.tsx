import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '../ui/Text';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import Icon from '../ui/Icon';
import { AuthError, useAuthStore } from '../../data/auth';
import { useTranslation } from 'react-i18next';
import i18n, { errorText } from '../../i18n';
import { isNetworkError } from '../../../../shared/i18n/errorText';
import { useThemeColors } from '../../theme';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Step = 'email' | 'code' | 'password';

const messageOf = (e: unknown, fallback: string): string =>
  isNetworkError(e) ? i18n.t('errors:network') : errorText(e, fallback);

/**
 * Forgot password, all in the app: the email gets a 6-digit code, the code is checked here, and
 * then the new password is set. `onDone` gets the email back so sign-in can be filled in.
 */
export const ForgotPassword = ({ initialEmail, onDone }: { initialEmail: string; onDone: (email: string) => void }) => {
  const { t } = useTranslation(['auth', 'common', 'errors']);
  const colors = useThemeColors();
  const requestPasswordReset = useAuthStore((s) => s.requestPasswordReset);
  const verifyResetCode = useAuthStore((s) => s.verifyResetCode);
  const resetPassword = useAuthStore((s) => s.resetPassword);
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState<'send' | 'verify' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const confirmRef = useRef<React.ComponentRef<typeof import('react-native').TextInput>>(null);
  const address = email.trim().toLowerCase();
  const digits = code.replace(/\D/g, '');

  const sendCode = async (again = false) => {
    if (!EMAIL_RE.test(address)) {
      setError(t('errors.invalidEmail'));
      return;
    }
    setBusy('send');
    setError(null);
    try {
      await requestPasswordReset(address);
      setCode('');
      setResent(again);
      setStep('code');
    } catch (e) {
      setError(messageOf(e, t('forgotPassword.errorCouldNotSendEmail')));
    } finally {
      setBusy(null);
    }
  };

  const verify = async () => {
    if (digits.length !== 6 || busy) return;
    setBusy('verify');
    setError(null);
    try {
      setResetToken(await verifyResetCode(address, digits));
      setStep('password');
    } catch (e) {
      setError(messageOf(e, t('forgotPassword.errorCouldNotCheckCode')));
    } finally {
      setBusy(null);
    }
  };

  // The confirm field submits its own text: state can lag the last keystrokes.
  const save = async (typedConfirm: string = confirm) => {
    if (password.length < 8) {
      setError(t('forgotPassword.minLengthError'));
      return;
    }
    if (typedConfirm !== password) {
      setError(t('resetPassword.passwordsDontMatch'));
      return;
    }
    setBusy('save');
    setError(null);
    try {
      await resetPassword(resetToken, password);
      onDone(address);
    } catch (e) {
      if (e instanceof AuthError && e.code === 'INVALID_TOKEN') {
        // The 15 minutes after the code ran out: start again with a new code.
        setStep('email');
        setError(t('forgotPassword.errorTokenExpired'));
      } else {
        setError(messageOf(e, t('forgotPassword.errorCouldNotSetPassword')));
      }
    } finally {
      setBusy(null);
    }
  };

  const errorText = error && (
    <Text className="text-red text-bm mt-3" accessibilityLiveRegion="polite">
      {error}
    </Text>
  );

  if (step === 'email') {
    return (
      <View>
        <Field
          placeholder={t('forgotPassword.emailLabel')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="go"
          onSubmitEditing={() => sendCode()}
          accessibilityLabel={t('forgotPassword.emailLabel')}
        />
        {errorText}
        <Button
          variant="accent"
          size="lg"
          onPress={() => sendCode()}
          disabled={busy !== null}
          className="mt-6"
          accessibilityLabel={t('forgotPassword.sendCode')}
        >
          {busy === 'send' ? <ActivityIndicator color={colors.accink} /> : t('forgotPassword.sendCode')}
        </Button>
      </View>
    );
  }

  if (step === 'code') {
    return (
      <View>
        <Text className="text-t2 text-bm mb-4">
          {resent
            ? t('forgotPassword.codeResent', { email: address })
            : t('forgotPassword.codeSent', { email: address })}
        </Text>
        <Field
          icon={<Icon name="check" size={18} color={colors.t3} />}
          value={code}
          onChangeText={(v) => {
            setCode(v.replace(/[^\d\s]/g, '').slice(0, 7));
            setError(null);
          }}
          placeholder={t('forgotPassword.codeLabel')}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          returnKeyType="go"
          onSubmitEditing={verify}
          accessibilityLabel={t('forgotPassword.codeAriaLabel')}
        />
        {errorText}
        <Button
          variant="accent"
          size="lg"
          onPress={verify}
          disabled={digits.length !== 6 || busy !== null}
          className="mt-6"
          accessibilityLabel={t('forgotPassword.checkCode')}
        >
          {busy === 'verify' ? <ActivityIndicator color={colors.accink} /> : t('forgotPassword.checkCode')}
        </Button>
        <View className="flex-row justify-between mt-4">
          <Pressable
            onPress={() => sendCode(true)}
            disabled={busy !== null}
            className="min-h-[48px] justify-center px-2"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={t('forgotPassword.sendNewCode')}
          >
            <Text className="text-acc text-bs font-medium">
              {busy === 'send' ? t('forgotPassword.sendingNewCode') : t('forgotPassword.sendNewCode')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setStep('email');
              setError(null);
            }}
            className="min-h-[48px] justify-center px-2"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={t('forgotPassword.useAnotherEmail')}
          >
            <Text className="text-t2 text-bs">{t('forgotPassword.useAnotherEmail')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View>
      <Text className="text-t2 text-bm mb-4">{t('forgotPassword.newPasswordFor', { email: address })}</Text>
      <View className="gap-3">
        <Field
          placeholder={t('forgotPassword.newPasswordPlaceholder')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          onSubmitEditing={() => confirmRef.current?.focus()}
          accessibilityLabel={t('resetPassword.newPasswordLabel')}
        />
        <Field
          ref={confirmRef}
          placeholder={t('forgotPassword.repeatNewPasswordPlaceholder')}
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={(e) => save(e.nativeEvent.text)}
          accessibilityLabel={t('resetPassword.repeatNewPasswordLabel')}
        />
      </View>
      {errorText}
      <Button
        variant="accent"
        size="lg"
        onPress={() => save()}
        disabled={busy !== null}
        className="mt-6"
        accessibilityLabel={t('forgotPassword.setNewPassword')}
      >
        {busy === 'save' ? <ActivityIndicator color={colors.accink} /> : t('forgotPassword.setNewPassword')}
      </Button>
    </View>
  );
};
