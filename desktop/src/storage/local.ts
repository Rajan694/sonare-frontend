import { useEffect, useSyncExternalStore } from 'react';
import { filesystem, os, storage } from '@neutralinojs/lib';
import { CAPS } from '../lib/caps';
import { clean, readTags, tagsFromFileName } from './tags';
import { idInFileName } from '../../../shared/downloads/fileNames';
import type { Folder, Track } from '../types';
import { savedStreamFor } from './savedStreams';
import { AppError } from '../../../shared/i18n/errorText';
import i18n from '../i18n';

/**
 * Device-local library (contract §1 / §6.6) — desktop only, backed by Neutralino.
 *
 * Folders are scanned recursively, tags are read with ranged reads (tags.ts), and the
 * index is kept in Neutralino storage: the webview's localStorage is keyed by origin,
 * and the release build serves from a random port, so it would forget between launches.
 *
 * Finished downloads (storage/downloads.ts) are indexed like any other local file,
 * remembering the server track they came from so the UI can show them as downloaded and
 * the player can prefer the file over the network. They live in the "Sonare downloads"
 * folder entry, whose rescan re-checks the files it knows rather than listing a directory:
 * downloads may sit in more than one place after the download location changes.
 *
 * On web every method degrades to an empty library.
 */

const AUDIO_EXT = /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|webm)$/i;
const STORAGE_KEY = 'sonare_library';
const DOWNLOADS_FOLDER_ID = 'downloads';

const MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  webm: 'audio/webm',
};

interface LocalEntry {
  id: string;
  path: string;
  folderId: string;
  size: number;
  mtime: number;
  title: string;
  artist: string;
  album: string | null;
  year?: number;
  genre?: string;
  durationMs: number | null;
  codec?: string;
  bitrateKbps?: number;
  addedAt: number;
  /** Set for files Sonare downloaded: the server track they are a copy of. */
  serverId?: string;
  thumbnail?: string;
  coverArt?: string;
}

export interface LocalLyrics {
  synced: boolean;
  lines: { atMs: number; text: string }[];
  plain?: string;
  offsetMs: number;
  provider: 'lrc';
}

interface LibraryIndex {
  version: 1;
  folders: Folder[];
  entries: LocalEntry[];
  /**
   * The Earlier / Later timing fix for a local file's lyrics (the server only knows YouTube ids).
   * Older versions also kept typed lyrics here; only `offsetMs` is read now.
   */
  lyrics?: Record<string, { offsetMs: number }>;
}

/** Parse LRC text: `[mm:ss.xx]` stamps (several per line allowed) and an optional `[offset:±ms]` tag. */
export const parseLrc = (text: string): { lines: { atMs: number; text: string }[]; offsetMs: number } => {
  const lines: { atMs: number; text: string }[] = [];
  let offsetMs = 0;
  for (const raw of text.split(/\r?\n/)) {
    const offset = raw.match(/^\[offset:\s*([+-]?\d+)\]/i);
    if (offset) {
      // LRC's positive offset means "show lyrics sooner"; ours means "later".
      offsetMs = -parseInt(offset[1], 10);
      continue;
    }
    const stamps = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (stamps.length === 0) continue;
    const lyric = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) {
      const frac = m[3] ? parseInt(m[3].padEnd(3, '0'), 10) : 0;
      lines.push({ atMs: parseInt(m[1], 10) * 60000 + parseInt(m[2], 10) * 1000 + frac, text: lyric });
    }
  }
  return { lines: lines.sort((a, b) => a.atMs - b.atMs), offsetMs };
};

export interface LocalSnapshot {
  ready: boolean;
  folders: Folder[];
  /** Tracks from included folders, newest first. */
  tracks: Track[];
  /** Server track id → local track id, for downloaded copies. */
  downloads: Map<string, string>;
  scanning: { done: number; total: number } | null;
}

