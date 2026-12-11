import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { useAuth } from '../../api/hooks';
import { DOWNLOADS, availableDownload, downloadUrl, fetchDownloads, type DownloadKey } from '../../lib/downloads';
import type { AppRelease } from '../../types';
import { usePlayerStore } from '../../store/playerContext';
import {
  SHOW_AFTER_MS,
  accountUsesApp,
  appToOffer,
  dismissForVisit,
  isDismissedForVisit,
  knownAppUser,
} from '../../lib/getAppReminder';

/** The card's text for each app it can offer; other downloads aren't offered here. */
const appCopy = (
  offer: DownloadKey,
  t: TFunction<['settings', 'common']>,
): { button: string; body: string } | undefined => {
  switch (offer) {
    case 'apk':
      return { button: t('getApp.downloadApk'), body: t('getApp.apkBody') };
    case 'setup':
    case 'exe':
      return { button: t('getApp.downloadWindows'), body: t('getApp.desktopBody') };
    case 'appimage':
      return { button: t('getApp.downloadAppImage'), body: t('getApp.desktopBody') };
    default:
      return undefined;
  }
};

const downloadBtn =
  'focus-visible:focusring inline-flex items-center justify-center gap-2 h-8 px-[14px] rounded-full border border-transparent bg-acc text-accink text-[13px] font-semibold tracking-[-0.1px] shadow-glow no-underline transition-colors duration-150 hover:bg-acc2';

/**
 * Web build only: every visit, a few seconds after the first song starts, a card in the notice
 * corner points the visitor at the app for their system. A signed-in account that already uses an app never sees it.
 * `hidden` keeps it off pages it shouldn't cover without restarting its timer.
 */
export const GetAppReminder = ({ hidden = false }: { hidden?: boolean }) => {
  const { t } = useTranslation(['settings', 'common']);
  const offer = useMemo(() => appToOffer(navigator), []);
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [dismissed, setDismissed] = useState(isDismissedForVisit);
  const [due, setDue] = useState(false);
  // Offered once a song has started (the slow start it's about has been seen), never over the
  // first look at the page.
  const { isPlaying } = usePlayerStore();
  const [played, setPlayed] = useState(false);
  useEffect(() => {
    if (isPlaying) setPlayed(true);
  }, [isPlaying]);
  // The server's answer for the signed-in account (it changes when someone signs in or out).
  const [answer, setAnswer] = useState<{ userId: string; usesApp: boolean } | null>(null);

  useEffect(() => {
    if (!offer || dismissed || !played) return;
    const timer = setTimeout(() => setDue(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [offer, dismissed, played]);

  useEffect(() => {
    if (!offer || dismissed || !userId || knownAppUser(userId)) return;
    let live = true;
    void accountUsesApp(userId).then((usesApp) => {
      if (live) setAnswer({ userId, usesApp });
    });
    return () => {
      live = false;
    };
  }, [offer, dismissed, userId]);

  // Guests always get it; an account only once the server has said it has no app.
  const hasApp = !userId ? false : knownAppUser(userId) ? true : answer?.userId === userId ? answer.usesApp : null;

  // The download's link: the release files carry their version in the name, so GitHub says
  // which file is the newest (until it answers, the button opens the releases page).
  const [releases, setReleases] = useState<AppRelease[] | null>(null);
  const wanted = Boolean(offer && due && !dismissed && hasApp === false);
  useEffect(() => {
    if (!wanted || releases) return;
    let live = true;
    fetchDownloads()
      .then((items) => live && setReleases(items))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wanted, releases]);

  const close = () => {
    dismissForVisit();
    setDismissed(true);
  };

  const copy = offer ? appCopy(offer, t) : undefined;

  return (
    <AnimatePresence>
      {due && !dismissed && !hidden && hasApp === false && offer && copy && (
        <motion.section
          key="get-app"
          aria-label={t('getApp.ariaLabel')}
          initial={{ opacity: 0, y: 16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.97 }}
          transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
          className="flex flex-col gap-3 p-4 w-[360px] max-w-[calc(100vw-32px)] rounded-lg border bg-s2 border-ln2 text-t1 shadow-e3"
        >
          <div className="flex gap-3">
            <span
              className="flex-none w-9 h-9 rounded-full flex items-center justify-center text-acc bg-accbg"
              aria-hidden="true"
            >
              <Icon name={offer === 'apk' ? 'smartphone' : 'monitor'} size={18} />
            </span>
            <div className="flex flex-col gap-1 min-w-0">
              <h2 className="text-body-m font-semibold">{t('getApp.title')}</h2>
              <p className="text-body-s text-t3">{copy.body}</p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={close}>
              {t('common:actions.notNow')}
            </Button>
            <a
              className={downloadBtn}
              href={downloadUrl(releases, DOWNLOADS[availableDownload(releases, offer)])}
              download
              onClick={close}
            >
              <Icon name="download" size={15} />
              {copy.button}
            </a>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
};

export default GetAppReminder;
