const SLOT = '\u0000';
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * "Save queue as playlist" names: Queue 1, Queue 2 … one more than the highest already taken.
 * `format` builds a name from its number in the app language (e.g. n => t('…playlistName', { n })),
 * so a Hindi app counts "क़तार 1", "क़तार 2" and leaves the English ones alone.
 */
export const nextQueuePlaylistName = (
  existingNames: readonly string[],
  format: (n: string) => string = (n) => `Queue ${n}`,
): string => {
  const [before = '', after = ''] = format(SLOT).split(SLOT);
  const pattern = new RegExp(`^${escapeRegExp(before.trim())}\\s*(\\d+)\\s*${escapeRegExp(after.trim())}$`);
  let highest = 0;
  for (const name of existingNames) {
    const match = pattern.exec(name.trim());
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return format(String(highest + 1));
};

/** `name`, or with a number behind it when a playlist already has it: "KGF", then "KGF (2)". */
export const freePlaylistName = (name: string, existingNames: readonly string[]): string => {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  let free = name;
  for (let n = 2; taken.has(free.trim().toLowerCase()); n++) free = `${name} (${n})`;
  return free;
};