let index: LibraryIndex = { version: 1, folders: [], entries: [] };
let snapshot: LocalSnapshot = {
  ready: !CAPS.localLibrary,
  folders: [],
  tracks: [],
  downloads: new Map(),
  scanning: null,
};
const listeners = new Set<() => void>();
/** Called after a scan refreshes the index, so other stores can adopt files it found. */
const scanListeners = new Set<() => void>();
export const onLibraryScanned = (fn: () => void): (() => void) => {
  scanListeners.add(fn);
  return () => scanListeners.delete(fn);
};
let loadPromise: Promise<void> | null = null;

const hash = (s: string): string => {
  // cyrb53 — stable, fast, and plenty for de-duplicating file paths.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
};

/** Saved in the index for files with no artist; shown in the app language. */
const UNKNOWN_ARTIST = 'Unknown artist';

const toTrack = (e: LocalEntry): Track => {
  return {
    id: e.id,
    // Tidy on display too, so entries indexed before a cleanup rule existed benefit.
    title: clean(e.title) ?? e.title,
    // Local artists/albums have no catalog page, so leave the ids empty (menus hide "Go to").
    artistId: '',
    artist: e.artist === UNKNOWN_ARTIST ? i18n.t('library:empty.unknownArtist') : (clean(e.artist) ?? e.artist),
    albumId: null,
    album: clean(e.album ?? undefined) ?? e.album,
    durationMs: e.durationMs,
    source: 'local',
    localPath: e.path,
    codec: e.codec ?? null,
    bitrateKbps: e.bitrateKbps ?? null,
    playCount: 0,
    favourite: false,
    addedAt: e.addedAt,
    thumbnail: e.coverArt ?? e.thumbnail,
  };
};

/** Index entries by their own id and, for downloads, by the server track's id (the newest copy). */
let entryByTrack = new Map<string, LocalEntry>();

const rebuild = (patch: Partial<LocalSnapshot> = {}) => {
  const included = new Set(index.folders.filter((f) => f.included).map((f) => f.id));
  const seen = new Set<string>();
  const tracks: Track[] = [];
  const downloads = new Map<string, string>();
  entryByTrack = new Map();
  for (const e of [...index.entries].sort((a, b) => b.addedAt - a.addedAt)) {
    if (e.serverId) downloads.set(e.serverId, e.id);
    if (e.serverId && !entryByTrack.has(e.serverId)) entryByTrack.set(e.serverId, e);
    entryByTrack.set(e.id, e);
    if (!included.has(e.folderId) || seen.has(e.id)) continue;
    seen.add(e.id);
    tracks.push(toTrack(e));
  }
  const folders = index.folders.map((f) => {
    const own = index.entries.filter((e) => e.folderId === f.id);
    return { ...f, trackCount: own.length, bytes: own.reduce((n, e) => n + e.size, 0) };
  });
  snapshot = { ...snapshot, ready: true, folders, tracks, downloads, ...patch };
  for (const l of listeners) l();
};
// Unknown-artist labels follow the app language.
i18n.on('languageChanged', () => {
  if (index.entries.length) rebuild();
});

const persist = async () => {
  try {
    await storage.setData(STORAGE_KEY, JSON.stringify(index));
  } catch {
    // Storage denied: the library still works for this session.
  }
};

const load = (): Promise<void> => {
  if (!CAPS.localLibrary) return Promise.resolve();
  loadPromise ??= (async () => {
    try {
      const raw = await storage.getData(STORAGE_KEY);
      const parsed = JSON.parse(raw) as LibraryIndex;
      if (parsed?.version === 1) index = parsed;
    } catch {
      // First launch: no stored library yet.
    }
    rebuild();
  })();
  return loadPromise;
};

const rangeReader = (path: string, fileSize: number) => {
  return async (pos: number, size: number) => {
    const start = Math.max(0, Math.min(pos, fileSize));
    const len = Math.max(0, Math.min(size, fileSize - start));
    if (len === 0) return new Uint8Array(0);
    return new Uint8Array(await filesystem.readBinaryFile(path, { pos: start, size: len }));
  };
};

let artDirPromise: Promise<string> | null = null;

