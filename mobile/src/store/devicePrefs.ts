import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { HeadsetAction, HeadsetActions } from '../native/SonarePlayer';
import i18n from '../i18n';
import { setErrorReportsEnabled } from '../lib/errorReporting';
import { DEFAULT_SEEK_STEP, sanitizeSeekStep, type SeekStep } from '../../../shared/player/seek';

/** The script lyrics are shown in; the server picks the LRCLIB version written in it. */
export type LyricsScript =
  'original' | 'latin' | 'devanagari' | 'gurmukhi' | 'arabic' | 'bengali' | 'gujarati' | 'tamil' | 'telugu';

export const LYRICS_SCRIPTS: { value: LyricsScript; label: string }[] = [
  {
    value: 'original',
    get label() {
      return i18n.t('settings:audio.lyricsScripts.original');
    },
  },
  {
    value: 'latin',
    get label() {
      return i18n.t('settings:audio.lyricsScripts.latin');
    },
  },
  {
    value: 'devanagari',
    get label() {
      return i18n.t('settings:audio.lyricsScripts.devanagari');
    },
  },
  {
    value: 'gurmukhi',
    get label() {
      return i18n.t('settings:audio.lyricsScripts.gurmukhi');
    },
  },
  {
    value: 'arabic',
    get label() {
      return i18n.t('settings:audio.lyricsScripts.arabic');
    },
  },
  {
    value: 'bengali',
    get label() {
      return i18n.t('settings:audio.lyricsScripts.bengali');
    },
  },
  {
    value: 'gujarati',
    get label() {
      return i18n.t('settings:audio.lyricsScripts.gujarati');
    },
  },
  {
    value: 'tamil',
    get label() {
      return i18n.t('settings:audio.lyricsScripts.tamil');
    },
  },
  {
    value: 'telugu',
    get label() {
      return i18n.t('settings:audio.lyricsScripts.telugu');
    },
  },
];

export const DEFAULT_HEADSET_ACTIONS: HeadsetActions = {
  single: 'playPause',
  double: 'next',
  triple: 'previous',
};

export const HEADSET_ACTIONS: { value: HeadsetAction; label: string }[] = [
  {
    value: 'playPause',
    get label() {
      return i18n.t('settings:headset.actions.playPause');
    },
  },
  {
    value: 'next',
    get label() {
      return i18n.t('settings:headset.actions.next');
    },
  },
  {
    value: 'previous',
    get label() {
      return i18n.t('settings:headset.actions.previous');
    },
  },
  {
    value: 'like',
    get label() {
      return i18n.t('settings:headset.actions.like');
    },
  },
  {
    value: 'none',
    get label() {
      return i18n.t('settings:headset.actions.none');
    },
  },
];

export const headsetActionLabel = (action: HeadsetAction): string =>
  HEADSET_ACTIONS.find((a) => a.value === action)?.label ?? i18n.t('settings:headset.actions.none');

const VALID_HEADSET_ACTIONS = new Set<HeadsetAction>(['playPause', 'next', 'previous', 'like', 'none']);

export const sanitizeHeadsetAction = (action: unknown, fallback: HeadsetAction): HeadsetAction =>
  typeof action === 'string' && VALID_HEADSET_ACTIONS.has(action as HeadsetAction)
    ? (action as HeadsetAction)
    : fallback;

export const sanitizeHeadsetActions = (actions: unknown): HeadsetActions => {
  if (!actions || typeof actions !== 'object') return { ...DEFAULT_HEADSET_ACTIONS };
  const a = actions as Record<string, unknown>;
  return {
    single: sanitizeHeadsetAction(a.single, DEFAULT_HEADSET_ACTIONS.single),
    double: sanitizeHeadsetAction(a.double, DEFAULT_HEADSET_ACTIONS.double),
    triple: sanitizeHeadsetAction(a.triple, DEFAULT_HEADSET_ACTIONS.triple),
  };
};

const STORAGE_KEY = 'sonare.devicePrefs';

