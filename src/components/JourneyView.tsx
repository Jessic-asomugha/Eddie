import React, { useCallback, useEffect, useId, useState } from 'react';
import { AlertTriangle, Loader2, Pencil, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import {
  deleteJourneyNote,
  loadJourney,
  refreshJourneyGithub,
  saveJourneyNote,
  setCheckInFrequency,
  suggestNextSteps,
} from '../services/backendApi';
import { CheckInFrequency, Journey, JourneyNote, JourneyNoteInput, MasterProfile } from '../types/eddie';
import { CheckInPrompt } from './CheckInPrompt';

interface JourneyViewProps {
  authToken: string;
  profile: MasterProfile;
  onGoToProfile: () => void;
}

const FREQUENCIES: { value: CheckInFrequency; label: string }[] = [
  { value: 'day', label: 'End of day' },
  { value: 'week', label: 'End of week' },
  { value: 'two-weeks', label: 'Every two weeks' },
  { value: 'off', label: 'Off' },
];

const labelClass = 'block text-xs font-semibold text-[#384444] dark:text-[#C5D2D2] mb-1';
const inputClass =
  'w-full rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-sm text-[#1C2424] dark:text-[#EDF2F2] placeholder:text-[#9AA6A6] dark:placeholder:text-[#5F6F6F] focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5] outline-none';
const primaryButton =
  'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] dark:hover:bg-[#166B67] text-[#FAF9F5] disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap';
const secondaryButton =
  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed';
const linkButton =
  'inline-flex items-center gap-1 text-xs font-medium text-[#4B5858] dark:text-[#A3B1B1] hover:text-[#1C2424] dark:hover:text-[#EDF2F2] cursor-pointer';
const cardClass =
  'rounded-2xl bg-white dark:bg-[#151E1E] border border-[#E4E0D5] dark:border-[#243030] p-5 sm:p-6 space-y-4';
const headingClass =
  'text-xs font-semibold uppercase tracking-wider text-[#617070] dark:text-[#8E9E9E]';
const bodyText = 'text-sm leading-relaxed text-[#2B3636] dark:text-[#D5DFDF]';

function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function shortDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function SectionTitle({ step, title, text }: { step: string; title: string; text: string }) {
  return (
    <div className="space-y-1">
      <p className={headingClass}>{step}</p>
      <h2 className="font-display text-xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">{title}</h2>
      <p className="text-sm text-[#5A6767] dark:text-[#98A7A7]">{text}</p>
    </div>
  );
}

function NoteForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial: JourneyNoteInput;
  busy: boolean;
  onSave: (note: JourneyNoteInput) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(initial);
  const [missing, setMissing] = useState('');
  const save = () => {
    if (!draft.date) return setMissing('Pick a date.');
    if (!draft.text.trim()) return setMissing('Write a few words about what you did.');
    setMissing('');
    onSave({ date: draft.date, text: draft.text.trim(), tag: draft.tag.trim() });
  };
  return (
    <div className="rounded-xl border border-[#E4E0D5] dark:border-[#243030] p-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <div>
          <label htmlFor={`${id}-date`} className={labelClass}>
            Date
          </label>
          <input
            id={`${id}-date`}
            type="date"
            value={draft.date}
            onChange={(event) => setDraft({ ...draft, date: event.target.value })}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`${id}-tag`} className={labelClass}>
            Tag (optional)
          </label>
          <input
            id={`${id}-tag`}
            type="text"
            maxLength={40}
            value={draft.tag}
            onChange={(event) => setDraft({ ...draft, tag: event.target.value })}
            placeholder="e.g. learning, applied, project"
            className={inputClass}
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-text`} className={labelClass}>
          What did you do?
        </label>
        <textarea
          id={`${id}-text`}
          rows={3}
          maxLength={1000}
          value={draft.text}
          onChange={(event) => setDraft({ ...draft, text: event.target.value })}
          placeholder="e.g. Applied to two frontend roles and finished the React course"
          className={inputClass}
        />
      </div>
      {missing && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {missing}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={save} className={primaryButton}>
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Save note
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={secondaryButton}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export const JourneyView: React.FC<JourneyViewProps> = ({ authToken, profile, onGoToProfile }) => {
  const [journey, setJourney] = useState<Journey | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<number | 'new' | null>(null);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setJourney(await loadJourney(authToken));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Eddie couldn’t load your journey.');
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key);
    setErrors((current) => ({ ...current, [key]: '' }));
    try {
      await task();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Something went wrong.';
      setErrors((current) => ({ ...current, [key]: message }));
    } finally {
      setBusy(null);
    }
  };

  const errorText = (key: string) =>
    errors[key] ? (
      <p role="alert" className="text-xs text-red-600 dark:text-red-400">
        {errors[key]}
      </p>
    ) : null;

  if (!journey) {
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
            <Loader2 className="w-4 h-4 animate-spin" /> Loading your journey…
          </p>
        )}
      </div>
    );
  }

  const update = (changes: Partial<Journey>) =>
    setJourney((current) => (current ? { ...current, ...changes } : current));

  const saveNote = (note: JourneyNoteInput, id?: number) =>
    run('notes', async () => {
      update(await saveJourneyNote(authToken, note, id));
      setEditing(null);
    });

  const removeNote = (note: JourneyNote) => {
    if (!window.confirm('Remove this note?')) return;
    void run('notes', async () => update(await deleteJourneyNote(authToken, note.id)));
  };

  const { basics, onlinePresence, direction } = profile;
  const hasDirection = Boolean(direction.learning.trim() || direction.aspirations.trim());
  const trail = [
    ...journey.notes.map((note) => ({ key: `n${note.id}`, sort: note.date, note })),
    ...journey.records.map((record, index) => ({
      key: `r${index}`,
      sort: new Date(record.at * 1000).toISOString().slice(0, 10),
      record,
    })),
  ].sort((a, b) => (a.sort < b.sort ? 1 : a.sort > b.sort ? -1 : 0));

  return (
    <div className="max-w-[980px] mx-auto px-4 sm:px-8 py-8 space-y-8">
      <CheckInPrompt key={journey.checkIn.nextAt ?? 'off'} authToken={authToken} onAnswered={() => void load()} />

      <section aria-label="Where you've been" className={cardClass}>
        <SectionTitle
          step="Part 1"
          title="Where you've been"
          text="From your Master Profile, plus a GitHub snapshot when you refresh it."
        />
        <div className={`${bodyText} space-y-3`}>
          {basics.workExperience.length > 0 && (
            <div>
              <h3 className={headingClass}>Work</h3>
              <ul className="mt-1 space-y-1">
                {basics.workExperience.map((job) => (
                  <li key={job.id}>
                    <span className="font-semibold">{job.role}</span> at {job.company}
                    {(job.startDate || job.endDate) && (
                      <span className="text-[#617070] dark:text-[#91A0A0]">
                        {' '}
                        · {[job.startDate, job.endDate || 'now'].filter(Boolean).join(' – ')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {onlinePresence.projects.length > 0 && (
            <div>
              <h3 className={headingClass}>Projects</h3>
              <ul className="mt-1 space-y-1">
                {onlinePresence.projects.map((project) => (
                  <li key={project.id}>
                    <span className="font-semibold">{project.name}</span>
                    {project.summary && `: ${project.summary}`}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {basics.education.length > 0 && (
            <div>
              <h3 className={headingClass}>Education</h3>
              <ul className="mt-1 space-y-1">
                {basics.education.map((item) => (
                  <li key={item.id}>
                    <span className="font-semibold">{item.degree}</span>, {item.institution}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {basics.workExperience.length + onlinePresence.projects.length + basics.education.length ===
            0 && (
            <p>
              Your Master Profile has no work, projects or education yet.{' '}
              <button type="button" onClick={onGoToProfile} className="underline cursor-pointer">
                Add them there
              </button>
              .
            </p>
          )}
        </div>

        <div className="rounded-xl bg-[#F7F5EF] dark:bg-[#111A1A] p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingClass}>GitHub snapshot</h3>
            <button
              type="button"
              disabled={busy !== null || !onlinePresence.github.trim()}
              onClick={() =>
                void run('github', async () =>
                  update({ github: await refreshJourneyGithub(authToken) })
                )
              }
              className={secondaryButton}
            >
              {busy === 'github' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {journey.github ? 'Refresh' : 'Take a snapshot'}
            </button>
          </div>
          {!onlinePresence.github.trim() && (
            <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
              Add your GitHub link to your Master Profile to take a snapshot.
            </p>
          )}
          {journey.github ? (
            <>
              <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
                @{journey.github.username}, taken {shortDate(journey.github.checkedAt)}
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-xs text-[#2B3636] dark:text-[#D5DFDF]">
                {journey.github.facts.map((fact) => (
                  <li key={fact} className="break-words">
                    {fact}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            onlinePresence.github.trim() && (
              <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
                No snapshot yet. Eddie only looks when you tap.
              </p>
            )
          )}
          {errorText('github')}
        </div>
      </section>

      <section aria-label="What you've done about it" className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionTitle
            step="Part 2"
            title="What you've done about it"
            text="Your own notes, and what Eddie has recorded doing for you."
          />
          {editing !== 'new' && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => setEditing('new')}
              className={primaryButton}
            >
              <Plus className="w-3.5 h-3.5" /> Add a note
            </button>
          )}
        </div>
        {editing === 'new' && (
          <NoteForm
            initial={{ date: today(), text: '', tag: '' }}
            busy={busy === 'notes'}
            onSave={(note) => void saveNote(note)}
            onCancel={() => setEditing(null)}
          />
        )}
        {errorText('notes')}
        {trail.length === 0 ? (
          <p className="text-sm text-[#617070] dark:text-[#91A0A0]">
            Nothing here yet. Add a note, or run a search and Eddie will record it.
          </p>
        ) : (
          <ol className="space-y-3">
            {trail.map((item) =>
              'note' in item && item.note ? (
                <li key={item.key} aria-label="Your note">
                  {editing === item.note.id ? (
                    <NoteForm
                      initial={{ date: item.note.date, text: item.note.text, tag: item.note.tag }}
                      busy={busy === 'notes'}
                      onSave={(note) => void saveNote(note, item.note.id)}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className={bodyText}>
                        <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
                          {item.note.date}
                          {item.note.tag && (
                            <span className="ml-2 rounded-full bg-[#E6F1EF] dark:bg-[#1A3331] px-2 py-0.5 text-[#0F5C5B] dark:text-[#4AD2C5]">
                              {item.note.tag}
                            </span>
                          )}
                        </p>
                        <p className="whitespace-pre-line">{item.note.text}</p>
                      </div>
                      <div className="flex gap-3 shrink-0">
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => setEditing(item.note.id)}
                          className={linkButton}
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => removeNote(item.note)}
                          className={linkButton}
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ) : (
                'record' in item &&
                item.record && (
                  <li key={item.key} className="text-sm text-[#4B5858] dark:text-[#A3B1B1]">
                    <span className="text-xs text-[#617070] dark:text-[#91A0A0]">
                      {shortDate(item.record.at)} · Eddie
                    </span>
                    <p>{item.record.text}</p>
                  </li>
                )
              )
            )}
          </ol>
        )}
      </section>

      <section aria-label="Where you're headed" className={cardClass}>
        <SectionTitle
          step="Part 3"
          title="Where you're headed"
          text="From the Direction section of your Master Profile."
        />
        {hasDirection ? (
          <dl className={`${bodyText} space-y-2`}>
            {direction.learning.trim() && (
              <div>
                <dt className={headingClass}>Learning</dt>
                <dd className="whitespace-pre-line">{direction.learning}</dd>
              </div>
            )}
            {direction.aspirations.trim() && (
              <div>
                <dt className={headingClass}>Aspirations</dt>
                <dd className="whitespace-pre-line">{direction.aspirations}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-sm text-[#617070] dark:text-[#91A0A0]">
            You haven't written where you're headed yet.{' '}
            <button type="button" onClick={onGoToProfile} className="underline cursor-pointer">
              Add it in your Master Profile
            </button>{' '}
            to get next steps.
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null || !hasDirection}
            onClick={() => {
              if (journey.roadmap && !window.confirm('Replace these next steps? This uses one Gemini call.'))
                return;
              void run('roadmap', async () =>
                update({ roadmap: await suggestNextSteps(authToken, Boolean(journey.roadmap)) })
              );
            }}
            className={primaryButton}
          >
            {busy === 'roadmap' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {journey.roadmap ? 'Regenerate next steps' : 'Suggest next steps'}
          </button>
        </div>
        {errorText('roadmap')}

        {journey.roadmap && (
          <div className={`${bodyText} space-y-3`}>
            {journey.roadmap.notes.length > 0 && (
              <div className="rounded-xl border border-[#E8C9A6] dark:border-[#5A4126] bg-[#FBF3EA] dark:bg-[#231B12] p-3 text-xs text-[#5C3B1E] dark:text-[#E8CDB0]">
                <p className="inline-flex items-center gap-1.5 font-semibold text-[#8A4B16] dark:text-[#E3944E]">
                  <AlertTriangle className="w-3.5 h-3.5" /> Worth checking
                </p>
                {journey.roadmap.notes.map((note) => (
                  <p key={note} className="mt-1">
                    {note}
                  </p>
                ))}
              </div>
            )}
            <p>{journey.roadmap.summary}</p>
            <ol className="list-decimal pl-5 space-y-2">
              {journey.roadmap.steps.map((step) => (
                <li key={step.title}>
                  <span className="font-semibold">{step.title}.</span> {step.why}
                  {step.basedOn && (
                    <span className="block text-xs text-[#617070] dark:text-[#91A0A0]">
                      Builds on: {step.basedOn}
                    </span>
                  )}
                </li>
              ))}
            </ol>
            <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
              Suggested {shortDate(journey.roadmap.generatedAt)}
            </p>
          </div>
        )}
      </section>

      <section aria-label="Check-ins" className={cardClass}>
        <SectionTitle
          step="Check-ins"
          title="How often should Eddie ask?"
          text="Eddie asks for a quick update the next time you open the app after that point. No emails or notifications."
        />
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Check-in frequency</legend>
          {FREQUENCIES.map((option) => (
            <label
              key={option.value}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer ${
                journey.checkIn.frequency === option.value
                  ? 'border-[#0F5C5B] dark:border-[#4AD2C5] bg-[#E6F1EF] dark:bg-[#1A3331]'
                  : 'border-[#D4CFC2] dark:border-[#2D3C3C]'
              }`}
            >
              <input
                type="radio"
                name="check-in-frequency"
                value={option.value}
                checked={journey.checkIn.frequency === option.value}
                disabled={busy !== null}
                onChange={() =>
                  void run('check-in', async () =>
                    update({ checkIn: await setCheckInFrequency(authToken, option.value) })
                  )
                }
              />
              {option.label}
            </label>
          ))}
        </fieldset>
        {journey.checkIn.nextAt && (
          <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
            Next check-in: {new Date(journey.checkIn.nextAt * 1000).toLocaleString()}
          </p>
        )}
        {errorText('check-in')}
      </section>
    </div>
  );
};