const getArtDir = (): Promise<string> => {
  artDirPromise ??= (async () => {
    const base = `${(await os.getPath('data')).replace(/[/\\]+$/, '')}/sonare`;
    for (const dir of [base, `${base}/art`]) {
      await filesystem.createDirectory(dir).catch(() => {});
    }
    return `${base}/art`;
  })();
  return artDirPromise;
};

const hashPicture = async (data: Uint8Array): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', data as unknown as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

const saveCoverArt = async (picture: { mime: string; data: Uint8Array }): Promise<string | undefined> => {
  try {
    const artDir = await getArtDir();
    const hash = await hashPicture(picture.data);
    const ext =
      picture.mime === 'image/png'
        ? 'png'
        : picture.mime === 'image/webp'
          ? 'webp'
          : picture.mime === 'image/gif'
            ? 'gif'
            : 'jpg';
    const filePath = `${artDir}/${hash}.${ext}`;
    try {
      await filesystem.getStats(filePath);
    } catch {
      const buffer = picture.data.buffer.slice(
        picture.data.byteOffset,
        picture.data.byteOffset + picture.data.byteLength,
      ) as ArrayBuffer;
      await filesystem.writeBinaryFile(filePath, buffer);
    }
    return filePath.startsWith('/') ? `file://${filePath}` : `file:///${filePath.replace(/\\/g, '/')}`;
  } catch {
    return undefined;
  }
};

const extractCoverArt = async (path: string, size: number): Promise<string | undefined> => {
  try {
    const tags = await readTags(path, size, rangeReader(path, size));
    if (tags.picture) {
      return await saveCoverArt(tags.picture);
    }
  } catch {
    // Ignore unreadable tags
  }
  return undefined;
};

const artUrls = new Map<string, Promise<string | undefined>>();

/**
 * A cover a folder scan saved (a `file://` thumbnail) as a blob URL the window can show: the page
 * can't load file:// urls itself. Read once per cover and kept for the session (covers are shared
 * by a whole album, so there are few of them).
 */
export const localArtUrl = (fileUrl: string): Promise<string | undefined> => {
  let url = artUrls.get(fileUrl);
  if (!url) {
    // file:///home/… on Linux, file:///C:/… on Windows.
    const path = fileUrl.replace(/^file:\/\//, '').replace(/^\/([A-Za-z]:)/, '$1');
    const mime = path.endsWith('.png') ? 'image/png' : 'image/jpeg';
    url = filesystem
      .readBinaryFile(path)
      .then((data) => URL.createObjectURL(new Blob([data], { type: mime })))
      .catch(() => undefined);
    artUrls.set(fileUrl, url);
  }
  return url;
};

const indexFile = async (path: string, folderId: string, previous?: LocalEntry): Promise<LocalEntry | null> => {
  const stats = await filesystem.getStats(path);
  // A file Sonare downloaded is named `Artist - Title [videoId].ext`; the id in the name
  // links a file found by a scan (a folder re-added after a reinstall) back to its song.
  const name = path.split(/[\\/]/).pop() ?? path;
  const fromFileName = idInFileName(name);
  if (previous && previous.size === stats.size && previous.mtime === stats.modifiedAt) {
    // An index from before this rule: learn the id from the name it already had.
    if (!previous.serverId && fromFileName) return { ...previous, serverId: fromFileName };
    return previous;
  }
  const tags = await readTags(path, stats.size, rangeReader(path, stats.size));
  const fromName = tagsFromFileName(path);
  let thumbnail = previous?.thumbnail;
  let coverArt = previous?.coverArt;
  if (tags.picture) {
    const saved = await saveCoverArt(tags.picture);
    if (previous?.serverId || fromFileName) {
      coverArt = saved ?? coverArt;
    } else {
      thumbnail = saved ?? thumbnail;
    }
  }
  return {
    id: `local:${hash(path)}`,
    path,
    folderId,
    size: stats.size,
    mtime: stats.modifiedAt,
    title: previous?.serverId ? previous.title : (tags.title ?? fromName.title),
    artist: previous?.serverId ? previous.artist : (tags.artist ?? fromName.artist ?? UNKNOWN_ARTIST),
    album: previous?.serverId ? previous.album : (tags.album ?? fromName.album ?? null),
    year: tags.year,
    genre: tags.genre,
    durationMs: tags.durationMs ?? previous?.durationMs ?? null,
    codec: tags.codec,
    bitrateKbps: tags.bitrateKbps,
    addedAt: previous?.addedAt ?? stats.createdAt ?? Date.now(),
    serverId: previous?.serverId ?? fromFileName ?? undefined,
    thumbnail,
    coverArt,
  };
};

const scanFolder = async (folder: Folder, onFile: () => void, files: string[]) => {
  const previous = new Map(index.entries.filter((e) => e.folderId === folder.id).map((e) => [e.path, e]));
  const next: LocalEntry[] = [];
  // A few reads in flight keeps the scan quick without flooding the native bridge.
  let cursor = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (cursor < files.length) {
        const path = files[cursor++];
        try {
          const entry = await indexFile(path, folder.id, previous.get(path));
          if (entry) next.push(entry);
        } catch {
          // Unreadable file — skip it rather than failing the folder.
        }
        onFile();
      }
    }),
  );
  index = {
    ...index,
    entries: [...index.entries.filter((e) => e.folderId !== folder.id), ...next],
    folders: index.folders.map((f) => (f.id === folder.id ? { ...f, lastScanAt: Date.now() } : f)),
  };
};

