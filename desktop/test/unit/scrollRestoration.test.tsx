import React from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { useLocation, useNavigate } from 'react-router-dom';
import { fireEvent, screen } from '@testing-library/react';
import { useScrollRestoration } from '../../src/lib/useScrollRestoration';
import { renderWithProviders } from '../helpers/render';

// jsdom has no layout, so scrollTop always reads 0. Give every element a plain stored value.
const tops = new WeakMap<Element, number>();
const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
beforeAll(() => {
  Object.defineProperty(Element.prototype, 'scrollTop', {
    configurable: true,
    get(this: Element) {
      return tops.get(this) ?? 0;
    },
    set(this: Element, value: number) {
      tops.set(this, value);
    },
  });
});
afterAll(() => {
  if (original) Object.defineProperty(Element.prototype, 'scrollTop', original);
});

const nextFrame = () => new Promise((r) => window.requestAnimationFrame(() => r(null)));

/** Scrolls like a user: moves the position and fires the scroll event. */
const scrollTo = (el: HTMLElement, top: number) => {
  el.scrollTop = top;
  fireEvent.scroll(el);
};

const Buttons = () => {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate('/other')}>Go other</button>
      <button onClick={() => navigate(-1)}>Go back</button>
      <button onClick={() => navigate('/third')}>Go third</button>
      <button onClick={() => navigate('/here?q=next')}>Same page</button>
    </>
  );
};

/** One container for every route, like a shell whose scroller is not keyed. */
const Static = () => {
  const ref = useScrollRestoration<HTMLDivElement>();
  return (
    <div>
      <div data-testid="scroller" ref={ref} className="overflow-auto" />
      <Buttons />
    </div>
  );
};

/** A container keyed by pathname, like AppShell's page wrapper: each route mounts a new one. */
const Keyed = () => {
  const ref = useScrollRestoration<HTMLDivElement>(true);
  const { pathname } = useLocation();
  return (
    <div>
      <div key={pathname} data-testid="scroller" ref={ref} className="overflow-auto" />
      <Buttons />
    </div>
  );
};

const scroller = () => screen.getByTestId('scroller') as HTMLDivElement;

describe('scroll restoration', () => {
  it('WEB-P2-022 back restores the saved position; a new entry starts at the top', async () => {
    const { user } = renderWithProviders(<Static />, { route: '/here' });
    scrollTo(scroller(), 240);
    await user.click(screen.getByRole('button', { name: 'Go other' }));
    await vi.waitFor(() => expect(scroller().scrollTop).toBe(0));
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    await vi.waitFor(() => expect(scroller().scrollTop).toBe(240));
    await user.click(screen.getByRole('button', { name: 'Go third' }));
    await vi.waitFor(() => expect(scroller().scrollTop).toBe(0));
  });

  it('WEB-P2-050 a container remounted per route restores on the new element, not the old one', async () => {
    const { user } = renderWithProviders(<Keyed />, { route: '/here' });
    const first = scroller();
    scrollTo(first, 300);
    await user.click(screen.getByRole('button', { name: 'Go other' }));
    const second = scroller();
    expect(second).not.toBe(first);
    await nextFrame();
    expect(second.scrollTop).toBe(0);
    scrollTo(second, 120);
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    const third = scroller();
    expect(third).not.toBe(second);
    await vi.waitFor(() => expect(third.scrollTop).toBe(300));
    // The page that was left keeps its own position for a later return.
    expect(second.scrollTop).toBe(120);
  });

  it('WEB-P2-052 scrolling while a restore is still retrying stops the restore', async () => {
    const { user } = renderWithProviders(<Keyed />, { route: '/here' });
    scrollTo(scroller(), 900);
    await user.click(screen.getByRole('button', { name: 'Go other' }));
    // Content too short to reach 900 yet: every frame the position reads back short.
    const clamp = vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (this: Element) {
      tops.set(this, 50);
    });
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    const el = scroller();
    await nextFrame();
    const tries = clamp.mock.calls.length;
    expect(tries).toBeGreaterThan(0);
    fireEvent.wheel(el);
    await nextFrame();
    await nextFrame();
    expect(clamp.mock.calls.length).toBe(tries);
    clamp.mockRestore();
  });

  it('WEB-P2-051 a new entry on the same page starts at the top without remounting', async () => {
    const { user } = renderWithProviders(<Keyed />, { route: '/here' });
    const first = scroller();
    scrollTo(first, 200);
    await user.click(screen.getByRole('button', { name: 'Same page' }));
    expect(scroller()).toBe(first);
    await vi.waitFor(() => expect(first.scrollTop).toBe(0));
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    await vi.waitFor(() => expect(first.scrollTop).toBe(200));
  });
});
