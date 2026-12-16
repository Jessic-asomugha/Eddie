import React, { useRef, useState } from 'react';
import {
  FileUp,
  Check,
  ArrowRight,
  ArrowLeft,
  Loader2,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { CvParseDiff, MasterProfile, ProfileThemeId } from '../types/eddie';
import {
  formatPeriod,
  EducationSection,
  ExperienceSection,
  LinksSection,
  ProjectsSection,
  SkillsPicker,
  StoriesSection,
} from './profile/ProfileSections';
import { getEddieReaction } from '../services/profileReactions';
import { parseCv } from '../services/backendApi';

interface MasterProfileViewProps {
  profile: MasterProfile;
  onChangeProfile: (updated: MasterProfile) => void;
  onGoToPreferences: () => void;
  authToken: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMasterProfile(value: unknown): value is MasterProfile {
  if (!isRecord(value)) return false;
  const basics = value.basics;
  const onlinePresence = value.onlinePresence;
  const direction = value.direction;
  const personal = value.personal;
  return (
    typeof value.fullName === 'string' &&
    typeof value.headline === 'string' &&
    typeof value.location === 'string' &&
    typeof value.email === 'string' &&
    typeof value.avatarUrl === 'string' &&
    isRecord(basics) &&
    Array.isArray(basics.education) &&
    Array.isArray(basics.workExperience) &&
    Array.isArray(basics.skills) &&
    isRecord(onlinePresence) &&
    Array.isArray(onlinePresence.otherLinks) &&
    Array.isArray(onlinePresence.projects) &&
    isRecord(direction) &&
    isRecord(personal) &&
    Array.isArray(personal.stories)
  );
}

const THEMES: {
  id: ProfileThemeId;
  step: string;
  label: string;
  prompt: string;
}[] = [
  {
    id: 'basics',
    step: '01',
    label: 'Basics',
    prompt:
      'Start with the grounded facts—your bio, where you studied, where you worked, and the tools you actually use.',
  },
  {
    id: 'online-presence',
    step: '02',
    label: 'Online presence & proof',
    prompt:
      'Give hiring teams real places to look. A couple of shipped projects and a working GitHub mean more than buzzwords.',
  },
  {
    id: 'direction',
    step: '03',
    label: "Where you're headed",
    prompt:
      "Tell Eddie what you're actively learning and the kind of work you want to grow into next.",
  },
  {
    id: 'personal',
    step: '04',
    label: 'You',
    prompt:
      'A few true stories and a note on how you naturally write—this keeps every cover letter sounding like a human.',
  },
];

export const MasterProfileView: React.FC<MasterProfileViewProps> = ({
  profile,
  onChangeProfile,
  onGoToPreferences,
  authToken,
}) => {
  const [activeTheme, setActiveTheme] = useState<ProfileThemeId>('basics');
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [cvDiff, setCvDiff] = useState<CvParseDiff | null>(null);
  const [reviewDraft, setReviewDraft] = useState<MasterProfile | null>(null);
  const [reviewJson, setReviewJson] = useState('');
  const [reviewJsonError, setReviewJsonError] = useState('');
  const [isParsingCv, setIsParsingCv] = useState(false);
  const [cvError, setCvError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentThemeIndex = THEMES.findIndex((t) => t.id === activeTheme);
  const currentThemeMeta = THEMES[currentThemeIndex];
  const reaction = getEddieReaction(activeTheme, profile);

  const updateReviewDraft = (updated: MasterProfile) => {
    setReviewDraft(updated);
    setReviewJson(JSON.stringify(updated, null, 2));
    setReviewJsonError('');
  };

  const handleCvFileChosen = async (file: File) => {
    const isPdf =
      file.name.toLowerCase().endsWith('.pdf') ||
      file.type === 'application/pdf';
    if (!isPdf) {
      setCvError('Please choose a PDF file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCvError('Please choose a PDF smaller than 5 MB.');
      return;
    }

    setCvError('');
    setIsParsingCv(true);
    try {
      const result = await parseCv(authToken, file);
      setCvDiff(result);
      setReviewDraft(result.proposedProfile);
      setReviewJson(JSON.stringify(result.proposedProfile, null, 2));
      setReviewJsonError('');
    } catch (error) {
      setCvError(
        error instanceof Error
          ? error.message
          : 'Eddie couldn’t read this CV. Please try another PDF.'
      );
    } finally {
      setIsParsingCv(false);
    }
  };

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void handleCvFileChosen(file);
    event.target.value = '';
  };

  const handleReviewJsonChange = (value: string) => {
    setReviewJson(value);
    try {
      const parsed: unknown = JSON.parse(value);
      if (!isMasterProfile(parsed)) {
        throw new Error('The profile structure is incomplete.');
      }
      setReviewDraft(parsed);
      setReviewJsonError('');
    } catch {
      setReviewJsonError(
        'The JSON is not valid or is missing required profile sections.'
      );
    }
  };

  const handleApplyReviewDraft = () => {
    if (reviewJsonError) return;
    if (reviewDraft) {
      onChangeProfile(reviewDraft);
    }
    setCvDiff(null);
    setReviewDraft(null);
    setReviewJson('');
    setReviewJsonError('');
    setShowUploadPanel(false);
  };

  const handleCancelReview = () => {
    setCvDiff(null);
    setReviewDraft(null);
    setReviewJson('');
    setReviewJsonError('');
  };

  const setBasics = (patch: Partial<MasterProfile['basics']>) =>
    onChangeProfile({ ...profile, basics: { ...profile.basics, ...patch } });

  const setOnlinePresence = (patch: Partial<MasterProfile['onlinePresence']>) =>
    onChangeProfile({
      ...profile,
      onlinePresence: { ...profile.onlinePresence, ...patch },
    });

  // Review & Correct Screen after uploading CV PDF
  if (cvDiff && reviewDraft) {
    return (
      <div className="max-w-[1120px] mx-auto px-4 sm:px-8 py-8">
        <div className="pb-6 border-b border-[#E4E0D5] dark:border-[#243030] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#0F5C5B] dark:text-[#4AD2C5] mb-1">
              CV import review · {cvDiff.fileName}
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
              Check what Eddie sorted into your profile
            </h2>
            <p className="text-sm text-[#5A6767] dark:text-[#9AA8A8] mt-1">
              Edit anything that looks slightly off before saving it to your Master Profile.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleCancelReview}
              className="px-4 py-2 rounded-xl text-sm font-medium border border-[#D8D3C6] dark:border-[#2E3C3C] text-[#4B5858] dark:text-[#A3B1B1] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] transition-colors whitespace-nowrap"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleApplyReviewDraft}
              disabled={Boolean(reviewJsonError)}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] dark:hover:bg-[#166B67] text-[#FAF9F5] transition-colors whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
            >
              Confirm sorted profile
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-8">
          <div className="lg:col-span-4 space-y-4">
            <h3 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
              What Eddie detected
            </h3>
            <ul className="space-y-3 text-sm text-[#4B5858] dark:text-[#A9B7B7]">
              {cvDiff.notes.map((note, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#0F5C5B] dark:text-[#4AD2C5] shrink-0 mt-0.5" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-8 space-y-8">
            {/* Bio review */}
            <div className="pb-6 border-b border-[#E4E0D5] dark:border-[#243030]">
              <label className="block text-xs font-semibold text-[#5A6767] dark:text-[#96A5A5] mb-2">
                01. Basics · Bio sorted from CV header
              </label>
              <textarea
                rows={3}
                value={reviewDraft.basics.bio}
                onChange={(e) =>
                  updateReviewDraft({
                    ...reviewDraft,
                    basics: { ...reviewDraft.basics, bio: e.target.value },
                  })
                }
                className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2B3939] px-3.5 py-2.5 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5] outline-none"
              />
            </div>

            {/* Skills review */}
            <div className="pb-6 border-b border-[#E4E0D5] dark:border-[#243030]">
              <label className="block text-xs font-semibold text-[#5A6767] dark:text-[#96A5A5] mb-2">
                01. Basics · Extracted skills (comma-separated)
              </label>
              <input
                type="text"
                value={reviewDraft.basics.skills.join(', ')}
                onChange={(e) =>
                  updateReviewDraft({
                    ...reviewDraft,
                    basics: {
                      ...reviewDraft.basics,
                      skills: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                  })
                }
                className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2B3939] px-3.5 py-2.5 text-sm text-[#1C2424] dark:text-[#EDF2F2] focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5] outline-none"
              />
            </div>

            <div className="pb-6 border-b border-[#E4E0D5] dark:border-[#243030] space-y-4">
              <p className="text-xs font-semibold text-[#5A6767] dark:text-[#96A5A5]">
                What will be in your profile after you confirm
              </p>
              {(
                [
                  [
                    'Work experience',
                    reviewDraft.basics.workExperience.map((item) => ({
                      id: item.id,
                      title: item.role,
                      meta: [item.company, formatPeriod(item.startDate, item.endDate)]
                        .filter(Boolean)
                        .join(' · '),
                    })),
                  ],
                  [
                    'Education',
                    reviewDraft.basics.education.map((item) => ({
                      id: item.id,
                      title: item.degree,
                      meta: [item.institution, formatPeriod(item.startDate, item.endDate)]
                        .filter(Boolean)
                        .join(' · '),
                    })),
                  ],
                  [
                    'Projects',
                    reviewDraft.onlinePresence.projects.map((item) => ({
                      id: item.id,
                      title: item.name,
                      meta: [item.stack, formatPeriod(item.startDate, item.endDate)]
                        .filter(Boolean)
                        .join(' · '),
                    })),
                  ],
                ] as const
              ).map(([heading, entries]) => (
                <div key={heading}>
                  <p className="text-xs font-medium text-[#1C2424] dark:text-[#EDF2F2]">
                    {heading}
                  </p>
                  {entries.length === 0 ? (
                    <p className="text-xs italic text-[#7A8888] dark:text-[#7D8E8E]">None</p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {entries.map((entry) => (
                        <li key={entry.id} className="text-xs">
                          <span className="font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                            {entry.title || 'Untitled'}
                          </span>
                          {entry.meta && (
                            <span className="text-[#617070] dark:text-[#91A0A0]">
                              {' '}
                              · {entry.meta}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              <p className="text-[11px] text-[#6B7979] dark:text-[#869797]">
                After confirming you can edit any entry from its section, or correct it in the
                JSON below first.
              </p>
            </div>

            {/* Links & learning review */}
            <div className="pb-6 border-b border-[#E4E0D5] dark:border-[#243030] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#5A6767] dark:text-[#96A5A5] mb-1.5">
                  02. Online presence · GitHub
                </label>
                <input
                  type="url"
                  value={reviewDraft.onlinePresence.github}
                  onChange={(e) =>
                    updateReviewDraft({
                      ...reviewDraft,
                      onlinePresence: {
                        ...reviewDraft.onlinePresence,
                        github: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2B3939] px-3.5 py-2 text-sm text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6767] dark:text-[#96A5A5] mb-1.5">
                  02. Online presence · Portfolio
                </label>
                <input
                  type="url"
                  value={reviewDraft.onlinePresence.portfolio}
                  onChange={(e) =>
                    updateReviewDraft({
                      ...reviewDraft,
                      onlinePresence: {
                        ...reviewDraft.onlinePresence,
                        portfolio: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2B3939] px-3.5 py-2 text-sm text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5A6767] dark:text-[#96A5A5] mb-2">
                03. Where you're headed · Currently learning
              </label>
              <textarea
                rows={2}
                value={reviewDraft.direction.learning}
                onChange={(e) =>
                  updateReviewDraft({
                    ...reviewDraft,
                    direction: {
                      ...reviewDraft.direction,
                      learning: e.target.value,
                    },
                  })
                }
                className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2B3939] px-3.5 py-2.5 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
              />
            </div>

            <div className="pt-6 border-t border-[#E4E0D5] dark:border-[#243030]">
              <label
                htmlFor="cv-review-json"
                className="block text-xs font-semibold text-[#5A6767] dark:text-[#96A5A5] mb-2"
              >
                Structured profile JSON · review and correct every section
              </label>
              <textarea
                id="cv-review-json"
                rows={18}
                value={reviewJson}
                onChange={(event) =>
                  handleReviewJsonChange(event.target.value)
                }
                spellCheck={false}
                className="w-full rounded-xl bg-[#101616] dark:bg-[#0B1010] border border-[#2A3838] px-4 py-3 font-mono text-xs leading-relaxed text-[#DCE6E6] outline-none"
              />
              {reviewJsonError && (
                <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
                  {reviewJsonError}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-7">
      {/* Top Identity Strip + CV Import Trigger */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 pb-6 border-b border-[#E4E0D5] dark:border-[#243030]">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl overflow-hidden shrink-0 bg-[#D9E5E4] dark:bg-[#1E2A2A] border border-[#DCD7C9] dark:border-[#2B3A3A]">
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.fullName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-full h-full flex items-center justify-center text-sm font-semibold text-[#0F5C5B] dark:text-[#4AD2C5]"
              >
                {profile.fullName
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join('')
                  .toUpperCase()}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#1C2424] dark:text-[#EDF2F2] truncate">
                {profile.fullName}
              </h2>
              <span className="text-sm text-[#0F5C5B] dark:text-[#4AD2C5] font-medium">
                {profile.headline}
              </span>
            </div>
            <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5">
              {[profile.location, profile.email].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowUploadPanel((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] bg-white dark:bg-[#172020] hover:bg-[#F3F1EA] dark:hover:bg-[#1E2A2A] text-[#1C2424] dark:text-[#EDF2F2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileUp className="w-4 h-4 text-[#0F5C5B] dark:text-[#4AD2C5]" />
            <span>{showUploadPanel ? 'Close CV import' : 'Upload old CV PDF'}</span>
          </button>
        </div>
      </div>

      {/* Expandable CV PDF Upload Step */}
      {showUploadPanel && (
        <div className="py-6 border-b border-[#E4E0D5] dark:border-[#243030]">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileInputChange}
            className="hidden"
          />

          {isParsingCv ? (
            <div className="flex items-center gap-3 py-4 text-sm text-[#0F5C5B] dark:text-[#4AD2C5]">
              <Loader2 className="w-5 h-5 animate-spin text-[#22D3EE]" />
              <span>Reading your PDF and sorting it into the four profile themes…</span>
            </div>
          ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#F3F1EA] dark:bg-[#161E1E] border border-dashed border-[#C7C1B2] dark:border-[#304040] p-5">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                Upload a text-readable CV PDF
              </p>
              <p className="text-xs text-[#5E6D6D] dark:text-[#91A0A0]">
                Eddie extracts the text, sorts it with Gemini, and lets you review every field
                before saving. Maximum 5 MB and 25 pages.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] text-[#FAF9F5] transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Choose PDF file</span>
            </button>
          </div>
          )}
          {cvError && (
            <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
              {cvError}
            </p>
          )}
        </div>
      )}

      {/* Horizontal Guided Theme Stepper */}
      <nav
        aria-label="Master Profile themes"
        className="py-5 border-b border-[#E4E0D5] dark:border-[#243030] flex flex-wrap items-center gap-2 sm:gap-3"
      >
        {THEMES.map((theme) => {
          const isActive = theme.id === activeTheme;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => setActiveTheme(theme.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#0F5C5B] text-[#FAF9F5] dark:bg-[#1B7F7A]'
                  : 'bg-[#EFECE3] dark:bg-[#172020] text-[#4B5858] dark:text-[#9EADAD] hover:text-[#1C2424] dark:hover:text-[#EDF2F2] hover:bg-[#E7E3D7] dark:hover:bg-[#1F2B2B]'
              }`}
            >
              <span
                className={`font-mono text-[11px] ${
                  isActive ? 'text-[#22D3EE]' : 'text-[#738282] dark:text-[#6D7E7E]'
                }`}
              >
                {theme.step}
              </span>
              <span>{theme.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Two-Column Guided Studio (Open editorial flow on left, Eddie's live reaction on right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-8">
        <div className="lg:col-span-8 space-y-9">
          {/* Theme Intro */}
          <div>
            <p className="text-xs font-medium text-[#C46D28] dark:text-[#E3944E] mb-1">
              Theme {currentThemeMeta.step} of 04
            </p>
            <h3 className="font-display text-2xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
              {currentThemeMeta.label}
            </h3>
            <p className="text-sm text-[#5A6767] dark:text-[#98A7A7] mt-1.5 max-w-2xl leading-relaxed">
              {currentThemeMeta.prompt}
            </p>
          </div>

          {/* THEME 1: BASICS */}
          {activeTheme === 'basics' && (
            <div className="space-y-9">
              {/* Bio */}
              <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030]">
                <label
                  htmlFor="profile-bio"
                  className="block font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]"
                >
                  Short bio
                </label>
                <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5 mb-3">
                  How would you describe what you build in three honest sentences?
                </p>
                <textarea
                  id="profile-bio"
                  rows={4}
                  value={profile.basics.bio}
                  onChange={(e) =>
                    onChangeProfile({
                      ...profile,
                      basics: { ...profile.basics, bio: e.target.value },
                    })
                  }
                  className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-4 py-3 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5] outline-none"
                />
              </section>

              <ExperienceSection
                items={profile.basics.workExperience}
                onChange={(workExperience) => setBasics({ workExperience })}
              />

              <EducationSection
                items={profile.basics.education}
                onChange={(education) => setBasics({ education })}
              />

              <SkillsPicker
                skills={profile.basics.skills}
                onChange={(skills) => setBasics({ skills })}
              />
            </div>
          )}

          {/* THEME 2: ONLINE PRESENCE & PROOF */}
          {activeTheme === 'online-presence' && (
            <div className="space-y-9">
              <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030] grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label
                    htmlFor="github-url"
                    className="block font-display text-sm font-semibold text-[#1C2424] dark:text-[#EDF2F2] mb-1.5"
                  >
                    GitHub
                  </label>
                  <input
                    id="github-url"
                    type="url"
                    value={profile.onlinePresence.github}
                    onChange={(e) =>
                      onChangeProfile({
                        ...profile,
                        onlinePresence: {
                          ...profile.onlinePresence,
                          github: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3.5 py-2.5 text-sm text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="portfolio-url"
                    className="block font-display text-sm font-semibold text-[#1C2424] dark:text-[#EDF2F2] mb-1.5"
                  >
                    Portfolio site
                  </label>
                  <input
                    id="portfolio-url"
                    type="url"
                    value={profile.onlinePresence.portfolio}
                    onChange={(e) =>
                      onChangeProfile({
                        ...profile,
                        onlinePresence: {
                          ...profile.onlinePresence,
                          portfolio: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3.5 py-2.5 text-sm text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                  />
                </div>
              </section>

              <LinksSection
                items={profile.onlinePresence.otherLinks}
                onChange={(otherLinks) => setOnlinePresence({ otherLinks })}
              />

              <ProjectsSection
                items={profile.onlinePresence.projects}
                onChange={(projects) => setOnlinePresence({ projects })}
              />
            </div>
          )}

          {/* THEME 3: WHERE YOU'RE HEADED */}
          {activeTheme === 'direction' && (
            <div className="space-y-8">
              <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030]">
                <label
                  htmlFor="learning-now"
                  className="block font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]"
                >
                  What I'm learning right now
                </label>
                <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5 mb-3">
                  For junior roles, honest curiosity carries weight. Tell Eddie what you are
                  practicing this quarter.
                </p>
                <textarea
                  id="learning-now"
                  rows={4}
                  value={profile.direction.learning}
                  onChange={(e) =>
                    onChangeProfile({
                      ...profile,
                      direction: { ...profile.direction, learning: e.target.value },
                    })
                  }
                  className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-4 py-3 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                />
              </section>

              <section>
                <label
                  htmlFor="aspirations"
                  className="block font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]"
                >
                  What I aspire to be
                </label>
                <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5 mb-3">
                  Where do you want your craft to go over the next 2–3 years?
                </p>
                <textarea
                  id="aspirations"
                  rows={4}
                  value={profile.direction.aspirations}
                  onChange={(e) =>
                    onChangeProfile({
                      ...profile,
                      direction: { ...profile.direction, aspirations: e.target.value },
                    })
                  }
                  className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-4 py-3 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                />
              </section>
            </div>
          )}

          {/* THEME 4: YOU */}
          {activeTheme === 'personal' && (
            <div className="space-y-9">
              <StoriesSection
                items={profile.personal.stories}
                onChange={(stories) =>
                  onChangeProfile({ ...profile, personal: { ...profile.personal, stories } })
                }
              />

              <section>
                <label
                  htmlFor="writing-voice"
                  className="block font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]"
                >
                  How I naturally write
                </label>
                <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5 mb-3">
                  Eddie uses this tone guide for every cover letter—never corporate boilerplate.
                </p>
                <textarea
                  id="writing-voice"
                  rows={3}
                  value={profile.personal.writingVoice}
                  onChange={(e) =>
                    onChangeProfile({
                      ...profile,
                      personal: { ...profile.personal, writingVoice: e.target.value },
                    })
                  }
                  className="w-full rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-4 py-3 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                />
              </section>
            </div>
          )}

          {/* Theme Footer Navigation */}
          <div className="pt-6 border-t border-[#E4E0D5] dark:border-[#243030] flex items-center justify-between gap-4">
            <button
              type="button"
              disabled={currentThemeIndex === 0}
              onClick={() => setActiveTheme(THEMES[currentThemeIndex - 1].id)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium border border-[#D8D3C6] dark:border-[#2E3C3C] text-[#4B5858] dark:text-[#A3B1B1] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Previous theme</span>
            </button>

            {currentThemeIndex < THEMES.length - 1 ? (
              <button
                type="button"
                onClick={() => setActiveTheme(THEMES[currentThemeIndex + 1].id)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] text-[#FAF9F5] transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Next: {THEMES[currentThemeIndex + 1].label}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToPreferences}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] text-[#FAF9F5] transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Set Work Preferences</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Sticky Right Column: Eddie's Live Reaction */}
        <aside className="lg:col-span-4">
          <div className="lg:sticky lg:top-24 rounded-2xl bg-[#F3F1EA] dark:bg-[#151E1E] border border-[#E4E0D5] dark:border-[#243030] p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0F5C5B] dark:text-[#4AD2C5]">
                Eddie's notes
              </span>
              <span className="text-[11px] font-mono text-[#6B7979] dark:text-[#869797]">
                Theme {currentThemeMeta.step}
              </span>
            </div>

            <div className="space-y-2">
              <h4 className="font-display text-lg font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                {reaction.title}
              </h4>
              <p className="text-sm leading-relaxed text-[#4B5858] dark:text-[#AEBABA]">
                {reaction.message}
              </p>
            </div>

            <div className="pt-4 border-t border-[#E2DED2] dark:border-[#253232] space-y-2.5">
              <p className="text-xs font-medium text-[#5A6767] dark:text-[#8FA0A0]">
                In this theme
              </p>
              <ul className="space-y-2">
                {reaction.checklist.map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between text-xs text-[#3C4848] dark:text-[#C4D0D0]"
                  >
                    <span>{item.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        item.ready
                          ? 'text-[#0F5C5B] dark:text-[#4AD2C5]'
                          : 'text-[#C46D28] dark:text-[#E3944E]'
                      }`}
                    >
                      {item.ready ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Ready</span>
                        </>
                      ) : (
                        <span>Needs detail</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-[#E2DED2] dark:border-[#253232] flex items-start gap-2 text-xs text-[#617070] dark:text-[#8B9C9C]">
              <RotateCcw className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#C46D28] dark:text-[#E3944E]" />
              <span>
                Eddie picks and orders what is here and writes each summary fresh from it.
                He never invents employers, titles, dates, skills or results.
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
