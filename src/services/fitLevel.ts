import { FitLevel, ScoredJob } from '../types/eddie';

/** Label for a scored job, matching the scoring scale in the backend prompt. */
export function fitLevelFor(job: Pick<ScoredJob, 'passes' | 'fitScore'>): FitLevel {
  if (!job.passes) return 'Your pick';
  if (job.fitScore >= 75) return 'Strong fit';
  if (job.fitScore >= 55) return 'Good fit';
  return 'Worth a look';
}
