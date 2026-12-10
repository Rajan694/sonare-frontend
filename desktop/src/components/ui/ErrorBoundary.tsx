import React, { type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../../lib/errorReporting';
import i18n from '../../i18n';
import { EmptyState } from './EmptyState';
import Button from './Button';

const STORAGE_KEY = 'sonare:reloaded';

// Vite/Rollup and WebKit dynamic-import failures. Plain "Failed to fetch"
// (a network error) is not a chunk error and must not trigger a reload.
const CHUNK_ERROR =
  /(Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module)/i;

const isChunkError = (message: string): boolean => CHUNK_ERROR.test(message);

// A reload within this window means the fresh page hit the same error: show the error instead
// of reloading forever when a chunk is really missing.
const RELOAD_WINDOW_MS = 10_000;

const reloadedRecently = (): boolean => {
  const at = Number(sessionStorage.getItem(STORAGE_KEY));
  return Number.isFinite(at) && Date.now() - at < RELOAD_WINDOW_MS;
};

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Catches render errors below it, reports them, and shows an EmptyState with
 * Reload (full page reload) and Go home (assigns /home). A stale-chunk dynamic
 * import error reloads the page once, guarded by sessionStorage.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(_error: Error): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, _errorInfo: ErrorInfo): void {
    reportError(error);
    if (isChunkError(error.message ?? '') && !reloadedRecently()) {
      sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
      window.location.reload();
      return;
    }
    this.setState({ hasError: true });
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleGoHome = (): void => {
    window.location.assign('/home');
  };

  render(): ReactNode {
    if (this.state.hasError) {
      const t = i18n.getFixedT(null, 'common');
      return (
        <EmptyState
          icon="info"
          title={t('errorBoundary.title')}
          description={t('errorBoundary.description')}
          action={
            <div className="flex gap-2">
              <Button variant="out" size="sm" onClick={this.handleReload}>
                {t('errorBoundary.reload')}
              </Button>
              <Button variant="ghost" size="sm" onClick={this.handleGoHome}>
                {t('errorBoundary.goHome')}
              </Button>
            </div>
          }
        />
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
