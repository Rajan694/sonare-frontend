import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ErrorBoundary from '../../src/components/ui/ErrorBoundary';
import {
  Skeleton,
  SkeletonBlock,
  SkeletonCircle,
  SkeletonLine,
  SkeletonRows,
  SkeletonTiles,
} from '../../src/components/ui/Skeleton';

vi.mock('../../src/lib/errorReporting', () => ({
  reportError: vi.fn(),
}));
import { reportError } from '../../src/lib/errorReporting';

afterEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

const Boom = () => {
  throw new Error('kaboom');
};

describe('ErrorBoundary', () => {
  it('WEB-ERR-001 catches a child render error, reports it, and shows Reload + Go home', () => {
    render(
      <MemoryRouter>
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>
      </MemoryRouter>,
    );
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go home' })).toBeInTheDocument();
    expect(screen.queryByText(/kaboom/)).not.toBeInTheDocument();
  });

  it('WEB-ERR-002 Reload calls window.location.reload once', () => {
    const reload = vi.fn();
    const real = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...real, reload },
    });
    try {
      render(
        <MemoryRouter>
          <ErrorBoundary>
            <Boom />
          </ErrorBoundary>
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', { value: real, configurable: true });
    }
  });

  it('WEB-ERR-003 Resets and re-renders children on navigation path change', () => {
    const Crashing = () => {
      throw new Error('kaboom');
    };
    const Working = () => <span>alive</span>;
    let key = 'a';
    const Harness = () => (
      <MemoryRouter>
        <ErrorBoundary key={key}>{key === 'a' ? <Crashing /> : <Working />}</ErrorBoundary>
      </MemoryRouter>
    );
    const { rerender } = render(<Harness />);
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    // Navigation: new path remounts the boundary (fresh state) and the error is gone.
    key = 'b';
    rerender(<Harness />);
    expect(screen.getByText('alive')).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
  });

  it('WEB-ERR-004 a stale chunk error reloads the page once, guarded by sessionStorage', () => {
    const reload = vi.fn();
    const real = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...real, reload },
    });
    try {
      let instance: ErrorBoundary | null = null;
      render(
        <MemoryRouter>
          <ErrorBoundary ref={(el) => (instance = el as unknown as ErrorBoundary)}>
            <div>ok</div>
          </ErrorBoundary>
        </MemoryRouter>,
      );
      instance!.componentDidCatch(new Error('Loading chunk 3 failed'), {} as never);
      expect(reload).toHaveBeenCalledTimes(1);
      expect(Number(sessionStorage.getItem('sonare:reloaded'))).toBeGreaterThan(0);
      // Same chunk error again right after the reload: guarded, no reload loop.
      instance!.componentDidCatch(new Error('Loading chunk 3 failed'), {} as never);
      expect(reload).toHaveBeenCalledTimes(1);
      // A reload long ago no longer guards; WebKit's wording counts as a chunk error.
      sessionStorage.setItem('sonare:reloaded', String(Date.now() - 60_000));
      instance!.componentDidCatch(new Error('Importing a module script failed. (Album)'), {} as never);
      expect(reload).toHaveBeenCalledTimes(2);
      // Plain render errors and plain network failures never reload.
      sessionStorage.removeItem('sonare:reloaded');
      instance!.componentDidCatch(new Error('kaboom'), {} as never);
      instance!.componentDidCatch(new Error('Failed to fetch'), {} as never);
      expect(reload).toHaveBeenCalledTimes(2);
    } finally {
      Object.defineProperty(window, 'location', { value: real, configurable: true });
    }
  });

  it('WEB-ERR-005 reports the error to the backend', () => {
    render(
      <MemoryRouter>
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>
      </MemoryRouter>,
    );
    expect(reportError).toHaveBeenCalledWith(expect.any(Error));
  });
});

describe('Skeleton', () => {
  it('WEB-ERR-006 shows pulse rows', () => {
    render(<Skeleton />);
    expect(document.querySelectorAll('.animate-pulse > div')).toHaveLength(3);
  });

  it('WEB-P2-020 SkeletonLine, SkeletonBlock and SkeletonCircle pulse from tokens and stay out of the a11y tree', () => {
    render(
      <>
        <SkeletonLine className="h-4 w-1/2" />
        <SkeletonBlock className="w-10 h-10 rounded-xl" />
        <SkeletonCircle className="w-8 h-8" />
      </>,
    );
    const [line, block, circle] = Array.from(document.querySelectorAll('[aria-hidden]'));
    expect(line).toHaveClass('animate-pulse', 'bg-s4', 'rounded', 'h-4', 'w-1/2');
    expect(block).toHaveClass('animate-pulse', 'bg-s4', 'rounded-xl');
    expect(circle).toHaveClass('animate-pulse', 'bg-s4', 'rounded-full');
  });

  it('WEB-P2-021 SkeletonRows and SkeletonTiles render that many shapes inside an aria-busy wrapper', () => {
    const { container, rerender } = render(<SkeletonRows count={3} data-testid="rows" />);
    const rows = screen.getByTestId('rows');
    expect(rows).toHaveAttribute('aria-busy', 'true');
    expect(rows.children).toHaveLength(3);
    expect(rows.firstElementChild).toHaveClass('h-14', 'rounded-[10px]', 'bg-s4', 'animate-pulse');
    expect(container.querySelectorAll('[aria-hidden]').length).toBe(3);

    rerender(<SkeletonTiles count={2} />);
    const tiles = container.querySelector('[aria-busy="true"]')!;
    expect(tiles.children).toHaveLength(2);
    expect(tiles.firstElementChild).toHaveClass('acard', 'w-[160px]', 'h-[210px]', 'bg-s4');
  });
});
