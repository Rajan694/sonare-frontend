/**
 * Neo-brutalist theme overrides for elements owned by one component. Merge them with cn().
 * Overrides of shared utilities live in styles.css instead.
 */
export const brutal = {
  /** White players. */
  player: 'brutal:bg-[#ffffff]',
  /** Back / forward in the top bar: square framed buttons. */
  topbarNav: 'brutal:[&_.ib]:bg-s2 brutal:[&_.ib]:[box-shadow:inset_0_0_0_2px_var(--color-brutal-ink)]',
  /** The icon rail's current link. */
  railOn: 'brutal:bg-brutal-yellow brutal:text-brutal-ink brutal:[box-shadow:inset_0_0_0_2px_var(--color-brutal-ink)]',
  railOnLabel: 'brutal:text-brutal-ink',
} as const;
