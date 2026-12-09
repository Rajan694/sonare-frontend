import React from 'react';
import { render } from '@testing-library/react-native';
import { i18n } from '../src/i18n';
import { joinNames } from '../../shared/i18n/joinNames';
import { YouMayLike } from '../src/components/ai/YouMayLike';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { useAiStore } from '../src/store/ai';
import { alice, makeTrack } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

describe('Mobile names joined in the app language', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('MOB-I18N-LIST-001 English joins with "and"; Indian English skips the last comma', () => {
    expect(joinNames(['A', 'B', 'C'], 'en-IN')).toBe('A, B and C');
    expect(joinNames(['A', 'B'], 'en')).toBe('A and B');
  });

  it('MOB-I18N-LIST-002 Spanish, Portuguese, Hindi, Bengali and Punjabi use their own "and"', () => {
    expect(joinNames(['A', 'B', 'C'], 'es')).toBe('A, B y C');
    expect(joinNames(['A', 'B', 'C'], 'pt')).toBe('A, B e C');
    expect(joinNames(['A', 'B'], 'hi')).toBe('A और B');
    expect(joinNames(['A', 'B'], 'bn')).toBe('A এবং B');
    expect(joinNames(['A', 'B'], 'pa')).toBe('A ਅਤੇ B');
  });

  it('MOB-I18N-LIST-003 one name is that name; no names is empty', () => {
    expect(joinNames(['Arijit Singh'], 'es')).toBe('Arijit Singh');
    expect(joinNames([], 'hi')).toBe('');
  });

  it('MOB-I18N-LIST-004 the You may like line joins its artists in the app language', async () => {
    await i18n.changeLanguage('es');
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    useModeStore.setState({ mode: 'online' });
    useAiStore.setState({
      available: true,
      youMayLike: {
        userId: alice.id,
        generatedAt: 1,
        basedOn: ['Arijit Singh', 'Shreya Ghoshal', 'Jubin Nautiyal'],
        songs: [1, 2, 3].map((n) => ({ track: makeTrack({ id: `yt:s${n}`, title: `Song ${n}` }) })),
      },
    });
    const screen = render(<YouMayLike exclude={[]} />);
    expect(await screen.findByText('Basado en Arijit Singh, Shreya Ghoshal y Jubin Nautiyal')).toBeTruthy();
    screen.unmount();
    useAiStore.setState({ youMayLike: null });
    useAuthStore.setState({ status: 'guest', user: null } as never);
  });
});
