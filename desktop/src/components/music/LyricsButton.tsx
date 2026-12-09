import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLyricsAvailability } from '../../api/lyricsAvailability';
import { cn } from '../../lib/cn';
import Icon from '../ui/Icon';
import type { Track } from '../../types';

/**
 * The Lyrics button of the player bar and Now Playing. A song whose lyrics can't be found (no
 * lyrics, or the lyrics site down) gets a disabled button whose tooltip says so; while that's
 * unknown the button works.
 */
const LyricsButton = ({
  track,
  className,
  iconSize,
}: {
  track: Track | null | undefined;
  className: string;
  iconSize: number;
}) => {
  const unavailable = useLyricsAvailability(track) === 'unavailable';
  const { t } = useTranslation('player');
  const unavailableTip = t('lyricsButton.unavailable');
  if (unavailable) {
    return (
      <span
        role="link"
        aria-disabled="true"
        aria-label={t('lyricsButton.title')}
        tabIndex={0}
        data-tip={unavailableTip}
        className={cn(className, 'opacity-40 cursor-not-allowed')}
      >
        <Icon name="lyrics" size={iconSize} />
      </span>
    );
  }
  return (
    <Link to="/lyrics" className={className} aria-label={t('lyricsButton.title')} data-tip={t('lyricsButton.title')}>
      <Icon name="lyrics" size={iconSize} />
    </Link>
  );
};

export default LyricsButton;
