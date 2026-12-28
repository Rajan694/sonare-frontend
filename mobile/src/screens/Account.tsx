import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Text } from '../components/ui/Text';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { IconButton } from '../components/ui/IconButton';
import { Field } from '../components/ui/Field';
import { Button } from '../components/ui/Button';
import Icon from '../components/ui/Icon';
import { useAuthStore } from '../data/auth';
import { api } from '../data/api';
import { dropPendingPlays } from '../data/sync';
import { useAiStore } from '../store/ai';
import { eraseRecentQueues } from '../store/recentQueues';
import { showSnackbar } from '../store/snackbar';
import { useTranslation } from 'react-i18next';
import { i18n, errorText } from '../i18n';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { isNetworkError } from '../../../shared/i18n/errorText';
import { useThemeColors, useHardShadows } from '../theme';

const messageOf = (e: unknown, fallback: string): string =>
  isNetworkError(e) ? i18n.t('errors:network') : errorText(e, fallback);

/** One saved/failed line under a form. */
const Status = ({ error, done }: { error: string | null; done: string | null }) =>
  error ? (
    <Text className="text-red text-bs" accessibilityLiveRegion="polite">
      {error}
    </Text>
  ) : done ? (
    <Text className="text-acc text-bs" accessibilityLiveRegion="polite">
      {done}
    </Text>
  ) : null;

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => {
  const hard = useHardShadows();
  return (
    <View className="gap-2">
      <Text className="text-ov font-semibold text-t3 uppercase pl-1">{title}</Text>
      <View className="bg-s1 border border-ln rounded-lg p-3.5 gap-3" style={hard.card}>
        {children}
      </View>
    </View>
  );
};

const NameSection = () => {
  const { t } = useTranslation('settings');
  const user = useAuthStore((s) => s.user);
  const updateDisplayName = useAuthStore((s) => s.updateDisplayName);
  const [name, setName] = useState(user?.displayName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const colors = useThemeColors();
  const trimmed = name.trim();
  const changed = trimmed !== (user?.displayName ?? '');

  const save = async () => {
    if (!trimmed || !changed || busy) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await updateDisplayName(trimmed);
      setDone(t('account.name.saved'));
    } catch (e) {
      setError(messageOf(e, t('account.name.couldNotSave')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t('account.name.title')}>
      <Field
        value={name}
        onChangeText={(value) => {
          setName(value);
          setDone(null);
          setError(null);
        }}
        placeholder={t('account.name.aria')}
        autoCapitalize="words"
        autoComplete="name"
        maxLength={100}
        returnKeyType="done"
        onSubmitEditing={save}
        accessibilityLabel={t('account.name.aria')}
      />
      <Status error={error} done={done} />
      <Button variant="solid" size="sm" className="self-start" onPress={save} disabled={!trimmed || !changed || busy}>
        {busy ? <ActivityIndicator color={colors.t1} /> : t('account.name.save')}
      </Button>
    </Section>
  );
};

const PasswordSection = () => {
  const { t } = useTranslation('settings');
  const changePassword = useAuthStore((s) => s.changePassword);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const colors = useThemeColors();

  // The last field submits its own text: state can lag the last keystrokes.
  const save = async (typedConfirm: string = confirm) => {
    if (busy) return;
    setDone(null);
    if (!current) return setError(t('account.password.enterCurrent'));
    if (next.length < 8) return setError(t('account.password.minLengthError'));
    if (typedConfirm !== next) return setError(t('account.password.passwordsDontMatch'));
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setDone(t('account.password.changed'));
    } catch (e) {
      setError(messageOf(e, t('account.password.couldNotChange')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t('account.password.title')}>
      <Field
        value={current}
        onChangeText={setCurrent}
        placeholder={t('account.password.currentPassword')}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="next"
        accessibilityLabel={t('account.password.currentPassword')}
      />
      <Field
        value={next}
        onChangeText={setNext}
        placeholder={t('account.password.newPassword')}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        accessibilityLabel={t('account.password.newPasswordLabel')}
      />
      <Field
        value={confirm}
        onChangeText={setConfirm}
        placeholder={t('account.password.repeatNewPassword')}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={(e) => save(e.nativeEvent.text)}
        accessibilityLabel={t('account.password.repeatNewPasswordLabel')}
      />
      <Status error={error} done={done} />
      <Button variant="solid" size="sm" className="self-start" onPress={() => save()} disabled={busy}>
        {busy ? <ActivityIndicator color={colors.t1} /> : t('account.password.change')}
      </Button>
    </Section>
  );
};

const DeleteSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const deleteAccount = useAuthStore((s) => s.deleteAccount);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const colors = useThemeColors();

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
      eraseRecentQueues();
    } catch (e) {
      setError(messageOf(e, t('account.delete.couldNotDelete')));
      setBusy(false);
    }
  };

  const confirmDelete = () => {
    if (!password) return setError(t('account.delete.errorPasswordRequired'));
    Alert.alert(t('account.delete.confirmTitle'), t('account.delete.confirmDescription'), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      { text: t('account.delete.confirmLabel'), style: 'destructive', onPress: () => void remove() },
    ]);
  };

  return (
    <Section title={t('account.delete.title')}>
      <Text className="text-bs text-t3">{t('account.delete.descriptionPhone')}</Text>
      <Field
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          setError(null);
        }}
        placeholder={t('account.delete.passwordPlaceholder')}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        accessibilityLabel={t('account.delete.passwordLabel')}
      />
      <Status error={error} done={null} />
      <Pressable
        onPress={confirmDelete}
        disabled={busy}
        className="self-start flex-row items-center gap-2 h-9 px-3.5 rounded-md bg-[rgba(255,77,94,0.12)]"
        accessibilityRole="button"
        accessibilityLabel={t('account.delete.delete')}
      >
        {busy ? <ActivityIndicator color={colors.red} /> : <Icon name="trash" size={16} color={colors.red} />}
        <Text className="text-bm font-medium text-red">{t('account.delete.delete')}</Text>
      </Pressable>
    </Section>
  );
};

