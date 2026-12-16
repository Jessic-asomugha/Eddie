import React, { useId, useState } from 'react';
import {
  DatePosted,
  EmploymentType,
  ExperienceRequirement,
  SearchFilters,
  WorkMode,
} from '../../types/eddie';

interface SearchFiltersSectionProps {
  filters: SearchFilters;
  onChange: (filters: SearchFilters) => void;
}

const WORK_MODES: { value: WorkMode; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'remote', label: 'Remote only' },
  { value: 'onsite', label: 'On-site only' },
];

const EMPLOYMENT_TYPES: { value: EmploymentType; label: string }[] = [
  { value: 'FULLTIME', label: 'Full-time' },
  { value: 'PARTTIME', label: 'Part-time' },
  { value: 'CONTRACTOR', label: 'Contract' },
  { value: 'INTERN', label: 'Internship' },
];

const DATE_OPTIONS: { value: DatePosted; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '3days', label: 'Last 3 days' },
  { value: 'week', label: 'Last week' },
  { value: 'month', label: 'Last month' },
  { value: 'all', label: 'Any time' },
];

const EXPERIENCE_OPTIONS: { value: ExperienceRequirement; label: string }[] = [
  { value: 'no_experience', label: 'No experience needed' },
  { value: 'under_3_years_experience', label: 'Under 3 years' },
  { value: 'more_than_3_years_experience', label: 'More than 3 years' },
  { value: 'no_degree', label: 'No degree needed' },
];

export const COUNTRY_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Match my profile location' },
  { value: 'ng', label: 'Nigeria' },
  { value: 'gh', label: 'Ghana' },
  { value: 'ke', label: 'Kenya' },
  { value: 'za', label: 'South Africa' },
  { value: 'gb', label: 'United Kingdom' },
  { value: 'ie', label: 'Ireland' },
  { value: 'us', label: 'United States' },
  { value: 'ca', label: 'Canada' },
  { value: 'de', label: 'Germany' },
  { value: 'nl', label: 'Netherlands' },
  { value: 'fr', label: 'France' },
  { value: 'ae', label: 'United Arab Emirates' },
  { value: 'in', label: 'India' },
  { value: 'au', label: 'Australia' },
];

