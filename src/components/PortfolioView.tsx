import React, { useCallback, useEffect, useId, useState } from 'react';
import { AlertTriangle, Check, Copy, Download, Loader2, Pencil, RefreshCw, Sparkles } from 'lucide-react';
import {
  generatePortfolioContext,
  loadPortfolio,
  savePortfolioAnswers,
} from '../services/backendApi';
import { PortfolioAnswers, PortfolioBrief, ProjectItem, SiteAudience } from '../types/eddie';
import { MarkdownText } from './MarkdownText';

interface PortfolioViewProps {
  authToken: string;
  projects: ProjectItem[];
}

const MAX_PROJECTS = 3;

const EMPTY_ANSWERS: PortfolioAnswers = {
  audience: 'both',
  vibe: '',
  projectIds: [],
  colors: '',
  fonts: '',
  referenceSites: '',
  leaveOut: '',
};

const AUDIENCES: { value: SiteAudience; label: string }[] = [
  { value: 'recruiters', label: 'Recruiters' },
  { value: 'clients', label: 'Clients' },
  { value: 'both', label: 'Both' },
];

type TextField = 'vibe' | 'colors' | 'fonts' | 'referenceSites' | 'leaveOut';

const TEXT_FIELDS: { key: TextField; label: string; placeholder: string; max: number }[] = [
  {
    key: 'vibe',
    label: 'The vibe you want',
    placeholder: 'e.g. Calm and editorial, with a bit of warmth',
    max: 300,
  },
  { key: 'colors', label: 'Colors (optional)', placeholder: 'e.g. Deep teal and cream', max: 300 },
  { key: 'fonts', label: 'Fonts (optional)', placeholder: 'e.g. A serif for headings', max: 300 },
  {
    key: 'referenceSites',
    label: 'Sites you like (optional)',
    placeholder: 'Links, and what you like about them',
    max: 600,
  },
  {
    key: 'leaveOut',
    label: 'Anything to leave out (optional)',
    placeholder: 'e.g. My first retail job',
    max: 600,
  },
];

const labelClass = 'block text-xs font-semibold text-[#384444] dark:text-[#C5D2D2] mb-1';
const inputClass =
  'w-full rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-sm text-[#1C2424] dark:text-[#EDF2F2] placeholder:text-[#9AA6A6] dark:placeholder:text-[#5F6F6F] focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5] outline-none';
