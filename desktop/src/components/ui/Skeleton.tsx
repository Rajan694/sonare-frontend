import React from 'react';
import { cn } from '../../lib/cn';

/**
 * Loading placeholders. Every primitive pulses (`animate-pulse` — the keyframes are stopped by the
 * `prefers-reduced-motion` block in styles.css) and is decorative (`aria-hidden`): whoever renders one
 * marks the loading region itself with `aria-busy="true"` instead.
 */
const pulse = 'animate-pulse bg-s4';

/** One text line. `className` sets the size/shape (e.g. `h-4 w-1/2 rounded`). */
export const SkeletonLine = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn(pulse, 'rounded', className)} />
);

/** One block. `className` sets the box (size, radius, surface) — e.g. a Card-sized tile. */
export const SkeletonBlock = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn(pulse, className)} />
);

/** A circular block (artist avatar). `className` sets the size — e.g. `w-[160px] h-[160px]`. */
export const SkeletonCircle = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn(pulse, 'rounded-full', className)} />
);

const range = (count: number) => Array.from({ length: Math.max(0, count) }, (_, i) => i);

/**
 * `count` SongRow-shaped rows (h-14), stacked like the tables that load. The wrapper is the loading
 * region, so it carries `aria-busy`; `className` sets the stack's own spacing/positioning,
 * `rowClassName` sets each row's box (e.g. a taller downloads row), and extra props (e.g.
 * `data-testid`) land on the wrapper.
 */
export const SkeletonRows = ({
  count,
  className,
  rowClassName,
  ...rest
}: { count: number; className?: string; rowClassName?: string } & React.HTMLAttributes<HTMLDivElement>) => (
  <div aria-busy="true" className={cn('flex flex-col gap-2', className)} {...rest}>
    {range(count).map((i) => (
      <SkeletonBlock key={i} className={cn('h-14 rounded-[10px]', rowClassName)} />
    ))}
  </div>
);

/**
 * `count` Card-sized tiles in a flex-wrap row. `className` on the wrapper sets the layout (gap,
 * wrap); `tileClassName` sets each tile's box. The square-art card shape
 * (`acard w-[160px] h-[210px] rounded-md`) is the default.
 */
export const SkeletonTiles = ({
  count,
  className,
  tileClassName,
}: {
  count: number;
  className?: string;
  tileClassName?: string;
}) => (
  <div aria-busy="true" className={cn('flex gap-4 flex-wrap', className)}>
    {range(count).map((i) => (
      <SkeletonBlock key={i} className={cn('acard w-[160px] h-[210px] rounded-md flex-none', tileClassName)} />
    ))}
  </div>
);

/** Simple loading skeleton shown while a lazy route chunk is still fetching. */
export const Skeleton = () => (
  <div className="flex flex-col gap-4 animate-pulse pt-6" aria-hidden>
    <div className="h-4 w-1/3 rounded bg-s4" />
    <div className="h-4 w-1/2 rounded bg-s4" />
    <div className="h-4 w-3/4 rounded bg-s4" />
  </div>
);
