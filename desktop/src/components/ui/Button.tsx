import React from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';
import type { IconName } from './Icon';
import Icon from './Icon';

interface ButtonOwnProps {
  variant?: 'acc' | 'solid' | 'out' | 'ghost' | 'gold';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  children: React.ReactNode;
  /** When set, renders a router Link with the same pill classes (a button-styled link). */
  to?: string;
  /** Router state for the `to` link. */
  state?: unknown;
}

type ButtonProps = ButtonOwnProps & Omit<React.ComponentPropsWithRef<'button'>, keyof ButtonOwnProps>;

const variantClasses = {
  acc: 'bg-acc text-accink shadow-glow hover:bg-acc2',
  solid: 'bg-s3 text-t1 border-ln2 hover:bg-s4',
  out: 'border-ln2 text-t1 bg-transparent hover:bg-s3 hover:border-ln3',
  ghost: 'text-t2 hover:bg-s3 hover:text-t1',
  gold: 'bg-gold text-goldink shadow-glow-g',
};

const sizeClasses = {
  // Touch screens: the small pill keeps its look but takes a 44 px tap (an invisible ::after
  // reaches past its edges; never inside: 100% - 44px is clamped at 0). A mouse keeps the shape.
  sm: 'h-8 px-[14px] text-[13px] pointer-coarse:[&:not(.absolute,.fixed,.sticky)]:relative pointer-coarse:after:absolute pointer-coarse:after:inset-[min(0px,calc((100%-44px)/2))]',
  md: 'h-10 px-[18px] text-[14px]',
  lg: 'h-12 px-[24px] text-[15px]',
};

const Button = ({ variant = 'solid', size = 'md', icon, children, className, to, state, ...props }: ButtonProps) => {
  const classes = cn(
    // A label never wraps inside its pill (at tablet width "Create account" broke onto two lines).
    // Press scale and keyboard focus ring match the legacy .btn.
    // Disabled dims and stops hover/press, so an empty form's Create no longer glows as if ready.
    'inline-flex items-center justify-center gap-2 whitespace-nowrap flex-none rounded-full font-sans font-semibold tracking-[-0.1px] border border-transparent cursor-pointer no-underline transition duration-150 ease-out active:scale-[0.97] focusring disabled:opacity-40 disabled:shadow-none disabled:pointer-events-none',
    sizeClasses[size],
    variantClasses[variant],
    className,
  );
  const content = (
    <>
      {icon && <Icon name={icon} size={15} />}
      {children}
    </>
  );
  if (to) {
    // A link, not a button: button-only props (type, disabled) don't belong on the anchor.
    const linkProps: Record<string, unknown> = { ...props };
    delete linkProps.type;
    delete linkProps.disabled;
    return (
      <Link to={to} state={state} className={classes} {...(linkProps as Omit<React.ComponentProps<typeof Link>, 'to'>)}>
        {content}
      </Link>
    );
  }
  return (
    <button className={classes} {...props}>
      {content}
    </button>
  );
};
export default Button;

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** Accessible name, and the tooltip unless `tip` says otherwise. */
  label: string;
  /** Shorter tooltip text, when the label spells out more (e.g. the track's title). */
  tip?: string;
  /** Shortcut shown in the tooltip, e.g. "Space". */
  kbd?: string;
  size?: 28 | 32 | 40 | 44;
  active?: boolean;
  bordered?: boolean;
}

export const IconButton = ({
  icon,
  label,
  tip,
  kbd,
  size = 40,
  active,
  bordered,
  className,
  ...props
}: IconButtonProps) => {
  const dim = { 28: 'w-7 h-7', 32: 'w-8 h-8', 40: 'w-10 h-10', 44: 'w-11 h-11' }[size];
  const iconSize = { 28: 14, 32: 16, 40: 18, 44: 20 }[size];
  return (
    <button
      aria-label={label}
      // A toggled button (favourite, shuffle, repeat…) says so; a plain action does not.
      aria-pressed={active === undefined ? undefined : active}
      data-tip={tip ?? label}
      data-tip-kbd={kbd}
      // Active colours go last: the old .ib-on rule beat any colour a caller passed.
      className={cn(
        'ib',
        dim,
        bordered && '[border:1px_solid_var(--color-ln2)]',
        className,
        active && 'text-acc bg-accbg',
      )}
      {...props}
    >
      <Icon name={icon} size={iconSize} />
    </button>
  );
};
