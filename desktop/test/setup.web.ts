import '@testing-library/jest-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { cancelOpenDialog } from '../src/store/dialogs';
import i18n from '../src/i18n';

// Web mode setup: No NL_* globals or NL_MODE === 'browser'
(window as any).NL_MODE = 'browser';
delete (window as any).NL_PORT;
delete (window as any).Neutralino;

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock HTMLMediaElement
window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
window.HTMLMediaElement.prototype.pause = vi.fn();
window.HTMLMediaElement.prototype.load = vi.fn();

// jsdom has no pointer capture; sliders and scrubbers call it on pointerdown.
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
}

// Mock ResizeObserver
global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  void i18n.changeLanguage('en');
});

afterEach(() => {
  // A dialog left open would keep catching Escape in the next test.
  cancelOpenDialog();
  cleanup();
  vi.clearAllMocks();
});

// Screen data cached by src/api/hooks.ts must not carry from one test into the next. Imported
// here, not at the top, so it loads after the test file's vi.mock()s.
beforeEach(async () => {
  (await import('../src/api/hooks')).clearLoaderCache?.();
});
