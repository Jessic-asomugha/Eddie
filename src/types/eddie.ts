export type ScreenId =
  | 'master-profile'
  | 'work-preferences'
  | 'applications'
  | 'second-look'
  | 'portfolio'
  | 'presence'
  | 'journey';

export type ProfileThemeId =
  | 'basics'
  | 'online-presence'
  | 'direction'
  | 'personal';

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  startDate: string;
  endDate: string;
  details: string;
}

export interface ExperienceItem {
  id: string;
  role: string;
  company: string;
  startDate: string;
  endDate: string;
  highlights: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  summary: string;
  url: string;
  stack: string;
  startDate: string;
  endDate: string;
}

export interface OtherLink {
  id: string;
  label: string;
  url: string;
}

export interface PersonalStory {
  id: string;
  title: string;
  story: string;
}

export interface MasterProfile {
  fullName: string;
  headline: string;
  location: string;
  email: string;
  avatarUrl: string;
  basics: {
    bio: string;
    education: EducationItem[];
    workExperience: ExperienceItem[];
    skills: string[];
  };
  onlinePresence: {
    github: string;
    portfolio: string;
    otherLinks: OtherLink[];
    projects: ProjectItem[];
  };
  direction: {
    learning: string;
    aspirations: string;
  };
  personal: {
    stories: PersonalStory[];
    writingVoice: string;
  };
}

export type WorkMode = 'any' | 'remote' | 'onsite';
export type EmploymentType = 'FULLTIME' | 'PARTTIME' | 'CONTRACTOR' | 'INTERN';
export type DatePosted = 'all' | 'today' | '3days' | 'week' | 'month';
export type ExperienceRequirement =
  | 'under_3_years_experience'
  | 'more_than_3_years_experience'
  | 'no_experience'
  | 'no_degree';

export interface SearchFilters {
  workMode: WorkMode;
  employmentTypes: EmploymentType[];
  datePosted: DatePosted;
  country: string;
  radiusKm: number | null;
  excludedPublishers: string[];
  experience: ExperienceRequirement[];
}

export interface WorkPreferences {
  rolesWanted: string[];
  rolesAvoided: string[];
  into: string[];
  notInto: string[];
  preferredSources: string[];
  applicationLimit: {
    count: number;
    period: 'day' | 'hour';
  };
  searchLimit: {
    count: number;
    period: 'day' | 'hour';
  };
  searchFilters: SearchFilters;
  reviewBeforeSend: boolean;
}

export interface JobSearchResult {
  id: string;
  roleTitle: string;
  company: string;
  location: string;
  source: string;
  compensation: string;
  foundAt: string;
  jobSummary: string;
  applyUrl: string;
  sourceMatched: boolean;
}

export interface JobSearchResponse {
  jobs: JobSearchResult[];
  newCount: number;
  searchedSources: string[];
  searchesUsed: number;
  searchesLimit: number;
  notice: string | null;
}

export interface ScoredJob extends JobSearchResult {
  fitScore: number;
  fitReason: string;
  passes: boolean;
  packReady: boolean;
  applicationPack: ApplicationPack | null;
  cvPdfUrl: string | null;
  coverLetterPdfUrl: string | null;
  reviewNotes: string[];
}

export interface JobFeedResponse {
  applications: ScoredJob[];
  secondLook: ScoredJob[];
  unrelatedCount: number;
  scoredNow: number;
  remainingToScore: number;
  notice: string | null;
}

export type ApplicationStatus = 'ready_for_review' | 'sent';
export type FitLevel = 'Strong fit' | 'Good fit' | 'Worth a look' | 'Your pick';

export interface TailoredCvSection {
  heading: string;
  items: {
    title: string;
    subtitle?: string;
    bullets: string[];
  }[];
}

export interface TailoredCv {
  summary: string;
  skillsOrder: string[];
  sections: TailoredCvSection[];
}

export interface ApplicationPackFitSummary {
  matches: string[];
  skillGaps: string[];
}

