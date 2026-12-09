import React, { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Toast } from './Toast';
import { isServerWaking, subscribeServerWaking } from '../../../../shared/net/serverWake';

/** Shown while a request waits for the sleeping server to start (shared/net/serverWake.ts). */
export const ServerWakeNotice = () => {
  const { t } = useTranslation('common');
  const waking = useSyncExternalStore(subscribeServerWaking, isServerWaking);
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] pointer-events-none max-w-[calc(100vw-32px)]"
    >
      <Toast show={waking} icon="cloud" variant="acc" title={t('wake.title')} description={t('wake.desc')} />
    </div>
  );
};
