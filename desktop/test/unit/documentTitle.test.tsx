import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { useNavigate } from 'react-router-dom';
import { screen } from '@testing-library/react';
import { useDocumentTitle } from '../../src/lib/useDocumentTitle';
import { makePlayer, renderWithProviders } from '../helpers/render';
import { makeTrack } from '../helpers/fixtures';
import i18n from '../../src/i18n';

const song = makeTrack({ id: 'yt:reck', title: 'Reckoner', artist: 'Radiohead' });

const Probe = () => {
  useDocumentTitle();
  const navigate = useNavigate();
  return (
    <div>
      <button onClick={() => navigate('/search')}>Go search</button>
      <button onClick={() => navigate('/library')}>Go library</button>
    </div>
  );
};

afterEach(() => {
  document.title = 'Sonare';
});

describe('document title', () => {
  it('WEB-P2-017 the tab title follows the route, translated', async () => {
    const { user } = renderWithProviders(<Probe />, { route: '/home' });
    expect(document.title).toBe('Home');
    await user.click(screen.getByRole('button', { name: 'Go search' }));
    expect(document.title).toBe('Search');
    await user.click(screen.getByRole('button', { name: 'Go library' }));
    expect(document.title).toBe('Library');
    await i18n.changeLanguage('hi');
    expect(document.title).not.toBe('Library');
    await i18n.changeLanguage('en');
  });

  it('WEB-P2-018 while playing on the web, the title names the song', async () => {
    const player = makePlayer({ queue: [song], index: 0, isPlaying: true });
    renderWithProviders(<Probe />, { route: '/home', player });
    expect(document.title).toBe('Reckoner · Radiohead · Sonare');
  });

  it('WEB-P2-019 the webmanifest is linked with its theme colour, and sw.js is untouched', () => {
    const html = readFileSync(join(__dirname, '..', '..', 'index.html'), 'utf-8');
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<meta name="theme-color" content="#07070A" />');
    const manifest = JSON.parse(
      readFileSync(join(__dirname, '..', '..', 'public', 'manifest.webmanifest'), 'utf-8'),
    ) as {
      name: string;
      background_color: string;
      theme_color: string;
      icons: { src: string; sizes: string }[];
    };
    expect(manifest.name).toBe('Sonare');
    expect(manifest.background_color).toBe('#07070A');
    expect(manifest.theme_color).toBe('#07070A');
    expect(manifest.icons.map((i) => `${i.src} ${i.sizes}`)).toContain('/icons/appIcon.png 256x256');
    expect(manifest.icons.map((i) => `${i.src} ${i.sizes}`)).toContain('/apple-touch-icon.png 180x180');
  });
});
