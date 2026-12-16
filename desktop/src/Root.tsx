import React, { lazy, Suspense, useState, useEffect } from 'react';
import { CAPS } from './lib/caps';
import SiteRoot from './SiteRoot';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { namedImport } from './lib/namedImport';
import { Skeleton } from './components/ui/Skeleton';

export const isSiteRoute = (pathname: string, caps = CAPS): boolean => {
  return caps.landing && (pathname === '/' || pathname.replace(/\/$/, '') === '/privacy');
};

export const isAdminRoute = (pathname: string, caps = CAPS): boolean => {
  return caps.admin && /^\/admin(\/|$)/.test(pathname);
};

export interface RootProps {
  pathname?: string;
  caps?: typeof CAPS;
  loadAppRoot?: () => Promise<{ default: React.ComponentType }>;
  loadAdminApp?: () => Promise<{ default: React.ComponentType }>;
}

const defaultLoadAdminApp = namedImport('AdminApp', () => import('./admin/AdminApp'));
const defaultLoadAppRoot = namedImport('AppRoot', () => import('./AppRoot'));

// The lazy route chunk's fallback stays null for ~200 ms so a fast load never flashes a
// skeleton, then shows one while the chunk keeps loading.
const SkeletonFallback = () => {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 200);
    return () => clearTimeout(t);
  }, []);
  return show ? <Skeleton /> : null;
};

export const Root = ({
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/',
  caps = CAPS,
  loadAppRoot = defaultLoadAppRoot,
  loadAdminApp = defaultLoadAdminApp,
}: RootProps) => {
  const isSite = isSiteRoute(pathname, caps);
  const isAdmin = isAdminRoute(pathname, caps);

  const AdminApp = React.useMemo(() => lazy(loadAdminApp), [loadAdminApp]);
  const AppRoot = React.useMemo(() => lazy(loadAppRoot), [loadAppRoot]);

  if (isAdmin) {
    return (
      <Suspense fallback={<SkeletonFallback />}>
        <AdminApp />
      </Suspense>
    );
  }

  if (isSite) {
    return <SiteRoot pathname={pathname} />;
  }

  return (
    <ErrorBoundary>
      <Suspense fallback={<SkeletonFallback />}>
        <AppRoot />
      </Suspense>
    </ErrorBoundary>
  );
};
