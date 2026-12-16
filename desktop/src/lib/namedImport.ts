/**
 * A dynamic import whose failure says what failed to load. WebKit's error is only
 * "Importing a module script failed." with no stack and no file, so a report from the Linux
 * window couldn't tell which screen broke. The new error keeps the original message (the
 * ErrorBoundary still knows it as a chunk error), adds the name to it so reports group per
 * screen, and carries it as `context.screen` for the error report.
 */
export const namedImport =
  <T>(name: string, load: () => Promise<T>): (() => Promise<T>) =>
  () =>
    load().catch((err: unknown) => {
      throw withScreen(err, name);
    });

export const withScreen = (err: unknown, name: string): Error => {
  const original = err instanceof Error ? err : new Error(String(err));
  const tagged = new Error(`${original.message} (${name})`, { cause: original });
  tagged.name = original.name;
  if (original.stack) tagged.stack = original.stack;
  (tagged as Error & { context?: Record<string, string> }).context = { screen: name };
  return tagged;
};
