/**
 * Glass theme overrides for elements owned by one component. Merge them with cn():
 * `cn(base, glass.bar)`. Overrides of shared utilities live in styles.css instead.
 */
export const glass = {
  /** Frosted bars: top bars, sidebar, icon rail, players, phone tab bar, queue panel. */
  bar: 'glass:bg-glass-bar glass:[backdrop-filter:blur(24px)_saturate(170%)] glass:[-webkit-backdrop-filter:blur(24px)_saturate(170%)] glass:border-glass-line glass:[box-shadow:var(--shadow-glass-hi)] reduce-transparency:glass:bg-glass-solid-bar reduce-transparency:glass:[backdrop-filter:none] reduce-transparency:glass:[-webkit-backdrop-filter:none] no-backdrop:glass:bg-glass-solid-bar',
  /** The phone mini player sits just above the tab bar: a touch more opaque. Use after `bar`. */
  mini: 'glass:bg-glass-mini',
  /** The phone track sheet: a lighter frosted pane that keeps its e4 shadow. */
  pane: 'glass:bg-glass-pane glass:[backdrop-filter:blur(18px)_saturate(160%)] glass:[-webkit-backdrop-filter:blur(18px)_saturate(160%)] reduce-transparency:glass:bg-glass-solid-pane reduce-transparency:glass:[backdrop-filter:none] reduce-transparency:glass:[-webkit-backdrop-filter:none] reduce-transparency:glass:[box-shadow:none] no-backdrop:glass:bg-glass-solid-pane',
  toast: 'glass:bg-glass-toast',
} as const;
