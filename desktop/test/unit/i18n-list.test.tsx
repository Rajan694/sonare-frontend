import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import i18n from '../../src/i18n';
import { joinNames } from '../../../shared/i18n/joinNames';
import { YouMayLike } from '../../src/components/ai/YouMayLike';
import { clearSession, setSession } from '../../src/api/auth';
import { renderWithProviders, makeStore } from '../helpers/render';
import { useMockServer } from '../helpers/server';
import { makeTrack, testUser } from '../helpers/fixtures';

useMockServer();

describe('names joined in the app language', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });
  afterEach(async () => {
    clearSession();
    await i18n.changeLanguage('en');
  });

  it('WEB-I18N-LIST-001 English joins with "and"; British and Indian English skip the last comma', () => {
    expect(joinNames(['A', 'B', 'C'], 'en-GB')).toBe('A, B and C');
    expect(joinNames(['A', 'B', 'C'], 'en-IN')).toBe('A, B and C');
    expect(joinNames(['A', 'B'], 'en')).toBe('A and B');
  });

  it('WEB-I18N-LIST-002 Spanish, Portuguese, Hindi, Bengali and Punjabi use their own "and"', () => {
    expect(joinNames(['A', 'B', 'C'], 'es')).toBe('A, B y C');
    expect(joinNames(['A', 'B', 'C'], 'pt')).toBe('A, B e C');
    expect(joinNames(['A', 'B'], 'hi')).toBe('A और B');
    expect(joinNames(['A', 'B'], 'bn')).toBe('A এবং B');
    expect(joinNames(['A', 'B'], 'pa')).toBe('A ਅਤੇ B');
  });

  it('WEB-I18N-LIST-003 one name is that name; no names is empty', () => {
    expect(joinNames(['Arijit Singh'], 'es')).toBe('Arijit Singh');
    expect(joinNames([], 'hi')).toBe('');
  });

  it('WEB-I18N-LIST-004 the You may like line joins its artists in the app language', async () => {
    await i18n.changeLanguage('es');
    setSession('acc-1', 'ref-1', testUser);
    const store = makeStore({
      available: true,
      youMayLike: {
        userId: testUser.id,
        generatedAt: 1,
        basedOn: ['Arijit Singh', 'Shreya Ghoshal', 'Jubin Nautiyal'],
        songs: [1, 2, 3].map((n) => ({ track: makeTrack({ id: `yt:s${n}`, title: `Song ${n}` }) })),
      },
    });
    renderWithProviders(<YouMayLike exclude={[]} onPlay={() => {}} />, { store });
    expect(await screen.findByText('Basado en Arijit Singh, Shreya Ghoshal y Jubin Nautiyal')).toBeInTheDocument();
  });
});
