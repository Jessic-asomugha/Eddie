export type ScreenId =
  | 'master-profile'
  | 'work-preferences'
  | 'applications'
  | 'second-look';

export type ProfileThemeId =
  | 'basics'
  | 'online-presence'
  | 'direction'
  | 'personal';

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  period: string;
  details: string;
}

export interface ExperienceItem {
  id: string;
  role: string;
  company: string;
  period: string;
  highlights: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  summary: string;
  url: string;
  stack: string;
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
    otherLinks: { id: string; label: string; url: string }[];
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
}

export interface JobSearchResponse {
  jobs: JobSearchResult[];
  searchedSources: string[];
  searchesUsed: number;
  searchesLimit: number;
}

export interface ScoredJob extends JobSearchResult {
  fitScore: number;
  fitReason: string;
  passes: boolean;
  packReady: boolean;
  applicationPack: ApplicationPack | null;
}

export interface JobFeedResponse {
  applications: ScoredJob[];
  secondLook: ScoredJob[];
}

export type ApplicationStatus = 'ready_for_review' | 'sent';
export type FitLevel = 'Strong fit' | 'Good fit';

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
}

export interface ApplicationPackResponse {
  jobId: string;
  includeCoverLetter: boolean;
  generatedAt: number;
  pack: ApplicationPack;
  cvPdfUrl: string;
  coverLetterPdfUrl: string | null;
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
  emphasizedFromProfile: string[];
  tailoredCv: TailoredCv;
  coverLetter: string;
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

export interface CvParseDiff {
  fileName: string;
  detectedItemsCount: number;
  notes: string[];
  proposedProfile: MasterProfile;
}
