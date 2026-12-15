import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import Icon, { type IconName } from '../components/ui/Icon';
import { cn } from '../lib/cn';
import { CAPS } from '../lib/caps';
import {
  AccountSection,
  PlaybackSection,
  DownloadsSection,
  AudioSection,
  LanguageSection,
  AppearanceSection,
  ConnectionSection,
  AboutSection,
} from './settings';

export type SectionDef = {
  id: string;
  label: string;
  icon: IconName;
  title: string;
  description: string;
  available: boolean;
};

const Settings = () => {
  const { t } = useTranslation(['settings', 'common']);
  const [searchParams, setSearchParams] = useSearchParams();

  const sections: SectionDef[] = [
    {
      id: 'account',
      label: t('account.section'),
      icon: 'user',
      title: t('account.section'),
      description: t('account.description'),
      available: true,
    },
    {
      id: 'connection',
      label: t('connection.section'),
      icon: 'smartphone',
      title: t('connection.section'),
      description: t('connection.description'),
      available: CAPS.offlineMode,
    },
    {
      id: 'playback',
      label: t('playback.section'),
      icon: 'play',
      title: t('playback.section'),
      description: t('playback.description'),
      available: true,
    },
    {
      id: 'downloads',
      label: t('downloads.section'),
      icon: 'download',
      title: t('downloads.section'),
      description: t('downloads.description'),
      available: CAPS.downloads,
    },
    {
      id: 'audio',
      label: t('audio.section'),
      icon: 'sliders',
      title: t('audio.section'),
      description: t('audio.description'),
      available: true,
    },
    {
      id: 'language',
      label: t('language.section'),
      icon: 'globe',
      title: t('language.section'),
      description: t('language.sectionDescription'),
      available: true,
    },
    {
      id: 'appearance',
      label: t('appearance.section'),
      icon: 'palette',
      title: t('appearance.section'),
      description: t('appearance.sectionDescription'),
      available: true,
    },
    {
      id: 'about',
      label: t('about.section'),
      icon: 'info',
      title: t('about.section'),
      description: t('about.description'),
      available: true,
    },
  ];

  const activeSections = sections.filter((s) => s.available);
  const currentSectionId = searchParams.get('section') || 'account';
  const currentSection = activeSections.find((s) => s.id === currentSectionId) || activeSections[0];

  const setSection = (id: string) => {
    setSearchParams({ section: id });
  };

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const chipRowRef = useRef<HTMLDivElement | null>(null);

  const sectionParam = searchParams.get('section');
  const [activePhoneSection, setActivePhoneSection] = useState<string>(() => {
    if (sectionParam && activeSections.some((s) => s.id === sectionParam)) {
      return sectionParam;
    }
    return activeSections[0]?.id || 'account';
  });

  // After a jump (a chip, or ?section=) the chip picked stays highlighted until the user scrolls
  // the list themselves: a section near the end can't reach the top, and the scroll-position rule
  // below would highlight a later one.
  const jumped = useRef(false);
  const userScrolls = () => {
    jumped.current = false;
  };

  // Only when ?section= changes (a link such as the /folders redirect): `activeSections` is a
  // new array every render, and re-running on it would pull the page back on every scroll.
  const sectionShown = !!sectionParam && activeSections.some((s) => s.id === sectionParam);
  useEffect(() => {
    if (!sectionParam || !sectionShown) return;
    jumped.current = true;
    setActivePhoneSection(sectionParam);
    sectionRefs.current[sectionParam]?.scrollIntoView?.({ block: 'start' });
  }, [sectionParam, sectionShown]);

  useEffect(() => {
    // 'nearest' on both axes: only the chip row scrolls, never the page under it.
    chipRefs.current[activePhoneSection]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activePhoneSection]);

  // The highlighted chip is the last section whose header has reached the chip row. Scrolled to
  // the very bottom it is the last section, whose header may never get that far up.
  const handleScroll = () => {
    const container = scrollContainerRef.current;
    if (!container || jumped.current) return;
    const threshold = (chipRowRef.current ?? container).getBoundingClientRect().bottom;
    let currentId = activeSections[0]?.id;
    for (const sec of activeSections) {
      const top = sectionRefs.current[sec.id]?.getBoundingClientRect().top;
      // + the sections' 12px scroll margin, so a section a chip just jumped to counts as reached.
      if (top !== undefined && top <= threshold + 16) currentId = sec.id;
    }
    const atBottom =
      container.scrollTop > 0 && container.scrollTop + container.clientHeight >= container.scrollHeight - 2;
    if (atBottom) currentId = activeSections[activeSections.length - 1]?.id;
    if (currentId) setActivePhoneSection(currentId);
  };

  const scrollToSection = (id: string) => {
    jumped.current = true;
    setActivePhoneSection(id);
    const target = sectionRefs.current[id];
    if (target) {
      target.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  };

  const renderSectionContent = (id: string) => {
    switch (id) {
      case 'account':
        return <AccountSection />;
      case 'playback':
        return <PlaybackSection />;
      case 'downloads':
        return <DownloadsSection />;
      case 'audio':
        return <AudioSection />;
      case 'language':
        return <LanguageSection />;
      case 'appearance':
        return <AppearanceSection />;
      case 'connection':
        return <ConnectionSection />;
      case 'about':
        return <AboutSection />;
      default:
        return <AccountSection />;
    }
  };

  return (
    <div className="@container flex flex-col h-full overflow-hidden bg-bg">
      {/* Mobile / Small screen: M15 single scrolling list with overline headers, under a row of
          chips that jump to each section. The chips sit outside the scrolling list, so nothing
          scrolls behind them. */}
      <div className="flex @[480px]:hidden flex-col h-full min-h-0">
        <h1 className="phone-shell:hidden text-title-l text-t1 font-semibold px-4 pt-4">{t('title')}</h1>

        <div
          ref={chipRowRef}
          role="tablist"
          aria-label={t('sectionsLabel')}
          className="flex-none flex items-center gap-2 overflow-x-auto no-scrollbar pl-4 pr-10 py-[10px] border-b border-ln [mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)] [-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-40px),transparent)]"
        >
          {activeSections.map((sec) => {
            const isSelected = activePhoneSection === sec.id;
            return (
              <button
                key={sec.id}
                ref={(el) => {
                  chipRefs.current[sec.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => scrollToSection(sec.id)}
                className={cn('chip flex-none gap-1.5 whitespace-nowrap cursor-pointer', isSelected && 'chip-on')}
              >
                <Icon name={sec.icon} size={14} className="flex-none" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>

        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          onWheel={userScrolls}
          onTouchStart={userScrolls}
          onPointerDown={userScrolls}
          onKeyDown={userScrolls}
          className="flex flex-col grow min-w-0 min-h-0 p-4 gap-6 overflow-y-auto pb-8"
        >
          {activeSections.map((sec) => (
            <div
              key={sec.id}
              data-section={sec.id}
              ref={(el) => {
                sectionRefs.current[sec.id] = el;
              }}
              className="flex flex-col gap-2 scroll-mt-[12px]"
            >
              <span className="text-overline text-t3 pl-1">{sec.title}</span>
              {renderSectionContent(sec.id)}
            </div>
          ))}
        </div>
      </div>

      {/* Desktop / Wide: W15 / D15 sub-nav on left + selected section on right */}
      <div className="hidden @[480px]:flex flex-row grow min-w-0 overflow-hidden h-full">
        {/* Left Sub-nav */}
        <div className="flex flex-col flex-none w-56 border-r border-ln p-6 gap-1 overflow-y-auto">
          <h1 className="text-overline text-t3 px-3 pb-3">{t('title')}</h1>
          {activeSections.map((sec) => {
            const on = sec.id === currentSection.id;
            return (
              <button
                key={sec.id}
                onClick={() => setSection(sec.id)}
                className={`sitem w-full text-left bg-transparent border-0 cursor-pointer ${on ? 'on' : ''}`}
              >
                <Icon name={sec.icon} size={18} />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Section Content */}
        <div className="flex flex-col grow overflow-y-auto p-8 @[768px]:p-10 gap-7 min-w-0">
          <div className="flex flex-col gap-1">
            <span className="text-h1 text-t1 font-bold tracking-tight">{currentSection.title}</span>
            <span className="text-body-m text-t2">{currentSection.description}</span>
          </div>

          <div className="flex flex-col gap-6 max-w-[800px]">{renderSectionContent(currentSection.id)}</div>
        </div>
      </div>
    </div>
  );
};

export default Settings;
