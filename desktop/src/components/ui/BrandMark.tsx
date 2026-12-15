import { useId } from 'react';
import { cn } from '../../lib/cn';
import { brutal } from '../../styles/themes/brutal';

/** The logo's three bars (on the 256-unit tile). */
const Bars = ({ fill }: { fill: string }) => (
  <>
    <rect x="42" y="80" width="40" height="96" rx="20" fill={fill} />
    <rect x="108" y="40" width="40" height="176" rx="20" fill={fill} />
    <rect x="174" y="68" width="40" height="120" rx="20" fill={fill} />
  </>
);

/**
 * The Sonare logo tile (design-system/sonare-logo, green tile). Header sizes are under
 * 32px, so it draws the logo's small three-bar version - the five-bar one thins out there.
 * `themed` (the app's own bars) paints the tile in the theme's accent and ink instead (flat and
 * framed on Neo-brutalist: brutal.brandMark), so it matches each theme's design; the landing and
 * admin pages keep the brand green.
 */
export const BrandMark = ({
  size = 28,
  className,
  themed = false,
}: {
  size?: number;
  className?: string;
  themed?: boolean;
}) => {
  const gradient = `sonare-${useId().replace(/[^\w-]/g, '')}`;
  if (themed) {
    return (
      <span
        className={cn(
          'inline-block flex-none overflow-hidden rounded-[22.6%] [background:linear-gradient(135deg,var(--color-acc),var(--color-acc3))] text-accink [&_svg]:block',
          brutal.brandMark,
          className,
        )}
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 256 256" width={size} height={size}>
          <Bars fill="currentColor" />
        </svg>
      </span>
    );
  }
  return (
    <svg viewBox="0 0 256 256" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="256" y2="256" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#00E28A" />
          <stop offset="1" stopColor="#00C074" />
        </linearGradient>
      </defs>
      <rect width="256" height="256" rx="58" fill={`url(#${gradient})`} />
      <Bars fill="#000" />
    </svg>
  );
};
