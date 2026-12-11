import { useEffect, useState } from 'react';
import { SonareLibrary } from '../native/SonareLibrary';
import { base64ToBytes, pickArtColor } from '../../../shared/color/artColor';

/** Picked colours by cover url; null for a cover with no colour to glow (or that can't be read). */
export const artColorCache = new Map<string, string | null>();

/** Covers being read right now, so two mounted hooks ask the native module only once. */
const pending = new Map<string, Promise<string | null>>();

export const clearArtColorCache = () => {
  artColorCache.clear();
};

/** The cover's colour, read once per cover and shared by every hook asking for it. */
const readArtColor = (uri: string): Promise<string | null> => {
  const running = pending.get(uri);
  if (running) return running;
  const read = SonareLibrary.artworkPixels(uri, 16)
    .then((pixels) => (pixels ? pickArtColor(base64ToBytes(pixels)) : null))
    .catch(() => null)
    .then((color) => {
      artColorCache.set(uri, color);
      pending.delete(uri);
      return color;
    });
  pending.set(uri, read);
  return read;
};

/**
 * The Now Playing glow's colour, from the cover shrunk to 16 x 16 (shared/color/artColor.ts).
 * Null while it is worked out, for a colourless cover and on any error: the player then keeps
 * today's look (the blurred cover alone).
 */
export const useArtColor = (uri?: string | null): string | null => {
  const [picked, setPicked] = useState<{ uri: string; color: string | null } | null>(null);

  useEffect(() => {
    if (!uri || artColorCache.has(uri)) return;
    let active = true;
    readArtColor(uri).then((color) => {
      if (active) setPicked({ uri, color });
    });
    return () => {
      active = false;
    };
  }, [uri]);

  if (!uri) return null;
  if (artColorCache.has(uri)) return artColorCache.get(uri) ?? null;
  return picked?.uri === uri ? picked.color : null;
};
