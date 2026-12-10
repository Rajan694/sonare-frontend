import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Select } from '../../components/ui/Select';
import { Link } from 'react-router-dom';
import { Row, chevron } from './Row';
import { useDevicePrefs, updateDevicePrefs, LYRICS_SCRIPTS, type LyricsScript } from '../../storage/devicePrefs';

type SettingsT = TFunction<['settings', 'common']>;

const lyricsScriptLabel = (script: LyricsScript, t: SettingsT): string => {
  switch (script) {
    case 'original':
      return t('audio.lyricsScripts.original');
    case 'latin':
      return t('audio.lyricsScripts.latin');
    case 'devanagari':
      return t('audio.lyricsScripts.devanagari');
    case 'gurmukhi':
      return t('audio.lyricsScripts.gurmukhi');
    case 'arabic':
      return t('audio.lyricsScripts.arabic');
    case 'bengali':
      return t('audio.lyricsScripts.bengali');
    case 'gujarati':
      return t('audio.lyricsScripts.gujarati');
    case 'tamil':
      return t('audio.lyricsScripts.tamil');
    case 'telugu':
      return t('audio.lyricsScripts.telugu');
    default:
      return t('audio.lyricsScripts.original');
  }
};

export const AudioSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const devicePrefs = useDevicePrefs();

  return (
    <div className="surf flex flex-col divide-y divide-ln rounded-2xl overflow-hidden">
      <Link to="/equalizer" className="no-underline block">
        <Row icon="sliders" label={t('audio.equalizerAndAudio')} desc={t('audio.equalizerDescription')}>
          {chevron}
        </Row>
      </Link>
      <Row icon="lyrics" label={t('audio.lyricsLanguage')} desc={t('audio.lyricsLanguageDescription')}>
        <Select
          align="end"
          ariaLabel={t('audio.lyricsLanguage')}
          value={devicePrefs.lyricsScript}
          options={LYRICS_SCRIPTS.map((s) => ({ value: s.value, label: lyricsScriptLabel(s.value, t) }))}
          onChange={(lyricsScript) => updateDevicePrefs({ lyricsScript })}
        />
      </Row>
    </div>
  );
};
