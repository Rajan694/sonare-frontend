import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { AppearanceSection } from '../../src/screens/settings/AppearanceSection';
import { clearSession, setSession } from '../../src/api/auth';
import { getSettings, updateSettings } from '../../src/storage/settings';
import { renderWithProviders } from '../helpers/render';
import { useMockServer } from '../helpers/server';
import { testUser } from '../helpers/fixtures';

useMockServer();

afterEach(() => {
  act(() => {
    updateSettings({ theme: 'dark' });
    clearSession();
  });
});

describe('Settings > Appearance', () => {
  it('WEB-APPEAR-001 a guest sees the default theme chosen and cannot pick another', () => {
    updateSettings({ theme: 'vinyl' });
    renderWithProviders(<AppearanceSection />);
    expect(screen.getByRole('radio', { name: /Sonare Dark/ })).toHaveAttribute('aria-checked', 'true');
    const vinyl = screen.getByRole('radio', { name: /Retro Vinyl/ });
    expect(vinyl).toHaveAttribute('aria-checked', 'false');
    expect(vinyl).toBeDisabled();
    expect(screen.getByText(/sign in/i)).toBeInTheDocument();
  });

  it('WEB-APPEAR-002 a signed-in user picks a theme by click and moves between them with the arrows', () => {
    setSession('a', 'r', testUser);
    renderWithProviders(<AppearanceSection />);
    fireEvent.click(screen.getByRole('radio', { name: /Retro Vinyl/ }));
    expect(getSettings().theme).toBe('vinyl');
    expect(screen.getByRole('radio', { name: /Retro Vinyl/ })).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'ArrowDown' });
    expect(getSettings().theme).toBe('brutal');
    const brutal = screen.getByRole('radio', { name: /Neo-brutalist/ });
    expect(brutal).toHaveAttribute('aria-checked', 'true');
    expect(brutal).toHaveFocus();

    // Up from the first theme wraps round to the last.
    fireEvent.click(screen.getByRole('radio', { name: /Sonare Dark/ }));
    fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'ArrowUp' });
    expect(getSettings().theme).toBe('brutal');
  });

  it('WEB-APPEAR-004 lists all five themes in order with description as title', () => {
    setSession('a', 'r', testUser);
    renderWithProviders(<AppearanceSection />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(5);
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual([
      'Sonare Dark',
      'Glass',
      'Adaptive',
      'Retro Vinyl',
      'Neo-brutalist',
    ]);
    expect(radios.map((r) => r.getAttribute('data-testid'))).toEqual([
      'theme-option-dark',
      'theme-option-glass',
      'theme-option-adaptive',
      'theme-option-vinyl',
      'theme-option-brutal',
    ]);
    expect(radios[0]).toHaveAttribute('title', 'Black, with green and gold accents');
    expect(radios[0]).toHaveAttribute('aria-description', 'Black, with green and gold accents');
    expect(radios[4]).toHaveAttribute('title', 'Square corners, thick black lines and bold colour');
  });
});