const listAudioFiles = async (dir: string): Promise<string[]> => {
  const entries = await filesystem.readDirectory(dir, { recursive: true });
  return entries.filter((e) => e.type === 'FILE' && AUDIO_EXT.test(e.entry)).map((e) => e.path);
};

/** Downloaded files that are still on disk; the downloads folder "scans" by checking these. */
const existingDownloadFiles = async (): Promise<string[]> => {
  const paths = index.entries.filter((e) => e.folderId === DOWNLOADS_FOLDER_ID).map((e) => e.path);
  const present = await Promise.all(
    paths.map((p) =>
      filesystem.getStats(p).then(
        () => true,
        () => false,
      ),
    ),
  );
  return paths.filter((_, i) => present[i]);
};

/** The downloads folder entry, pointed at the current download location. */
const ensureDownloadsFolder = (path: string): Folder => {
  const existing = index.folders.find((f) => f.id === DOWNLOADS_FOLDER_ID);
  if (existing) {
    if (existing.path !== path)
      index = { ...index, folders: index.folders.map((f) => (f === existing ? { ...f, path } : f)) };
    return { ...existing, path };
  }
  const folder: Folder = {
    id: DOWNLOADS_FOLDER_ID,
    name: 'Sonare downloads',
    path,
    trackCount: 0,
    bytes: 0,
    included: true,
    lastScanAt: Date.now(),
  };
  index = { ...index, folders: [...index.folders, folder] };
  return folder;
};

/** A finished download, as the download manager reports it. */
export interface DownloadedFile {
  serverId: string;
  path: string;
  /** The download location, for the "Sonare downloads" folder entry. */
  dir: string;
  title: string;
  artist: string;
  album: string | null;
  durationMs: number | null;
  codec?: string;
  bitrateKbps?: number;
  thumbnail?: string;
  /** The cover embedded in the saved file, saved beside the library's other covers. */
  cover?: { mime: string; data: Uint8Array };
}

export interface LocalFileData {
  data: ArrayBuffer;
  mime: string;
  /** Lower-case file extension, e.g. "mp3". */
  ext: string;
  durationMs: number | null;
}

let activeObjectUrl: string | null = null;

const lazyCoverChecked = new Set<string>();

let fileIds: { entries: LibraryIndex['entries']; ids: Set<string> } | null = null;
const ownFiles = (): Set<string> => {
  if (fileIds?.entries !== index.entries) {
    fileIds = { entries: index.entries, ids: new Set(index.entries.map((e) => e.id)) };
  }
  return fileIds.ids;
};

/**
 * Whether a track plays without a network here: a local file, a song with a finished download,
 * or a song streamed here before that the stream cache still holds whole.
 */
