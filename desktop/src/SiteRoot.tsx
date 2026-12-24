import React, { lazy } from 'react';
import Landing from './screens/Landing';
import { namedImport } from './lib/namedImport';

const Privacy = lazy(namedImport('Privacy', () => import('./screens/Privacy')));

export interface SiteRootProps {
  pathname?: string;
}

export default function SiteRoot({
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/',
}: SiteRootProps = {}) {
  const isPrivacy = pathname.replace(/\/$/, '') === '/privacy';
  if (isPrivacy) {
    // No Suspense: while the chunk loads React leaves #root alone, so the markup privacy.html
    // came with stays on screen. A fallback would blank the page for a moment.
    return <Privacy />;
  }
  return <Landing />;
}
