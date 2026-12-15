import React from 'react';
import { cn } from '../../lib/cn';
import { brutal } from '../../styles/themes/brutal';

interface SwitchProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  variant?: 'acc' | 'gold';
}

export const Switch = ({ checked, onCheckedChange, variant = 'acc', className, ...props }: SwitchProps) => {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn(
        'relative flex-none w-[42px] h-[24px] rounded-[999px] bg-ln2 border-0 p-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
        brutal.sw,
        checked && (variant === 'gold' ? cn('bg-gold', brutal.swGoldOn) : cn('bg-acc', brutal.swOn)),
        className,
      )}
      {...props}
    >
      <i
        aria-hidden
        className={cn(
          'absolute top-[3px] left-[3px] block w-[18px] h-[18px] rounded-[50%] bg-t3',
          brutal.swKnob,
          checked && cn('left-[21px] bg-accink', brutal.swKnobOn),
        )}
      />
    </button>
  );
};
