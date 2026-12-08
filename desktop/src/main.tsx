import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import { isNeutralino } from './lib/caps';
import { installErrorReporting } from './lib/errorReporting';
import { Root, isAdminRoute, isSiteRoute } from './Root';
import './styles.css';

installErrorReporting();

const render = () => {
  const container = document.getElementById('root');
  if (!container) {
    throw new Error('Root container #root is missing from index.html');
  }
  // index.html carries the landing page's search title; the app's own pages are just "Sonare".
  const { pathname } = window.location;
  if (!isSiteRoute(pathname) && !isAdminRoute(pathname)) document.title = 'Sonare';
  createRoot(container).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
};

// Neutralino has to be initialised before any window/tray/os call is made, so a Neutralino page (the
// desktop window, or `./runFE.sh web`) loads it and only then renders. The plain web build never loads it.
if (isNeutralino()) {
  void import('./neutralino').then(({ initNeutralino }) => {
    initNeutralino();
    render();
  });
} else {
  render();
}
