import { filesystem } from '@neutralinojs/lib';
import { updateDevicePrefs } from '../storage/devicePrefs';

// What the Windows setup asked for (installer/windows-setup.nsi): it writes setup.ini beside
// Sonare.exe when someone unticks "Send error reports", or runs it with /ERRORREPORTS=0 or =1.
//
//   [Sonare]
//   ErrorReports=0
//   Written=2026-12-16 18:04:31
//
// The app applies a file once: it remembers the one it applied, so turning reports back on in
// Settings sticks, and an update (which doesn't write the file) changes nothing. A new install
// that writes the file again applies again.

const APPLIED_KEY = 'sonare_setup_applied';

export interface SetupOptions {
  errorReports?: boolean;
  /** When the setup wrote the file; tells one install's choice from the next. */
  written: string;
}

/** The [Sonare] values the app knows; anything else in the file is ignored. */
export const parseSetupIni = (text: string): SetupOptions => {
  const value = (key: string): string | undefined =>
    new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*(.*?)[ \\t]*$`, 'im').exec(text)?.[1];
  const reports = value('ErrorReports');
  return {
    errorReports: reports === '1' ? true : reports === '0' ? false : undefined,
    written: value('Written') ?? '',
  };
};

/** Reads setup.ini, if the setup left one this app hasn't applied yet, into the device prefs. */
export const applySetupOptions = async (): Promise<void> => {
  if (window.NL_OS !== 'Windows') return;
  let text: string;
  try {
    text = await filesystem.readFile(`${window.NL_PATH ?? '.'}/setup.ini`);
  } catch {
    return; // No file: a portable copy, or a setup that kept the defaults.
  }
  const options = parseSetupIni(text);
  if (options.errorReports === undefined) return;
  const stamp = `${options.errorReports ? 1 : 0}|${options.written}`;
  try {
    if (localStorage.getItem(APPLIED_KEY) === stamp) return;
    localStorage.setItem(APPLIED_KEY, stamp);
  } catch {
    // Storage blocked: apply for this session.
  }
  updateDevicePrefs({ errorReports: options.errorReports });
};
