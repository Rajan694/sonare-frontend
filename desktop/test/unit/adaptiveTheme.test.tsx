import React from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEMES, adaptiveColors } from '../../../shared/theme/tokens';
import { hexHue } from '../../../shared/color/artColor';
import { applyTheme, setAdaptiveTint } from '../../src/lib/theme';
import { AdaptiveTint } from '../../src/hooks/useAdaptiveTint';

const state = vi.hoisted(() => ({
  theme: 'adaptive' as string,
  user: { id: 'u1' } as object | null,
  track: { id: 't1', source: 'youtube', thumbnail: 'https://img/t1.jpg' } as object | null,
  color: '#e07020' as string | null,
  coverAsked: [] as (string | null | undefined)[],
}));

vi.mock('../../src/storage/settings', () => ({ useSettings: () => ({ theme: state.theme }) }));
vi.mock('../../src/api/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/api/hooks')>()),
  useAuth: () => ({ user: state.user, ready: true }),
}));
vi.mock('../../src/store/playerContext', () => ({ usePlayerStore: () => ({ currentTrack: state.track }) }));
vi.mock('../../src/components/music/Artwork', () => ({
  trackArtwork: (t: { thumbnail?: string }) => t.thumbnail,
}));
vi.mock('../../src/lib/useArtColor', () => ({
  useArtColor: (src?: string | null) => {
    state.coverAsked.push(src);
    return src ? state.color : null;
  },
}));

const root = () => document.documentElement;
const bg = () => root().style.getPropertyValue('--color-bg');
const meta = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;
const tinted = adaptiveColors(hexHue('#e07020')!);

beforeEach(() => {
  Object.assign(state, {
    theme: 'adaptive',
    user: { id: 'u1' },
    track: { id: 't1', source: 'youtube', thumbnail: 'https://img/t1.jpg' },
    color: '#e07020',
    coverAsked: [],
  });
});

afterEach(() => {
  act(() => setAdaptiveTint(null));
  applyTheme('dark');
});

describe('adaptive theme tint', () => {
  it('WEB-ADAPT-001 adaptive + coloured cover tints --color-* vars and theme-color from the hue', () => {
    applyTheme('adaptive');
    render(<AdaptiveTint />);
    expect(bg()).toBe(tinted.bg);
    expect(root().style.getPropertyValue('--color-s2')).toBe(tinted.s2);
    expect(meta()).toBe(tinted.bg);
    // Accents stay fixed.
    expect(root().style.getPropertyValue('--color-acc')).toBe(THEMES.adaptive.colors.acc);
  });

  it('WEB-ADAPT-002 non-adaptive theme gets no adaptive tint and never reads the cover', () => {
    state.theme = 'vinyl';
    applyTheme('vinyl');
    render(<AdaptiveTint />);
    expect(bg()).toBe(THEMES.vinyl.colors.bg);
    expect(state.coverAsked.every((s) => s == null)).toBe(true);
  });

  it('WEB-ADAPT-003 adaptive with no track keeps the resting adaptive tokens', () => {
    state.track = null;
    applyTheme('adaptive');
    render(<AdaptiveTint />);
    expect(bg()).toBe(THEMES.adaptive.colors.bg);
    expect(meta()).toBe(THEMES.adaptive.colors.bg);
  });

  it('WEB-ADAPT-004 switching away from adaptive leaves no adaptive colours behind, and back re-tints', () => {
    applyTheme('adaptive');
    const view = render(<AdaptiveTint />);
    expect(bg()).toBe(tinted.bg);
    // AppRoot applies the new theme after the tint's effect (parents run last).
    state.theme = 'dark';
    view.rerender(<AdaptiveTint />);
    applyTheme('dark');
    expect(bg()).toBe(THEMES.dark.colors.bg);
    expect(meta()).toBe(THEMES.dark.colors.bg);
    state.theme = 'adaptive';
    view.rerender(<AdaptiveTint />);
    applyTheme('adaptive');
    expect(bg()).toBe(tinted.bg);
  });

  it('WEB-ADAPT-005 adaptive + colourless cover keeps resting colours', () => {
    state.color = null;
    applyTheme('adaptive');
    render(<AdaptiveTint />);
    expect(bg()).toBe(THEMES.adaptive.colors.bg);
  });

  it('WEB-ADAPT-006 applyTheme keeps the non-colour tokens (radius, display font) for every theme', () => {
    applyTheme('vinyl');
    expect(root().style.getPropertyValue('--font-display')).toContain('Fraunces');
    applyTheme('adaptive');
    expect(root().style.getPropertyValue('--radius-sm')).toBe(`${THEMES.adaptive.radius.sm}px`);
  });
});
