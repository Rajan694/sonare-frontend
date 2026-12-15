import React, { useEffect, useRef } from 'react';
import { cn } from '../../lib/cn';
import type { IconName } from './Icon';
import Icon from './Icon';

export interface MenuItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: IconName;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}

export const MenuItem = ({ icon, shortcut, danger, disabled, children, className, ...props }: MenuItemProps) => {
  return (
    <button
      type="button"
      role="menuitem"
      // The menu moves focus itself (Arrow keys, Home/End), so items stay out of the Tab order.
      tabIndex={-1}
      className={cn(
        'mi w-full bg-transparent border-0 cursor-pointer',
        danger && 'danger',
        disabled && 'dis',
        className,
      )}
      disabled={disabled}
      {...props}
    >
      {icon && <Icon name={icon} size={16} />}
      <span className="grow min-w-0 text-left">{children}</span>
      {shortcut && <span className="kbd">{shortcut}</span>}
    </button>
  );
};

export interface MenuProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  /** Escape closes the menu; the caller decides what closing means. */
  onClose?: () => void;
  /** Drawn without a panel of its own (fill, frame, shadow): for a menu inside a sheet that is the panel. */
  bare?: boolean;
}

/** The items the keyboard can reach, in screen order. */
const itemsIn = (menu: HTMLElement): HTMLElement[] =>
  Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));

/**
 * A menu: opening moves focus to its first item, ↑/↓/Home/End move between items, and
 * Escape closes it. Items are `menuitem`s, so they are not part of the Tab order.
 */
export const Menu = ({ children, className, onClose, bare, onKeyDown, ...props }: MenuProps) => {
  const ref = useRef<HTMLDivElement>(null);

  // Opening, or a submenu swap that drops focus, starts at the first item.
  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const active = document.activeElement;
    if (!(active instanceof Node) || !menu.contains(active)) itemsIn(menu)[0]?.focus();
  }, [children]);

  const keys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') {
      // Keeps Escape from also reaching the shortcuts underneath.
      e.stopPropagation();
      onClose?.();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = itemsIn(e.currentTarget);
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement | undefined;
    if (index < 0) next = items[0];
    else if (e.key === 'ArrowDown') next = items[(index + 1) % items.length];
    else if (e.key === 'ArrowUp') next = items[(index - 1 + items.length) % items.length];
    else if (e.key === 'Home') next = items[0];
    else if (e.key === 'End') next = items[items.length - 1];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  return (
    <div
      ref={ref}
      role="menu"
      className={cn(bare ? 'rounded-md p-[6px]' : 'menu', className)}
      onKeyDown={keys}
      {...props}
    >
      {children}
    </div>
  );
};
