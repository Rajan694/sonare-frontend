import React from 'react';
import { useTranslation } from 'react-i18next';
import { Row } from './Row';
import { CAPS } from '../../lib/caps';
import { DEV_BUILD, APP_VERSION } from '../../lib/buildInfo';
import { UpdatesCard } from './UpdatesCard';
import { WebWhatsNew } from './WebWhatsNew';

export const AboutSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  return (
    <div className="flex flex-col gap-4">
      <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
        <Row
          icon="info"
          label={t('about.aboutSonare')}
          desc={
            DEV_BUILD
              ? t('about.aboutVersionDev', { version: APP_VERSION })
              : t('about.aboutVersion', { version: APP_VERSION })
          }
        />
      </div>
      {CAPS.appUpdates ? <UpdatesCard /> : <WebWhatsNew />}
    </div>
  );
};
