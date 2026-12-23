import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import {
  EMPTY_MASTER_PROFILE,
  EMPTY_WORK_PREFERENCES,
} from './data/defaults';
import {
  BackendApiError,
  downloadPackPdf,
  generateApplicationPack,
  loadWorkspace,
  loadJobFeed,
  rescoreJobs,
  saveApplicationPack,
  saveWorkspace,
  searchJobs,
  scoreJobs,
  Workspace,
} from './services/backendApi';
import { fitLevelFor } from './services/fitLevel';
import {
  JobApplication,
  ApplicationPack,
  ApplicationPackResponse,
  JobFeedResponse,
  JobSearchResponse,
  JobSearchResult,
  MasterProfile,
  PackRequestOptions,
  ScreenId,
  SecondLookJob,
  ScoredJob,
  WorkPreferences,
} from './types/eddie';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { MasterProfileView } from './components/MasterProfileView';
import { WorkPreferencesView } from './components/WorkPreferencesView';
import { ApplicationsView } from './components/ApplicationsView';
import { SecondLookView } from './components/SecondLookView';
import { PortfolioView } from './components/PortfolioView';
import { PresenceView } from './components/PresenceView';
import { JourneyView } from './components/JourneyView';
import { CheckInPrompt } from './components/CheckInPrompt';
import { AuthView } from './components/AuthView';

/** Each pack is a Gemini call, so Eddie prepares only the best few by himself. */
const AUTO_PACKS_PER_RUN = 3;

