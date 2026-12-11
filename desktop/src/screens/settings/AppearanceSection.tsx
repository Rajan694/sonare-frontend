import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';
import { DEFAULT_THEME, THEME_IDS, type ThemeId } from '../../../../shared/theme/ids';
import { THEMES } from '../../../../shared/theme/tokens';
import { useSettings, updateSettings } from '../../storage/settings';
import { useAuth } from '../../api/hooks';

/** A tiny picture of a theme, drawn in that theme's own colours (not the active one's). */
const ThemeSwatch = ({ id }: { id: ThemeId }) => {
  const c = THEMES[id].colors;
  return (
    <span
      aria-hidden
      className="flex-none w-11 h-11 rounded-sm overflow-hidden border p-1.5 flex flex-col justify-end gap-1"
      style={{ backgroundColor: c.bg, borderColor: c.ln2 }}
    >
      <span className="h-1.5 w-6 rounded-full" style={{ backgroundColor: c.t1 }} />
      <span className="flex items-center gap-1 rounded-[3px] p-1" style={{ backgroundColor: c.s2 }}>
        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.acc }} />
        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.gold }} />
      </span>
    </span>
  );
};

/**
 * The theme picker. Only signed-in users choose: a guest's device always shows the default, so
 * that is the one shown as chosen and the rows are disabled. Arrows move and select, like any
 * radio group; the choice saves to the account and follows it to every device.
 */
export const AppearanceSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const settings = useSettings();
  const { user } = useAuth();
  const signedIn = !!user;
  const current: ThemeId = signedIn ? settings.theme : DEFAULT_THEME;
  const rows = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (id: ThemeId) => {
    if (signedIn && id !== settings.theme) updateSettings({ theme: id });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step =
      e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!step || !signedIn) return;
    e.preventDefault();
    const next = (THEME_IDS.indexOf(current) + step + THEME_IDS.length) % THEME_IDS.length;
    select(THEME_IDS[next]);
    rows.current[next]?.focus();
  };

  return (
    <div className="surf flex flex-col rounded-2xl overflow-hidden">
      <div
        role="radiogroup"
        aria-label={t('appearance.label')}
        className="flex flex-col divide-y divide-ln"
        onKeyDown={onKeyDown}
      >
        {THEME_IDS.map((id, i) => {
          const checked = current === id;
          return (
            <button
              key={id}
              ref={(el) => {
                rows.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={!signedIn}
              tabIndex={checked ? 0 : -1}
              data-testid={`theme-option-${id}`}
              onClick={() => select(id)}
              className={cn(
                'flex items-center gap-4 px-4 py-3 text-left hover:bg-s3 focus-visible:bg-s3 outline-none',
                !signedIn && 'opacity-50 cursor-not-allowed hover:bg-transparent',
              )}
            >
              <ThemeSwatch id={id} />
              <span className="flex flex-col grow min-w-0 gap-0.5">
                <span className="text-body-m text-t1 font-medium">{t(`appearance.themes.${id}`)}</span>
                <span className="text-body-s text-t3">{t(`appearance.descriptions.${id}`)}</span>
              </span>
              <span
                aria-hidden
                className={cn(
                  'flex-none w-5 h-5 rounded-full border-2 flex items-center justify-center',
                  checked ? 'border-acc' : 'border-ln3',
                )}
              >
                {checked && <span className="w-2.5 h-2.5 rounded-full bg-acc" />}
              </span>
            </button>
          );
        })}
      </div>
      {!signedIn && <div className="text-body-s text-t3 px-4 py-3 border-t border-ln">{t('appearance.guestHint')}</div>}
    </div>
  );
};
