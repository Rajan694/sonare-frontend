import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../../lib/cn';
import { useTranslation } from 'react-i18next';
import Icon, { type IconName } from './Icon';
import { pauseToasts, resumeToasts } from '../../store/toasts';
import { glass } from '../../styles/themes/glass';

interface ToastProps {
  show: boolean;
  title: string;
  description?: string;
  icon?: IconName;
  variant?: 'neutral' | 'acc' | 'gold';
  onClose?: () => void;
  /** A button before the close one ("Undo", "Start over"). */
  action?: { label: string; onClick: () => void };
}

const variants = {
  neutral: 'bg-s2 border-ln2 text-t1',
  acc: 'bg-s2 border-ln2 text-t1',
  gold: 'bg-s2 border-ln2 text-t1',
};

const iconVariants = {
  neutral: 'text-t3 bg-s3',
  acc: 'text-acc bg-accbg',
  gold: 'text-goldtx bg-goldbg',
};

export const Toast = ({ show, title, description, icon, variant = 'neutral', onClose, action }: ToastProps) => {
  const { t } = useTranslation('common');
  // A toast stays while a pointer or keyboard focus is on it, so it can be read or clicked.
  const held = React.useRef({ pointer: false, focus: false, paused: false });
  const syncHold = () => {
    const pause = held.current.pointer || held.current.focus;
    if (pause === held.current.paused) return;
    held.current.paused = pause;
    if (pause) pauseToasts();
    else resumeToasts();
  };
  React.useEffect(() => {
    const state = held.current;
    return () => {
      if (!state.paused) return;
      state.paused = false;
      resumeToasts();
    };
  }, []);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.95 }}
          transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
          onPointerEnter={() => {
            held.current.pointer = true;
            syncHold();
          }}
          onPointerLeave={() => {
            held.current.pointer = false;
            syncHold();
          }}
          onFocus={() => {
            held.current.focus = true;
            syncHold();
          }}
          onBlur={(e) => {
            // Focus moving between the toast's own buttons doesn't let the timer run again.
            if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
            held.current.focus = false;
            syncHold();
          }}
          className={cn(
            'flex items-center gap-3 p-3 pl-4 pr-4 rounded-lg shadow-e3 border min-w-[280px]',
            variants[variant],
            glass.pane,
            glass.toast,
          )}
        >
          {icon && (
            <span
              className={cn('flex-none w-8 h-8 rounded-full flex items-center justify-center', iconVariants[variant])}
            >
              <Icon name={icon} size={16} />
            </span>
          )}
          <div className="flex flex-col grow min-w-0">
            <span className="text-body-m font-medium truncate">{title}</span>
            {description && <span className="text-body-s text-t3 truncate">{description}</span>}
          </div>
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className={cn(
                'flex-none ml-2 px-2 h-7 rounded-md text-label-l font-semibold hover:bg-s3',
                variant === 'gold' ? 'text-goldtx' : 'text-acc',
              )}
            >
              {action.label}
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="ib ib-28 flex-none ml-2"
              aria-label={t('toast.closeMessage')}
              data-tip={t('actions.dismiss')}
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
