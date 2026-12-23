import React, { useCallback, useEffect, useId, useState } from 'react';
import { AlertTriangle, ArrowUpRight, Loader2, Pencil, ScanSearch } from 'lucide-react';
import { checkPresence, fixPresenceIssue, loadPresence } from '../services/backendApi';
import { PresenceIssue, PresenceReview, PresenceSource } from '../types/eddie';

interface PresenceViewProps {
  authToken: string;
  onGoToProfile: () => void;
}

const NEW_PASTE = 'paste:new';
const KIND_NOTES: Record<PresenceSource['kind'], string> = {
  github: 'Eddie reads your public GitHub profile and repositories.',
  site: 'Eddie reads this page as a visitor would see it.',
  paste: 'Eddie can’t open this site, so paste your bio and a few recent posts.',
};

const labelClass = 'block text-xs font-semibold text-[#384444] dark:text-[#C5D2D2] mb-1';
const inputClass =
  'w-full rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-sm text-[#1C2424] dark:text-[#EDF2F2] placeholder:text-[#9AA6A6] dark:placeholder:text-[#5F6F6F] focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5] outline-none';
const primaryButton =
  'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] dark:hover:bg-[#166B67] text-[#FAF9F5] disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap';
const secondaryButton =
  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed';
const headingClass =
  'text-xs font-semibold uppercase tracking-wider text-[#617070] dark:text-[#8E9E9E]';
const textLink =
  'text-xs font-semibold text-[#0F5C5B] dark:text-[#4AD2C5] hover:underline cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed disabled:no-underline';
const mutedText = 'text-xs text-[#617070] dark:text-[#91A0A0]';

interface IssueActions {
  busyIssue: number | null;
  locked: boolean;
  errors: Record<number, string>;
  onFix: (index: number, regenerate: boolean) => void;
}