/** Preferences kept on this phone only (not the account). */
interface DevicePrefsStore {
  lyricsScript: LyricsScript;
  /** Synced lyrics follow playback unless the user turns this off. */
  lyricsAutoScroll: boolean;
  /** When the queue runs out, similar songs keep playing (shared/player/autoplay.ts). */
  autoplaySimilar: boolean;
  /** What 1, 2 and 3 quick presses of a headset's button do. */
  headsetActions: HeadsetActions;
  /** Seconds Now Playing's rewind and fast-forward buttons jump; 0 hides them (shared/player/seek.ts). */
  seekStep: SeekStep;
  /** Sends a report when something breaks (lib/errorReporting.ts); on unless turned off. */
  errorReports: boolean;
  hydrate: () => Promise<void>;
  setLyricsScript: (script: LyricsScript) => void;
  setLyricsAutoScroll: (on: boolean) => void;
  setAutoplaySimilar: (on: boolean) => void;
  setHeadsetAction: (slot: keyof HeadsetActions, action: HeadsetAction) => void;
  setSeekStep: (step: SeekStep) => void;
  setErrorReports: (on: boolean) => void;
}

type SavedPrefs = Pick<
  DevicePrefsStore,
  'lyricsScript' | 'lyricsAutoScroll' | 'autoplaySimilar' | 'headsetActions' | 'seekStep' | 'errorReports'
>;

const persist = ({
  lyricsScript,
  lyricsAutoScroll,
  autoplaySimilar,
  headsetActions,
  seekStep,
  errorReports,
}: SavedPrefs) => {
  AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ lyricsScript, lyricsAutoScroll, autoplaySimilar, headsetActions, seekStep, errorReports }),
  ).catch(() => {});
};

export const useDevicePrefsStore = create<DevicePrefsStore>((set, get) => ({
  lyricsScript: 'original',
  lyricsAutoScroll: true,
  autoplaySimilar: true,
  headsetActions: { ...DEFAULT_HEADSET_ACTIONS },
  seekStep: DEFAULT_SEEK_STEP,
  errorReports: true,
  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      const saved = raw ? JSON.parse(raw) : {};
      const lyricsScript = LYRICS_SCRIPTS.some((s) => s.value === saved.lyricsScript)
        ? (saved.lyricsScript as LyricsScript)
        : 'original';
      const headsetActions = sanitizeHeadsetActions(saved.headsetActions);
      set({
        lyricsScript,
        lyricsAutoScroll: typeof saved.lyricsAutoScroll === 'boolean' ? saved.lyricsAutoScroll : true,
        autoplaySimilar: typeof saved.autoplaySimilar === 'boolean' ? saved.autoplaySimilar : true,
        headsetActions,
        seekStep: sanitizeSeekStep(saved.seekStep),
        errorReports: typeof saved.errorReports === 'boolean' ? saved.errorReports : true,
      });
    } catch {
      // Defaults apply.
    }
    setErrorReportsEnabled(get().errorReports);
  },
  setLyricsScript: (lyricsScript) => {
    set({ lyricsScript });
    persist(get());
  },
  setLyricsAutoScroll: (lyricsAutoScroll) => {
    set({ lyricsAutoScroll });
    persist(get());
  },
  setAutoplaySimilar: (autoplaySimilar) => {
    set({ autoplaySimilar });
    persist(get());
  },
  // AudioEngine sends the change to the native player.
  setHeadsetAction: (slot, action) => {
    set((state) => ({ headsetActions: sanitizeHeadsetActions({ ...state.headsetActions, [slot]: action }) }));
    persist(get());
  },
  setSeekStep: (seekStep) => {
    set({ seekStep });
    persist(get());
  },
  setErrorReports: (errorReports) => {
    set({ errorReports });
    persist(get());
    setErrorReportsEnabled(errorReports);
  },
}));

export const lyricsScriptLabel = (script: LyricsScript): string => {
  return LYRICS_SCRIPTS.find((s) => s.value === script)?.label ?? i18n.t('settings:audio.lyricsScripts.original');
};