const primaryButton =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] dark:hover:bg-[#166B67] text-[#FAF9F5] disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-not-allowed';
const secondaryButton =
  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed';

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export const PortfolioView: React.FC<PortfolioViewProps> = ({ authToken, projects }) => {
  const formId = useId();
  const [brief, setBrief] = useState<PortfolioBrief | null>(null);
  const [draft, setDraft] = useState<PortfolioAnswers>(EMPTY_ANSWERS);
  const [isEditing, setIsEditing] = useState(false);
  const [busy, setBusy] = useState<'loading' | 'saving' | 'generating' | null>('loading');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setBusy('loading');
    setError('');
    try {
      const loaded = await loadPortfolio(authToken);
      setBrief(loaded);
      setDraft(loaded.answers ?? EMPTY_ANSWERS);
      setIsEditing(loaded.answers === null);
    } catch (loadError) {
      setError(messageFrom(loadError, 'Eddie couldn’t load your portfolio brief.'));
    } finally {
      setBusy(null);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const knownIds = new Set(projects.map((project) => project.id));
  const pickedIds = draft.projectIds.filter((id) => knownIds.has(id));

  const toggleProject = (id: string) => {
    setDraft({
      ...draft,
      projectIds: pickedIds.includes(id)
        ? pickedIds.filter((picked) => picked !== id)
        : [...pickedIds, id],
    });
  };

  const save = async () => {
    if (!draft.vibe.trim()) {
      setError('Describe the vibe you want, even in a word or two.');
      return;
    }
    setBusy('saving');
    setError('');
    try {
      const saved = await savePortfolioAnswers(authToken, { ...draft, projectIds: pickedIds });
      setBrief(saved);
      setDraft(saved.answers ?? draft);
      setIsEditing(false);
    } catch (saveError) {
      setError(messageFrom(saveError, 'Eddie couldn’t save your answers.'));
    } finally {
      setBusy(null);
    }
  };

  const generate = async (regenerate: boolean) => {
    setBusy('generating');
    setError('');
    setCopied(false);
    try {
      setBrief(await generatePortfolioContext(authToken, regenerate));
    } catch (generateError) {
      setError(messageFrom(generateError, 'Eddie couldn’t write your brief.'));
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    if (!brief) return;
    setError('');
    try {
      await navigator.clipboard.writeText(brief.content);
      setCopied(true);
    } catch {
      setError('Your browser blocked copying. Use Download instead.');
    }
  };

  const download = () => {
    if (!brief) return;
    const url = URL.createObjectURL(new Blob([brief.content], { type: 'text/markdown' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'context.md';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const errorText = error && (
    <p role="alert" className="text-xs text-red-600 dark:text-red-400">
      {error}
    </p>
  );

  if (!brief) {
    return (
      <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-12 text-sm text-[#617070] dark:text-[#91A0A0]">
        {busy === 'loading' ? (
          <p className="inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading your portfolio brief…
          </p>
        ) : (
          <div className="space-y-3">
            {errorText}
            <button type="button" onClick={() => void load()} className={secondaryButton}>
              Try again
            </button>
          </div>
        )}
      </div>
    );
  }

  const renderForm = () => (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset>
        <legend className={labelClass}>Who is the site for?</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {AUDIENCES.map((option) => (
            <label
              key={option.value}
              className="inline-flex items-center gap-2 text-sm text-[#384444] dark:text-[#C5D2D2]"
            >
              <input
                type="radio"
                name={`${formId}-audience`}
                checked={draft.audience === option.value}
                onChange={() => setDraft({ ...draft, audience: option.value })}
                className="accent-[#0F5C5B]"
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className={labelClass}>Projects to feature (up to {MAX_PROJECTS})</legend>
        {projects.length === 0 ? (
          <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
            Your Master Profile has no projects yet. Add some there to feature them here.
          </p>
        ) : (
          <div className="space-y-2">
            {projects.map((project) => {
              const picked = pickedIds.includes(project.id);
              return (
                <label
                  key={project.id}
                  className="flex items-center gap-2 text-sm text-[#384444] dark:text-[#C5D2D2]"
                >
                  <input
                    type="checkbox"
                    checked={picked}
                    disabled={!picked && pickedIds.length >= MAX_PROJECTS}
                    onChange={() => toggleProject(project.id)}
                    className="accent-[#0F5C5B]"
                  />
                  {project.name}
                </label>
              );
            })}
          </div>
        )}
      </fieldset>

      {TEXT_FIELDS.map((field) => (
        <div key={field.key}>
          <label htmlFor={`${formId}-${field.key}`} className={labelClass}>
            {field.label}
          </label>
          <input
            id={`${formId}-${field.key}`}
            type="text"
            value={draft[field.key]}
            maxLength={field.max}
            placeholder={field.placeholder}
            onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
            className={inputClass}
          />
        </div>
      ))}

      {errorText}
      <div className="flex items-center gap-2.5">
        <button type="submit" disabled={busy !== null} className={primaryButton}>
          {busy === 'saving' ? 'Saving…' : 'Save answers'}
        </button>
        {brief.answers && (
          <button
            type="button"
            onClick={() => {
              setDraft(brief.answers ?? EMPTY_ANSWERS);
              setIsEditing(false);
              setError('');
            }}
            className={secondaryButton}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );

  const renderAnswers = (answers: PortfolioAnswers) => {
    const names = answers.projectIds
      .map((id) => projects.find((project) => project.id === id)?.name)
      .filter(Boolean);
    const rows = [
      ['For', AUDIENCES.find((option) => option.value === answers.audience)?.label],
      ['Featured projects', names.join(', ') || 'None picked'],
      ...TEXT_FIELDS.map((field) => [
        field.label.replace(' (optional)', ''),
        answers[field.key],
      ]),
    ].filter(([, value]) => value);
    return (
      <div className="space-y-4">
        <dl className="space-y-3 text-sm">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className={labelClass}>{label}</dt>
              <dd className="text-[#2B3636] dark:text-[#D5DFDF] break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => setIsEditing(true)}
          className={secondaryButton}
        >
          <Pencil className="w-3.5 h-3.5" /> Edit answers
        </button>
      </div>
    );
  };

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <section aria-label="About your site" className="lg:col-span-4 space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
            About your site
          </h2>
          <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-1">
            Eddie combines these answers with your Master Profile.
          </p>
        </div>
        {isEditing || !brief.answers ? renderForm() : renderAnswers(brief.answers)}
      </section>

      <section
        aria-label="Your site brief"
        className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#151E1E] border border-[#E4E0D5] dark:border-[#243030] p-5 sm:p-8 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
              context.md
            </h2>
            {brief.generatedAt !== null && (
              <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-1">
                Written {new Date(brief.generatedAt * 1000).toLocaleString()}
              </p>
            )}
          </div>
          {brief.content && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button type="button" onClick={() => void copy()} className={secondaryButton}>
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button type="button" onClick={download} className={secondaryButton}>
                <Download className="w-3.5 h-3.5" /> Download
              </button>
              <button
                type="button"
                disabled={busy !== null || isEditing}
                onClick={() => {
                  if (
                    window.confirm(
                      'Write this file again from your current profile and answers? It replaces the saved one and uses one Gemini call.'
                    )
                  ) {
                    void generate(true);
                  }
                }}
                className={secondaryButton}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${busy === 'generating' ? 'animate-spin' : ''}`}
                />
                {busy === 'generating' ? 'Writing…' : 'Regenerate'}
              </button>
            </div>
          )}
        </div>

        {!isEditing && errorText}

        {brief.content ? (
          <>
            {brief.notes.length > 0 && (
              <div className="rounded-xl border border-[#E8C9A6] dark:border-[#5A4126] bg-[#FBF3EA] dark:bg-[#231B12] p-4 space-y-2 text-xs">
                <p className="inline-flex items-center gap-1.5 font-semibold text-[#8A4B16] dark:text-[#E3944E]">
                  <AlertTriangle className="w-3.5 h-3.5" /> Worth checking
                </p>
                <ul className="space-y-1 list-disc pl-4 text-[#5C3B1E] dark:text-[#E8CDB0]">
                  {brief.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
              Give this file to Gemini, Claude Code or a person to build from. Words in square
              brackets, such as [EMAIL], are for you to fill in once the site is built.
            </p>
            <MarkdownText text={brief.content} />
          </>
        ) : (
          <div className="rounded-xl border border-dashed border-[#D4CFC2] dark:border-[#2D3C3C] px-5 py-8 text-center space-y-4">
            <p className="text-sm text-[#4B5858] dark:text-[#A3B1B1]">
              Eddie writes a brief that any builder can use to make your personal site. Your name,
              contact details and personal links stay out of it.
            </p>
            <button
              type="button"
              disabled={busy !== null || isEditing}
              onClick={() => void generate(false)}
              className={primaryButton}
            >
              {busy === 'generating' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22D3EE]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#22D3EE]" />
              )}
              {busy === 'generating' ? 'Writing your brief…' : 'Write my context.md'}
            </button>
            {isEditing && (
              <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
                Save your answers first.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
