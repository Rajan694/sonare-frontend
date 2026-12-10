import { Alert } from 'react-native';
import { createNavigationContainerRef } from '@react-navigation/native';
import { useAuthStore } from './auth';
import i18n from '../i18n';
import { createAccountGate } from '../../../shared/account/accountGate';

/** Lets code outside components (stores, gates) navigate. */
export const navigationRef = createNavigationContainerRef<Record<string, object | undefined>>();

/**
 * Guests can listen, but anything that saves to the server needs an account. Runs `action`
 * straight away when signed in; otherwise asks first, over the current screen, and on "Create
 * account" opens sign-in with `reason` and runs `action` once the user has signed in or created
 * an account (see RootNavigator). The gate itself is shared (shared/account/accountGate.ts);
 * this adapter only supplies the Alert and the navigation.
 */
const gate = createAccountGate({
  isSignedIn: () => useAuthStore.getState().status === 'signedIn',
  ask: (reason, onCreateAccount) => {
    // Asked in place first: "Not now" leaves the guest where they were.
    Alert.alert(i18n.t('auth:accountGate.title'), reason, [
      { text: i18n.t('common:actions.notNow'), style: 'cancel' },
      { text: i18n.t('auth:accountGate.confirmLabel'), onPress: onCreateAccount },
    ]);
  },
  goToSignIn: (reason) => {
    if (navigationRef.isReady()) navigationRef.navigate('SignIn', { reason });
  },
});

export const requireAccount = gate.requireAccount;

/** The action a guest was attempting when asked to sign in; taking it clears it. */
export const takePendingAction = gate.takePendingAction;

/** The guest backed out of signing in: forget what they were doing. */
export const clearPendingAction = gate.clearPendingAction;
