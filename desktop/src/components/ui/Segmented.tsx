import React from 'react';
import { motion, LayoutGroup } from 'motion/react';
import { cn } from '../../lib/cn';
import { brutal } from '../../styles/themes/brutal';
import Icon, { type IconName } from './Icon';
import { transition } from '../../lib/motion';

interface SegmentOptions {
  id: string;
  label: string;
  icon?: IconName;
}

interface SegmentedProps {
  options: SegmentOptions[];
  value: string;
  onChange: (id: string) => void;
  color?: 'acc' | 'gold';
  className?: string;
  layoutId?: string;
}

export const Segmented = ({
  options,
  value,
  onChange,
  color = 'acc',
  className,
  layoutId = 'seg-pill-bg',
}: SegmentedProps) => {
  const activeClass = cn(
    color === 'acc'
      ? 'bg-accbg2 text-acc [box-shadow:inset_0_0_0_1px_color-mix(in_srgb,var(--color-acc)_35%,transparent)]'
      : 'bg-goldbg2 text-goldtx [box-shadow:inset_0_0_0_1px_color-mix(in_srgb,var(--color-gold)_35%,transparent)]',
    brutal.segOn,
  );
  return (
    <LayoutGroup id={layoutId}>
      <span
        className={cn(
          'inline-flex flex-none items-center gap-[2px] p-[3px] rounded-[999px] bg-s1 border border-ln2',
          brutal.seg,
          className,
        )}
      >
        {options.map((opt) => {
          const isActive = value === opt.id;
          return (
            <button
              key={opt.id}
              className={cn('seg-i relative hover:text-t1', isActive && activeClass)}
              onClick={() => onChange(opt.id)}
              aria-pressed={isActive}
            >
              {opt.icon && <Icon name={opt.icon} size={14} className="relative z-10" />}
              <span className="relative z-10">{opt.label}</span>
              {isActive && (
                <motion.span
                  className="absolute inset-0 rounded-full -z-10"
                  layoutId={layoutId}
                  transition={transition.spring}
                  aria-hidden
                />
              )}
            </button>
          );
        })}
      </span>
    </LayoutGroup>
  );
};
