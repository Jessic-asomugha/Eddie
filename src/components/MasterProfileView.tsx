import React, { useRef, useState } from 'react';
import {
  FileUp,
  Check,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Loader2,
  FileText,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import {
  CvParseDiff,
  EducationItem,
  ExperienceItem,
  MasterProfile,
  PersonalStory,
  ProfileThemeId,
  ProjectItem,
} from '../types/eddie';
import { getEddieReaction } from '../services/eddieService';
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

  // Small inline add-inputs
  const [newSkill, setNewSkill] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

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

  // --- Basics helpers ---
  const handleAddSkill = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSkill.trim();
    if (!trimmed) return;
    if (!profile.basics.skills.includes(trimmed)) {
      onChangeProfile({
        ...profile,
        basics: {
          ...profile.basics,
          skills: [...profile.basics.skills, trimmed],
        },
      });
    }
    setNewSkill('');
  };

  const handleRemoveSkill = (skillToRemove: string) => {
    onChangeProfile({
      ...profile,
      basics: {
        ...profile.basics,
        skills: profile.basics.skills.filter((s) => s !== skillToRemove),
      },
    });
  };

  const handleUpdateExperience = (
    id: string,
    patch: Partial<ExperienceItem>
  ) => {
    onChangeProfile({
      ...profile,
      basics: {
        ...profile.basics,
        workExperience: profile.basics.workExperience.map((item) =>
          item.id === id ? { ...item, ...patch } : item
        ),
      },
    });
  };

  const handleAddExperience = () => {
    const nextItem: ExperienceItem = {
      id: `exp-${Date.now()}`,
      role: '',
      company: '',
      period: '',
      highlights: [''],
    };
    onChangeProfile({
      ...profile,
      basics: {
        ...profile.basics,
        workExperience: [nextItem, ...profile.basics.workExperience],
      },
    });
  };

  const handleRemoveExperience = (id: string) => {
    onChangeProfile({
      ...profile,
      basics: {
        ...profile.basics,
        workExperience: profile.basics.workExperience.filter((item) => item.id !== id),
      },
    });
  };

  const handleUpdateEducation = (id: string, patch: Partial<EducationItem>) => {
    onChangeProfile({
      ...profile,
      basics: {
        ...profile.basics,
        education: profile.basics.education.map((item) =>
          item.id === id ? { ...item, ...patch } : item
        ),
      },
    });
  };

  const handleAddEducation = () => {
    const nextEdu: EducationItem = {
      id: `edu-${Date.now()}`,
      institution: '',
      degree: '',
      period: '',
      details: '',
    };
    onChangeProfile({
      ...profile,
      basics: {
        ...profile.basics,
        education: [...profile.basics.education, nextEdu],
      },
    });
  };

  const handleRemoveEducation = (id: string) => {
    onChangeProfile({
      ...profile,
      basics: {
        ...profile.basics,
        education: profile.basics.education.filter((item) => item.id !== id),
      },
    });
  };

  // --- Online presence helpers ---
  const handleAddOtherLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLinkLabel.trim() || !newLinkUrl.trim()) return;
    onChangeProfile({
      ...profile,
      onlinePresence: {
        ...profile.onlinePresence,
        otherLinks: [
          ...profile.onlinePresence.otherLinks,
          {
            id: `link-${Date.now()}`,
            label: newLinkLabel.trim(),
            url: newLinkUrl.trim(),
          },
        ],
      },
    });
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  const handleRemoveOtherLink = (id: string) => {
    onChangeProfile({
      ...profile,
      onlinePresence: {
        ...profile.onlinePresence,
        otherLinks: profile.onlinePresence.otherLinks.filter((l) => l.id !== id),
      },
    });
  };

  const handleUpdateProject = (id: string, patch: Partial<ProjectItem>) => {
    onChangeProfile({
      ...profile,
      onlinePresence: {
        ...profile.onlinePresence,
        projects: profile.onlinePresence.projects.map((p) =>
          p.id === id ? { ...p, ...patch } : p
        ),
      },
    });
  };

  const handleAddProject = () => {
    const nextProject: ProjectItem = {
      id: `proj-${Date.now()}`,
      name: '',
      summary: '',
      url: '',
      stack: '',
    };
    onChangeProfile({
      ...profile,
      onlinePresence: {
        ...profile.onlinePresence,
        projects: [nextProject, ...profile.onlinePresence.projects],
      },
    });
  };

  const handleRemoveProject = (id: string) => {
    onChangeProfile({
      ...profile,
      onlinePresence: {
        ...profile.onlinePresence,
        projects: profile.onlinePresence.projects.filter((p) => p.id !== id),
      },
    });
  };

  // --- Personal stories helpers ---
  const handleUpdateStory = (id: string, patch: Partial<PersonalStory>) => {
    onChangeProfile({
      ...profile,
      personal: {
        ...profile.personal,
        stories: profile.personal.stories.map((s) =>
          s.id === id ? { ...s, ...patch } : s
        ),
      },
    });
  };

  const handleAddStory = () => {
    const nextStory: PersonalStory = {
      id: `story-${Date.now()}`,
      title: '',
      story: '',
    };
    onChangeProfile({
      ...profile,
      personal: {
        ...profile.personal,
        stories: [...profile.personal.stories, nextStory],
      },
    });
  };

  const handleRemoveStory = (id: string) => {
    onChangeProfile({
      ...profile,
      personal: {
        ...profile.personal,
        stories: profile.personal.stories.filter((s) => s.id !== id),
      },
    });
  };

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
              {profile.location} · {profile.email}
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

              {/* Work Experience */}
              <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030]">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div>
                    <h4 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                      Work experience
                    </h4>
                    <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5">
                      Internships, full-time roles, or freelance client builds.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddExperience}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#0F5C5B] dark:text-[#4AD2C5] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add role</span>
                  </button>
                </div>

                <div className="divide-y divide-[#E4E0D5] dark:divide-[#243030]">
                  {profile.basics.workExperience.map((exp) => (
                    <div key={exp.id} className="py-5 first:pt-1 last:pb-0 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <input
                          type="text"
                          value={exp.role}
                          aria-label="Role title"
                          onChange={(e) =>
                            handleUpdateExperience(exp.id, { role: e.target.value })
                          }
                          className="flex-1 rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-sm font-medium text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                        />
                        <input
                          type="text"
                          value={exp.company}
                          aria-label="Company name"
                          onChange={(e) =>
                            handleUpdateExperience(exp.id, { company: e.target.value })
                          }
                          className="sm:w-44 rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-sm text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                        />
                        <input
                          type="text"
                          value={exp.period}
                          aria-label="Time period"
                          onChange={(e) =>
                            handleUpdateExperience(exp.id, { period: e.target.value })
                          }
                          className="sm:w-36 rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-xs font-mono text-[#5A6767] dark:text-[#98A7A7] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveExperience(exp.id)}
                          aria-label={`Remove ${exp.role}`}
                          className="p-1.5 rounded-lg text-[#7D8A8A] hover:text-red-600 dark:hover:text-red-400 transition-colors self-start sm:self-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={exp.highlights.join('\n')}
                        aria-label="Role highlights"
                        onChange={(e) =>
                          handleUpdateExperience(exp.id, {
                            highlights: e.target.value.split('\n'),
                          })
                        }
                        placeholder="One factual highlight per line"
                        className="w-full rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-xs leading-relaxed text-[#384444] dark:text-[#C4D0D0] outline-none"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* Education */}
              <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030]">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div>
                    <h4 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                      Education
                    </h4>
                    <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5">
                      Degrees, bootcamps, or structured foundations.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddEducation}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#0F5C5B] dark:text-[#4AD2C5] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add education</span>
                  </button>
                </div>

                <div className="divide-y divide-[#E4E0D5] dark:divide-[#243030]">
                  {profile.basics.education.map((edu) => (
                    <div key={edu.id} className="py-4 first:pt-1 last:pb-0 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <input
                          type="text"
                          value={edu.degree}
                          aria-label="Degree or certificate"
                          onChange={(e) =>
                            handleUpdateEducation(edu.id, { degree: e.target.value })
                          }
                          className="flex-1 rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-sm font-medium text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                        />
                        <input
                          type="text"
                          value={edu.institution}
                          aria-label="Institution"
                          onChange={(e) =>
                            handleUpdateEducation(edu.id, { institution: e.target.value })
                          }
                          className="sm:w-52 rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-sm text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                        />
                        <input
                          type="text"
                          value={edu.period}
                          aria-label="Period"
                          onChange={(e) =>
                            handleUpdateEducation(edu.id, { period: e.target.value })
                          }
                          className="sm:w-28 rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-xs font-mono text-[#5A6767] dark:text-[#98A7A7] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveEducation(edu.id)}
                          aria-label={`Remove ${edu.degree}`}
                          className="p-1.5 rounded-lg text-[#7D8A8A] hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={edu.details}
                        aria-label="Education details"
                        onChange={(e) =>
                          handleUpdateEducation(edu.id, { details: e.target.value })
                        }
                        className="w-full rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-xs text-[#384444] dark:text-[#C4D0D0] outline-none"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* Skills */}
              <section>
                <h4 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                  Skills
                </h4>
                <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5 mb-3">
                  Eddie reorders this list to match each role—never adds tools you don't know.
                </p>

                <div className="flex flex-wrap gap-2 mb-3">
                  {profile.basics.skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EFECE3] dark:bg-[#182222] border border-[#DED9CC] dark:border-[#2A3838] text-xs font-medium text-[#1C2424] dark:text-[#DCE6E6]"
                    >
                      <span>{skill}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSkill(skill)}
                        aria-label={`Remove ${skill}`}
                        className="text-[#788686] hover:text-[#1C2424] dark:hover:text-white cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>

                <form onSubmit={handleAddSkill} className="flex items-center gap-2 max-w-sm">
                  <input
                    type="text"
                    value={newSkill}
                    onChange={(e) => setNewSkill(e.target.value)}
                    placeholder="Add a skill (e.g. Vitest)"
                    className="flex-1 rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[#0F5C5B] text-[#FAF9F5] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Add
                  </button>
                </form>
              </section>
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

              {/* Other Links */}
              <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030]">
                <h4 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                  Other links
                </h4>
                <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5 mb-4">
                  LinkedIn, technical articles, or talks Eddie can drop into cover letters.
                </p>

                <div className="space-y-2.5 mb-4">
                  {profile.onlinePresence.otherLinks.map((link) => (
                    <div
                      key={link.id}
                      className="flex items-center justify-between gap-3 py-2 border-b border-[#ECE8DD] dark:border-[#202B2B] last:border-b-0"
                    >
                      <div className="flex items-center gap-3 min-w-0 text-sm">
                        <span className="font-medium text-[#1C2424] dark:text-[#EDF2F2] shrink-0">
                          {link.label}
                        </span>
                        <span className="text-xs text-[#617070] dark:text-[#91A0A0] truncate">
                          {link.url}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveOtherLink(link.id)}
                        aria-label={`Remove ${link.label}`}
                        className="p-1.5 rounded-lg text-[#7D8A8A] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={handleAddOtherLink}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                >
                  <input
                    type="text"
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder="Label (e.g. Substack)"
                    className="sm:w-44 rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                  />
                  <input
                    type="url"
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 rounded-xl bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[#0F5C5B] text-[#FAF9F5] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Add link
                  </button>
                </form>
              </section>

              {/* Projects */}
              <section>
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div>
                    <h4 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                      Projects
                    </h4>
                    <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5">
                      Real builds Eddie can reorder to match AI, fintech, or UI roles.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddProject}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#0F5C5B] dark:text-[#4AD2C5] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add project</span>
                  </button>
                </div>

                <div className="divide-y divide-[#E4E0D5] dark:divide-[#243030]">
                  {profile.onlinePresence.projects.map((proj) => (
                    <div key={proj.id} className="py-5 first:pt-1 last:pb-0 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <input
                          type="text"
                          value={proj.name}
                          aria-label="Project name"
                          onChange={(e) =>
                            handleUpdateProject(proj.id, { name: e.target.value })
                          }
                          className="sm:w-48 rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-sm font-medium text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                        />
                        <input
                          type="text"
                          value={proj.stack}
                          aria-label="Project stack"
                          onChange={(e) =>
                            handleUpdateProject(proj.id, { stack: e.target.value })
                          }
                          className="flex-1 rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-xs text-[#5A6767] dark:text-[#98A7A7] outline-none"
                        />
                        <div className="flex items-center gap-1.5">
                          <a
                            href={proj.url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open ${proj.name}`}
                            className="p-1.5 rounded-lg text-[#0F5C5B] dark:text-[#4AD2C5] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424]"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleRemoveProject(proj.id)}
                            aria-label={`Remove ${proj.name}`}
                            className="p-1.5 rounded-lg text-[#7D8A8A] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={proj.summary}
                        aria-label="Project summary"
                        onChange={(e) =>
                          handleUpdateProject(proj.id, { summary: e.target.value })
                        }
                        className="w-full rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-xs leading-relaxed text-[#384444] dark:text-[#C4D0D0] outline-none"
                      />
                    </div>
                  ))}
                </div>
              </section>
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
              <section className="pb-8 border-b border-[#E4E0D5] dark:border-[#243030]">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div>
                    <h4 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                      A few personal stories
                    </h4>
                    <p className="text-xs text-[#617070] dark:text-[#91A0A0] mt-0.5">
                      Moments that show how you think when something breaks or feels clumsy.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddStory}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#0F5C5B] dark:text-[#4AD2C5] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add story</span>
                  </button>
                </div>

                <div className="divide-y divide-[#E4E0D5] dark:divide-[#243030]">
                  {profile.personal.stories.map((story) => (
                    <div key={story.id} className="py-5 first:pt-1 last:pb-0 space-y-2.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={story.title}
                          aria-label="Story title"
                          onChange={(e) =>
                            handleUpdateStory(story.id, { title: e.target.value })
                          }
                          className="flex-1 rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-1.5 text-sm font-medium text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveStory(story.id)}
                          aria-label={`Remove ${story.title}`}
                          className="p-1.5 rounded-lg text-[#7D8A8A] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={story.story}
                        aria-label="Story details"
                        onChange={(e) =>
                          handleUpdateStory(story.id, { story: e.target.value })
                        }
                        placeholder="Write this the way you'd tell a friend..."
                        className="w-full rounded-lg bg-white dark:bg-[#161F1F] border border-[#DFDBD0] dark:border-[#2A3838] px-3 py-2 text-xs leading-relaxed text-[#384444] dark:text-[#C4D0D0] outline-none"
                      />
                    </div>
                  ))}
                </div>
              </section>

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
                Eddie only reorders, emphasizes, and rewords what is here. He never invents
                experience.
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
