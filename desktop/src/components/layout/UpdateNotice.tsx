import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CAPS } from '../../lib/caps';
import { useAppDispatch, useAppSelector } from '../../store';
import { checkForUpdates, downloadAppUpdate } from '../../store/updateSlice';
import { releaseNotesDialog } from '../../store/dialogs';
import { useModeStore } from '../../store/modeContext';
import { DEV_BUILD } from '../../lib/buildInfo';

/**
 * A newer build is waiting (found, downloading or downloaded but not installed yet). Never in
 * a local run: the update slice keeps `release` empty there.
 */
export const useUpdateWaiting = (): boolean => useAppSelector((s) => s.update.release !== null);

/** The red dot on the profile button while an update waits; Settings → About has it. */
export const UpdateDot = ({ className = 'top-0 right-0' }: { className?: string }) => {
  const waiting = useUpdateWaiting();
  if (!waiting) return null;
  return (
    <span
      data-testid="update-dot"
      aria-hidden="true"
      className={`absolute ${className} w-2.5 h-2.5 rounded-full bg-red ring-2 ring-[#060607] pointer-events-none`}
    />
  );
};

/** The profile button's label, saying when an update waits. */
export const useProfileLabel = (label: string): string => (useUpdateWaiting() ? `${label} · Update available` : label);

// Once per launch of the window, however often the shell mounts.
let askedThisLaunch = false;

/**
 * The desktop window looks for a newer release when it opens (Online Mode) and, when there is
 * one, shows its changes with the download. "Later" leaves the red dot on the profile button.
 */
export const UpdatePrompt = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { mode } = useModeStore();
  const online = mode !== 'offline';

  useEffect(() => {
    if (!CAPS.appUpdates || !online || askedThisLaunch) return;
    askedThisLaunch = true;
    void dispatch(checkForUpdates()).then(async (action) => {
      if (!checkForUpdates.fulfilled.match(action)) return;
      const release = action.payload.update;
      // A local run is never offered the release builds.
      if (!release || DEV_BUILD) return;
      const download = await releaseNotesDialog(release, 'Download', `Sonare ${release.version} is available`);
      if (!download) return;
      void dispatch(downloadAppUpdate(release));
      // About shows the download's progress, then opens the file.
      navigate('/settings?section=about');
    });
  }, [dispatch, navigate, online]);

  return null;
};

export const resetUpdatePromptForTesting = () => {
  askedThisLaunch = false;
};
