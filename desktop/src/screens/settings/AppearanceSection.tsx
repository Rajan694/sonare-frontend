import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';
import { DEFAULT_THEME, THEME_IDS, type ThemeId } from '../../../../shared/theme/ids';
import { THEMES } from '../../../../shared/theme/tokens';
import { useSettings, updateSettings } from '../../storage/settings';
import { useAuth } from '../../api/hooks';

/** What sits behind each theme's preview (its wallpaper in the app), as in the design canvas. */
const WALLPAPER: Partial<Record<ThemeId, string>> = {
  glass:
    'radial-gradient(60% 50% at 15% 10%, rgba(90,110,255,.45), transparent 70%),' +
    'radial-gradient(50% 45% at 85% 20%, rgba(200,80,220,.35), transparent 70%),' +
    'radial-gradient(55% 50% at 70% 90%, rgba(40,200,170,.30), transparent 70%),' +
    'radial-gradient(45% 40% at 10% 85%, rgba(255,170,80,.22), transparent 70%)',
  adaptive: 'radial-gradient(70% 55% at 25% -5%, rgba(168,107,37,.5), transparent 70%)',
  vinyl: 'radial-gradient(120% 90% at 50% 40%, transparent 55%, rgba(120,80,40,.14) 100%)',
};

/** The cover in each preview: the canvas's sample artwork for that theme. */
const COVER: Record<ThemeId, string> = {
  dark: 'linear-gradient(135deg, #3b5bd9, #1c2a6b)',
  glass: 'linear-gradient(135deg, #3b5bd9, #1c2a6b)',
  adaptive: 'linear-gradient(135deg, #a86b25, #5c3812)',
  vinyl: 'linear-gradient(135deg, #a8472a, #5c2115)',
  brutal: 'linear-gradient(135deg, #a8365a, #5a1a30)',
};

/**
 * A small home screen drawn in a theme's own tokens (never the active theme's): a cover, two
 * lines of text and a mini player. `.theme-preview` keeps Neo-brutalist's square-everything rule
 * off it, so each tile shows its own corners. The chosen (or focused) tile's preview is ringed in
 * the active theme's accent.
 */
const ThemePreview = ({ id }: { id: ThemeId }) => {
  const { colors: c, radius: r } = THEMES[id];
  const brutal = id === 'brutal';
  const glass = id === 'glass';
  return (
    <span
      aria-hidden
      className="theme-preview relative block w-full h-[92px] overflow-hidden rounded-[14px] group-aria-checked/tile:[outline:2px_solid_var(--color-acc)] group-aria-checked/tile:[outline-offset:2px] group-focus-visible/tile:[outline:2px_solid_var(--color-acc)] group-focus-visible/tile:[outline-offset:2px]"
      style={{ background: c.bg, boxShadow: 'inset 0 0 0 1px rgba(128,128,128,.35)' }}
    >
      {WALLPAPER[id] && <span className="absolute inset-0" style={{ background: WALLPAPER[id] }} />}
      <span
        className="absolute left-[10px] top-[10px] w-[28px] h-[28px] box-border"
        style={{ background: COVER[id], borderRadius: r.art, border: brutal ? '2px solid #111' : undefined }}
      />
      <span className="absolute left-[46px] top-[13px] w-[46px] h-[6px] rounded-[3px]" style={{ background: c.t1 }} />
      <span className="absolute left-[46px] top-[25px] w-[30px] h-[5px] rounded-[3px]" style={{ background: c.t3 }} />
      <span
        className="absolute left-[6px] right-[6px] bottom-[6px] h-[32px] box-border"
        style={{
          borderRadius: r.md,
          background: brutal ? '#ffffff' : glass ? 'rgba(30,32,52,.52)' : c.s3,
          border: glass ? undefined : `${brutal ? 2 : 1}px solid ${c.ln}`,
        }}
      >
        <span className="absolute left-[8px] top-[9px] w-[16px] h-[6px] rounded-[3px]" style={{ background: c.acc }} />
        <span
          className="absolute left-[8px] top-[18px] w-[16px] h-[6px] rounded-[3px]"
          style={{ background: c.gold }}
        />
        <span
          className="absolute right-[5px] top-[4px] w-[22px] h-[22px] box-border flex items-center justify-center"
          style={{
            background: c.acc,
            borderRadius: brutal ? 0 : '50%',
            border: brutal ? '2px solid #111' : undefined,
            boxShadow: brutal ? '3px 3px 0 #111' : undefined,
          }}
        >
          <svg width={12} height={12} viewBox="0 0 24 24" fill={c.accink}>
            <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
          </svg>
        </span>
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
    <div className="surf flex flex-col overflow-hidden">
      <div
        role="radiogroup"
        aria-label={t('appearance.label')}
        className="grid p-4 gap-x-[8px] gap-y-[14px] grid-cols-[repeat(auto-fill,minmax(116px,1fr))] max-w-[452px]"
        onKeyDown={onKeyDown}
      >
        {THEME_IDS.map((id, i) => {
          const checked = current === id;
          const name = t(`appearance.themes.${id}`);
          const description = t(`appearance.descriptions.${id}`);
          return (
            <button
              key={id}
              ref={(el) => {
                rows.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={name}
              aria-description={description}
              title={description}
              disabled={!signedIn}
              tabIndex={checked ? 0 : -1}
              data-testid={`theme-option-${id}`}
              onClick={() => select(id)}
              className={cn(
                'group/tile flex flex-col items-stretch gap-[6px] min-w-0 outline-none',
                !signedIn && 'opacity-50 cursor-not-allowed',
              )}
            >
              <ThemePreview id={id} />
              <span
                className={cn(
                  'block text-center whitespace-nowrap text-[12px] leading-[16px] tracking-[-0.01em]',
                  checked ? 'text-t1 font-bold' : 'text-t2 font-medium',
                )}
              >
                {name}
              </span>
            </button>
          );
        })}
      </div>
      {!signedIn && <div className="text-body-s text-t3 px-4 py-3 border-t border-ln">{t('appearance.guestHint')}</div>}
    </div>
  );
};
