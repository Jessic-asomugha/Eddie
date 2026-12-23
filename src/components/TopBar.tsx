import React from 'react';
import { Menu, Sparkles, Loader2 } from 'lucide-react';
import { ScreenId, WorkPreferences } from '../types/eddie';

interface TopBarProps {
  activeScreen: ScreenId;
  onOpenMobileNav: () => void;
  preferences: WorkPreferences;
  isSearching: boolean;
  onRunEddieSearch: () => void;
}

const SCREEN_META: Record<ScreenId, { title: string; subtitle: string }> = {
  'master-profile': {
    title: 'Master Profile',
    subtitle: 'Everything Eddie knows about you — he never invents beyond this.',
  },
  'work-preferences': {
    title: 'Work Preferences',
    subtitle: 'Your target roles, search filters, boundaries, and limits.',
  },
  applications: {
    title: 'Applications',
    subtitle: 'Fitting roles Eddie found and tailored strictly from your profile.',
  },
  'second-look': {
    title: 'Second Look',
    subtitle: 'Jobs Eddie held back with a short reason — override any anytime.',
  },
  portfolio: {
    title: 'Portfolio',
    subtitle: 'A brief any builder can use to make your personal site.',
  },
  journey: {
    title: 'Digital Journey',
    subtitle: 'Where you have been, what you have done about it, and where you are headed.',
  },
  presence: {
    title: 'Presence Check',
    subtitle: 'How well your public profiles tell the story in your Master Profile.',
  },
};

export const TopBar: React.FC<TopBarProps> = ({
  activeScreen,
  onOpenMobileNav,
  preferences,
  isSearching,
  onRunEddieSearch,
}) => {
  const meta = SCREEN_META[activeScreen];
  const periodLabel = preferences.applicationLimit.period === 'day' ? 'per day' : 'per hour';

  return (
    <header className="sticky top-0 z-30 bg-[#FAF9F5]/95 dark:bg-[#101616]/95 backdrop-blur-sm border-b border-[#E4E0D5] dark:border-[#243030]">
      <div className="max-w-[1220px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open menu"
            className="md:hidden p-2 -ml-2 rounded-lg text-[#4B5858] dark:text-[#A3B1B1] hover:bg-[#EFECE3] dark:hover:bg-[#1B2525] transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#1C2424] dark:text-[#EDF2F2] truncate">
              {meta.title}
            </h1>
            <p className="hidden sm:block text-xs text-[#617070] dark:text-[#91A0A0] truncate">
              {meta.subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="hidden lg:flex items-center gap-2 text-xs text-[#5A6767] dark:text-[#93A3A3] whitespace-nowrap">
            <span className="font-mono tabular-nums font-medium text-[#1C2424] dark:text-[#EDF2F2]">
              {preferences.applicationLimit.count}
            </span>
            <span>packs {periodLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              {preferences.reviewBeforeSend ? 'Review first' : 'Auto-send on'}
            </span>
          </div>

          <button
            type="button"
            onClick={onRunEddieSearch}
            disabled={isSearching}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] dark:hover:bg-[#166B67] text-[#FAF9F5] disabled:opacity-70 transition-colors cursor-pointer"
          >
            {isSearching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#22D3EE]" />
                <span>Eddie is searching…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#22D3EE]" />
                <span>Ask Eddie to search</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
