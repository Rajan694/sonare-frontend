import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { UpdateDot, UpdatePrompt, resetUpdatePromptForTesting } from '../../src/components/layout/UpdateNotice';
import Topbar from '../../src/components/layout/Topbar';
import { CAPS } from '../../src/lib/caps';
import { checkForUpdate, downloadUpdate } from '../../src/storage/appUpdate';
import type { AppRelease } from '../../src/types';
import { makeStore, renderWithProviders } from '../helpers/render';
import { useMockServer } from '../helpers/server';

vi.mock('../../src/storage/appUpdate', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/storage/appUpdate')>()),
  checkForUpdate: vi.fn(),
  downloadUpdate: vi.fn(() => new Promise(() => {})),
}));

useMockServer();

const release: AppRelease = {
  id: '9',
  platform: 'linux',
  format: 'appimage',
  version: '1.6.0',
  fileName: 'sonare-v1.6.0.AppImage',
  sizeBytes: 90 * 1024 * 1024,
  sha256: null,
  notes: '## Fixes\n- Lyrics stay in sync',
  uploadedAt: '2026-12-07T00:00:00Z',
};

const appUpdates = CAPS.appUpdates;
beforeEach(() => {
  (CAPS as { appUpdates: boolean }).appUpdates = true;
  resetUpdatePromptForTesting();
  vi.mocked(checkForUpdate).mockResolvedValue({ latest: release, update: release });
});
afterEach(() => {
  (CAPS as { appUpdates: boolean }).appUpdates = appUpdates;
  vi.clearAllMocks();
});

describe('update reminder (desktop window)', () => {
  it('WEB-UPD-001 on opening, a newer build pops up its changes; Download starts it and opens About', async () => {
    const { user, location, store } = renderWithProviders(
      <>
        <UpdatePrompt />
        <UpdateDot />
      </>,
    );
    const dialog = await screen.findByRole('dialog');
    expect(screen.getByText('Sonare 1.6.0 is available')).toBeInTheDocument();
    expect(screen.getByText('Lyrics stay in sync')).toBeInTheDocument();
    expect(screen.getByTestId('update-dot')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(downloadUpdate).toHaveBeenCalledWith(release, expect.any(Function));
    expect(store.getState().update.status).toBe('downloading');
    expect(location()).toBe('/settings?section=about');
  });

  it('WEB-UPD-002 "Later" closes it and keeps the red dot; it asks once per launch', async () => {
    const store = makeStore();
    const first = renderWithProviders(<UpdatePrompt />, { store });
    await screen.findByRole('dialog');
    await first.user.click(screen.getByRole('button', { name: 'Later' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    first.unmount();

    // The shell switching layout mounts the prompt again: no second check, no second popup.
    renderWithProviders(
      <>
        <UpdatePrompt />
        <UpdateDot />
      </>,
      { store },
    );
    expect(screen.getByTestId('update-dot')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it('WEB-UPD-003 up to date: no popup and no dot; the profile button says nothing extra', async () => {
    vi.mocked(checkForUpdate).mockResolvedValue({ latest: release, update: null });
    const { store } = renderWithProviders(
      <>
        <UpdatePrompt />
        <Topbar />
      </>,
    );
    await waitFor(() => expect(store.getState().update.status).toBe('current'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('update-dot')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Profile and settings' })).toBeInTheDocument();
  });

  it('WEB-UPD-004 the profile button carries the dot and says an update is available', async () => {
    renderWithProviders(
      <>
        <UpdatePrompt />
        <Topbar />
      </>,
    );
    const profile = await screen.findByRole('button', { name: 'Profile and settings · Update available' });
    expect(profile.querySelector('[data-testid="update-dot"]')).not.toBeNull();
  });

  it('WEB-UPD-005 Offline mode and the browser build never check', async () => {
    renderWithProviders(<UpdatePrompt />, { mode: 'offline' });
    (CAPS as { appUpdates: boolean }).appUpdates = false;
    renderWithProviders(<UpdatePrompt />);
    await new Promise((r) => setTimeout(r, 30));
    expect(checkForUpdate).not.toHaveBeenCalled();
  });
});
