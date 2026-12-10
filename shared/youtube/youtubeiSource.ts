// YouTubeSource implementation backed by youtubei.js via the InnertubeLike interface.
// Implements getStream, search, suggestions. Other methods throw SourceError('unavailable').

import type {
  Streams,
  PipedStream,
  SearchPage,
  StreamItem,
  Channel,
  ChannelTab,
  ChannelTabItem,
  ChannelTabPage,
  Playlist,
  PlaylistPage,
} from '../catalog/pipedTypes.js';
import type { YouTubeSource } from '../catalog/source.js';
import { SourceError } from '../catalog/source.js';
import type { InnertubeLike, YTBasicInfoResult, YTMusicSection, YTSuggestionItem } from './innertubeLike.js';
import {
  classifyError,
  classifyPlayability,
  extractContinuationToken,
  extractText,
  filterToType,
  getAllNodes,
  largestThumb,
  mapSearchItem,
  parseSubscriberCount,
  parseVideoCount,
  playlistItemToChannelTabItem,
  probeTarget,
  toPipedStream,
  upNextToStreamItem,
  videoToStreamItem,
} from './youtubeiHelpers.js';

export { probeRange } from './youtubeiHelpers.js';

// ---------------------------------------------------------------------------
// createYoutubeiSource
// ---------------------------------------------------------------------------

export interface YoutubeiSourceOpts {
  /** Clients to try for getStream, in order. Default: ['VISIONOS']. */
  clients?: string[];
  /**
   * HTTP status of a tiny ranged GET on a stream url, made with the app's own transport. Some
   * YouTube sessions only get "limited" urls (206 for the first ~1 MB, 403 past it), so
   * getStream checks one url this way before handing it out. Leave it out to skip the check.
   */
  probe?: (url: string, contentLength: number) => Promise<number>;
  /** A fresh Innertube session, used when the current one only gets limited urls. */
  newSession?: () => Promise<InnertubeLike>;
}

/** A YouTubeSource that can also be told to start over with a fresh YouTube session. */
export interface YoutubeiSource extends YouTubeSource {
  /** Switch to a fresh session (no-op without `newSession`). For urls that 403 after the probe passed. */
  refresh(): Promise<void>;
}

/** Sessions tried per getStream before giving up on limited urls. */
const MAX_SESSIONS = 3;