export const isAvailableOffline = (trackId: string): boolean => {
  // A queue from another device can hold that device's files.
  if (trackId.startsWith('local:') && snapshot.ready) return ownFiles().has(trackId);
  return !!localLibrary.localIdFor(trackId) || !!savedStreamFor(trackId);
};

/**
 * Returns the file:// cover art for a downloaded track if one is available.
 * For older entries where coverArt was not yet stored, lazily fills it in the background
 * once per file per session without blocking the render.
 */
export const getDownloadCover = (trackId: string): string | undefined => {
  if (!CAPS.localLibrary) return undefined;
  if (!loadPromise) void load();
  const entry = entryByTrack.get(trackId);
  if (!entry) return undefined;
  if (entry.coverArt) return entry.coverArt;
  if (entry.serverId) fillCoverArt(entry);
  return undefined;
};

/** Reads a download's embedded cover in the background, once per file per session, and stores it. */
const fillCoverArt = (entry: LocalEntry) => {
  if (lazyCoverChecked.has(entry.id)) return;
  lazyCoverChecked.add(entry.id);
  void (async () => {
    try {
      const stats = await filesystem.getStats(entry.path);
      const art = await extractCoverArt(entry.path, stats.size);
      if (art) {
        index = { ...index, entries: index.entries.map((e) => (e.id === entry.id ? { ...e, coverArt: art } : e)) };
        rebuild();
        void persist();
      }
    } catch {
      // Tag read failed or no picture
    }
  })();
};

let rescanQueue: Promise<unknown> = Promise.resolve();

const rescanNow = async (id?: string): Promise<{ added: number; removed: number; scannedAt: number }> => {
  if (!CAPS.localLibrary) return { added: 0, removed: 0, scannedAt: Date.now() };
  await load();
  const targets = index.folders.filter((f) => !id || f.id === id);
  const before = new Set(index.entries.map((e) => e.id));
  const lists = await Promise.all(
    targets.map((f) =>
      (f.id === DOWNLOADS_FOLDER_ID ? existingDownloadFiles() : listAudioFiles(f.path)).catch(() => [] as string[]),
    ),
  );
  const total = lists.reduce((n, l) => n + l.length, 0);
  let done = 0;
  rebuild({ scanning: { done, total } });
  for (let i = 0; i < targets.length; i++) {
    await scanFolder(
      targets[i],
      () => {
        done++;
        if (done % 10 === 0 || done === total) rebuild({ scanning: { done, total } });
      },
      lists[i],
    );
  }
  const after = new Set(index.entries.map((e) => e.id));
  rebuild({ scanning: null });
  await persist();
  for (const l of scanListeners) l();
  return {
    added: [...after].filter((x) => !before.has(x)).length,
    removed: [...before].filter((x) => !after.has(x)).length,
    scannedAt: Date.now(),
  };
};

