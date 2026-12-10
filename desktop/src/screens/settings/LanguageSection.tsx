import React from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from '../../components/ui/Select';
import { Row } from './Row';
import { useSettings, updateSettings } from '../../storage/settings';
import { SUPPORTED_LANGUAGES } from '../../../../shared/i18n/languages';

export const LanguageSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const settings = useSettings();

  return (
    <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
      <Row icon="globe" label={t('language.label')} desc={t('language.hint')}>
        <Select
          align="end"
          ariaLabel={t('language.label')}
          value={settings.language ?? 'en'}
          options={SUPPORTED_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))}
          onChange={(language) => updateSettings({ language })}
        />
      </Row>
    </div>
  );
};
