import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Pencil,
  Loader2,
  ArrowLeft,
  Sparkles,
  Download,
  RefreshCw,
  FilePlus2,
  AlertTriangle,
} from 'lucide-react';
import { JobApplication, PackRequestOptions } from '../types/eddie';
import { ApplicationEmail } from './ApplicationEmail';

interface ApplicationsViewProps {
  applications: JobApplication[];
  selectedId: string | null;
  onSelectId: (id: string) => void;
  onUpdateApplication: (updated: JobApplication) => void;
  onGeneratePack: (jobId: string, options: PackRequestOptions) => Promise<void>;
  onSavePack: (app: JobApplication) => Promise<void>;
  onDownloadPdf: (path: string, filename: string) => Promise<void>;
  generatingJobId: string | null;
  isSavingPack: boolean;
  packError: string;
  packNotice: string;
  onRescore: () => void;
  isRescoring: boolean;
}

function fitColor(level: JobApplication['fitLevel']): string {
  return level === 'Strong fit' || level === 'Good fit'
    ? 'text-[#0F5C5B] dark:text-[#4AD2C5]'
    : 'text-[#C46D28] dark:text-[#E3944E]';
}

type FilterTab = 'all' | 'ready_for_review';
type DocTab = 'overview' | 'cv' | 'cover-letter' | 'email';