function FixDraft({ issue, index, actions }: { issue: PresenceIssue; index: number; actions: IssueActions }) {
  const [copied, setCopied] = useState(false);
  const draft = issue.draft!;
  const copy = async () => {
    const extras = draft.extras.length ? `\n\n${draft.extras.join(', ')}` : '';
    try {
      await navigator.clipboard.writeText(`${draft.suggestion}${extras}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="mt-2 border-l-2 border-[#0F5C5B] dark:border-[#4AD2C5] pl-3 space-y-1.5">
      <p className={mutedText}>Eddie’s suggestion{issue.draftKind ? ` (${issue.draftKind})` : ''}</p>
      <p className="whitespace-pre-line">{draft.suggestion}</p>
      {draft.extras.length > 0 && (
        <p className="flex flex-wrap gap-1.5">
          {draft.extras.map((extra) => (
            <span
              key={extra}
              className="rounded-full bg-[#E6F1EF] dark:bg-[#1A3331] px-2 py-0.5 text-xs text-[#0F5C5B] dark:text-[#4AD2C5]"
            >
              {extra}
            </span>
          ))}
        </p>
      )}
      {draft.tip && <p className={mutedText}>{draft.tip}</p>}
      {draft.notes.map((note) => (
        <p key={note} className="text-xs text-[#8A4B16] dark:text-[#E3944E]">
          {note}
        </p>
      ))}
      <div className="flex gap-4">
        <button type="button" onClick={() => void copy()} className={textLink}>
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button
          type="button"
          disabled={actions.locked}
          onClick={() => actions.onFix(index, true)}
          className={textLink}
        >
          {actions.busyIssue === index ? 'Writing…' : 'Try again'}
        </button>
      </div>
    </div>
  );
}

function IssueList({ issues, actions }: { issues: PresenceIssue[]; actions: IssueActions }) {
  if (issues.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h4 className={headingClass}>Missing or weak</h4>
      <ul className="space-y-3 pl-5 list-disc">
        {issues.map((issue, index) => (
          <li key={`${index}-${issue.problem}`}>
            <span>{issue.problem}</span>
            {issue.canDraft && !issue.draft && (
              <>
                {' '}
                <button
                  type="button"
                  aria-label={`Fix: ${issue.problem}`}
                  disabled={actions.locked}
                  onClick={() => actions.onFix(index, false)}
                  className={textLink}
                >
                  {actions.busyIssue === index ? (
                    <span className="inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> Writing…
                    </span>
                  ) : (
                    'Fix'
                  )}
                </button>
              </>
            )}
            {issue.quickFix && (
              <p className={mutedText}>
                <span className="font-semibold">Quick fix:</span> {issue.quickFix}
              </p>
            )}
            {issue.draft && <FixDraft issue={issue} index={index} actions={actions} />}
            {actions.errors[index] && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {actions.errors[index]}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function List({ title, items, ordered = false }: { title: string; items: string[]; ordered?: boolean }) {
  if (items.length === 0) return null;
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <div className="space-y-1.5">
      <h4 className={headingClass}>{title}</h4>
      <Tag className={`space-y-1 pl-5 ${ordered ? 'list-decimal' : 'list-disc'}`}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </Tag>
    </div>
  );
}

function ReviewText({ review, actions }: { review: PresenceReview; actions: IssueActions }) {
  return (
    <div className="space-y-4 text-sm leading-relaxed text-[#2B3636] dark:text-[#D5DFDF]">
      {review.notes.length > 0 && (
        <div className="rounded-xl border border-[#E8C9A6] dark:border-[#5A4126] bg-[#FBF3EA] dark:bg-[#231B12] p-3 text-xs text-[#5C3B1E] dark:text-[#E8CDB0]">
          <p className="inline-flex items-center gap-1.5 font-semibold text-[#8A4B16] dark:text-[#E3944E]">
            <AlertTriangle className="w-3.5 h-3.5" /> Worth checking
          </p>
          {review.notes.map((note) => (
            <p key={note} className="mt-1">
              {note}
            </p>
          ))}
        </div>
      )}
      <p>{review.summary}</p>
      <List title="What matches your profile" items={review.matches} />
      <IssueList issues={review.issues} actions={actions} />
      <List title="Missing or weak" items={review.gaps} />
      <List title="Fixes, most useful first" items={review.fixes} ordered />
      {review.facts.length > 0 && (
        <details className="text-xs text-[#4B5858] dark:text-[#A3B1B1]">
          <summary className="cursor-pointer font-semibold">What Eddie looked at</summary>
          <ul className="mt-2 space-y-1 list-disc pl-5">
            {review.facts.map((fact) => (
              <li key={fact} className="break-words">
                {fact}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export const PresenceView: React.FC<PresenceViewProps> = ({ authToken, onGoToProfile }) => {
  const formId = useId();
  const [sources, setSources] = useState<PresenceSource[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const [newLabel, setNewLabel] = useState('');
  const [busyFix, setBusyFix] = useState<{ key: string; issue: number } | null>(null);
  const [fixErrors, setFixErrors] = useState<Record<string, Record<number, string>>>({});

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setSources((await loadPresence(authToken)).sources);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Eddie couldn’t load Presence Check.');
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const setError = (key: string, message: string) =>
    setErrors((current) => ({ ...current, [key]: message }));

  const runCheck = async (key: string, text?: string, label?: string) => {
    if (text !== undefined && wordCount(text) < 5) {
      setError(key, 'Paste a little more: your bio and a few recent posts.');
      return;
    }
    if (key === NEW_PASTE && !label?.trim()) {
      setError(key, 'Say where the text comes from, for example Instagram.');
      return;
    }
    setBusyKey(key);
    setError(key, '');
    try {
      const checked = await checkPresence(authToken, { key, label, text });
      setSources((current) => {
        const list = current ?? [];
        return list.some((source) => source.key === checked.key)
          ? list.map((source) => (source.key === checked.key ? checked : source))
          : [...list, checked];
      });
      setEditing((current) => ({ ...current, [key]: false, [checked.key]: false }));
      if (key === NEW_PASTE) {
        setNewLabel('');
        setDrafts((current) => ({ ...current, [NEW_PASTE]: '' }));
      }
    } catch (error) {
      setError(key, error instanceof Error ? error.message : 'Eddie couldn’t check this.');
    } finally {
      setBusyKey(null);
    }
  };

  const runFix = async (key: string, issue: number, regenerate: boolean) => {
    if (regenerate && !window.confirm('Write this again? It replaces the suggestion and uses one Gemini call.'))
      return;
    setBusyFix({ key, issue });
    setFixErrors((current) => ({ ...current, [key]: { ...current[key], [issue]: '' } }));
    try {
      const fixed = await fixPresenceIssue(authToken, key, issue, regenerate);
      setSources((current) =>
        (current ?? []).map((source) => (source.key === fixed.key ? fixed : source))
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Eddie couldn’t write this fix.';
      setFixErrors((current) => ({ ...current, [key]: { ...current[key], [issue]: message } }));
    } finally {
      setBusyFix(null);
    }
  };

  if (!sources) {
    return (
      <div className="max-w-[980px] mx-auto px-4 sm:px-8 py-12 text-sm text-[#617070] dark:text-[#91A0A0]">
        {loadError ? (
          <div className="space-y-3">
            <p role="alert" className="text-red-600 dark:text-red-400">
              {loadError}
            </p>
            <button type="button" onClick={() => void load()} className={secondaryButton}>
              Try again
            </button>
          </div>
        ) : (
          <p className="inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading Presence Check…
          </p>
        )}
      </div>
    );
  }

  const pasteBox = (key: string, label: string, initial: string) => {
    const value = drafts[key] ?? initial;
    return (
      <div className="space-y-2">
        <label htmlFor={`${formId}-${key}`} className={labelClass}>
          Your {label} bio and a few recent posts
        </label>
        <textarea
          id={`${formId}-${key}`}
          rows={6}
          maxLength={6000}
          value={value}
          onChange={(event) => setDrafts((current) => ({ ...current, [key]: event.target.value }))}
          placeholder="Copy the text from your profile and paste it here."
          className={`${inputClass} leading-relaxed`}
        />
      </div>
    );
  };

  const renderCard = (source: PresenceSource) => {
    const busy = busyKey === source.key;
    const pasteOpen = source.kind === 'paste' && (editing[source.key] || !source.pastedText);
    return (
      <article
        key={source.key}
        aria-label={source.label}
        className="rounded-2xl bg-white dark:bg-[#151E1E] border border-[#E4E0D5] dark:border-[#243030] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h3 className="font-display text-lg font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
              {source.label}
            </h3>
            {source.target && (
              <a
                href={source.target}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-[#0F5C5B] dark:text-[#4AD2C5] hover:underline break-all"
              >
                {source.target}
                <ArrowUpRight className="w-3 h-3 shrink-0" />
              </a>
            )}
            <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
              {source.checkedAt
                ? `Checked ${new Date(source.checkedAt * 1000).toLocaleString()}`
                : KIND_NOTES[source.kind]}
              {!source.inProfile && ' · No longer linked in your Master Profile'}
            </p>
          </div>
          {!pasteOpen && (
            <div className="flex flex-wrap gap-2">
              {source.kind === 'paste' && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => setEditing((current) => ({ ...current, [source.key]: true }))}
                  className={secondaryButton}
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit text
                </button>
              )}
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void runCheck(source.key)}
                className={primaryButton}
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
                {busy ? 'Checking…' : source.review ? 'Check again' : 'Check'}
              </button>
            </div>
          )}
        </div>

        {source.kind === 'paste' && !pasteOpen && (
          <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
            Eddie reviews the text you pasted ({wordCount(source.pastedText)} words).
          </p>
        )}

        {pasteOpen && (
          <div className="space-y-3">
            {pasteBox(source.key, source.label, source.pastedText)}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void runCheck(source.key, drafts[source.key] ?? source.pastedText)}
                className={primaryButton}
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
                {busy ? 'Checking…' : 'Check this text'}
              </button>
              {source.pastedText && (
                <button
                  type="button"
                  onClick={() => setEditing((current) => ({ ...current, [source.key]: false }))}
                  className={secondaryButton}
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        {errors[source.key] && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {errors[source.key]}
          </p>
        )}

        {source.review && (
          <ReviewText
            review={source.review}
            actions={{
              busyIssue: busyFix?.key === source.key ? busyFix.issue : null,
              locked: busyKey !== null || busyFix !== null,
              errors: fixErrors[source.key] ?? {},
              onFix: (issue, regenerate) => void runFix(source.key, issue, regenerate),
            }}
          />
        )}
      </article>
    );
  };

  const busyNew = busyKey === NEW_PASTE;
  return (
    <div className="max-w-[980px] mx-auto px-4 sm:px-8 py-8 space-y-6">
      <div className="pb-5 border-b border-[#E4E0D5] dark:border-[#243030] space-y-1">
        <h2 className="font-display text-2xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
          Your public profiles
        </h2>
        <p className="text-sm text-[#5A6767] dark:text-[#98A7A7]">
          Eddie compares each profile with your Master Profile and tells you honestly what to fix.
          He only looks when you tap Check. The links come from your{' '}
          <button
            type="button"
            onClick={onGoToProfile}
            className="font-medium text-[#0F5C5B] dark:text-[#4AD2C5] underline cursor-pointer"
          >
            Master Profile
          </button>
          .
        </p>
      </div>

      {sources.length === 0 && (
        <p className="text-sm text-[#617070] dark:text-[#91A0A0]">
          Your Master Profile has no GitHub, portfolio or other links yet. Add them there, or paste
          a profile below.
        </p>
      )}

      {sources.map(renderCard)}

      <article
        aria-label="Another profile"
        className="rounded-2xl border border-dashed border-[#D4CFC2] dark:border-[#2D3C3C] p-5 sm:p-6 space-y-3"
      >
        <div>
          <h3 className="font-display text-lg font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
            Another profile
          </h3>
          <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
            For a site Eddie can’t open, paste the text yourself.
          </p>
        </div>
        <div>
          <label htmlFor={`${formId}-new-label`} className={labelClass}>
            Where is it from?
          </label>
          <input
            id={`${formId}-new-label`}
            type="text"
            maxLength={60}
            value={newLabel}
            onChange={(event) => setNewLabel(event.target.value)}
            placeholder="e.g. Instagram"
            className={inputClass}
          />
        </div>
        {pasteBox(NEW_PASTE, 'profile', '')}
        <button
          type="button"
          disabled={busyKey !== null}
          onClick={() => void runCheck(NEW_PASTE, drafts[NEW_PASTE] ?? '', newLabel)}
          className={primaryButton}
        >
          {busyNew ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
          {busyNew ? 'Checking…' : 'Check this text'}
        </button>
        {errors[NEW_PASTE] && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {errors[NEW_PASTE]}
          </p>
        )}
      </article>
    </div>
  );
};
