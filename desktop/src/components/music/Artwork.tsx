import React, { useEffect, useState } from 'react';
import { cn } from '../../lib/cn';
import { API_BASE } from '../../api/auth';
import { isInAppYoutubeAllowed } from '../../youtube/inApp';
import { getDownloadCover, localArtUrl } from '../../storage/local';
import { directImageUrl, sizedImageUrl, trackThumbUrl } from '../../../../shared/catalog/images';
import { coverGradient, type ArtVariant } from '../../lib/coverGradient';
export type { ArtVariant } from '../../lib/coverGradient';

const ART_VARIANTS: readonly ArtVariant[] = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11', 'a12'];

/** The artwork variant for a list position, cycling through the twelve in order. */
export const artVariantAt = (index: number): ArtVariant =>
  ART_VARIANTS[((index % ART_VARIANTS.length) + ART_VARIANTS.length) % ART_VARIANTS.length];

export interface ArtworkProps {
  src?: string | null;
  alt?: string;
  variant?: ArtVariant;
  size?: number;
  /**
   * The image size to ask for when the box is sized by CSS (no `size`): Now Playing's cover
   * is drawn up to 440 px, so a 120 px search thumbnail would be stretched four times.
   */
  resolution?: 64 | 140 | 300 | 640;
  radius?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'circ';
  rings?: boolean;
  className?: string;
}

const radiusClass = {
  xs: 'art-r-xs',
  sm: 'rounded-sm',
  md: '',
  lg: 'rounded-lg',
  xl: 'rounded-xl',
  circ: 'rounded-[999px]',
};

/** Artwork for a track: a download's own embedded cover, else its catalogue artwork. */
export const trackArtwork = (
  track: { id: string; source: string; thumbnail?: string },
  size?: 64 | 140 | 300 | 640,
): string | undefined => getDownloadCover(track.id) ?? catalogArtwork(track, size);

/** Artwork from the catalogue: its own thumbnail, else the server's — local files have none. */
export const catalogArtwork = (
  track: { id: string; source: string; thumbnail?: string },
  size?: 64 | 140 | 300 | 640,
): string | undefined => {
  if (track.thumbnail) return track.thumbnail;
  if (track.source === 'local') return undefined;
  // In the desktop window, straight from YouTube's image CDN rather than the backend's redirect.
  if (isInAppYoutubeAllowed() && track.id.startsWith('yt:')) return trackThumbUrl(track.id.slice(3));
  return `/api/v1/tracks/${track.id}/artwork${size ? `?size=${size}` : ''}`;
};

/**
 * A playlist's cover, which follows its first song. The change date in the URL fetches it again
 * after an edit: an empty playlist's 404 was never retried once songs were added.
 */
export const playlistArtwork = (
  playlist: { id: string; thumbnail?: string; updatedAt?: number },
  size: 64 | 140 | 300,
): string =>
  playlist.thumbnail ||
  `/api/v1/playlists/${playlist.id}/artwork?size=${size}${playlist.updatedAt ? `&v=${playlist.updatedAt}` : ''}`;

export const resolveArtworkUrl = (url?: string | null, targetSize?: number): string | undefined => {
  if (!url) return undefined;
  if (url.startsWith('file://')) return url;
  let resolved = url;
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    const origin = API_BASE.replace(/\/api\/v1\/?$/, '');
    resolved = `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
  }

  const sizeParam = targetSize && (targetSize <= 64 ? 64 : targetSize <= 140 ? 140 : targetSize <= 300 ? 300 : 640);
  // A large cover of a YouTube video: the backend's 640 route picks the largest thumbnail the
  // video has (maxresdefault where there is one), which the CDN URL alone can't know.
  // (Piped-proxied thumbnails name the CDN in `host=`; directImageUrl reads it back.)
  const video =
    sizeParam === 640 &&
    /^https:\/\/i\d?\.ytimg\.com\/vi\/([\w-]{6,})\/[a-z]*default\.jpg/.exec(directImageUrl(resolved));
  if (video) return `${API_BASE}/tracks/yt:${video[1]}/artwork?size=640`;
  // In-app items carry YouTube CDN urls, which take their size in the url itself.
  if (sizeParam && /^https:\/\/[^/]*(ytimg\.com|googleusercontent\.com|ggpht\.com)\//.test(resolved)) {
    return sizedImageUrl(resolved, sizeParam);
  }
  if (sizeParam && resolved.includes('/artwork')) {
    const separator = resolved.includes('?') ? '&' : '?';
    if (!resolved.includes('size=')) {
      resolved = `${resolved}${separator}size=${sizeParam}`;
    }
  }

  return resolved;
};

const Artwork = ({
  src,
  alt = '',
  variant = 'a1',
  size,
  resolution,
  radius = 'md',
  rings = false,
  className,
}: ArtworkProps) => {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  // The larger image failed (offline, or the server can't be reached): show the original instead.
  const [useOriginal, setUseOriginal] = useState(false);

  // A local file's own cover (desktop window) is read from disk into a blob URL first.
  const fileSrc = src?.startsWith('file://') ? src : undefined;
  const [blobSrc, setBlobSrc] = useState<{ file: string; url?: string }>();
  useEffect(() => {
    if (!fileSrc) return;
    let live = true;
    void localArtUrl(fileSrc).then((url) => live && setBlobSrc({ file: fileSrc, url }));
    return () => {
      live = false;
    };
  }, [fileSrc]);

  const original = resolveArtworkUrl(src, size);
  const larger = resolution && !size ? resolveArtworkUrl(src, resolution) : original;
  const resolvedSrc = fileSrc
    ? blobSrc?.file === fileSrc
      ? blobSrc.url
      : undefined
    : useOriginal || larger === original
      ? original
      : larger;
  useEffect(() => {
    setUseOriginal(false);
    setError(false);
  }, [src]);

  return (
    <span
      className={cn(
        'art relative overflow-hidden flex items-center justify-center flex-none select-none',
        coverGradient[variant],
        radiusClass[radius],
        rings && 'art-rings',
        className,
      )}
      style={size ? { width: `${size}px`, height: `${size}px` } : undefined}
      aria-hidden={!alt}
    >
      {resolvedSrc && !error && (
        <img
          src={resolvedSrc}
          alt={alt}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => (resolvedSrc !== original ? setUseOriginal(true) : setError(true))}
          className={cn(
            'absolute inset-0 w-full h-full object-cover transition-opacity duration-300',
            loaded ? 'opacity-100' : 'opacity-0',
          )}
        />
      )}
    </span>
  );
};
export default Artwork;
