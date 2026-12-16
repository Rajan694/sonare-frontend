import React from 'react';
import { useTranslation } from 'react-i18next';
import { Row } from './Row';
import { Switch } from '../../components/ui/Switch';
import { useDevicePrefs, updateDevicePrefs } from '../../storage/devicePrefs';
import { CAPS } from '../../lib/caps';
import { DEV_BUILD, APP_VERSION } from '../../lib/buildInfo';
import { UpdatesCard } from './UpdatesCard';
import { WebWhatsNew } from './WebWhatsNew';

export const AboutSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const { errorReports } = useDevicePrefs();
  return (
    <div className="flex flex-col gap-4">
      <div className="surf flex flex-col divide-y divide-ln overflow-hidden">
        <Row
          icon="info"
          label={t('about.aboutSonare')}
          desc={
            DEV_BUILD
              ? t('about.aboutVersionDev', { version: APP_VERSION })
              : t('about.aboutVersion', { version: APP_VERSION })
          }
        />
        {/* Off: nothing goes to /client-errors (lib/errorReporting.ts). The Windows setup can turn it off too. */}
        <label className="cursor-pointer">
          <Row icon="lock" label={t('about.errorReports')} desc={t('about.errorReportsDescription')}>
            <Switch
              checked={errorReports}
              onCheckedChange={(on) => updateDevicePrefs({ errorReports: on })}
              aria-label={t('about.errorReports')}
            />
          </Row>
        </label>
      </div>
      {CAPS.appUpdates ? <UpdatesCard /> : <WebWhatsNew />}
    </div>
  );
};
