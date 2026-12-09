import { Alert, Platform } from 'react-native';
import { useLocalMusicStore } from '../store/localMusic';
import { openAppSettings } from './musicPermission';
import i18n from '../i18n';

// Asked at most once per app session, so saying "Not now" isn't nagged again
// on the next tap.
let offeredOffline = false;

/**
 * Offers the music permission when it's missing in ModeSwitch (to play the music folders'
 * songs in Offline Mode). Downloads do not need this permission. Nothing waits on the answer;
 * without it, downloads still play, the music folders just stay empty.
 * When Android won't ask any more, the button opens Sonare's app settings instead.
 */
export const offerMusicAccess = (): void => {
  if (Platform.OS !== 'android' || offeredOffline) return;
  const { permission, requestAccess } = useLocalMusicStore.getState();
  if (permission === 'granted' || permission === 'unknown') return;
  offeredOffline = true;
  const message = i18n.t('settings:musicAccess.message');
  if (permission === 'blocked') {
    Alert.alert(i18n.t('settings:musicAccess.title'), i18n.t('settings:musicAccess.blocked', { message }), [
      { text: i18n.t('common:actions.notNow'), style: 'cancel' },
      { text: i18n.t('settings:musicAccess.openSettings'), onPress: () => void openAppSettings() },
    ]);
    return;
  }
  Alert.alert(i18n.t('settings:musicAccess.title'), message, [
    { text: i18n.t('common:actions.notNow'), style: 'cancel' },
    { text: i18n.t('settings:musicAccess.allow'), onPress: () => void requestAccess() },
  ]);
};

/** Test hook. */
export const resetMusicAccessOffers = (): void => {
  offeredOffline = false;
};
