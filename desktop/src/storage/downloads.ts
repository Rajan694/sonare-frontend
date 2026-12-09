import { useEffect, useSyncExternalStore } from 'react';
import { storage } from '@neutralinojs/lib';
import { CAPS } from '../lib/caps';
import { showToast } from '../store/toasts';
import { api } from '../api/api';
import { API_BASE } from '../api/auth';
import { inAppYoutube } from '../youtube/inApp';
import { curlFetch } from '../youtube/curlFetch';
import { isGooglevideo } from '../youtube/streamCache';
import { localLibrary, onLibraryScanned } from './local';
import { API_QUALITY, getSettings, type AudioQuality, type DownloadFormat } from './settings';
import {
  askForWebFolderOnce,
  concat,
  FileMissingError,
  getLocation,
  loadLocation,
  targetFor,
  type PartFile,
  type TargetKind,
} from './downloadTargets';
import { webmToOggOpus } from './oggOpus';
import { addMp4Tags } from './mp4Cover';
import { fetchCover, type Cover } from './coverArt';
import type { Track } from '../types';
import { downloadName } from '../../../shared/downloads/fileNames';
import { shortTitlesFor } from '../../../shared/ai/downloadTitles';
import { store } from '../store';
import i18n, { errorText } from '../i18n';
import { AppError } from '../../../shared/i18n/errorText';

/**
 * Download manager (desktop and web).
 *
 * Audio comes from the same place as playback: GET /tracks/:id/stream picks the stream for
 * the chosen quality and format, and the backend relay at /stream/:token passes Range
 * requests through to YouTube. Files are saved exactly as YouTube serves them (Opus in
 * WebM, or AAC in M4A) - no re-encoding.
 *
 * Each download is fetched in CHUNK-sized Range requests and appended to a part file
 * (downloadTargets.ts). Pause aborts the request in flight; resume asks for the bytes after
 * what the part file already holds, so progress survives pauses, errors and restarts.
 * Stream urls expire after an hour, so a 403 fetches a fresh one - and if YouTube now
 * serves a different file (another itag, or another size), the download starts over.
 *
 * The list is per device and kept in Neutralino storage (desktop) or localStorage (web).
 */

export type DownloadStatus = 'queued' | 'downloading' | 'paused' | 'failed' | 'done';

export interface DownloadItem {
  /** The server track id; a track has at most one download. */
  id: string;
  title: string;
  artist: string;
  artistId: string;
  album: string | null;
  albumId: string | null;
  durationMs: number | null;
  thumbnail?: string;
  status: DownloadStatus;
  quality: AudioQuality;
  format: DownloadFormat;
  target: TargetKind;
  /** Native: the folder this download was started in. */
  dir?: string;
  itag?: number;
  mimeType?: string;
  codec?: string;
  bitrateKbps?: number;
  /** 0 until the server says how big the file is. */
  totalBytes: number;
  receivedBytes: number;
  /** When done: file path (native), file name in the folder (web folder), or name the browser saved. */
  path?: string;
  /** Browser target: a copy is kept in this browser, so the file can be saved again. */
  copyKept?: boolean;
  error?: string;
  addedAt: number;
  completedAt?: number;
}

export interface DownloadsSnapshot {
  ready: boolean;
  /** Newest first. */
  items: DownloadItem[];
  byId: Map<string, DownloadItem>;
  /** Queued + downloading. */
  activeCount: number;
}

const STORAGE_KEY = 'sonare_downloads';
const MAX_PARALLEL = 2;
/** Per Range request. Small enough that YouTube never throttles it, big enough to be quick. */
const CHUNK = 2 * 1024 * 1024;
/** Bytes gathered before each write to the part file (each write is a native-bridge call). */
const FLUSH_AT = 512 * 1024;
const MAX_NETWORK_RETRIES = 4;
const MAX_URL_REFRESHES = 3;

let items: DownloadItem[] = [];
let snapshot: DownloadsSnapshot = { ready: false, items: [], byId: new Map(), activeCount: 0 };
const listeners = new Set<() => void>();
const running = new Map<string, { abort: AbortController; done: Promise<void> }>();
const titlesPending = new Set<string>();
/** Songs finished since the queue was last empty, for the "all done" toast. */
let finishedInBatch = 0;
let loadPromise: Promise<void> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | undefined;