export function createYoutubeiSource(yt: InnertubeLike, opts: YoutubeiSourceOpts = {}): YoutubeiSource {
  const clients = opts.clients ?? ['VISIONOS'];
  // The session every call goes through; replaced when it only gets limited stream urls.
  let current = yt;

  // ---- getStream -----------------------------------------------------------
  async function extractStreams(videoId: string): Promise<Streams> {
    let lastError: SourceError | null = null;
    const statuses: Array<{ status?: string; reason?: string }> = [];

    for (const client of clients) {
      let info: YTBasicInfoResult;
      try {
        info = await current.getBasicInfo(videoId, { client });
      } catch (_err) {
        lastError = new SourceError('unavailable', `Network error for client ${client}: ${String(_err)}`);
        continue;
      }

      const ps = info.playability_status;
      statuses.push({ status: ps?.status, reason: ps?.reason });
      if (ps?.status !== 'OK') continue;

      const sd = info.streaming_data;
      if (!sd) continue;

      // Collect audio-only adaptive formats that have a plain url (no decipher).
      const audioFormats = (sd.adaptive_formats ?? []).filter((f) => f.has_audio && !f.has_video && f.url);
      // Collect muxed formats (both audio+video) that have a url.
      const muxedFormats = (sd.formats ?? []).filter((f) => f.url);

      if (audioFormats.length === 0 && muxedFormats.length === 0) continue;

      const bi = info.basic_info;
      const title = bi.title ?? '';
      const uploader = bi.author ?? '';
      const uploaderUrl = bi.channel_id ? `/channel/${bi.channel_id}` : '';
      const thumbnailUrl = largestThumb(bi.thumbnail);
      const duration = bi.duration ?? 0;

      return {
        title,
        description: '',
        uploadDate: '',
        uploader,
        uploaderUrl,
        uploaderAvatar: '',
        thumbnailUrl,
        hls: '',
        dash: '',
        lbryId: null,
        category: 'Music',
        license: '',
        visibility: 'public',
        tags: [],
        metaInfo: [],
        uploaderVerified: false,
        duration,
        views: -1,
        likes: -1,
        dislikes: -1,
        uploaderSubscriberCount: -1,
        uploaded: -1,
        audioStreams: audioFormats.map(toPipedStream),
        videoStreams: muxedFormats.map(toPipedStream),
        relatedStreams: [],
        subtitles: [],
        livestream: false,
        proxyUrl: '',
        chapters: [],
        previewFrames: [],
      };
    }

    // All clients failed — classify
    const hasBlocked = statuses.some((s) => classifyPlayability(s.status, s.reason) === 'blocked');
    const hasNotFound = statuses.some((s) => classifyPlayability(s.status, s.reason) === 'not_found');
    if (hasBlocked) throw new SourceError('blocked', 'All clients blocked');
    if (hasNotFound) throw new SourceError('not_found', 'Video not found');
    throw lastError ?? new SourceError('unavailable', 'All clients failed');
  }

  async function getStream(videoId: string): Promise<Streams> {
    for (let session = 1; ; session++) {
      const streams = await extractStreams(videoId);
      const target = opts.probe && probeTarget(streams);
      if (!opts.probe || !target) return streams;

      let status = 0;
      try {
        status = await opts.probe(target.url, target.contentLength);
      } catch {
        // Network trouble on the probe: treat this session's urls as unusable.
      }
      if (status === 200 || status === 206) return streams;

      if (!opts.newSession || session >= MAX_SESSIONS) {
        throw status === 403
          ? new SourceError('blocked', 'YouTube only gave limited stream urls')
          : new SourceError('unavailable', `Stream check failed (${status || 'network error'})`);
      }
      current = await opts.newSession();
    }
  }

  async function refresh(): Promise<void> {
    if (opts.newSession) current = await opts.newSession();
  }

  // ---- search --------------------------------------------------------------
  async function search(q: string, filter?: string): Promise<SearchPage> {
    const type = filterToType[filter ?? ''];
    if (!type) {
      // If no specific filter, default to song search
      return doSearch(q, 'song', 'music_songs');
    }
    return doSearch(q, type, filter!);
  }

  async function doSearch(
    q: string,
    type: 'song' | 'album' | 'artist' | 'playlist',
    filter: string,
  ): Promise<SearchPage> {
    try {
      const res = await current.music.search(q, { type });
      const section = res.contents?.[0] as YTMusicSection | undefined;
      const items = (section?.contents ?? [])
        .map((item: any) => mapSearchItem(item, type))
        .filter(Boolean) as StreamItem[];
      const continuation = section?.continuation ?? null;
      const nextpage = continuation ? JSON.stringify({ t: continuation, f: filter }) : null;
      return { items, nextpage, suggestion: null, corrected: false };
    } catch (err) {
      if (err instanceof SourceError) throw err;
      throw new SourceError('unavailable', `Music search failed: ${String(err)}`);
    }
  }

  // ---- searchNextPage ------------------------------------------------------
  async function searchNextPage(_q: string, nextpage: string, filter?: string): Promise<SearchPage> {
    if (!current.actions) {
      throw new SourceError('unavailable', 'Actions service not available on this Innertube instance');
    }
    try {
      let token = nextpage;
      let effectiveFilter = filter;
      try {
        const parsed = JSON.parse(nextpage);
        if (parsed && typeof parsed === 'object') {
          if (parsed.t) token = parsed.t;
          if (parsed.f) effectiveFilter = parsed.f;
        }
      } catch {
        // raw token
      }

      const res = await current.actions.execute('/search', {
        continuation: token,
        client: 'YTMUSIC',
        parse: true,
      });

      const type = filterToType[effectiveFilter ?? ''] || 'song';
      const rawItems = res?.continuation_contents?.contents ?? [];
      const items = rawItems.map((item: any) => mapSearchItem(item, type)).filter(Boolean) as StreamItem[];

      const nextToken = res?.continuation_contents?.continuation ?? null;
      const nextpageStr = nextToken ? JSON.stringify({ t: nextToken, f: effectiveFilter }) : null;

      return {
        items,
        nextpage: nextpageStr,
        suggestion: null,
        corrected: false,
      };
    } catch (err) {
      throw classifyError(err);
    }
  }

  // ---- suggestions ---------------------------------------------------------
  async function suggestions(query: string): Promise<string[]> {
    try {
      const sections = await current.music.getSearchSuggestions(query);
      const out: string[] = [];
      for (const section of sections ?? []) {
        for (const item of (section as { contents?: YTSuggestionItem[] }).contents ?? []) {
          const text =
            extractText((item as YTSuggestionItem).suggestion) ??
            extractText((item as YTSuggestionItem).title) ??
            extractText((item as YTSuggestionItem).name);
          if (typeof text === 'string' && text.trim().length > 0) {
            out.push(text.trim());
          }
        }
      }
      return out;
    } catch (err) {
      if (err instanceof SourceError) throw err;
      throw new SourceError('unavailable', `Suggestions failed: ${String(err)}`);
    }
  }

  // ---- trending ------------------------------------------------------------
  async function trending(_region?: string): Promise<StreamItem[]> {
    if (typeof current.getTrending === 'function') {
      try {
        const res = await current.getTrending();
        if (Array.isArray(res)) return res;
        if (res?.videos && Array.isArray(res.videos)) {
          return res.videos.map(videoToStreamItem).filter(Boolean) as StreamItem[];
        }
      } catch (err) {
        throw classifyError(err);
      }
    }
    throw new SourceError('unavailable', 'Trending endpoint unavailable on this YouTube source');
  }

  // ---- channel -------------------------------------------------------------
  async function channel(id: string): Promise<Channel> {
    if (typeof current.getChannel !== 'function') {
      throw new SourceError('unavailable', 'Channel endpoint not available on this Innertube instance');
    }
    try {
      const cleanId = id.startsWith('yt:') ? id.slice(3) : id;
      const ch = await current.getChannel(cleanId);

      // Extract channel name
      const header = ch.header;
      const content = header?.content;
      const name =
        extractText(ch.metadata?.title) ??
        extractText(content?.title) ??
        extractText(header?.page_title) ??
        extractText(header?.author?.name) ??
        '';

      const isTopic = name.toLowerCase().endsWith('- topic') || cleanId.endsWith('_topic');

      // Avatar
      const avatarUrl =
        largestThumb(content?.image?.avatar?.[0]?.image) ||
        largestThumb(ch.metadata?.avatar) ||
        largestThumb(header?.author?.thumbnails);

      // Banner
      const bannerUrl = largestThumb(content?.banner?.image) || largestThumb(header?.banner);

      // Subscriber count
      let subCount = -1;
      if (header?.subscribers) {
        subCount = parseSubscriberCount(header.subscribers) ?? -1;
      }
      if (subCount < 0 && content?.metadata?.metadata_rows) {
        for (const row of content.metadata.metadata_rows) {
          for (const part of row.metadata_parts ?? []) {
            const t = part.text?.text;
            if (t && t.toLowerCase().includes('subscriber')) {
              subCount = parseSubscriberCount(t) ?? -1;
              break;
            }
          }
          if (subCount >= 0) break;
        }
      }

      // Related streams: Topic channels have empty relatedStreams per requirements!
      const relatedStreams: StreamItem[] = [];
      if (!isTopic && Array.isArray(ch.videos)) {
        for (const v of ch.videos) {
          const item = videoToStreamItem(v);
          if (item) relatedStreams.push(item);
        }
      }

      // Find tabs (specifically releases / albums tab)
      const tabs: ChannelTab[] = [];
      const allTabs = getAllNodes(ch.page?.contents_memo || ch.memo);
      for (const node of allTabs) {
        const t = node as any;
        if (t?.type === 'Tab' || t?.type === 'ExpandableTab') {
          const tabTitle = (extractText(t?.title) || '').toLowerCase();
          const tabUrl = (t?.endpoint?.metadata?.url || '').toLowerCase();
          if (tabTitle.includes('release') || tabTitle.includes('album') || tabUrl.includes('releases')) {
            const payload = t.endpoint?.payload;
            if (payload?.browseId || payload?.params) {
              tabs.push({
                name: 'albums',
                data: JSON.stringify({
                  browseId: payload.browseId ?? cleanId,
                  params: payload.params,
                  channelId: cleanId,
                }),
              });
              break;
            }
          }
        }
      }

      // If no endpoint tab found but ch.tabs has strings (or has_releases)
      if (
        tabs.length === 0 &&
        ((ch as any).has_releases ||
          ch.tabs?.some(
            (t) => typeof t === 'string' && (t.toLowerCase() === 'releases' || t.toLowerCase() === 'albums'),
          ))
      ) {
        tabs.push({
          name: 'albums',
          data: JSON.stringify({
            browseId: cleanId,
            params: 'EghyZWxlYXNlc_IGBQoDsgEA',
            channelId: cleanId,
          }),
        });
      }

      return {
        id: cleanId,
        name,
        avatarUrl,
        bannerUrl,
        description: '',
        nextpage: null,
        subscriberCount: subCount >= 0 ? subCount : 0,
        verified: true,
        relatedStreams,
        tabs: tabs.length > 0 ? tabs : undefined,
      };
    } catch (err) {
      throw classifyError(err);
    }
  }

  // ---- channelTabs ---------------------------------------------------------
  async function channelTabs(data: string): Promise<ChannelTabPage> {
    if (!current.actions) {
      throw new SourceError('unavailable', 'Actions service not available on this Innertube instance');
    }
    try {
      let payload: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(data);
        if (parsed && typeof parsed === 'object') {
          payload = parsed as Record<string, unknown>;
        } else if (typeof parsed === 'string') {
          payload = { token: parsed };
        }
      } catch {
        payload = { token: data };
      }

      const browseArgs: Record<string, unknown> = { parse: true };
      if (payload.token) {
        browseArgs.token = payload.token;
      } else if (payload.continuation) {
        browseArgs.continuation = payload.continuation;
      } else {
        if (payload.browseId) browseArgs.browseId = payload.browseId;
        if (payload.params) browseArgs.params = payload.params;
      }

      const res = await current.actions.execute('/browse', browseArgs);
      const nodes = getAllNodes(res);
      const content: ChannelTabItem[] = [];
      const seen = new Set<string>();

      for (const node of nodes) {
        const item = node as any;
        if (item?.type === 'Playlist' || item?.type === 'GridPlaylist') {
          const tabItem = playlistItemToChannelTabItem(item);
          if (tabItem && tabItem.url && !seen.has(tabItem.url)) {
            seen.add(tabItem.url);
            content.push(tabItem);
          }
        }
      }

      const nextToken = extractContinuationToken(res);
      const nextpage = nextToken ? JSON.stringify({ token: nextToken }) : null;

      return { content, nextpage };
    } catch (err) {
      throw classifyError(err);
    }
  }

  // ---- playlist ------------------------------------------------------------
  async function playlist(id: string): Promise<Playlist> {
    if (typeof current.getPlaylist !== 'function') {
      throw new SourceError('unavailable', 'Playlist endpoint not available on this Innertube instance');
    }
    try {
      const cleanId = id.startsWith('VL') ? id.slice(2) : id;
      const res = await current.getPlaylist(cleanId);
      const info = res.info ?? {};
      const title = info.title ?? '';
      const description = info.description ?? '';
      const uploader = info.author?.name ?? '';
      const uploaderUrl = info.author?.id ? `/channel/${info.author.id}` : '';
      const uploaderAvatar = largestThumb(info.author?.thumbnails);
      const thumbnailUrl = largestThumb(info.thumbnails);
      const rawVideos = res.videos ?? [];
      const relatedStreams = rawVideos.map(videoToStreamItem).filter(Boolean) as StreamItem[];
      const videoCountParsed = parseVideoCount(info.total_items);
      const videos = videoCountParsed >= 0 ? videoCountParsed : relatedStreams.length;

      // The page also carries tokens for other shelves (recommended videos): a playlist that
      // says it has no more songs gets no next page, or "Load more" would add unrelated videos.
      const nextToken =
        res.has_continuation === false
          ? null
          : (extractContinuationToken(res.memo) ?? extractContinuationToken(res.page?.contents_memo));
      const nextpage = nextToken ? JSON.stringify({ token: nextToken, playlistId: cleanId }) : null;

      return {
        name: title,
        thumbnailUrl,
        description,
        bannerUrl: '',
        nextpage,
        uploader,
        uploaderUrl,
        uploaderAvatar,
        videos,
        relatedStreams,
      };
    } catch (err) {
      throw classifyError(err);
    }
  }

  // ---- playlistNextPage ----------------------------------------------------
  async function playlistNextPage(id: string, nextpage: string): Promise<PlaylistPage> {
    if (!current.actions) {
      throw new SourceError('unavailable', 'Actions service not available on this Innertube instance');
    }
    try {
      let token = nextpage;
      try {
        const parsed = JSON.parse(nextpage);
        if (parsed && typeof parsed === 'object') {
          if (parsed.token) token = parsed.token;
          else if (parsed.t) token = parsed.t;
        }
      } catch {
        // raw token
      }

      const res = await current.actions.execute('/browse', {
        token,
        parse: true,
      });
      const nodes = getAllNodes(res);
      const streamItems: StreamItem[] = [];
      const seen = new Set<string>();

      for (const node of nodes) {
        const item = node as any;
        if (
          item?.type === 'LockupView' ||
          item?.type === 'PlaylistVideo' ||
          item?.type === 'CompactVideo' ||
          item?.type === 'Video'
        ) {
          const stream = videoToStreamItem(item);
          if (stream && stream.url && !seen.has(stream.url)) {
            seen.add(stream.url);
            streamItems.push(stream);
          }
        }
      }

      const nextToken = extractContinuationToken(res);
      const cleanId = id.startsWith('VL') ? id.slice(2) : id;
      const nextpageStr = nextToken ? JSON.stringify({ token: nextToken, playlistId: cleanId }) : null;

      return {
        relatedStreams: streamItems,
        nextpage: nextpageStr,
      };
    } catch (err) {
      throw classifyError(err);
    }
  }

  // ---- related -------------------------------------------------------------
  /** YouTube Music's radio for a song (the automix in its "Up next" panel), the seed included. */
  async function related(videoId: string): Promise<StreamItem[]> {
    if (typeof current.music.getUpNext !== 'function') {
      throw new SourceError('unavailable', 'Up next endpoint not available on this Innertube instance');
    }
    try {
      const panel = await current.music.getUpNext(videoId, true);
      return (panel.contents ?? []).map(upNextToStreamItem).filter(Boolean) as StreamItem[];
    } catch (err) {
      throw classifyError(err);
    }
  }

  return {
    getStream,
    refresh,
    search,
    searchNextPage,
    suggestions,
    trending,
    channel,
    channelTabs,
    playlist,
    playlistNextPage,
    related,
  };
}
