import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18n from '../../src/i18n';
import { SpatialPresetCard } from '../../src/components/spatial/SpatialPresetCard';
import { Soundstage } from '../../src/components/spatial/Soundstage';
import Waveform from '../../src/components/music/Waveform';
import EqualizerBars from '../../src/components/music/EqualizerBars';
import { useFakeHindi } from '../helpers/fakeHindi';

useFakeHindi(['player']);

describe('player i18n (desktop)', () => {
  it('WEB-I18N-PLAYER-001 SpatialPresetCard renders translated preset text and decay', async () => {
    render(<SpatialPresetCard preset="concert" active={false} onSelect={() => {}} />);
    expect(screen.getByText('«Concert»')).toBeInTheDocument();
    expect(screen.getByText('«Wide live stage with natural presence and centred vocals»')).toBeInTheDocument();
    expect(screen.getByText('«1.5 s decay»')).toBeInTheDocument();
  });

  it('WEB-I18N-PLAYER-002 Soundstage readout and aria-valuetext use translated labels', async () => {
    render(<Soundstage custom={{ x: 0, y: 0.5, intensity: 50, ambience: 50, width: 50 }} onChange={() => {}} />);
    expect(screen.getByText('«Front» (0°)')).toBeInTheDocument();
    expect(screen.getByText('«Near» (50%)')).toBeInTheDocument();
    expect(screen.getByRole('application')).toHaveAttribute('aria-valuetext', '««Front», «near»»');
  });

  it('WEB-I18N-PLAYER-003 Waveform seek slider is labelled from the player bundle', async () => {
    render(<Waveform onSeek={() => {}} durationMs={60_000} />);
    expect(screen.getByRole('slider', { name: '«Seek»' })).toBeInTheDocument();
  });

  it('WEB-I18N-PLAYER-004 EqualizerBars announces playing and paused states', async () => {
    const { rerender } = render(<EqualizerBars playing />);
    expect(screen.getByLabelText('«Now playing»')).toBeInTheDocument();
    rerender(<EqualizerBars playing={false} />);
    expect(screen.getByLabelText('«Paused»')).toBeInTheDocument();
  });

  it('WEB-I18N-PLAYER-005 songs plural resolves one and other in English', () => {
    const en = i18n.getFixedT('en');
    expect(en('player:songs', { count: 1 })).toBe('1 song');
    expect(en('player:songs', { count: 2 })).toBe('2 songs');
    expect(en('player:songs', { count: 0 })).toBe('0 songs');
  });
});
