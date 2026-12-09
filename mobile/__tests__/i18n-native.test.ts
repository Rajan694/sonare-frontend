import { i18n } from '../src/i18n';
import { NATIVE_LABEL_NAMES, pushNativeLabels, startNativeLabels } from '../src/lib/nativeLabels';
import { useDownloadsStore, type DownloadItem } from '../src/store/downloads';

const { mockSonarePlayerNative, mockSonareDownloadsNative } = require('../jest.setup');

/** The labels the last setLabels call sent to the native side. */
const lastPush = (): Record<string, string> => mockSonarePlayerNative.setLabels.mock.calls.at(-1)?.[0] ?? {};

const queued = (n: number): Record<string, DownloadItem> =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [
      `t${i}`,
      { id: `t${i}`, title: `Song ${i}`, status: 'queued' } as DownloadItem,
    ]),
  );

describe('Mobile native labels (widgets and notifications)', () => {
  afterAll(async () => {
    await i18n.changeLanguage('en');
  });

  it('MOB-I18N-NATIVE-001 English labels go to the native side at startup', async () => {
    await i18n.changeLanguage('en');
    mockSonarePlayerNative.setLabels.mockClear();
    startNativeLabels();
    expect(mockSonarePlayerNative.setLabels).toHaveBeenCalledTimes(1);
    const labels = lastPush();
    expect(Object.keys(labels).sort()).toEqual([...NATIVE_LABEL_NAMES].sort());
    expect(labels.play).toBe('Play');
    expect(labels.like).toBe('Add to Liked Songs');
    expect(labels.queueHeading).toBe('QUEUE');
    expect(labels.downloadsChannel).toBe('Downloads');
    expect(Object.values(labels).every((text) => text.length > 0)).toBe(true);
  });

  it('MOB-I18N-NATIVE-002 switching the app to Hindi pushes the Hindi labels', async () => {
    mockSonarePlayerNative.setLabels.mockClear();
    await i18n.changeLanguage('hi');
    expect(mockSonarePlayerNative.setLabels).toHaveBeenCalledTimes(1);
    const labels = lastPush();
    expect(labels.play).toBe(i18n.t('common:actions.play'));
    expect(labels.play).not.toBe('Play');
    expect(labels.unlike).toBe('पसंद किए गानों से हटाएँ');
    expect(labels.queueEmpty).toBe('आपकी क़तार खाली है');
    // Nothing changed: nothing is sent again.
    expect(pushNativeLabels()).toBe(false);
    expect(mockSonarePlayerNative.setLabels).toHaveBeenCalledTimes(1);
  });

  it('MOB-I18N-NATIVE-003 the seek and queue-row texts keep holes for the seek step and the song', async () => {
    await i18n.changeLanguage('en');
    expect(lastPush().seekBack).toBe('Back {{seekStep}} seconds');
    expect(lastPush().seekForward).toBe('Forward {{seekStep}} seconds');
    expect(lastPush().playTrack).toBe('Play {{title}}');
    await i18n.changeLanguage('hi');
    expect(lastPush().seekBack).toBe('{{seekStep}} सेकंड पीछे');
    expect(lastPush().playTrack).toBe('{{title}} चलाएँ');
  });

  it('MOB-I18N-NATIVE-004 the download notification title follows the count and the app language', async () => {
    await i18n.changeLanguage('en');
    useDownloadsStore.getState().hydrate();
    mockSonareDownloadsNative.setActive.mockClear();
    useDownloadsStore.setState({ items: queued(1) });
    expect(mockSonareDownloadsNative.setActive).toHaveBeenLastCalledWith(1, 'Downloading 1 song');
    useDownloadsStore.setState({ items: queued(3) });
    expect(mockSonareDownloadsNative.setActive).toHaveBeenLastCalledWith(3, 'Downloading 3 songs');

    await i18n.changeLanguage('hi');
    useDownloadsStore.setState({ items: queued(1) });
    expect(mockSonareDownloadsNative.setActive).toHaveBeenLastCalledWith(1, '1 गाना डाउनलोड हो रहा है');
    useDownloadsStore.setState({ items: queued(3) });
    expect(mockSonareDownloadsNative.setActive).toHaveBeenLastCalledWith(3, '3 गाने डाउनलोड हो रहे हैं');
    useDownloadsStore.setState({ items: {} });
  });
});