export const ApplicationsView: React.FC<ApplicationsViewProps> = ({
  applications,
  selectedId,
  onSelectId,
  onUpdateApplication,
  onGeneratePack,
  onSavePack,
  onDownloadPdf,
  generatingJobId,
  isSavingPack,
  packError,
  packNotice,
  onRescore,
  isRescoring,
}) => {
  const isGeneratingPack = generatingJobId !== null;
  const [filter, setFilter] = useState<FilterTab>('all');
  const [docTab, setDocTab] = useState<DocTab>('overview');
  const [isEditing, setIsEditing] = useState(false);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [includeCoverLetter, setIncludeCoverLetter] = useState(true);

  const isReady = (app: JobApplication) =>
    app.status === 'ready_for_review' && app.packReady === true;
  const filteredApps = applications.filter((app) =>
    filter === 'all' ? true : isReady(app)
  );

  const selectedApp =
    filteredApps.find((a) => a.id === selectedId) ?? filteredApps[0] ?? null;
  const hasPack = selectedApp?.packReady === true;

  useEffect(() => {
    setIsEditing(false);
    setDocTab('overview');
  }, [selectedApp?.id]);

  const readyCount = applications.filter(isReady).length;

  const handleDoneEditing = async () => {
    if (!selectedApp) return;
    if (isEditing) {
      await onSavePack(selectedApp);
    }
    setIsEditing((current) => !current);
  };

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Feed Column */}
        <section
          aria-label="Job applications feed"
          className={`lg:col-span-5 ${
            mobileDetailOpen ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Segmented Filter Bar */}
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E4E0D5] dark:border-[#243030]">
            <div
              role="tablist"
              aria-label="Filter applications"
              className="inline-flex p-1 rounded-xl bg-[#EFECE3] dark:bg-[#161F1F]"
            >
              {(
                [
                  { id: 'all', label: 'All', count: applications.length },
                  { id: 'ready_for_review', label: 'Ready for review', count: readyCount },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#243232] text-[#1C2424] dark:text-[#EDF2F2] shadow-sm'
                        : 'text-[#5A6767] dark:text-[#93A3A3] hover:text-[#1C2424] dark:hover:text-[#EDF2F2]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-75">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onRescore}
              disabled={isRescoring}
              title="Score jobs without a pack again with the current scoring"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#0F5C5B] dark:text-[#4AD2C5] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] disabled:opacity-50 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRescoring ? 'animate-spin' : ''}`} />
              <span>Re-score</span>
            </button>
          </div>

          {/* Job List */}
          {filteredApps.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-medium text-[#1C2424] dark:text-[#EDF2F2]">
                No applications in this view yet
              </p>
              <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
                Switch filter tabs or ask Eddie to run a search.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E4E0D5] dark:divide-[#243030]">
              {filteredApps.map((app) => {
                const isSelected = selectedApp?.id === app.id;
                const isSent = app.status === 'sent';
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      onSelectId(app.id);
                      setMobileDetailOpen(true);
                    }}
                    className={`w-full text-left py-4 px-3.5 -mx-1 rounded-xl transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EFECE3] dark:bg-[#192424]'
                        : 'hover:bg-[#F3F1EA] dark:hover:bg-[#151D1D]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-semibold text-[#1C2424] dark:text-[#EDF2F2] leading-snug">
                          {app.roleTitle}
                        </h3>
                        <p className="text-xs text-[#4B5858] dark:text-[#A8B6B6] mt-0.5">
                          {app.company}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-medium whitespace-nowrap shrink-0 ${fitColor(
                          app.fitLevel
                        )}`}
                      >
                        {app.fitLevel}
                      </span>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[#4B5858] dark:text-[#A8B6B6]">
                      {typeof app.fitScore === 'number' && (
                        <span
                          className={`mr-1.5 font-mono tabular-nums font-semibold ${fitColor(
                            app.fitLevel
                          )}`}
                        >
                          {app.fitScore}
                        </span>
                      )}
                      <span>{app.fitReason}</span>
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#617070] dark:text-[#8E9E9E]">
                      <span>
                        {app.location} · {app.source} · {app.foundAt}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${
                          isSent
                            ? 'text-[#0F5C5B] dark:text-[#4AD2C5]'
                            : 'text-[#C46D28] dark:text-[#E3944E]'
                        }`}
                      >
                        {isSent ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Sent</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            <span>{app.packReady ? 'Ready for review' : 'Not tailored yet'}</span>
                          </>
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Detail & Tailored Documents Studio */}
        <section
          aria-label="Tailored application documents"
          className={`lg:col-span-7 ${
            mobileDetailOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          {selectedApp ? (
            <div className="rounded-2xl bg-white dark:bg-[#151E1E] border border-[#E4E0D5] dark:border-[#243030] p-5 sm:p-8 space-y-6">
              {/* Mobile back button */}
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                className="lg:hidden inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5C5B] dark:text-[#4AD2C5]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to applications</span>
              </button>

              {/* Header */}
              <div className="pb-5 border-b border-[#E8E4D9] dark:border-[#253232] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#617070] dark:text-[#91A0A0]">
                      <span className={`font-semibold ${fitColor(selectedApp.fitLevel)}`}>
                        {selectedApp.fitLevel}
                        {typeof selectedApp.fitScore === 'number' && (
                          <span className="font-mono tabular-nums"> · {selectedApp.fitScore}</span>
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedApp.source}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedApp.location}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{selectedApp.compensation}</span>
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                      {selectedApp.roleTitle}
                    </h2>
                    <p className="text-sm font-medium text-[#4B5858] dark:text-[#AEBCBC]">
                      {selectedApp.company}
                    </p>
                  </div>

                  {/* Primary Action Buttons */}
                  <div className="flex items-center gap-2.5 shrink-0">
                    {selectedApp.applyUrl && (
                      <a
                        href={selectedApp.applyUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] transition-colors whitespace-nowrap"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 rotate-[135deg]" />
                        <span>Open job link</span>
                      </a>
                    )}
                    {hasPack && selectedApp.cvPdfUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          void onDownloadPdf(
                            selectedApp.cvPdfUrl!,
                            `eddie-${selectedApp.id}-cv.pdf`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download CV</span>
                      </button>
                    )}
                    {hasPack && selectedApp.coverLetterPdfUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          void onDownloadPdf(
                            selectedApp.coverLetterPdfUrl!,
                            `eddie-${selectedApp.id}-cover-letter.pdf`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download cover letter</span>
                      </button>
                    )}
                    {hasPack && !selectedApp.coverLetterPdfUrl && !isEditing && (
                      <button
                        type="button"
                        disabled={isGeneratingPack}
                        onClick={() =>
                          void onGeneratePack(selectedApp.id, { includeCoverLetter: true })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        {generatingJobId === selectedApp.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FilePlus2 className="w-3.5 h-3.5" />
                        )}
                        <span>Add cover letter</span>
                      </button>
                    )}
                    {hasPack && !isEditing && (
                      <button
                        type="button"
                        disabled={isGeneratingPack}
                        onClick={() => {
                          if (
                            window.confirm(
                              'Rebuild this pack from your current Master Profile? Your edits to this pack will be replaced, and it counts toward your application limit.'
                            )
                          ) {
                            void onGeneratePack(selectedApp.id, { regenerate: true });
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            generatingJobId === selectedApp.id ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Regenerate</span>
                      </button>
                    )}
                    {hasPack && (
                        <button
                          type="button"
                          onClick={() => void handleDoneEditing()}
                          disabled={isSavingPack}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#F3F1EA] dark:hover:bg-[#1C2727] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          {isSavingPack ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Pencil className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isSavingPack
                              ? 'Saving…'
                              : isEditing
                                ? 'Save edits'
                                : 'Edit'}
                          </span>
                        </button>
                    )}
                  </div>
                </div>

                {/* Limit reached notice */}
                {/* Why Eddie picked this + what he emphasized */}
                <div className="rounded-xl bg-[#F7F5EE] dark:bg-[#192323] p-4 space-y-2.5 text-xs">
                  <p className="text-[#384444] dark:text-[#CBD6D6] leading-relaxed">
                    <span className="font-semibold text-[#0F5C5B] dark:text-[#4AD2C5]">
                      {selectedApp.fitLevel === 'Your pick'
                        ? 'Why Eddie held it back: '
                        : 'Why it fits: '}
                    </span>
                    {selectedApp.fitReason}
                  </p>
                  <div className="pt-2 border-t border-[#E6E2D6] dark:border-[#263434] flex flex-wrap items-start gap-x-4 gap-y-1 text-[#5E6D6D] dark:text-[#91A0A0]">
                    <span className="inline-flex items-center gap-1 font-medium text-[#1C2424] dark:text-[#DCE6E6]">
                      <Sparkles className="w-3 h-3 text-[#22D3EE]" />
                      Profile emphasis:
                    </span>
                    {selectedApp.emphasizedFromProfile.map((point, idx) => (
                      <span key={idx}>· {point}</span>
                    ))}
                  </div>
                </div>
              </div>

              {packError && hasPack && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {packError}
                </p>
              )}

              {packNotice && hasPack && (
                <p className="text-xs text-[#C46D28] dark:text-[#E3944E]">{packNotice}</p>
              )}

              {hasPack && selectedApp.reviewNotes.length > 0 && (
                <div className="rounded-xl border border-[#E8C9A6] dark:border-[#5A4126] bg-[#FBF3EA] dark:bg-[#231B12] p-4 space-y-2 text-xs">
                  <p className="inline-flex items-center gap-1.5 font-semibold text-[#8A4B16] dark:text-[#E3944E]">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Eddie checked this pack against your Master Profile
                  </p>
                  <ul className="space-y-1 list-disc pl-4 text-[#5C3B1E] dark:text-[#E8CDB0]">
                    {selectedApp.reviewNotes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}

              {!hasPack ? (
                <div className="rounded-xl border border-dashed border-[#D4CFC2] dark:border-[#2D3C3C] px-5 py-7 space-y-4">
                  <div className="text-center space-y-2">
                    <Sparkles className="w-5 h-5 mx-auto text-[#22D3EE]" />
                    <p className="text-sm font-medium text-[#1C2424] dark:text-[#EDF2F2]">
                      Generate an application pack
                    </p>
                    <p className="text-xs text-[#617070] dark:text-[#91A0A0]">
                      Eddie prepares your best new matches after each search. Tap to have him
                      tailor this one too.
                    </p>
                  </div>
                  <label className="flex items-center justify-center gap-2 text-xs text-[#4B5858] dark:text-[#A3B1B1]">
                    <input
                      type="checkbox"
                      checked={includeCoverLetter}
                      onChange={(event) =>
                        setIncludeCoverLetter(event.target.checked)
                      }
                      className="accent-[#0F5C5B]"
                    />
                    Include a cover letter
                  </label>
                  <button
                    type="button"
                    disabled={isGeneratingPack}
                    onClick={() =>
                      void onGeneratePack(selectedApp.id, { includeCoverLetter })
                    }
                    className="mx-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] dark:hover:bg-[#166B67] text-[#FAF9F5] disabled:opacity-60 transition-colors"
                  >
                    {isGeneratingPack ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22D3EE]" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[#22D3EE]" />
                    )}
                    <span>
                      {isGeneratingPack ? 'Building pack…' : 'Generate application pack'}
                    </span>
                  </button>
                  {packError && (
                    <p role="alert" className="text-xs text-center text-red-600 dark:text-red-400">
                      {packError}
                    </p>
                  )}
                </div>
              ) : (
                <>
              {/* Document Switcher */}
              <div className="flex items-center justify-between gap-4">
                <div
                  role="tablist"
                  aria-label="Tailored documents"
                  className="inline-flex p-1 rounded-xl bg-[#EFECE3] dark:bg-[#1B2525]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={docTab === 'overview'}
                    onClick={() => setDocTab('overview')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      docTab === 'overview'
                        ? 'bg-white dark:bg-[#273636] text-[#1C2424] dark:text-[#EDF2F2] shadow-sm'
                        : 'text-[#5A6767] dark:text-[#93A3A3] hover:text-[#1C2424] dark:hover:text-[#EDF2F2]'
                    }`}
                  >
                    Overview
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={docTab === 'cv'}
                    onClick={() => setDocTab('cv')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      docTab === 'cv'
                        ? 'bg-white dark:bg-[#273636] text-[#1C2424] dark:text-[#EDF2F2] shadow-sm'
                        : 'text-[#5A6767] dark:text-[#93A3A3] hover:text-[#1C2424] dark:hover:text-[#EDF2F2]'
                    }`}
                  >
                    Tailored CV
                  </button>
                  {selectedApp.coverLetter && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={docTab === 'cover-letter'}
                      onClick={() => setDocTab('cover-letter')}
                      className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        docTab === 'cover-letter'
                          ? 'bg-white dark:bg-[#273636] text-[#1C2424] dark:text-[#EDF2F2] shadow-sm'
                          : 'text-[#5A6767] dark:text-[#93A3A3] hover:text-[#1C2424] dark:hover:text-[#EDF2F2]'
                      }`}
                    >
                      Cover Letter
                    </button>
                  )}
                  {selectedApp.emailTo && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={docTab === 'email'}
                      onClick={() => setDocTab('email')}
                      className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        docTab === 'email'
                          ? 'bg-white dark:bg-[#273636] text-[#1C2424] dark:text-[#EDF2F2] shadow-sm'
                          : 'text-[#5A6767] dark:text-[#93A3A3] hover:text-[#1C2424] dark:hover:text-[#EDF2F2]'
                      }`}
                    >
                      Email
                    </button>
                  )}
                </div>

                <span className="text-[11px] text-[#6E7C7C] dark:text-[#869797]">
                  Grounded in your Master Profile
                </span>
              </div>

              {/* Document Body */}
              {docTab === 'overview' ? (
                <div className="space-y-6 pt-1">
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#617070] dark:text-[#8E9E9E]">
                      Overview
                    </h3>
                    {isEditing ? (
                      <textarea
                        rows={4}
                        value={selectedApp.overview ?? ''}
                        onChange={(event) =>
                          onUpdateApplication({
                            ...selectedApp,
                            overview: event.target.value,
                          })
                        }
                        className="w-full rounded-xl bg-[#FAF9F5] dark:bg-[#111717] border border-[#D4CFC2] dark:border-[#2E3C3C] px-3.5 py-2.5 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                      />
                    ) : (
                      <p className="text-sm leading-relaxed text-[#2B3636] dark:text-[#D5DFDF]">
                        {selectedApp.overview}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-[#ECE8DD] dark:border-[#222E2E]">
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#617070] dark:text-[#8E9E9E]">
                        Matches
                      </h3>
                      {isEditing ? (
                        <textarea
                          rows={5}
                          value={(selectedApp.fitSummary?.matches ?? []).join('\n')}
                          onChange={(event) =>
                            onUpdateApplication({
                              ...selectedApp,
                              fitSummary: {
                                matches: event.target.value
                                  .split('\n')
                                  .map((line) => line.trim())
                                  .filter(Boolean),
                                skillGaps:
                                  selectedApp.fitSummary?.skillGaps ?? [],
                              },
                            })
                          }
                          className="w-full rounded-xl bg-[#FAF9F5] dark:bg-[#111717] border border-[#D4CFC2] dark:border-[#2E3C3C] px-3 py-2 text-xs leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                        />
                      ) : (
                        <ul className="space-y-1 text-xs sm:text-sm text-[#384444] dark:text-[#C5D2D2] list-disc pl-4">
                          {(selectedApp.fitSummary?.matches ?? []).map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#617070] dark:text-[#8E9E9E]">
                        Skill gaps
                      </h3>
                      {isEditing ? (
                        <textarea
                          rows={5}
                          value={(selectedApp.fitSummary?.skillGaps ?? []).join('\n')}
                          onChange={(event) =>
                            onUpdateApplication({
                              ...selectedApp,
                              fitSummary: {
                                matches:
                                  selectedApp.fitSummary?.matches ?? [],
                                skillGaps: event.target.value
                                  .split('\n')
                                  .map((line) => line.trim())
                                  .filter(Boolean),
                              },
                            })
                          }
                          className="w-full rounded-xl bg-[#FAF9F5] dark:bg-[#111717] border border-[#D4CFC2] dark:border-[#2E3C3C] px-3 py-2 text-xs leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                        />
                      ) : (
                        <ul className="space-y-1 text-xs sm:text-sm text-[#384444] dark:text-[#C5D2D2] list-disc pl-4">
                          {(selectedApp.fitSummary?.skillGaps ?? []).map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-4 border-t border-[#ECE8DD] dark:border-[#222E2E]">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#617070] dark:text-[#8E9E9E]">
                      What to expect
                    </h3>
                    {isEditing ? (
                      <textarea
                        rows={5}
                        value={(selectedApp.whatToExpect ?? []).join('\n')}
                        onChange={(event) =>
                          onUpdateApplication({
                            ...selectedApp,
                            whatToExpect: event.target.value
                              .split('\n')
                              .map((line) => line.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full rounded-xl bg-[#FAF9F5] dark:bg-[#111717] border border-[#D4CFC2] dark:border-[#2E3C3C] px-3 py-2 text-xs leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                      />
                    ) : (
                      <ul className="space-y-1 text-xs sm:text-sm text-[#384444] dark:text-[#C5D2D2] list-disc pl-4">
                        {(selectedApp.whatToExpect ?? []).map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : docTab === 'cv' ? (
                <div className="space-y-6 pt-1">
                  {/* Tailored Summary */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#617070] dark:text-[#8E9E9E]">
                      Summary
                    </h3>
                    {isEditing ? (
                      <textarea
                        rows={3}
                        value={selectedApp.tailoredCv.summary}
                        onChange={(e) =>
                          onUpdateApplication({
                            ...selectedApp,
                            tailoredCv: {
                              ...selectedApp.tailoredCv,
                              summary: e.target.value,
                            },
                          })
                        }
                        className="w-full rounded-xl bg-[#FAF9F5] dark:bg-[#111717] border border-[#D4CFC2] dark:border-[#2E3C3C] px-3.5 py-2.5 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                      />
                    ) : (
                      <p className="text-sm leading-relaxed text-[#2B3636] dark:text-[#D5DFDF]">
                        {selectedApp.tailoredCv.summary}
                      </p>
                    )}
                  </div>

                  {/* Prioritized Skills */}
                  <div className="space-y-2 pt-4 border-t border-[#ECE8DD] dark:border-[#222E2E]">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#617070] dark:text-[#8E9E9E]">
                      Ordered skills
                    </h3>
                    {isEditing ? (
                      <input
                        type="text"
                        value={selectedApp.tailoredCv.skillsOrder.join(', ')}
                        onChange={(e) =>
                          onUpdateApplication({
                            ...selectedApp,
                            tailoredCv: {
                              ...selectedApp.tailoredCv,
                              skillsOrder: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            },
                          })
                        }
                        className="w-full rounded-xl bg-[#FAF9F5] dark:bg-[#111717] border border-[#D4CFC2] dark:border-[#2E3C3C] px-3.5 py-2 text-xs text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                      />
                    ) : (
                      <p className="text-xs sm:text-sm text-[#384444] dark:text-[#C5D2D2] leading-relaxed">
                        {selectedApp.tailoredCv.skillsOrder.join(' · ')}
                      </p>
                    )}
                  </div>

                  {/* Sections */}
                  {selectedApp.tailoredCv.sections.map((section, secIdx) => (
                    <div
                      key={section.heading}
                      className="space-y-4 pt-4 border-t border-[#ECE8DD] dark:border-[#222E2E]"
                    >
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#617070] dark:text-[#8E9E9E]">
                        {section.heading}
                      </h3>

                      <div className="space-y-4">
                        {section.items.map((item, itemIdx) => (
                          <div key={itemIdx} className="space-y-1.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <p className="text-sm font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                                {item.title}
                              </p>
                              {item.subtitle && (
                                <span className="text-xs text-[#617070] dark:text-[#8E9E9E]">
                                  {item.subtitle}
                                </span>
                              )}
                            </div>

                            {isEditing && item.bullets.length > 0 ? (
                              <textarea
                                rows={Math.max(2, item.bullets.length)}
                                value={item.bullets.join('\n')}
                                onChange={(e) => {
                                  const nextSections =
                                    selectedApp.tailoredCv.sections.map((s, sI) =>
                                      sI !== secIdx
                                        ? s
                                        : {
                                            ...s,
                                            items: s.items.map((it, iI) =>
                                              iI !== itemIdx
                                                ? it
                                                : {
                                                    ...it,
                                                    bullets: e.target.value.split('\n'),
                                                  }
                                            ),
                                          }
                                    );
                                  onUpdateApplication({
                                    ...selectedApp,
                                    tailoredCv: {
                                      ...selectedApp.tailoredCv,
                                      sections: nextSections,
                                    },
                                  });
                                }}
                                className="w-full rounded-xl bg-[#FAF9F5] dark:bg-[#111717] border border-[#D4CFC2] dark:border-[#2E3C3C] px-3 py-2 text-xs leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                              />
                            ) : (
                              item.bullets.length > 0 && (
                                <ul className="space-y-1 text-xs sm:text-sm text-[#384444] dark:text-[#C5D2D2] leading-relaxed list-disc pl-4">
                                  {item.bullets.map((b, bIdx) => (
                                    <li key={bIdx}>{b}</li>
                                  ))}
                                </ul>
                              )
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : docTab === 'email' ? (
                <ApplicationEmail
                  app={selectedApp}
                  isEditing={isEditing}
                  onChange={onUpdateApplication}
                />
              ) : (
                <div className="pt-1">
                  {isEditing ? (
                    <textarea
                      rows={13}
                      value={selectedApp.coverLetter}
                      onChange={(e) =>
                        onUpdateApplication({
                          ...selectedApp,
                          coverLetter: e.target.value,
                        })
                      }
                      className="w-full rounded-xl bg-[#FAF9F5] dark:bg-[#111717] border border-[#D4CFC2] dark:border-[#2E3C3C] px-4 py-3 text-sm leading-relaxed text-[#1C2424] dark:text-[#EDF2F2] outline-none"
                    />
                  ) : (
                    <div className="whitespace-pre-line text-sm leading-relaxed text-[#2B3636] dark:text-[#D5DFDF] max-w-[65ch]">
                      {selectedApp.coverLetter}
                    </div>
                  )}
                </div>
              )}
                </>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#D4CFC2] dark:border-[#2D3C3C] p-12 text-center text-sm text-[#617070] dark:text-[#91A0A0]">
              Select an application on the left to inspect its tailored CV and cover letter.
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
