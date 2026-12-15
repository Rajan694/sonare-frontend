import React from 'react';
import { useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';

interface EqualizerBarsProps {
  playing?: boolean;
}

/*
 * The bars move with a CSS animation of transform: scaleY (the --animate-eqbar-* tokens in
 * styles.css). It runs on the compositor: animating `height` from JS (as this did with motion) laid
 * out the whole page on every frame for as long as a song played, about a quarter of the main
 * thread on Home.
 */
const EqualizerBars = ({ playing = true }: EqualizerBarsProps) => {
  const reduceMotion = useReducedMotion();
  const { t } = useTranslation('player');

  // Paused (or reduced motion): the bars hold still at a fixed shape.
  if (reduceMotion || !playing) {
    return (
      <span
        className="flex items-end gap-[2px] w-[14px] h-[14px] flex-none"
        aria-label={playing ? t('equalizerBars.nowPlaying') : t('equalizerBars.paused')}
      >
        <i className="block w-[2.5px] rounded-[1px] bg-acc h-[10px]" />
        <i className="block w-[2.5px] rounded-[1px] bg-acc h-[6px]" />
        <i className="block w-[2.5px] rounded-[1px] bg-acc h-[14px]" />
      </span>
    );
  }

  return (
    <span className="flex items-end gap-[2px] w-[14px] h-[14px] flex-none" aria-label={t('equalizerBars.nowPlaying')}>
      <i className="block w-[2.5px] rounded-[1px] bg-acc h-[14px] origin-bottom animate-eqbar-a" />
      <i className="block w-[2.5px] rounded-[1px] bg-acc h-[14px] origin-bottom animate-eqbar-b" />
      <i className="block w-[2.5px] rounded-[1px] bg-acc h-[14px] origin-bottom animate-eqbar-c" />
    </span>
  );
};
export default EqualizerBars;
