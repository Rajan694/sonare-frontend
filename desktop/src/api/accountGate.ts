import { isAuthenticated } from './auth';
import { confirmDialog } from '../store/dialogs';
import i18n from '../i18n';

/**
 * Guests can browse and listen; anything saved to the server needs an account. This runs
 * such an action straight away when signed in. A guest is asked first, over the page they are
 * on ("Not now" leaves them there); "Create account" goes to /signin with the reason and
 * finishes the action once they've signed in (see SignIn.tsx).
 */

type Navigate = (to: string, options?: { state?: unknown }) => void;

let navigate: Navigate | null = null;
let pending: (() => unknown) | null = null;

/** AppShell hands over the router's navigate so non-component code can open /signin. */
export const bindAccountGateNavigator = (fn: Navigate): void => {
  navigate = fn;
};

export const requireAccount = (reason: string, action: () => unknown): void => {
  if (isAuthenticated()) {
    action();
    return;
  }
  void confirmDialog({
    title: i18n.t('auth:accountGate.title'),
    description: reason,
    confirmLabel: i18n.t('auth:accountGate.confirmLabel'),
    cancelLabel: i18n.t('common:actions.notNow'),
  }).then((createAccount) => {
    if (!createAccount) return;
    pending = action;
    navigate?.('/signin', { state: { reason, mode: 'signup' } });
  });
};

/** What the guest was doing when asked to sign in; taking it clears it. */
export const takePendingAction = (): (() => unknown) | null => {
  const action = pending;
  pending = null;
  return action;
};

export const clearPendingAction = (): void => {
  pending = null;
};