const emit = () => {
  const sorted = [...items].sort((a, b) => b.addedAt - a.addedAt);
  snapshot = {
    ready: true,
    items: sorted,
    byId: new Map(sorted.map((i) => [i.id, i])),
    activeCount: sorted.filter((i) => i.status === 'queued' || i.status === 'downloading').length,
  };
  for (const l of listeners) l();
};

const writeStore = async (json: string) => {
  if (CAPS.offlineDownloads) await storage.setData(STORAGE_KEY, json);
  else localStorage.setItem(STORAGE_KEY, json);
};

const readStore = async (): Promise<string | null> => {
  if (CAPS.offlineDownloads) return storage.getData(STORAGE_KEY);
  return localStorage.getItem(STORAGE_KEY);
};

const persistSoon = (immediate = false) => {
  clearTimeout(persistTimer);
  const save = () => void writeStore(JSON.stringify(items)).catch(() => {});
  if (immediate) save();
  else persistTimer = setTimeout(save, 1500);
};

const patch = (id: string, change: Partial<DownloadItem>, persistNow = true) => {
  let found = false;
  items = items.map((i) => {
    if (i.id !== id) return i;
    found = true;
    return { ...i, ...change };
  });
  if (!found) return;
  emit();
  persistSoon(persistNow);
};

const get = (id: string): DownloadItem | undefined => {
  return items.find((i) => i.id === id);
};

const load = (): Promise<void> => {
  loadPromise ??= (async () => {
    await loadLocation();
    try {
      const raw = await readStore();
      const parsed = raw ? (JSON.parse(raw) as DownloadItem[]) : [];
      // A download that was running when the app closed carries on where it stopped.
      items = Array.isArray(parsed)
        ? parsed.map((i) => (i.status === 'downloading' ? { ...i, status: 'queued' } : i))
        : [];
    } catch {
      items = [];
    }
    if (CAPS.offlineDownloads) await adoptFoundDownloads();
    // A browser folder needs its permission re-granted by a click after a reload.
    for (const i of items) {
      if (i.status === 'queued' && !(await targetFor(i).ready(false))) {
        i.status = 'paused';
        i.error = i18n.t('library:download.pressResume');
      }
    }
    emit();
    pump();
    // A scan of a re-added folder can find downloads this list forgot (a reinstall).
    if (CAPS.offlineDownloads) onLibraryScanned(() => void adoptFoundDownloads(true));
  })();
  return loadPromise;
};

/** Downloads made before this list existed, and files found again by a scan, are only in the local library index. */
const adoptFoundDownloads = async (notify = false) => {
  const known = new Set(items.map((i) => i.id));
  const found = (await localLibrary.downloadedEntries()).filter((e) => !known.has(e.serverId));
  if (found.length === 0) return;
  const format = getSettings().downloadFormat;
  items = [
    ...items,
    ...found.map<DownloadItem>((e) => ({
      id: e.serverId,
      title: e.title,
      artist: e.artist,
      artistId: '',
      album: e.album,
      albumId: null,
      durationMs: e.durationMs,
      thumbnail: e.thumbnail,
      status: 'done',
      quality: 'high',
      format: /aac|mp4a/i.test(e.codec ?? '') ? 'm4a' : format,
      target: 'native',
      dir: e.dir,
      codec: e.codec,
      bitrateKbps: e.bitrateKbps,
      totalBytes: e.size,
      receivedBytes: e.size,
      path: e.path,
      addedAt: e.addedAt,
      completedAt: e.addedAt,
    })),
  ];
  persistSoon(true);
  if (notify) emit();
};

const pump = () => {
  for (const item of [...items].sort((a, b) => a.addedAt - b.addedAt)) {
    if (running.size >= MAX_PARALLEL) break;
    if (item.status === 'queued' && !running.has(item.id) && !titlesPending.has(item.id)) start(item.id);
  }
  if (running.size === 0 && finishedInBatch > 0 && !items.some((i) => i.status === 'queued')) {
    const n = finishedInBatch;
    finishedInBatch = 0;
    showToast({
      title: i18n.t('library:download.finished'),
      description: i18n.t('library:download.songsSaved', { count: n }),
      icon: 'download',
      variant: 'gold',
    });
  }
};

