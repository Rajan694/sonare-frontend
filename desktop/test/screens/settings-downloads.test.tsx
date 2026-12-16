import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import Settings from '../../src/screens/Settings';
import Downloads from '../../src/screens/Downloads';
import { clearSession, setSession } from '../../src/api/auth';
import { getSettings, updateSettings } from '../../src/storage/settings';
import type { DownloadItem } from '../../src/storage/downloads';
import { makePlayer, renderWithProviders } from '../helpers/render';
import { API, http, HttpResponse, recordRequests, useMockServer, server } from '../helpers/server';
import { testUser } from '../helpers/fixtures';
import { answerConfirm, chooseOption, listGone, openOptions } from '../helpers/dialogs';
import { getDevicePrefs, updateDevicePrefs } from '../../src/storage/devicePrefs';

const h = vi.hoisted(() => {
  const state = {
    items: [] as DownloadItem[],
    location: { kind: 'browser', label: 'Browser downloads' } as { kind: string; label: string; custom?: boolean },
    listeners: new Set<() => void>(),
  };
  return {
    state,
    toast: vi.fn(),
    dl: {
      pause: vi.fn(async () => {}),
      resume: vi.fn(async () => {}),
      pauseAll: vi.fn(async () => {}),
      resumeAll: vi.fn(async () => {}),
      remove: vi.fn(async () => ({ fileDeleted: true }) as { fileDeleted: boolean; reason?: string }),
      saveAgain: vi.fn(async () => true),
      toTrack: (d: DownloadItem) => ({ id: d.id, title: d.title, artist: d.artist, source: 'server' }),
    },
    loc: {
      chooseLocation: vi.fn(async () => true),
      resetLocation: vi.fn(async () => {}),
    },
  };
});

// Downloads are the window's (CAPS.downloads); these tests drive its download controls.
const caps = vi.hoisted(() => ({ downloads: true }));
vi.mock('../../src/lib/caps', async (importOriginal) =>
  (await import('../helpers/caps')).capsWith(await importOriginal(), caps),
);
vi.mock('../../src/store/toasts', () => ({ showToast: h.toast, dismissToast: () => {}, useToasts: () => [] }));
vi.mock('../../src/storage/downloads', () => ({
  downloads: h.dl,
  useDownloads: () => ({
    ready: true,
    items: h.state.items,
    byId: new Map(h.state.items.map((i) => [i.id, i])),
    activeCount: h.state.items.filter((i) => i.status === 'queued' || i.status === 'downloading').length,
  }),
  useDownload: () => undefined,
  downloadProgress: (i: DownloadItem) => (i.totalBytes > 0 ? Math.min(1, i.receivedBytes / i.totalBytes) : null),
}));
vi.mock('../../src/storage/downloadTargets', () => ({
  canPickWebFolder: true,
  loadLocation: async () => {},
  getLocation: () => h.state.location,
  subscribeLocation: (fn: () => void) => {
    h.state.listeners.add(fn);
    return () => h.state.listeners.delete(fn);
  },
  chooseLocation: h.loc.chooseLocation,
  resetLocation: h.loc.resetLocation,
}));

// Settings → About asks for the app builds on every open.
const noReleases = http.get(`${API}/releases`, () => HttpResponse.json({ items: [] }));
useMockServer(noReleases);
const sent = (rec: ReturnType<typeof recordRequests>) => rec.paths().filter((p) => p !== 'GET /releases');

const MB = 1_000_000;
const item = (over: Partial<DownloadItem>): DownloadItem => {
  return {
    id: 'yt:x',
    title: 'Song',
    artist: 'Artist',
    artistId: '',
    album: null,
    albumId: null,
    durationMs: 1,
    status: 'done',
    quality: 'high',
    format: 'opus',
    target: 'browser',
    totalBytes: 0,
    receivedBytes: 0,
    addedAt: 1,
    ...over,
  };
};

