import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';
import i18n from '../../i18n';
import { genreName as sharedGenreName, type Genre, type GenreTranslator } from '../../../../shared/catalog/genres';
import { coverGradient, type ArtVariant } from '../../lib/coverGradient';

export { DEFAULT_GENRES, genreQuery, type Genre } from '../../../../shared/catalog/genres';

/** One of our genres reads in the app language; a genre only the server knows keeps its own name. */
export const genreName = (g: Genre): string => sharedGenreName(g, i18n as unknown as GenreTranslator);

/**
 * A photo per genre id (shared/assets/genres, sources in its CREDITS.md). Genres without one -
 * the server can add more - keep the generated gradient across the whole card (`cardClass`).
 */
const GENRE_PHOTOS: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../../../shared/assets/genres/*.webp', { eager: true, import: 'default' }),
  ).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.webp'.length), url]),
);

export const genreVariant = (i: number): ArtVariant => {
  return `a${(i % 12) + 1}` as ArtVariant;
};

const cardClass =
  'art art-rings relative flex items-end flex-none overflow-hidden rounded-md p-[14px] h-[92px] no-underline border-0 cursor-pointer text-left hover:brightness-110';
const photoCardClass =
  'relative flex items-end flex-none overflow-hidden rounded-md p-[14px] h-[92px] group no-underline border-0 cursor-pointer text-left';
// Darkens the photo towards the label so white text reads on any of them.
const photoShade = { background: 'linear-gradient(to top, rgba(0,0,0,0.78), rgba(0,0,0,0.12) 75%)' };

export const GenreCard = ({
  id,
  name,
  variant,
  to,
  onClick,
}: {
  /** The genre id, which picks its photo. */
  id?: string;
  name: string;
  variant: ArtVariant;
  to?: string;
  onClick?: () => void;
}) => {
  const photo = id ? GENRE_PHOTOS[id] : undefined;
  const content = (
    <>
      {photo && (
        <>
          <img
            src={photo}
            alt=""
            loading="lazy"
            draggable={false}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <span className="absolute inset-0" style={photoShade} />
        </>
      )}
      <span className="text-title-l text-t1 font-semibold relative z-[1]">{name}</span>
    </>
  );
  // The variant's gradient stays underneath a photo, showing while it loads.
  const className = cn(photo ? photoCardClass : cardClass, coverGradient[variant]);
  return to ? (
    <Link to={to} className={className}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
};
