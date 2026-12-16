import React, { useId, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  EducationItem,
  ExperienceItem,
  OtherLink,
  PersonalStory,
  ProjectItem,
} from '../../types/eddie';
import { ALL_SKILL_SUGGESTIONS, SKILL_SUGGESTIONS } from '../../data/skillSuggestions';
import { EntryListSection, FieldSpec } from './EntryListSection';

export function formatPeriod(startDate: string, endDate: string): string {
  const start = startDate.trim();
  const end = endDate.trim();
  if (start && end) return `${start} – ${end}`;
  return start || end;
}

function joinParts(...parts: string[]): string {
  return parts.filter((part) => part.trim()).join(' · ');
}

function missing(labels: [string, string][]): string | null {
  const absent = labels.filter(([, value]) => !value.trim()).map(([label]) => label);
  if (absent.length === 0) return null;
  return `Please fill in: ${absent.join(', ')}.`;
}

function looksLikeUrl(value: string): boolean {
  return /^(https?:\/\/)?[^\s.]+\.[^\s]{2,}/i.test(value.trim());
}

const FROM_FIELD: FieldSpec = {
  key: 'startDate',
  label: 'From',
  placeholder: 'e.g. Mar 2021',
  half: true,
};
const TO_FIELD: FieldSpec = {
  key: 'endDate',
  label: 'To',
  placeholder: 'e.g. Present',
  half: true,
};

const titleClass = 'font-semibold text-[#1C2424] dark:text-[#EDF2F2]';
const metaClass = 'text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5';
const bodyClass = 'text-xs leading-relaxed text-[#384444] dark:text-[#C4D0D0] mt-1.5';
const linkClass =
  'inline-flex items-center gap-1 text-xs text-[#0F5C5B] dark:text-[#4AD2C5] hover:underline break-all';