beforeEach(() => {
  h.state.items = [];
  h.state.location = { kind: 'browser', label: 'Browser downloads' };
  updateSettings({
    streamQuality: 'high',
    downloadQuality: 'high',
    downloadFormat: 'opus',
    gapless: false,
    normalization: true,
  });
});
afterEach(() => {
  caps.downloads = true;
  clearSession();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

/**
 * Settings renders two layouts and CSS container queries show one: a stacked list on phones
 * and a section sidebar on wider screens. Tests look inside one of them.
 */
const openSettings = (route = '/settings') => {
  const utils = renderWithProviders(<Settings />, { route });
  const root = utils.container.firstElementChild!;
  const [phone, wide] = [root.children[0] as HTMLElement, root.children[1] as HTMLElement];
  // The phone layout scrolls the list of sections, under the chip row.
  const phoneList = phone.querySelector('[data-section]')!.parentElement as HTMLElement;
  return { ...utils, w: within(wide), phone: within(phone), phoneEl: phone, phoneList };
};

describe('settings', () => {
  it('WEB-SETTINGS-001 a guest is offered to create an account or sign in', async () => {
    const { user, location, w } = openSettings();
    expect(w.getByText('Listening as a guest')).toBeInTheDocument();
    await user.click(w.getByRole('button', { name: 'Create account' }));
    expect(location()).toBe('/signin');
  });

  it('WEB-SETTINGS-002 a signed-in user sees their profile and can sign out', async () => {
    setSession('acc', 'ref', testUser);
    const rec = recordRequests();
    server.use(http.post(`${API}/auth/logout`, () => new HttpResponse(null, { status: 204 })));
    const { user, w } = openSettings();
    expect(w.getByText('Test Listener')).toBeInTheDocument();
    expect(w.getByText('listener@sonare.test')).toBeInTheDocument();
    await user.click(w.getByRole('button', { name: 'Sign out' }));
    expect(await w.findByText('Listening as a guest')).toBeInTheDocument();
    rec.stop();
    expect(sent(rec)).toEqual(['POST /auth/logout']);
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Signed out' }));
  });

  it('WEB-SETTINGS-003 the web build shows no desktop-only sections, on either layout', () => {
    caps.downloads = false;
    const { w, phone } = openSettings();
    const nav = w.getAllByRole('button').map((b) => b.textContent);
    expect(nav).toEqual(expect.arrayContaining(['Account', 'Playback', 'Audio & effects', 'About']));
    expect(nav).not.toContain('Downloads');
    expect(nav).not.toContain('Connection mode');
    expect(nav).not.toContain('Library & scanning');
    // The phone layout stacks every section on one page.
    for (const title of ['Account', 'Playback', 'Audio & effects', 'About']) {
      expect(phone.getByText(title, { selector: '.text-overline' })).toBeInTheDocument();
    }
    expect(phone.queryByText('Downloads', { selector: '.text-overline' })).not.toBeInTheDocument();
    expect(phone.queryByText('Connection mode')).not.toBeInTheDocument();
    expect(w.queryByText('Music folders')).not.toBeInTheDocument();
    expect(phone.queryByText('Music folders')).not.toBeInTheDocument();
    expect(w.queryByRole('button', { name: 'Add folder' })).not.toBeInTheDocument();
    expect(phone.queryByRole('button', { name: 'Add folder' })).not.toBeInTheDocument();
    // Themes are not desktop-only: Appearance is there on both layouts.
    expect(nav).toContain('Appearance');
    expect(phone.getByText('Appearance', { selector: '.text-overline' })).toBeInTheDocument();
  });

  it('WEB-SETTINGS-004 playback: streaming quality and the two switches change the settings', async () => {
    const { user, w } = openSettings('/settings?section=playback');
    await chooseOption(user, 'Streaming quality', 'Low (data saver)', w);
    await user.click(w.getByRole('switch', { name: 'Toggle gapless playback' }));
    await user.click(w.getByRole('switch', { name: 'Toggle volume normalization' }));
    expect(getSettings()).toMatchObject({ streamQuality: 'low', gapless: true, normalization: false });
  });

  it('WEB-SETTINGS-005 choosing a section updates the address and shows it', async () => {
    const { user, location, w } = openSettings();
    await user.click(w.getByRole('button', { name: 'Downloads' }));
    expect(location()).toBe('/settings?section=downloads');
    expect(w.getByRole('button', { name: 'Download format' })).toHaveTextContent('Opus (.opus)');
    expect(w.queryByText('Listening as a guest')).not.toBeInTheDocument();
  });

  it('WEB-SETTINGS-006 download quality choices follow the file format', async () => {
    const { user, w } = openSettings('/settings?section=downloads');
    await user.click(w.getByRole('button', { name: 'Download quality' }));
    expect(openOptions()).toContain('High · about 150 kbps');
    await user.keyboard('{Escape}');
    await listGone();
    await chooseOption(user, 'Download format', 'AAC (.m4a)', w);
    expect(getSettings().downloadFormat).toBe('m4a');
    await user.click(w.getByRole('button', { name: 'Download quality' }));
    expect(openOptions()).toEqual(['Low · about 50 kbps', 'Normal · 128 kbps (same as High)', 'High · 128 kbps']);
    await user.click(screen.getByRole('option', { name: 'Low · about 50 kbps' }));
    expect(getSettings().downloadQuality).toBe('low');
  });

  it('WEB-SETTINGS-007 shows download progress counts and links to the Downloads page', () => {
    h.state.items = [item({ id: 'a', status: 'downloading' }), item({ id: 'b' }), item({ id: 'c' })];
    const { w } = openSettings('/settings?section=downloads');
    expect(w.getByText('1 in progress · 2 downloaded')).toBeInTheDocument();
    expect(w.getByRole('link', { name: /Manage downloads/ })).toHaveAttribute('href', '/downloads');
  });

  it('WEB-SETTINGS-008 choosing a download folder confirms it; cancelling says nothing; a failure is reported', async () => {
    const { user, w } = openSettings('/settings?section=downloads');
    expect(
      w.getByText("Your browser's Downloads folder. Choose a folder to let Sonare delete files too."),
    ).toBeInTheDocument();
    await user.click(w.getByRole('button', { name: 'Choose folder' }));
    await waitFor(() =>
      expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Download location changed' })),
    );
    h.toast.mockClear();
    h.loc.chooseLocation.mockResolvedValueOnce(false);
    await user.click(w.getByRole('button', { name: 'Choose folder' }));
    expect(h.toast).not.toHaveBeenCalled();
    h.loc.chooseLocation.mockRejectedValueOnce(new Error('Permission denied'));
    await user.click(w.getByRole('button', { name: 'Choose folder' }));
    await waitFor(() =>
      expect(h.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Could not change the location', description: 'Permission denied' }),
      ),
    );
  });

  it('WEB-SETTINGS-009 a picked folder shows its name and can be reset to the default', async () => {
    h.state.location = { kind: 'folder', label: 'Music', custom: true };
    const { user, w } = openSettings('/settings?section=downloads');
    expect(w.getByText('Music')).toBeInTheDocument();
    await user.click(w.getByRole('button', { name: 'Default' }));
    expect(h.loc.resetLocation).toHaveBeenCalled();
    expect(w.getByRole('button', { name: 'Change' })).toBeInTheDocument();
  });

  it('WEB-SETTINGS-011 audio: the lyrics language is chosen per device; there is no output row', async () => {
    const { user, w } = openSettings('/settings?section=audio');
    expect(w.getByRole('button', { name: 'Lyrics language' })).toHaveTextContent('Original (as released)');
    await user.click(w.getByRole('button', { name: 'Lyrics language' }));
    expect(openOptions()).toEqual(
      expect.arrayContaining(['English / Romanised', 'Hindi / Bhojpuri (Devanagari)', 'Punjabi (Gurmukhi)']),
    );
    await user.click(screen.getByRole('option', { name: 'Punjabi (Gurmukhi)' }));
    await listGone();
    expect(getDevicePrefs().lyricsScript).toBe('gurmukhi');
    expect(JSON.parse(localStorage.getItem('sonare_device_prefs')!)).toMatchObject({ lyricsScript: 'gurmukhi' });
    expect(w.getByRole('button', { name: 'Lyrics language' })).toHaveTextContent('Punjabi (Gurmukhi)');
    // Not an account setting: nothing goes to /me/settings.
    expect(getSettings()).not.toHaveProperty('lyricsScript');
    expect(w.queryByText('Audio output')).not.toBeInTheDocument();
    updateDevicePrefs({ lyricsScript: 'original' });
  });

  it('WEB-SETTINGS-020 language section exists and picking a language updates settings', async () => {
    const { user, w } = openSettings('/settings?section=language');
    expect(w.getByRole('button', { name: 'App language' })).toHaveTextContent('English');
    await user.click(w.getByRole('button', { name: 'App language' }));
    expect(openOptions()).toEqual(['English', 'हिन्दी', 'Español', 'Português', 'বাংলা', 'ਪੰਜਾਬੀ']);
    await user.click(screen.getByRole('option', { name: 'हिन्दी' }));
    await listGone();
    expect(getSettings().language).toBe('hi');
    // Every later updateSettings applies the saved language again.
    updateSettings({ language: null });
  });

  it('WEB-SETTINGS-013 phone layout renders quick-jump chips matching the active sections', () => {
    const { phone } = openSettings();
    const tabs = phone.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Account', 'Playback', 'Downloads', 'Audio & effects', 'Language', 'Appearance', 'About']);
    expect(phone.getByRole('tab', { name: 'Account' })).toHaveAttribute('aria-selected', 'true');
    expect(phone.getByRole('tab', { name: 'Account' })).toHaveClass('chip-on');
  });

  it('WEB-SETTINGS-021 the web build has no Downloads chip or section', () => {
    caps.downloads = false;
    const { phone, phoneEl } = openSettings();
    const tabs = phone.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Account', 'Playback', 'Audio & effects', 'Language', 'Appearance', 'About']);
    expect(phoneEl.querySelector('[data-section="downloads"]')).toBeNull();
  });

  it('WEB-SETTINGS-014 tapping a phone quick-jump chip calls scroll on that section', async () => {
    const { user, phone, phoneEl } = openSettings();
    const playbackSec = phoneEl.querySelector('[data-section="playback"]') as HTMLElement;
    expect(playbackSec).not.toBeNull();
    const scrollSpy = vi.fn();
    playbackSec.scrollIntoView = scrollSpy;

    await user.click(phone.getByRole('tab', { name: 'Playback' }));
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(phone.getByRole('tab', { name: 'Playback' })).toHaveAttribute('aria-selected', 'true');
    expect(phone.getByRole('tab', { name: 'Playback' })).toHaveClass('chip-on');
  });

  it('WEB-SETTINGS-015 ?section=playback starts with that chip highlighted and scrolls on open', () => {
    const original = Element.prototype.scrollIntoView;
    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;
    try {
      const { phone } = openSettings('/settings?section=playback');
      expect(phone.getByRole('tab', { name: 'Playback' })).toHaveAttribute('aria-selected', 'true');
      expect(phone.getByRole('tab', { name: 'Playback' })).toHaveClass('chip-on');
      expect(scrollSpy).toHaveBeenCalledWith({ block: 'start' });
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('WEB-SETTINGS-016 scrolling updates highlighted chip based on geometry and scrolls chip into view', () => {
    const { phone, phoneEl, phoneList } = openSettings();
    const chipRow = phoneEl.querySelector('[role="tablist"]') as HTMLElement;
    const accountSec = phoneEl.querySelector('[data-section="account"]') as HTMLElement;
    const playbackSec = phoneEl.querySelector('[data-section="playback"]') as HTMLElement;
    const downloadsSec = phoneEl.querySelector('[data-section="downloads"]') as HTMLElement;
    const audioSec = phoneEl.querySelector('[data-section="audio"]') as HTMLElement;
    const languageSec = phoneEl.querySelector('[data-section="language"]') as HTMLElement;
    const appearanceSec = phoneEl.querySelector('[data-section="appearance"]') as HTMLElement;
    const aboutSec = phoneEl.querySelector('[data-section="about"]') as HTMLElement;

    chipRow.getBoundingClientRect = () =>
      ({ bottom: 100, top: 50, left: 0, right: 300, width: 300, height: 50, x: 0, y: 50, toJSON: () => {} }) as DOMRect;
    accountSec.getBoundingClientRect = () =>
      ({
        top: -200,
        bottom: -50,
        left: 0,
        right: 300,
        width: 300,
        height: 150,
        x: 0,
        y: -200,
        toJSON: () => {},
      }) as DOMRect;
    playbackSec.getBoundingClientRect = () =>
      ({
        top: -40,
        bottom: 80,
        left: 0,
        right: 300,
        width: 300,
        height: 120,
        x: 0,
        y: -40,
        toJSON: () => {},
      }) as DOMRect;
    downloadsSec.getBoundingClientRect = () =>
      ({
        top: 90,
        bottom: 250,
        left: 0,
        right: 300,
        width: 300,
        height: 160,
        x: 0,
        y: 90,
        toJSON: () => {},
      }) as DOMRect;
    audioSec.getBoundingClientRect = () =>
      ({
        top: 300,
        bottom: 450,
        left: 0,
        right: 300,
        width: 300,
        height: 150,
        x: 0,
        y: 300,
        toJSON: () => {},
      }) as DOMRect;
    languageSec.getBoundingClientRect = () =>
      ({
        top: 400,
        bottom: 500,
        left: 0,
        right: 300,
        width: 300,
        height: 100,
        x: 0,
        y: 400,
        toJSON: () => {},
      }) as DOMRect;
    appearanceSec.getBoundingClientRect = () =>
      ({
        top: 450,
        bottom: 500,
        left: 0,
        right: 300,
        width: 300,
        height: 50,
        x: 0,
        y: 450,
        toJSON: () => {},
      }) as DOMRect;
    aboutSec.getBoundingClientRect = () =>
      ({
        top: 500,
        bottom: 650,
        left: 0,
        right: 300,
        width: 300,
        height: 150,
        x: 0,
        y: 500,
        toJSON: () => {},
      }) as DOMRect;

    const downloadsChip = phone.getByRole('tab', { name: 'Downloads' });
    const chipScrollSpy = vi.fn();
    downloadsChip.scrollIntoView = chipScrollSpy;

    act(() => {
      fireEvent.scroll(phoneList);
    });

    expect(downloadsChip).toHaveAttribute('aria-selected', 'true');
    expect(downloadsChip).toHaveClass('chip-on');
    expect(chipScrollSpy).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  });

  it('WEB-SETTINGS-017 opened with ?section=, scrolling past it moves the highlight and never pulls the page back', () => {
    const { phone, phoneEl, phoneList } = openSettings('/settings?section=playback');
    const playbackSec = phoneEl.querySelector('[data-section="playback"]') as HTMLElement;
    const sectionScroll = vi.fn();
    playbackSec.scrollIntoView = sectionScroll;
    const rect = (top: number) => ({ top, bottom: top + 100 }) as DOMRect;
    (phoneEl.querySelector('[role="tablist"]') as HTMLElement).getBoundingClientRect = () => rect(0);
    for (const [id, top] of [
      ['account', -400],
      ['playback', -250],
      ['downloads', -100],
      ['audio', 300],
      ['language', 450],
      ['appearance', 525],
      ['about', 600],
    ] as const) {
      (phoneEl.querySelector(`[data-section="${id}"]`) as HTMLElement).getBoundingClientRect = () => rect(top);
    }

    // The user scrolls the list themselves.
    act(() => {
      fireEvent.wheel(phoneList);
      fireEvent.scroll(phoneList);
    });
    act(() => {
      fireEvent.scroll(phoneList);
    });

    expect(phone.getByRole('tab', { name: 'Downloads' })).toHaveAttribute('aria-selected', 'true');
    expect(sectionScroll).not.toHaveBeenCalled();
  });

  it('WEB-SETTINGS-018 scrolled to the very bottom, the last section is highlighted even if its header never reached the top', () => {
    const { phone, phoneList } = openSettings();
    // About's header is still far down the screen, but the list can't scroll any further.
    (phoneList.querySelector('[data-section="about"]') as HTMLElement).getBoundingClientRect = () =>
      ({ top: 500, bottom: 600 }) as DOMRect;
    Object.defineProperties(phoneList, {
      scrollTop: { value: 900, configurable: true },
      clientHeight: { value: 700, configurable: true },
      scrollHeight: { value: 1600, configurable: true },
    });

    act(() => {
      fireEvent.scroll(phoneList);
    });

    expect(phone.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
  });

  it('WEB-SETTINGS-019 a tapped chip stays highlighted while the jump scrolls, until the user scrolls', async () => {
    const { user, phone, phoneList } = openSettings();
    (phoneList.querySelector('[data-section="audio"]') as HTMLElement).scrollIntoView = vi.fn();
    // Audio is near the end: the jump hits the bottom of the list, which alone would mean About.
    Object.defineProperties(phoneList, {
      scrollTop: { value: 900, configurable: true },
      clientHeight: { value: 700, configurable: true },
      scrollHeight: { value: 1600, configurable: true },
    });

    await user.click(phone.getByRole('tab', { name: 'Audio & effects' }));
    act(() => {
      fireEvent.scroll(phoneList);
    });
    expect(phone.getByRole('tab', { name: 'Audio & effects' })).toHaveAttribute('aria-selected', 'true');

    act(() => {
      fireEvent.wheel(phoneList);
      fireEvent.scroll(phoneList);
    });
    expect(phone.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('downloads page', () => {
  const open = (player = makePlayer()) => ({ ...renderWithProviders(<Downloads />, { player }), player });

  it('WEB-DLPAGE-001 with nothing downloaded it says so and where files go', () => {
    open();
    expect(screen.getByText('No downloads yet')).toBeInTheDocument();
    expect(screen.getByText(/saving to your browser's Downloads folder/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change' })).toHaveAttribute('href', '/settings?section=downloads');
  });

  it('WEB-DLPAGE-002 in-progress rows show their state, size and progress, with the right control', async () => {
    h.state.items = [
      item({ id: 'd1', title: 'Going', status: 'downloading', receivedBytes: 1 * MB, totalBytes: 2 * MB }),
      item({ id: 'd2', title: 'Waiting one', status: 'queued' }),
      item({ id: 'd3', title: 'Held', status: 'paused', receivedBytes: 3 * MB }),
      item({ id: 'd4', title: 'Broken', status: 'failed', error: 'Only a video stream is available' }),
    ];
    const { user } = open();
    expect(screen.getByText('2 active · 2 paused')).toBeInTheDocument();
    expect(screen.getByText('1 MB of 2 MB · 50%')).toBeInTheDocument();
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(screen.getByText('Paused · 3 MB')).toBeInTheDocument();
    expect(screen.getByText('Failed · Only a video stream is available')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pause Going' }));
    await user.click(screen.getByRole('button', { name: 'Resume Held' }));
    await user.click(screen.getByRole('button', { name: 'Retry Broken' }));
    expect(h.dl.pause).toHaveBeenCalledWith('d1');
    expect(h.dl.resume.mock.calls.map((c) => c[0])).toEqual(['d3', 'd4']);
    await user.click(screen.getByRole('button', { name: 'Pause all' }));
    await user.click(screen.getByRole('button', { name: 'Resume all' }));
    expect(h.dl.pauseAll).toHaveBeenCalled();
    expect(h.dl.resumeAll).toHaveBeenCalled();
  });

  it('WEB-DLPAGE-003 finished downloads are counted, and play as a queue of downloads', async () => {
    h.state.items = [
      item({ id: 'f1', title: 'First', totalBytes: 2 * MB, codec: 'opus', bitrateKbps: 160 }),
      item({ id: 'f2', title: 'Second', totalBytes: 1 * MB }),
    ];
    const { user, player } = open();
    expect(screen.getByText(/2 songs · 3 MB/)).toBeInTheDocument();
    expect(screen.getByText('opus 160 kbps · 2 MB · saved by the browser')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Play Second' }));
    const [track, queue] = vi.mocked(player.playTrack).mock.calls[0];
    expect(track.id).toBe('f2');
    expect(queue!.map((t) => t.id)).toEqual(['f1', 'f2']);
  });

  it('WEB-DLPAGE-004 "Save again" re-saves the kept copy, and explains when there is none', async () => {
    h.state.items = [item({ id: 'k1', title: 'Kept', copyKept: true })];
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Save Kept again' }));
    expect(h.dl.saveAgain).toHaveBeenCalledWith('k1');
    expect(h.toast).not.toHaveBeenCalled();
    h.dl.saveAgain.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Save Kept again' }));
    await waitFor(() =>
      expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't save it again" })),
    );
  });

  it('WEB-DLPAGE-005 deleting asks first, warns that the browser keeps its file, and reports the result', async () => {
    h.state.items = [item({ id: 'x1', title: 'Gone soon' })];
    h.dl.remove.mockResolvedValueOnce({
      fileDeleted: false,
      reason: 'Files saved by the browser have to be deleted from its Downloads folder',
    });
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Delete Gone soon' }));
    expect(await screen.findByRole('alertdialog', { name: 'Delete "Gone soon"?' })).toHaveTextContent(
      "Sonare can't delete files the browser saved; remove them from your Downloads folder.",
    );
    await answerConfirm(user, false);
    expect(h.dl.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete Gone soon' }));
    await answerConfirm(user, true);
    await waitFor(() =>
      expect(h.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Removed from downloads',
          description: 'Files saved by the browser have to be deleted from its Downloads folder',
        }),
      ),
    );
  });

  it('WEB-DLPAGE-006 cancelling an unfinished download needs no file warning', async () => {
    h.state.items = [item({ id: 'c1', title: 'Half', status: 'paused' })];
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Cancel Half' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete "Half"?' });
    // Only the title and the two buttons: there is no file to warn about.
    expect(within(dialog).queryByText(/folder/)).not.toBeInTheDocument();
    await answerConfirm(user, true);
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Download deleted' })));
  });

  it('WEB-DLPAGE-007 "Delete all" removes every finished download', async () => {
    h.state.items = [
      item({ id: 'a1', title: 'A' }),
      item({ id: 'a2', title: 'B' }),
      item({ id: 'p', title: 'Running', status: 'downloading' }),
    ];
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Delete all' }));
    expect(await answerConfirm(user, true)).toBe('Delete 2 downloads?');
    await waitFor(() => expect(h.dl.remove.mock.calls.map((c) => c[0])).toEqual(['a1', 'a2']));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Downloads deleted' })));
  });
});

describe('email verification in settings', () => {
  it('WEB-SETTINGS-010 an unverified user verifies with the emailed code or sends a new one; verified users see no prompt', async () => {
    setSession('acc', 'ref', { ...testUser, emailVerified: false });
    const rec = recordRequests();
    let typed: unknown;
    server.use(
      http.post(`${API}/auth/resend-verification`, () => HttpResponse.json({ ok: true })),
      http.post(`${API}/auth/verify-email-code`, async ({ request }) => {
        typed = ((await request.json()) as { code: string }).code;
        return typed === '123456'
          ? HttpResponse.json({ ok: true })
          : HttpResponse.json({ error: { code: 'INVALID_CODE', message: "That code isn't right." } }, { status: 400 });
      }),
    );
    const { user, w, unmount } = openSettings();
    expect(w.getByText('Email not verified')).toBeInTheDocument();
    await user.click(w.getByRole('button', { name: 'Send a new code' }));
    expect(await w.findByText(/A new code is on its way/)).toBeInTheDocument();

    const field = w.getByRole('textbox', { name: 'Verification code' });
    const verify = w.getByRole('button', { name: 'Verify' });
    expect(verify).toBeDisabled();
    await user.type(field, '654321');
    await user.click(verify);
    expect(await w.findByRole('alert')).toHaveTextContent("That code isn't right.");
    await user.clear(field);
    await user.type(field, '123 456');
    await user.click(w.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Email verified' })));
    expect(typed).toBe('123456');
    await waitFor(() => expect(w.queryByText('Email not verified')).not.toBeInTheDocument());
    rec.stop();
    expect(sent(rec)).toEqual([
      'POST /auth/resend-verification',
      'POST /auth/verify-email-code',
      'POST /auth/verify-email-code',
    ]);
    unmount();

    setSession('acc', 'ref', { ...testUser, emailVerified: true });
    const verified = openSettings();
    expect(verified.w.queryByText('Email not verified')).not.toBeInTheDocument();
  });
});

describe('about', () => {
  it('WEB-SETTINGS-012 the web build lists no app downloads (the intro page has them); "What\'s new" shows the latest release', async () => {
    server.use(
      http.get(`${API}/releases`, () =>
        HttpResponse.json({
          items: [
            {
              id: 'l',
              platform: 'linux',
              format: 'deb',
              version: '1.2.0',
              fileName: 'sonare-linux-x64.deb',
              sizeBytes: 1,
              sha256: null,
              notes: '## New\n- Faster search',
              uploadedAt: '2026-10-15T00:00:00Z',
              url: 'https://example.test/sonare-linux-x64.deb',
            },
          ],
        }),
      ),
    );
    const { w, user } = openSettings('/settings?section=about');
    expect(await w.findByText('About Sonare')).toBeInTheDocument();
    expect(w.getByText(/^Version \d+\.\d+\.\d+ · Offline-first music player$/)).toBeInTheDocument();
    expect(w.queryByText('Get Sonare')).toBeNull();
    expect(w.queryByRole('link', { name: /^Download / })).toBeNull();
    expect(w.queryByRole('button', { name: /^Download \./ })).toBeNull();
    await user.click(await w.findByRole('button', { name: "What's new" }));
    const dialog = await screen.findByRole('dialog', { name: "What's new in Sonare 1.2.0" });
    expect(within(dialog).getByText('Faster search')).toBeInTheDocument();
  });

  it('WEB-SETTINGS-022 Send error reports is on until the user turns it off, and the choice is kept', async () => {
    server.use(http.get(`${API}/releases`, () => HttpResponse.json({ items: [] })));
    // The section alone: Settings.tsx imports './settings', which a case-insensitive disk reads as itself.
    const { AboutSection } = await import('../../src/screens/settings/AboutSection');
    const { getByRole, user } = renderWithProviders(<AboutSection />, { route: '/settings?section=about' });
    const toggle = getByRole('switch', { name: 'Send error reports' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(getDevicePrefs().errorReports).toBe(false);
    expect(JSON.parse(localStorage.getItem('sonare_device_prefs')!).errorReports).toBe(false);
    updateDevicePrefs({ errorReports: true });
  });
});
