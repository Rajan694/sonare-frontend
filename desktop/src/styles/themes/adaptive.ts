/**
 * Adaptive theme overrides for elements owned by one component. Merge them with cn().
 * Overrides of shared utilities live in styles.css instead.
 */
export const adaptive = {
  /** The cover's hue glows in from the top-left of the content area (ln3 is the most saturated
   *  tinted surface; at rest it is the neutral dark grey). */
  main: 'adaptive:bg-[radial-gradient(70%_55%_at_25%_-5%,color-mix(in_srgb,var(--color-ln3)_70%,transparent)_0%,transparent_70%)]',
} as const;
