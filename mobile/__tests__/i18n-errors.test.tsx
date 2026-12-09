import React from 'react';
import { render } from '@testing-library/react-native';
import * as NetInfo from '@react-native-community/netinfo';
import { errorText } from '../src/i18n';
import { ApiError } from '../src/data/api';
import { NetworkError } from '../src/data/http';
import { AppError } from '../../shared/i18n/errorText';
import { StateView } from '../src/components/ui/StateView';
import { useFakeHindi } from '../test-utils/fakeHindi';

describe('errorText in English', () => {
  it('MOB-I18N-ERR-001 a rate limit says how many minutes to wait, rounded up, or just "later"', () => {
    expect(errorText(new ApiError('Too many attempts', 429, 'RATE_LIMITED', 30))).toBe(
      'Too many tries. Try again in 1 minute.',
    );
    expect(errorText(new ApiError('Too many attempts', 429, 'RATE_LIMITED', 61))).toBe(
      'Too many tries. Try again in 2 minutes.',
    );
    expect(errorText(new ApiError('Too many attempts', 429, 'RATE_LIMITED'))).toBe('Too many tries. Try again later.');
  });

  it("MOB-I18N-ERR-002 a code the app has no text for keeps the server's message; no code gives the fallback", () => {
    expect(errorText(new ApiError('Album not found', 404, 'NOT_FOUND'))).toBe('Album not found');
    expect(errorText(new ApiError('Request failed (500)', 500), 'Could not save')).toBe('Could not save');
    expect(errorText('weird')).toBe('Something went wrong. Try again in a moment.');
    expect(errorText(new Error('The part file is gone'))).toBe('The part file is gone');
  });
});

describe('errorText in a stand-in Hindi', () => {
  useFakeHindi(['errors']);
  beforeEach(() => {
    (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  });

  it('MOB-I18N-ERR-003 a server code and an app code read in the app language, with their values filled in', () => {
    expect(errorText(new ApiError('Invalid email or password', 401, 'INVALID_CREDENTIALS'))).toBe(
      '«Wrong email or password.»',
    );
    expect(errorText(new AppError('VIDEO_ONLY', 'Only a video stream'))).toBe(
      '«Only a video stream is available for this song right now. Try again later.»',
    );
  });

  it('MOB-I18N-ERR-004 a request that never got an answer says the server is unreachable', () => {
    expect(errorText(new NetworkError())).toBe("«Can't reach the Sonare server. Try again.»");
    expect(errorText(new NetworkError('Network request timed out'))).toBe(
      "«Can't reach the Sonare server. Try again.»",
    );
  });

  it("MOB-I18N-ERR-005 the app's own English gives way to the fallback; a list's error reads in the app language", () => {
    expect(errorText(new Error('The part file is gone'))).toBe('«Something went wrong. Try again in a moment.»');
    expect(errorText(new Error('The part file is gone'), 'Fallback')).toBe('Fallback');
    const coded = render(<StateView error={new ApiError('Playlist not found', 404, 'PLAYLIST_NOT_FOUND')} />);
    expect(coded.getByText('«This playlist no longer exists.»')).toBeTruthy();
    const given = render(<StateView error={new Error('x')} message="Already translated" />);
    expect(given.getByText('Already translated')).toBeTruthy();
  });
});