const HistorySection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const colors = useThemeColors();

  const clear = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await api.clearHistory();
      await dropPendingPlays();
      useAiStore.getState().setYouMayLike(null);
      setDone(t('account.history.cleared'));
      showSnackbar({ title: t('account.history.cleared'), icon: 'check' });
    } catch (e) {
      setError(messageOf(e, t('account.history.couldNotClear')));
    } finally {
      setBusy(false);
    }
  };

  const confirmClear = () => {
    setError(null);
    setDone(null);
    Alert.alert(t('account.history.confirmTitle'), t('account.history.confirmDescription'), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      {
        text: t('account.history.confirmLabel'),
        style: 'destructive',
        onPress: () => {
          clear();
        },
      },
    ]);
  };

  return (
    <Section title={t('account.history.title')}>
      <Text className="text-bs text-t3">{t('account.history.description')}</Text>
      <Status error={error} done={done} />
      <Pressable
        onPress={confirmClear}
        disabled={busy}
        className="self-start flex-row items-center gap-2 h-9 px-3.5 rounded-md bg-s2 border border-ln"
        accessibilityRole="button"
        accessibilityLabel={t('account.history.clear')}
      >
        {busy ? <ActivityIndicator color={colors.t1} /> : <Icon name="trash" size={16} color={colors.t3} />}
        <Text className="text-bm font-medium text-t1">{t('account.history.clear')}</Text>
      </Pressable>
    </Section>
  );
};

/** The signed-in account: name, email, password, and deleting it. */
export const AccountScreen = () => {
  const { t } = useTranslation(['settings', 'common']);
  const navigation = useNavigation<any>();
  const user = useAuthStore((s) => s.user);
  const bottom = useBottomOverlayHeight();
  const colors = useThemeColors();

  // Signed out (or the account deleted) while here: nothing left to show.
  useEffect(() => {
    if (!user && navigation.canGoBack()) navigation.goBack();
  }, [user, navigation]);

  return (
    <Screen scrollable={false}>
      <Header
        titleAlign="start"
        title={t('account.section')}
        left={
          <IconButton
            icon={<Icon name="back" size={20} color={colors.t1} />}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('common:actions.goBack')}
          />
        }
      />
      {user && (
        <ScrollView
          className="flex-1 px-5 pt-2"
          contentContainerStyle={{ paddingBottom: bottom, gap: 18 }}
          keyboardShouldPersistTaps="handled"
        >
          <Section title={t('account.email.title')}>
            <View className="gap-0.5">
              <Text className="text-tm text-t1" numberOfLines={1}>
                {user.email}
              </Text>
              <Text className="text-bs text-t3">
                {user.emailVerified === false ? t('account.email.notVerifiedYet') : t('account.email.verified')}
              </Text>
            </View>
          </Section>
          <NameSection />
          <PasswordSection />
          <HistorySection />
          <DeleteSection />
        </ScrollView>
      )}
    </Screen>
  );
};
