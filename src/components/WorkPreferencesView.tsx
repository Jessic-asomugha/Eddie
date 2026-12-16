import React, { useState } from 'react';
import { Check, Plus, Sparkles, Loader2, ShieldCheck, Send } from 'lucide-react';
import { AVAILABLE_JOB_SOURCES, DEFAULT_SEARCH_FILTERS } from '../data/defaults';
import { SearchFiltersSection } from './preferences/SearchFiltersSection';
import { JobSearchResult, WorkPreferences } from '../types/eddie';

interface WorkPreferencesViewProps {
  preferences: WorkPreferences;
  onChangePreferences: (updated: WorkPreferences) => void;
  isSearching: boolean;
  onRunEddieSearch: () => void;
  searchResults: JobSearchResult[];
}

export const WorkPreferencesView: React.FC<WorkPreferencesViewProps> = ({
  preferences,
  onChangePreferences,
  isSearching,
  onRunEddieSearch,
  searchResults,
}) => {
  const [roleWantedInput, setRoleWantedInput] = useState('');
  const [roleAvoidedInput, setRoleAvoidedInput] = useState('');
  const [intoInput, setIntoInput] = useState('');
  const [notIntoInput, setNotIntoInput] = useState('');
  const [customSourceInput, setCustomSourceInput] = useState('');

  const addItem = (
    field: 'rolesWanted' | 'rolesAvoided' | 'into' | 'notInto',
    value: string,
    clear: () => void
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (!preferences[field].includes(trimmed)) {
      onChangePreferences({
        ...preferences,
        [field]: [...preferences[field], trimmed],
      });
    }
    clear();
  };

  const removeItem = (
    field: 'rolesWanted' | 'rolesAvoided' | 'into' | 'notInto',
    value: string
  ) => {
    onChangePreferences({
      ...preferences,
      [field]: preferences[field].filter((item) => item !== value),
    });
  };

  const toggleSource = (source: string) => {
    const exists = preferences.preferredSources.includes(source);
    const nextSources = exists
      ? preferences.preferredSources.filter((s) => s !== source)
      : [...preferences.preferredSources, source];

    onChangePreferences({
      ...preferences,
      preferredSources: nextSources,
    });
  };

  const allSources = Array.from(
    new Set([...AVAILABLE_JOB_SOURCES, ...preferences.preferredSources])
  );

  const handleAddCustomSource = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customSourceInput.trim();
    if (!trimmed) return;
    if (!preferences.preferredSources.includes(trimmed)) {
      onChangePreferences({
        ...preferences,
        preferredSources: [...preferences.preferredSources, trimmed],
      });
    }
    setCustomSourceInput('');
  };

  const periodLabel = preferences.applicationLimit.period === 'day' ? 'day' : 'hour';
  const searchPeriodLabel =
    preferences.searchLimit.period === 'day' ? 'day' : 'hour';

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left Main Editorial Column */}
        <div className="lg:col-span-7 space-y-10">
          {/* Roles I want & Roles I don't */}
          <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030] space-y-6">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                Roles
              </h2>
              <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-1">
                Tell Eddie which job titles to chase and which ones belong in Second Look or
                skipped entirely.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
              {/* Roles I want */}
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#0F5C5B] dark:text-[#4AD2C5]">
                  Roles I want
                </p>
                <ul className="space-y-2">
                  {preferences.rolesWanted.map((role) => (
                    <li
                      key={role}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-[#ECE8DD] dark:border-[#202B2B] text-sm text-[#1C2424] dark:text-[#EDF2F2]"
                    >
                      <span>{role}</span>
                      <button
                        type="button"
                        onClick={() => removeItem('rolesWanted', role)}
                        aria-label={`Remove ${role}`}
                        className="text-xs text-[#7D8A8A] hover:text-red-600 dark:hover:text-red-400 px-1 cursor-pointer"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addItem('rolesWanted', roleWantedInput, () => setRoleWantedInput(''));
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={roleWantedInput}
                    onChange={(e) => setRoleWantedInput(e.target.value)}
                    placeholder="Add target role…"
                    className="flex-1 rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Add wanted role"
                    className="p-2 rounded-xl bg-[#EFECE3] dark:bg-[#1C2727] hover:bg-[#E4E0D5] dark:hover:bg-[#243232] text-[#0F5C5B] dark:text-[#4AD2C5] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>

              {/* Roles I don't */}
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#C46D28] dark:text-[#E3944E]">
                  Roles I don't want
                </p>
                <ul className="space-y-2">
                  {preferences.rolesAvoided.map((role) => (
                    <li
                      key={role}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-[#ECE8DD] dark:border-[#202B2B] text-sm text-[#4B5858] dark:text-[#A9B7B7]"
                    >
                      <span>{role}</span>
                      <button
                        type="button"
                        onClick={() => removeItem('rolesAvoided', role)}
                        aria-label={`Remove ${role}`}
                        className="text-xs text-[#7D8A8A] hover:text-red-600 dark:hover:text-red-400 px-1 cursor-pointer"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addItem('rolesAvoided', roleAvoidedInput, () =>
                      setRoleAvoidedInput('')
                    );
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={roleAvoidedInput}
                    onChange={(e) => setRoleAvoidedInput(e.target.value)}
                    placeholder="Add role to skip…"
                    className="flex-1 rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Add avoided role"
                    className="p-2 rounded-xl bg-[#EFECE3] dark:bg-[#1C2727] hover:bg-[#E4E0D5] dark:hover:bg-[#243232] text-[#C46D28] dark:text-[#E3944E] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </section>

          {/* What I'm into & not into */}
          <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030] space-y-6">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                What you're into — and not into
              </h2>
              <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-1">
                Culture, team size, location flexibility, and dealbreakers Eddie checks inside job
                descriptions.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#0F5C5B] dark:text-[#4AD2C5]">
                  What I'm into
                </p>
                <div className="flex flex-wrap gap-2">
                  {preferences.into.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EFECE3] dark:bg-[#182222] border border-[#DED9CC] dark:border-[#2A3838] text-xs text-[#1C2424] dark:text-[#DCE6E6]"
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        onClick={() => removeItem('into', item)}
                        aria-label={`Remove ${item}`}
                        className="text-[#788686] hover:text-[#1C2424] dark:hover:text-white cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addItem('into', intoInput, () => setIntoInput(''));
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={intoInput}
                    onChange={(e) => setIntoInput(e.target.value)}
                    placeholder="Add green flag…"
                    className="flex-1 rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Add preference"
                    className="p-2 rounded-xl bg-[#EFECE3] dark:bg-[#1C2727] hover:bg-[#E4E0D5] dark:hover:bg-[#243232] text-[#0F5C5B] dark:text-[#4AD2C5] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#C46D28] dark:text-[#E3944E]">
                  What I'm not into
                </p>
                <div className="flex flex-wrap gap-2">
                  {preferences.notInto.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EFECE3] dark:bg-[#182222] border border-[#DED9CC] dark:border-[#2A3838] text-xs text-[#4B5858] dark:text-[#A9B7B7]"
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        onClick={() => removeItem('notInto', item)}
                        aria-label={`Remove ${item}`}
                        className="text-[#788686] hover:text-[#1C2424] dark:hover:text-white cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addItem('notInto', notIntoInput, () => setNotIntoInput(''));
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={notIntoInput}
                    onChange={(e) => setNotIntoInput(e.target.value)}
                    placeholder="Add dealbreaker…"
                    className="flex-1 rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Add dealbreaker"
                    className="p-2 rounded-xl bg-[#EFECE3] dark:bg-[#1C2727] hover:bg-[#E4E0D5] dark:hover:bg-[#243232] text-[#C46D28] dark:text-[#E3944E] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </section>

          <SearchFiltersSection
            filters={preferences.searchFilters ?? DEFAULT_SEARCH_FILTERS}
            onChange={(searchFilters) =>
              onChangePreferences({ ...preferences, searchFilters })
            }
          />

          {/* Preferred Job Sources */}
          <section className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                Preferred sites to apply through
              </h2>
              <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-1">
                Many jobs are listed on several sites. When one of these is among them, Eddie
                links you there. They never hide jobs; use “Sites to leave out” for that.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {allSources.map((source) => {
                const selected = preferences.preferredSources.includes(source);
                return (
                  <button
                    key={source}
                    type="button"
                    onClick={() => toggleSource(source)}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium border transition-colors text-left cursor-pointer ${
                      selected
                        ? 'bg-[#0F5C5B]/10 dark:bg-[#1B7F7A]/20 border-[#0F5C5B] dark:border-[#4AD2C5] text-[#0F5C5B] dark:text-[#4AD2C5]'
                        : 'bg-white dark:bg-[#161F1F] border-[#DFDBD0] dark:border-[#2A3838] text-[#4B5858] dark:text-[#9EADAD] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727]'
                    }`}
                  >
                    <span className="truncate">{source}</span>
                    {selected && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={handleAddCustomSource}
              className="flex items-center gap-2 max-w-sm pt-2"
            >
              <input
                type="text"
                value={customSourceInput}
                onChange={(e) => setCustomSourceInput(e.target.value)}
                placeholder="Add another job board…"
                className="flex-1 rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[#EFECE3] dark:bg-[#1C2727] hover:bg-[#E4E0D5] dark:hover:bg-[#243232] text-[#1C2424] dark:text-[#EDF2F2] transition-colors whitespace-nowrap cursor-pointer"
              >
                Add source
              </button>
            </form>
          </section>
        </div>

        {/* Right Control Column: Pace + Review Switch */}
        <aside className="lg:col-span-5">
          <div className="lg:sticky lg:top-24 rounded-2xl bg-[#F3F1EA] dark:bg-[#151E1E] border border-[#E4E0D5] dark:border-[#243030] p-6 sm:p-7 space-y-7">
            {/* Search Limit */}
            <div className="space-y-3 pb-6 border-b border-[#E2DED2] dark:border-[#253232]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                  Search limit
                </h3>
                <span className="text-xs font-mono tabular-nums text-[#5A6767] dark:text-[#93A3A3]">
                  {preferences.searchLimit.count} per {searchPeriodLabel}
                </span>
              </div>
              <p className="text-xs text-[#5E6D6D] dark:text-[#91A0A0]">
                Keep live searches measured so your JSearch usage stays under control.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#182222] border border-[#DFDBD0] dark:border-[#2A3838]">
                  <button
                    type="button"
                    aria-label="Decrease search limit"
                    onClick={() =>
                      onChangePreferences({
                        ...preferences,
                        searchLimit: {
                          ...preferences.searchLimit,
                          count: Math.max(1, preferences.searchLimit.count - 1),
                        },
                      })
                    }
                    className="px-3 py-2 text-sm font-medium text-[#4B5858] dark:text-[#A3B1B1] hover:text-[#1C2424] dark:hover:text-white cursor-pointer"
                  >
                    −
                  </button>
                  <span className="px-3 py-2 text-sm font-mono tabular-nums font-semibold text-[#1C2424] dark:text-[#EDF2F2] min-w-[2.5rem] text-center">
                    {preferences.searchLimit.count}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase search limit"
                    onClick={() =>
                      onChangePreferences({
                        ...preferences,
                        searchLimit: {
                          ...preferences.searchLimit,
                          count: Math.min(25, preferences.searchLimit.count + 1),
                        },
                      })
                    }
                    className="px-3 py-2 text-sm font-medium text-[#4B5858] dark:text-[#A3B1B1] hover:text-[#1C2424] dark:hover:text-white cursor-pointer"
                  >
                    +
                  </button>
                </div>

                <div
                  role="group"
                  aria-label="Search limit period"
                  className="inline-flex p-1 rounded-xl bg-[#E7E3D7] dark:bg-[#1C2727]"
                >
                  {(['day', 'hour'] as const).map((period) => {
                    const active = preferences.searchLimit.period === period;
                    return (
                      <button
                        key={period}
                        type="button"
                        onClick={() =>
                          onChangePreferences({
                            ...preferences,
                            searchLimit: {
                              ...preferences.searchLimit,
                              period,
                            },
                          })
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#273636] text-[#1C2424] dark:text-[#EDF2F2] shadow-sm'
                            : 'text-[#5A6767] dark:text-[#93A3A3] hover:text-[#1C2424] dark:hover:text-[#EDF2F2]'
                        }`}
                      >
                        per {period}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Application Limit */}
            <div className="space-y-3 pb-6 border-b border-[#E2DED2] dark:border-[#253232]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                  Application limit
                </h3>
                <span className="text-xs font-mono tabular-nums text-[#5A6767] dark:text-[#93A3A3]">
                  {preferences.applicationLimit.count} per {periodLabel}
                </span>
              </div>
              <p className="text-xs text-[#5E6D6D] dark:text-[#91A0A0]">
                The most application packs Eddie builds in this period, regenerated packs
                included. It keeps your Gemini usage measured.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#182222] border border-[#DFDBD0] dark:border-[#2A3838]">
                  <button
                    type="button"
                    aria-label="Decrease limit"
                    onClick={() =>
                      onChangePreferences({
                        ...preferences,
                        applicationLimit: {
                          ...preferences.applicationLimit,
                          count: Math.max(1, preferences.applicationLimit.count - 1),
                        },
                      })
                    }
                    className="px-3 py-2 text-sm font-medium text-[#4B5858] dark:text-[#A3B1B1] hover:text-[#1C2424] dark:hover:text-white cursor-pointer"
                  >
                    −
                  </button>
                  <span className="px-3 py-2 text-sm font-mono tabular-nums font-semibold text-[#1C2424] dark:text-[#EDF2F2] min-w-[2.5rem] text-center">
                    {preferences.applicationLimit.count}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase limit"
                    onClick={() =>
                      onChangePreferences({
                        ...preferences,
                        applicationLimit: {
                          ...preferences.applicationLimit,
                          count: Math.min(25, preferences.applicationLimit.count + 1),
                        },
                      })
                    }
                    className="px-3 py-2 text-sm font-medium text-[#4B5858] dark:text-[#A3B1B1] hover:text-[#1C2424] dark:hover:text-white cursor-pointer"
                  >
                    +
                  </button>
                </div>

                {/* Segmented Period Switch */}
                <div
                  role="group"
                  aria-label="Application limit period"
                  className="inline-flex p-1 rounded-xl bg-[#E7E3D7] dark:bg-[#1C2727]"
                >
                  {(['day', 'hour'] as const).map((period) => {
                    const active = preferences.applicationLimit.period === period;
                    return (
                      <button
                        key={period}
                        type="button"
                        onClick={() =>
                          onChangePreferences({
                            ...preferences,
                            applicationLimit: {
                              ...preferences.applicationLimit,
                              period,
                            },
                          })
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#273636] text-[#1C2424] dark:text-[#EDF2F2] shadow-sm'
                            : 'text-[#5A6767] dark:text-[#93A3A3] hover:text-[#1C2424] dark:hover:text-[#EDF2F2]'
                        }`}
                      >
                        per {period}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Review vs Auto-Send Switch */}
            <div className="space-y-3 pb-6 border-b border-[#E2DED2] dark:border-[#253232]">
              <h3 className="font-display text-lg font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                Before Eddie sends
              </h3>
              <p className="text-xs text-[#5E6D6D] dark:text-[#91A0A0]">
                Choose whether Eddie holds every tailored application for your sign-off or sends
                strong matches directly within your limit.
              </p>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onChangePreferences({ ...preferences, reviewBeforeSend: true })
                  }
                  className={`w-full flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    preferences.reviewBeforeSend
                      ? 'bg-white dark:bg-[#1A2525] border-[#0F5C5B] dark:border-[#4AD2C5]'
                      : 'bg-transparent border-[#DFDBD0] dark:border-[#2A3838] hover:bg-white/60 dark:hover:bg-[#182222]'
                  }`}
                >
                  <ShieldCheck
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      preferences.reviewBeforeSend
                        ? 'text-[#0F5C5B] dark:text-[#4AD2C5]'
                        : 'text-[#7D8A8A]'
                    }`}
                  />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                      Eddie prepares drafts for me to review first
                    </p>
                    <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
                      New jobs land in Applications as Ready for review. Nothing goes out without
                      your approval.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangePreferences({ ...preferences, reviewBeforeSend: false })
                  }
                  className={`w-full flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    !preferences.reviewBeforeSend
                      ? 'bg-white dark:bg-[#1A2525] border-[#0F5C5B] dark:border-[#4AD2C5]'
                      : 'bg-transparent border-[#DFDBD0] dark:border-[#2A3838] hover:bg-white/60 dark:hover:bg-[#182222]'
                  }`}
                >
                  <Send
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      !preferences.reviewBeforeSend
                        ? 'text-[#0F5C5B] dark:text-[#4AD2C5]'
                        : 'text-[#7D8A8A]'
                    }`}
                  />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                      Eddie sends applications himself
                    </p>
                    <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
                      Eddie automatically sends fitting applications up to your{' '}
                      <span className="font-mono tabular-nums">
                        {preferences.applicationLimit.count}
                      </span>{' '}
                      per {periodLabel} limit.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Direct Demo Action */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onRunEddieSearch}
                disabled={isSearching}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] dark:hover:bg-[#166B67] text-[#FAF9F5] disabled:opacity-70 transition-colors cursor-pointer"
              >
                {isSearching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#22D3EE]" />
                    <span>Searching…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#22D3EE]" />
                    <span>Ask Eddie to search with these rules</span>
                  </>
                )}
              </button>
              <p className="text-[11px] text-center text-[#6B7979] dark:text-[#869797]">
                Changes save automatically.
              </p>
            </div>
          </div>
        </aside>
      </div>

      {searchResults.length > 0 && (
        <section className="mt-10 pt-8 border-t border-[#E4E0D5] dark:border-[#243030]">
          <div className="mb-5">
            <h2 className="font-display text-xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
              Eddie’s live shortlist
            </h2>
            <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-1">
              {searchResults.length} current roles found in the last search. Scored roles
              appear in Applications or Second Look.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {searchResults.map((job) => (
              <article
                key={job.id}
                className="rounded-2xl bg-white dark:bg-[#151E1E] border border-[#E4E0D5] dark:border-[#243030] p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#0F5C5B] dark:text-[#4AD2C5]">
                      {job.source}
                      {job.sourceMatched && (
                        <span className="ml-1.5 font-normal text-[#617070] dark:text-[#91A0A0]">
                          · one of your preferred sites
                        </span>
                      )}
                    </p>
                    <h3 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2] mt-1">
                      {job.roleTitle}
                    </h3>
                    <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-1">
                      {job.company} · {job.location}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#617070] dark:text-[#91A0A0] text-right shrink-0">
                    {job.foundAt}
                  </span>
                </div>
                <p className="text-xs font-medium text-[#4B5858] dark:text-[#A3B1B1]">
                  {job.compensation}
                </p>
                <p className="text-xs leading-relaxed text-[#617070] dark:text-[#91A0A0] line-clamp-3">
                  {job.jobSummary}
                </p>
                <a
                  href={job.applyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center text-xs font-semibold text-[#0F5C5B] dark:text-[#4AD2C5] hover:underline"
                >
                  Open job link →
                </a>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
