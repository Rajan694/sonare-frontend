/**
 * The guest account gate both apps share: signed-in actions run straight away; a guest's
 * action waits until they have signed in (or been forgotten). Each app keeps a thin adapter
 * at its old path that supplies how to ask and where to navigate — a confirm dialog plus
 * router navigation on desktop, an Alert plus the navigation ref on mobile.
 */

export type AccountAction = () => unknown;

/**
 * What an adapter needs to ask a guest and, if they agree, send them to sign-in. `ask` is
 * the in-place prompt ("Not now" leaves the guest where they are); `goToSignIn` runs only
 * after the guest agreed to create an account, with the reason and the waiting action.
 */
export interface AccountGateHost {
  isSignedIn: () => boolean;
  ask: (reason: string, onCreateAccount: () => void) => void;
  goToSignIn: (reason: string) => void;
}

export interface AccountGate {
  requireAccount: (reason: string, action: AccountAction) => void;
  /** The action a guest was attempting when asked to sign in; taking it clears it. */
  takePendingAction: () => AccountAction | null;
  /** The guest backed out of signing in: forget what they were doing. */
  clearPendingAction: () => void;
}

export const createAccountGate = (host: AccountGateHost): AccountGate => {
  let pending: AccountAction | null = null;

  const takePendingAction = (): AccountAction | null => {
    const action = pending;
    pending = null;
    return action;
  };

  return {
    requireAccount: (reason, action) => {
      if (host.isSignedIn()) {
        action();
        return;
      }
      host.ask(reason, () => {
        pending = action;
        host.goToSignIn(reason);
      });
    },
    takePendingAction,
    clearPendingAction: () => {
      pending = null;
    },
  };
};