export interface ApplicationPack {
  overview: string;
  fitSummary: ApplicationPackFitSummary;
  whatToExpect: string[];
  tailoredCv: TailoredCv;
  coverLetter: string;
  emailTo: string;
  emailSubject: string;
  emailBody: string;
}

export interface ApplicationPackResponse {
  jobId: string;
  includeCoverLetter: boolean;
  generatedAt: number;
  pack: ApplicationPack;
  cvPdfUrl: string;
  coverLetterPdfUrl: string | null;
  reviewNotes: string[];
  notice: string | null;
}

export interface PackRequestOptions {
  includeCoverLetter?: boolean;
  regenerate?: boolean;
}

export interface JobApplication {
  id: string;
  roleTitle: string;
  company: string;
  location: string;
  source: string;
  compensation: string;
  foundAt: string;
  sentAt?: string;
  status: ApplicationStatus;
  fitLevel: FitLevel;
  fitReason: string;
  fitScore?: number;
  jobSummary: string;
  applyUrl?: string;
  packReady?: boolean;
  overview?: string;
  fitSummary?: ApplicationPackFitSummary;
  whatToExpect?: string[];
  generatedAt?: number;
  cvPdfUrl?: string;
  coverLetterPdfUrl?: string | null;
  reviewNotes: string[];
  emphasizedFromProfile: string[];
  tailoredCv: TailoredCv;
  coverLetter: string;
  /** Set only when the job description gives an address to apply to. */
  emailTo?: string;
  emailSubject?: string;
  emailBody?: string;
}

export interface SecondLookJob {
  id: string;
  roleTitle: string;
  company: string;
  location: string;
  source: string;
  compensation: string;
  foundAt: string;
  reason: string;
  jobSummary: string;
  applyUrl: string;
  appliedManually?: boolean;
}

export type SiteAudience = 'recruiters' | 'clients' | 'both';

export interface PortfolioAnswers {
  audience: SiteAudience;
  vibe: string;
  projectIds: string[];
  colors: string;
  fonts: string;
  referenceSites: string;
  leaveOut: string;
}

export interface PortfolioBrief {
  answers: PortfolioAnswers | null;
  content: string;
  notes: string[];
  generatedAt: number | null;
}

export type PresenceKind = 'github' | 'site' | 'paste';

export interface PresenceFix {
  suggestion: string;
  extras: string[];
  tip: string;
  notes: string[];
  generatedAt: number;
}

export interface PresenceIssue {
  problem: string;
  quickFix: string;
  canDraft: boolean;
  draftKind: string;
  draftTarget: string;
  draft: PresenceFix | null;
}

export interface PresenceReview {
  summary: string;
  matches: string[];
  gaps: string[];
  issues: PresenceIssue[];
  fixes: string[];
  facts: string[];
  notes: string[];
}

export interface PresenceSource {
  key: string;
  kind: PresenceKind;
  label: string;
  target: string;
  pastedText: string;
  inProfile: boolean;
  review: PresenceReview | null;
  checkedAt: number | null;
}

export type CheckInFrequency = 'day' | 'week' | 'two-weeks' | 'off';

export interface JourneyNoteInput {
  date: string;
  text: string;
  tag: string;
}

export interface JourneyNote extends JourneyNoteInput {
  id: number;
  fromCheckIn: boolean;
  createdAt: number;
}

export interface JourneyRecord {
  at: number;
  kind: 'search' | 'pack' | 'presence' | 'portfolio';
  text: string;
}

export interface GithubSnapshot {
  username: string;
  facts: string[];
  checkedAt: number;
}

export interface Roadmap {
  summary: string;
  steps: { title: string; why: string; basedOn: string }[];
  notes: string[];
  generatedAt: number;
}

export interface CheckInStatus {
  frequency: CheckInFrequency;
  due: boolean;
  nextAt: number | null;
}

export interface Journey {
  notes: JourneyNote[];
  records: JourneyRecord[];
  github: GithubSnapshot | null;
  roadmap: Roadmap | null;
  checkIn: CheckInStatus;
}

export interface CvParseDiff {
  fileName: string;
  detectedItemsCount: number;
  notes: string[];
  proposedProfile: MasterProfile;
}
