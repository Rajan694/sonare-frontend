import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import i18n from '../../src/i18n';
import Settings from '../../src/screens/Settings';
import SignIn from '../../src/screens/SignIn';
import ResetPassword from '../../src/screens/ResetPassword';
import { requireAccount } from '../../src/api/accountGate';
import { clearSession } from '../../src/api/auth';
import { renderWithProviders } from '../helpers/render';
import { useFakeHindi } from '../helpers/fakeHindi';
import { chooseOption } from '../helpers/dialogs';
import { API, http, HttpResponse, useMockServer } from '../helpers/server';

const toast = vi.hoisted(() => vi.fn());
vi.mock('../../src/store/toasts', () => ({ showToast: toast, dismissToast: () => {}, useToasts: () => [] }));
vi.mock('../../src/storage/downloads', () => ({
  downloads: {},
  useDownloads: () => ({ ready: true, items: [], byId: new Map(), activeCount: 0 }),
  useDownload: () => undefined,
  downloadProgress: () => null,
}));
// One object, as the real store keeps: a fresh one per read would redraw Settings forever.
const location = vi.hoisted(() => ({ kind: 'browser', label: 'Browser downloads' }));
vi.mock('../../src/storage/downloadTargets', () => ({
  canPickWebFolder: true,
  loadLocation: async () => {},
  getLocation: () => location,
  subscribeLocation: () => () => {},
  chooseLocation: async () => true,
  resetLocation: async () => {},
}));

// Settings → About asks for the app builds on every open.
const noReleases = http.get(`${API}/releases`, () => HttpResponse.json({ items: [] }));
useMockServer(noReleases);

useFakeHindi(['settings', 'auth', 'common']);

beforeEach(() => {
  clearSession();
  localStorage.clear();
});

afterEach(() => vi.clearAllMocks());

describe('settings and account i18n', () => {
  it('WEB-I18N-SETTINGS-001 Settings screen renders the fake Hindi bundle', async () => {
    renderWithProviders(<Settings />, { route: '/settings?section=account' });

    expect(screen.getAllByText('«Listening as a guest»').length).toBeGreaterThan(0);
    expect(screen.getAllByText('«Create account»').length).toBeGreaterThan(0);
    expect(screen.getAllByText('«Language»').length).toBeGreaterThan(0);
    expect(screen.getAllByText('«Streaming quality»').length).toBeGreaterThan(0);
  });

  it('WEB-I18N-SETTINGS-002 Sign in screen renders the fake Hindi bundle', async () => {
    renderWithProviders(<SignIn />, { route: '/signin' });

    expect(screen.getByRole('heading', { name: '«Sign in»' })).toBeInTheDocument();
    expect(
      screen.getByText('«Your playlists, favourites and history sync to your Sonare account.»'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('«Email»')).toBeInTheDocument();
    expect(screen.getByLabelText('«Password»')).toBeInTheDocument();
  });

  it('WEB-I18N-SETTINGS-003 Reset password screen renders the fake Hindi bundle', async () => {
    renderWithProviders(<ResetPassword />, { route: '/reset-password' });

    expect(screen.getByRole('heading', { name: '«Set a new password»' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '«This link is incomplete. Open the link from the email again, or ask for a new one.»',
    );
  });

  it('WEB-I18N-SETTINGS-004 account gate dialog copy comes from the fake Hindi bundle', async () => {
    renderWithProviders(<span />);

    requireAccount('Save songs you love.', () => {});

    expect(await screen.findByText('«Create a free account»')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '«Create account»' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '«Not now»' })).toBeInTheDocument();
  });

  it('WEB-I18N-SETTINGS-005 picking a language in Settings redraws the app in it at once; names stay in their own script', async () => {
    await i18n.changeLanguage('en');
    const { user, container } = renderWithProviders(<Settings />, { route: '/settings?section=language' });
    // Settings draws its phone and wide layouts side by side; use the wide one.
    const wide = within(container.firstElementChild!.children[1] as HTMLElement);
    await chooseOption(user, 'App language', 'हिन्दी', wide);
    expect(await wide.findByRole('button', { name: '«App language»' })).toHaveTextContent('हिन्दी');
    expect(i18n.language).toBe('hi');
  });
});
