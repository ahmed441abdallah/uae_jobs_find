import {
  EmploymentType,
  ExperienceLevel,
  Job,
  JobAlert,
  JobCategory,
} from '@prisma/client';

/** The subset of a job the matcher needs (works for DB rows and drafts). */
export interface MatchableJob {
  title: string;
  category: JobCategory;
  city: string;
  isRemote: boolean;
  experienceLevel: ExperienceLevel | null;
  employmentType: EmploymentType | null;
  salaryMin: number | null;
  salaryMax: number | null;
  postedAt: Date;
  expiresAt: Date | null;
  isActive: boolean;
}

/** The subset of an alert/preference the matcher needs. */
export interface MatchCriteria {
  category: JobCategory | null;
  keywords?: string[];
  city: string | null; // null = all UAE
  experienceLevel: ExperienceLevel | null;
  employmentType: EmploymentType | null;
  minSalary: number | null;
  maxSalary: number | null;
  postedWithinDays: number;
}

/** A job is expired when inactive or past its expiry date. */
export function isExpired(job: MatchableJob, now: Date = new Date()): boolean {
  if (!job.isActive) return true;
  return job.expiresAt !== null && job.expiresAt.getTime() <= now.getTime();
}

/**
 * Does a job match a user's alert criteria?
 * Rules:
 * - expired/inactive jobs never match;
 * - category must match when set;
 * - city must match when set ("Remote" matches remote jobs anywhere);
 * - experience/employment type must match when both sides specify them
 *   (a job with unknown experience still matches — sources often omit it);
 * - salary ranges must overlap when both sides specify them;
 * - postedAt must be inside the requested window;
 * - keywords, when set, must appear in the title (any one of them).
 */
export function matchesCriteria(
  job: MatchableJob,
  criteria: MatchCriteria,
  now: Date = new Date(),
): boolean {
  if (isExpired(job, now)) return false;

  if (criteria.category && job.category !== criteria.category) return false;

  if (criteria.city) {
    const wanted = criteria.city.toLowerCase();
    const cityMatches = job.city.toLowerCase() === wanted;
    const remoteMatches = wanted === 'remote' && job.isRemote;
    if (!cityMatches && !remoteMatches) return false;
  }

  if (
    criteria.experienceLevel &&
    job.experienceLevel &&
    job.experienceLevel !== criteria.experienceLevel
  ) {
    return false;
  }

  if (
    criteria.employmentType &&
    job.employmentType &&
    job.employmentType !== criteria.employmentType
  ) {
    return false;
  }

  if (criteria.minSalary !== null || criteria.maxSalary !== null) {
    // Only filter on salary when the job actually publishes one.
    if (job.salaryMin !== null || job.salaryMax !== null) {
      const jobMin = job.salaryMin ?? job.salaryMax ?? 0;
      const jobMax = job.salaryMax ?? job.salaryMin ?? Number.MAX_SAFE_INTEGER;
      const wantMin = criteria.minSalary ?? 0;
      const wantMax = criteria.maxSalary ?? Number.MAX_SAFE_INTEGER;
      if (jobMax < wantMin || jobMin > wantMax) return false;
    }
  }

  const windowMs = criteria.postedWithinDays * 24 * 60 * 60 * 1000;
  if (now.getTime() - job.postedAt.getTime() > windowMs) return false;

  if (criteria.keywords && criteria.keywords.length > 0) {
    const title = job.title.toLowerCase();
    const hit = criteria.keywords.some((k) =>
      title.includes(k.toLowerCase()),
    );
    if (!hit) return false;
  }

  return true;
}

/** Convenience wrapper for a persisted Job + JobAlert pair. */
export function jobMatchesAlert(
  job: Job,
  alert: JobAlert,
  now: Date = new Date(),
): boolean {
  return matchesCriteria(job, alert, now);
}

/**
 * Freshness priority bucket: 0 = last 24h, 1 = last 3 days,
 * 2 = last 7 days, 3 = older. Lower sorts first.
 */
export function freshnessBucket(postedAt: Date, now: Date = new Date()): number {
  const ageMs = now.getTime() - postedAt.getTime();
  const day = 24 * 60 * 60 * 1000;
  if (ageMs <= day) return 0;
  if (ageMs <= 3 * day) return 1;
  if (ageMs <= 7 * day) return 2;
  return 3;
}

/** Sort comparator: freshest bucket first, then newest within the bucket. */
export function byFreshness(
  a: { postedAt: Date },
  b: { postedAt: Date },
  now: Date = new Date(),
): number {
  const bucketDiff =
    freshnessBucket(a.postedAt, now) - freshnessBucket(b.postedAt, now);
  if (bucketDiff !== 0) return bucketDiff;
  return b.postedAt.getTime() - a.postedAt.getTime();
}
