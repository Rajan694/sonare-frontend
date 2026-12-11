import React, { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '../ui/Text';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import Icon from '../ui/Icon';
import { useAuthStore } from '../../data/auth';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../i18n';
import { useThemeColors } from '../../theme';

/**
 * The 6-digit code from the verification email, typed in here, and a way to send a new one.
 * The email's link verifies too, but it opens the website; the code works in the app.
 */
export const VerifyEmailCode = ({ email, onVerified }: { email: string; onVerified?: () => void }) => {
  const { t } = useTranslation('auth');
  const colors = useThemeColors();
  const verifyEmailCode = useAuthStore((s) => s.verifyEmailCode);
  const resendVerification = useAuthStore((s) => s.resendVerification);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'verify' | 'send' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const digits = code.replace(/\D/g, '');

  const verify = async () => {
    if (digits.length !== 6 || busy) return;
    setBusy('verify');
    setError(null);
    try {
      await verifyEmailCode(digits);
      onVerified?.();
    } catch (e: unknown) {
      setError(errorText(e, t('verifyEmailCode.error')));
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
    } catch (e: unknown) {
      setError(errorText(e, t('verifyEmailCode.errorCouldNotSendEmail')));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View className="gap-2.5">
      <View className="flex-row items-center gap-2.5">
        <Field
          icon={<Icon name="check" size={18} color={colors.t3} />}
          className="flex-1"
          value={code}
          onChangeText={(v) => {
            setCode(v.replace(/[^\d\s]/g, '').slice(0, 7));
            setError(null);
          }}
          placeholder={t('verifyEmailCode.codeLabel')}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          returnKeyType="done"
          onSubmitEditing={verify}
          accessibilityLabel={t('verifyEmailCode.codeAriaLabel')}
        />
        <Button variant="accent" size="md" onPress={verify} disabled={digits.length !== 6 || busy !== null}>
          {busy === 'verify' ? <ActivityIndicator color={colors.accink} /> : t('verifyEmailCode.verify')}
        </Button>
      </View>
      {error ? (
        <Text className="text-red text-bs" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : sent ? (
        <Text className="text-t2 text-bs" accessibilityLiveRegion="polite">
          {t('verifyEmailCode.codeSent', { email })}
        </Text>
      ) : null}
      <Pressable
        onPress={sendNew}
        disabled={busy !== null}
        className="self-start py-1"
        accessibilityRole="button"
        accessibilityLabel={t('verifyEmailCode.sendNewCode')}
      >
        <Text className="text-acc text-bs font-medium">
          {busy === 'send' ? t('verifyEmailCode.sending') : t('verifyEmailCode.sendNewCode')}
        </Text>
      </Pressable>
    </View>
  );
};
