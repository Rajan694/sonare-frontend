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
  /** Switches: a framed white track with a black knob; on, the fill with a framed white knob. */
  sw: 'brutal:bg-[#ffffff] brutal:[box-shadow:inset_0_0_0_2px_var(--color-brutal-ink)]',
  swOn: 'brutal:bg-acc',
  swGoldOn: 'brutal:bg-gold',
  swKnob: 'brutal:bg-brutal-ink',
  swKnobOn: 'brutal:bg-[#ffffff] brutal:[box-shadow:0_0_0_2px_var(--color-brutal-ink)]',
  /** The equalizer's slider knobs: white with a black frame, no soft shadow. */
  vsKnob: 'brutal:bg-[#ffffff] brutal:[border:2px_solid_var(--color-brutal-ink)] brutal:[box-shadow:none]',
  /** Segmented control: white with a black frame; the chosen segment gets an inner frame. */
  seg: 'brutal:bg-[#ffffff] brutal:[border:2px_solid_var(--color-brutal-ink)]',
  segOn: 'brutal:[box-shadow:inset_0_0_0_2px_var(--color-brutal-ink)]',
  /** The phone track sheet: one frame along its top and no offset shadow, which the screen's
   *  bottom edge would clip into a black band. */
  sheet: 'brutal:[border-width:2px_0_0] brutal:border-brutal-ink brutal:[box-shadow:none]',
} as const;
