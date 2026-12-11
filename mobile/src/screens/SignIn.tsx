import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, ActivityIndicator, KeyboardAvoidingView, TextInput } from 'react-native';
import { Text } from '../components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { IconButton } from '../components/ui/IconButton';
import { clearPendingAction } from '../data/accountGate';
import { Field } from '../components/ui/Field';
import { Button } from '../components/ui/Button';
import Icon from '../components/ui/Icon';
import { BrandMark } from '../components/ui/BrandMark';
import { useAuthStore } from '../data/auth';
import { VerifyEmailCode } from '../components/account/VerifyEmailCode';
import { ForgotPassword } from '../components/account/ForgotPassword';
import { KEYBOARD_GAP } from '../components/layout/Screen';
import { Trans, useTranslation } from 'react-i18next';
import { errorText } from '../i18n';
import { isNetworkError } from '../../../shared/i18n/errorText';
import { useThemeColors } from '../theme';

type Mode = 'signin' | 'signup' | 'forgot';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sign in, create an account, or set a new password with an emailed code. Opened from Settings, or by the account gate when a guest
 * tries something that saves to their account — then `reason` says why, and what they were
 * doing resumes once they're in (RootNavigator runs it).
 */
export const SignInScreen = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { t } = useTranslation(['auth', 'errors']);
  const params = useRoute<any>().params as { reason?: string; mode?: 'signin' | 'signup' } | undefined;
  const reason = params?.reason;
  const succeeded = useRef(false);
  const colors = useThemeColors();

  // Leaving without signing in (close, back gesture) abandons the guest's pending action.
  useEffect(
    () => () => {
      if (!succeeded.current) clearPendingAction();
    },
    [],
  );

  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  // A gate-triggered visit is usually a new listener: open on "Create account".
  const [mode, setMode] = useState<Mode>(params?.mode ?? (reason ? 'signup' : 'signin'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const emailRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Said after a forgotten password was replaced.
  const [notice, setNotice] = useState<string | null>(null);
  // A new account's email gets a code; it can be typed here before carrying on.
  const [verifying, setVerifying] = useState<string | null>(null);

  const isSignUp = mode === 'signup';
  const isForgot = mode === 'forgot';

  const validate = (candidate: string): string | null => {
    if (isSignUp && !name.trim()) return t('signIn.nameRequired');
    if (!EMAIL_RE.test(email.trim())) return t('errors.invalidEmail');
    if (isSignUp && candidate.length < 8) return t('forgotPassword.minLengthError');
    if (!candidate) return t('signIn.passwordRequired');
    return null;
  };

  // The password field submits its own text: state can lag the last keystrokes.
  const submit = async (typedPassword: string = password) => {
    const problem = validate(typedPassword);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      succeeded.current = true;
      if (isSignUp) await signUp(email.trim().toLowerCase(), typedPassword, name.trim());
      else await signIn(email.trim().toLowerCase(), typedPassword);
      const account = useAuthStore.getState().user;
      if (isSignUp && account?.emailVerified === false) setVerifying(account.email);
      else leave();
    } catch (e: unknown) {
      succeeded.current = false;
      setError(isNetworkError(e) ? t('errors:network') : errorText(e, t('errors:somethingWrong')));
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    if (navigation.canGoBack()) navigation.goBack();
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const title = isForgot ? t('forgotPassword.heading') : isSignUp ? t('signUp.heading') : t('signIn.heading');
  const subtitle = isForgot
    ? t('forgotPassword.subtitle')
    : (reason ?? (isSignUp ? t('signUp.subtitleMobile') : t('signIn.subtitleMobile')));
  const submitLabel = isSignUp ? t('signUp.submit') : t('signIn.submit');

  return (
    // The window draws edge-to-edge, so it no longer resizes for the keyboard: pad for it.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={KEYBOARD_GAP} style={{ flex: 1 }}>
      <ScrollView
        className="flex-1 bg-bg"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 24,
        }}
      >
        <View className="px-3 h-[48px] flex-row items-center">
          {navigation.canGoBack() && (
            <IconButton
              icon={<Icon name="chevron-down" size={22} color={colors.t1} />}
              onPress={() => navigation.goBack()}
              accessibilityLabel={t('signIn.keepListeningAria')}
            />
          )}
        </View>
        {verifying ? (
          <View className="px-6 flex-1 pt-4">
            <View className="mb-6">
              <BrandMark size={56} />
            </View>
            <Text className="text-h1 font-semibold text-t1 mb-2">{t('verifyEmailCode.title')}</Text>
            <Text className="text-t2 text-bm mb-8">{t('verifyEmailCode.subtitleMobile', { email: verifying })}</Text>
            <VerifyEmailCode email={verifying} onVerified={leave} />
            <Button
              variant="ghost"
              size="lg"
              onPress={leave}
              className="mt-6"
              accessibilityLabel={t('verifyEmailCode.skipForNow')}
            >
              {t('verifyEmailCode.skipForNow')}
            </Button>
          </View>
        ) : (
          <View className="px-6 flex-1 pt-4">
            <View className="mb-6">
              <BrandMark size={56} />
            </View>
            <Text className="text-h1 font-semibold text-t1 mb-2">{title}</Text>
            <Text className="text-t2 text-bm mb-8">{subtitle}</Text>

            {isForgot ? (
              <>
                <ForgotPassword
                  initialEmail={email}
                  onDone={(address) => {
                    setEmail(address);
                    setPassword('');
                    switchMode('signin');
                    setNotice(t('forgotPassword.passwordChanged'));
                  }}
                />
                <Pressable
                  onPress={() => switchMode('signin')}
                  className="mt-6 py-2 items-center"
                  accessibilityRole="button"
                >
                  <Text className="text-acc text-bm font-medium">{t('forgotPassword.backToSignIn')}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <View className="gap-3">
                  {isSignUp && (
                    <Field
                      placeholder={t('signUp.namePlaceholder')}
                      value={name}
                      onChangeText={setName}
                      autoCapitalize="words"
                      autoComplete="name"
                      textContentType="name"
                      returnKeyType="next"
                      onSubmitEditing={() => emailRef.current?.focus()}
                      accessibilityLabel={t('signUp.namePlaceholder')}
                    />
                  )}
                  <Field
                    ref={emailRef}
                    placeholder={t('signIn.emailLabel')}
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    autoComplete="email"
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    accessibilityLabel={t('signIn.emailLabel')}
                  />
                  <Field
                    ref={passwordRef}
                    placeholder={isSignUp ? t('signUp.passwordPlaceholder') : t('signIn.passwordLabel')}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    textContentType={isSignUp ? 'newPassword' : 'password'}
                    returnKeyType="go"
                    onSubmitEditing={(e) => submit(e.nativeEvent.text)}
                    accessibilityLabel={t('signIn.passwordLabel')}
                  />
                </View>

                {mode === 'signin' && (
                  <Pressable
                    onPress={() => switchMode('forgot')}
                    className="mt-3 self-end min-h-[48px] justify-center px-2"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('signIn.forgotPassword')}
                  >
                    <Text className="text-t2 text-bs">{t('signIn.forgotPassword')}</Text>
                  </Pressable>
                )}

                {error && (
                  <Text className="text-red text-bm mt-3" accessibilityLiveRegion="polite">
                    {error}
                  </Text>
                )}
                {notice && (
                  <Text className="text-acc text-bm mt-3" accessibilityLiveRegion="polite">
                    {notice}
                  </Text>
                )}

                <Button
                  variant="accent"
                  size="lg"
                  onPress={() => submit()}
                  disabled={busy}
                  className="mt-6"
                  accessibilityLabel={submitLabel}
                >
                  {busy ? <ActivityIndicator color={colors.accink} /> : submitLabel}
                </Button>

                <Pressable
                  onPress={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
                  className="mt-6 py-2 items-center"
                  accessibilityRole="button"
                >
                  <Text className="text-t2 text-bm">
                    <Trans
                      t={t}
                      i18nKey={mode === 'signin' ? 'signIn.switchToSignupRich' : 'signIn.switchToSigninRich'}
                      components={{ accent: <Text className="text-acc font-medium" /> }}
                    />
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};
