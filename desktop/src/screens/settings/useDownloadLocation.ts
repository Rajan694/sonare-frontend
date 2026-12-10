import { useEffect } from 'react';
import { useSyncExternalStore } from 'react';
import { getLocation, loadLocation, subscribeLocation } from '../../storage/downloadTargets';

export const useDownloadLocation = () => {
  useEffect(() => {
    void loadLocation();
  }, []);
  return useSyncExternalStore(subscribeLocation, getLocation);
};