const labelClass = 'block text-xs font-semibold text-[#384444] dark:text-[#C5D2D2] mb-1.5';
const hintClass = 'mt-1 text-[11px] text-[#6B7979] dark:text-[#869797]';
const controlClass =
  'rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5]';

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export const SearchFiltersSection: React.FC<SearchFiltersSectionProps> = ({
  filters,
  onChange,
}) => {
  const ids = useId();
  const [publisher, setPublisher] = useState('');
  const set = (patch: Partial<SearchFilters>) => onChange({ ...filters, ...patch });

  const addPublisher = () => {
    const name = publisher.trim();
    if (!name) return;
    if (!filters.excludedPublishers.some((item) => item.toLowerCase() === name.toLowerCase())) {
      set({ excludedPublishers: [...filters.excludedPublishers, name] });
    }
    setPublisher('');
  };

  return (
    <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030] space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
          Search filters
        </h2>
        <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-1">
          These go to JSearch as real filters with every search. Your search text only
          carries the role and place.
        </p>
      </div>

      <fieldset>
        <legend className={labelClass}>Where you work</legend>
        <div className="inline-flex p-1 rounded-xl bg-[#E7E3D7] dark:bg-[#1C2727]">
          {WORK_MODES.map((mode) => (
            <button
              key={mode.value}
              type="button"
              aria-pressed={filters.workMode === mode.value}
              onClick={() => set({ workMode: mode.value })}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filters.workMode === mode.value
                  ? 'bg-white dark:bg-[#273636] text-[#1C2424] dark:text-[#EDF2F2] shadow-sm'
                  : 'text-[#5A6767] dark:text-[#93A3A3] hover:text-[#1C2424] dark:hover:text-[#EDF2F2]'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
        {filters.workMode === 'onsite' && (
          <p className={hintClass}>
            JSearch has no on-site filter, so Eddie removes remote listings from the results.
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend className={labelClass}>Job type</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {EMPLOYMENT_TYPES.map((type) => (
            <label key={type.value} className="inline-flex items-center gap-2 text-xs text-[#384444] dark:text-[#C5D2D2]">
              <input
                type="checkbox"
                checked={filters.employmentTypes.includes(type.value)}
                onChange={() =>
                  set({ employmentTypes: toggle(filters.employmentTypes, type.value) })
                }
                className="accent-[#0F5C5B]"
              />
              {type.label}
            </label>
          ))}
        </div>
        <p className={hintClass}>Leave all unticked for every job type.</p>
      </fieldset>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label htmlFor={`${ids}-date`} className={labelClass}>
            Date posted
          </label>
          <select
            id={`${ids}-date`}
            value={filters.datePosted}
            onChange={(event) => set({ datePosted: event.target.value as DatePosted })}
            className={`${controlClass} w-full`}
          >
            {DATE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${ids}-country`} className={labelClass}>
            Country
          </label>
          <select
            id={`${ids}-country`}
            value={filters.country}
            onChange={(event) => set({ country: event.target.value })}
            className={`${controlClass} w-full`}
          >
            {COUNTRY_OPTIONS.map((option) => (
              <option key={option.value || 'auto'} value={option.value}>
                {option.label}
              </option>
            ))}
            {filters.country &&
              !COUNTRY_OPTIONS.some((option) => option.value === filters.country) && (
                <option value={filters.country}>{filters.country.toUpperCase()}</option>
              )}
          </select>
        </div>

        <div>
          <label htmlFor={`${ids}-radius`} className={labelClass}>
            Distance from your location (km)
          </label>
          <input
            id={`${ids}-radius`}
            type="number"
            min={1}
            max={500}
            value={filters.radiusKm ?? ''}
            placeholder="Any distance"
            onChange={(event) => {
              const value = event.target.value;
              const number = Math.round(Number(value));
              set({
                radiusKm:
                  value === '' || !Number.isFinite(number)
                    ? null
                    : Math.min(500, Math.max(1, number)),
              });
            }}
            className={`${controlClass} w-full`}
          />
          <p className={hintClass}>Google does not always apply this strictly.</p>
        </div>
      </div>

      <fieldset>
        <legend className={labelClass}>Experience asked for</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {EXPERIENCE_OPTIONS.map((option) => (
            <label key={option.value} className="inline-flex items-center gap-2 text-xs text-[#384444] dark:text-[#C5D2D2]">
              <input
                type="checkbox"
                checked={filters.experience.includes(option.value)}
                onChange={() => set({ experience: toggle(filters.experience, option.value) })}
                className="accent-[#0F5C5B]"
              />
              {option.label}
            </label>
          ))}
        </div>
        <p className={hintClass}>Leave all unticked to see every level.</p>
      </fieldset>

      <div>
        <label htmlFor={`${ids}-exclude`} className={labelClass}>
          Sites to leave out
        </label>
        {filters.excludedPublishers.length > 0 && (
          <ul aria-label="Excluded sites" className="flex flex-wrap gap-2 mb-2">
            {filters.excludedPublishers.map((name) => (
              <li
                key={name}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EFECE3] dark:bg-[#182222] border border-[#DED9CC] dark:border-[#2A3838] text-xs text-[#4B5858] dark:text-[#A9B7B7]"
              >
                <span>{name}</span>
                <button
                  type="button"
                  aria-label={`Stop excluding ${name}`}
                  onClick={() =>
                    set({
                      excludedPublishers: filters.excludedPublishers.filter((item) => item !== name),
                    })
                  }
                  className="text-[#788686] hover:text-[#1C2424] dark:hover:text-white cursor-pointer"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-2 max-w-sm">
          <input
            id={`${ids}-exclude`}
            type="text"
            value={publisher}
            placeholder="e.g. BeBee"
            onChange={(event) => setPublisher(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addPublisher();
              }
            }}
            className={`${controlClass} flex-1`}
          />
          <button
            type="button"
            onClick={addPublisher}
            className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[#EFECE3] dark:bg-[#1C2727] hover:bg-[#E4E0D5] dark:hover:bg-[#243232] text-[#1C2424] dark:text-[#EDF2F2] whitespace-nowrap cursor-pointer"
          >
            Leave out
          </button>
        </div>
        <p className={hintClass}>Use the site name as it appears on a listing.</p>
      </div>
    </section>
  );
};
