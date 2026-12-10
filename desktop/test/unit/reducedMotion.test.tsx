import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(__dirname, '..', '..', 'src', 'styles.css'), 'utf-8');

describe('reduced motion + text selection', () => {
  it('WEB-P2-012 styles.css stops app transitions and animations under prefers-reduced-motion', () => {
    const block = css.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
    expect(block).toContain('transition-duration: 0.01ms !important');
    expect(block).toContain('animation-duration: 0.01ms !important');
    expect(block).toContain('animation-iteration-count: 1 !important');
    // Scroll stays for Lyrics to choose itself.
    expect(block).toContain('scroll-behavior: auto !important');
  });

  it('WEB-P2-013 the app mounts motion under a user reduced-motion config, and the body stays unselectable', () => {
    const app = readFileSync(join(__dirname, '..', '..', 'src', 'App.tsx'), 'utf-8');
    expect(app).toContain('<MotionConfig reducedMotion="user">');
    // The chrome rule stands; selectable text opts in per element (see Lyrics).
    expect(css).toContain('user-select: none');
  });
});