interface SearchBannerState {
  message: string;
  showOpenApps?: boolean;
  showScoreMore?: boolean;
  isError?: boolean;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function describeSearch(result: JobSearchResponse): string {
  const found = `Eddie found ${plural(result.jobs.length, 'role')} through JSearch (${result.newCount} new).`;
  return [found, result.notice].filter(Boolean).join(' ');
}

function describeScoring(feed: JobFeedResponse): string {
  const parts = [
    feed.scoredNow > 0
      ? `Scored ${plural(feed.scoredNow, 'job')}. Applications holds ${feed.applications.length}; Second Look holds ${feed.secondLook.length}.`
      : 'No new jobs needed scoring.',
  ];
  if (feed.unrelatedCount > 0) {
    parts.push(`Left out ${plural(feed.unrelatedCount, 'job')} outside your field.`);
  }
  if (feed.notice) parts.push(feed.notice);
  if (feed.remainingToScore > 0) {
    parts.push(`${plural(feed.remainingToScore, 'job')} still waiting to be scored.`);
  }
  return parts.join(' ');
}

function toJobApplication(job: ScoredJob): JobApplication {
  const pack = job.applicationPack;
  return {
    id: job.id,
    roleTitle: job.roleTitle,
    company: job.company,
    location: job.location,
    source: job.source,
    compensation: job.compensation,
    foundAt: job.foundAt,
    status: 'ready_for_review',
    fitLevel: fitLevelFor(job),
    fitReason: job.fitReason,
    fitScore: job.fitScore,
    jobSummary: job.jobSummary,
    applyUrl: job.applyUrl,
    packReady: job.packReady && pack !== null,
    cvPdfUrl: job.cvPdfUrl ?? undefined,
    coverLetterPdfUrl: job.coverLetterPdfUrl,
    reviewNotes: job.reviewNotes ?? [],
    overview: pack?.overview,
    fitSummary: pack?.fitSummary,
    whatToExpect: pack?.whatToExpect,
    emphasizedFromProfile: pack
      ? pack.fitSummary.matches.slice(0, 4)
      : [],
    tailoredCv: pack?.tailoredCv ?? {
      summary: '',
      skillsOrder: [],
      sections: [],
    },
    coverLetter: pack?.coverLetter ?? '',
    emailTo: pack?.emailTo ?? '',
    emailSubject: pack?.emailSubject ?? '',
    emailBody: pack?.emailBody ?? '',
  };
}

function applyPackResponse(
  app: JobApplication,
  response: ApplicationPackResponse
): JobApplication {
  return {
    ...app,
    packReady: true,
    overview: response.pack.overview,
    fitSummary: response.pack.fitSummary,
    whatToExpect: response.pack.whatToExpect,
    generatedAt: response.generatedAt,
    cvPdfUrl: response.cvPdfUrl,
    coverLetterPdfUrl: response.coverLetterPdfUrl,
    reviewNotes: response.reviewNotes,
    emphasizedFromProfile: response.pack.fitSummary.matches.slice(0, 4),
    tailoredCv: response.pack.tailoredCv,
    coverLetter: response.pack.coverLetter,
    emailTo: response.pack.emailTo,
    emailSubject: response.pack.emailSubject,
    emailBody: response.pack.emailBody,
  };
}

function toApplicationPack(app: JobApplication): ApplicationPack {
  return {
    overview: app.overview ?? '',
    fitSummary: app.fitSummary ?? { matches: [], skillGaps: [] },
    whatToExpect: app.whatToExpect ?? [],
    tailoredCv: app.tailoredCv,
    coverLetter: app.coverLetter,
    emailTo: app.emailTo ?? '',
    emailSubject: app.emailSubject ?? '',
    emailBody: app.emailBody ?? '',
  };
}

function toSecondLookJob(job: ScoredJob): SecondLookJob {
  return {
    id: job.id,
    roleTitle: job.roleTitle,
    company: job.company,
    location: job.location,
    source: job.source,
    compensation: job.compensation,
    foundAt: job.foundAt,
    reason: job.fitReason,
    jobSummary: job.jobSummary,
    applyUrl: job.applyUrl,
  };
}

function applyJobFeed(
  feed: JobFeedResponse,
  setApplications: React.Dispatch<React.SetStateAction<JobApplication[]>>,
  setSecondLookJobs: React.Dispatch<React.SetStateAction<SecondLookJob[]>>,
  setSelectedAppId: React.Dispatch<React.SetStateAction<string | null>>,
  selectId?: string
) {
  const applications = feed.applications.map(toJobApplication);
  setApplications(applications);
  setSecondLookJobs(feed.secondLook.map(toSecondLookJob));
  setSelectedAppId(selectId ?? applications[0]?.id ?? null);
}

type SaveStatus =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'saved' }
  | { state: 'error'; message: string };

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ScreenId>('master-profile');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('eddie-theme') === 'dark';
  });

  const [profile, setProfile] = useState<MasterProfile>(EMPTY_MASTER_PROFILE);
  const [preferences, setPreferences] = useState<WorkPreferences>(
    EMPTY_WORK_PREFERENCES
  );
  const [authToken, setAuthToken] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : localStorage.getItem('eddie-token')
  );
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ state: 'idle' });
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const workspaceDirty = useRef(false);
  const revisionRef = useRef(0);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveTimer = useRef<number | null>(null);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [secondLookJobs, setSecondLookJobs] = useState<SecondLookJob[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);

  const [isSearching, setIsSearching] = useState(false);
  const [generatingJobId, setGeneratingJobId] = useState<string | null>(null);
  const packRequestInFlight = useRef(false);
  const [isSavingPack, setIsSavingPack] = useState(false);
  const [packError, setPackError] = useState('');
  const [packNotice, setPackNotice] = useState('');
  const [searchBanner, setSearchBanner] = useState<SearchBannerState | null>(null);
  const [searchResults, setSearchResults] = useState<JobSearchResult[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('eddie-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    if (!authToken) {
      setWorkspaceReady(false);
      setIsBootstrapping(false);
      return () => {
        active = false;
      };
    }

    setWorkspaceReady(false);
    setWorkspaceError('');
    setIsBootstrapping(true);
    Promise.all([loadWorkspace(authToken), loadJobFeed(authToken)])
      .then(([workspace, feed]) => {
        if (!active) return;
        workspaceDirty.current = false;
        setProfile(workspace.profile);
        setPreferences(workspace.preferences);
        applyJobFeed(
          feed,
          setApplications,
          setSecondLookJobs,
          setSelectedAppId
        );
        setSaveStatus({ state: 'saved' });
        setWorkspaceReady(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof BackendApiError && error.status === 401) {
          localStorage.removeItem('eddie-token');
          setAuthToken(null);
          return;
        }
        setWorkspaceError(
          error instanceof Error
            ? error.message
            : 'Eddie couldn’t load your workspace. Please try again.'
        );
      })
      .finally(() => {
        if (active) setIsBootstrapping(false);
      });

    return () => {
      active = false;
    };
  }, [authToken, loadAttempt]);

  useEffect(() => {
    if (!authToken || !workspaceReady || !workspaceDirty.current) return;

    const revision = workspaceRevision;
    const snapshot: Workspace = { profile, preferences };
    setSaveStatus({ state: 'saving' });
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const operation = saveQueue.current.then(() =>
        saveWorkspace(authToken, snapshot)
      );
      saveQueue.current = operation.then(
        () => undefined,
        () => undefined
      );
      operation
        .then(() => {
          if (revisionRef.current === revision) {
            workspaceDirty.current = false;
            setSaveStatus({ state: 'saved' });
          }
        })
        .catch((error: unknown) => {
          if (revisionRef.current === revision) {
            setSaveStatus({
              state: 'error',
              message:
                error instanceof Error
                  ? error.message
                  : 'Eddie couldn’t save your changes. Please try again.',
            });
          }
        });
    }, 500);

    return () => {
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
    };
  }, [authToken, preferences, profile, workspaceReady, workspaceRevision]);

  const markWorkspaceDirty = () => {
    workspaceDirty.current = true;
    revisionRef.current += 1;
    setWorkspaceRevision(revisionRef.current);
  };

  const handleChangeProfile = (updated: MasterProfile) => {
    setProfile(updated);
    markWorkspaceDirty();
  };

  const handleChangePreferences = (updated: WorkPreferences) => {
    setPreferences(updated);
    markWorkspaceDirty();
  };

  const handleSignOut = async () => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (authToken) {
      try {
        await saveQueue.current;
        if (workspaceDirty.current) {
          await saveWorkspace(authToken, { profile, preferences });
        }
      } catch (error) {
        setSaveStatus({
          state: 'error',
          message:
            error instanceof Error
              ? `Couldn’t save before signing out: ${error.message}`
              : 'Couldn’t save before signing out. Please try again.',
        });
        return;
      }
    }
    localStorage.removeItem('eddie-token');
    workspaceDirty.current = false;
    setAuthToken(null);
    setWorkspaceReady(false);
    setSaveStatus({ state: 'idle' });
  };

  const handleAuthenticated = (token: string) => {
    localStorage.setItem('eddie-token', token);
    setWorkspaceError('');
    setAuthToken(token);
    setIsBootstrapping(true);
  };

  const handleRetrySave = () => {
    markWorkspaceDirty();
  };

  const readyCount = applications.filter(
    (a) => a.status === 'ready_for_review' && a.packReady
  ).length;

  const showFeed = (feed: JobFeedResponse, selectId?: string) => {
    applyJobFeed(
      feed,
      setApplications,
      setSecondLookJobs,
      setSelectedAppId,
      selectId
    );
  };

  const prepareBestMatches = async (
    token: string,
    feed: JobFeedResponse
  ): Promise<string> => {
    const best = feed.applications
      .filter((job) => job.passes && !job.packReady)
      .sort((a, b) => b.fitScore - a.fitScore)
      .slice(0, AUTO_PACKS_PER_RUN);
    if (best.length === 0 || packRequestInFlight.current) return '';

    packRequestInFlight.current = true;
    setPackError('');
    setPackNotice('');
    let prepared = 0;
    let stopped = '';
    try {
      for (const job of best) {
        setGeneratingJobId(job.id);
        const response = await generateApplicationPack(token, job.id, {
          includeCoverLetter: true,
        });
        prepared += 1;
        setApplications((previous) =>
          previous.map((app) =>
            app.id === job.id ? applyPackResponse(app, response) : app
          )
        );
      }
    } catch (error) {
      stopped = `Eddie stopped preparing applications: ${
        error instanceof Error ? error.message : 'please try again.'
      }`;
    } finally {
      packRequestInFlight.current = false;
      setGeneratingJobId(null);
    }
    const done =
      prepared > 0 ? `${plural(prepared, 'application')} ready for your review.` : '';
    return [done, stopped].filter(Boolean).join(' ');
  };

  const runScoring = async (
    token: string,
    searchSummary?: string,
    scorer: (token: string) => Promise<JobFeedResponse> = scoreJobs
  ) => {
    try {
      const feed = await scorer(token);
      showFeed(feed);
      if (searchSummary) {
        setActiveScreen(
          feed.applications.length > 0 ? 'applications' : 'second-look'
        );
      }
      // Re-scoring only asks for scores, so it never spends Gemini calls.
      const prepared =
        scorer === rescoreJobs ? '' : await prepareBestMatches(token, feed);
      setSearchBanner({
        message: [searchSummary, describeScoring(feed), prepared]
          .filter(Boolean)
          .join(' '),
        showScoreMore: feed.remainingToScore > 0,
        showOpenApps: feed.applications.length > 0,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Eddie couldn’t score these jobs. Please try again.';
      setSearchBanner({
        message: [searchSummary, `Scoring stopped: ${message}`]
          .filter(Boolean)
          .join(' '),
        isError: true,
        showScoreMore: true,
      });
    }
  };

  const handleRunEddieSearch = async () => {
    if (isSearching || !authToken) return;
    setIsSearching(true);
    setSearchBanner(null);

    try {
      let searchResult: JobSearchResponse;
      try {
        searchResult = await searchJobs(authToken);
      } catch (error) {
        setSearchResults([]);
        setSearchBanner({
          message:
            error instanceof Error
              ? error.message
              : 'Eddie couldn’t complete this search. Please try again.',
          isError: true,
        });
        return;
      }
      setSearchResults(searchResult.jobs);
      await runScoring(authToken, describeSearch(searchResult));
    } finally {
      setIsSearching(false);
    }
  };

  const handleRescore = async () => {
    if (isSearching || !authToken) return;
    if (
      !window.confirm(
        'Score all jobs without an application pack again with the current scoring? Jobs with a pack keep their score. This uses one Groq call per job, in batches of 10.'
      )
    ) {
      return;
    }
    setIsSearching(true);
    setSearchBanner(null);
    try {
      await runScoring(authToken, 'Re-scoring your jobs.', rescoreJobs);
    } finally {
      setIsSearching(false);
    }
  };

  const handleScoreMore = async () => {
    if (isSearching || !authToken) return;
    setIsSearching(true);
    setSearchBanner(null);
    try {
      await runScoring(authToken);
    } finally {
      setIsSearching(false);
    }
  };

  const handleUpdateApplication = (updated: JobApplication) => {
    setApplications((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  const handleGeneratePack = async (
    jobId: string,
    options: PackRequestOptions
  ) => {
    // A ref, not state, so a second tap in the same render is ignored too.
    if (!authToken || packRequestInFlight.current) return;
    packRequestInFlight.current = true;
    setGeneratingJobId(jobId);
    setPackError('');
    setPackNotice('');
    try {
      const response = await generateApplicationPack(authToken, jobId, options);
      setPackNotice(response.notice ?? '');
      if (applications.some((app) => app.id === jobId)) {
        setApplications((previous) =>
          previous.map((app) =>
            app.id === jobId ? applyPackResponse(app, response) : app
          )
        );
      } else {
        showFeed(await loadJobFeed(authToken), jobId);
        setActiveScreen('applications');
      }
    } catch (error) {
      setPackError(
        error instanceof Error
          ? error.message
          : 'Eddie couldn’t generate this application pack. Please try again.'
      );
    } finally {
      packRequestInFlight.current = false;
      setGeneratingJobId(null);
    }
  };

  const handleSavePack = async (app: JobApplication) => {
    if (!authToken || isSavingPack) return;
    setIsSavingPack(true);
    setPackError('');
    try {
      const response = await saveApplicationPack(
        authToken,
        app.id,
        toApplicationPack(app)
      );
      setApplications((previous) =>
        previous.map((item) =>
          item.id === app.id ? applyPackResponse(item, response) : item
        )
      );
    } catch (error) {
      setPackError(
        error instanceof Error
          ? error.message
          : 'Eddie couldn’t save your application pack edits.'
      );
    } finally {
      setIsSavingPack(false);
    }
  };

  const handleDownloadPdf = async (path: string, filename: string) => {
    if (!authToken) return;
    setPackError('');
    try {
      const blob = await downloadPackPdf(authToken, path);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setPackError(
        error instanceof Error
          ? error.message
          : 'Eddie couldn’t download this PDF.'
      );
    }
  };

  const handleMarkAppliedManually = (jobId: string) => {
    setSecondLookJobs((prev) =>
      prev.map((item) =>
        item.id === jobId ? { ...item, appliedManually: true } : item
      )
    );
  };

  if (isBootstrapping) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#FAF9F5] dark:bg-[#101616] text-[#617070] dark:text-[#98A7A7]">
        <div className="flex items-center gap-3 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-[#0F5C5B] dark:text-[#4AD2C5]" />
          Loading your Eddie workspace…
        </div>
      </main>
    );
  }

  if (!authToken) {
    return <AuthView onAuthenticated={handleAuthenticated} />;
  }

  if (workspaceError) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#FAF9F5] dark:bg-[#101616] px-4 text-[#1C2424] dark:text-[#EDF2F2]">
        <section className="w-full max-w-lg rounded-2xl border border-[#E4E0D5] dark:border-[#243030] bg-white dark:bg-[#151E1E] p-7">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 text-red-600 dark:text-red-400" />
            <div>
              <h1 className="font-display text-lg font-semibold">Couldn’t load your workspace</h1>
              <p role="alert" className="mt-2 text-sm text-[#617070] dark:text-[#98A7A7]">
                {workspaceError}
              </p>
            </div>
          </div>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => {
                setWorkspaceError('');
                setLoadAttempt((attempt) => attempt + 1);
              }}
              className="rounded-xl bg-[#0F5C5B] px-4 py-2 text-sm font-medium text-white hover:bg-[#0B4A49]"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-xl border border-[#D4CFC2] dark:border-[#2D3C3C] px-4 py-2 text-sm font-medium"
            >
              Sign out
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (!workspaceReady) return null;

  return (
    <div className="min-h-screen flex bg-[#FAF9F5] dark:bg-[#101616] text-[#1C2424] dark:text-[#EDF2F2] transition-colors duration-150">
      <Sidebar
        activeScreen={activeScreen}
        onSelectScreen={setActiveScreen}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        applicationsReadyCount={readyCount}
        applicationsTotalCount={applications.length}
        secondLookCount={secondLookJobs.length}
        userName={profile.fullName}
        userRole={profile.headline}
        userAvatar={profile.avatarUrl}
        onSignOut={() => void handleSignOut()}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeScreen={activeScreen}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          preferences={preferences}
          isSearching={isSearching}
          onRunEddieSearch={handleRunEddieSearch}
        />

        {saveStatus.state !== 'idle' && (
          <div
            aria-live="polite"
            className={`border-b border-[#E4E0D5] dark:border-[#243030] ${
              saveStatus.state === 'error'
                ? 'bg-red-50 dark:bg-red-950/30'
                : 'bg-[#F3F1EA] dark:bg-[#141D1D]'
            }`}
          >
            <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-2 flex items-center gap-2 text-xs">
              {saveStatus.state === 'saving' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F5C5B] dark:text-[#4AD2C5]" />
                  <span className="text-[#617070] dark:text-[#98A7A7]">Saving your changes…</span>
                </>
              ) : saveStatus.state === 'saved' ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C5B] dark:text-[#4AD2C5]" />
                  <span className="text-[#617070] dark:text-[#98A7A7]">Your profile and preferences are saved.</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                  <span role="alert" className="text-red-700 dark:text-red-300">{saveStatus.message}</span>
                  <button
                    type="button"
                    onClick={handleRetrySave}
                    className="ml-auto font-semibold text-red-700 dark:text-red-300 underline"
                  >
                    Retry
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Inline working / result bar when Eddie runs a search */}
        {(isSearching || searchBanner) && (
          <div className="border-b border-[#E4E0D5] dark:border-[#243030] bg-[#F3F1EA] dark:bg-[#141D1D]">
            <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm">
              {isSearching ? (
                <div className="flex items-center gap-2.5 text-[#0F5C5B] dark:text-[#4AD2C5]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#22D3EE] shrink-0" />
                  <span>
                    {generatingJobId
                      ? 'Eddie is tailoring your CV and write-ups for your best matches…'
                      : 'Eddie is searching for all your roles and scoring what he finds against your Master Profile…'}
                  </span>
                </div>
              ) : (
                searchBanner && (
                  <>
                    <div
                      className={`flex items-center gap-2.5 ${
                        searchBanner.isError
                          ? 'text-red-700 dark:text-red-300'
                          : 'text-[#1C2424] dark:text-[#DCE6E6]'
                      }`}
                    >
                      {searchBanner.isError ? (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#0F5C5B] dark:text-[#4AD2C5] shrink-0" />
                      )}
                      <span>{searchBanner.message}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {searchBanner.showScoreMore && (
                        <button
                          type="button"
                          onClick={() => void handleScoreMore()}
                          className="text-xs font-semibold text-[#0F5C5B] dark:text-[#4AD2C5] underline whitespace-nowrap cursor-pointer"
                        >
                          Score next batch
                        </button>
                      )}
                      {searchBanner.showOpenApps && activeScreen !== 'applications' && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveScreen('applications');
                            setSearchBanner(null);
                          }}
                          className="text-xs font-semibold text-[#0F5C5B] dark:text-[#4AD2C5] underline whitespace-nowrap cursor-pointer"
                        >
                          Open Applications
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSearchBanner(null)}
                        aria-label="Dismiss notification"
                        className="p-1 rounded-lg text-[#617070] hover:text-[#1C2424] dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )
              )}
            </div>
          </div>
        )}

        <main className="flex-1">
          {workspaceReady && activeScreen !== 'journey' && (
            <CheckInPrompt
              authToken={authToken}
              onOpenJourney={() => setActiveScreen('journey')}
            />
          )}

          {activeScreen === 'master-profile' && (
            <MasterProfileView
              profile={profile}
              onChangeProfile={handleChangeProfile}
              onGoToPreferences={() => setActiveScreen('work-preferences')}
              authToken={authToken}
            />
          )}

          {activeScreen === 'work-preferences' && (
            <WorkPreferencesView
              preferences={preferences}
              onChangePreferences={handleChangePreferences}
              isSearching={isSearching}
              onRunEddieSearch={handleRunEddieSearch}
              searchResults={searchResults}
            />
          )}

          {activeScreen === 'applications' && (
            <ApplicationsView
              applications={applications}
              selectedId={selectedAppId}
              onSelectId={setSelectedAppId}
              onUpdateApplication={handleUpdateApplication}
              onGeneratePack={handleGeneratePack}
              onSavePack={handleSavePack}
              onDownloadPdf={handleDownloadPdf}
              generatingJobId={generatingJobId}
              isSavingPack={isSavingPack}
              packError={packError}
              packNotice={packNotice}
              onRescore={() => void handleRescore()}
              isRescoring={isSearching}
            />
          )}

          {activeScreen === 'second-look' && (
            <SecondLookView
              jobs={secondLookJobs}
              onMarkAppliedManually={handleMarkAppliedManually}
              onTailor={(jobId) =>
                void handleGeneratePack(jobId, { includeCoverLetter: true })
              }
              generatingJobId={generatingJobId}
              packError={packError}
            />
          )}

          {activeScreen === 'portfolio' && (
            <PortfolioView
              authToken={authToken}
              projects={profile.onlinePresence.projects}
            />
          )}

          {activeScreen === 'journey' && (
            <JourneyView
              authToken={authToken}
              profile={profile}
              onGoToProfile={() => setActiveScreen('master-profile')}
            />
          )}

          {activeScreen === 'presence' && (
            <PresenceView
              authToken={authToken}
              onGoToProfile={() => setActiveScreen('master-profile')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
