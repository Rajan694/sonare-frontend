import React from 'react';
import { View, Alert, type LayoutChangeEvent } from 'react-native';
import { Text } from '../../components/ui/Text';
import { Pressable } from '../../components/ui/Pressable';
import { Button } from '../../components/ui/Button';
import { useNavigation } from '@react-navigation/native';
import { useAuthStore } from '../../data/auth';
import { useModeStore } from '../../store/mode';
import { useNetworkStore } from '../../store/network';
import { cn } from '../../lib/cn';
import Icon from '../../components/ui/Icon';
import { useThemeColors, useHardShadows } from '../../theme';
import { VerifyEmailCode } from '../../components/account/VerifyEmailCode';
import { SECTION_LABELS } from './sections';
import { useTranslation } from 'react-i18next';
import { showSnackbar } from '../../store/snackbar';
import type { SettingsSectionId } from './sections';

export const AccountProfileCard = () => {
  const hard = useHardShadows();
  const { t } = useTranslation(['settings', 'common', 'auth']);
  const colors = useThemeColors();
  const navigation = useNavigation<any>();
  const user = useAuthStore((s) => s.user);
  const mode = useModeStore((s) => s.mode);
  const isGold = mode === 'offline';
  const connected = useNetworkStore((s) => s.connected);

  return (
    <>
      <View className="bg-s1 border border-ln rounded-lg p-3.5 flex-row items-center gap-3.5" style={hard.card}>
        <View className="w-[52px] h-[52px] rounded-full bg-s3 items-center justify-center overflow-hidden">
          {user?.displayName ? (
            <Text className="text-t1 text-h2 font-semibold">{user.displayName.charAt(0).toUpperCase()}</Text>
          ) : (
            <Icon name="user" size={24} color={colors.t2} />
          )}
        </View>
        <View className="flex-1 gap-0.5 min-w-0">
          <Text className="text-tl font-semibold text-t1 truncate" numberOfLines={1}>
            {user?.displayName || t('account.guestTitle')}
          </Text>
          <Text className="text-bs text-t2 truncate" numberOfLines={1}>
            {user?.email || t('account.guestSyncHint')}
          </Text>
        </View>
        <View
          className={cn(
            'h-[26px] px-2.5 rounded-full flex-row items-center gap-1.5',
            isGold || !connected ? 'bg-goldbg' : 'bg-accbg',
          )}
        >
          <View className={cn('w-1.5 h-1.5 rounded-full', isGold || !connected ? 'bg-gold' : 'bg-acc')} />
          <Text className={cn('text-ls font-semibold uppercase', isGold || !connected ? 'text-goldtx' : 'text-acc')}>
            {isGold
              ? t('common:connection.chipOffline')
              : connected
                ? t('common:connection.online')
                : t('common:connection.noInternet')}
          </Text>
        </View>
      </View>

      {/* Guests: the way in (signed-in people find Sign out at the bottom) */}
      {!user ? (
        <View className="flex-row gap-2.5">
          <Button
            variant="accent"
            size="sm"
            className="flex-1"
            onPress={() => navigation.navigate('SignIn', { mode: 'signup' })}
          >
            {t('account.createAccount')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onPress={() => navigation.navigate('SignIn', { mode: 'signin' })}
          >
            {t('account.signIn')}
          </Button>
        </View>
      ) : null}

      {user?.emailVerified === false && (
        <View className="bg-s1 border border-ln rounded-lg p-3.5 gap-3" style={hard.card}>
          <View className="gap-0.5">
            <Text className="text-tm font-semibold text-t1">{t('account.emailNotVerified')}</Text>
            <Text className="text-bs text-t3">{t('account.emailNotVerifiedCode', { email: user.email })}</Text>
          </View>
          <VerifyEmailCode
            email={user.email}
            onVerified={() =>
              showSnackbar({
                title: t('auth:verifyEmailCode.verified'),
                subtitle: t('account.emailVerifiedBody', { email: user.email }),
                icon: 'check',
              })
            }
          />
        </View>
      )}
    </>
  );
};

export const AccountSection = ({
  layout,
}: {
  layout: (id: SettingsSectionId) => (event: LayoutChangeEvent) => void;
}) => {
  const hard = useHardShadows();
  const { t } = useTranslation(['settings', 'common', 'auth']);
  const colors = useThemeColors();
  const navigation = useNavigation<any>();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

  const confirmSignOut = () =>
    Alert.alert(t('signOut.title'), t('signOut.body'), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      { text: t('signOut.confirm'), style: 'destructive', onPress: () => signOut() },
    ]);

  if (!user) return null;

  return (
    <View testID="settings-section-account" className="gap-2" onLayout={layout('account')}>
      <Text className="text-ov font-semibold text-t3 uppercase pl-1">{SECTION_LABELS.account}</Text>
      <View className="bg-s1 border border-ln rounded-lg py-1 overflow-hidden" style={hard.card}>
        <Pressable
          onPress={() => navigation.navigate('Account')}
          className="flex-row items-center gap-3.5 px-4 py-3.5 border-b border-ln"
          accessibilityRole="button"
          accessibilityLabel={t('account.details')}
        >
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-s3">
            <Icon name="user" size={18} color={colors.t2} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-t1">{t('account.details')}</Text>
            <Text className="text-bs text-t3 truncate" numberOfLines={1}>
              {t('account.detailsDescription')}
            </Text>
          </View>
          <Icon name="chevron-right" size={16} color={colors.t3} />
        </Pressable>
        <Pressable
          onPress={confirmSignOut}
          className="flex-row items-center gap-3.5 px-4 py-3.5"
          accessibilityRole="button"
          accessibilityLabel={t('signOut.confirm')}
        >
          <View className="w-9 h-9 items-center justify-center rounded-sm bg-[rgba(255,77,94,0.12)]">
            <Icon name="logout" size={18} color={colors.red} />
          </View>
          <View className="flex-1 gap-0.5 min-w-0">
            <Text className="text-tm font-medium text-red">{t('signOut.confirm')}</Text>
            <Text className="text-bs text-t3 truncate" numberOfLines={1}>
              {t('signOut.thisPhoneOnly')}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
};