const start = (id: string) => {
  const abort = new AbortController();
  const done = run(id, abort.signal).finally(() => {
    running.delete(id);
    pump();
  });
  running.set(id, { abort, done });
};

const absolute = (url: string): string => {
  return /^https?:\/\//.test(url) ? url : new URL(API_BASE).origin + url;
};

/** The server says 0 (or -1, from NewPipe) when YouTube didn't give a size: unknown. */
const knownSize = (n: number | undefined): number => {
  return n && n > 0 ? n : 0;
};

const isAac = (mimeType: string) => /mp4|m4a|aac/i.test(mimeType);

/**
 * Tags the finished file: Opus in WebM is repacked as Ogg Opus (.opus) and AAC gets MP4 tags,
 * both with the title, artist, album and cover. Returns the name and type to save it under; on
 * any failure the file stays exactly as downloaded (.webm / .m4a).
 */
const tagFile = async (
  item: DownloadItem,
  part: PartFile,
): Promise<{ ext: string; mimeType: string; cover?: Cover }> => {
  const aac = isAac(item.mimeType ?? '');
  const original = aac
    ? { ext: 'm4a', mimeType: item.mimeType ?? 'audio/mp4' }
    : { ext: 'webm', mimeType: 'audio/webm' };
  try {
    const cover = (await fetchCover({ id: item.id, source: 'server', thumbnail: item.thumbnail })) ?? undefined;
    const tags = { title: item.title, artist: item.artist ?? undefined, album: item.album ?? undefined, cover };
    const bytes = await part.read();
    const tagged = aac ? addMp4Tags(bytes, tags) : webmToOggOpus(bytes, tags);
    if (!tagged) return original;
    await part.replace(tagged);
    return { ...(aac ? original : { ext: 'opus', mimeType: 'audio/ogg' }), cover };
  } catch (e) {
    console.warn('[downloads] saved without tags:', e instanceof Error ? e.message : e);
    return original;
  }
};

const sleep = (ms: number, signal: AbortSignal) => {
  return new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      resolve();
    });
  });
};

class HttpStatusError extends Error {
  constructor(public status: number) {
    super(`Server answered ${status}`);
  }
}

const resolveStream = async (item: DownloadItem) => {
  const stream = await api.getTrackStream(item.id, API_QUALITY[item.quality], item.format);
  if (stream.muxed) {
    // The only thing on offer is a video file ~13x the size; not worth saving as "audio".
    throw new AppError('VIDEO_ONLY', 'Only a video stream is available for this song right now. Try again later.');
  }
  return stream;
};

