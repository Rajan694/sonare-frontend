import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '../../lib/cn';
import Icon from '../ui/Icon';
import { useTranslation } from 'react-i18next';

const RAIL_ITEMS = [
  { to: '/home', icon: 'home' as const, label: 'nav.home' as const },
  { to: '/search', icon: 'search' as const, label: 'nav.search' as const },
  { to: '/library', icon: 'library' as const, label: 'nav.library' as const },
  { to: '/playlists', icon: 'playlist' as const, label: 'nav.playlists' as const },
] as const;

const IconRail = () => {
  const location = useLocation();
  const { t } = useTranslation('common');

  const isActive = (to: string) => {
    if (to === '/home') return location.pathname === '/home';
    if (to === '/search') return location.pathname.startsWith('/search');
    if (to === '/library') return location.pathname.startsWith('/library');
    if (to === '/playlists') return location.pathname.startsWith('/playlist');
    return false;
  };

  return (
    <nav
      aria-label={t('nav.main')}
      className="rail glass-bar flex flex-col items-center justify-center flex-none w-[76px] h-full border-r border-ln py-3.5 px-1.5 gap-1.5 bg-s0"
    >
      {RAIL_ITEMS.map((item) => {
        const active = isActive(item.to);
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex flex-col items-center justify-center w-16 h-14 rounded-[14px] gap-1 no-underline transition-colors',
              active ? 'bg-s3 text-acc shadow-sm' : 'text-t3 hover:text-t1 hover:bg-s2/60',
            )}
          >
            <Icon name={item.icon} size={20} />
            <span className={cn('text-label-s', active ? 'text-acc font-medium' : 'text-t3')}>{t(item.label)}</span>
          </Link>
        );
      })}
    </nav>
  );
};
export default IconRail;
