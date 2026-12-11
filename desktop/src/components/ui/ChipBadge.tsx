import React from 'react';
import { cn } from '../../lib/cn';
import type { IconName } from './Icon';
import Icon from './Icon';

const variantClasses = {
  local: 'bg-local',
  cloud: 'bg-cloud',
  dl: 'bg-dl',
  neutral: 'bg-neutral',
  acc: 'bg-accbg text-acc',
  blue: 'bg-blue/10 text-blue',
  red: 'bg-red/10 text-red',
  gold: 'bg-goldbg text-goldtx',
  muted: 'bg-s3 text-t2',
  mutedDim: 'bg-s3 text-t3',
  solidAcc: 'bg-acc text-tinv',
} as const;

export type BadgeVariant = keyof typeof variantClasses;

interface BadgeProps {
  variant?: BadgeVariant;
  icon?: IconName;
  iconSize?: number;
  children: React.ReactNode;
  className?: string;
}

export const Badge = ({ variant = 'neutral', icon, iconSize = 12, children, className }: BadgeProps) => {
  return (
    <span className={cn('badge', variantClasses[variant], className)}>
      {icon && <Icon name={icon} size={iconSize} />}
      {children}
    </span>
  );
};
