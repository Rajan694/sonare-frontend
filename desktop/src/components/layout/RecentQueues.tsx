import { useTranslation } from 'react-i18next';
import { IconButton } from '../ui/Button';
import { RecentQueuesList } from '../music/RecentQueuesList';

interface RecentQueuesProps {
  onBack: () => void;
  onClose: () => void;
}

/** The queue panel's second page. */
const RecentQueues = ({ onBack, onClose }: RecentQueuesProps) => {
  const { t } = useTranslation(['player', 'common']);
  return (
    <>
      <div className="flex items-center justify-between flex-none h-[60px] px-4 sm:px-5 border-b border-ln">
        <span className="flex items-center gap-2 min-w-0">
          <IconButton icon="arrow-left" label={t('common:actions.back')} size={32} onClick={onBack} />
          <span className="text-title-l text-t1 truncate">{t('recentQueues.title')}</span>
        </span>
        <IconButton icon="close" label={t('queuePanel.closeQueue')} size={32} onClick={onClose} />
      </div>

      <div className="flex flex-col grow min-w-0 min-h-0 p-4 gap-3.5 overflow-y-auto">
        <RecentQueuesList onPlayed={onBack} onSaved={onClose} />
      </div>
    </>
  );
};
export default RecentQueues;