export const localLibrary = {
  async listFolders(): Promise<Folder[]> {
    await load();
    return snapshot.folders;
  },

  /** Adds a folder (native picker when no path is given) and scans it. Returns null if cancelled. */
  async addFolder(path?: string): Promise<Folder | null> {
    if (!CAPS.localLibrary)
      throw new AppError('LOCAL_FOLDERS_DESKTOP_ONLY', 'Local folders are only available in the desktop app');
    await load();
    const chosen =
      path ?? (await os.showFolderDialog('Add a music folder', { defaultPath: await os.getPath('music') }));
    if (!chosen) return null;
    const existing = index.folders.find((f) => f.path === chosen);
    if (existing) return existing;
    const folder: Folder = {
      id: `f_${hash(chosen)}`,
      name: chosen.split('/').filter(Boolean).pop() || chosen,
      path: chosen,
      trackCount: 0,
      bytes: 0,
      included: true,
      lastScanAt: 0,
    };
    index = { ...index, folders: [...index.folders, folder] };
    rebuild();
    await localLibrary.rescan(folder.id);
    return folder;
  },

  /** Forgets a folder and its index entries; files on disk are untouched. */
  async removeFolder(id: string): Promise<void> {
    await load();
    const gone = new Set(index.entries.filter((e) => e.folderId === id).map((e) => e.id));
    const lyrics = Object.fromEntries(Object.entries(index.lyrics ?? {}).filter(([trackId]) => !gone.has(trackId)));
    index = {
      folders: index.folders.filter((f) => f.id !== id),
      entries: index.entries.filter((e) => e.folderId !== id),
      lyrics,
      version: 1,
    };
    rebuild();
    await persist();
  },

  async setIncluded(id: string, included: boolean): Promise<void> {
    await load();
    index = { ...index, folders: index.folders.map((f) => (f.id === id ? { ...f, included } : f)) };
    rebuild();
    await persist();
  },

  /**
   * Re-index one folder, or all of them. Unchanged files (same size + mtime) are not re-read.
   * One rescan runs at a time (Offline Mode starts one on its own, the Rescan button another):
   * two at once would share the progress and miscount what each added and removed.
   */
  rescan(id?: string): Promise<{ added: number; removed: number; scannedAt: number }> {
    const run = rescanQueue.then(() => rescanNow(id));
    rescanQueue = run.catch(() => undefined);
    return run;
  },

  async storageStats(): Promise<{ total: number; albums: number; downloads: number }> {
    await load();
    const albums = new Set(snapshot.tracks.map((t) => t.album).filter(Boolean)).size;
    const downloads = index.entries.filter((e) => e.folderId === DOWNLOADS_FOLDER_ID).reduce((n, e) => n + e.size, 0);
    return { total: index.entries.reduce((n, e) => n + e.size, 0), albums, downloads };
  },

  async listTracks(): Promise<Track[]> {
    await load();
    return snapshot.tracks;
  },

  /** The local copy of a track: itself if local, or its download if it has one. */
  localIdFor(trackId: string): string | null {
    if (trackId.startsWith('local:')) return trackId;
    return snapshot.downloads.get(trackId) ?? null;
  },

  /**
   * A blob URL for playback. Reading the file into the page keeps it same-origin, which
   * the Web Audio EQ needs (a cross-origin file:// or server URL would play silently).
   */
  async objectUrl(trackId: string): Promise<string> {
    return localLibrary.blobUrlFor(await localLibrary.readFile(trackId));
  },

  /** The file's bytes, plus what the index knows about it (a scan may not have a duration). */
  async readFile(trackId: string): Promise<LocalFileData> {
    await load();
    const localId = localLibrary.localIdFor(trackId);
    const entry = index.entries.find((e) => e.id === localId);
    if (!entry) throw new AppError('FILE_NOT_IN_LIBRARY', 'File is not in the local library');
    const data = await filesystem.readBinaryFile(entry.path);
    const ext = entry.path.split('.').pop()?.toLowerCase() ?? '';
    return { data, mime: MIME[ext] ?? 'audio/*', ext, durationMs: entry.durationMs };
  },

  /** A blob URL for bytes from readFile. Only the latest one is kept alive. */
  blobUrlFor(file: LocalFileData): string {
    if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = URL.createObjectURL(new Blob([file.data], { type: file.mime }));
    return activeObjectUrl;
  },

  /** Record the real duration once the player has decoded a local file. */
  noteDuration(trackId: string, durationMs: number): void {
    const entry = index.entries.find((e) => e.id === trackId);
    if (!entry || !durationMs || entry.durationMs === durationMs) return;
    entry.durationMs = durationMs;
    rebuild();
    void persist();
  },

  /** A local file's lyrics: the sidecar `.lrc` next to it, with the timing fix the user set; null without one. */
  async lyrics(trackId: string): Promise<LocalLyrics | null> {
    await load();
    const entry = index.entries.find((e) => e.id === trackId);
    if (!entry) return null;
    const saved = index.lyrics?.[trackId]?.offsetMs;
    try {
      const text = await filesystem.readFile(entry.path.replace(/\.[^./]+$/, '.lrc'));
      const { lines, offsetMs } = parseLrc(text);
      if (lines.length > 0) return { synced: true, lines, offsetMs: saved ?? offsetMs, provider: 'lrc' };
      const plain = text.trim();
      return plain ? { synced: false, lines: [], plain, offsetMs: saved ?? 0, provider: 'lrc' } : null;
    } catch {
      return null;
    }
  },

  async setLyricsOffset(trackId: string, offsetMs: number): Promise<void> {
    if (!(await localLibrary.lyrics(trackId))) return;
    index = { ...index, lyrics: { ...index.lyrics, [trackId]: { offsetMs } } };
    await persist();
  },

  /** Index a file the download manager just finished writing. */
  async addDownload(file: DownloadedFile): Promise<void> {
    if (!CAPS.localLibrary) return;
    await load();
    const folder = ensureDownloadsFolder(file.dir);
    const stats = await filesystem.getStats(file.path);
    const entry: LocalEntry = {
      id: `local:${hash(file.path)}`,
      path: file.path,
      folderId: folder.id,
      size: stats.size,
      mtime: stats.modifiedAt,
      title: file.title,
      artist: file.artist,
      album: file.album,
      durationMs: file.durationMs,
      codec: file.codec,
      bitrateKbps: file.bitrateKbps,
      addedAt: Date.now(),
      serverId: file.serverId,
      thumbnail: file.thumbnail,
      coverArt: file.cover && (await saveCoverArt(file.cover)),
    };
    // One local copy per server track: a re-download replaces the old entry.
    index = {
      ...index,
      entries: [...index.entries.filter((e) => e.path !== file.path && e.serverId !== file.serverId), entry],
    };
    rebuild();
    await persist();
  },

  /** Forget a download's index entry. The download manager deletes the file itself. */
  async forgetDownload(serverId: string): Promise<void> {
    await load();
    if (!index.entries.some((e) => e.serverId === serverId)) return;
    index = { ...index, entries: index.entries.filter((e) => e.serverId !== serverId) };
    rebuild();
    await persist();
  },

  /** Downloads indexed before the download manager kept its own list (for a one-time import). */
  async downloadedEntries(): Promise<(DownloadedFile & { size: number; addedAt: number })[]> {
    await load();
    return index.entries
      .filter((e) => e.serverId)
      .map((e) => ({
        serverId: e.serverId!,
        path: e.path,
        dir: e.path.slice(0, e.path.lastIndexOf('/')),
        title: e.title,
        artist: e.artist,
        album: e.album,
        durationMs: e.durationMs,
        codec: e.codec,
        bitrateKbps: e.bitrateKbps,
        thumbnail: e.thumbnail,
        size: e.size,
        addedAt: e.addedAt,
      }));
  },

  /** Open the file's folder in the system file manager. */
  async showInFolder(trackId: string): Promise<void> {
    const entry = index.entries.find((e) => e.id === localLibrary.localIdFor(trackId));
    if (!entry) return;
    await showPathInFolder(entry.path);
  },
};

