import { describe, expect, it } from 'vitest';
import { errorText } from '../../src/i18n';
import { ApiError } from '../../../shared/api/client';
import { AppError } from '../../../shared/i18n/errorText';
import { useFakeHindi } from '../helpers/fakeHindi';

describe('errorText in English', () => {
  it('WEB-I18N-ERR-001 a rate limit says how many minutes to wait, rounded up, or just "later"', () => {
    expect(errorText(new ApiError('Too many attempts', 429, 'RATE_LIMITED', 30))).toBe(
      'Too many tries. Try again in 1 minute.',
    );
    expect(errorText(new ApiError('Too many attempts', 429, 'RATE_LIMITED', 61))).toBe(
      'Too many tries. Try again in 2 minutes.',
    );
    expect(errorText(new ApiError('Too many attempts', 429, 'RATE_LIMITED'))).toBe('Too many tries. Try again later.');
  });

  it("WEB-I18N-ERR-002 a code the app has no text for keeps the server's message; no code gives the fallback", () => {
    expect(errorText(new ApiError('Album not found', 404, 'NOT_FOUND'))).toBe('Album not found');
    expect(errorText(new ApiError('Request failed (500)', 500), 'Could not save')).toBe('Could not save');
    expect(errorText(new ApiError('Request failed (500)', 500))).toBe('Something went wrong. Try again in a moment.');
    expect(errorText('weird')).toBe('Something went wrong. Try again in a moment.');
    expect(errorText(new Error('The part file is gone'))).toBe('The part file is gone');
  });
});

describe('errorText in a stand-in Hindi', () => {
  useFakeHindi(['errors']);

  it('WEB-I18N-ERR-003 a server code and an app code read in the app language, with their values filled in', () => {
    expect(errorText(new ApiError('Invalid email or password', 401, 'INVALID_CREDENTIALS'))).toBe(
      '«Wrong email or password.»',
    );
    expect(errorText(new AppError('FOLDER_PERMISSION', 'Allow access', { folder: 'Music' }))).toBe(
      '«Allow Sonare to use the "Music" folder to continue»',
    );
  });

  it('WEB-I18N-ERR-004 a request that never got an answer says the server is unreachable', () => {
    expect(errorText(new TypeError('Failed to fetch'))).toBe("«Can't reach the Sonare server. Try again.»");
  });

  it("WEB-I18N-ERR-005 the app's own English messages give way to the fallback in other languages", () => {
    expect(errorText(new Error('The part file is gone'))).toBe('«Something went wrong. Try again in a moment.»');
    expect(errorText(new Error('The part file is gone'), 'Fallback')).toBe('Fallback');
  });
});
