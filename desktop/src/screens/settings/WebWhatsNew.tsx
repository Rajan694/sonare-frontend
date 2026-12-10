import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/api';
import { Row } from './Row';
import Button from '../../components/ui/Button';
import { releaseNotesDialog } from '../../store/dialogs';
import { useModeStore } from '../../store/modeContext';
import { compareVersions } from '../../../../shared/releases';
import type { AppRelease } from '../../types';

/**
 * The web build has no downloads here (the intro page at / offers them), but shows what the
 * latest release changed. The web app is deployed with each release, so it is that version.
 */
export const WebWhatsNew = () => {
  const { t } = useTranslation(['settings', 'common']);
  const { mode } = useModeStore();
  const [latest, setLatest] = useState<AppRelease | null>(null);
  useEffect(() => {
    if (mode === 'offline') return;
    let alive = true;
    api
      .getReleases()
      .then(({ items }) => {
        // Every file of a release carries the same notes; the newest release's are wanted.
        const newest = [...items].sort((a, b) => compareVersions(b.version, a.version))[0];
        if (alive) setLatest(newest ?? null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [mode]);
  if (!latest) return null;
  return (
    <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
      <Row
        icon="sparkles"
        label={t('about.whatsNewIn', { version: latest.version })}
        desc={t('about.whatsNewDescription')}
      >
        <Button variant="out" size="sm" onClick={() => void releaseNotesDialog(latest)}>
          {t('about.whatsNew')}
        </Button>
      </Row>
    </div>
  );
};
