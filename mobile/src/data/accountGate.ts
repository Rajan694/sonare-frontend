import { Alert } from 'react-native';
import { createNavigationContainerRef } from '@react-navigation/native';
import { useAuthStore } from './auth';
import i18n from '../i18n';

/** Lets code outside components (stores, gates) navigate. */
export const navigationRef = createNavigationContainerRef<Record<string, object | undefined>>();

let pending: (() => unknown) | null = null;

/**
 * Guests can listen, but anything that saves to the server needs an account. Runs `action`
 * straight away when signed in; otherwise asks first, over the current screen, and on "Create
 * account" opens sign-in with `reason` and runs `action` once the user has signed in or created
 * an account (see RootNavigator).
 */
export const requireAccount = (reason: string, action: () => unknown): void => {
  if (useAuthStore.getState().status === 'signedIn') {
    action();
    return;
  }
  // Asked in place first: "Not now" leaves the guest where they were.
  Alert.alert(i18n.t('auth:accountGate.title'), reason, [
    { text: i18n.t('common:actions.notNow'), style: 'cancel' },
    {
      text: i18n.t('auth:accountGate.confirmLabel'),
      onPress: () => {
        pending = action;
        if (navigationRef.isReady()) navigationRef.navigate('SignIn', { reason });
      },
    },
  ]);
};

/** The action a guest was attempting when asked to sign in; taking it clears it. */
export const takePendingAction = (): (() => unknown) | null => {
  const action = pending;
  pending = null;
  return action;
};

/** The guest backed out of signing in: forget what they were doing. */
export const clearPendingAction = (): void => {
  pending = null;
};
