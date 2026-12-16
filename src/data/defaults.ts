import { MasterProfile, SearchFilters, WorkPreferences } from '../types/eddie';

export const EMPTY_MASTER_PROFILE: MasterProfile = {
  fullName: '',
  headline: '',
  location: '',
  email: '',
  avatarUrl: '',
  basics: { bio: '', education: [], workExperience: [], skills: [] },
  onlinePresence: { github: '', portfolio: '', otherLinks: [], projects: [] },
  direction: { learning: '', aspirations: '' },
  personal: { stories: [], writingVoice: '' },
};

export const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  workMode: 'any',
  employmentTypes: [],
  datePosted: 'month',
  country: '',
  radiusKm: null,
  excludedPublishers: [],
  experience: [],
};

export const EMPTY_WORK_PREFERENCES: WorkPreferences = {
  rolesWanted: [],
  rolesAvoided: [],
  into: [],
  notInto: [],
  preferredSources: [],
  applicationLimit: { count: 5, period: 'day' },
  searchLimit: { count: 10, period: 'hour' },
  searchFilters: DEFAULT_SEARCH_FILTERS,
  reviewBeforeSend: true,
};

export const AVAILABLE_JOB_SOURCES = [
  'Indeed',
  'LinkedIn Jobs',
  'Glassdoor',
  'ZipRecruiter',
  'Jobberman',
  'FlexJobs',
  'Wellfound',
  'We Work Remotely',
];
