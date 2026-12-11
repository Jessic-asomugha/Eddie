import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import {
  INITIAL_APPLICATIONS,
  INITIAL_SECOND_LOOK_JOBS,
} from './data/mockJobs';
import {
  INITIAL_MASTER_PROFILE,
  INITIAL_WORK_PREFERENCES,
} from './data/mockProfile';
import {
  runJobSearch,
  submitApplication,
  tailorSecondLookJob,
} from './services/eddieService';
import {
  JobApplication,
  MasterProfile,
  ScreenId,
  SecondLookJob,
  WorkPreferences,
} from './types/eddie';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { MasterProfileView } from './components/MasterProfileView';
import { WorkPreferencesView } from './components/WorkPreferencesView';
import { ApplicationsView } from './components/ApplicationsView';
import { SecondLookView } from './components/SecondLookView';

interface SearchBannerState {
  message: string;
  showOpenApps?: boolean;
}

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ScreenId>('master-profile');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('eddie-theme') === 'dark';
  });

  const [profile, setProfile] = useState<MasterProfile>(INITIAL_MASTER_PROFILE);
  const [preferences, setPreferences] = useState<WorkPreferences>(
    INITIAL_WORK_PREFERENCES
  );
  const [applications, setApplications] =
    useState<JobApplication[]>(INITIAL_APPLICATIONS);
  const [secondLookJobs, setSecondLookJobs] = useState<SecondLookJob[]>(
    INITIAL_SECOND_LOOK_JOBS
  );
  const [selectedAppId, setSelectedAppId] = useState<string | null>(
    INITIAL_APPLICATIONS[0]?.id ?? null
  );

  const [isSearching, setIsSearching] = useState(false);
  const [searchBanner, setSearchBanner] = useState<SearchBannerState | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('eddie-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const sentCount = applications.filter((a) => a.status === 'sent').length;
  const readyCount = applications.filter(
    (a) => a.status === 'ready_for_review'
  ).length;

  const handleRunEddieSearch = async () => {
    if (isSearching) return;
    setIsSearching(true);
    setSearchBanner(null);

    try {
      const result = await runJobSearch(
        profile,
        preferences,
        applications.map((a) => a.id),
        secondLookJobs.map((s) => s.id),
        sentCount
      );

      if (result.newApplications.length > 0) {
        setApplications((prev) => [...result.newApplications, ...prev]);
        setSelectedAppId(result.newApplications[0].id);
      }

      if (result.newSecondLook.length > 0) {
        setSecondLookJobs((prev) => [...result.newSecondLook, ...prev]);
      }

      const modeSummary = preferences.reviewBeforeSend
        ? 'prepared in Ready for review'
        : 'sent automatically within your limit';

      if (result.newApplications.length > 0) {
        setSearchBanner({
          message: `Eddie scanned ${result.scannedSources.slice(0, 3).join(', ')} — ${result.newApplications.length} new fitting ${
            result.newApplications.length === 1 ? 'role' : 'roles'
          } ${modeSummary}${
            result.newSecondLook.length > 0
              ? ` and ${result.newSecondLook.length} placed in Second Look`
              : ''
          }.`,
          showOpenApps: activeScreen !== 'applications',
        });
        if (activeScreen === 'work-preferences') {
          setActiveScreen('applications');
        }
      } else if (result.skippedDueToLimit > 0) {
        setSearchBanner({
          message: `Eddie paused automatic sending because you hit your ${preferences.applicationLimit.count} per ${preferences.applicationLimit.period} limit.`,
          showOpenApps: activeScreen !== 'applications',
        });
      } else {
        setSearchBanner({
          message: `Eddie checked ${result.scannedSources.slice(0, 3).join(', ')} — all matching roles from this demo batch are already in your feed.`,
          showOpenApps: activeScreen !== 'applications',
        });
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handleUpdateApplication = (updated: JobApplication) => {
    setApplications((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  const handleApproveAndSend = async (app: JobApplication) => {
    const submitted = await submitApplication(app);
    setApplications((prev) =>
      prev.map((item) => (item.id === submitted.id ? submitted : item))
    );
  };

  const handleSendSecondLookToEddie = async (job: SecondLookJob) => {
    const tailoredApp = await tailorSecondLookJob(job, profile);
    setSecondLookJobs((prev) => prev.filter((item) => item.id !== job.id));
    setApplications((prev) => [tailoredApp, ...prev]);
    setSelectedAppId(tailoredApp.id);
  };

  const handleMarkAppliedManually = (jobId: string) => {
    setSecondLookJobs((prev) =>
      prev.map((item) =>
        item.id === jobId ? { ...item, appliedManually: true } : item
      )
    );
  };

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
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeScreen={activeScreen}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          preferences={preferences}
          sentCount={sentCount}
          isSearching={isSearching}
          onRunEddieSearch={handleRunEddieSearch}
        />

        {/* Inline working / result bar when Eddie runs a search */}
        {(isSearching || searchBanner) && (
          <div className="border-b border-[#E4E0D5] dark:border-[#243030] bg-[#F3F1EA] dark:bg-[#141D1D]">
            <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm">
              {isSearching ? (
                <div className="flex items-center gap-2.5 text-[#0F5C5B] dark:text-[#4AD2C5]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#22D3EE] shrink-0" />
                  <span>
                    Eddie is checking {preferences.preferredSources.join(', ')} against your
                    Master Profile and tailoring drafts…
                  </span>
                </div>
              ) : (
                searchBanner && (
                  <>
                    <div className="flex items-center gap-2.5 text-[#1C2424] dark:text-[#DCE6E6]">
                      <CheckCircle2 className="w-4 h-4 text-[#0F5C5B] dark:text-[#4AD2C5] shrink-0" />
                      <span>{searchBanner.message}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {searchBanner.showOpenApps && (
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
          {activeScreen === 'master-profile' && (
            <MasterProfileView
              profile={profile}
              onChangeProfile={setProfile}
              onGoToPreferences={() => setActiveScreen('work-preferences')}
            />
          )}

          {activeScreen === 'work-preferences' && (
            <WorkPreferencesView
              preferences={preferences}
              onChangePreferences={setPreferences}
              sentCount={sentCount}
              isSearching={isSearching}
              onRunEddieSearch={handleRunEddieSearch}
            />
          )}

          {activeScreen === 'applications' && (
            <ApplicationsView
              applications={applications}
              selectedId={selectedAppId}
              onSelectId={setSelectedAppId}
              onUpdateApplication={handleUpdateApplication}
              onApproveAndSend={handleApproveAndSend}
              preferences={preferences}
              sentCount={sentCount}
              onGoToPreferences={() => setActiveScreen('work-preferences')}
            />
          )}

          {activeScreen === 'second-look' && (
            <SecondLookView
              jobs={secondLookJobs}
              onSendToEddie={handleSendSecondLookToEddie}
              onMarkAppliedManually={handleMarkAppliedManually}
              onOpenApplications={() => setActiveScreen('applications')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