function href(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

interface ListProps<T> {
  items: T[];
  onChange: (items: T[]) => void;
}

export function ExperienceSection({ items, onChange }: ListProps<ExperienceItem>) {
  return (
    <EntryListSection<ExperienceItem>
      title="Work experience"
      description="Internships, full-time roles, or freelance client work."
      addLabel="Add role"
      itemNoun="role"
      idPrefix="exp"
      newestFirst
      items={items}
      onChange={onChange}
      createEmpty={() => ({ role: '', company: '', startDate: '', endDate: '', highlights: [] })}
      fields={[
        { key: 'role', label: 'Job title', placeholder: 'e.g. Frontend Developer', half: true },
        { key: 'company', label: 'Company', placeholder: 'e.g. Acme Ltd', half: true },
        FROM_FIELD,
        TO_FIELD,
        {
          key: 'highlights',
          label: 'Highlights (one per line)',
          kind: 'lines',
          placeholder: 'Built the checkout page in React\nCut page load time from 4s to 2s',
          hint: 'Only things you actually did. Eddie never adds results you did not list.',
        },
      ]}
      validate={(draft) =>
        missing([
          ['Job title', draft.role],
          ['Company', draft.company],
        ])
      }
      isBlank={(item) => !item.role.trim() && !item.company.trim()}
      renderEntry={(item) => (
        <>
          <p className={titleClass}>{item.role}</p>
          <p className={metaClass}>
            {joinParts(item.company, formatPeriod(item.startDate, item.endDate))}
          </p>
          {item.highlights.length > 0 && (
            <ul className={`${bodyClass} list-disc pl-4 space-y-0.5`}>
              {item.highlights.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          )}
        </>
      )}
    />
  );
}

export function EducationSection({ items, onChange }: ListProps<EducationItem>) {
  return (
    <EntryListSection<EducationItem>
      title="Education"
      description="Degrees, certificates, bootcamps, or courses."
      addLabel="Add education"
      itemNoun="education entry"
      idPrefix="edu"
      items={items}
      onChange={onChange}
      createEmpty={() => ({ degree: '', institution: '', startDate: '', endDate: '', details: '' })}
      fields={[
        {
          key: 'degree',
          label: 'Degree or certificate',
          placeholder: 'e.g. B.Sc. Computer Science',
          half: true,
        },
        { key: 'institution', label: 'Institution', placeholder: 'e.g. University of Lagos', half: true },
        { ...FROM_FIELD, placeholder: 'e.g. 2019' },
        { ...TO_FIELD, placeholder: 'e.g. 2023' },
        {
          key: 'details',
          label: 'Details',
          kind: 'textarea',
          placeholder: 'e.g. Final-year project on offline-first web apps',
        },
      ]}
      validate={(draft) =>
        missing([
          ['Degree or certificate', draft.degree],
          ['Institution', draft.institution],
        ])
      }
      isBlank={(item) => !item.degree.trim() && !item.institution.trim()}
      renderEntry={(item) => (
        <>
          <p className={titleClass}>{item.degree}</p>
          <p className={metaClass}>
            {joinParts(item.institution, formatPeriod(item.startDate, item.endDate))}
          </p>
          {item.details && <p className={bodyClass}>{item.details}</p>}
        </>
      )}
    />
  );
}

export function ProjectsSection({ items, onChange }: ListProps<ProjectItem>) {
  return (
    <EntryListSection<ProjectItem>
      title="Projects"
      description="Real things you built that Eddie can bring forward for matching roles."
      addLabel="Add project"
      itemNoun="project"
      idPrefix="proj"
      newestFirst
      items={items}
      onChange={onChange}
      createEmpty={() => ({ name: '', summary: '', url: '', stack: '', startDate: '', endDate: '' })}
      fields={[
        { key: 'name', label: 'Name', placeholder: 'e.g. Build With Jess', half: true },
        { key: 'url', label: 'Live link', kind: 'url', placeholder: 'https://…', half: true },
        {
          key: 'summary',
          label: 'Description',
          kind: 'textarea',
          placeholder: 'What it is, who uses it, and what you built.',
        },
        { key: 'stack', label: 'Tech stack', placeholder: 'e.g. React, FastAPI, PostgreSQL' },
        { ...FROM_FIELD, placeholder: 'e.g. Jan 2024' },
        TO_FIELD,
      ]}
      validate={(draft) => {
        const problem = missing([['Name', draft.name]]);
        if (problem) return problem;
        if (draft.url.trim() && !looksLikeUrl(draft.url)) {
          return 'The live link does not look like a web address.';
        }
        return null;
      }}
      isBlank={(item) => !item.name.trim()}
      renderEntry={(item) => (
        <>
          <p className={titleClass}>{item.name}</p>
          {joinParts(item.stack, formatPeriod(item.startDate, item.endDate)) && (
            <p className={metaClass}>
              {joinParts(item.stack, formatPeriod(item.startDate, item.endDate))}
            </p>
          )}
          {item.summary && <p className={bodyClass}>{item.summary}</p>}
          {item.url && (
            <a href={href(item.url)} target="_blank" rel="noreferrer" className={`${linkClass} mt-1.5`}>
              <span>{item.url}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          )}
        </>
      )}
    />
  );
}

export function LinksSection({ items, onChange }: ListProps<OtherLink>) {
  return (
    <EntryListSection<OtherLink>
      title="Other links"
      description="LinkedIn, articles, talks, or anything else worth a click."
      addLabel="Add link"
      itemNoun="link"
      idPrefix="link"
      items={items}
      onChange={onChange}
      createEmpty={() => ({ label: '', url: '' })}
      fields={[
        { key: 'label', label: 'Label', placeholder: 'e.g. LinkedIn', half: true },
        { key: 'url', label: 'URL', kind: 'url', placeholder: 'https://…', half: true },
      ]}
      validate={(draft) => {
        const problem = missing([
          ['Label', draft.label],
          ['URL', draft.url],
        ]);
        if (problem) return problem;
        return looksLikeUrl(draft.url) ? null : 'The URL does not look like a web address.';
      }}
      isBlank={(item) => !item.label.trim() && !item.url.trim()}
      renderEntry={(item) => (
        <>
          <p className={titleClass}>{item.label}</p>
          <a href={href(item.url)} target="_blank" rel="noreferrer" className={linkClass}>
            <span>{item.url}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </>
      )}
    />
  );
}

export function StoriesSection({ items, onChange }: ListProps<PersonalStory>) {
  return (
    <EntryListSection<PersonalStory>
      title="A few personal stories"
      description="Moments that show how you think when something breaks or feels clumsy."
      addLabel="Add story"
      itemNoun="story"
      idPrefix="story"
      items={items}
      onChange={onChange}
      createEmpty={() => ({ title: '', story: '' })}
      fields={[
        { key: 'title', label: 'Title', placeholder: 'e.g. The night the payments page broke' },
        {
          key: 'story',
          label: 'Story',
          kind: 'textarea',
          placeholder: 'Write it the way you would tell a friend.',
        },
      ]}
      validate={(draft) =>
        missing([
          ['Title', draft.title],
          ['Story', draft.story],
        ])
      }
      isBlank={(item) => !item.title.trim() && !item.story.trim()}
      renderEntry={(item) => (
        <>
          <p className={titleClass}>{item.title}</p>
          <p className={`${bodyClass} whitespace-pre-line`}>{item.story}</p>
        </>
      )}
    />
  );
}

interface SkillsPickerProps {
  skills: string[];
  onChange: (skills: string[]) => void;
}

export function SkillsPicker({ skills, onChange }: SkillsPickerProps) {
  const inputId = useId();
  const listId = useId();
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  const known = new Set(skills.map((skill) => skill.toLowerCase()));

  const add = (raw: string) => {
    const skill = raw.trim();
    if (!skill) {
      setMessage('Type a skill or pick one from the list.');
      return;
    }
    if (known.has(skill.toLowerCase())) {
      setMessage(`${skill} is already in your skills.`);
      return;
    }
    const suggestion = ALL_SKILL_SUGGESTIONS.find(
      (item) => item.toLowerCase() === skill.toLowerCase()
    );
    onChange([...skills, suggestion ?? skill]);
    setValue('');
    setMessage('');
  };

  return (
    <section>
      <h4 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
        Skills
      </h4>
      <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5 mb-3">
        Eddie picks and orders these for each job. He never adds skills you have not listed.
      </p>

      {skills.length > 0 ? (
        <ul className="flex flex-wrap gap-2 mb-4" aria-label="Your skills">
          {skills.map((skill) => (
            <li
              key={skill}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EFECE3] dark:bg-[#182222] border border-[#DED9CC] dark:border-[#2A3838] text-xs font-medium text-[#1C2424] dark:text-[#DCE6E6]"
            >
              <span>{skill}</span>
              <button
                type="button"
                onClick={() => onChange(skills.filter((item) => item !== skill))}
                aria-label={`Remove ${skill}`}
                className="text-[#788686] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-[#7A8888] dark:text-[#7D8E8E] italic mb-4">No skills yet.</p>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          add(value);
        }}
        className="max-w-md"
      >
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-[#384444] dark:text-[#C5D2D2] mb-1"
        >
          Add a skill
        </label>
        <div className="flex items-center gap-2">
          <input
            id={inputId}
            type="text"
            list={listId}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setMessage('');
            }}
            placeholder="Start typing, e.g. React or Machine Learning"
            className="flex-1 rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5]"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[#0F5C5B] text-[#FAF9F5] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] transition-colors whitespace-nowrap cursor-pointer"
          >
            Add
          </button>
        </div>
        <datalist id={listId}>
          {Object.entries(SKILL_SUGGESTIONS).flatMap(([group, entries]) =>
            entries
              .filter((skill) => !known.has(skill.toLowerCase()))
              .map((skill) => <option key={`${group}-${skill}`} value={skill} label={group} />)
          )}
        </datalist>
        <p className="mt-1 text-[11px] text-[#6B7979] dark:text-[#869797]">
          Pick from common tech skills or type any other skill.
        </p>
        {message && (
          <p role="alert" className="mt-1 text-xs text-[#C46D28] dark:text-[#E3944E]">
            {message}
          </p>
        )}
      </form>
    </section>
  );
}
