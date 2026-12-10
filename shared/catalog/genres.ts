export interface Genre {
  id: string;
  name: string;
  /** What opening the card searches for (GET /genres); the name when missing. */
  query?: string;
}

/** Shown until GET /genres answers (or when it can't). Matches the server's list. */
export const DEFAULT_GENRES: Genre[] = [
  { id: 'popular', name: 'Popular', query: 'popular hindi songs' },
  { id: 'top-this-year', name: 'Top this year', query: `top songs ${new Date().getFullYear()}` },
  { id: 'bollywood', name: 'Bollywood', query: 'bollywood hits' },
  { id: 'punjabi', name: 'Punjabi', query: 'punjabi songs' },
  { id: 'bhojpuri', name: 'Bhojpuri', query: 'bhojpuri songs' },
  { id: 'devotional', name: 'Devotional', query: 'devotional bhajan songs' },
  { id: 'party', name: 'Party', query: 'party songs' },
  { id: 'romantic', name: 'Romantic', query: 'romantic songs' },
  { id: 'sad', name: 'Sad', query: 'sad songs' },
  { id: 'lofi', name: 'Lo-fi', query: 'lofi songs' },
  { id: 'workout', name: 'Workout', query: 'workout songs' },
  { id: 'ghazal', name: 'Ghazal', query: 'ghazal' },
];

/** The bits of an i18next instance `genreName` needs (shared/ stays free of dependencies). */
export interface GenreTranslator {
  exists: (key: string) => boolean;
  t: (key: string) => string;
}

/** One of our genres reads in the app language; a genre only the server knows keeps its own name. */
export const genreName = (g: Genre, translate: GenreTranslator): string => {
  const key = `search:genre.${g.id}`;
  return translate.exists(key) ? translate.t(key) : g.name;
};

export const genreQuery = (g: Genre): string => {
  return g.query || g.name;
};