const run = async (id: string, signal: AbortSignal): Promise<void> => {
  const initial = get(id);
  if (!initial) return;
  patch(id, { status: 'downloading', error: undefined });
  const target = targetFor(initial);
  let part: PartFile | null = null;
  try {
    if (!(await target.ready(true)))
      throw new AppError('DOWNLOAD_FOLDER_DENIED', 'Sonare is not allowed to write to the download folder');
    let stream = await resolveStream(initial);
    part = await target.open();
    let received = await part.size();

    // Resuming against a different file than the part holds would corrupt it. An unknown
    // size on either side can't prove a difference, so only the itag decides then.
    const sameFile = (s: typeof stream, it: DownloadItem) => {
      const size = knownSize(s.contentLength);
      return (!it.itag || !s.itag || it.itag === s.itag) && (!it.totalBytes || !size || it.totalBytes === size);
    };
    if (received > 0 && !sameFile(stream, initial)) {
      await part.discard();
      part = await target.open();
      received = 0;
    }
    let total = (received > 0 && knownSize(initial.totalBytes)) || knownSize(stream.contentLength);
    patch(id, {
      itag: stream.itag,
      mimeType: stream.mimeType,
      codec: stream.codec,
      bitrateKbps: stream.bitrateKbps,
      totalBytes: total,
      receivedBytes: received,
    });

    let url = absolute(stream.url);
    let networkFailures = 0;
    let refreshes = 0;
    while (!signal.aborted && (total === 0 || received < total)) {
      let res: Response;
      try {
        // In-app streams come straight from googlevideo, which the webview can't fetch (no CORS).
        const fetchFn = isGooglevideo(url) ? curlFetch : fetch;
        res = await fetchFn(url, { headers: { Range: `bytes=${received}-${received + CHUNK - 1}` }, signal });
        if (res.status === 416) {
          // Asked past the end: the part already holds the whole file.
          const size = res.headers.get('content-range')?.match(/\/(\d+)\s*$/);
          if (size) total = Number(size[1]);
          if (received > 0 && (total === 0 || received >= total)) {
            total = received;
            break;
          }
        }
        if (res.status === 403 || res.status === 404 || res.status === 410 || res.status === 502)
          throw new HttpStatusError(res.status);
        if (!res.ok || !res.body) throw new AppError('DOWNLOAD_FAILED', `Download failed (${res.status})`);
      } catch (e) {
        if (signal.aborted) break;
        if (e instanceof HttpStatusError) {
          // Expired token or a dead YouTube url: get a fresh one for the same file.
          if (++refreshes > MAX_URL_REFRESHES)
            throw new AppError('DOWNLOAD_REFUSED', 'The server keeps refusing this download. Try again later.');
          // A 403 on an in-app url can mean YouTube gave this session "limited" urls: start a fresh one.
          if (e.status === 403 && isGooglevideo(url))
            await inAppYoutube
              .getSource()
              .then((src) => src.refresh())
              .catch(() => {});
          const current = get(id)!;
          stream = await resolveStream(current);
          if (!sameFile(stream, current)) {
            await part.discard();
            part = await target.open();
            received = 0;
            total = knownSize(stream.contentLength);
            patch(id, {
              itag: stream.itag,
              mimeType: stream.mimeType,
              codec: stream.codec,
              bitrateKbps: stream.bitrateKbps,
              totalBytes: total,
              receivedBytes: 0,
            });
          }
          url = absolute(stream.url);
          continue;
        }
        if (++networkFailures > MAX_NETWORK_RETRIES) throw e;
        await sleep(1000 * 2 ** networkFailures, signal);
        continue;
      }

      if (res.status === 200 && received > 0) {
        // The server ignored Range and is sending the whole file: take it from the top.
        await part.discard();
        part = await target.open();
        received = 0;
      }
      const range = res.headers.get('content-range')?.match(/\/(\d+)\s*$/);
      if (range) total = Number(range[1]);
      else if (res.status === 200) total = Number(res.headers.get('content-length')) || total;

      const reader = res.body!.getReader();
      const startedAt = received;
      let pending: Uint8Array[] = [];
      let pendingBytes = 0;
      const flush = async () => {
        if (pendingBytes === 0) return;
        const bytes = concat(pending);
        pending = [];
        pendingBytes = 0;
        await part!.append(bytes);
        received += bytes.length;
        patch(id, { receivedBytes: received, totalBytes: total }, false);
      };
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          pending.push(value);
          pendingBytes += value.length;
          if (pendingBytes >= FLUSH_AT) await flush();
        }
        networkFailures = 0;
        refreshes = 0;
      } catch (e) {
        // Keep whatever arrived before the pause or the dropped connection.
        await flush();
        if (signal.aborted) break;
        if (++networkFailures > MAX_NETWORK_RETRIES) throw e;
        await sleep(1000 * 2 ** networkFailures, signal);
        continue;
      }
      await flush();
      if (res.status === 200) break;
      // No Content-Range to read the size from: a short chunk means that was the end.
      if (total === 0 && received - startedAt < CHUNK) total = received;
    }

    if (signal.aborted) {
      await part.flush();
      patch(id, { receivedBytes: received });
      return;
    }

    const item = get(id)!;
    const { ext, mimeType, cover } = await tagFile(item, part);
    const fileName = `${downloadName(item)}.${ext}`;
    const saved = await part.finish(fileName, mimeType);
    if (item.target === 'native') {
      await localLibrary.addDownload({
        serverId: item.id,
        path: saved.path,
        dir: item.dir ?? saved.path.slice(0, saved.path.lastIndexOf('/')),
        title: item.title,
        artist: item.artist,
        album: item.album,
        durationMs: item.durationMs,
        codec: item.codec,
        bitrateKbps: item.bitrateKbps,
        thumbnail: item.thumbnail,
        cover,
      });
    }
    finishedInBatch++;
    patch(id, {
      status: 'done',
      path: saved.path,
      totalBytes: saved.size,
      receivedBytes: saved.size,
      completedAt: Date.now(),
      copyKept: saved.copyKept,
      error: undefined,
    });
  } catch (e) {
    await part?.flush().catch(() => {});
    if (signal.aborted) return;
    const message = errorText(e, i18n.t('library:download.failed'));
    patch(id, { status: 'failed', error: message });
    showToast({
      title: i18n.t('library:download.failed'),
      description: i18n.t('library:download.failedDesc', { title: get(id)?.title ?? '', message }),
      icon: 'info',
    });
  }
};

