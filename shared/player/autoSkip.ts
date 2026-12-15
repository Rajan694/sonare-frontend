/**
 * A song that won't play (YouTube took it down, the stream failed) is skipped: the player moves
 * on to the next one by itself. Only a few in a row, though - past that something bigger is
 * wrong (no connection, the music service is down), and the player stops and shows the error.
 */

/** How many songs in a row a playback error may skip before the player stops on the error. */
export const MAX_AUTO_SKIPS = 3;

export type AutoSkip = {
  /**
   * `trackId`, the current song, couldn't play; `nextId` is what would play after it (null:
   * nothing). True when the player should move on to it now, false when it should stop and
   * show the error.
   */
  shouldSkip: (trackId: string, nextId: string | null) => boolean;
  /** The current song is playing: the run of failures is over. */
  played: () => void;
};

export const createAutoSkip = (max = MAX_AUTO_SKIPS): AutoSkip => {
  let skips = 0;
  /** The song the last skip moved to; one that fails next continues the same run. */
  let skippedTo: string | null = null;
  return {
    shouldSkip(trackId, nextId) {
      // A song the listener picked (not one a skip landed on) starts a new run.
      if (trackId !== skippedTo) skips = 0;
      if (!nextId || nextId === trackId || skips >= max) {
        skippedTo = null;
        return false;
      }
      skips++;
      skippedTo = nextId;
      return true;
    },
    played() {
      skips = 0;
      skippedTo = null;
    },
  };
};
