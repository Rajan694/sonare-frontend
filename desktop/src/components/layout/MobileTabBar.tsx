import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { glass } from '../../styles/themes/glass';
import Icon from '../ui/Icon';
import { useTranslation } from 'react-i18next';

const MOBILE_TABS = [
  // The same order as every other layout: Home, Search, Library, Playlists.
  { to: '/home', icon: 'home' as const, label: 'nav.home' as const },
  { to: '/search', icon: 'search' as const, label: 'nav.search' as const },
  { to: '/library', icon: 'library' as const, label: 'nav.library' as const },
  { to: '/playlists', icon: 'playlist' as const, label: 'nav.playlists' as const },
] as const;

const MobileTabBar = () => {
  const location = useLocation();
  const { t } = useTranslation('common');

  const isActive = (to: string) => {
    if (to === '/home') return location.pathname === '/home';
    if (to === '/library') return location.pathname.startsWith('/library');
    if (to === '/playlists') return location.pathname.startsWith('/playlist');
    if (to === '/search') return location.pathname.startsWith('/search');
    return false;
  };

  return (
    <nav
      aria-label={t('nav.main')}
      className={cn(
        'flex items-stretch h-16 bg-s0/95 border-t border-ln flex-none pb-[env(safe-area-inset-bottom)] z-20',
        glass.bar,
      )}
    >
      {MOBILE_TABS.map((tab) => {
        const active = isActive(tab.to);
        return (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex-1 flex flex-col items-center justify-center gap-1 no-underline transition-colors',
              active ? 'text-acc' : 'text-t3 hover:text-t1',
            )}
          >
            <Icon name={tab.icon} size={21} />
            <span className={cn('text-micro font-semibold tracking-[0.3px]', active ? 'text-acc' : 'text-t3')}>
              {t(tab.label)}
            </span>
          </Link>
        );
      })}
    </nav>
  );
};
export default MobileTabBar;
