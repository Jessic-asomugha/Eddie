import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { SecondLookJob } from '../types/eddie';

interface SecondLookViewProps {
  jobs: SecondLookJob[];
  onSendToEddie: (job: SecondLookJob) => Promise<void>;
  onMarkAppliedManually: (jobId: string) => void;
  onOpenApplications: () => void;
}

export const SecondLookView: React.FC<SecondLookViewProps> = ({
  jobs,
  onSendToEddie,
  onMarkAppliedManually,
  onOpenApplications,
}) => {
  const [tailoringId, setTailoringId] = useState<string | null>(null);
  const [manualModalJob, setManualModalJob] = useState<SecondLookJob | null>(null);
  const [promotedNotice, setPromotedNotice] = useState<string | null>(null);

  const handleTailor = async (job: SecondLookJob) => {
    setTailoringId(job.id);
    try {
      await onSendToEddie(job);
      setPromotedNotice(`${job.roleTitle} at ${job.company}`);
    } finally {
      setTailoringId(null);
    }
  };

  return (
    <div className="max-w-[980px] mx-auto px-4 sm:px-8 py-8 space-y-6">
      {/* Intro */}
      <div className="pb-5 border-b border-[#E4E0D5] dark:border-[#243030] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="font-display text-2xl font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
            Held back for a second look
          </h2>
          <p className="text-sm text-[#5A6767] dark:text-[#98A7A7]">
            Eddie spotted these while scanning your sources, but judged them not quite aligned
            enough to spend tailoring time on. Override any role if you want it.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-[#617070] dark:text-[#8E9E9E] whitespace-nowrap">
          {jobs.length} {jobs.length === 1 ? 'role' : 'roles'}
        </span>
      </div>

      {/* Banner when promoted to Applications */}
      {promotedNotice && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#0F5C5B]/10 dark:bg-[#1B7F7A]/20 border border-[#0F5C5B]/25 dark:border-[#4AD2C5]/30 px-4 py-3 text-xs sm:text-sm text-[#0F5C5B] dark:text-[#4AD2C5]">
          <span>
            Eddie tailored a CV & cover letter for <strong>{promotedNotice}</strong> and moved it
            to Applications.
          </span>
          <button
            type="button"
            onClick={onOpenApplications}
            className="font-semibold underline whitespace-nowrap self-start sm:self-center cursor-pointer"
          >
            Open Applications
          </button>
        </div>
      )}

      {/* Editorial List with Hairline Dividers */}
      {jobs.length === 0 ? (
        <div className="py-16 text-center space-y-2">
          <p className="font-display text-lg font-medium text-[#1C2424] dark:text-[#EDF2F2]">
            Nothing left in Second Look
          </p>
          <p className="text-sm text-[#617070] dark:text-[#91A0A0]">
            Run Eddie's search from the top bar whenever you want to scan for more roles.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#E4E0D5] dark:divide-[#243030]">
          {jobs.map((job) => {
            const isTailoring = tailoringId === job.id;
            return (
              <article
                key={job.id}
                className="py-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#617070] dark:text-[#8E9E9E]">
                    <span className="font-medium text-[#384444] dark:text-[#C5D2D2]">
                      {job.company}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{job.location}</span>
                    <span aria-hidden="true">·</span>
                    <span>{job.source}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{job.compensation}</span>
                    <span aria-hidden="true">·</span>
                    <span>{job.foundAt}</span>
                  </div>

                  <h3 className="font-display text-lg font-semibold text-[#1C2424] dark:text-[#EDF2F2]">
                    {job.roleTitle}
                  </h3>

                  <p className="text-sm text-[#C46D28] dark:text-[#E3944E]">
                    Why Eddie held this back: {job.reason}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {job.appliedManually ? (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-[#EFECE3] dark:bg-[#1B2525] text-[#0F5C5B] dark:text-[#4AD2C5] whitespace-nowrap">
                      <Check className="w-3.5 h-3.5" />
                      <span>Applied manually</span>
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleTailor(job)}
                        disabled={Boolean(tailoringId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] dark:hover:bg-[#166B67] text-[#FAF9F5] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {isTailoring ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22D3EE]" />
                            <span>Tailoring…</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-[#22D3EE]" />
                            <span>Send to Eddie for tailoring</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setManualModalJob(job)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#354040] dark:text-[#DCE6E6] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>Apply manually</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Manual Apply Modal */}
      {manualModalJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[1px]">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="manual-apply-title"
            className="w-full max-w-lg rounded-2xl bg-[#FAF9F5] dark:bg-[#151E1E] border border-[#E4E0D5] dark:border-[#293737] p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#617070] dark:text-[#8E9E9E]">
                  {manualModalJob.company} · {manualModalJob.source}
                </p>
                <h3
                  id="manual-apply-title"
                  className="font-display text-xl font-semibold text-[#1C2424] dark:text-[#EDF2F2] mt-0.5"
                >
                  {manualModalJob.roleTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setManualModalJob(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-[#617070] hover:bg-[#EFECE3] dark:hover:bg-[#1E2929] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm leading-relaxed text-[#384444] dark:text-[#C5D2D2]">
              {manualModalJob.jobSummary}
            </p>

            <div className="rounded-xl bg-[#F3F1EA] dark:bg-[#1A2424] p-3.5 text-xs space-y-1">
              <p className="font-medium text-[#1C2424] dark:text-[#EDF2F2]">
                Original listing link (demo placeholder)
              </p>
              <p className="font-mono text-[#0F5C5B] dark:text-[#4AD2C5] break-all">
                {manualModalJob.applyUrl}
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setManualModalJob(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[#D4CFC2] dark:border-[#2D3C3C] text-[#4B5858] dark:text-[#A3B1B1] hover:bg-[#EFECE3] dark:hover:bg-[#1A2424] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onMarkAppliedManually(manualModalJob.id);
                  setManualModalJob(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] text-[#FAF9F5] cursor-pointer"
              >
                Mark as applied manually
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