export const showPathInFolder = async (path: string): Promise<void> => {
  await os.open(`file://${path.slice(0, path.lastIndexOf('/'))}`);
};

/**
 * Server lists (recently played, most played, favourites) carry local files only as a
 * fingerprint with placeholder metadata ("Local Track"). Swap in this device's copy, and
 * drop the ones it does not have — on web, or when the file was removed.
 */
export const resolveLocalRefs = (tracks: Track[], local: LocalSnapshot): Track[] => {
  const byId = new Map(local.tracks.map((t) => [t.id, t]));
  return tracks.flatMap((t) => (t.source !== 'local' ? [t] : byId.has(t.id) ? [byId.get(t.id)!] : []));
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const getLocalSnapshot = (): LocalSnapshot => {
  return snapshot;
};

/** Where a track plays from here: its own file (a local file or a finished download) or the server. */
export const playsFrom = (track: { id: string; source: string }, local: LocalSnapshot): 'local' | 'server' => {
  return track.source === 'local' || local.downloads.has(track.id) ? 'local' : 'server';
};

/** Live view of the local library; loads the stored index on first use. */
export const useLocalLibrary = (): LocalSnapshot => {
  useEffect(() => {
    void load();
  }, []);
  return useSyncExternalStore(subscribe, getLocalSnapshot);
};