const stop = async (id: string) => {
  const r = running.get(id);
  if (!r) return;
  r.abort.abort();
  await r.done;
};

const newItem = (track: Track): DownloadItem => {
  const { downloadQuality, downloadFormat } = getSettings();
  const location = getLocation();
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    artistId: track.artistId,
    album: track.album,
    albumId: track.albumId,
    durationMs: track.durationMs,
    thumbnail: track.thumbnail,
    status: 'queued',
    quality: downloadQuality,
    format: downloadFormat,
    target: location.kind,
    dir: location.path,
    totalBytes: 0,
    receivedBytes: 0,
    addedAt: Date.now(),
  };
};

export interface RemoveResult {
  /** False when the file wasn't at its download location any more (or can't be reached). */
  fileDeleted: boolean;
  reason?: string;
}

export const downloads = {
  /** Loads the list and resumes interrupted downloads. Called once at startup. */
  init(): Promise<void> {
    return load();
  },

  /**
   * Queue server tracks for download; ones already downloaded or queued are skipped.
   * Returns how many were added. Call it from the click that asked for the download: the
   * first one on Chromium asks for a folder, which needs that click.
   */
  async enqueue(tracks: Track[]): Promise<number> {
    await load();
    const known = new Set(items.map((i) => i.id));
    const fresh = tracks.filter((t) => t.source !== 'local' && !known.has(t.id));
    if (fresh.length > 0 && (await askForWebFolderOnce()) === 'browser') {
      showToast({
        title: i18n.t('library:download.browserTitle'),
        description: i18n.t('library:download.browserDesc'),
        icon: 'folder',
      });
    }
    // Failed and paused ones the user asks for again are simply resumed.
    for (const t of tracks) {
      const existing = get(t.id);
      if (existing && (existing.status === 'failed' || existing.status === 'paused'))
        patch(t.id, { status: 'queued', error: undefined });
    }
    if (fresh.length > 0) {
      const now = Date.now();
      items = [...items, ...fresh.map((t, i) => ({ ...newItem(t), addedAt: now + i }))];
      emit();
      persistSoon(true);

      const aiAvailable = store.getState().ai.available;
      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

      if (aiAvailable && isOnline) {
        for (const t of fresh) titlesPending.add(t.id);
        void (async () => {
          try {
            const fixes = await shortTitlesFor(fresh, (items) => api.aiTitles(items, { wait: true }));
            if (fixes.size > 0) {
              for (const t of fresh) {
                const fix = fixes.get(t.id) ?? fixes.get(t.id.replace(/^yt:/, ''));
                if (fix) {
                  const current = get(t.id);
                  if (current && !running.has(t.id) && current.status !== 'done') {
                    patch(t.id, { title: fix.title, artist: fix.artist });
                  }
                }
              }
            }
          } catch {
            // Keep original titles on unexpected error
          } finally {
            for (const t of fresh) titlesPending.delete(t.id);
            pump();
          }
        })();
      }
    }
    pump();
    return fresh.length;
  },

  async pause(id: string): Promise<void> {
    const item = get(id);
    if (!item || (item.status !== 'queued' && item.status !== 'downloading')) return;
    patch(id, { status: 'paused' });
    await stop(id);
    // run() may have written its last bytes after the status change; keep it paused.
    if (get(id)?.status !== 'done') patch(id, { status: 'paused' });
  },

  /** Resume a paused download, or retry a failed one. */
  async resume(id: string): Promise<void> {
    await load();
    const item = get(id);
    if (!item || (item.status !== 'paused' && item.status !== 'failed')) return;
    patch(id, { status: 'queued', error: undefined });
    pump();
  },

  async pauseAll(): Promise<void> {
    await Promise.all(
      items.filter((i) => i.status === 'queued' || i.status === 'downloading').map((i) => downloads.pause(i.id)),
    );
  },

  async resumeAll(): Promise<void> {
    for (const i of items)
      if (i.status === 'paused' || i.status === 'failed') patch(i.id, { status: 'queued', error: undefined });
    pump();
  },

  /**
   * Remove a download from the list. A finished file is deleted from the folder it was
   * saved to; if that fails (moved, renamed, already deleted, no access) it's only
   * removed from the list. An unfinished one has its part file thrown away.
   */
  async remove(id: string): Promise<RemoveResult> {
    await load();
    let item = get(id);
    if (!item) return { fileDeleted: false };
    titlesPending.delete(id);
    await stop(id);
    // It may have finished while it was being stopped: then there's a file to delete.
    item = get(id) ?? item;
    const target = targetFor(item);
    let result: RemoveResult = { fileDeleted: true };
    if (item.status === 'done' && item.path) {
      try {
        await target.removeFile(item.path);
      } catch (e) {
        result = {
          fileDeleted: false,
          reason:
            e instanceof FileMissingError
              ? errorText(e)
              : i18n.t('library:download.couldNotDeleteFile', {
                  reason: errorText(e, i18n.t('library:download.unknownError')),
                }),
        };
      }
    } else {
      try {
        await (await target.open()).discard();
      } catch {
        // Nothing to clean up.
      }
    }
    if (item.target === 'native') await localLibrary.forgetDownload(id);
    items = items.filter((i) => i.id !== id);
    emit();
    persistSoon(true);
    return result;
  },

  /** Browser target: hand the kept copy to the browser's Downloads again. False when there is none. */
  async saveAgain(id: string): Promise<boolean> {
    const item = get(id);
    if (!item || item.status !== 'done' || !item.path) return false;
    const saved = (await targetFor(item).saveAgain?.(item.path)) ?? false;
    if (!saved && item.copyKept) patch(id, { copyKept: false });
    return saved;
  },

  /** Remove several downloads; returns how many files could not be deleted from disk. */
  async removeMany(ids: string[]): Promise<number> {
    let kept = 0;
    for (const id of ids) if (!(await downloads.remove(id)).fileDeleted) kept++;
    return kept;
  },

  /** A playable Track for a download (for the Downloads screen). */
  toTrack(item: DownloadItem): Track {
    return {
      id: item.id,
      title: item.title,
      artistId: item.artistId,
      artist: item.artist,
      albumId: item.albumId,
      album: item.album,
      durationMs: item.durationMs,
      source: 'server',
      codec: item.codec ?? null,
      bitrateKbps: item.bitrateKbps ?? null,
      playCount: 0,
      favourite: false,
      addedAt: item.addedAt,
      thumbnail: item.thumbnail,
    };
  },
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const getDownloadsSnapshot = (): DownloadsSnapshot => {
  return snapshot;
};

export const useDownloads = (): DownloadsSnapshot => {
  useEffect(() => {
    void load();
  }, []);
  return useSyncExternalStore(subscribe, getDownloadsSnapshot);
};

/** One track's download, if it has one. Re-renders only when that item changes. */
export const useDownload = (trackId: string): DownloadItem | undefined => {
  return useSyncExternalStore(subscribe, () => snapshot.byId.get(trackId));
};

/** 0..1, or null when the size isn't known yet. */
export const downloadProgress = (item: DownloadItem): number | null => {
  return item.totalBytes > 0 ? Math.min(1, item.receivedBytes / item.totalBytes) : null;
};
