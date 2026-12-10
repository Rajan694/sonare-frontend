import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { Toast } from '../../src/components/ui/Toast';
import { showToast, useToasts } from '../../src/store/toasts';

/** The way the app lays out toasts: one polite status region, a toast per store entry. */
const Stack = () => {
  const toasts = useToasts();
  return (
    <div role="status" aria-live="polite">
      {toasts.map((t) => (
        <Toast key={t.id} show title={t.title} />
      ))}
    </div>
  );
};

const card = (title: string) => screen.getByText(title).closest('.shadow-e3') as HTMLElement;

afterEach(() => {
  vi.useRealTimers();
});

describe('toast timing', () => {
  it('WEB-P2-002 a toast is a polite status message that waits while hovered or focused', () => {
    vi.useFakeTimers();
    render(<Stack />);
    const toasts = renderHook(() => useToasts());

    act(() => showToast({ title: 'Saved to your library' }, 800));
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    const toast = card('Saved to your library');

    // Hovered: it stays well past its 800 ms.
    fireEvent.pointerOver(toast);
    act(() => vi.advanceTimersByTime(5_000));
    expect(toasts.result.current).toHaveLength(1);

    // Released: the time it had left (800 ms) runs out.
    fireEvent.pointerOut(toast);
    act(() => vi.advanceTimersByTime(799));
    expect(toasts.result.current).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1));
    expect(toasts.result.current).toHaveLength(0);

    // Focused with the keyboard: the same hold, released on blur.
    act(() => showToast({ title: 'Now playing' }, 600));
    const focused = card('Now playing');
    fireEvent.focus(focused);
    act(() => vi.advanceTimersByTime(5_000));
    expect(toasts.result.current).toHaveLength(1);
    fireEvent.blur(focused);
    act(() => vi.advanceTimersByTime(600));
    expect(toasts.result.current).toHaveLength(0);
  });
});
