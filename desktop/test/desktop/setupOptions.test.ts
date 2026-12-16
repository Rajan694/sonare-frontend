import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFs, writeFile } from '../helpers/fakeNeutralino';
import { API, http, HttpResponse, server, useMockServer } from '../helpers/server';

vi.mock('@neutralinojs/lib', async () => (await import('../helpers/fakeNeutralino')).lib);

useMockServer();

const DIR = 'C:/Users/me/AppData/Local/Programs/Sonare';
const ini = (reports: string, written = '2026-12-16 18:04:31') =>
  `[Sonare]\r\nErrorReports=${reports}\r\nWritten=${written}\r\n`;

/** Fresh copies of the modules, as a new start of the app would load them. */
const start = async () => {
  vi.resetModules();
  return {
    ...(await import('../../src/lib/setupOptions')),
    ...(await import('../../src/storage/devicePrefs')),
    ...(await import('../../src/lib/errorReporting')),
  };
};

const reports = () => {
  const messages: string[] = [];
  server.use(
    http.post(`${API}/client-errors`, async ({ request }) => {
      messages.push(((await request.json()) as { message: string }).message);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return messages;
};

beforeEach(() => {
  resetFs();
  localStorage.clear();
  const win = window as unknown as { NL_MODE: string; NL_OS: string; NL_PATH: string };
  win.NL_MODE = 'window';
  win.NL_OS = 'Windows';
  win.NL_PATH = DIR;
});

describe('Windows setup options', () => {
  it('DSK-113 setup.ini gives the error-report choice; other values and keys are ignored', async () => {
    const { parseSetupIni } = await start();
    expect(parseSetupIni(ini('0'))).toEqual({ errorReports: false, written: '2026-12-16 18:04:31' });
    expect(parseSetupIni('[Sonare]\nErrorReports = 1\n')).toEqual({ errorReports: true, written: '' });
    expect(parseSetupIni('[Sonare]\nErrorReports=maybe\nTheme=dark\n')).toEqual({
      errorReports: undefined,
      written: '',
    });
    expect(parseSetupIni('')).toEqual({ errorReports: undefined, written: '' });
  });

  it('DSK-114 a setup that turned reports off turns the setting off once; turning it back on sticks', async () => {
    writeFile(`${DIR}/setup.ini`, ini('0'));
    let app = await start();
    expect(app.getDevicePrefs().errorReports).toBe(true);
    await app.applySetupOptions();
    expect(app.getDevicePrefs().errorReports).toBe(false);

    // The user turns reports on in Settings; the next start finds the same file.
    app.updateDevicePrefs({ errorReports: true });
    app = await start();
    await app.applySetupOptions();
    expect(app.getDevicePrefs().errorReports).toBe(true);

    // A new install that turned them off again applies again.
    writeFile(`${DIR}/setup.ini`, ini('0', '2027-01-02 09:00:00'));
    app = await start();
    await app.applySetupOptions();
    expect(app.getDevicePrefs().errorReports).toBe(false);
  });

  it('DSK-115 no setup.ini (a portable copy, or the setup kept the default), or not Windows: nothing changes', async () => {
    let app = await start();
    await app.applySetupOptions();
    expect(app.getDevicePrefs().errorReports).toBe(true);

    writeFile(`${DIR}/setup.ini`, ini('0'));
    (window as unknown as { NL_OS: string }).NL_OS = 'Linux';
    app = await start();
    await app.applySetupOptions();
    expect(app.getDevicePrefs().errorReports).toBe(true);
  });

  it("DSK-116 the Windows app holds error reports until it has read the setup's choice", async () => {
    const sent = reports();
    writeFile(`${DIR}/setup.ini`, ini('0'));
    let app = await start();
    app.reportError(new Error('before the check'));
    await new Promise((r) => setTimeout(r, 30));
    expect(sent).toEqual([]);
    await app.applySetupOptions().finally(app.setupOptionsChecked);
    app.reportError(new Error('after the check'));
    await new Promise((r) => setTimeout(r, 30));
    expect(sent).toEqual([]);

    // Turned on in Settings: reports go out from then on.
    app.updateDevicePrefs({ errorReports: true });
    app.reportError(new Error('turned on'));
    await vi.waitFor(() => expect(sent).toEqual(['turned on']));

    // Without a setup choice, what waited goes out once the check is done.
    sent.length = 0;
    resetFs();
    localStorage.clear();
    app = await start();
    app.reportError(new Error('early'));
    await new Promise((r) => setTimeout(r, 30));
    expect(sent).toEqual([]);
    await app.applySetupOptions().finally(app.setupOptionsChecked);
    await vi.waitFor(() => expect(sent).toEqual(['early']));
  });
});
