import type * as CapsModule from '../../src/lib/caps';

type Caps = typeof CapsModule.CAPS;

/**
 * The caps module with `overrides` laid over the real CAPS. Overrides are read on every access, so
 * a test can flip one for itself (`caps.downloads = false`) and put it back after. Use it from a
 * `vi.mock('../../src/lib/caps', …)` factory with a `vi.hoisted` overrides object.
 */
export const capsWith = (mod: typeof CapsModule, overrides: Partial<Record<keyof Caps, boolean>>) => ({
  ...mod,
  CAPS: new Proxy(mod.CAPS, {
    get: (target, key) => (key in overrides ? overrides[key as keyof Caps] : target[key as keyof Caps]),
  }),
});
