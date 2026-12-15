/**
 * Retro Vinyl theme overrides for elements owned by one component. Merge them with cn().
 * Overrides of shared utilities live in styles.css instead.
 */
export const vinyl = {
  /** The icon rail's current link: an ink chip. */
  railOn: 'vinyl:bg-t1 vinyl:text-bg vinyl:[box-shadow:none]',
  railOnLabel: 'vinyl:text-s2',
  /** A warm vignette around the content area. */
  main: 'vinyl:bg-[radial-gradient(120%_90%_at_50%_40%,transparent_55%,rgba(120,80,40,0.14)_100%)]',
  /** The equalizer's slider knobs sit on a warm shadow. */
  vsKnob: 'vinyl:[box-shadow:var(--shadow-e2)]',
  /** Liked Songs' heart: the gradient is a dark brown here, so it takes the ink. */
  likedArt: 'vinyl:[&_svg]:text-accink',
} as const;
