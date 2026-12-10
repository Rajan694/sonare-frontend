import { hasInternet as probeInternet } from '../../../shared/net/connectivity';

export const hasInternet = (timeoutMs = 4000): Promise<boolean> =>
  probeInternet(timeoutMs, { useNavigatorOnLine: true, noCors: true });
