import { CAPS } from '../../lib/caps';
import type { Track } from '../../types';

// Folders live in Settings > Connection mode (/settings?section=connection), opened from the Songs tab's Folders button.
// Genres live in Search ("Browse categories"); the Library no longer has a Genres tab.
// Phone and tablet tabs: Songs, Albums, Artists, Downloads (when CAPS.downloads is enabled), Recent Queues.
const TABS_WITH_DOWNLOADS = ['Songs', 'Albums', 'Artists', 'Downloads', 'Recent Queues'] as const;
const TABS_WITHOUT_DOWNLOADS = ['Songs', 'Albums', 'Artists', 'Recent Queues'] as const;
export const TABS = CAPS.downloads ? TABS_WITH_DOWNLOADS : TABS_WITHOUT_DOWNLOADS;
export type Tab = (typeof TABS)[number];

export type SortKey = 'addedAt' | 'title' | 'artist' | 'album' | 'durationMs' | 'playCount';

/** Compare two tracks by key. Missing values sort last regardless of direction. */
export const compareBy =
  (key: SortKey, desc: boolean = false) =>
  (a: Track, b: Track): number => {
    const va = a[key];
    const vb = b[key];
    const aMissing = va === undefined || va === null || va === '';
    const bMissing = vb === undefined || vb === null || vb === '';
    if (aMissing && bMissing) return 0;
    if (aMissing) return 1;
    if (bMissing) return -1;
    const res =
      typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), undefined, { sensitivity: 'base' });
    return desc ? -res : res;
  };

/** Client-side sort for device-local files using compareBy. */
export const sortTracks = (list: Track[], key: SortKey, desc: boolean): Track[] => {
  return [...list].sort(compareBy(key, desc));
};

/**
 * Merge server songs with local device files.
 * - Drops local files already represented in the server list.
 * - When serverHasMore is true, drops local files that sort after the last loaded server song.
 * - Interleaves the remaining local files with server songs using the same comparator.
 */
export const mergeSongs = (
  server: Track[],
  localFiles: Track[],
  key: SortKey,
  desc: boolean,
  serverHasMore: boolean,
): Track[] => {
  const serverIds = new Set(server.map((t) => t.id));
  let localOnly = localFiles.filter((t) => !serverIds.has(t.id));

  const cmp = compareBy(key, desc);

  if (serverHasMore) {
    const lastServer = server.at(-1);
    if (lastServer) {
      localOnly = localOnly.filter((t) => cmp(t, lastServer) <= 0);
    }
  }

  localOnly = sortTracks(localOnly, key, desc);

  const merged: Track[] = [];
  let si = 0;
  let li = 0;
  while (si < server.length || li < localOnly.length) {
    const s = server[si];
    const l = localOnly[li];
    if (!s) {
      merged.push(l);
      li++;
      continue;
    }
    if (!l) {
      merged.push(s);
      si++;
      continue;
    }
    if (cmp(l, s) <= 0) {
      merged.push(l);
      li++;
    } else {
      merged.push(s);
      si++;
    }
  }
  return merged;
};
